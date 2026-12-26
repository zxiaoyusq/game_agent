"""生产工具：显式安装网页验收依赖、调用服务器图片服务，不借模型身份访问宿主工具。"""

import asyncio
import hashlib
import io
import json
from pathlib import Path
from time import monotonic
from uuid import uuid4

from langchain_core.tools import tool
from pydantic import StrictInt

from app.services.art_image import ImageQuality, ImageSize
from app.services.workflow import image_budget, import_runtime
from app.services.workflow.model_runtime import safe_error
from app.services.workflow.recovery_validation import recovery_input
from app.services.workflow.skill_routing import STORE
from app.services.workflow.verification_policy import relaxed_verification
from app.services.workflow.workspace import checked_child, run_workspace_io


async def execute_web_command(workspace: Path, run: dict, args: list[str], timeout: int, *, network: bool = False) -> dict:
    """所有工程共用独立构建服务或本地 Bubblewrap，任何失败都不直接执行宿主命令。"""
    return await import_runtime.execute(workspace, args, network=network, timeout=timeout)


def _workspace_path(workspace: Path, relative: str) -> Path:
    """只接受明确的工作区相对路径，拒绝隐藏路径、目录穿越和所有符号链接。"""
    if (not isinstance(relative, str) or not relative or len(relative) > 1024 or "\\" in relative
            or any(ord(char) < 32 for char in relative)
            or any(not part or part.startswith(".") or ":" in part for part in relative.split("/"))):
        raise ValueError("路径必须是工作区内非隐藏的普通相对路径")
    raw = Path(relative)
    if raw.is_absolute() or not raw.parts or any(part.startswith(".") for part in raw.parts):
        raise ValueError("路径必须是工作区内非隐藏的相对路径，不能包含目录穿越")
    if workspace.is_symlink():
        raise ValueError("生产工作区不能使用符号链接")
    cursor = workspace
    for part in raw.parts:
        cursor = cursor / part
        if cursor.is_symlink():
            raise ValueError("生产文件路径不能使用符号链接")
    return checked_child(workspace, relative)


def _read_references(workspace: Path, names: list[str]) -> tuple[list, list]:
    """图片读取和真实格式检查放在工作线程，保留原始像素与引用顺序。"""
    from app.services import art_image
    from app.services.workflow.art_processing import IMAGE_FORMATS, FORMAT_SUFFIXES, MAX_IMAGE_BYTES, decode_art_image

    references = []
    reference_details = []
    for name in names:
        source = _workspace_path(workspace, name)
        suffix = source.suffix.lower()
        if not source.is_file() or suffix not in IMAGE_FORMATS or source.stat().st_size > MAX_IMAGE_BYTES:
            raise ValueError("参考图须为不超过10MB的PNG/JPEG/WebP文件")
        data = source.read_bytes()
        # 原包可能使用.png名保存WebP；按真实编码上传，不改原始文件或像素。
        decoded, actual_format = decode_art_image(data)
        content_type = f"image/{actual_format.lower()}"
        upload_name = source.stem + FORMAT_SUFFIXES[actual_format]
        references.append(art_image.ReferenceImage(upload_name, data, content_type))
        reference_details.append({"path": name, "sha256": hashlib.sha256(data).hexdigest(),
                                  "size": len(data), "width": decoded.width, "height": decoded.height,
                                  "format": actual_format, "content_type": content_type, "upload_filename": upload_name})
        decoded.close()
    return references, reference_details


def _write_asset(workspace: Path, destination: str, content: bytes) -> dict:
    """编码完成后再次核对目录，防止覆盖等待图片服务时已产生的候选。"""
    target = _workspace_path(workspace, destination)
    target.parent.mkdir(parents=True, exist_ok=True)
    _workspace_path(workspace, destination)
    with target.open("xb") as output:
        output.write(content)
    return {"path": target.relative_to(workspace).as_posix(), "size": len(content),
            "sha256": hashlib.sha256(content).hexdigest()}


def _save_generated(workspace: Path, destination: str, raw_image: bytes, run_id: str | None) -> dict:
    """保存和预览共享已验证字节，不重新打开可能被替换的工作区文件。"""
    from PIL import Image

    # 先完成解码和编码再创建文件；API错误或损坏图片不留下伪成功产物。
    with Image.open(io.BytesIO(raw_image)) as image:
        image.load()
        output = io.BytesIO()
        if Path(destination).suffix.lower() == ".webp":
            image.save(output, "WEBP", quality=88, method=6)
        else:
            image.save(output, "PNG")
        width, height = image.size
    content = output.getvalue()
    result = _write_asset(workspace, destination, content)
    if run_id:
        from app.services.workflow.engine import publish_generated_preview
        publish_generated_preview(run_id, result["path"], content)
    return {**result, "width": width, "height": height, "source": "工程图片API真实生成"}


def has_art_work(run: dict) -> bool:
    """制作任务默认可加工图片。实际生图另受服务可用性、预算和用户限制约束。"""
    if run.get("runtime_only") or run.get("read_only"):
        return False
    if run.get("task_route") and run.get("stage") in {"art", "code"}:
        return True
    if run.get("stage") == "art":
        return run.get("context_version") != 2 or recovery_input(run).get("requested_stage") != "code"
    return run.get("stage") == "code" and run.get("execution_mode") == "standalone" and bool(run.get("include_art"))


def _can_check_store(run: dict) -> bool:
    """上架检查仅供新版美术任务选用，不改变普通换皮、代码合并任务或旧检查点。"""
    return (run.get("context_version") == 2 and run.get("stage") == "art" and has_art_work(run)
            and (bool(run.get("task_route")) or STORE in (run.get("skill_paths") or [])))


def _image_generation_block(run: dict) -> str:
    """工具声明和实际调用共用同一限制。只用已有素材时仍允许本地裁切、装配。"""
    if run.get("context_version") != 2:
        return ""
    context = (run.get("skill_selection") or {}).get("context", {})
    if run.get("image_budget") == 0 or context.get("image_generation") is False:
        return "本次任务明确不使用生图服务，请沿用已有素材"
    if run.get("capabilities", {}).get("image_generation") is False:
        return "当前运行没有可用的图片生成服务"
    return ""


def create_production_tools(workspace: Path, run: dict, emit):
    # 同一运行允许同时等待图片服务，文件写入、预览归档和成功回执仍按张串行。
    image_write_lock = asyncio.Lock()

    def can_process_images() -> bool:
        # 升级前创建的任务仅按旧的阶段和开关判断，包括检查点中的待执行调用。
        if run.get("context_version") != 2:
            return run.get("stage") == "art" or bool(run.get("include_art"))
        return has_art_work(run)

    @tool
    async def prepare_web_runtime() -> str:
        """仅代码或测试阶段可用：为本项目安装锁定的Playwright1.63.0浏览器测试依赖；保留package.json脚本，禁用安装生命周期。之后自行编写真实浏览器测试并运行npm run check。"""
        if run.get("source_import"):
            raise ValueError("导入工程使用 prepare_import_browser，不修改原有依赖配置")
        if run.get("stage") not in {"code", "test"}:
            raise ValueError("网页测试依赖只在代码或测试阶段准备")
        if run.get("context_version") == 2 and relaxed_verification(run):
            raise ValueError("本轮无需浏览器验证，不安装测试依赖")
        package = _workspace_path(workspace, "package.json")
        if not package.is_file():
            raise ValueError("请先写入本项目package.json，再准备浏览器测试依赖")
        if not isinstance(json.loads(package.read_text(encoding="utf-8")), dict):
            raise ValueError("package.json必须是JSON对象")
        # npm会写入锁文件和依赖目录，因此这些入口也不能指向工作区外。
        for name in ("package-lock.json", "npm-shrinkwrap.json", "node_modules"):
            _workspace_path(workspace, name)
        args = ["npm", "install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-dev", "--save-exact", "playwright@1.63.0"]
        result = await execute_web_command(workspace, run, args, 180, network=True)
        result.update(output=result["output"][-10000:], dependency="playwright@1.63.0",
                      browser="使用本机已安装的Chromium；npm run check仍须实际启动验证")
        await run_workspace_io(emit, "runtime_prepared", "网页测试依赖准备完成" if result["exit_code"] == 0 else "网页测试依赖安装失败", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def generate_art_image(prompt: str, destination: str, size: ImageSize = "1536x1024",
                                 quality: ImageQuality = "high", reference_paths: list[str] | None = None,
                                 model: str | None = None, preferred_model: str | None = None) -> str:
        """用服务器图片 API 生成或编辑参考图并返回哈希与实际型号。destination 必须是相对工程根、位于 public/assets/ 或 assets/ 下的全新 .png 或 .webp 路径。通常省略型号自动选择。用户要求特定型号传 model，仅表达偏好传 preferred_model，Skill 默认档无需填写。"""
        from app.services import art_image

        if not can_process_images():
            raise ValueError("本次任务不允许生成图片")
        if blocked := _image_generation_block(run):
            raise ValueError(blocked)
        # 制作计划中用户显式选择的型号优先，自动模式不冻结当前默认值。
        selected = run.get("image_model")
        if selected and model is not None and selected != model:
            raise ValueError(f"本次制作计划指定了图片模型 {selected}")
        candidates = art_image.model_candidates(selected or model, preferred_model)
        raw = Path(destination)
        if not (raw.parts[:2] == ("public", "assets") or raw.parts[:1] == ("assets",)):
            raise ValueError("生成图片仅能写入public/assets或assets目录")
        target = _workspace_path(workspace, destination)
        if target.suffix.lower() not in {".webp", ".png"}:
            raise ValueError("输出格式仅支持WebP或PNG")
        if target.exists():
            raise ValueError("目标已存在，请用新的版本文件名保留之前的候选")
        reference_names = reference_paths or []
        if len(reference_names) > 4:
            raise ValueError("一次最多使用4张参考图")
        references, reference_details = await run_workspace_io(_read_references, workspace, reference_names)
        for candidate in candidates:
            route = art_image.provider_info(candidate)
            call_id = uuid4().hex
            if not await image_budget.begin(emit, {
                "destination": destination, "size": size, "quality": quality, "prompt": prompt,
                "references": reference_paths or [], "reference_images": reference_details, "call_id": call_id, **route,
            }):
                return json.dumps({"status": "blocked", "message": "用户未追加生图预算，请使用现有素材。"}, ensure_ascii=False)

            def count_retry(attempt: int) -> None:
                # 网关重试也占一次。余额不足时停止自动重试，避免重放此前的网络请求。
                emit("image_generation_retry", "图片服务准备重试", {"call_id": call_id, "attempt": attempt})

            # 回传真实数值时立即落盘，产物编码或保存失败不撤销已经发生的上游用量。
            def record_usage(usage: dict) -> None:
                emit("image_usage_reported", "图片服务已返回用量", {"usage": usage, "call_id": call_id})

            # 并行图片可能按不同于提交的顺序返回。按请求编号记录网关耗时，不计其他图片写盘的等待时间。
            started = monotonic()
            try:
                options = {"prompt": prompt, "size": size, "quality": quality, "model": candidate,
                           "on_usage": record_usage}
                if "image_budget" in run:
                    options["on_retry"] = count_retry
                if references:
                    raw_image = await art_image.edit(references=references, **options)
                else:
                    raw_image = await art_image.generate(**options)
                elapsed = round(monotonic() - started, 2)
                break
            except art_image.ImageModelUnavailable as error:
                if candidate == candidates[-1]:
                    raise RuntimeError(safe_error(error)) from None
                await run_workspace_io(emit, "image_model_unavailable", "图片网关拒绝此型号，继续尝试已配置的备选型号",
                     {**route, "call_id": call_id})
            except Exception as error:
                raise RuntimeError(safe_error(error)) from None
        async with image_write_lock:
            result = await run_workspace_io(_save_generated, workspace, destination, raw_image, run.get("id"))
            result.update(reference_images=reference_details, call_id=call_id, elapsed_seconds=elapsed, **route)
            await run_workspace_io(emit, "image_generated", "图片API已生成并保存真实资源", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    def process_art_image(source_path: str, destination: str, crop: list[StrictInt] | None = None,
                          target_size: list[StrictInt] | None = None) -> str:
        """美术阶段确定性处理工作区PNG/JPEG/WebP：crop=[x,y,宽,高]精确裁切；可选target_size=[宽,高]等比居中到透明画布。无损PNG/WebP写入public/assets，不覆盖、不拉伸、不自动抠底。"""
        from app.services.workflow.art_processing import IMAGE_FORMATS, MAX_IMAGE_BYTES, process_image_bytes

        if not can_process_images():
            raise ValueError("图片裁切与尺寸装配只允许在美术阶段执行")
        source = _workspace_path(workspace, source_path)
        target = _workspace_path(workspace, destination)
        if Path(destination).parts[:2] != ("public", "assets") or target.suffix.lower() not in {".png", ".webp"}:
            raise ValueError("处理图片仅能写入public/assets内的PNG/WebP文件")
        if target.exists():
            raise ValueError("目标已存在，请使用新的候选文件名，不能覆盖已有美术")
        if not source.is_file() or source.suffix.lower() not in IMAGE_FORMATS or source.stat().st_size > MAX_IMAGE_BYTES:
            raise ValueError("输入须为工作区内不超过10MB的PNG/JPEG/WebP文件")
        content = source.read_bytes()
        processed, details = process_image_bytes(content, output_format=IMAGE_FORMATS[target.suffix.lower()],
                                                  crop=crop, target_size=target_size)
        result = _write_asset(workspace, destination, processed)
        result.update(source_path=source_path, source_sha256=hashlib.sha256(content).hexdigest(),
                      source_bytes=len(content), source="工作区图片确定性裁切与等比装配",
                      provenance="deterministic_image_processing", **details)
        emit("image_processed", "图片已按明确矩形和尺寸处理并保存", result)
        return json.dumps(result, ensure_ascii=False)

    # 老检查点可能有尚未完成的工具调用，需要保留原始工具集合。
    if run.get("context_version") != 2:
        return [prepare_web_runtime, generate_art_image, process_art_image]
    tools = []
    if (run["stage"] in {"code", "test"} and not run.get("read_only")
            and not run.get("source_import") and not relaxed_verification(run)):
        tools.append(prepare_web_runtime)
    if has_art_work(run):
        if not _image_generation_block(run):
            tools.append(generate_art_image)
        tools.append(process_art_image)
    if _can_check_store(run):
        @tool
        def check_store_materials(target: str, slots: list[StrictInt] | None = None, floats: StrictInt = 3,
                                  logo: str | None = None) -> str:
            """可选，只读核对工作区相对目录或 ZIP 内的 AHA 固定 PNG/GIF 文件名、编码和尺寸。slots 是所选版位编号数组（1–9），floats 是浮窗张数（3–5），独立 Logo 用 logo 传游戏名。WebP 和自定义样包不使用本工具。"""
            from app.services.workflow.store_materials import check_delivery

            if not _can_check_store(run):
                raise ValueError("只有选中上架物料的美术任务可以检查交付图片")
            report = check_delivery(_workspace_path(workspace, target), slots or [], floats, logo)
            return json.dumps(report, ensure_ascii=False)

        tools.append(check_store_materials)
    return tools
