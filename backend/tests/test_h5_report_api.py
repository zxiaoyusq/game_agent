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

    def test_new_template_metrics_survive_direct_and_socket_normalization(self):
        metrics = {
            "networkH5ShowPv": 1200, "networkH5ShowUv": 800,
            "noNetworkH5ShowPv": 300, "noNetworkH5ShowUv": 210,
            "networkH5ClickPv": 45, "networkH5ClickUv": 32,
            "noNetworkH5ClickPv": 12, "noNetworkH5ClickUv": 9,
            "h5PlayDurtimeUv": 38,
            "avgLoadDurationS": 1.25,
            "networkAvgLoadDurationS": 1.5,
            "noNetworkAvgLoadDurationS": 0.0,
            "loadSuccessRatePv": 0.9725,
            "networkLoadSuccessRatePv": 0.985,
            "noNetworkLoadSuccessRatePv": 0.0,
            "h5PlayDurtimeExclLoadHour": 3.75,
            "avgPlayDurationPlayuvMin": 5.92,
            "newuserAvgPlayDurationMin": 4.35,
            "newuserPlayRetentionRate": 0.125,
        }
        # 上游总点击量不可信，分组 UV 也不能直接相加去重。
        raw = report("20261202", **metrics, h5ClickPv=999, h5ClickUv=888)
        raw.update(networkH5ClickPv="45", loadSuccessRatePv="97.25%", networkLoadSuccessRatePv="98.5%",
                   noNetworkLoadSuccessRatePv="0%", newuserPlayRetentionRate="12.5%")
        start, end = date(2026, 12, 1), date(2026, 12, 2)
        rows = self.call(lambda _: page(2, [raw, report("20261201")]), start, end)
        row, missing = rows
        self.assertEqual({field: row[field] for field in metrics}, metrics)
        self.assertEqual(row["h5ClickPv"], 57)
        self.assertNotIn("h5ClickUv", row)
        for field in (*metrics, "h5ClickPv"):
            self.assertIsNone(missing[field], field)

        # 套接字返回的是直连已归一化的结果，比例、合计和空值都应保持不变。
        transport = httpx.MockTransport(lambda _: httpx.Response(200, json=rows))
        with patch.object(httpx, "HTTPTransport", return_value=transport):
            client = H5ReportClient("", "", socket_path="/run/test.sock")
            self.assertEqual(client.fetch("96777", start, end), rows)

    def test_click_pv_requires_two_valid_counts_including_zero(self):
        # 任一分项缺失或无效时，不用上游总数或单侧计数补齐。
        for fields, expected in (
            ({"networkH5ClickPv": 0, "noNetworkH5ClickPv": 3}, 3),
            ({"networkH5ClickPv": 4, "noNetworkH5ClickPv": 0}, 4),
            ({"networkH5ClickPv": 0, "noNetworkH5ClickPv": 0}, 0),
            ({"networkH5ClickPv": 4}, None),
            ({"noNetworkH5ClickPv": 3}, None),
            ({"networkH5ClickPv": "无效", "noNetworkH5ClickPv": 3}, None),
            ({"networkH5ClickPv": 4, "noNetworkH5ClickPv": 1.5}, None),
        ):
            with self.subTest(fields=fields):
                raw = report("20261202", h5ClickPv=999, **fields)
                row, = self.call(lambda _: page(1, [raw]))
                self.assertEqual(row["h5ClickPv"], expected)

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

    def test_null_list_only_means_no_reports_when_total_is_zero(self):
        day = date(2026, 12, 9)
        self.assertEqual(self.call(lambda _: page(0, None), day, day), [])
        with self.assertRaisesRegex(ReportUpstreamError, "数据列表"):
            self.call(lambda _: page(1, None), day, day)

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
