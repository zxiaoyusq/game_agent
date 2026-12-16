"""在独立的 PostgreSQL schema 中复核登录、日报、调用日志和图片作业。"""

import asyncio
import os
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from psycopg import Connection, OperationalError

from app import database, services
from app.services import auth, game_reports, image_jobs, mcp_activity
from tests.postgres import isolated_schema, postgres_dsn
from tests.test_game_reports import FakeReportClient, report_row
from tests.test_image_jobs import picture


class PostgresBusinessTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(patch("sqlite3.connect", side_effect=AssertionError("业务库不应访问 SQLite")))

    def test_sessions_and_preview_tickets_survive_reopen_and_revoke_together(self):
        self.enterContext(isolated_schema(auth, "AUTH_SCHEMA"))
        users = auth.AuthStore()
        users.create_user("fixture", "test-only")
        expected, token = users.login("fixture", "test-only", "source")
        ticket = auth.run_preview_ticket(token, "one")
        peer = auth.AuthStore()
        self.assertEqual(peer.session_user(token), expected)
        self.assertTrue(peer.permits_run_preview("one", ticket))
        self.assertFalse(peer.permits_run_preview("two", ticket))
        _, replacement = peer.login("fixture", "test-only", "source", previous_token=token)
        self.assertFalse(users.permits_run_preview("one", ticket))
        self.assertIsNone(users.session_user(token))
        self.assertEqual(users.session_user(replacement), expected)

    def test_report_order_snapshot_and_failed_refresh(self):
        self.enterContext(isolated_schema(game_reports, "REPORT_SCHEMA"))
        client = FakeReportClient()
        client.rows = {key: [report_row(key, "游戏" + key, "2026-01-01")] for key in ("30", "10")}
        first = game_reports.GameReportStore(client)
        first.register("30")
        first.register("10")
        again = game_reports.GameReportStore(client)
        result = again.query()
        self.assertEqual([game["game_id"] for game in result["games"]], ["30", "10"])
        self.assertEqual(len(client.calls), 2)
        client.error = "模拟上游超时"
        stale = again.query(game_id="30", refresh=True)
        self.assertEqual(stale["games"][0]["status"], "stale")
        self.assertEqual(stale["rows"], client.rows["30"])
        self.assertEqual(first.query(game_id="30")["rows"], stale["rows"])
        self.assertEqual(len(client.calls), 3)

    def test_report_registration_limit_across_instances(self):
        self.enterContext(isolated_schema(game_reports, "REPORT_SCHEMA"))
        self.enterContext(patch.object(game_reports, "MAX_GAMES", 1))

        def register(index):
            store = game_reports.GameReportStore(FakeReportClient(configured=False))
            try:
                return store.register(str(index))["game_id"]
            except game_reports.GameReportLimitError:
                return None

        with ThreadPoolExecutor(max_workers=5) as pool:
            succeeded = [key for key in pool.map(register, range(5)) if key is not None]
        self.assertEqual(len(succeeded), 1)
        self.assertEqual(register(succeeded[0]), succeeded[0])

    def test_report_batch_read_only_refreshes_stale_rows(self):
        self.enterContext(isolated_schema(game_reports, "REPORT_SCHEMA"))
        client = FakeReportClient()
        store = game_reports.GameReportStore(client)
        ids = ["31", "10", "12", "52"]
        for key in ids:
            client.rows[key] = [report_row(key, "游戏" + key, "2026-01-01")]
            store.register(key)
        client.calls.clear()
        # 登记顺序和全局总数不因按 ID 过滤或只刷新少数记录而变化。
        with patch.object(store.database, "connect", wraps=store.database.connect) as connect, \
                patch.object(game_reports, "ThreadPoolExecutor", side_effect=AssertionError("命中缓存无需线程池")):
            self.assertEqual([game["game_id"] for game in store.query()["games"]], ids)
            self.assertEqual(connect.call_count, 1)
            filtered = store.query(game_id="10")
            self.assertEqual(filtered["total_registered"], len(ids))
            self.assertEqual(filtered["rows"], client.rows["10"])
            self.assertEqual(connect.call_count, 2)
        self.assertEqual(client.calls, [])
        with store.database.connect() as db:
            db.execute("UPDATE snapshots SET checked_at=0 WHERE game_id='31'")
            db.execute("DELETE FROM snapshots WHERE game_id='12'")
        # 强制两个请求看见同一批过期记录，锁内复核应合并对同一游戏的回源。
        barrier = Barrier(2, timeout=5)
        read = store._board_snapshots

        def read_together(*args):
            batch = read(*args)
            barrier.wait()
            return batch

        with patch.object(store, "_board_snapshots", read_together), ThreadPoolExecutor(2) as pool:
            first, second = list(pool.map(lambda _: store.query(), range(2)))
        self.assertEqual(first, second)
        self.assertCountEqual(client.calls, [("31", None, None), ("12", None, None)])
        self.assertEqual([game["game_id"] for game in first["games"]], ids)

    def test_monitor_cleanup_is_throttled_and_cannot_rollback_new_calls(self):
        self.enterContext(isolated_schema(mcp_activity, "MCP_SCHEMA"))
        monitor = mcp_activity.MCPActivity()
        monitor.setup()
        execute = Connection.execute
        attempts = []

        def fail_first_cleanup(db, sql, *args, **kwargs):
            if str(sql).startswith("DELETE FROM calls"):
                attempts.append(sql)
                if len(attempts) == 1:
                    raise OperationalError("模拟过期清理失败")
            return execute(db, sql, *args, **kwargs)

        def record(index):
            monitor._insert("tool", str(index), "fixture", "ok", 1, "")

        with patch.object(Connection, "execute", fail_first_cleanup):
            with self.assertLogs("app.services.mcp_activity", level="WARNING"), ThreadPoolExecutor(6) as pool:
                list(pool.map(record, range(12)))
            self.assertEqual(len(attempts), 1)
            self.assertEqual(monitor.overview(1)["total"], 12)
            with monitor.database.connect() as db:
                db.execute("UPDATE calls SET at=0 WHERE operation='0'")
            self.assertEqual(monitor.overview(168)["total"], 11)
            monitor._next_cleanup = 0
            record(12)
            self.assertEqual(len(attempts), 2)
        with monitor.database.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) AS n FROM calls").fetchone()["n"], 12)

    async def test_monitor_filters_cursor_buckets_and_legacy_probe(self):
        self.enterContext(isolated_schema(mcp_activity, "MCP_SCHEMA"))
        activity = mcp_activity.MCPActivity()
        now = time.time()
        # 前两个时间点位于第一个五分钟区间的首尾，不能在取整时落入同一相邻桶。
        for offset, kind, operation, status, detail in (
                (1, "protocol", "initialize", "ok", ""), (299, "tool", "query?%_", "error", ""),
                (300, "tool", "next", "ok", ""), (3599, "http", "GET /mcp/", "error", "HTTP 405")):
            with patch.object(mcp_activity.time, "time", return_value=now - 3600 + offset):
                await activity.record(kind, operation, "fixture", status, time.perf_counter(), detail)
        peer = mcp_activity.MCPActivity()
        with patch.object(mcp_activity.time, "time", return_value=now):
            overview = peer.overview(1)
            self.assertEqual((overview["total"], overview["failed"], overview["clients"]), (3, 1, 1))
            self.assertEqual([point["total"] for point in overview["trend"][:2]], [2, 1])
            self.assertEqual(overview["last_handshake"]["client"], "fixture")
            first = peer.events(1, None, None, "", None, 2)
            second = peer.events(1, None, None, "", first["next_cursor"], 2)
            self.assertEqual([v["id"] for v in first["items"] + second["items"]], [4, 3, 2, 1])
            self.assertEqual(first["items"][0]["status"], "probe")
            self.assertIsNone(second["next_cursor"])
            self.assertEqual(peer.events(1, "error", "tool", "?%_", None, 10)["items"], [second["items"][0]])
            self.assertEqual(len(peer.events(1, None, None, "FIXTURE", None, 10)["items"]), 4)

    async def test_image_job_lock_replay_publish_and_recovery(self):
        self.enterContext(isolated_schema(image_jobs, "IMAGE_SCHEMA"))
        entered, release = asyncio.Event(), asyncio.Event()
        png = picture()

        async def generate(**options):
            entered.set()
            await release.wait()
            return png

        gateway = SimpleNamespace(ALLOWED_SIZES={"1024x1024"}, ALLOWED_QUALITIES={"high"},
                                  model_candidates=lambda _: ["test-model"], generate=AsyncMock(side_effect=generate))
        self.enterContext(patch.object(services, "art_image", gateway, create=True))
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        store = root / "images"
        jobs = image_jobs.ImageJobs(root, store)
        peer = image_jobs.ImageJobs(root, store)
        self.addAsyncCleanup(jobs.shutdown)
        self.addAsyncCleanup(peer.shutdown)
        params = dict(client_id="client", project_id=None, request_id="draw", prompt="本地测试",
                      size="1024x1024", quality="high", model=None, reference_paths=[])
        job = await jobs.start(**params)
        await asyncio.wait_for(entered.wait(), 5)
        self.assertEqual(peer.recover(), 0)
        self.assertEqual((await peer.start(**params))["id"], job["id"])
        with self.assertRaises(PermissionError):
            peer.get(job["id"], "other")
        release.set()
        async with asyncio.timeout(5):
            while peer.get(job["id"], "client")["status"] == "running":
                await asyncio.sleep(0.01)
        record, path = peer.file(job["id"], "client")
        self.assertEqual(record, await peer.start(**params))
        self.assertEqual(path.read_bytes(), png)
        self.assertEqual(list(store.iterdir()), [path])
        gateway.generate.assert_awaited_once()

        # 独立插入一条未持有作业锁的排队记录，模拟服务在派发前掉电。
        with database.connection(image_jobs.IMAGE_SCHEMA) as db:
            db.execute("""INSERT INTO jobs(id, owner, request_id, fingerprint, status, model, size,
                          quality, reference_count, created_at, updated_at)
                          VALUES (%s, 'client', 'abandoned', 'test', 'queued', 'test', '1024x1024',
                                  'high', 0, 'test', 'test')""", ("a" * 32,))
        self.assertEqual(peer.recover(), 1)
        self.assertEqual(jobs.get("a" * 32, "client")["status"], "interrupted")
        self.assertEqual(jobs.recover(), 0)
        gateway.generate.assert_awaited_once()
