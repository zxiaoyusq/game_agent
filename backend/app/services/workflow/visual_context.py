"""按内联图片字节预算整理模型输入。只修改向模型发送的副本，工作区原图和持久回执保持原样。"""

import asyncio
import base64
import hashlib
import io
import logging
import os
import stat
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from threading import Lock

from langchain.agents.middleware import wrap_model_call
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.config import get_config
from PIL import Image

from app.services.workflow.art_processing import MAX_IMAGE_BYTES, MAX_IMAGE_EDGE, MAX_IMAGE_PIXELS
from app.services.workflow.model_messages import inline_image_data
from app.services.workflow.runtime_storage import VIRTUAL_ROOT
from app.services.workflow.visual_retry import full_resolution_webp


INLINE_IMAGE_BUDGET = 4 * 1024 * 1024
# 纯文字轮只留最近一次的视觉参照。新读图时允许多留近一轮的对照素材。
HISTORY_IMAGE_BUDGET = 256 * 1024
COMPARISON_IMAGE_BUDGET = 1024 * 1024
PREVIEW_EDGE = 768
# 查阅原版和技能不会改变截图。相邻两次看图之间查资料时，保留已读次数。
# 写入、重新构建、取证及未知工具仍中断计数，避免把新一轮复验当作重复阅读。
_REVIEW_READS = {
    "read_file", "grep", "ls", "glob", "get_project_changes", "inspect_assets",
    "read_reference", "read_reference_archive", "list_reference_archive", "read_skill", "read_skill_resource",
}


@dataclass(frozen=True)
class _InlineImage:
    """引用消息中的字符串。统计 data URL 长度时不复制整份 Base64。"""

    message: int
    block: int
    batch: int
    encoded: str
    offset: int = 0

    @property
    def size(self):
        return len(self.encoded) - self.offset


def _tool_images(messages):
    """收集工具图，并按最近一次模型调用的工具 ID 判断本轮有无新图。"""
    images = []
    batch = -1
    expected_calls = None  # 截断的早期历史可能直接从工具回执开始，优先保留未看过的图。
    has_new_images = False
    for i, message in enumerate(messages):
        if isinstance(message, (AIMessage, HumanMessage)):
            batch = i
            expected_calls = {call["id"] for call in message.tool_calls if call.get("id")} if isinstance(message, AIMessage) else set()
            has_new_images = False
            continue
        if not isinstance(message, ToolMessage) or not isinstance(message.content, list):
            continue
        for j, block in enumerate(message.content):
            if data := inline_image_data(block):
                encoded, offset = data
                images.append(_InlineImage(i, j, batch, encoded, offset))
                # 同批还有纯文字工具回执时，刚刚并行读到的图仍按本轮原图处理。
                if expected_calls is None or message.tool_call_id in expected_calls:
                    has_new_images = True
    return images, has_new_images, expected_calls or set()


def _verified_path(workspace, file_path, size, digest):
    """逐级打开真实目录，即便同时换了符号链接，也不会读取工作区外的文件。"""
    if not isinstance(file_path, str) or not file_path or "\\" in file_path:
        return None
    relative = Path(file_path.lstrip("/"))
    virtual = "/" + relative.as_posix()
    if not relative.parts or ".." in relative.parts or virtual.startswith(VIRTUAL_ROOT) or any(ord(c) < 32 for c in virtual):
        return None
    # 当前 DeepAgents 虚拟文件读接口还会拒绝包含连续点的文件名。不能把这类合法文件误报为可重读。
    if ".." in virtual:
        return None
    if not all(hasattr(os, flag) for flag in ("O_DIRECTORY", "O_NOFOLLOW", "O_NONBLOCK")) or os.open not in os.supports_dir_fd:
        return None
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    try:
        directory = os.open(workspace, flags)
        try:
            for component in relative.parts[:-1]:
                child = os.open(component, flags, dir_fd=directory)
                os.close(directory)
                directory = child
            file_flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
            with os.fdopen(os.open(relative.name, file_flags, dir_fd=directory), "rb") as source:
                info = os.fstat(source.fileno())
                if stat.S_ISREG(info.st_mode) and info.st_size == size and hashlib.file_digest(source, "sha256").hexdigest() == digest:
                    return virtual
        finally:
            os.close(directory)
    except (OSError, ValueError):
        pass
    return None


class _PreviewCache:
    """每个正在运行的 Agent 最多缓存八张小预览。键仅含摘要，不持有原图。"""

    def __init__(self):
        self.previews = {}
        self.lock = Lock()

    def get(self, digest, raw):
        with self.lock:
            if digest in self.previews:
                return self.previews[digest]
        try:
            with Image.open(io.BytesIO(raw)) as source:
                if (source.format not in {"JPEG", "PNG", "WEBP"} or getattr(source, "is_animated", False)
                        or max(source.size) > MAX_IMAGE_EDGE or source.width * source.height > MAX_IMAGE_PIXELS):
                    return None
                source.thumbnail((PREVIEW_EDGE, PREVIEW_EDGE), Image.Resampling.LANCZOS)
                output = io.BytesIO()
                source.save(output, "WEBP", quality=82, method=3)
                encoded = base64.b64encode(output.getvalue()).decode("ascii")
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            return None
        # 大预览仍可用于本次请求，长期缓存总量限制在 4 MiB。
        if len(encoded) <= 512 * 1024:
            with self.lock:
                if digest not in self.previews and len(self.previews) >= 8:
                    self.previews.pop(next(iter(self.previews)))
                self.previews[digest] = encoded
        return encoded


def _image_source(workspace, message, image):
    """限制解码体积，核对本次回执与当前工作区原件的实际字节。"""
    if image.size > 4 * ((MAX_IMAGE_BYTES + 2) // 3):
        return None
    try:
        raw = base64.b64decode(image.encoded[image.offset:], validate=True)
    except ValueError:
        return None
    digest = hashlib.sha256(raw).hexdigest()
    path = _verified_path(workspace, message.additional_kwargs.get("read_file_path"), len(raw), digest)
    return raw, digest, path


def _project(messages, images, has_new_images, before, workspace, cache, budget, retry_step, reduced_calls):
    """刚读图时保留当前批原图；进入纯文字轮后仅为最近一张历史图保留预览。"""
    by_age = list(dict.fromkeys(image.batch for image in reversed(images))) if has_new_images else []
    latest = by_age[0] if by_age else None
    previous = by_age[1] if len(by_age) > 1 else None
    history_sample = None if has_new_images else (images[-1].message, images[-1].block)
    protected = [image for image in images if image.batch == latest]
    # 多图并读过大时，至少保留最后一张原图。单独 read_file 始终能查看原始像素。
    if sum(image.size for image in protected) > budget:
        protected = protected[-1:]
    protected_at = {(image.message, image.block) for image in protected}
    remaining = budget - sum(image.size for image in protected)
    stats = {"before_bytes": before, "after_bytes": before, "budget_bytes": budget,
             "full_images": len(images), "preview_images": 0, "referenced_images": 0}
    replacements = {}
    for image in reversed(images):
        key = (image.message, image.block)
        protected_image = key in protected_at
        batch_preview = protected_image and messages[image.message].tool_call_id in reduced_calls
        if protected_image and (image.size <= HISTORY_IMAGE_BUDGET or (retry_step is None and not batch_preview)):
            continue
        if not protected_image and before <= budget:
            # 弱网时可以单独缩减本轮传输，原本已在常规预算内的历史不必再次压缩。
            continue
        source = _image_source(workspace, messages[image.message], image)
        if source is None:
            if not protected_image:
                remaining -= image.size
            continue
        raw, digest, path = source
        hint = (f"原图 {path}，SHA-256 {digest}。"
                if path else "当前工作区未核对到与这次工具结果字节一致的原图。")
        preview = None
        if protected_image:
            # 批量抽查或已确认弱网的图步可用同尺寸副本，前提是工作区的原件仍可重读。
            converted = full_resolution_webp(raw) if path else None
            if not converted:
                continue
            preview = base64.b64encode(converted).decode("ascii")
            note = "本次模型输入使用与原图相同分辨率的高质量 WebP 有损预览。"
            if retry_step is not None:
                stats["retry_graph_step"] = retry_step
            if batch_preview:
                stats["reduced_batch_uploads"] = 1
            stats["full_resolution_preview_images"] = stats.get("full_resolution_preview_images", 0) + 1
        else:
            must_keep_pixels = image.batch == latest or not path
            if must_keep_pixels or image.batch == previous or key == history_sample:
                candidate = cache.get(digest, raw)
                if candidate and len(candidate) < image.size and (must_keep_pixels or key == history_sample or len(candidate) <= remaining):
                    preview = candidate
                # 没有可信原件、或刚刚主动读图时，保留可用视觉证据。
                elif must_keep_pixels or image.size <= remaining:
                    remaining -= image.size
                    continue
            note = f"本次模型输入使用最长边 {PREVIEW_EDGE} 像素的等比预览。" if preview else "历史工具图以原件引用保留。"
            # 同分辨率重试省下的传输量不用于扩大其他历史图片。
            remaining -= len(preview) if preview else 0
        replacement = [{"type": "image", "mime_type": "image/webp", "base64": preview}] if preview else []
        replacement.append({"type": "text", "text": note + hint})
        replacements.setdefault(image.message, {})[image.block] = replacement
        stats["preview_images" if preview else "referenced_images"] += 1
        stats["full_images"] -= 1
        stats["after_bytes"] += (len(preview) if preview else 0) - image.size
    if not replacements:
        return messages, stats
    # 只替换图像所在内容块；并行调用及对应结果、其他消息、工具文字保持原序和同一 ID。
    projected = list(messages)
    for i, changes in replacements.items():
        message = messages[i]
        content = [part for j, block in enumerate(message.content) for part in changes.get(j, [block])]
        projected[i] = message.model_copy(update={"content": content})
    return projected, stats


def _matched_retry_step(retry_graph_step):
    """用当前图节点的真实运行元数据匹配重试，避免影响同一任务后续的新读图。"""
    if type(retry_graph_step) is not int:
        return None
    try:
        current = get_config().get("metadata", {}).get("langgraph_step")
    except RuntimeError:
        return None
    return current if type(current) is int and current == retry_graph_step else None


def _repeated_image_review(messages: list, images: list[_InlineImage]) -> bool:
    """检查本批是否有图片已读三轮。实际变更、重新验证或人工输入后重新计数。"""
    if len(images) < 3:
        return False
    # 只比较最近几轮。使用完整编码避免两张同尺寸图片被合并，直接比较字符串不复制像素。
    batches = {}
    for item in images:
        batches.setdefault(item.batch, []).append(item)
    current = images[-1].batch
    # 复验截图常与新图片混合读取，按图比较而不要求整批顺序相同。同轮重复文件只计一次。
    counts = [0] * len(batches[current])
    for index in range(current, max(-1, current - 60), -1):
        msg = messages[index]
        if isinstance(msg, HumanMessage):
            break
        if not isinstance(msg, AIMessage):
            continue
        if any(t["name"] not in _REVIEW_READS for t in msg.tool_calls):
            break
        items = batches.get(index, [])
        for pos, image in enumerate(batches[current]):
            if any(image.encoded == item.encoded and image.offset == item.offset for item in items):
                counts[pos] += 1
                if counts[pos] >= 3:
                    return True
    return False


def _deduplicate_results(messages: list, images: list[_InlineImage]) -> tuple[list, int]:
    """保留同内容的最新一次读取，旧位置引用工具 ID。只构建请求副本，原回执及用户图片不动。"""
    # 相同文件名不代表同一内容。仅比较原工具回执，不能用有损缩略图、尺寸或路径判断相等。
    by_message = {}
    for image in images:
        by_message.setdefault(image.message, []).append(image)
    keep = {}
    result = messages
    count = 0
    for index in reversed(range(len(messages))):
        message = messages[index]
        if not isinstance(message, ToolMessage) or message.status != "success":
            continue
        content = message.content
        if isinstance(content, str) and len(content) > 512 and message.name in {
            "read_file", "read_skill", "read_skill_resource", "inspect_assets", "inspect_original_motion",
            "check_motion_plan", "get_project_changes",
        }:
            key = (message.name, hashlib.sha256(content.encode()).digest())
            if key in keep:
                content = f"与后续工具结果 {keep[key]} 全文相同，详见该次读取。"
            else:
                keep[key] = message.tool_call_id
        for image in reversed(by_message.get(index, [])):
            # 直接对内联编码计算摘要，不重新解码大图。保留最新一次主动请求的原始像素。
            key = ("image", hashlib.sha256(image.encoded[image.offset:].encode()).digest())
            if key in keep:
                if content is message.content:
                    content = list(content)
                content[image.block] = {"type": "text", "text": f"图像与工具结果 {keep[key]} 完全相同，合并展示。"}
                count += 1
            else:
                keep[key] = message.tool_call_id
        if content is not message.content:
            if result is messages:
                result = list(messages)
            result[index] = message.model_copy(update={"content": content})
    return result, count


def _compact_history(messages: list) -> list:
    """只压缩以前读过的大段工程原文。保留本批、近期上下文、问题、验证回执和模型决策。"""
    last = max((i for i, m in enumerate(messages) if isinstance(m, (AIMessage, HumanMessage))), default=-1)
    paths = {c["id"]: c["args"].get("file_path") or c["args"].get("path")
             for m in messages if isinstance(m, AIMessage) for c in m.tool_calls if c.get("id")}
    remaining = 48_000
    result = messages
    for i in reversed(range(len(messages))):
        item = messages[i]
        if (not isinstance(item, ToolMessage) or item.status != "success" or not isinstance(item.content, str)
                or item.name not in {"read_file", "grep", "ls", "glob", "read_reference", "read_reference_archive",
                                     "list_reference_archive", "inspect_assets", "inspect_original_motion"}):
            continue
        raw = item.content
        remaining -= len(raw)
        if i > last or remaining >= 0 or len(raw) < 2000:
            continue
        # 有明确的节选标识，不能把前后片段拼作替换文本。原始工具消息仍保存在检查点。
        path = paths.get(item.tool_call_id) or item.name
        short = (f"历史读取 {path}，共 {len(raw)} 字符。以下仅为首尾节选，编辑前按需重读相关行。\n"
                 + raw[:380] + "\n…已略去中间内容…\n" + raw[-160:])
        if result is messages:
            result = list(messages)
        result[i] = item.model_copy(update={"content": short})
    return result


def create_visual_context_adapter(
    workspace: Path, emit=None, *, retry_graph_step: int | None = None, reduced_batch_uploads: bool = False,
    on_retry_success: Callable[[], bool] | None = None, recovery_stage: str | None = None,
    sample_review: bool = False, incremental: bool = False,
):
    """在 DeepAgents 原有摘要之后、供应商协议转换之前处理大图。单次调用从不改写图状态。"""
    cache = _PreviewCache()

    @wrap_model_call
    async def compact_visual_context(request, handler):
        nonlocal reduced_batch_uploads, on_retry_success
        images, has_new_images, current_calls = _tool_images(request.messages)
        if recovery_stage in {"art", "code", "test"} and has_new_images and _repeated_image_review(request.messages, images):
            # 在模型的本轮工具结果副本中附加提醒，不改检查点、图片或原调用 ID，允许继续核对细节。
            messages = list(request.messages)
            last = images[-1].message
            step = {
                "art": "检查还缺哪些局内素材或映射，使用 inspect_assets 核实清单，补齐美术交接。",
                "code": "复用观察结果并推进实际代码修改。将效果、差异和证据路径写入 workflow/code.md，按本轮授权范围验收。",
                "test": "将已观察到的结果与未覆盖项写入 workflow/test.md，仅补验缺少的证据。发现问题应如实报告。",
            }[recovery_stage]
            if incremental and recovery_stage in {"code", "test"}:
                step = "核对仍缺的验证，完成后用 submit_recovery_review 提交结论与限制。"
            hint = {"type": "text", "text": "本批有图片已至少查看三次。若无新问题，请停止重复读取。" + step}
            # 同一张截图被多轮反复请求时，仅本次推理先记录结论或补做验证。
            # 下一次非读图调用后 has_new_images 即为假，读图自动恢复。保留工具回执和全部原图。
            if sample_review and recovery_stage in {"code", "test"}:
                tools = [t for t in request.tools if (t.get("name") if isinstance(t, dict) else t.name) != "read_file"]
                if tools and len(tools) < len(request.tools):
                    request = request.override(tools=tools)
                    hint["text"] += "本轮请先记录结论、未覆盖项或执行缺少的操作验证。下一轮可再次读取文件。"
            messages[last] = messages[last].model_copy(update={"content": [*messages[last].content, hint]})
            request = request.override(messages=messages)
            if emit:
                emit(f"repeated_{recovery_stage}_review", "提醒避免重复核对未变化的图片", {})
        original_size = sum(image.size for image in images)
        duplicates = 0
        if incremental and recovery_stage:
            # 在历史预算分配之前合并完全相同的图，避免重复图挤占新图或同屏对照的预算。
            messages, duplicates = await asyncio.to_thread(_deduplicate_results, request.messages, images)
            messages = _compact_history(messages)
            if messages is not request.messages:
                request = request.override(messages=messages)
                if duplicates:
                    images, has_new_images, current_calls = _tool_images(messages)
        before = sum(image.size for image in images) if duplicates else original_size
        # 整批上限及当前读图保护规则不变；预算内的混合请求也要避免重复上传大量历史原图。
        budget = INLINE_IMAGE_BUDGET if has_new_images else min(INLINE_IMAGE_BUDGET, HISTORY_IMAGE_BUDGET)
        if has_new_images and before <= budget:
            current_bytes = sum(image.size for image in images if image.batch == images[-1].batch)
            budget = min(budget, current_bytes + COMPARISON_IMAGE_BUDGET)
        retry_step = _matched_retry_step(retry_graph_step) if has_new_images else None
        # 增量抽查的大批证据截图采用等分辨率预览。单独读取、原版素材和逐项验收保留原策略。
        reduced_calls = current_calls if reduced_batch_uploads and has_new_images and len(current_calls) > 1 else set()
        if incremental and recovery_stage == "test" and sample_review and has_new_images and not reduced_calls:
            evidence_calls = set()
            for image in images:
                if image.batch != images[-1].batch:
                    continue
                message = request.messages[image.message]
                path = str(message.additional_kwargs.get("read_file_path", "")).lstrip("/")
                if message.tool_call_id in current_calls and path.startswith(("evidence/gameplay/", "evidence/motion/")):
                    evidence_calls.add(message.tool_call_id)
            if len(evidence_calls) > 1:
                reduced_calls = evidence_calls
        if before <= budget:
            has_large_current = (retry_step is not None or bool(reduced_calls)) and any(
                image.batch == images[-1].batch and image.size > HISTORY_IMAGE_BUDGET for image in images
            )
            if not has_large_current and not duplicates:
                return await handler(request)
        # 哈希、核对文件和 Pillow 编码都在线程中进行；同服务其他任务和 MCP 查询可继续响应。
        messages, stats = await asyncio.to_thread(_project, request.messages, images, has_new_images, before, workspace, cache, budget, retry_step, reduced_calls)
        if messages is request.messages and not duplicates:
            return await handler(request)
        if duplicates:
            stats["before_bytes"] = original_size
            stats["referenced_images"] += duplicates
        if emit is not None:
            # 保存大型历史运行的事件也涉及磁盘，避免影响其他会话的轮询。
            await asyncio.to_thread(emit, "visual_context_compacted", "已为本次推理精简历史图片，保留原图和工具调用记录", stats)
        response = await handler(request.override(messages=messages))
        if "retry_graph_step" in stats and not reduced_batch_uploads and on_retry_success is not None:
            # 模型成功返回后，运行记录才含本次成功凭据。同一 worker 只读取一次，后续并行读图直接沿用结果。
            check, on_retry_success = on_retry_success, None
            try:
                reduced_batch_uploads = (await asyncio.to_thread(check)) is True
            except Exception as exc:
                # 诊断读取失败不能使已经成功的模型调用重新执行，只记录异常类型。
                logging.getLogger(__name__).warning("读取图步重试诊断失败（%s），继续使用当前读图策略。", type(exc).__name__)
        return response

    return compact_visual_context
