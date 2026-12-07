"""游戏登记与日报缓存。每个游戏及查询区间共用一份缓存。"""

import json
import logging
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from datetime import UTC, date, datetime
from pathlib import Path
from threading import BoundedSemaphore, Lock

from app.services.h5_report_api import H5ReportClient, ReportUpstreamError

logger = logging.getLogger(__name__)
ERROR_RETRY_SECONDS = 60
HISTORY_RETENTION_SECONDS = 30 * 86400
MAX_GAMES = 50
UPSTREAM_CONCURRENCY = 6


class GameReportLimitError(Exception):
    """项目看板的关注列表已满。"""


def _iso_time(value: float | None) -> str | None:
    return datetime.fromtimestamp(value, UTC).isoformat(timespec="seconds") if value is not None else None


class GameReportStore:
    def __init__(self, path: Path, client: H5ReportClient, *, ttl_seconds: int = 30 * 60):
        self.path = path
        self.client = client
        self.ttl_seconds = ttl_seconds
        self._ready = False
        self._lock = Lock()
        self._game_locks = {}
        self._upstream_slots = BoundedSemaphore(UPSTREAM_CONCURRENCY)

    @contextmanager
    def _connect(self):
        """独立连接用短事务读写缓存，上游请求不占用 SQLite 的写锁。"""
        if not self._ready:
            with self._lock:
                if not self._ready:
                    self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                    with closing(sqlite3.connect(self.path)) as db:
                        db.executescript("""
                            PRAGMA journal_mode = WAL;
                            CREATE TABLE IF NOT EXISTS games (
                                game_id TEXT PRIMARY KEY,
                                game_name TEXT,
                                name_date TEXT
                            );
                            CREATE TABLE IF NOT EXISTS snapshots (
                                game_id TEXT NOT NULL REFERENCES games(game_id),
                                period TEXT NOT NULL,
                                rows_json TEXT,
                                synced_at REAL,
                                checked_at REAL NOT NULL,
                                error TEXT,
                                PRIMARY KEY (game_id, period)
                            );
                        """)
                    self.path.chmod(0o600)
                    self._ready = True
        with closing(sqlite3.connect(self.path)) as db:
            db.row_factory = sqlite3.Row
            yield db

    def register(self, game_id: str) -> dict:
        """登记与取数分开：暂时没有数据或上游不可用时也保留该 ID。"""
        with self._connect() as db, db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM games WHERE game_id = ?", (game_id,)).fetchone() is None:
                if db.execute("SELECT COUNT(*) FROM games").fetchone()[0] >= MAX_GAMES:
                    raise GameReportLimitError(f"看板最多录入 {MAX_GAMES} 款游戏。")
                db.execute("INSERT INTO games(game_id) VALUES (?)", (game_id,))
        game, _, _ = self._read_game(game_id, None, None)
        return game

    def _snapshot(self, game_id: str, period: str) -> sqlite3.Row:
        with self._connect() as db:
            return db.execute("""
                SELECT games.game_name, snapshots.rows_json, snapshots.synced_at, snapshots.checked_at, snapshots.error
                FROM games LEFT JOIN snapshots ON snapshots.game_id = games.game_id AND snapshots.period = ?
                WHERE games.game_id = ?
            """, (period, game_id)).fetchone()

    def _save_attempt(self, game_id: str, period: str, records: list[dict] | None, error: str | None):
        now = time.time()
        with self._connect() as db, db:
            # 只有完整成功的查询能替换快照；请求失败时沿用最近的成功记录。
            db.execute("""
                INSERT INTO snapshots(game_id, period, rows_json, synced_at, checked_at, error)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(game_id, period) DO UPDATE SET
                    rows_json = COALESCE(excluded.rows_json, snapshots.rows_json),
                    synced_at = COALESCE(excluded.synced_at, snapshots.synced_at),
                    checked_at = excluded.checked_at,
                    error = excluded.error
            """, (game_id, period, json.dumps(records, ensure_ascii=False) if records is not None else None,
                  now if records is not None else None, now, error))
            if records:
                newest = max(records, key=lambda row: row["dwDate"])
                db.execute("""
                    UPDATE games SET game_name = ?, name_date = ?
                    WHERE game_id = ? AND (name_date IS NULL OR name_date <= ?)
                """, (newest["gameName"], newest["dwDate"], game_id, newest["dwDate"]))
            db.execute("""
                DELETE FROM snapshots WHERE game_id = ? AND period != 'latest' AND period != ? AND checked_at < ?
            """, (game_id, period, now - HISTORY_RETENTION_SECONDS))

    def _needs_fetch(self, snapshot: sqlite3.Row, force_after: float | None) -> bool:
        checked = snapshot["checked_at"]
        if not self.client.configured:
            return False
        if checked is None:
            return True
        if force_after is not None:
            return checked < force_after
        wait = ERROR_RETRY_SECONDS if snapshot["error"] else self.ttl_seconds
        return time.time() - checked >= wait

    def _read_game(self, game_id: str, date_from: date | None, date_to: date | None,
                   force_after: float | None = None) -> tuple[dict, list[dict], float | None]:
        period = f"{date_from}:{date_to}" if date_from is not None else "latest"
        snapshot = self._snapshot(game_id, period)
        if self._needs_fetch(snapshot, force_after):
            with self._lock:
                game_lock = self._game_locks.setdefault(game_id, Lock())
            with game_lock:
                # 等待同一游戏的查询完成后重读缓存，避免同时到达的请求重复取数。
                snapshot = self._snapshot(game_id, period)
                if self._needs_fetch(snapshot, force_after):
                    try:
                        with self._upstream_slots:
                            records = self.client.fetch(game_id, date_from, date_to)
                    except ReportUpstreamError as error:
                        logger.warning("游戏 %s 日报同步失败：%s", game_id, error)
                        self._save_attempt(game_id, period, None, str(error))
                    else:
                        if date_from is None and records:
                            records = [max(records, key=lambda row: row["dwDate"])]
                        self._save_attempt(game_id, period, records, None)
                    snapshot = self._snapshot(game_id, period)

        rows = json.loads(snapshot["rows_json"]) if snapshot["rows_json"] else []
        error = snapshot["error"] if self.client.configured else "日报接口未配置。"
        synced = snapshot["synced_at"]
        status = ("stale" if rows else "error") if error else ("ready" if rows else "empty")
        return {"game_id": game_id, "game_name": snapshot["game_name"], "status": status,
                "error": error, "synced_at": _iso_time(synced)}, rows, synced

    def query(self, *, game_id: str | None = None, name: str = "", date_from: date | None = None,
              date_to: date | None = None, refresh: bool = False) -> dict:
        with self._connect() as db:
            registered = [row["game_id"] for row in db.execute("SELECT game_id FROM games ORDER BY rowid")]
        game_ids = [gid for gid in registered if game_id is None or gid == game_id]
        force_after = time.time() if refresh else None

        def read(gid):
            return self._read_game(gid, date_from, date_to, force_after)

        if len(game_ids) > 1:
            with ThreadPoolExecutor(max_workers=UPSTREAM_CONCURRENCY) as pool:
                snapshots = list(pool.map(read, game_ids))
        else:
            snapshots = [read(gid) for gid in game_ids]
        games, rows, sync_times = [], [], []
        keyword = name.strip().casefold()
        for game, reports, synced in snapshots:
            matched = [row for row in reports if keyword in row["gameName"].casefold()]
            if not matched and keyword not in (game["game_name"] or "").casefold():
                continue
            games.append(game)
            rows.extend(matched)
            if synced is not None:
                sync_times.append(synced)
        rows.sort(key=lambda row: (row["gameName"].casefold(), row["gameId"]))
        rows.sort(key=lambda row: row["dwDate"], reverse=True)
        return {"configured": self.client.configured, "total_registered": len(registered),
                "last_synced_at": _iso_time(max(sync_times, default=None)), "games": games, "rows": rows}
