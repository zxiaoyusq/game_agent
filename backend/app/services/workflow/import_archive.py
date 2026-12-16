"""工程 ZIP 的路径、字节和入口校验与受限解压。这里不访问上传回执，也不执行包内程序。"""

from __future__ import annotations

import hashlib
import json
import shutil
import stat
import zipfile
from pathlib import Path, PurePosixPath

from app.services.workflow import project_engines

MAX_UPLOAD_BYTES = 500_000_000  # 页面和协议统一使用十进制 MB，恰好 500 MB。
MAX_EXPANDED_BYTES = 2_000_000_000
MAX_ENTRIES = 50_000
MAX_MEMBER_BYTES = 500_000_000
SKIP_DIRS = {".git", "node_modules", "__MACOSX", ".cache", "__pycache__", "Library", "Temp"}
SECRET_NAMES = {".env", ".npmrc", "auth.json", "credentials.json", "id_rsa", "id_ed25519"}
RESERVED_DIRS = {"workflow", "evidence", "releases", ".game-agent"}


def relative_path(value: str, *, empty: bool = False) -> str:
    """保留正常隐藏配置，拒绝跨平台路径穿越、控制符和歧义路径。"""
    if empty and value in ("", "."):
        return ""
    if not value or "\\" in value or ":" in value or len(value) > 1024 or any(ord(c) < 32 for c in value):
        raise ValueError("工程路径必须是 ZIP 内的普通相对路径")
    parts = value.rstrip("/").split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError("工程路径不能包含绝对路径或上级目录")
    return "/".join(parts)


def skip_import_path(name: str) -> bool:
    """忽略依赖、缓存及私密配置，保留 .env 示例文件。"""
    parts = PurePosixPath(name).parts
    return bool(set(parts) & SKIP_DIRS) or any(
        part in SECRET_NAMES or (part.startswith(".env.") and part not in {".env.example", ".env.sample"})
        for part in parts
    )


def _file_digest(archive: zipfile.ZipFile, info: zipfile.ZipInfo) -> str:
    """流式读到末尾以触发 CRC 核验，同时检查真实字节数和清单声明。"""
    digest, size = hashlib.sha256(), 0
    with archive.open(info) as stream:
        while chunk := stream.read(1024 * 1024):
            size += len(chunk)
            if size > info.file_size or size > MAX_MEMBER_BYTES:
                raise ValueError("ZIP 文件实际大小超过声明")
            digest.update(chunk)
    if size != info.file_size:
        raise ValueError("ZIP 文件长度不符")
    return digest.hexdigest()


def archive_manifest(path: Path) -> dict:
    """流式校验所有条目和 CRC；上传保存后不执行包内程序。"""
    files, skipped, seen, total = [], [], set(), 0
    with zipfile.ZipFile(path) as archive:
        if len(archive.infolist()) > MAX_ENTRIES:
            raise ValueError("ZIP 条目超过 50000 个")
        for info in archive.infolist():
            name = relative_path(info.filename)
            canonical = name.casefold()
            mode = info.external_attr >> 16
            if canonical in seen or stat.S_ISLNK(mode) or stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError("ZIP 含重复名称、大小写冲突、符号链接或特殊文件")
            seen.add(canonical)
            if info.flag_bits & 1:
                raise ValueError("工程 ZIP 不能加密")
            total += info.file_size
            if total > MAX_EXPANDED_BYTES or info.file_size > MAX_MEMBER_BYTES:
                raise ValueError("工程展开上限 2 GB，单个文件上限 500 MB")
            if info.file_size > max(info.compress_size, 1) * 1000:
                raise ValueError("工程 ZIP 条目压缩比例异常")
            if info.is_dir():
                continue
            if skip_import_path(name):
                skipped.append(name)
                continue
            files.append({"path": name, "bytes": info.file_size, "sha256": _file_digest(archive, info)})
    names = {item["path"].casefold() for item in files}
    for item in files:
        parents = PurePosixPath(item["path"]).parents
        if any(parent.as_posix().casefold() in names for parent in parents if str(parent) != "."):
            raise ValueError("ZIP 中的文件与目录冲突")
    if not files:
        raise ValueError("ZIP 没有可导入的工程文件")
    return {"files": files, "skipped": skipped, "expanded_bytes": total}


def _read_package(archive: zipfile.ZipFile, filename: str) -> dict:
    """只有当前根目录的 package.json 需要完整解析，其他标记只读取文件头。"""
    info = archive.getinfo(filename)
    if info.file_size > 2_000_000:
        raise ValueError("package.json 过大")
    package = json.loads(archive.read(info))
    if not isinstance(package, dict):
        raise ValueError("package.json 必须是对象")
    if not isinstance(package.get("scripts") or {}, dict):
        raise ValueError("package.json 中的 scripts 必须是对象")
    return package


def inspect_archive(source: Path, files: list[dict], project_root: str | None) -> dict:
    """仅探测选定工程的引擎和构建能力。候选不唯一时不替用户选目录。"""
    names = {item["path"] for item in files}
    candidates = project_engines.candidate_roots(names)
    if project_root is not None:
        selected = relative_path(project_root, empty=True)
    else:
        selected = candidates[0] if len(candidates) == 1 else None
    result = {"candidates": candidates, "project_root": selected, "needs_root": selected is None}
    if selected is None:
        return result
    prefix = selected + "/" if selected else ""
    subset = {name[len(prefix):] for name in names if name.startswith(prefix)}
    if not subset:
        raise ValueError("选定工程根目录没有文件")
    with zipfile.ZipFile(source) as archive:
        package = _read_package(archive, prefix + "package.json") if "package.json" in subset else {}
        scripts = package.get("scripts") or {}
        build = bool(isinstance(scripts.get("build"), str) and scripts["build"].strip())

        def read_head(name: str) -> str:
            with archive.open(prefix + name) as stream:
                return stream.read(64 * 1024).decode("utf-8-sig", errors="replace")

        profile = project_engines.detect_engine(subset, package, read_head, npm_build=build)
    editor = profile["package_form"] in {"editor-source", "source-and-export"}
    runnable = build or ("index.html" in subset and not editor)
    if build:
        engine = "npm-web"
    elif runnable:
        engine = "static-web"
    elif editor or "project.json" in subset:
        engine = "editor-project"
    else:
        engine = "unknown"
    result.update(engine=engine, engine_profile=profile, scripts=sorted(scripts), suggested_output_dir="dist" if build else "",
                  supported=runnable, importable=runnable or editor, has_lock="package-lock.json" in subset,
                  file_count=len(subset))
    return result


def extract_files(source: Path, digest: str, workspace: Path, project_root: str, files: dict[str, str]) -> None:
    """复核原包摘要，并从同一个文件描述符解压选定清单，避免两次打开路径读到不同版本。"""
    prefix = project_root + "/" if project_root else ""
    with source.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
            raise ValueError("上传工程文件已改变，请重新上传")
        stream.seek(0)
        with zipfile.ZipFile(stream) as archive:
            for name in files:
                destination = workspace / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                info = archive.getinfo(prefix + name)
                with archive.open(info) as incoming, destination.open("xb") as target:
                    shutil.copyfileobj(incoming, target, 1024 * 1024)
                # 保留脚本的可执行性，不继承归属、特殊位或任意写权限。
                executable = (info.external_attr >> 16) & 0o111
                destination.chmod(0o755 if executable else 0o644)
