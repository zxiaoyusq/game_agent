"""仅读取临时旧库，验证 PostgreSQL 导入的完整性、可重跑性和防误覆盖。"""

import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services import auth, business_migration, game_reports, image_jobs, mcp_activity
from tests.offline_business import offline_activity, offline_auth, offline_images, offline_reports
from tests.postgres import isolated_schema, postgres_dsn
from tests.test_game_reports import FakeReportClient, report_row


class BusinessMigrationTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        # 正式业务与迁移命令均指向本次创建的随机 schema。
        for module, name in ((auth, "AUTH_SCHEMA"), (game_reports, "REPORT_SCHEMA"),
                             (mcp_activity, "MCP_SCHEMA"), (image_jobs, "IMAGE_SCHEMA")):
            schema = self.enterContext(isolated_schema(module, name))
            self.enterContext(patch.object(business_migration, name, schema))

    def test_import_read_only_preserves_session_order_receipts_and_sequences(self):
        users = offline_auth(self.root / "auth/users.sqlite")
        users.create_user("fixture", "test-only")
        user, token = users.login("fixture", "test-only", "source")
        with self.assertRaises(auth.InvalidCredentials):
            users.login("fixture", "bad", "source")

        client = FakeReportClient()
        reports = offline_reports(self.root / "game-reports/reports.sqlite3", client)
        for key in ("50", "20"):
            client.rows[key] = [report_row(key, "测试" + key, "2026-01-01")]
            reports.register(key)

        activity = offline_activity(self.root / "mcp/activity.sqlite3")
        with activity.database.connect() as db:
            db.execute("INSERT INTO calls VALUES (12, ?, 'tool', 'query', 'client', 'ok', 99, '')", (time.time(),))
        files = self.root / "workflow/image_jobs"
        jobs = offline_images(self.root, files)
        with jobs._db(create=True) as db:
            db.execute("""INSERT INTO jobs(id, owner, request_id, fingerprint, status, model, size,
                          quality, reference_count, created_at, updated_at, error)
                          VALUES (?, 'client', 'first', 'digest', 'interrupted', 'test', '1024x1024',
                                  'high', 0, 'test', 'test', '测试中断')""", ("a" * 32,))

        sources = {p: p.read_bytes() for p in self.root.rglob("*.sqlite*")}
        self.assertEqual(len(sources), 4)
        expected = {
            auth.AUTH_SCHEMA: {"users": 1, "sessions": 1, "login_attempts": 1},
            game_reports.REPORT_SCHEMA: {"games": 2, "snapshots": 2},
            mcp_activity.MCP_SCHEMA: {"calls": 1},
            image_jobs.IMAGE_SCHEMA: {"jobs": 1},
        }
        with patch.object(sqlite3, "connect", wraps=sqlite3.connect) as read:
            self.assertEqual(business_migration.migrate_business(self.root), expected)
            self.assertEqual(business_migration.migrate_business(self.root), expected)
            self.assertEqual(read.call_count, 8)
            for call in read.call_args_list:
                self.assertTrue(call.kwargs["uri"])
                self.assertTrue(call.args[0].endswith("?mode=ro"))

        # 重新按生产路径访问，旧会话、日报、监控游标和作业归属均保留。
        self.assertEqual(auth.AuthStore().session_user(token), user)
        current = game_reports.GameReportStore(client)
        current.register("10")
        result = current.query()
        self.assertEqual([row["game_id"] for row in result["games"]], ["50", "20", "10"])
        self.assertEqual(len(result["rows"]), 2)
        self.assertEqual([call[0] for call in client.calls], ["50", "20", "10"])
        monitor = mcp_activity.MCPActivity()
        monitor._insert("tool", "next", "client", "ok", 1, "")
        self.assertEqual([row["id"] for row in monitor.events(1, None, None, "", None, 10)["items"]], [13, 12])
        current_jobs = image_jobs.ImageJobs(self.root, files)
        self.assertEqual(current_jobs.get("a" * 32, "client"), jobs.get("a" * 32, "client"))
        with self.assertRaises(PermissionError):
            current_jobs.get("a" * 32, "other")

        # 目标已产生新记录时，重复运行必须拒绝覆盖，旧库不应被任何步骤修改。
        with self.assertRaisesRegex(ValueError, "已有业务数据"):
            business_migration.migrate_business(self.root)
        self.assertEqual(current.query()["total_registered"], 3)
        self.assertEqual(sources, {p: p.read_bytes() for p in self.root.rglob("*.sqlite*")})
