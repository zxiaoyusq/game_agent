"""旧版 SQLite 快照的计量结构，仅供离线迁移和历史格式测试。"""

import json
import sqlite3

from app.services.workflow.run_analytics import (
    ABSENT, advance_timing, enrich_model_response, model_start_context, observe_usage,
)
from app.services.workflow.task_metrics import _USAGE_EVENTS, _timestamp


def setup(db: sqlite3.Connection) -> None:
    """由事件库初始化调用。逐条执行 DDL，避免 executescript 隐式提交外层事务。"""
    db.execute("""CREATE TABLE IF NOT EXISTS token_totals (
        id INTEGER PRIMARY KEY CHECK(id = 1), tokens INTEGER NOT NULL, known INTEGER NOT NULL,
        missing INTEGER NOT NULL, anonymous_pending INTEGER NOT NULL
    )""")
    db.execute("INSERT OR IGNORE INTO token_totals VALUES (1, 0, 0, 0, 0)")
    db.execute("""CREATE TABLE IF NOT EXISTS token_calls (
        service TEXT NOT NULL, call_id TEXT NOT NULL, tokens INTEGER,
        PRIMARY KEY (service, call_id)
    ) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS model_start_context (
        call_key TEXT PRIMARY KEY, stamp TEXT, data TEXT NOT NULL
    ) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS early_run_timing (
        id INTEGER PRIMARY KEY CHECK(id = 1), cutoff REAL, elapsed REAL NOT NULL, intervals INTEGER NOT NULL,
        start REAL, last REAL
    )""")
    db.execute("INSERT OR IGNORE INTO early_run_timing VALUES (1, NULL, 0.0, 0, NULL, NULL)")


def seed_timing(db: sqlite3.Connection, run: dict) -> None:
    """先于旧事件迁入或状态更新调用，从首个明确计时区间起不再用事件估算耗时。"""
    spans = run.get("active_spans") or []
    if spans and (cutoff := _timestamp(spans[0].get("start"))) is not None:
        db.execute("UPDATE early_run_timing SET cutoff=? WHERE id=1 AND cutoff IS NULL", (cutoff,))


def _observe_timing(db: sqlite3.Connection, event: dict) -> None:
    keys = ("cutoff", "elapsed", "intervals", "start", "last")
    state = dict(zip(keys, db.execute("SELECT cutoff,elapsed,intervals,start,last FROM early_run_timing WHERE id=1").fetchone()))
    if advance_timing(state, event):
        db.execute("UPDATE early_run_timing SET elapsed=?,intervals=?,start=?,last=? WHERE id=1",
                   tuple(state[k] for k in keys[1:]))


def timing_summary(db: sqlite3.Connection) -> dict:
    """这是明确覆盖的 active_spans 之前的估算数据，只供任务摘要还原旧计时口径。"""
    row = db.execute("SELECT elapsed,intervals,start,last FROM early_run_timing WHERE id=1").fetchone()
    return dict(zip(("elapsed", "intervals", "start", "last"), row))


def _diagnose(db: sqlite3.Connection, event: dict, enrich: bool) -> None:
    """仅保留未结束推理的配对字段；恢复及人工答复划开诊断轮次，但不清空计费账目。"""
    kind = event["type"]
    if kind in {"resumed", "human_input_answered"}:
        db.execute("DELETE FROM model_start_context")
        return
    if kind not in {"model_started", "model_completed", "model_error"}:
        return
    data = event.get("data") or {}
    key = json.dumps(data.get("call_id"), ensure_ascii=False)
    if kind == "model_started":
        context = model_start_context(event)
        db.execute("INSERT OR REPLACE INTO model_start_context VALUES (?,?,?)",
                   (key, context["time"], json.dumps(context["data"])))
        return
    row = db.execute("SELECT stamp,data FROM model_start_context WHERE call_key=?", (key,)).fetchone()
    if row is not None:
        db.execute("DELETE FROM model_start_context WHERE call_key=?", (key,))
    if enrich:
        enrich_model_response(event, {"time": row[0], "data": json.loads(row[1])} if row else None)


class _SqliteUsageCalls:
    """已记录的调用用数据库键去重，避免反复解析同一运行的调用集合。"""

    def __init__(self, db):
        self.db = db

    def get(self, service, call_id):
        row = self.db.execute("SELECT tokens FROM token_calls WHERE service=? AND call_id=?", (service, call_id)).fetchone()
        return ABSENT if row is None else row[0]

    def set(self, service, call_id, value):
        if value is ABSENT:
            self.db.execute("DELETE FROM token_calls WHERE service=? AND call_id=?", (service, call_id))
        else:
            self.db.execute("INSERT OR REPLACE INTO token_calls VALUES (?,?,?)", (service, call_id, value))


def _record_usage(db: sqlite3.Connection, event: dict) -> None:
    if event["type"] not in _USAGE_EVENTS:
        return
    keys = ("tokens", "known", "missing", "anonymous_pending")
    totals = dict(zip(keys, db.execute("SELECT tokens,known,missing,anonymous_pending FROM token_totals WHERE id=1").fetchone()))
    if observe_usage(totals, _SqliteUsageCalls(db), event):
        db.execute("UPDATE token_totals SET tokens=?,known=?,missing=?,anonymous_pending=? WHERE id=1",
                   tuple(totals[k] for k in keys))


def record_event(db: sqlite3.Connection, event: dict, *, enrich: bool = True) -> None:
    """和事件插入一起提交或回滚。历史回放可设 enrich=False 以保留原始诊断内容。"""
    _diagnose(db, event, enrich)
    _observe_timing(db, event)
    _record_usage(db, event)


def usage_summary(db: sqlite3.Connection) -> dict:
    """常数次读取即可区分没有回执、不完整用量、已知的零 Token。"""
    tokens, known, missing, anonymous = db.execute(
        "SELECT tokens,known,missing,anonymous_pending FROM token_totals WHERE id=1").fetchone()
    return {"total_tokens": tokens if known else None, "usage_complete": bool(known) and not missing and not anonymous}
