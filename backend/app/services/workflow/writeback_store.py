"""私有回写回执与目录切换。原件、浏览器证据和恢复记录都放在游戏目录之外。"""

import ctypes
import hashlib
import json
import os
import shutil
import zipfile
from pathlib import Path

from app.services import documents
from app.services.workflow import engine, import_runtime, standalone
from app.services.workflow.ownership import require_owner
from app.services.workflow.workspace import fingerprint_snapshot

ARTIFACTS = ("report.json", "rollback.zip", "verification.zip", "game.zip")


def digest(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def save_json(path: Path, record: dict) -> None:
    """回执先落私有临时文件，再原子替换；恢复时只读取完整 JSON。"""
    if documents.manages(path):
        documents.write(path, record)
        return
    temporary = path.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8") as file:
        json.dump(record, file, ensure_ascii=False, indent=2)
        file.flush()
        os.fsync(file.fileno())
    temporary.replace(path)


def exchange(left: Path, right: Path) -> None:
    """Linux 上一次交换两个同盘目录，使读者看到完整的新版本或完整的旧版本。"""
    rename = getattr(ctypes.CDLL(None, use_errno=True), "renameat2", None)
    if rename is None:
        raise ValueError("当前主机缺少原子交换目录所需的 renameat2")
    if rename(-100, os.fsencode(left), -100, os.fsencode(right), 2) != 0:
        error = ctypes.get_errno()
        raise OSError(error, "无法原子交换游戏目录：" + os.strerror(error))


def write_artifacts(output: Path, work: Path, workspace: Path, report: dict, changes: dict) -> None:
    """归档原始字节、原来不存在的路径，以及实际执行的两组浏览器回归证据。"""
    save_json(output / "report.json", report)
    with zipfile.ZipFile(output / "rollback.zip", "x") as backup:
        for name, item in changes.items():
            if item["before"] is not None:
                backup.write(import_runtime.plain_path(workspace, name), "files/" + name)
        backup.writestr("manifest.json", json.dumps({"project_id": report["project_id"],
            "before_tree": report["tree_before"], "changes": changes}, ensure_ascii=False, indent=2))
    with zipfile.ZipFile(output / "verification.zip", "x") as archive:
        for mode in ("original", "candidate"):
            for name in ("report.json", "desktop.png", "mobile.png"):
                archive.write(work / mode / name, mode + "/" + name)
    # 打包浏览器实际访问的候选目录，保持资源相对位置；工程原文件和报告不会混入运行包。
    from app.services.workflow.preview import preview_file
    build = work / "browser/.game-agent/build"
    runtime = Path(report["entry"]).parent
    preview = output / "preview"
    preview.mkdir()
    with zipfile.ZipFile(output / "game.zip", "x") as archive:
        for path in sorted(build.rglob("*")):
            if path.is_file():
                name = path.relative_to(build).as_posix()
                try:
                    public_file = preview_file(build, name)
                except ValueError:
                    continue
                view = preview / Path(name).relative_to(runtime)
                view.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(public_file, view)
                archive.write(public_file, name)


def commit(directory: Path, workspace: Path, entry: str, changes: dict, replacements: dict,
           before: dict, report: dict, work: Path, receipt: dict) -> dict:
    """重验操作时的项目版本。应用期间持有工作流同一把锁，目录和备份同时准备好才切换。"""
    with engine.LOCK:
        project = engine.load("projects", receipt["project_id"])
        require_owner(project, None)
        engine.ensure_workspace_available(project)
        if standalone.input_hashes(workspace) != before:
            raise ValueError("验证期间工程已被更新，请基于当前文件重新核对替换清单")
        parent = Path(entry).parent
        current = import_runtime.plain_path(workspace, parent.as_posix())
        directory.mkdir()
        shadow = directory / "exchange"
        try:
            # 未改文件在同一文件系统上共享 inode，只替换影子目录中的目标目录项。
            # 不跟随原有链接；工作区扫描和 plain_path 已检查参与回写的全部输入。
            shutil.copytree(current, shadow, symlinks=True, copy_function=os.link)
            for name, source in replacements.items():
                target = import_runtime.plain_path(shadow, Path(name).relative_to(parent).as_posix())
                target.parent.mkdir(parents=True, exist_ok=True)
                # 先解除影子目录的硬链接，任何一次写入都不会改动当前项目。
                target.unlink(missing_ok=True)
                shutil.copyfile(source, target)
                if digest(target) != changes[name]["after"]:
                    raise ValueError("写入副本的文件与浏览器已验收字节不一致：" + name)
            write_artifacts(directory, work, workspace, report, changes)
            receipt["artifact_sha256"] = {name: digest(directory / name) for name in ARTIFACTS}
            # 交换前登记两种树指纹。进程在交换后中止，重试仅需确认当前是哪个版本。
            save_json(directory / "receipt.json", receipt)
        except BaseException:
            shutil.rmtree(directory)
            raise
        return finish(directory, workspace, receipt)


def finish(directory: Path, workspace: Path, receipt: dict) -> dict:
    """恢复提交窗口内的中断；绝不把当前已修改的游戏无条件换回旧版本。"""
    if receipt["status"] == "applied":
        if (directory / "exchange").is_dir():
            shutil.rmtree(directory / "exchange")
        return receipt
    with engine.LOCK:
        project = engine.load("projects", receipt["project_id"])
        require_owner(project, None)
        engine.ensure_workspace_available(project, writeback_id=receipt["id"])
        current = import_runtime.plain_path(workspace, receipt["runtime_root"])
        shadow = directory / "exchange"
        tree = fingerprint_snapshot(standalone.input_hashes(workspace))
        if tree == receipt["tree_before"]:
            if not shadow.is_dir():
                raise ValueError("已验证候选缺失，请检查私有回写记录")
            exchange(current, shadow)
        elif tree != receipt["tree_after"]:
            raise ValueError("现有工程同时偏离回写前和验证后的版本，不能自动覆盖")
        receipt = {**receipt, "status": "applied", "applied_at": engine.now()}
        save_json(directory / "receipt.json", receipt)
        # 原件已逐文件保存在 rollback.zip，只清理本次交换留下的旧目录。
        if shadow.is_dir():
            shutil.rmtree(shadow)
        return receipt
