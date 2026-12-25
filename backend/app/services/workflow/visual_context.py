"""按图片字节预算整理模型输入。先筛选快照引用，只在请求副本中展开需要的像素。"""

import asyncio
import base64
import hashlib
import io
import json
import logging
import os
from collections.abc import Callable
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path
from threading import Lock

from langchain.agents.middleware import wrap_model_call
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.config import get_config
from PIL import Image

from app.services.workflow.art_processing import MAX_IMAGE_BYTES, MAX_IMAGE_EDGE, MAX_IMAGE_PIXELS
from app.services.workflow.checkpoint_images import CheckpointImageMiddleware, ImageChecks, ImageReference
from app.services.workflow.model_messages import inline_image_data
from app.services.workflow.runtime_storage import VIRTUAL_ROOT
from app.services.workflow.visual_retry import full_resolution_webp


INLINE_IMAGE_BUDGET = 4 * 1024 * 1024
# 纯文字轮只留最近一次的视觉参照。新读图时允许多留近一轮的对照素材。
HISTORY_IMAGE_BUDGET = 256 * 1024
COMPARISON_IMAGE_BUDGET = 1024 * 1024
PREVIEW_EDGE = 768
_MAX_ENCODED = 4 * ((MAX_IMAGE_BYTES + 2) // 3)
_SEARCH_TOOLS = {"grep", "inspect_bundle"}
_TEXT_READS = {
    "read_file", "read_skill", "read_skill_resource", "inspect_assets", "inspect_original_motion",
    "check_motion_plan", "get_project_changes", "read_game_knowledge",
}
_HISTORY_READS = {
    *_SEARCH_TOOLS, "read_file", "ls", "glob", "read_reference", "read_reference_archive",
    "list_reference_archive", "inspect_assets", "inspect_original_motion", "read_skill_resource", "read_game_knowledge",
}
# 查阅资料和更新待办不会改变截图，保留已读次数。
# 写入、重新构建、取证及未知工具仍中断计数，避免把新一轮复验当作重复阅读。
_REVIEW_READS = {
    *_SEARCH_TOOLS, "read_file", "ls", "glob", "get_project_changes", "inspect_assets", "write_todos",
    "read_reference", "read_reference_archive", "list_reference_archive", "read_skill", "read_skill_resource",
}


@dataclass(frozen=True)
class _ToolImage:
    """检查点只需原始字节数就能准确计算 Base64 长度，旧回执仍直接引用内联字符串。"""

    message: int
    block: int
    batch: int
    encoded: str = ""
    offset: int = 0
    ref: ImageReference | None = None

    @property
    def size(self):
        if self.ref:
            return 4 * ((self.ref.size + 2) // 3)
        return len(self.encoded) - self.offset

    @cached_property
    def identity(self):
        """旧内联回执与快照混用时按原字节匹配。同一请求只记摘要，不在缓存里留原图。"""
        if self.ref:
            return self.ref.digest, self.ref.size
        if self.size <= _MAX_ENCODED:
            try:
                raw = base64.b64decode(self.encoded[self.offset:], validate=True)
                return hashlib.sha256(raw).hexdigest(), len(raw)
            except ValueError:
                pass
        return self.encoded, self.offset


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
            if ref := ImageReference.from_block(block):
                images.append(_ToolImage(i, j, batch, ref=ref))
            elif data := inline_image_data(block):
                images.append(_ToolImage(i, j, batch, *data))
            else:
                continue
            # 同批还有纯文字工具回执时，刚刚并行读到的图仍按本轮原图处理。
            if expected_calls is None or message.tool_call_id in expected_calls:
                has_new_images = True
    return images, has_new_images, expected_calls or set()


def _verified_path(workspace, file_path, size, digest, checks):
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
                checks.check(source, size, digest)
                return virtual
        finally:
            os.close(directory)
    except (OSError, ValueError):
        pass
    return None


class _ImageContext:
    """每个运行单独核对工作区和快照，最多缓存八张小预览，不持有原图。"""

    def __init__(self, workspace, snapshots):
        self.workspace = workspace
        self.snapshots = snapshots
        self.previews = {}
        self.lock = Lock()
        self.workspace_checks = ImageChecks()

    def source(self, message, image):
        """先按摘要核对工作区，只在预览未命中或需要转码时读取冻结原件。"""
        if image.size > _MAX_ENCODED:
            return None
        if original := image.ref:
            size, digest = original.size, original.digest
        else:
            try:
                original = base64.b64decode(image.encoded[image.offset:], validate=True)
            except ValueError:
                return None
            size, digest = len(original), hashlib.sha256(original).hexdigest()
        file_path = message.additional_kwargs.get("read_file_path")
        path = _verified_path(self.workspace, file_path, size, digest, self.workspace_checks)
        return original, digest, path

    def pixels(self, original: bytes | ImageReference):
        return self.snapshots.read(original) if isinstance(original, ImageReference) else original

    def preview(self, digest, original):
        with self.lock:
            if digest in self.previews:
                return self.previews[digest]
        # 快照错误必须传递给工作流，不能被下方 Pillow 的格式回退吞掉。
        raw = self.pixels(original)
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


def _project(messages, images, has_new_images, before, context, budget, retry_step, reduced_calls):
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
        source = context.source(messages[image.message], image)
        if source is None:
            if not protected_image:
                remaining -= image.size
            continue
        original, digest, path = source
        hint = (f"原图 {path}，SHA-256 {digest}。"
                if path else "当前工作区未核对到与这次工具结果字节一致的原图。")
        preview = None
        if protected_image:
            # 批量抽查或已确认弱网的图步可用同尺寸副本，前提是工作区的原件仍可重读。
            converted = full_resolution_webp(context.pixels(original)) if path else None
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
                candidate = context.preview(digest, original)
                if candidate and len(candidate) < image.size and (must_keep_pixels or key == history_sample or len(candidate) <= remaining):
                    preview = candidate
                # 没有可信原件、或刚刚主动读图时，保留可用视觉证据。
                elif must_keep_pixels or image.size <= remaining:
                    remaining -= image.size
                    continue
            note = f"本次模型输入使用最长边 {PREVIEW_EDGE} 像素的等比预览。" if preview else "历史工具图以原件引用保留。"
            # 同分辨率重试省下的传输量不用于扩大其他历史图片。
            remaining -= len(preview) if preview else 0
            if image.ref:
                # 即使最终只发送文字或缓存的预览，也不能掩盖原件缺失、被替换或损坏。
                context.snapshots.read(image.ref, pixels=False)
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


def _repeated_image_review(messages: list, images: list[_ToolImage]) -> set[int]:
    """找出本批已读三轮的图片回执。实际变更、重新验证或人工输入后重新计数。"""
    if len(images) < 3:
        return set()
    # 复用快照摘要，旧回执和不同内联格式按原始字节匹配。同轮多个副本只计一次。
    batches = {}
    current = images[-1].batch
    for item in images:
        if item.batch > current - 60:
            batches.setdefault(item.batch, set()).add(item.identity)
    # 复验截图常与新图片混合读取，按图比较而不要求整批顺序相同。同轮重复文件只计一次。
    counts = dict.fromkeys(batches[current], 0)
    for index in range(current, max(-1, current - 60), -1):
        msg = messages[index]
        if isinstance(msg, HumanMessage):
            break
        if not isinstance(msg, AIMessage):
            continue
        if any(t["name"] not in _REVIEW_READS for t in msg.tool_calls):
            break
        for key in batches.get(index, set()) & batches[current]:
            counts[key] += 1
    return {item.message for item in images if item.batch == current and counts[item.identity] >= 3}


def _deduplicate_results(messages: list, images: list[_ToolImage], snapshots, *, merge_text: bool) -> tuple[list, int]:
    """保留同内容的最新一次读取，旧位置引用工具 ID。只构建请求副本，原回执及用户图片不动。"""
    # 相同文件名不代表同一内容。仅比较原工具回执，不能用有损缩略图、尺寸或路径判断相等。
    by_message = {}
    for image in images:
        by_message.setdefault(image.message, []).append(image)
    with_refs = any(image.ref for image in images)
    mixed = with_refs and any(not image.ref for image in images)
    keep = {}
    result = messages
    count = 0
    latest = True
    for index in reversed(range(len(messages))):
        message = messages[index]
        if isinstance(message, (AIMessage, HumanMessage)):
            latest = False
        if not isinstance(message, ToolMessage) or message.status != "success":
            continue
        content = message.content
        if (merge_text and isinstance(content, str)
                and (message.name in _SEARCH_TOOLS or (message.name in _TEXT_READS and len(content) > 512))):
            key = (message.name, hashlib.sha256(content.encode()).digest())
            # 本批搜索保留全部命中；其他文件沿用已有的重复读取合并。短回执无需换成长引用。
            if key in keep and (not latest or message.name not in _SEARCH_TOOLS):
                reference = f"与后续工具结果 {keep[key]} 全文相同，详见该次读取。"
                if len(reference) < len(content):
                    content = reference
            keep.setdefault(key, message.tool_call_id)
        for image in reversed(by_message.get(index, [])):
            key = ("image", image.identity)
            if key in keep:
                # 混合回执的最新图可能是内联数据，不能借它绕过旧快照的完整性检查。
                if mixed and image.ref:
                    snapshots.read(image.ref, pixels=False)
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


def _search_excerpt(name: str, raw: str, args: dict) -> str | None:
    """历史搜索保留命中位置。无法识别的旧版格式沿用普通首尾节选。"""
    if name == "inspect_bundle":
        try:
            page = json.loads(raw)
        except (ValueError, RecursionError):
            return None
        if isinstance(page, dict) and isinstance(page.get("matches"), list):
            # 保留文件版本、各词首个位置和翻页游标，避免模型为定位重复扫描。
            page["match_offsets"] = [m.get("offset") for m in page.pop("matches") if isinstance(m, dict)]
            page["note"] = "历史定位已省略代码片段，按需从命中位置读取。"
            return json.dumps(page, ensure_ascii=False, separators=(",", ":"))
    if name == "grep" and isinstance(pattern := args.get("pattern"), str) and pattern:
        # DeepAgents 对长行返回命中附近约 2000 字符。仅留首尾会恰好丢掉关键词。
        path = args.get("path") or ""
        excerpts = []
        for line in raw.splitlines():
            if not line.startswith(" ") and line.endswith(":"):
                path = line[:-1]
                continue
            # 匹配行使用“行号: ”，上下文行使用“行号- ”，跳过后者。
            number, _, text = line.partition(": ")
            if not number.strip().isdigit():
                continue
            pos = text.lower().find(pattern.lower()) if args.get("ignore_case") else text.find(pattern)
            if pos >= 0:
                snippet = text[max(0, pos - 96):pos + min(len(pattern), 128) + 96]
                excerpts.append(f"{path}:{number.strip()}  {snippet}")
                if len(excerpts) == 2:
                    break
        if excerpts:
            return "历史搜索命中节选，编辑前请核对原文。\n" + "\n".join(excerpts)
    return None


def _compact_history(messages: list) -> list:
    """只压缩以前读过的大段工程原文。保留本批、近期上下文、问题、验证回执和模型决策。"""
    last = max((i for i, m in enumerate(messages) if isinstance(m, (AIMessage, HumanMessage))), default=-1)
    calls = {c["id"]: c["args"] for m in messages if isinstance(m, AIMessage) for c in m.tool_calls if c.get("id")}
    remaining = 48_000
    result = messages
    for i in reversed(range(len(messages))):
        item = messages[i]
        if (not isinstance(item, ToolMessage) or item.status != "success" or not isinstance(item.content, str)
                or item.name not in _HISTORY_READS):
            continue
        raw = item.content
        remaining -= len(raw)
        if i > last or remaining >= 0 or len(raw) < (512 if item.name in _SEARCH_TOOLS else 2000):
            continue
        args = calls.get(item.tool_call_id, {})
        short = _search_excerpt(item.name, raw, args)
        if not short:
            # 有明确的节选标识，不能把前后片段拼作替换文本。原始工具消息仍保存在检查点。
            path = args.get("file_path") or args.get("path") or item.name
            short = (f"历史读取 {path}，共 {len(raw)} 字符。以下仅为首尾节选，编辑前按需重读相关行。\n"
                     + raw[:380] + "\n…已略去中间内容…\n" + raw[-160:])
        if len(short) >= len(raw):
            continue
        if result is messages:
            result = list(messages)
        result[i] = item.model_copy(update={"content": short})
    return result


@wrap_model_call
async def compact_read_history(request, handler):
    """所有传输统一按实际回执精简文本，保留原图、调用 ID 和检查点的完整消息。"""
    messages, _ = _deduplicate_results(request.messages, [], None, merge_text=True)
    messages = _compact_history(messages)
    if messages is not request.messages:
        request = request.override(messages=messages)
    return await handler(request)


def create_visual_context_adapter(
    workspace: Path, emit=None, *, retry_graph_step: int | None = None, reduced_batch_uploads: bool = False,
    on_retry_success: Callable[[], bool] | None = None, recovery_stage: str | None = None,
    sample_review: bool = False, incremental: bool = False, snapshots: CheckpointImageMiddleware | None = None,
    compact_text: bool = True,
):
    """在 DeepAgents 原有摘要之后、供应商协议转换之前处理大图。单次调用从不改写图状态。"""
    context = _ImageContext(workspace, snapshots)

    @wrap_model_call
    async def compact_visual_context(request, handler):
        nonlocal reduced_batch_uploads, on_retry_success
        images, has_new_images, current_calls = _tool_images(request.messages)
        if snapshots is None and any(image.ref for image in images):
            raise ValueError("当前运行缺少快照读取配置，无法展开工具图片")
        repeated = set()
        if recovery_stage in {"art", "code", "test"} and has_new_images and len(images) >= 3:
            repeated = await asyncio.to_thread(_repeated_image_review, request.messages, images)
        if repeated:
            # 在实际重复的那条回执上附加提示，避免把同批的新图误标为已读。
            messages = list(request.messages)
            last = max(repeated)
            step = {
                "art": "复用已核实的参照图和尺寸，按任务要求推进素材制作、处理或交接。只补查仍缺的证据。",
                "code": "复用观察结果并推进实际代码修改。将效果、差异和证据路径写入 workflow/code.md，按本轮授权范围验收。",
                "test": "将已观察到的结果与未覆盖项写入 workflow/test.md，仅补验缺少的证据。发现问题应如实报告。",
            }[recovery_stage]
            if incremental and recovery_stage in {"code", "test"}:
                step = "核对仍缺的验证，完成后用 submit_recovery_review 提交结论与限制。"
            hint = {"type": "text", "text": "本批有图片已至少查看三次。若无新问题，请停止重复读取。" + step}
            # 仅当前模型请求暂停重复读图的入口。保留制作工具和其他资料入口，下一次调用重新判断。
            paused = set()
            if recovery_stage == "art":
                paused = {messages[i].name for i in repeated} & {"read_file", "read_reference", "read_reference_archive"}
            elif sample_review:
                paused = {"read_file"}
            if paused:
                tools = [t for t in request.tools if (t.get("name") if isinstance(t, dict) else t.name) not in paused]
                if tools and len(tools) < len(request.tools):
                    request = request.override(tools=tools)
                    hint["text"] += "本轮先推进下一项工作，随后可按需再次读取文件。"
            messages[last] = messages[last].model_copy(update={"content": [*messages[last].content, hint]})
            request = request.override(messages=messages)
            if emit:
                emit(f"repeated_{recovery_stage}_review", "提醒避免重复核对未变化的图片", {})
        original_size = sum(image.size for image in images)
        duplicates = 0
        if (incremental and recovery_stage) or (recovery_stage == "art" and len(images) > 1):
            # 老版本的增量验收仍由这里精简文字。新版已在各传输共用的中间件执行。
            messages, duplicates = await asyncio.to_thread(
                _deduplicate_results, request.messages, images, snapshots, merge_text=incremental and compact_text)
            if incremental and compact_text:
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
        messages, stats = await asyncio.to_thread(
            _project, request.messages, images, has_new_images, before, context, budget, retry_step, reduced_calls)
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
