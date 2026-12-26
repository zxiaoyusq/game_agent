"""项目路径边界、文件快照与运行输入指纹；根目录由调用方显式提供。"""

import asyncio
import hashlib
import json
import os
from pathlib import Path

from app.services.workflow.artifact_privacy import RetiredArtifacts


async def run_workspace_io(function, /, *args, **kwargs):
    """将工程扫描或归档移出事件循环；取消时等待线程释放工作目录，才允许下一轮接手。"""
    writer = asyncio.create_task(asyncio.to_thread(function, *args, **kwargs))
    try:
        return await asyncio.shield(writer)
    except asyncio.CancelledError:
        # 用户取消与服务关闭可能同时到达。即便多次取消，也不能遗留仍在写原目录的线程。
        finished = asyncio.gather(writer, return_exceptions=True)
        while not finished.done():
            try:
                await asyncio.shield(finished)
            except asyncio.CancelledError:
                continue
        raise


def checked_child(base: Path, relative: str) -> Path:
    """所有输入路径与符号链接解析后仍须位于授权根目录。"""
    path = (base / relative.lstrip("/")).resolve()
    if not path.is_relative_to(base.resolve()):
        raise ValueError("路径超出授权目录")
    return path


def resolve_workspace(root: Path, relative: str) -> Path:
    """只接受 games 内的独立目录；拒绝根目录、符号链接和目录穿越。"""
    raw = Path(relative)
    path = (root / raw).resolve()
    games = (root / "games").resolve()
    if raw.is_absolute() or not path.is_relative_to(games) or path == games or ".." in raw.parts:
        raise ValueError("项目工作区必须是 games/ 下的独立目录")
    cursor = root
    for part in raw.parts:
        cursor = cursor / part
        if cursor.is_symlink():
            raise ValueError("项目工作区不能使用符号链接")
    return path


def normalize_reference(root: Path, path: str) -> str:
    """接受相对 ref/ 的路径或显式 ref/ 前缀，拒绝绝对路径和目录穿越。"""
    raw = Path(path)
    if raw.is_absolute() or ".." in raw.parts:
        raise ValueError("参考资料必须位于工程 ref/ 目录内")
    relative = raw.relative_to("ref").as_posix() if raw.parts and raw.parts[0] == "ref" else raw.as_posix()
    checked_child(root / "ref", relative)
    return relative


def snapshot(workspace: Path) -> dict[str, str]:
    """记录源文件哈希，忽略依赖、缓存及大型构建输出。"""
    excluded = {".game-agent", "node_modules", ".git", ".cache", "dist", "build", "temp", "library"}
    result = {}
    for directory, dirs, files in os.walk(workspace):
        dirs[:] = [name for name in dirs if name not in excluded and not (Path(directory) / name).is_symlink()]
        for name in files:
            path = Path(directory) / name
            if not path.is_symlink() and path.stat().st_size < 5_000_000:
                result[path.relative_to(workspace).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
    return RetiredArtifacts.load_current().game_inputs(result)


SOURCE_EXCLUDED_DIRECTORIES = {
    "workflow", "evidence", "node_modules", ".git", ".cache", "dist", "build", "releases", "temp", "library",
    "coverage", "test-results", "playwright-report", "reports", "docs", "__pycache__",
}


def is_source_path(relative: str) -> bool:
    """当前文件扫描与旧快照重建共用范围，避免升级改变历史指纹的含义。"""
    path = Path(relative)
    return not SOURCE_EXCLUDED_DIRECTORIES.intersection(path.parts[:-1]) and path.suffix.lower() not in {".md", ".log"}


def source_snapshot(workspace: Path) -> dict[str, str]:
    """逐文件记录真实运行输入及测试脚本；报告、证据、依赖、构建输出不计入。

    与产物快照不同，此处不设单文件大小限制，确保大型引擎与资源同样参与校验。
    """
    from app.services.workflow.import_runtime import import_record, npm_build
    imported = import_record(workspace)
    excluded = SOURCE_EXCLUDED_DIRECTORIES | {".game-agent"}
    output = None
    if imported:
        # 原工程的 docs、build 等目录可能就是源码；只排除真实构建输出与平台资料。
        excluded = {"node_modules", ".git", ".cache", ".game-agent", "workflow", "evidence", "releases"}
        output = imported["source_import"]["output_dir"]
    # 对直接维护网页的任务，dist 是可编辑输入而非可丢弃的构建缓存。
    static = not imported and workspace.parent.name == "standalone" and not npm_build(workspace)
    if static:
        excluded = excluded - {"dist"}
    entries = {}
    for directory, dirs, files in os.walk(workspace):
        for name in dirs:
            if name not in excluded and (Path(directory) / name).is_symlink():
                raise ValueError("运行输入目录不能使用未纳入指纹的符号链接")
        dirs[:] = [name for name in dirs if name not in excluded and not (Path(directory) / name).is_symlink()]
        for name in files:
            path = Path(directory) / name
            relative = path.relative_to(workspace).as_posix()
            if (output and relative.startswith(output + "/")) or (not imported and path.suffix.lower() in {".md", ".log"}):
                continue
            # 内部符号链接内容也影响运行；指向工作区外的链接拒绝参与可信验证。
            resolved = path.resolve()
            if not resolved.is_relative_to(workspace.resolve()):
                raise ValueError("运行输入包含指向工作区外的文件链接")
            with resolved.open("rb") as stream:
                entries[relative] = hashlib.file_digest(stream, "sha256").hexdigest()
    return RetiredArtifacts.load_current().game_inputs(entries)


def fingerprint_snapshot(entries: dict[str, str]) -> str:
    """沿用既有序列化规则；完整快照与旧版源码指纹可以直接核对。"""
    return hashlib.sha256(json.dumps(entries, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def source_fingerprint(workspace: Path) -> str:
    """对当前完整输入生成指纹，测试阶段新增脚本也必须参与最终验收。"""
    return fingerprint_snapshot(source_snapshot(workspace))

