"""为独立阶段冻结当前工作区。检查点、原工程清单和可写副本都归属于本次运行。"""

import hashlib
import json
import os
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
