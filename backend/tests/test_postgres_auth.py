"""经登录 HTTP 路由验证 PostgreSQL 失败计数、窗口重置和会话注销。"""

import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from unittest.mock import patch

from fastapi.testclient import TestClient

from tests import application
from tests.postgres import isolated_schema, postgres_dsn
from app.services import auth


class PostgresAuthTests(unittest.TestCase):
    def setUp(self):
        dsn = postgres_dsn()
        self.enterContext(isolated_schema(auth, "AUTH_SCHEMA"))
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": dsn}))
        self.store = auth.AuthStore()
        self.assertEqual(self.store.database.schema, auth.AUTH_SCHEMA)
        self.store.create_user("tester", "test-password-only")
        # 只有登录接口注入真实 PostgreSQL 实例，其他业务存储仍使用临时目录。
        self.app = application.create_app(auth_store=self.store)
        self.headers = {"X-Requested-With": "GameAgent"}
        self.client = self.enterContext(closing(TestClient(self.app)))

    def login(self, client, username="tester", password="wrong"):
        return client.post("/api/auth/login", headers=self.headers, json={"username": username, "password": password})

    def failures(self):
        with self.store.database.connect() as db:
            row = db.execute("SELECT failures FROM login_attempts WHERE source_hash = %s",
                             (auth.token_digest("testclient"),)).fetchone()
        return row["failures"] if row else 0

    def test_success_clears_attempts_and_logout_invalidates_session(self):
        wrong = self.login(self.client)
        unknown = self.login(self.client, username="missing")
        self.assertEqual((wrong.status_code, unknown.status_code), (401, 401))
        self.assertEqual(wrong.json(), unknown.json())
        self.assertEqual(self.failures(), 2)
        self.assertEqual(self.login(self.client, password="test-password-only").status_code, 200)
        self.assertEqual(self.failures(), 0)
        token = self.client.cookies.get(auth.COOKIE_NAME)
        self.assertEqual(self.client.get("/api/auth/session").status_code, 200)
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.headers).status_code, 200)
        self.assertIsNone(self.store.session_user(token))
        self.assertEqual(self.client.get("/api/auth/session").status_code, 401)

    def test_unavailable_database_keeps_session_and_returns_retryable_error(self):
        from app import database

        self.assertEqual(self.login(self.client, password="test-password-only").status_code, 200)
        token = self.client.cookies.get(auth.COOKIE_NAME)
        # 会话查询在中间件，登录在路由内。两条路径都不得回显底层连接错误。
        with patch.object(database, "_pool", side_effect=database.Error("测试连接内部信息")):
            for response in (self.client.get("/api/auth/session"), self.login(self.client), self.client.get("/api/health")):
                self.assertEqual(response.status_code, 503)
                self.assertNotIn("测试连接内部信息", response.text)
        self.assertEqual(self.client.cookies.get(auth.COOKIE_NAME), token)
        self.assertEqual(self.client.get("/api/auth/session").status_code, 200)

    def test_concurrent_attempts_share_a_window_per_source(self):
        def request_failure(_):
            # 每条并发请求使用独立客户端，来源地址相同。无需启动真实工作流生命周期。
            with closing(TestClient(self.app)) as client:
                return self.login(client).status_code

        # 只替换耗时的密码计算，登录锁、SQL、事务提交与 HTTP 错误映射均真实执行。
        with patch.object(auth, "verify_password", return_value=False), patch.object(auth, "time") as clock:
            clock.time.return_value = 1000
            with ThreadPoolExecutor(max_workers=20) as pool:
                responses = list(pool.map(request_failure, range(20)))
            self.assertCountEqual(responses, [401] * 10 + [429] * 10)
            self.assertEqual(self.failures(), 10)
            clock.time.return_value = 1059
            limited = self.login(self.client)
            self.assertEqual(limited.status_code, 429)
            self.assertEqual(limited.headers["retry-after"], "60")
            with closing(TestClient(self.app, client=("other-client", 50000))) as other:
                self.assertEqual(self.login(other).status_code, 401)
            clock.time.return_value = 1060
            self.assertEqual(self.login(self.client).status_code, 401)
            self.assertEqual(self.failures(), 1)
