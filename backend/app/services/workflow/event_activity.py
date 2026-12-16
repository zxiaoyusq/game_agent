"""旧版 SQLite 快照的活动投影，仅供离线迁移和历史格式测试。"""

import json

from app.services.workflow.run_activity import apply_activity, diagnostic_fields, initial_activity


def setup(db):
    """运行独占自己的库，调用 ID 不跨运行；每张表只记录一种更新频率的数据。"""
    db.execute("CREATE TABLE IF NOT EXISTS activity_state(id INTEGER PRIMARY KEY, state TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS activity_pending("
               "kind TEXT NOT NULL, call_key TEXT NOT NULL, op TEXT NOT NULL, UNIQUE(kind, call_key))")
    db.execute("CREATE TABLE IF NOT EXISTS activity_finished(call_key TEXT PRIMARY KEY) WITHOUT ROWID")


def _dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


class DatabaseCalls:
    """按工具/模型调用 ID 更新单行，rowid 保持操作开始顺序，适用于并发工具。"""

    def __init__(self, db):
        self.db = db

    def clear(self):
        self.db.execute("DELETE FROM activity_pending")

    def put(self, kind, key, operation):
        if kind == "tool":
            # 图可能再次报告同一个工具请求。同一尝试中已结束或已开始的调用不能重置时间。
            self.db.execute("INSERT OR IGNORE INTO activity_pending(kind,call_key,op) "
                            "SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM activity_finished WHERE call_key=?)",
                            (kind, _dump(key), _dump(operation), key))
        else:
            self.db.execute("INSERT INTO activity_pending(kind,call_key,op) VALUES(?,?,?) "
                            "ON CONFLICT(kind,call_key) DO UPDATE SET op=excluded.op", (kind, _dump(key), _dump(operation)))

    def pop(self, kind, key):
        row = self.db.execute("DELETE FROM activity_pending WHERE kind=? AND call_key=? RETURNING op",
                              (kind, _dump(key))).fetchone()
        return json.loads(row[0]) if row else None

    def finish_tool(self, key):
        self.pop("tool", key)
        self.db.execute("INSERT OR IGNORE INTO activity_finished VALUES(?)", (key,))

    def latest(self):
        row = self.db.execute("SELECT op FROM activity_pending ORDER BY rowid DESC LIMIT 1").fetchone()
        return json.loads(row[0]) if row else None


def record_event(db, event, created_at=None):
    """只用本次事件更新状态。失败终止保持现场；新一轮恢复清空上轮调用配对。"""
    kind = event["type"]
    if kind == "resumed":
        db.execute("DELETE FROM activity_finished")
    row = None if kind == "resumed" else db.execute("SELECT state FROM activity_state WHERE id=1").fetchone()
    state = json.loads(row[0]) if row else initial_activity(event.get("time") if kind == "resumed" else created_at)
    fields = diagnostic_fields([event], 0) if kind in {"model_started", "model_error", "validation_started"} else {}
    apply_activity(state, DatabaseCalls(db), event, fields)
    db.execute("INSERT INTO activity_state(id,state) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state",
               (_dump(state),))


def read_state(db):
    """返回内部摘要；对外 API 仍通过 activity_fields 按查询时刻计算持续时长。"""
    row = db.execute("SELECT state FROM activity_state WHERE id=1").fetchone()
    return {"_activity_state": {**json.loads(row[0]), "latest_op": DatabaseCalls(db).latest()}} if row else {}
