"""在浏览器离线执行工程的图片预处理脚本，校验每个结果后生成独立 WebP 运行资源。"""

import hashlib
import json
import os
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from app.services.workflow import import_runtime, recovery_checks
from app.services.workflow.art_processing import MAX_IMAGE_BYTES, decode_art_image
from app.services.workflow.package_images import encode_checked
from app.services.workflow.workspace import run_workspace_io

SCRIPT = "scripts/package-bake.mjs"
_NAME = re.compile(r"[A-Za-z0-9_-]{1,80}\.png")


def _collect(workspace: Path, folder: str, quality: int) -> dict[str, bytes]:
    """宿主仅信任重新验证过的普通 PNG，文件名、大小、像素数和透明度均独立复核。"""
    root = import_runtime.plain_path(workspace, folder)
    if not root.is_dir():
        raise ValueError("未收到预处理图片，请核对隔离浏览器脚本版本")
    images = {}
    pixels = size = 0
    for item in root.iterdir():
        if len(images) >= 128 or not _NAME.fullmatch(item.name):
            raise ValueError("预处理只允许 1 至 128 张名称合法的 PNG")
        path = import_runtime.plain_path(root, item.name)
        if not path.is_file() or path.stat().st_nlink != 1 or not 0 < path.stat().st_size <= MAX_IMAGE_BYTES:
            raise ValueError("预处理结果必须是 10 MB 以内的普通文件")
        data = path.read_bytes()
        size += len(data)
        if size > 64_000_000 or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("预处理仅支持 PNG 且合计不得超过 64 MB")
        image, source = decode_art_image(data)
        with image:
            pixels += image.width * image.height
            if source != "PNG" or pixels > 64_000_000:
                raise ValueError("预处理仅支持合计不超过 6400 万像素的 PNG")
            # 此处输出使用统一的 WebP 后缀，微小图片即使 PNG 更小也不能混入其他格式。
            images[f"public/baked/{item.stem}.webp"] = encode_checked(image, "WEBP", quality=quality, lossless=False)
    if not images:
        raise ValueError("预处理未返回图片")
    return images


def _save(workspace: Path, run: dict, images: dict[str, bytes], emit, quality: int) -> dict:
    """整批预检碰撞。只有本任务自己生成且字节未变的文件可以原位重新生成。"""
    previous = {}
    for event in run.get("events", []):
        if event["type"] == "package_assets_baked":
            previous.update(event["data"]["files"])
    protected = set(run["source_import"].get("preserve_paths", ()))
    hashes = {name: hashlib.sha256(data).hexdigest() for name, data in images.items()}
    summary = {"count": len(images), "bytes": sum(map(len, images.values())), "quality": quality}
    def check(name: str) -> Path:
        target = import_runtime.plain_path(workspace, name)
        if name in protected:
            raise ValueError(f"预处理不能写入受保护的路径 {name}")
        if target.exists() and (not target.is_file() or name not in previous or target.stat().st_nlink != 1
                                or target.stat().st_size > MAX_IMAGE_BYTES
                                or hashlib.sha256(target.read_bytes()).hexdigest() != previous[name]):
            raise ValueError(f"已有文件无法覆盖，请改用新名称 {name}")
        return target

    targets = {name: check(name) for name in images}
    # 先写完所有候选再落到运行目录。写入或记录异常时撤回本批变化，避免半成品阻碍重试。
    output = import_runtime.plain_path(workspace, "public/baked")
    output.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(prefix=".bake-", dir=output) as folder:
        staging = Path(folder)
        for name, target in targets.items():
            (staging / target.name).write_bytes(images[name])
        written = {}
        try:
            for name in targets:
                target = check(name)
                candidate = staging / target.name
                if not target.exists():
                    os.link(candidate, target)
                    written[target] = None
                    continue
                backup = staging / (target.name + ".old")
                os.link(target, backup)
                candidate.replace(target)
                written[target] = backup
            emit("package_assets_baked", "已生成预处理 WebP 运行资源", {**summary, "files": hashes})
        except Exception:
            for target, backup in written.items():
                if backup is None:
                    target.unlink(missing_ok=True)
                else:
                    backup.replace(target)
            raise
    return {**summary, "paths": sorted(hashes)}


async def bake_assets(workspace: Path, run: dict, emit, *, quality: int = 84) -> dict:
    """空白文档只导入预处理模块，执行器和浏览器沿用现有隔离策略，不执行游戏入口。"""
    settings = run.get("source_import") or {}
    if (run.get("stage") not in {"code", "art"} or run.get("runtime_only")
            or settings.get("engine") != "static-web" or settings.get("output_dir") != ""):
        raise ValueError("图片预处理仅用于静态 H5 根工程的开发或美术阶段")
    if type(quality) is not int or not 1 <= quality <= 100:
        raise ValueError("WebP 质量须为 1 至 100 的整数")
    if not import_runtime.plain_path(workspace, SCRIPT).is_file():
        raise ValueError(f"请先编写 {SCRIPT} 并默认导出异步函数")
    await run_workspace_io(import_runtime.stage_build, workspace, settings)
    await recovery_checks.ensure_browser(workspace)
    folder = "evidence/bake/" + uuid4().hex
    plan = json.dumps({"mode": "bake", "directory": folder})
    try:
        result = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs", plan], timeout=120)
        if result["exit_code"]:
            raise ValueError("图片预处理失败 " + result["output"][-1200:])
        images = await run_workspace_io(_collect, workspace, folder, quality)
        return await run_workspace_io(_save, workspace, run, images, emit, quality)
    finally:
        # 保留正式试玩报告，只移除平台本次随机分配的中间目录，拒绝经过符号链接。
        path = import_runtime.plain_path(workspace, folder)
        if path.is_dir():
            await run_workspace_io(shutil.rmtree, path)
