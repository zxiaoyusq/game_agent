"""在停写窗口将旧中间件文件迁出游戏工作区，保留原始字节、恢复入口与迁移回执。"""

import hashlib
import json
import os
from collections import defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile

from app.services.workflow.runtime_storage import LEGACY_DIRS, LegacyRun, legacy_runs, run_storage, thread_summary
from app.services.workflow.workspace import resolve_workspace


def _digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _matches_prefix(shorter: Path, longer: Path) -> bool:
    """旧副本可能保存了追加式摘要的较早版本，仅在逐字节等于完整归档前缀时采信。"""
    if not 2 <= shorter.stat().st_size < longer.stat().st_size:
        return False
    with shorter.open("rb") as left, longer.open("rb") as right:
        while block := left.read(1024 * 1024):
            if block != right.read(len(block)):
                return False
        left.seek(-2, os.SEEK_END)
        return left.read() == b"\n\n"


def _known_source(run: LegacyRun, name: str, path: Path, digest: str, owner_workspace: bool) -> bool:
    known = run.digests.get(name, set())
    if digest in known:
        return True
    if name != f"conversation_history/{run.id}.md":
        # 超大输入/工具结果各有框架回执；没有哈希时只从实际生成该回执的工作区认领。
        return owner_workspace and not known
    if not thread_summary(path):
        return False
    frozen = run.snapshots.get(name)
    if frozen and _digest(frozen) in known:
        return _matches_prefix(path, frozen) or (owner_workspace and _matches_prefix(frozen, path))
    return owner_workspace and not known


def _copy_once(source: Path, target: Path, digest: str, *, mutable: bool = False) -> None:
    """先复制、核对完整哈希，再独占建立目标。恢复后已继续追加的活动文件不可覆盖。"""
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if target.is_symlink() or target.parent.is_symlink():
        raise ValueError("私有工件目标不能使用符号链接")
    if target.exists():
        if not target.is_file() or (not mutable and _digest(target) != digest):
            raise ValueError("已有私有归档与迁移摘要不一致")
        return
    with NamedTemporaryFile(dir=target.parent) as temp, source.open("rb") as stream:
        copied = hashlib.sha256()
        while block := stream.read(1024 * 1024):
            copied.update(block)
            temp.write(block)
        if copied.hexdigest() != digest:
            raise ValueError("迁移读取期间工作区文件发生变化")
        temp.flush()
        os.fsync(temp.fileno())
        os.link(temp.name, target)


def _save_versions(target: Path, name: str, digest: str) -> None:
    """按精确路径和哈希增补收据，旧版本及对应的不可变字节一直保留。"""
    data = json.loads(target.read_bytes()) if target.is_file() else {}
    versions = data.setdefault(name, [])
    if digest not in versions:
        versions.append(digest)
        with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
            temp.write(json.dumps(data, sort_keys=True).encode())
            temp.flush()
            os.fsync(temp.fileno())
        Path(temp.name).replace(target)


def _migrate_file(store: Path, owner: LegacyRun, workspace: Path, copy_id: str | None,
                  path: Path, name: str, digest: str) -> None:
    """先归档和记回执，最后移出工作区。中断后再次执行仍使用相同归档和回执。"""
    base = run_storage(store, owner.id)
    blob = base / "deepagents-legacy-blobs" / digest
    original = path.stat()
    _copy_once(path, blob, digest)
    (base / "deepagents").mkdir(mode=0o700, exist_ok=True)
    # 原归档可能比遗留副本更新：只有逐字节前缀吻合时才可作为恢复的初始版本。
    seed, seed_hash = blob, digest
    frozen = owner.snapshots.get(name)
    if frozen and name == f"conversation_history/{owner.id}.md" and _matches_prefix(blob, frozen):
        archived_hash = _digest(frozen)
        if archived_hash in owner.digests.get(name, ()):
            seed, seed_hash = frozen, archived_hash
    _copy_once(seed, base / "deepagents" / name, seed_hash, mutable=True)
    _save_versions(base / "deepagents-legacy.json", name, digest)
    if copy_id is not None:
        # 冻结的 import.json 永久保留，当次恢复通过单独回执识别已经迁出的精确历史版本。
        _save_versions(workspace.parent / "migrated-runtime-files.json", name, digest)
    if (path.is_symlink() or path.stat().st_ino != original.st_ino
            or path.stat().st_ctime_ns != original.st_ctime_ns or _digest(path) != digest):
        raise ValueError("迁移过程中原文件已改变，已保留现场，请重新核对")
    path.unlink()


def migrate_legacy_workspaces(root: Path, store: Path, *, apply: bool) -> dict:
    """盘点或迁移主动写入游戏目录的旧工件。apply 需在旧服务停写或对应任务空闲时调用。"""
    runs = legacy_runs(store)
    by_project = defaultdict(list)
    for run in runs:
        by_project[run.project_id].append(run)
    report = {"matched": 0, "moved": 0, "workspaces": 0, "unverified": [], "preserved_imports": 0}
    for project_id, project_runs in by_project.items():
        project_file = store / "projects" / (project_id + ".json")
        if not project_file.is_file():
            continue
        project = json.loads(project_file.read_bytes())
        project_workspace = resolve_workspace(root, project["workspace"])
        locations = [(None, project_workspace)]
        origins = defaultdict(list)
        for run in project_runs:
            if run.standalone:
                locations.append((run.id, run_storage(store, run.id) / "standalone" / "workspace"))
            for name in run.names:
                origins[name].append(run)
        source = store / "project_imports" / "baselines" / (project_id + ".json")
        protected = {name for name in json.loads(source.read_bytes())["files"]
                     if name.partition("/")[0] in LEGACY_DIRS} if source.is_file() else set()
        for copy_id, workspace in locations:
            matched = False
            for dirname in sorted(LEGACY_DIRS):
                directory = workspace / dirname
                if not directory.is_dir() or directory.is_symlink() or workspace.is_symlink():
                    continue
                for path in sorted(directory.iterdir()):
                    name = f"{dirname}/{path.name}"
                    if not path.is_file() or path.is_symlink():
                        continue
                    if name in protected:
                        report["preserved_imports"] += 1
                        continue
                    candidates = origins.get(name, ())
                    if not candidates:
                        continue
                    digest = _digest(path)
                    # 优先本副本的运行；不同运行名称相同仍要由相同字节或中间件回执证明。
                    owner = next((run for run in sorted(candidates, key=lambda item: item.id != copy_id)
                                  if _known_source(run, name, path, digest,
                                                   (copy_id == run.id) if run.standalone else copy_id is None)), None)
                    if owner is None:
                        report["unverified"].append({"project_id": project_id, "run_id": copy_id, "path": name})
                        continue
                    matched = True
                    report["matched"] += 1
                    if apply:
                        _migrate_file(store, owner, workspace, copy_id, path, name, digest)
                        report["moved"] += 1
            report["workspaces"] += int(matched)
    return report
