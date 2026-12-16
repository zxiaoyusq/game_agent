"""验证真实应用的启动前置条件、工作流所有权、关停和异常清理。"""

import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from app import config, database, lifespan
from app.api.routes.health import health_check
from app.services import auth, documents, game_reports, mcp_activity
from app.services.workflow import checkpoint_store, engine, run_postgres
from tests.application import main
from tests.postgres import isolated_schema, postgres_dsn


class StartupConfigTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(database, "_offline_tests", False))
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": ""}))
        self.enterContext(patch.object(documents, "DATA_DIR", self.root))
        self.enterContext(patch.object(engine, "STORE", self.root / "workflow"))

    def test_import_neither_loads_legacy_backends_nor_touches_storage(self):
        # 新解释器不导入 tests，禁用本机配置文件，只检查生产的默认组装。
        script = """
import sys
from unittest.mock import patch
with patch("dotenv.load_dotenv", return_value=False), patch("psycopg.connect", side_effect=AssertionError):
    from app.main import app
    from app import database
assert not database._pools
assert not database.offline_test_mode()
for name in ("app.services.business_migration", "app.services.workflow.checkpoint_migration",
             "app.services.workflow.legacy_run_snapshot", "app.services.workflow.event_metrics",
             "app.services.workflow.run_migration", "langgraph.checkpoint.sqlite"):
    assert name not in sys.modules, name
"""
        data = self.root / "unused"
        subprocess.run([sys.executable, "-c", script], check=True, timeout=60,
                       env={**os.environ, "GAME_DATA_DIR": str(data), "GAME_MCP_CONFIG": ""})
        self.assertFalse(data.exists())

    async def test_missing_dsn_refuses_startup_and_ignores_old_snapshot(self):
        with patch.object(lifespan, "_recover_store") as recover, patch.object(database, "_pool") as pool:
            with self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
                async with lifespan.backend_lifespan(main.create_app()):
                    self.fail("不允许未配置连接的应用启动")
            recover.assert_not_called()
            self.assertFalse(engine.STORE.exists())
            with self.assertRaises(HTTPException) as failure:
                health_check()
            self.assertEqual(failure.exception.status_code, 503)
            stale = engine.STORE / "projects/old.json"
            stale.parent.mkdir(parents=True)
            stale.write_bytes(b'{"id":"old"}')
            for operation in (lambda: engine.load("projects", "old"), lambda: documents.read(stale),
                              lambda: documents.delete(stale), lambda: engine.load("runs", "old")):
                with self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
                    operation()
            self.assertEqual(stale.read_bytes(), b'{"id":"old"}')
            pool.assert_not_called()


class PostgresLifecycleTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn(), "GAME_MCP_CONFIG": ""}))
        for module, name in ((documents, "SCHEMA"), (run_postgres, "SCHEMA"),
                             (checkpoint_store, "CHECKPOINT_SCHEMA"), (auth, "AUTH_SCHEMA"),
                             (game_reports, "REPORT_SCHEMA"), (mcp_activity, "MCP_SCHEMA")):
            self.enterContext(isolated_schema(module, name))
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.enterContext(patch.object(engine, "STORE", self.root / "workflow"))
        self.enterContext(patch.object(documents, "DATA_DIR", self.root))
        self.enterContext(patch.object(config, "KNOWLEDGE_DIR", self.root / "knowledge"))
        self.skills = self.enterContext(patch.object(lifespan, "import_skill_library"))
        self.enterContext(patch.object(lifespan, "import_production_library"))

    async def test_first_owner_keeps_running_second_instance_cannot_recover(self):
        app = main.create_app()
        async with app.router.lifespan_context(app):
            self.assertEqual(health_check(), {"status": "ok"})
            self.assertTrue((config.KNOWLEDGE_DIR / "art/docs").is_dir())
            engine.save("projects", {"id": "p", "workspace": "games/p", "created_at": engine.now(),
                                     "stages": [{"id": "art", "run_id": "r"}]})
            engine.save("runs", {"id": "r", "project_id": "p", "stage": "art", "status": "running",
                                 "created_at": engine.now(), "updated_at": engine.now(), "events": []})
            owner = database._owner
            # 目录不同也必须共享数据库锁，第二实例不能关闭第一实例的连接池。
            with patch.object(engine, "STORE", self.root / "other"), patch.object(database, "close_pools") as close:
                with self.assertRaisesRegex(RuntimeError, "PostgreSQL 工作流已由"):
                    async with lifespan.backend_lifespan(main.create_app()):
                        self.fail("第二实例不能获得同一数据库的执行权")
                close.assert_not_called()
            self.assertIs(database._owner, owner)
            self.assertEqual(engine.load("runs", "r")["status"], "running")
            self.skills.assert_called_once()
        self.assertFalse(database._pools)
        self.assertIsNone(database._owner)
        self.assertTrue(owner.session.closed)
        async with lifespan.backend_lifespan(main.create_app()):
            run = engine.load("runs", "r")
            self.assertEqual(run["status"], "interrupted")
            self.assertEqual([e["type"] for e in run["events"]], ["interrupted"])

    async def test_failed_setup_and_shutdown_release_locks_and_pools(self):
        app = main.create_app()
        with patch.object(app.state.auth_store, "setup", side_effect=OSError("模拟建表失败")):
            with self.assertRaisesRegex(OSError, "模拟建表失败"):
                async with lifespan.backend_lifespan(app):
                    self.fail("初始化失败不能进入服务")
        self.skills.assert_not_called()
        self.assertFalse(database._pools)
        self.assertIsNone(database._owner)

        async def failed_shutdown():
            # 工作者退出前仍可提交最后一次状态，实例和工作目录的锁都未交还。
            self.assertTrue(database._owner.ping())
            self.assertTrue(database._pools)
            with self.assertRaises(RuntimeError), lifespan.own_workflow_store(engine.STORE):
                self.fail("关停中不能让出工作目录")
            raise RuntimeError("模拟关停失败")

        with patch.object(engine, "shutdown_workers", side_effect=failed_shutdown):
            with self.assertRaisesRegex(RuntimeError, "模拟关停失败"):
                async with lifespan.backend_lifespan(app):
                    pass
        self.assertFalse(database._pools)
        self.assertIsNone(database._owner)
        with lifespan.own_workflow_store(engine.STORE), database.own_postgres_store():
            pass
