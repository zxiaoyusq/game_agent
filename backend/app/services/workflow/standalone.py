"""为独立阶段冻结当前工作区。检查点、原工程清单和可写副本都归属于本次运行。"""

import hashlib
import json
import os
import re
import shutil
import stat
from pathlib import Path
from tempfile import TemporaryDirectory

from app.services.workflow import project_imports
from app.services.workflow.artifact_privacy import RetiredArtifacts


def _scan(source: Path, target: Path | None = None) -> dict:
    """记录普通文件的身份与变更时间；复制时从同一目录描述符读取，避免跟随被替换的链接。"""
    entries = {}
    def raise_error(error):
        raise error

    for directory, dirs, names, directory_fd in os.fwalk(source, onerror=raise_error):
        parent = Path(directory).relative_to(source)
        dirs[:] = [name for name in dirs if name not in project_imports.RESERVED_DIRS
                   and not project_imports.skip_import_path((parent / name).as_posix())]
        entries[parent] = None
        if target is not None:
            (target / parent).mkdir()
        for name in dirs:
            if stat.S_ISLNK(os.stat(name, dir_fd=directory_fd, follow_symlinks=False).st_mode):
                raise ValueError("独立任务的工程输入含有目录链接：" + str(parent / name))
        for name in names:
            relative = parent / name
            if project_imports.skip_import_path(relative.as_posix()):
                continue
            info = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
            if not stat.S_ISREG(info.st_mode):
                raise ValueError(f"独立任务只接受普通文件：{relative}")
            entries[relative] = (info.st_dev, info.st_ino, info.st_size, info.st_ctime_ns)
            if target is not None:
                dest = target / relative
                flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
                with os.fdopen(os.open(name, flags, dir_fd=directory_fd), "rb") as stream, dest.open("xb") as out:
                    opened = os.fstat(stream.fileno())
                    if (opened.st_dev, opened.st_ino) != (info.st_dev, info.st_ino):
                        raise ValueError("复制期间文件已被替换：" + str(relative))
                    shutil.copyfileobj(stream, out, 1024 * 1024)
                dest.chmod(0o755 if info.st_mode & 0o111 else 0o644)
    return entries


def revision_workspace(inputs: Path, source: dict) -> Path:
    """只复用本运行已冻结的同源副本，允许合入后续改动，缺失时不得重建或回退到项目根。"""
    from app.services.workflow.import_runtime import import_record, plain_path

    workspace = plain_path(inputs, "standalone/workspace")
    record = import_record(workspace) if workspace.is_dir() else None
    original = (record or {}).get("source_import") or {}
    if (not original.get("sha256") or not record.get("files")
            or any(source.get(k) != original.get(k) for k in ("upload_id", "sha256", "project_root", "entry"))
            or not plain_path(workspace, source.get("entry") or "index.html").is_file()):
        raise ValueError("原独立任务的工程副本、入口或导入基线缺失或不匹配，不能继续修改")
    return workspace


def prepare_copy(source: Path, directory: Path, project: dict) -> Path:
    """完整副本一次改名生效；恢复沿用同一份。复制期间发生源文件修改时拒绝混合版本。"""
    from app.services.workflow.import_runtime import import_record

    workspace = directory / "workspace"
    if workspace.is_dir():
        return workspace
    directory.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=directory.parent) as temporary:
        staging = Path(temporary) / "standalone"
        target = staging / "workspace"
        staging.mkdir()
        files = _scan(source, target)
        if files != _scan(source):
            raise ValueError("复制期间工程源码发生变化，请在本次运行上重试以获取一致的输入")
        imported = project.get("source_import")
        retired = RetiredArtifacts.load_current()
        protected = set((imported or {}).get("preserve_paths", []))
        # 旧交付被重新导入时，上传原件继续保留。冻结新副本时只剔除可按完整摘要认出的旧工件。
        for relative, stamp in tuple(files.items()):
            name = relative.as_posix()
            if stamp is not None and retired.matches_file(name, target / relative):
                if name in protected:
                    raise ValueError("要求原样保留的文件含已退役的运行工件，请调整保留范围：" + name)
                (target / relative).unlink()
                del files[relative]
        if imported:
            # 原项目声明的保护文件要和上传时一致；副本自己的差异清单以本次输入字节为起点。
            original = import_record(source)
            if not original:
                raise ValueError("导入工程缺少原始文件清单")
            hashes = input_hashes(target, files)
            for name in imported.get("preserve_paths", []):
                if hashes.get(name) != original["files"][name]:
                    raise ValueError("原工程保护文件已发生变化：" + name)
            (staging / "import.json").write_text(json.dumps({"files": hashes, "source_import": imported},
                                                            ensure_ascii=False), encoding="utf-8")
        staging.rename(directory)
    return workspace


def input_hashes(workspace: Path, entries: dict | None = None) -> dict[str, str]:
    """冻结与只读复验用同一清单规则，即使原网页位于 build 等目录也逐文件核验。"""
    result = {}
    for relative, stamp in (entries if entries is not None else _scan(workspace)).items():
        if stamp is not None:
            with (workspace / relative).open("rb") as stream:
                result[relative.as_posix()] = hashlib.file_digest(stream, "sha256").hexdigest()
    return RetiredArtifacts.load_current().game_inputs(result)


def _normalize_html(workspace: Path, files: dict[str, str], encoding: str) -> list[str]:
    """只转换明确指定编码且不能按 UTF-8 读取的网页。原 ZIP、脚本和二进制资产保持原样。"""
    converted = []
    for name in files:
        path = workspace / name
        if path.suffix.lower() not in {".html", ".htm"} or path.stat().st_size > 4 * 1024 * 1024:
            continue
        data = path.read_bytes()
        try:
            data.decode("utf-8")
            continue
        except UnicodeDecodeError:
            if encoding != "gb18030" or b"\x00" in data:
                raise ValueError(f"{name} 不是 UTF-8，请确认网页原编码；GBK 网页可指定 html_encoding=gb18030") from None
        try:
            html = data.decode("gb18030")
        except UnicodeDecodeError:
            raise ValueError(f"{name} 无法按 GB18030 读取，请先核对原文件编码") from None
        # 只更新 HTML 的编码声明，不改 JS 字符串或原包。基线按可编辑副本冻结。
        html = re.sub(r"""(?i)(<meta\b[^>]*?\bcharset\s*=\s*["']?)(?:gbk|gb2312|gb18030)\b""",
                      r"\1utf-8", html)
        path.write_bytes(html.encode("utf-8"))
        converted.append(name)
    return converted


def prepare_h5_copy(root: Path, source: Path, directory: Path, run: dict) -> Path:
    """原项目无源码、用户另选导出包时，原子创建本次独立副本，恢复时不重复解压。"""
    workspace = directory / "workspace"
    settings = run["source_import"]
    if workspace.is_dir():
        receipt = json.loads((directory / "import.json").read_bytes())
        if receipt["source_import"] != settings:
            raise ValueError("独立副本与本次 H5 导出包基线不一致")
        return workspace
    if any(stamp is not None for stamp in _scan(source).values()):
        raise ValueError("项目已有工程文件，不能将另一份 H5 包作为空项目基线；请使用现有副本或单独导入")
    directory.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=directory.parent) as temporary:
        staging = Path(temporary) / "standalone"
        target = staging / "workspace"
        target.mkdir(parents=True)
        prepared = project_imports.extract_h5_export(root, run["submission"]["scope"], settings, target)
        # 与普通副本保持相同的退役产物过滤，不能将旧运行记录混入游戏交付。
        retired = RetiredArtifacts.load_current()
        for name in list(prepared.files):
            if retired.matches_file(name, target / name):
                (target / name).unlink()
                del prepared.files[name]
        converted = _normalize_html(target, prepared.files, settings["html_encoding"])
        baseline = {"files": input_hashes(target), "source_import": settings, "converted_html": converted}
        (staging / "import.json").write_text(json.dumps(baseline, ensure_ascii=False), encoding="utf-8")
        staging.rename(directory)
    return workspace


def prepare_version(source: Path, directory: Path, run: dict, verified_source) -> Path:
    """从指定运行已签收的源码包原子创建副本，恢复时永远沿用自己的副本。"""
    from app.services.workflow import import_archive
    from app.services.workflow.game_delivery import SOURCE_ZIP
    from app.services.workflow.import_runtime import import_record

    workspace = directory / "workspace"
    if workspace.is_dir():
        return workspace
    version = run["base_version"]
    receipt, archive = verified_source(run, version)
    if receipt["path"] != SOURCE_ZIP or receipt["sha256"] != version["sha256"]:
        raise ValueError("所选工程版本与签收的源码包不一致")
    original = import_record(source) or {}
    if version.get("check_original") and input_hashes(source) != original.get("files"):
        raise ValueError("原工程已被修改，请用 base_run_id 明确选择历史版本，避免覆盖原工程更新")
    directory.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=directory.parent) as temporary:
        staging = Path(temporary) / "standalone"
        target = staging / "workspace"
        target.mkdir(parents=True)
        files = {f["path"]: f["sha256"] for f in import_archive.archive_manifest(archive)["files"]}
        import_archive.extract_files(archive, receipt["sha256"], target, "", files)
        if imported := run.get("source_import"):
            # 冻结本轮起点，沿用上传时保护范围。不能把已变更的保护文件重新登记成原件。
            for name in imported.get("preserve_paths", []):
                if name not in files or files[name] != original.get("files", {}).get(name):
                    raise ValueError("续做版本的原工程保护文件已发生变化：" + name)
            record = {"files": files, "source_import": imported}
            (staging / "import.json").write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
        staging.rename(directory)
    return workspace
