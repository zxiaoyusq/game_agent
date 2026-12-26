"""识别工作区里的开发构建与版本，只开放浏览器需要的静态文件。"""

import hashlib
import os
import posixpath
import re
import stat
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import BinaryIO
from urllib.parse import quote, unquote, urlsplit

from app.services import unity_web
from app.services.workflow.game_delivery import version_build
from app.services.workflow.publishing import PRIVATE_FILENAMES, STATIC_SUFFIXES, is_build_companion, is_h5_bundle
from app.services.workflow.web_resources import HTMLResources
from app.services.workflow.workspace import checked_child

EXCLUDED_DIRECTORIES = {"node_modules", "workflow", "evidence", "tests", "reports", "coverage",
                        "releases", "conversation_history", "test-results", "playwright-report"}


def _preview_resource(base: Path, relative: Path) -> bool:
    """导入暂存已按引擎过滤。直接读取原目录时还须存在同目录的 Unity 加载器。"""
    if relative.suffix.lower() in STATIC_SUFFIXES:
        return True
    # 私有 H5 验收分包仅在冻结的已核对目录提供。未交付的工作目录及普通 ZIP 仍不可读。
    if is_h5_bundle(relative):
        return (base.parts[-2:] == (".game-agent", "build") and len(base.parts) >= 5
                and base.parts[-5] == "inputs" and re.fullmatch(r"[a-f0-9]{64}", base.parts[-3]) is not None)
    if not unity_web.is_build_asset(relative):
        return False
    if base.parts[-2:] == (".game-agent", "build"):
        return True
    folder = base / relative.parent
    return not folder.is_symlink() and any(
        (file.name.lower().endswith(".loader.js") or file.name.lower() == "unityloader.js")
        and not file.is_symlink() and file.is_file() for file in folder.iterdir())


def _static_path(base: Path, relative: str) -> Path:
    """目录、后缀和私有文件的规则同时用于预览描述和实际文件读取。"""
    raw = Path(relative)
    if (raw.is_absolute() or ".." in raw.parts or any(
            part.startswith(".") or part in EXCLUDED_DIRECTORIES for part in raw.parts)
            or is_build_companion(raw) or raw.name.lower() in PRIVATE_FILENAMES
            or not _preview_resource(base, raw)):
        raise ValueError("该文件不能作为游戏静态资源预览")
    return raw


def preview_file(base: Path, relative: str) -> Path:
    """预览只读静态构建，不能借入口读取凭据、隐藏文件或外部链接。"""
    raw = _static_path(base, relative)
    cursor = base
    for part in raw.parts:
        cursor /= part
        if cursor.is_symlink():
            raise ValueError("游戏预览不能经过符号链接")
    target = checked_child(base, relative)
    if not target.is_file():
        raise FileNotFoundError("游戏构建文件不存在")
    return target


def describe_preview(project_id: str, base: Path, entry: str, *, url_prefix: str | None = None,
                     frozen_revision: str | None = None) -> dict:
    """版本覆盖 JS、CSS、贴图等全部静态文件，日志变化不会触发游戏重载。

    文件至少静置一秒且 HTML 的本地资源齐全后才提供新版本；这仅表示可以
    加载开发预览，不代替正式的规则测试、浏览器验收或发布门禁。
    """
    waiting = {"status": "waiting", "url": None, "revision": None}
    try:
        index = preview_file(base, entry)
        if not index.stat().st_size:
            return {**waiting, "reason": "正在写入游戏入口"}
        prefix = url_prefix or f"/api/workflow/projects/{project_id}/preview"
        if frozen_revision:
            # 只有归档完成的不可变版本才能走这里。避免用户首次点开时再等待文件静置或逐个扫描。
            return {"status": "ready", "url": f"{prefix}/{quote(entry)}", "revision": frozen_revision}
        records = []
        latest = 0
        for directory, names, filenames in os.walk(base, followlinks=False):
            names[:] = sorted(name for name in names if not name.startswith(".")
                              and name not in EXCLUDED_DIRECTORIES and not (Path(directory) / name).is_symlink())
            for name in sorted(filenames):
                file = Path(directory) / name
                if (is_build_companion(file) or file.is_symlink() or name.startswith(".") or name.lower() in PRIVATE_FILENAMES
                        or not _preview_resource(base, file.relative_to(base))):
                    continue
                stat = file.stat()
                latest = max(latest, stat.st_mtime_ns)
                records.append(f"{file.relative_to(base).as_posix()}:{stat.st_size}:{stat.st_mtime_ns}")
                if len(records) > 10000:
                    return {**waiting, "reason": "构建文件过多，请检查输出目录"}
        if time.time_ns() - latest < 1_000_000_000:
            return {**waiting, "reason": "构建正在更新，准备好后自动加载"}
        parser = HTMLResources()
        parser.feed(index.read_text(encoding="utf-8"))
        for _, reference in parser.references:
            parsed = urlsplit(reference)
            if parsed.scheme or parsed.netloc or not parsed.path:
                continue
            # 同域名根路径不是当前构建的相对路径，交给浏览器正常解析。
            if parsed.path.startswith("/"):
                continue
            relative = posixpath.normpath(posixpath.join(posixpath.dirname(entry), unquote(parsed.path)))
            preview_file(base, relative)
        revision = hashlib.sha256("\n".join(records).encode()).hexdigest()[:20]
        return {"status": "ready", "url": f"{prefix}/{quote(entry)}",
                "revision": revision, "file_count": len(records),
                "updated_at": datetime.fromtimestamp(latest / 1e9, timezone.utc).isoformat()}
    except (FileNotFoundError, ValueError, OSError, UnicodeError):
        return {**waiting, "reason": "等待完整的游戏构建，生成后自动加载"}


def standalone_build_directory(store: Path, run_id: str) -> Path:
    """认运行副本旁由平台冻结的导入标记。只读两种正式构建目录，不把源码目录映射为站点。"""
    from app.services.workflow.import_runtime import plain_path

    directory = plain_path(store, f"inputs/{run_id}/standalone")
    imported = plain_path(directory, "import.json").is_file()
    return plain_path(directory, "workspace/.game-agent/build" if imported else "workspace/dist")


def open_standalone_asset(store: Path, run_id: str, relative: str) -> BinaryIO:
    digest, separator, path = relative.partition("/")
    if separator and re.fullmatch(r"[0-9a-f]{64}", digest):
        base = version_build(store, {"run_id": run_id, "build_sha256": digest})
        relative = path
    else:
        # 原先的开发预览和旧任务不带版本号。
        base = standalone_build_directory(store, run_id)
    return open_preview_asset(store, base / _static_path(base, relative))


def open_preview_asset(root: Path, asset: Path) -> BinaryIO:
    """从可信根目录逐级打开已获准的静态文件。目录同时换版时仍只读取原描述符。"""
    path = asset.relative_to(root)
    if not path.name or ".." in path.parts:
        raise ValueError("游戏资源路径无效")
    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open(root, directory_flags)
    try:
        for part in path.parts[:-1]:
            child = os.open(part, directory_flags, dir_fd=directory)
            os.close(directory)
            directory = child
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
        stream = os.fdopen(fd, "rb")
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            stream.close()
            raise ValueError("该资源不是可预览的普通文件")
        return stream
    finally:
        os.close(directory)


def standalone_preview(store: Path, run: dict, session_token: str) -> dict:
    """老任务与新任务直接读取各自磁盘上的构建。浏览器轮询期间不运行构建脚本。"""
    from app.services.auth import run_preview_ticket
    from app.services.workflow.project_engines import host_bound_source

    # 直接打开这类入口只会离开本地预览，不给用户展示可试玩的状态。
    if not run.get("delivery_check") and host_bound_source(run.get("source_import")):
        return {"status": "unavailable", "url": None, "revision": None,
                "reason": "原包依赖原站，无法独立试玩。请提供可独立运行的工程。"}
    run_id = run["id"]
    try:
        ticket = run_preview_ticket(session_token, run_id)
        prefix = f"/api/workflow/runs/{run_id}/preview/{ticket}"
        check = run.get("delivery_check")
        if check and run.get("status") == "completed":
            base = version_build(store, {**check, "run_id": run_id})
            prefix += "/" + check["build_sha256"]
            result = describe_preview(run["project_id"], base, check["entry"], url_prefix=prefix,
                                      frozen_revision=check["build_sha256"])
        else:
            base = standalone_build_directory(store, run_id)
            # 使用导入时的真实入口，保留子目录 HTML 中资源相对地址的含义。
            entry = (run.get("source_import") or {}).get("entry") or "index.html"
            result = describe_preview(run["project_id"], base, entry, url_prefix=prefix)
    except (OSError, ValueError):
        result = {"status": "waiting", "url": None, "revision": None, "reason": "本次运行的构建目录不可读取"}
    if result["status"] != "ready" and run.get("status") in {"completed", "failed", "cancelled", "interrupted"}:
        return {**result, "status": "unavailable", "reason": "本次运行没有完整的可试玩构建，可在任务产物中查看交付。"}
    return result
