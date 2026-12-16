"""离线或预迁移运行数据，按运行组织复制与校验，可从部分完成的导入继续。"""

import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from app import database
from app.services.workflow import legacy_run_snapshot, run_analytics, run_postgres
from app.services.workflow.run_codec import encode, validate_run_id

# 从 SQLite 读取既有字段、事件和 reducer 状态，读取 SQLite 的过程不要求原服务切换。
_STATE_QUERIES = (
    "SELECT name,value FROM fields ORDER BY name",
    "SELECT seq,entry,derived FROM events ORDER BY seq",
    "SELECT last_seq,event_count,latest_text FROM cursor",
    "SELECT tokens,known,missing,anonymous_pending FROM token_totals WHERE id=1",
    "SELECT cutoff,elapsed,intervals,start,last FROM early_run_timing WHERE id=1",
    "SELECT state FROM activity_state ORDER BY id",
    "SELECT service,call_id,tokens FROM token_calls ORDER BY service,call_id",
    "SELECT call_key,stamp,data FROM model_start_context ORDER BY call_key",
    "SELECT kind,call_key,op FROM activity_pending ORDER BY rowid",
    "SELECT call_key FROM activity_finished ORDER BY call_key",
)


def _digest_row(digest, row) -> None:
    digest.update(encode(row).encode())
    digest.update(b"\n")


def _fingerprint(db) -> str:
    """SQLite 可能有未 checkpoint 的 WAL，按同一快照的逻辑行计算指纹。"""
    digest = hashlib.sha256()
    for query in _STATE_QUERIES:
        digest.update(query.encode())
        for row in db.execute(query):
            _digest_row(digest, row)
    return digest.hexdigest()


def _analytics(source) -> dict:
    state = run_analytics.new_analytics()
    state["usage"].update(zip(state["usage"], source.execute(_STATE_QUERIES[3]).fetchone()))
    state["timing"].update(zip(state["timing"], source.execute(_STATE_QUERIES[4]).fetchone()))
    active = source.execute(_STATE_QUERIES[5]).fetchone()
    state["activity"] = json.loads(active[0]) if active is not None else None
    return state


def _call_rows(source):
    for service, key, value in source.execute(_STATE_QUERIES[6]):
        yield "usage_" + service, encode(key), encode(value)
    for key, time, context in source.execute(_STATE_QUERIES[7]):
        yield "model_start", encode(json.loads(key)), encode({"time": time, "data": json.loads(context)})
    for kind, key, value in source.execute(_STATE_QUERIES[8]):
        yield "activity_" + kind, encode(json.loads(key)), value
    for (key,) in source.execute(_STATE_QUERIES[9]):
        yield "finished_tool", encode(key), "true"


def _copy_and_validate(db, table, columns, rows, run_id, *, order):
    """复制时逐行计算指纹，校验通过后才提交这次运行；不输出任何任务正文。"""
    expected = hashlib.sha256()
    count = 0
    with db.cursor() as cursor, cursor.copy(f"COPY {table}(run_id,{columns}) FROM STDIN") as copy:
        for row in rows:
            copy.write_row((run_id, *row))
            _digest_row(expected, row)
            count += 1
    actual = hashlib.sha256()
    with db.cursor("verify_run_" + table) as cursor:
        cursor.execute(f"SELECT {columns} FROM {table} WHERE run_id=%s ORDER BY {order}", (run_id,))
        for row in cursor:
            _digest_row(actual, row)
    if expected.digest() != actual.digest():
        raise ValueError(f"运行 {run_id} 的 {table} 导入校验失败")
    return count


def _copy_run(target, run_id, source, digest: str) -> int:
    run = legacy_run_snapshot.read_fields(source, ("id", "project_id", "submission"))
    if run.get("id") != run_id or not isinstance(run.get("project_id"), str) or not run["project_id"]:
        raise ValueError(f"运行 {run_id} 的标识或项目归属无效")
    # 源端由同一个 SQLite 读事务读取，目标的一次运行在单个事务中提交。
    last, count, latest = source.execute(_STATE_QUERIES[2]).fetchone()
    analytics = _analytics(source)
    inserted = run_postgres.insert_record(target, run_id, run, analytics, last_seq=last, event_count=count,
                                           latest_text=encode(latest) if latest is not None else None,
                                           imported_sha256=digest)
    if not inserted:
        raise ValueError(f"运行 {run_id} 已经存在，拒绝覆盖")
    # 使用 C 排序规则保持两端对非 ASCII 字段键的排序一致。
    _copy_and_validate(target, "run_fields", "name,value", source.execute(_STATE_QUERIES[0]), run_id, order='name COLLATE "C"')
    inserted = _copy_and_validate(target, "run_events", "seq,entry,derived", source.execute(_STATE_QUERIES[1]), run_id, order="seq")
    _copy_and_validate(target, "run_call_state", "category,call_key,value", _call_rows(source), run_id, order="position")
    maximum = source.execute("SELECT max(seq) FROM events").fetchone()[0] or 0
    if inserted != count or maximum != last:
        raise ValueError(f"运行 {run_id} 的源事件序号不一致")
    return count


def _existing_run(target, run_id, digest):
    previous = target.execute("SELECT imported_sha256,event_count FROM run_records WHERE id=%s FOR UPDATE", (run_id,)).fetchone()
    if previous is None:
        return None
    if previous[0] is None:
        raise ValueError(f"运行 {run_id} 已由 PostgreSQL 实时更新，拒绝从旧源覆盖")
    if previous[0] == digest:
        return previous[1]
    # 只替换仍带有原导入标记的副本。此处异常将回滚删除并保留上次导入。
    target.execute("DELETE FROM run_records WHERE id=%s", (run_id,))
    return None


def _migrate_run(path: Path):
    if path.is_symlink():
        raise ValueError("运行记录不得使用符号链接")
    run_id = validate_run_id(path.stem)
    raw = path.read_bytes()
    record = json.loads(raw)
    if not isinstance(record, dict) or record.get("run_store_version", 1) != 1 or record.get("id") != run_id:
        raise ValueError(f"运行记录 {run_id} 无效")
    with database.connection(run_postgres.SCHEMA) as target:
        if record.get("run_store_version") == 1:
            with closing(legacy_run_snapshot.open_source(path)) as source:
                source.execute("BEGIN")
                digest = _fingerprint(source)
                previous = _existing_run(target, run_id, digest)
                return (True, _copy_run(target, run_id, source, digest)) if previous is None else (False, previous)
        digest = hashlib.sha256(raw).hexdigest()
        previous = _existing_run(target, run_id, digest)
        if previous is not None:
            return False, previous
        with closing(sqlite3.connect(":memory:")) as source:
            legacy_run_snapshot.create_snapshot(source, record)
            return True, _copy_run(target, run_id, source, digest)


def migrate(store: Path, *, prune_missing: bool = False) -> dict:
    """可先预导入，最终切换前再对变化记录增量核对。源端文件始终只读。"""
    directory = store / "runs"
    if directory.is_symlink() or not directory.is_dir():
        raise FileNotFoundError("迁移源的运行记录目录不存在或类型无效")
    run_postgres.setup()
    paths = sorted(directory.glob("*.json"))
    result = {"runs": len(paths), "events": 0, "copied": 0, "skipped": 0, "pruned": 0}
    for path in paths:
        copied, events = _migrate_run(path)
        result["copied" if copied else "skipped"] += 1
        result["events"] += events
    if prune_missing:
        with database.connection(run_postgres.SCHEMA) as db:
            result["pruned"] = db.execute(
                "DELETE FROM run_records WHERE imported_sha256 IS NOT NULL AND id<>ALL(%s::text[])",
                ([path.stem for path in paths],)).rowcount
    return result
