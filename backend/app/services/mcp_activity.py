"""MCP 调用记录与时间窗口统计，只保存接口元数据。"""

import asyncio
import logging
import sqlite3
import threading
import time
from contextlib import closing, contextmanager
from pathlib import Path

logger = logging.getLogger(__name__)
RETENTION_DAYS = 7
BUCKET_COUNT = 12


class MCPActivity:
    def __init__(self, path: Path):
        self.path = path
        self._ready = False
        self._init_lock = threading.Lock()

    @contextmanager
    def _connect(self):
        """首次使用时建表；每个线程独立使用连接，WAL 允许监控查询和调用写入并行。"""
        if not self._ready:
            with self._init_lock:
                if not self._ready:
                    self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                    with closing(sqlite3.connect(self.path)) as db:
                        db.executescript("""
                            PRAGMA journal_mode=WAL;
                            CREATE TABLE IF NOT EXISTS calls (
                                id INTEGER PRIMARY KEY, at REAL NOT NULL, kind TEXT NOT NULL,
                                operation TEXT NOT NULL, client TEXT, status TEXT NOT NULL,
                                duration_ms INTEGER NOT NULL, detail TEXT NOT NULL
                            );
                            CREATE INDEX IF NOT EXISTS calls_at ON calls(at);
                            -- 旧版将无状态入口的 GET 405 记为失败；只改类别，保留原始响应和时间。
                            UPDATE calls SET status = 'probe'
                            WHERE kind = 'http' AND operation = 'GET /mcp/'
                              AND status = 'error' AND detail = 'HTTP 405';
                        """)
                    self._ready = True
        with closing(sqlite3.connect(self.path, timeout=2)) as db:
            db.row_factory = sqlite3.Row
            yield db

    def _insert(self, kind, operation, client, status, duration_ms, detail):
        now = time.time()
        with self._connect() as db, db:
            db.execute("DELETE FROM calls WHERE at < ?", (now - RETENTION_DAYS * 86400,))
            db.execute("""INSERT INTO calls (at, kind, operation, client, status, duration_ms, detail)
                          VALUES (?, ?, ?, ?, ?, ?, ?)""",
                       (now, kind, operation, client, status, duration_ms, detail))

    async def record(self, kind, operation, client, status, started, detail=""):
        """耗时截至业务返回，单独在线程中写入；监控故障不能改变被观测调用的结果。"""
        duration_ms = max(0, round((time.perf_counter() - started) * 1000))
        try:
            await asyncio.to_thread(self._insert, kind, operation, client, status, duration_ms, detail)
        except (sqlite3.Error, OSError):
            logger.warning("MCP 监控记录写入失败")

    def overview(self, hours: int) -> dict:
        """统计完整窗口，以连续等宽时间段返回趋势，零流量时保留空的延迟与成功率。"""
        now = time.time()
        start = now - hours * 3600
        width = (now - start) / BUCKET_COUNT
        trend = [{"at": start + i * width, "total": 0, "failed": 0} for i in range(BUCKET_COUNT)]
        with self._connect() as db:
            # 同一快照内统计概览、趋势及最近握手，期间新到的记录由下次刷新展示。
            db.execute("BEGIN")
            row = db.execute("""SELECT COUNT(*) AS total, COUNT(DISTINCT client) AS clients,
                COUNT(CASE WHEN status != 'ok' THEN 1 END) AS failed,
                AVG(duration_ms) AS mean FROM calls WHERE at BETWEEN ? AND ? AND status != 'probe'""",
                (start, now)).fetchone()
            for bucket in db.execute("""SELECT CAST((at - ?) / ? AS INTEGER) AS slot,
                COUNT(*) AS total, SUM(status != 'ok') AS failed FROM calls
                WHERE at BETWEEN ? AND ? AND status != 'probe' GROUP BY slot""", (start, width, start, now)):
                point = trend[min(bucket["slot"], BUCKET_COUNT - 1)]
                point["total"] += bucket["total"]
                point["failed"] += bucket["failed"]
            handshake = db.execute("""SELECT at, client FROM calls WHERE at BETWEEN ? AND ?
                AND kind = 'protocol' AND operation IN ('initialize', 'server/discover')
                AND status = 'ok' AND client IS NOT NULL ORDER BY at DESC LIMIT 1""",
                (now - RETENTION_DAYS * 86400, now)).fetchone()
        total, failed = row["total"], row["failed"]
        return {"as_of": now, "total": total, "failed": failed, "clients": row["clients"],
                "success_rate": round(100 * (total - failed) / total, 2) if total else None,
                "mean_ms": round(row["mean"]) if total else None, "trend": trend,
                "last_handshake": dict(handshake) if handshake else None}

    def events(self, hours: int, status: str | None, kind: str | None, query: str,
               before: int | None, limit: int, min_ms: int = 0, operation: str | None = None) -> dict:
        """以记录 ID 向前翻页，新调用到来时不会移动已浏览页面的边界。"""
        where = ["at BETWEEN ? AND ?"]
        now = time.time()
        values = [now - hours * 3600, now]
        for column, value in (("status", status), ("kind", kind), ("operation", operation)):
            if value:
                where.append(f"{column} = ?")
                values.append(value)
        if query.strip():
            where.append("(instr(lower(operation), lower(?)) > 0 OR instr(lower(client), lower(?)) > 0)")
            values.extend([query.strip()] * 2)
        if before is not None:
            where.append("id < ?")
            values.append(before)
        if min_ms:
            where.append("duration_ms >= ?")
            values.append(min_ms)
        with self._connect() as db:
            rows = db.execute(f"SELECT * FROM calls WHERE {' AND '.join(where)} ORDER BY id DESC LIMIT ?",
                              [*values, limit + 1]).fetchall()
        return {"items": [dict(row) for row in rows[:limit]],
                "next_cursor": rows[limit - 1]["id"] if len(rows) > limit else None}
