"""使用只读输入、无网络沙箱及独立工具环境导出 Unity WebGL 美术资源。"""

import asyncio
import hashlib
import json
import os
import shutil
import zipfile
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory

from app.services.workflow import import_runtime, project_imports

SKILL = "game-reverse-engineering/modules/unity-extract/SKILL.md"
MAX_BYTES = 512 * 1024**2


def worker_environment() -> Path:
    return Path(os.environ.get("GAME_UNITYPY_ENV", "/opt/game-agent-tools/unitypy"))


def available() -> bool:
    """部署缺少隔离器或可选解析依赖时，能力发现只报告实际状态。"""
    env = worker_environment()
    return bool(shutil.which("bwrap") and (env / "bin/python").is_file()
                and next(env.glob("lib/python*/site-packages/UnityPy/__init__.py"), None))


def sources(profile: dict) -> list[str]:
    if profile.get("source_engine") != "unity":
        return []
    return profile.get("unity_data_paths", [])


async def _run(directory: Path, inputs: dict[str, Path], output: Path, script: str, args: list[str]) -> dict:
    # 仅单个新输出文件可写；宿主工程、凭据以及上一阶段的输出均不会暴露为可写挂载。
    output.touch(exist_ok=False)
    command = import_runtime.sandbox_command(directory, [])
    command.extend(["--remount-ro", "/workspace", "--cap-drop", "ALL",
                    "--ro-bind", str(worker_environment().resolve()), "/opt/unitypy"])
    for dest, path in inputs.items():
        command.extend(["--ro-bind", str(path), dest])
    command.extend(["--bind", str(output), "/result", "--", "prlimit", "--cpu=360",
                    f"--fsize={MAX_BYTES}", "--as=10000000000" if script == "unity-decode.py" else "--as=3221225472",
                    "--", "/opt/unitypy/bin/python", "-I", "/opt/game-agent/" + script, *args])
    try:
        result = await import_runtime.execute_sandbox(command, timeout=390)
    except TimeoutError as error:
        raise ValueError("Unity 资源处理超时，请查看数据入口与容器格式") from error
    if result["exit_code"]:
        raise ValueError("Unity 资源处理失败：" + (result["output"][-650:] or f"进程退出码 {result['exit_code']}"))
    return result


def _publish(archive: Path, workspace: Path) -> tuple[str, str]:
    """仅发布完整归档。路径以内容哈希命名，同字节并发重试可复用同一个文件。"""
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    relative = f"releases/unity-assets-{digest}.zip"
    target = import_runtime.plain_path(workspace, relative)
    target.parent.mkdir(exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
        temporary = Path(tmp.name)
    try:
        shutil.copyfile(archive, temporary)
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return relative, digest


async def export(workspace: Path, profile: dict, source: str = "") -> dict:
    """只接受由导入档案识别到的资源入口。包自带的可选解码器和可信导出器分两次隔离执行。"""
    candidates = sources(profile)
    if not source and len(candidates) == 1:
        source = candidates[0]
    if not source or source not in candidates:
        raise ValueError("请选择导入检查确认的一个 Unity 数据入口：" + "、".join(candidates))
    if not available():
        raise ValueError("服务器的 UnityPy 隔离环境未就绪")
    path = import_runtime.plain_path(workspace, project_imports.relative_path(source))
    if not path.is_file() or path.stat().st_size > MAX_BYTES:
        raise ValueError("Unity 数据文件缺失或超过单次解析上限")
    inputs = {"/input.game": path}
    codec = import_runtime.plain_path(workspace, (Path(source).parent / "payload-decoder.js").as_posix())
    if codec.is_file():
        inputs["/codec.cjs"] = codec
    with TemporaryDirectory() as temp:
        directory = Path(temp)
        decoded, archive = directory / "decoded.data", directory / "assets.zip"
        await _run(directory, inputs, decoded, "unity-decode.py", [])
        with decoded.open("rb") as stream:
            if not stream.read(16).startswith((b"UnityWebData1.0\0", b"UnityFS\0")):
                raise ValueError("解码结果没有 Unity 数据头")
        result = await _run(directory, {"/input.game": decoded}, archive, "unity-export.py", [source])
        summary = json.loads(result["output"].splitlines()[-1])
        with zipfile.ZipFile(archive) as package:
            if not {"manifest.json", "threejs-example.mjs"}.issubset(package.namelist()):
                raise ValueError("Unity 素材交付缺少对象清单或 Three.js 接入示例")
        relative, digest = await asyncio.to_thread(_publish, archive, workspace)
        return {**summary, "path": relative, "sha256": digest, "bytes": archive.stat().st_size}
