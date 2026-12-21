"""按运行清点和比较游戏素材。只返回摘要或一页元数据，不签发写入、构建或验收凭据。"""

import hashlib
import json
import os
import stat
from collections.abc import Callable
from contextlib import ExitStack
from pathlib import Path

from langchain_core.tools import BaseTool, tool

from app.services.workflow import import_archive, import_runtime
from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.validation import ASSET_SUFFIXES

_SUFFIXES = ASSET_SUFFIXES | {".json"}
_MAX_ENTRIES = import_archive.MAX_ENTRIES
_MAX_BYTES = import_archive.MAX_UPLOAD_BYTES
_PAGE_BYTES = 16_000


def _excluded(path: Path, source: dict | None) -> bool:
    """输入清单与当前目录使用同一筛选条件。导入工程的 build 可能就是游戏原件。"""
    if any(part.startswith(".") or part in import_archive.RESERVED_DIRS for part in path.parts):
        return True
    if path.name.casefold() in import_archive.SECRET_NAMES or import_archive.skip_import_path(path.as_posix()):
        return True
    if source:
        output = source.get("output_dir")
        return bool(output and path.is_relative_to(output))
    return bool({"build", "dist", "library", "temp"}.intersection(path.parts))


def _stamp(info: os.stat_result) -> tuple:
    return info.st_dev, info.st_ino, info.st_size, info.st_ctime_ns, info.st_mtime_ns


def _digest(fd: int, filename: str, info: os.stat_result, previous: tuple | None) -> str:
    """同名文件可能已被替换，读取前后及翻页时均核对文件身份。"""
    stamp = _stamp(info)
    if previous and _stamp(previous[0]) == stamp:
        return previous[1]
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(filename, flags, dir_fd=fd), "rb") as stream:
        if _stamp(os.fstat(stream.fileno())) != stamp:
            raise ValueError("清点期间资源已被替换，请重试")
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if _stamp(os.fstat(stream.fileno())) != stamp:
            raise ValueError("清点期间资源已变更，请重试")
        return digest


def _scan(workspace: Path, directory: Path, source: dict | None, cache: dict, retired: RetiredArtifacts) -> dict:
    """按目录描述符遍历，不跟随链接。缓存仅在本次图内共享，每次按文件身份和变更时间复核。"""
    def fail(error):
        raise error

    if _excluded(directory, source) or len(directory.parts) > 64:
        raise ValueError("请指定工作区内的普通游戏资源目录")
    seen = total = 0
    current = {}
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    try:
        with ExitStack() as opened:
            root = os.open(workspace, flags)
            opened.callback(os.close, root)
            for part in directory.parts:
                root = os.open(part, flags, dir_fd=root)
                opened.callback(os.close, root)
            for name, dirs, files, fd in os.fwalk(".", dir_fd=root, onerror=fail):
                parent = directory / name
                seen += len(dirs) + len(files)
                if seen > _MAX_ENTRIES or len(parent.parts) > 64:
                    raise ValueError("目录条目过多或层级过深，请缩小清点范围")
                dirs[:] = [part for part in dirs if not _excluded(parent / part, source)]
                # 避免 fwalk 静默跳过目录链接，导致清单比对误报整目录被删除。
                if any(stat.S_ISLNK(os.stat(part, dir_fd=fd, follow_symlinks=False).st_mode) for part in dirs):
                    raise ValueError("资源目录不能含链接")
                for filename in files:
                    path = parent / filename
                    if path.suffix.lower() not in _SUFFIXES or _excluded(path, source):
                        continue
                    relative = import_archive.relative_path(path.as_posix())
                    info = os.stat(filename, dir_fd=fd, follow_symlinks=False)
                    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                        raise ValueError("只允许清点普通资源文件，不能使用链接")
                    total += info.st_size
                    if total > _MAX_BYTES:
                        raise ValueError("资源总量过大，请分目录清点")
                    current[relative] = (info, _digest(fd, filename, info, cache.get(relative)))
    except OSError as exc:
        raise ValueError("资源目录不存在、含链接或文件无法读取，请核对路径") from exc
    # 只保留最近一次扫描，避免翻页重读大文件或多次切换目录时无界累积。
    cache.clear()
    cache.update(current)
    return {name: {"path": name, "size": info.st_size, "sha256": digest}
            for name, (info, digest) in sorted(current.items()) if not retired.matches(name, digest)}


def _page(emit: Callable, tool_name: str, summary: dict, rows: list, offset: int, limit: int) -> str:
    """默认仅返回汇总。行数和编码字节双重限制，翻页按实际返回的条数推进。"""
    entries = []
    remaining = _PAGE_BYTES
    offset = min(offset, len(rows))
    for row in rows[offset:offset + limit]:
        remaining -= len(json.dumps(row, ensure_ascii=False).encode()) + 2
        if remaining < 0:
            break
        entries.append(row)
    end = offset + len(entries)
    result = {**summary, "total": len(rows), "offset": offset, "returned": len(entries),
              "next_offset": end if limit and end < len(rows) else None}
    emit("asset_batch_read", "已完成资源批量只读分析", {"tool": tool_name, **result})
    return json.dumps({**result, "entries": entries}, ensure_ascii=False)


def create_batch_read_tools(workspace: Path, run: dict, emit: Callable) -> list[BaseTool]:
    """共用本次运行的工作区、冻结输入和临时摘要，模型不能指定其他项目或自造比对基线。"""
    source = run.get("source_import")
    cache = {}

    def inventory(directory: str, offset: int, limit: int):
        if offset < 0 or not 0 <= limit <= 100:
            raise ValueError("offset 须非负，limit 为 0 至 100")
        folder = Path(import_archive.relative_path(directory, empty=True))
        retired = RetiredArtifacts.load_current()
        return folder, _scan(workspace, folder, source, cache, retired), retired

    @tool
    def batch_inspect_assets(directory: str = "", offset: int = 0, limit: int = 0, deduplicate: bool = False) -> str:
        """统计相对目录内的游戏素材和 JSON。limit=0 仅汇总，1~100 按 next_offset 翻页。deduplicate 按 SHA256 仅列首个路径。"""
        folder, assets, _ = inventory(directory, offset, limit)
        unique = {}
        for item in assets.values():
            unique.setdefault(item["sha256"], item)
        summary = {"directory": folder.as_posix(), "files": len(assets), "unique": len(unique),
                   "duplicates": len(assets) - len(unique), "bytes": sum(row["size"] for row in assets.values())}
        rows = list(unique.values() if deduplicate else assets.values())
        return _page(emit, "batch_inspect_assets", summary, rows, offset, limit)

    @tool
    def compare_asset_manifests(directory: str = "", offset: int = 0, limit: int = 0) -> str:
        """比较当前资源与导入原件或独立副本冻结清单。非导入工程按运行初始快照比对。limit=0 仅汇总，1~100 按 next_offset 翻页查看差异。"""
        folder, assets, retired = inventory(directory, offset, limit)
        baseline = (import_runtime.import_record(workspace) or {}).get("files") if source else run.get("initial_snapshot")
        if baseline is None:
            raise ValueError("缺少冻结输入清单，无法比对资源")
        if len(baseline) > _MAX_ENTRIES:
            raise ValueError("冻结输入清单条目过多，无法批量比对")
        before = {name: digest for name, digest in baseline.items()
                  if (path := Path(name)).is_relative_to(folder) and path.suffix.lower() in _SUFFIXES
                  and not _excluded(path, source) and not retired.matches(name, digest)}
        # 初始快照忽略大文件，缺记录不能直接认作新增。
        new = "added" if source else "untracked"
        counts = dict.fromkeys((new, "modified", "deleted", "unchanged"), 0)
        rows = []
        for name in sorted(before.keys() | assets.keys()):
            old = before.get(name)
            current = assets.get(name, {}).get("sha256")
            if old == current:
                counts["unchanged"] += 1
                continue
            change = new if old is None else "deleted" if current is None else "modified"
            counts[change] += 1
            rows.append({"path": name, "change": change, "previous_sha256": old, "sha256": current})
        summary = {"directory": folder.as_posix(), **counts}
        if not source:
            summary["note"] = "初始快照忽略大文件，untracked 仅表示初始清单未记录。"
        return _page(emit, "compare_asset_manifests", summary, rows, offset, limit)

    return [batch_inspect_assets, compare_asset_manifests]
