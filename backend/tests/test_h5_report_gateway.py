"""离线校验 H5 报表出口的配置来源、请求边界和错误脱敏。"""

import os
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import ANY, patch

from fastapi.testclient import TestClient

from app.services.h5_report_api import H5ReportClient, ReportUpstreamError
from app.services.h5_report_gateway import create_gateway


APP_ID = "developer.h5.report.excellent.app-id"
APP_SECRET = "developer.h5.report.excellent.app-secret"


class H5ReportGatewayTests(unittest.TestCase):
    def setUp(self):
        # 同名环境变量既不能覆盖文件配置，也不能补齐文件中缺失的凭据。
        env = {APP_ID: "env-app", APP_SECRET: "env-secret"}
        self.enterContext(patch.dict(os.environ, env, clear=True))
        self.settings = Path(self.enterContext(TemporaryDirectory())) / ".env"
        self.settings.write_text(f"{APP_ID}=test-app\n{APP_SECRET}=test-secret\n", encoding="utf-8")
        self.fetch = self.enterContext(patch.object(H5ReportClient, "fetch", autospec=True, return_value=[]))

    def test_missing_file_credentials_fail_at_startup(self):
        for key in (APP_ID, APP_SECRET):
            with self.subTest(only=key):
                self.settings.write_text(f"{key}=test-value\n", encoding="utf-8")
                with self.assertRaises(RuntimeError):
                    create_gateway(self.settings)

    def test_latest_uses_file_credentials_and_returns_rows(self):
        rows = [{"gameId": "96777", "h5PlayUv": 0}]
        self.fetch.return_value = rows
        with patch.object(H5ReportClient, "__init__", autospec=True, side_effect=H5ReportClient.__init__) as init:
            with TestClient(create_gateway(self.settings)) as client:
                for dates in ({}, {"date_from": None, "date_to": None}):
                    with self.subTest(dates=dates):
                        self.fetch.reset_mock()
                        response = client.post("/reports", json={"game_id": "96777", **dates})
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(response.json(), rows)
                        self.fetch.assert_called_once_with(ANY, "96777", None, None)
            init.assert_called_with(ANY, "test-app", "test-secret")

    def test_date_range_includes_both_endpoints(self):
        # 同日和整整 31 天均合法，同时覆盖游戏 ID 的长度边界。
        with TestClient(create_gateway(self.settings)) as client:
            for game_id, end in (("1", date(2026, 1, 1)), ("9" * 24, date(2026, 1, 31))):
                with self.subTest(game_id=game_id):
                    self.fetch.reset_mock()
                    body = {"game_id": game_id, "date_from": "2026-01-01", "date_to": end.isoformat()}
                    response = client.post("/reports", json=body)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json(), [])
                    self.fetch.assert_called_once_with(ANY, game_id, date(2026, 1, 1), end)

    def test_invalid_requests_never_reach_upstream(self):
        invalid = [
            {"game_id": ""},
            {"game_id": "9" * 25},
            {"game_id": "9677a"},
            {"date_from": "2026-01-01"},
            {"date_to": "2026-01-31"},
            {"date_from": "2026-01-02", "date_to": "2026-01-01"},
            {"date_from": "2026-01-01", "date_to": "2026-02-01"},
            {"url": "https://example.invalid/"},
            {"params": {"limit": 100}},
            {"page": 2},
        ]
        with TestClient(create_gateway(self.settings)) as client:
            for fields in invalid:
                with self.subTest(fields=fields):
                    response = client.post("/reports", json={"game_id": "96777", **fields})
                    self.assertEqual(response.status_code, 422)
        self.fetch.assert_not_called()

    def test_upstream_error_is_redacted(self):
        self.fetch.side_effect = ReportUpstreamError("private-diagnostic: test-secret")
        with TestClient(create_gateway(self.settings)) as client:
            response = client.post("/reports", json={"game_id": "96777"})
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("private-diagnostic", response.text)
        self.assertNotIn("test-secret", response.text)
