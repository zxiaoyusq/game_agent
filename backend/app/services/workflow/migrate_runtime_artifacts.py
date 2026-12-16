"""迁移旧版 DeepAgents 工件。默认只盘点，维护窗口内用 --apply 生成新的交付回执。"""

import argparse
import hashlib
import json
import os
import shutil
import zipfile
from copy import copy
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from uuid import NAMESPACE_URL, uuid5

from app import database
from app.services import documents
from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.artifact_snapshots import artifact_record
from app.services.workflow.import_runtime import plain_path


def _digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _write_json(path: Path, data: dict) -> None:
    """同目录完整写入再替换；崩溃恢复时只会读到前后某一份有效清单。"""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False) as output:
        temporary = Path(output.name)
        try:
            json.dump(data, output, ensure_ascii=False, indent=2)
            output.flush()
            os.fsync(output.fileno())
        except BaseException:
            temporary.unlink(missing_ok=True)
            raise
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def _retain(source: Path, target: Path, digest: str) -> None:
    """独立保留原始字节；即使将来恢复任务并写回旧位置，审计副本也不会跟着变化。"""
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not target.exists():
        with NamedTemporaryFile(dir=target.parent) as temporary:
            with source.open("rb") as incoming:
                shutil.copyfileobj(incoming, temporary, length=1024 * 1024)
            temporary.flush()
            temporary.seek(0)
            if hashlib.file_digest(temporary, "sha256").hexdigest() != digest:
                raise ValueError("迁移期间原始字节发生变化")
            try:
                os.link(temporary.name, target)
            except FileExistsError:
                pass  # 重试或并发准备同一内容时，只可复用已核验的完整文件。
    if _digest(target) != digest:
        raise ValueError("私有快照与原始回执的 SHA-256 不一致")


def _private_members(path: Path, rules: RetiredArtifacts) -> dict[int, str]:
    """按中央目录定位，再用实际字节确认；同名成员用各自的偏移区分。"""
    matched = {}
    with zipfile.ZipFile(path) as archive:
        for entry in archive.infolist():
            hashes = rules.files.get(entry.filename)
            if hashes and not entry.is_dir():
                with archive.open(entry) as source:
                    if hashlib.file_digest(source, "sha256").hexdigest() in hashes:
                        matched[entry.header_offset] = entry.filename
    return matched


def _clean_zip(source: Path, target: Path, removed: dict[int, str]) -> None:
    """流式复制其余成员，保留路径、顺序、时间、压缩方式和可执行权限。"""
    with zipfile.ZipFile(source) as original, zipfile.ZipFile(target, "w") as clean:
        clean.comment = original.comment
        for entry in original.infolist():
            if entry.header_offset in removed:
                continue
            with original.open(entry) as incoming, clean.open(copy(entry), "w") as outgoing:
                shutil.copyfileobj(incoming, outgoing, length=1024 * 1024)


def _replace_archive(base: Path, private: Path, run_id: str, original: dict, removed: dict[int, str]) -> dict:
    """公开新 ID 和新校验值，旧 ID 与旧字节的关系永久留在管理员的原始回执中。"""
    with TemporaryDirectory(dir=private.parent) as staging:
        output = Path(staging) / "clean.zip"
        _clean_zip(private, output, removed)
        digest = _digest(output)
        revision_id = uuid5(NAMESPACE_URL, f"{run_id}/{original['id']}/{digest}").hex
        stored = f".revisions/{revision_id}/{Path(original['path']).name}"
        _retain(output, plain_path(base, stored), digest)
        replacement = artifact_record(run_id, original["path"], stored, output.stat().st_size, digest,
                                      "platform_revision", identifier=revision_id)
    if "preview" in original:
        replacement["preview"] = original["preview"]
    replacement["replaces_artifact_id"] = original["id"]
    replacement["replaces_sha256"] = original["sha256"]
    return replacement


def migrate_artifact_records(store: Path, rules: RetiredArtifacts, *, apply: bool) -> dict:
    """逐运行提交，先保留原件和完整审计清单，再一次替换所有对外可见的工件。"""
    from app.services.workflow import run_store
    totals = {"archives_replaced": 0, "files_withdrawn": 0, "runs_changed": 0}
    for key in run_store.keys(store / "runs"):
        run = run_store.fields(key, ("id", "status", "artifacts"))
        run_id = run["id"]
        if run_id != run_store.identifier(key) or isinstance(key, Path) and key.is_symlink():
            raise ValueError("运行标识与元数据路径不符")
        base = plain_path(store, f"artifacts/{run_id}")
        ledger = plain_path(store, f"inputs/{run_id}/artifact-revisions/receipts.json")
        revisions = {item["original"]["id"]: item for item in
                     (json.loads(ledger.read_bytes())["revisions"] if ledger.is_file() else [])}
        updated = []
        changed = False
        for artifact in run.get("artifacts", []):
            name, digest = artifact["path"], artifact["sha256"]
            private_file = digest in rules.files.get(name, ())
            archive = name.lower().endswith(".zip")
            if not private_file and not archive:
                updated.append(artifact)
                continue
            stored = plain_path(base, artifact["stored_path"])
            if not stored.is_file():
                if private_file or name == "releases/modified-project.zip":
                    raise ValueError(f"缺少运行 {run_id} 的原始归档 {name}")
                updated.append(artifact)
                continue
            removed = {}
            if archive and not private_file:
                try:
                    removed = _private_members(stored, rules)
                except zipfile.BadZipFile:
                    if name == "releases/modified-project.zip":
                        raise
            if not private_file and not removed:
                updated.append(artifact)
                continue
            if _digest(stored) != digest:
                raise ValueError(f"运行 {run_id} 的实际工件与原始回执不匹配：{name}")
            changed = True
            if removed:
                totals["archives_replaced"] += 1
                rules.archives.add(digest)
            else:
                totals["files_withdrawn"] += 1
            if not apply:
                continue
            private = plain_path(ledger.parent, f"originals/{digest}")
            _retain(stored, private, digest)
            replacement = _replace_archive(base, private, run_id, artifact, removed) if removed else None
            if replacement:
                updated.append(replacement)
            revisions[artifact["id"]] = {"original": artifact, "private_file": f"originals/{digest}",
                                          "replacement": replacement, "removed_members": list(removed.values())}
        if changed:
            totals["runs_changed"] += 1
        if changed and apply:
            # 归档复制可能耗时。提交前重读状态和产物，拒绝覆盖准备期间发生的变更。
            if run["status"] in {"queued", "running"} or run_store.fields(key, tuple(run)) != run:
                raise ValueError(f"运行 {run_id} 在迁移期间有写入，请在空闲窗口重试")
            _write_json(ledger, {"version": 1, "revisions": list(revisions.values())})
            if isinstance(key, Path) and json.loads(key.read_bytes()).get("run_store_version") != 1:
                # 仅旧格式离线测试会传入文件键。正式维护只更新数据库的产物字段。
                _write_json(key, {**run_store.load(key), "artifacts": updated})
            else:
                run_store.update(key, {"artifacts": updated})
    return totals


def _migrate(root: Path, store: Path, *, apply: bool) -> dict:
    from app.services.workflow import run_store
    from app.services.workflow.runtime_storage import legacy_runtime_hashes
    from app.services.workflow.runtime_storage_migration import migrate_legacy_workspaces

    if apply and any(run_store.fields(key, ("status",)).get("status") in {"queued", "running"}
                     for key in run_store.keys(store / "runs")):
        raise ValueError("当前有运行正在写入，请先等空闲窗口再迁移")
    workspaces = migrate_legacy_workspaces(root, store, apply=apply)
    rules = RetiredArtifacts.load(store)
    # 跨项目只传播路径和完整摘要。旧包作为新项目输入时，同名而字节不同的素材仍完整交付。
    for owned in legacy_runtime_hashes(store).values():
        for name, digests in owned.items():
            rules.files.setdefault(name, set()).update(digests)
    if apply:
        # 先核实待撤回的全部旧包，再开放新回执。迁移即使中断，旧下载也无法取回私有字节。
        migrate_artifact_records(store, rules, apply=False)
        for receipt in (store / "inputs").glob("*/artifact-revisions/receipts.json"):
            for revision in json.loads(receipt.read_bytes())["revisions"]:
                if revision["replacement"]:
                    rules.archives.add(revision["original"]["sha256"])
        registry = store / "retired-artifacts.json"
        data = {"version": 1, "files": {k: sorted(v) for k, v in sorted(rules.files.items())},
                "archives": sorted(rules.archives)}
        if not documents.exists(registry) or documents.read(registry) != data:
            documents.write(registry, data)
    artifacts = migrate_artifact_records(store, rules, apply=apply)
    return {"workspaces": workspaces, **artifacts}


def migrate(root: Path, store: Path, *, apply: bool) -> dict:
    """离线变更与在线服务互斥；发现索引的 mtime 不代表运行数据库没有并发更新。"""
    if not apply:
        return _migrate(root, store, apply=False)
    from app.lifespan import own_workflow_store
    with own_workflow_store(store):
        if database.offline_test_mode():
            return _migrate(root, store, apply=True)
        # 即使其他实例使用不同数据目录，同一数据库也只能有一个写入方。
        with database.own_postgres_store():
            return _migrate(root, store, apply=True)


if __name__ == "__main__":
    from app.services.workflow import engine

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="在服务停止写入后实际处理原归档与工作区")
    print(json.dumps(migrate(engine.ROOT, engine.STORE, apply=parser.parse_args().apply),
                     ensure_ascii=False, indent=2))
