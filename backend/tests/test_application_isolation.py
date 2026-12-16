"""普通测试不应继承服务的数据库连接或数据目录。"""

import os
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.business_db import BusinessDatabase
from app.services.image_jobs import ImageJobs
from tests import application
from tests.offline_business import OfflineDatabase
from tests.postgres import postgres_dsn


class ApplicationIsolationTests(unittest.TestCase):
    def test_default_application_uses_temporary_storage(self):
        directory = Path(os.environ["GAME_DATA_DIR"])
        self.assertNotEqual(directory, application.config.BASE_DIR / "data")
        app = application.create_app()
        self.assertEqual(app.state.auth_store.database.path, directory / "auth" / "users.sqlite")
        self.assertIsInstance(app.state.auth_store.database, OfflineDatabase)
        self.assertIs(type(application.main.app.state.auth_store.database), BusinessDatabase)
        self.assertIsNone(app.state.mcp_monitor)

    def test_production_stores_require_postgres_even_when_offline_tests_are_enabled(self):
        directory = Path(os.environ["GAME_DATA_DIR"])
        with patch.dict(os.environ, {"GAME_DATABASE_URL": "", "GAME_MCP_CONFIG": ""}), \
                patch("sqlite3.connect", side_effect=AssertionError("不能回退到 SQLite")):
            state = application.main.create_app().state
            for store in (state.auth_store, state.game_report_store, state.mcp_activity,
                          ImageJobs(directory, directory / "image_jobs")):
                with self.subTest(store=type(store).__name__), self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
                    store.setup()

    def test_rejects_production_or_implicit_database_without_connecting(self):
        for dsn in ("dbname=game_agent", "host=localhost", "postgresql://localhost/contest", "invalid"):
            with self.subTest(dsn=dsn), patch.dict(os.environ, {"GAME_TEST_POSTGRES_URL": dsn}):
                with self.assertRaisesRegex(ValueError, "GAME_TEST_POSTGRES_URL"):
                    postgres_dsn()
