"""校验日报接口签名、分页与模板字段口径，不调用真实上游。"""

import hashlib
import hmac
import json
import os
import unittest
from datetime import date
from unittest.mock import patch

import httpx

from app.services.h5_report_api import H5ReportClient, REPORT_URL, ReportUpstreamError


def report(day, **fields):
    return {"gameId": "96777", "gameName": "测试游戏", "dwDate": day, **fields}


def page(total, rows):
    return httpx.Response(200, json={"code": 0, "data": {"total": total, "list": rows}})


class H5ReportApiTests(unittest.TestCase):
    def call(self, handler, start=None, end=None):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        with patch("app.services.h5_report_api.httpx.Client", return_value=client):
            return H5ReportClient("test-app", "test-secret").fetch("96777", start, end)

    def test_latest_signs_exact_payload_and_preserves_missing_and_zero(self):
        def handler(request):
            self.assertEqual(str(request.url), REPORT_URL)
            self.assertEqual(request.method, "POST")
            self.assertEqual(json.loads(request.content), {"gameId": "96777", "page": 1, "limit": 1})
            digest = hashlib.sha256(request.content).hexdigest()
            message = f"test-app\n{request.headers['X-Timestamp']}\n{digest}".encode()
            self.assertEqual(
                request.headers["X-Signature"], hmac.digest(b"test-secret", message, "sha256").hex(),
            )
            return page(24, [report("20261128", uctr="7.13%", playRet1Rate="0%", h5PlayUv=0, grossIncome=1)])

        row, = self.call(handler)
        self.assertEqual(row["dwDate"], "2026-11-28")
        self.assertEqual(row["uctr"], 0.0713)
        self.assertEqual(row["playRet1Rate"], 0.0)
        self.assertEqual(row["h5PlayUv"], 0)
        self.assertIsNone(row["h5ShowPv"])
        self.assertIsNone(row["networkPlayUv"])
        self.assertNotIn("grossIncome", row)

    def test_show_and_network_metrics_keep_counts_ratio_and_minutes(self):
        metrics = {
            "h5ShowPv": 7091,
            "h5ShowUv": 3404,
            "pctr": 0.04569172,
            "networkPlayUv": 133,
            "noNetworkPlayUv": 0,
            "networkAvgPlayDur": 2.57,
            "noNetworkAvgPlayDur": 0.0,
        }
        row, = self.call(lambda _: page(1, [report("20261202", **metrics)]))
        self.assertEqual({field: row[field] for field in metrics}, metrics)

    def test_arpu10k_keeps_the_upstream_metric_without_recalculating(self):
        # 使用上游口径；即使有收入与游玩人数，也不能推算缺失值。
        for value in (0.03, 0.0, None):
            with self.subTest(value=value):
                raw = report("20261213", grossIncome=0.05, h5PlayUv=15589)
                if value is not None:
                    raw["arpu10k"] = value
                row, = self.call(lambda _: page(1, [raw]))
                self.assertEqual(row["arpu10k"], value)
                self.assertNotIn("grossIncome", row)

    def test_date_query_reads_remaining_pages(self):
        seen = []

        def handler(request):
            body = json.loads(request.content)
            self.assertEqual(body["dwDateStart"], "2026-11-27")
            self.assertEqual(body["dwDateEnd"], "2026-11-28")
            seen.append(body["page"])
            return page(2, [report("2026-11-28" if body["page"] == 1 else "2026-11-27", avgPlayCnt=1.31)])

        rows = self.call(handler, date(2026, 11, 27), date(2026, 11, 28))
        self.assertEqual(seen, [1, 2])
        self.assertEqual([row["dwDate"] for row in rows], ["2026-11-28", "2026-11-27"])
        self.assertEqual(rows[0]["avgPlayCnt"], 1.31)

    def test_rejects_report_for_a_different_game(self):
        with self.assertRaisesRegex(ReportUpstreamError, "不匹配"):
            self.call(lambda _: page(1, [report("20261128", gameId="96778")]))

    def test_rejects_incomplete_report_pages(self):
        with self.assertRaisesRegex(ReportUpstreamError, "不一致"):
            self.call(lambda _: page(1, []), date(2026, 11, 28), date(2026, 11, 28))

    def test_business_errors_do_not_leak_upstream_messages(self):
        def fail(_):
            return httpx.Response(200, json={"code": 41000, "message": "不要显示上游诊断"})

        with self.assertRaisesRegex(ReportUpstreamError, r"^日报接口未返回成功结果（状态码 41000）。$"):
            self.call(fail)

    def test_local_reports_only_send_filters_and_keep_normalized_fields(self):
        def handler(request):
            self.assertEqual(str(request.url), "http://localhost/reports")
            self.assertEqual(json.loads(request.content), {
                "game_id": "96777", "date_from": "2026-11-27", "date_to": "2026-11-28",
            })
            self.assertNotIn("X-App-Id", request.headers)
            self.assertNotIn("X-Signature", request.headers)
            return httpx.Response(200, json=[report("20261128", arpu10k=0, pctr=0.05, grossIncome=1)])

        env = {"H5_REPORT_SOCKET": "/run/test.sock", "H5_REPORT_APP_ID": "test", "H5_REPORT_APP_SECRET": "unused"}
        with patch.dict(os.environ, env), patch.object(httpx, "HTTPTransport", return_value=httpx.MockTransport(handler)) as transport:
            client = H5ReportClient.from_env()
            self.assertTrue(client.configured)
            row, = client.fetch("96777", date(2026, 11, 27), date(2026, 11, 28))
            transport.assert_called_once_with(uds=env["H5_REPORT_SOCKET"], trust_env=False)
        self.assertEqual(row["arpu10k"], 0)
        self.assertEqual(row["pctr"], 0.05)
        self.assertNotIn("grossIncome", row)

    def test_local_failure_never_falls_back_to_direct_requests(self):
        client = H5ReportClient("", "", socket_path="/run/test.sock")
        for response in (httpx.Response(502), httpx.Response(307, headers={"Location": REPORT_URL}),
                         httpx.Response(200, json=[report("20261128", gameId="1")])):
            with self.subTest(status=response.status_code), patch.object(httpx.Client, "post", return_value=response) as post:
                response.request = httpx.Request("POST", "http://localhost/reports")
                with self.assertRaises(ReportUpstreamError):
                    client.fetch("96777", None, None)
                post.assert_called_once_with("http://localhost/reports", json={"game_id": "96777"})
