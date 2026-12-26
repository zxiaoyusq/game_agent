"""仅供隔离测试构造旧版运行记录，正式应用与导入脚本均不装载。"""

import json
import logging
import os
import sqlite3
import tempfile
from contextlib import contextmanager
from threading import Lock
from pathlib import Path

from app.services import documents
from app.services.workflow import event_activity, event_metrics, legacy_run_snapshot, run_codec
from app.services.workflow.run_codec import HEADER_FIELDS

logger = logging.getLogger(__name__)
_CONNECTION_LOCK = Lock()


def _index(path):
    if path.is_symlink():
        raise ValueError("运行记录不得使用符号链接")
    record = json.loads(path.read_bytes())
    if not isinstance(record, dict) or record.get("run_store_version", 1) != 1:
        raise ValueError("无法识别运行记录的版本")
    if record.get("run_store_version") == 1 and record.get("id") != path.stem:
        raise ValueError("运行索引与文件名不一致")
    return record


def identity(path: Path) -> dict:
    """读取离线记录的归属和提交身份。"""
    record = _index(path)
    return {key: record[key] for key in ("id", "project_id", "submission", "run_store_version") if key in record}


def identities(directory: Path, project_id: str | None = None) -> list[dict]:
    result = []
    for path in sorted(directory.glob("*.json")):
        if path.is_symlink():
            continue
        try:
            descriptor = identity(path)
        except FileNotFoundError:
            continue
        if project_id is None or descriptor.get("project_id") == project_id:
            result.append(descriptor)
    return result


def paths(directory: Path, project_id: str | None = None) -> list[Path]:
    """仅枚举离线测试目录下的旧索引。"""
    if project_id is None:
        return sorted(directory.glob("*.json"))
    return [directory / f"{record['id']}.json" for record in identities(directory, project_id)]


def project_fields(directory: Path, project_ids: set[str], keys: tuple[str, ...], *,
                   check_workspace: bool, exclude_run_ids: set[str]):
    """仅列表展示允许跳过损坏的旧数据，工作区占用检查必须完整读取。"""
    if not project_ids:
        return
    selected = ("id", "project_id", *keys)
    if check_workspace:
        for record in identities(directory):
            # 删除重试要先排除已确认的索引，此时对应的旧测试库可能已清理。
            if record["project_id"] in project_ids and record["id"] not in exclude_run_ids:
                yield fields(directory / f"{record['id']}.json", selected)
        return
    for path in paths(directory):
        if path.stem in exclude_run_ids:
            continue
        try:
            record = _index(path)
            if not isinstance(record.get("project_id"), str):
                raise ValueError("运行记录格式无效")
            if record["project_id"] in project_ids:
                run = fields(path, selected) if record.get("run_store_version") == 1 else record
                yield {name: run.get(name) for name in selected}
        except FileNotFoundError:
            continue
        except (OSError, ValueError, sqlite3.Error):
            logger.warning("无法读取项目列表中的运行记录 %s", path.name)


def find_identity(directory: Path, scope: str, request_id: str, project_id: str | None = None) -> dict | None:
    """旧索引仅用于发现，提交摘要修正后以事务库为准。"""
    for path, record in documents.request_candidates(directory, request_id):
        previous = record.get("submission") or {}
        if ((previous.get("scope"), previous.get("request_id")) != (scope, request_id)
                or (project_id is not None and record.get("project_id") != project_id)):
            continue
        if record.get("run_store_version") != 1:
            return record
        current = fields(path, run_codec.IDENTITY_FIELDS)
        saved = current.get("submission") or {}
        if (current.get("id") != record.get("id") or current.get("project_id") != record.get("project_id")
                or (saved.get("scope"), saved.get("request_id")) != (scope, request_id)):
            raise ValueError("运行提交身份与发现索引不一致")
        return current
    return None


def answer_receipts(directory: Path, request_id: str, deleting: set[str]):
    """跳过删除中的运行。离线索引可能仍在，实际记录已经删除。"""
    for path in paths(directory):
        if path.stem not in deleting:
            yield path.stem, fields(path, ("answer_submissions",)).get("answer_submissions", [])


def exists(path: Path) -> bool:
    return path.is_file()


def delete(path: Path) -> None:
    """仅回收测试夹具的私有库，模拟旧版先回收数据再移除索引的顺序。"""
    database = legacy_run_snapshot.database_path(path)
    for suffix in ("-wal", "-shm", "-journal", ""):
        database.with_name(database.name + suffix).unlink(missing_ok=True)
    if database.parent.is_dir() and not any(database.parent.iterdir()):
        database.parent.rmdir()
    path.unlink(missing_ok=True)


@contextmanager
def _open(path, mode):
    # 测试在私有目录中更新旧记录。即便模拟删除失败也不允许自动创建空库。
    # 本机 SQLite 3.51.0 同时打开连接和关闭最后的 WAL 连接时可能互锁。只串行化连接
    # 的开关，事务仍可并发，保留轮询、任务恢复和并发提交的真实交错。
    with _CONNECTION_LOCK:
        db = sqlite3.connect(path.resolve().as_uri() + "?mode=" + mode, uri=True, timeout=10)
    try:
        yield db
    finally:
        with _CONNECTION_LOCK:
            db.close()


def _sync_dir(directory):
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _install(path, record):
    """先提交临时库，最后原子发布索引。失败时旧 JSON 仍可读取并重试。"""
    if record.get("id") != path.stem:
        raise ValueError("运行记录与文件名不一致")
    database = legacy_run_snapshot.database_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    database.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, name = tempfile.mkstemp(dir=database.parent, prefix=".run-", suffix=".sqlite")
    os.close(fd)
    temp = Path(name)
    try:
        with _open(temp, "rw") as db:
            db.execute("PRAGMA journal_mode=WAL")
            with db:
                legacy_run_snapshot.create_snapshot(db, record)
        # 临时库连接全部关闭，SQLite 已将 WAL 内容归入主文件。
        temp.replace(database)
        _sync_dir(database.parent)
        _sync_dir(database.parent.parent)
        _sync_dir(path.parent.parent)
        locator = {key: record[key] for key in ("id", "project_id", "submission") if key in record}
        locator["run_store_version"] = 1
        fd, name = tempfile.mkstemp(dir=path.parent, prefix=".run-", suffix=".tmp")
        index_tmp = Path(name)
        try:
            with os.fdopen(fd, "w", encoding="utf8") as index:
                index.write(run_codec.encode(locator))
                index.flush()
                os.fsync(index.fileno())
            index_tmp.replace(path)
            _sync_dir(path.parent)
        finally:
            index_tmp.unlink(missing_ok=True)
    finally:
        temp.unlink(missing_ok=True)


@contextmanager
def _transaction(path, *, write=False):
    index = _index(path)
    if index.get("run_store_version") != 1:
        if not write:
            yield None, index
            return
        _install(path, index)
    try:
        with _open(legacy_run_snapshot.database_path(path), "rw" if write else "ro") as db, db:
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db, None
    except sqlite3.DatabaseError as error:
        if write:
            raise
        raise OSError("运行日志当前不可读，请检查运行目录或稍后重试") from error


def _header(db, *, details=False):
    result = legacy_run_snapshot.read_fields(db, None if details else HEADER_FIELDS)
    result["_latest_text"] = db.execute("SELECT latest_text FROM cursor").fetchone()[0]
    result["usage_summary"] = event_metrics.usage_summary(db)
    result["legacy_timing"] = event_metrics.timing_summary(db)
    result.update(event_activity.read_state(db))
    return result


def fields(path: Path, keys: tuple[str, ...], *, transaction=None) -> dict:
    """只读取指定字段，适用于项目列表、启动恢复与提交去重。"""
    with _transaction(path) as (db, old):
        return {k: old[k] for k in keys if k in old} if db is None else legacy_run_snapshot.read_fields(db, keys)


def header(path: Path) -> dict:
    """获取动态封面，旧文件只读兼容，不因查询触发迁移。"""
    with _transaction(path) as (db, old):
        return old if db is None else _header(db)


def load(path: Path) -> dict:
    """完整回放供验收、导出及模型恢复使用，保持原有运行对象结构。"""
    with _transaction(path) as (db, old):
        if db is None:
            return old
        return {**legacy_run_snapshot.read_fields(db), "events": [json.loads(row[0]) for row in db.execute("SELECT entry FROM events ORDER BY seq")]}


def page(path: Path, after: int | None, limit: int, *, details=False, before=None):
    """同一读事务中的封面、游标页和最后事件。按主键查询，不用 OFFSET。"""
    with _transaction(path) as (db, old):
        if db is None:
            history = old.get("events", [])
            entries = history[-limit:] if after is None else [item for item in history if item["seq"] > after][:limit]
            if before is not None:
                entries = [item for item in history if item["seq"] < before][-limit:]
            return old, entries, history[-1]["seq"] if history else 0, history[-1] if history else None
        if before is not None:
            rows = list(db.execute("SELECT entry,derived FROM events WHERE seq<? ORDER BY seq DESC LIMIT ?", (before, limit)))[::-1]
        elif after is None:
            rows = list(db.execute("SELECT entry,derived FROM events ORDER BY seq DESC LIMIT ?", (limit,)))[::-1]
        else:
            cursor = max(-(2**63), min(after, 2**63 - 1))
            rows = db.execute("SELECT entry,derived FROM events WHERE seq>? ORDER BY seq LIMIT ?", (cursor, limit))
        entries = [run_codec.page_entry(row) for row in rows]
        last = db.execute("SELECT last_seq FROM cursor").fetchone()[0]
        latest = entries[-1] if entries and entries[-1]["seq"] == last else (
            run_codec.page_entry(db.execute("SELECT entry,derived FROM events WHERE seq=?", (last,)).fetchone()) if last else None)
        return _header(db, details=details), entries, last, latest


def _check_identity(db, value, *, complete=False):
    keys = run_codec.IDENTITY_FIELDS
    if not complete and not any(k in value for k in keys):
        return
    run_codec.check_identity_fields(legacy_run_snapshot.read_fields(db, keys), value, complete=complete)


def update(path: Path, fields: dict, entry: dict | None = None, *, transaction=None):
    """只触及已变字段，可以让状态变更与对应的控制事件同成同败。"""
    with _transaction(path, write=True) as (db, _):
        _check_identity(db, fields)
        legacy_run_snapshot.write_fields(db, fields)
        if "active_spans" in fields:
            event_metrics.seed_timing(db, fields)
        if entry is not None:
            legacy_run_snapshot.append_event(db, entry)


def save(path: Path, value: dict, *, transaction=None):
    """初建或显式保存完整对象。已有事件不可覆写，日常写入直接走 update。"""
    if not path.exists():
        _install(path, value)
        return
    with _transaction(path, write=True) as (db, _):
        _check_identity(db, value, complete=True)
        keys = {k for k, in db.execute("SELECT name FROM fields")}
        db.executemany("DELETE FROM fields WHERE name=?", ((key,) for key in keys - value.keys()))
        legacy_run_snapshot.write_fields(db, value)
        event_metrics.seed_timing(db, value)
        if "events" in value:
            count = db.execute("SELECT event_count FROM cursor").fetchone()[0]
            if len(value["events"]) < count:
                raise ValueError("运行事件不可截断，修改状态请使用字段更新")
            for entry in value["events"][count:]:
                legacy_run_snapshot.append_event(db, entry, historical=True)
