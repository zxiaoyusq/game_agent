"""监控须反映真实协议和传输结果，管理页面及自检不产生业务流量。"""

import json
import os
import sqlite3
import time
import unittest
from contextlib import closing
from unittest.mock import patch

import httpx

from tests import application
from tests.offline_business import offline_activity, offline_auth
from app.services.workflow import project_imports
from tests import test_mcp
from tests.test_project_imports import archive_bytes, chunks


class MCPMonitorTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client

    async def asyncSetUp(self):
        await test_mcp.MCPTests.asyncSetUp(self)
        self.auth = offline_auth(self.root / "users.sqlite")
        self.app.state.auth_store = self.auth
        self.auth.create_user("test-admin", "test-monitor-pass")
        self.web = await self.stack.enter_async_context(httpx.AsyncClient(
            transport=httpx.ASGITransport(self.app), base_url="https://testserver",
            headers={"X-Requested-With": "GameAgent"}))

    async def login(self):
        response = await self.web.post("/api/auth/login", json={"username": "test-admin", "password": "test-monitor-pass"})
        self.assertEqual(response.status_code, 200)

    async def test_game_inventory_combines_historical_uploads_and_distinct_versions(self):
        endpoint = "/api/mcp-monitor/uploaded-games"
        self.assertEqual((await self.web.get(endpoint)).status_code, 401)
        await self.login()
        headers = {"Authorization": f"Bearer {self.token}"}
        async def upload(channel, filename, key, data):
            response = await self.web.post(f"/mcp/{channel}/upload", headers=headers, content=data,
                                           params={"filename": filename, "request_id": key})
            self.assertEqual(response.status_code, 200, response.text)
            return response.json()

        html = "<title>海岛跑酷</title><canvas></canvas><script src='game.js'></script>"
        original = archive_bytes({"release/index.html": html, "release/game.js": "let score = 0"})
        updated = archive_bytes({"next/index.html": html, "next/game.js": "let score = 1"})
        first = await upload("projects", "original.zip", "original", original)
        self.assertEqual((await upload("projects", "original.zip", "original", original))["upload_id"], first["upload_id"])
        # 模拟监控上线前未写时间字段的工程，即使超出 7 天调用窗口也要出现在清单。
        record_file = project_imports.storage(self.root) / first["upload_id"] / "record.json"
        record = json.loads(record_file.read_text())
        record.pop("created_at")
        record_file.write_text(json.dumps(record))
        old = int(time.time()) - 15 * 86400
        os.utime(record_file, (old, old))
        await upload("references", "alias.zip", "same-content", original)
        await upload("references", "updated.zip", "new-version", updated)
        await upload("references", "notes.zip", "notes", archive_bytes({"index.html": "<title>调研报告</title>"}))
        await upload("references", "notes.md", "ordinary-document", b"# Notes")
        await project_imports.upload_project(self.root, "web:test-admin", "web-only.zip", "web", chunks(updated))

        inventory = (await self.web.get(endpoint)).json()
        self.assertEqual((inventory["total_games"], inventory["total_packages"], inventory["unreadable_packages"]), (1, 2, 0))
        game, = inventory["items"]
        self.assertEqual((game["name"], game["package_count"]), ("海岛跑酷", 2))
        self.assertCountEqual([(row["filename"], row["source"], row["client"]) for row in game["uploads"]],
                              [("original.zip", "project", "admin"), ("alias.zip", "reference", "admin"),
                               ("updated.zip", "reference", "admin")])
        self.assertEqual(game["uploads"][-1]["uploaded_at"], old)
        self.assertNotIn(first["sha256"], json.dumps(inventory))
        self.assertNotIn(str(self.root), json.dumps(inventory))
        with patch.object(self.auth, "session_user", return_value={"username": "guest", "role": "guest"}):
            self.assertEqual((await self.web.get(endpoint)).status_code, 403)

    async def test_games_in_one_zip_and_standalone_reference_page(self):
        await self.login()
        endpoint = "/api/mcp-monitor/uploaded-games"
        self.assertEqual((await self.web.get(endpoint)).json()["total_games"], 0)
        page = "<title>{}</title><canvas></canvas><script>let playing = true</script>"
        bundle = archive_bytes({"a/index.html": page.format("环岛"), "b/game.html": page.format("跳格子"),
                                "docs/index.html": "<title>手册</title>"})
        headers = {"Authorization": f"Bearer {self.token}"}
        for filename, data in (("games.zip", bundle), ("solo.html", page.format("翻牌").encode())):
            result = await self.web.post("/mcp/references/upload", params={"filename": filename, "request_id": filename},
                                         headers=headers, content=data)
            self.assertEqual(result.status_code, 200)
        inventory = (await self.web.get(endpoint)).json()
        self.assertEqual((inventory["total_games"], inventory["total_packages"]), (3, 2))
        self.assertCountEqual([item["name"] for item in inventory["items"]], ["环岛", "跳格子", "翻牌"])

    async def test_catalog_real_calls_errors_and_paging(self):
        self.assertEqual((await self.web.get("/api/mcp-monitor/events")).status_code, 401)
        await self.login()
        before = (await self.web.get("/api/mcp-monitor/overview?hours=1")).json()
        self.assertEqual((before["total"], before["success_rate"]), (0, None))
        async with self.client() as client:
            discovered = {item.name for item in await client.list_tools()}
            await client.call_tool("get_upload_info", {"kind": "reference"})
            bad = await client.call_tool("query_catalog", {"kind": "templates", "id": "private-argument"},
                                         raise_on_error=False)
            self.assertTrue(bad.is_error)
        # HTTP 下载走实际路由；未经验证的令牌和 URL 中的标识均不可出现在记录里。
        for headers, status in (({}, 401), ({"Authorization": f"Bearer {self.token}"}, 404)):
            result = await self.web.get("/mcp/artifacts/private-run/private-file?path=private-query", headers=headers)
            self.assertEqual(result.status_code, status)
        rejected = await self.web.post("/mcp/", headers={"Authorization": "Bearer private-invalid-token"})
        self.assertEqual(rejected.status_code, 401)
        catalog = (await self.web.get("/api/mcp-monitor/interfaces")).json()["items"]
        self.assertEqual({item["name"] for item in catalog if item["kind"] == "tool"}, discovered)
        self.assertIn("POST /mcp/projects/upload", {item["name"] for item in catalog})
        catalog_params = next(item for item in catalog if item["name"] == "query_catalog")["parameters"]
        self.assertIn({"name": "kind", "required": True}, catalog_params)
        self.assertIn({"name": "id", "required": False}, catalog_params)
        all_calls = (await self.web.get("/api/mcp-monitor/events")).json()["items"]
        self.assertCountEqual([item["operation"] for item in all_calls if item["kind"] == "protocol"],
                              ["server/discover", "tools/list"])
        tool_calls = [item for item in all_calls if item["kind"] == "tool"]
        self.assertCountEqual([(item["operation"], item["status"], item["client"]) for item in tool_calls],
                              [("get_upload_info", "ok", "admin"), ("query_catalog", "error", "admin")])
        self.assertIn(("GET /mcp/artifacts/{run_id}/{artifact_id}", "admin", "HTTP 404"),
                      [(item["operation"], item["client"], item["detail"]) for item in all_calls])
        self.assertNotIn("private-", json.dumps(all_calls))
        self.assertNotIn(self.token, json.dumps(all_calls))
        summary = (await self.web.get("/api/mcp-monitor/overview")).json()
        self.assertEqual((summary["total"], summary["failed"], summary["clients"]), (len(all_calls), 4, 1))
        self.assertEqual(sum(item["total"] for item in summary["trend"]), len(all_calls))
        self.assertEqual(summary["last_handshake"]["client"], "admin")
        failures = (await self.web.get("/api/mcp-monitor/events?status=error&kind=tool&q=catalog")).json()
        self.assertEqual([item["operation"] for item in failures["items"]], ["query_catalog"])
        self.assertEqual((await self.web.get("/api/mcp-monitor/events?operation=catalog")).json()["items"], [])
        exact = (await self.web.get("/api/mcp-monitor/events?operation=query_catalog")).json()
        self.assertEqual(exact["items"], failures["items"])
        page = (await self.web.get("/api/mcp-monitor/events?limit=2")).json()
        older = (await self.web.get("/api/mcp-monitor/events", params={"before": page["next_cursor"]})).json()
        self.assertEqual(page["items"] + older["items"], all_calls)

    async def test_tool_scope_denial_preserves_wire_error(self):
        await self.login()
        async with self.client(self.restricted_token) as client:
            result = await client.call_tool("get_project", {"project_id": self.project["id"]}, raise_on_error=False)
            self.assertTrue(result.is_error)
        response = await self.web.get("/api/mcp-monitor/events?kind=tool&status=denied")
        self.assertEqual([(item["operation"], item["client"]) for item in response.json()["items"]],
                         [("get_project", "limited")])

    async def test_optional_get_probe_preserves_wire_status_and_real_failures(self):
        await self.login()
        headers = {"Accept": "text/event-stream", "Authorization": f"Bearer {self.token}"}
        response = await self.web.get("/mcp/", headers=headers)
        self.assertEqual(response.status_code, 405)
        self.assertIn("POST", response.headers["Allow"])
        events = "/api/mcp-monitor/events"
        probe, = (await self.web.get(events, params={"status": "probe"})).json()["items"]
        self.assertEqual((probe["operation"], probe["kind"], probe["detail"]), ("GET /mcp/", "http", "HTTP 405"))
        summary = (await self.web.get("/api/mcp-monitor/overview")).json()
        self.assertEqual((summary["total"], summary["failed"], summary["success_rate"], summary["mean_ms"]),
                         (0, 0, None, None))

        # 上传接口用错方法、协议 POST 未认证仍是异常；有效的客户端握手、发现和工具调用仍须成功。
        self.assertEqual((await self.web.get("/mcp/projects/upload", headers=headers)).status_code, 405)
        self.assertEqual((await self.web.post("/mcp/")).status_code, 401)
        async with self.client() as client:
            self.assertTrue(await client.list_tools())
            self.assertFalse((await client.call_tool("get_capabilities", {})).is_error)
        for status, operation in (("error", "GET /mcp/projects/upload"), ("denied", "POST /mcp/")):
            items = (await self.web.get(events, params={"status": status})).json()["items"]
            self.assertEqual([item["operation"] for item in items], [operation])
        calls = (await self.web.get(events)).json()["items"]
        summary = (await self.web.get("/api/mcp-monitor/overview")).json()
        counted = len([item for item in calls if item["status"] != "probe"])
        self.assertEqual((summary["total"], summary["failed"]), (counted, 2))
        self.assertEqual(sum(bucket["total"] for bucket in summary["trend"]), counted)
        self.assertEqual(sum(bucket["failed"] for bucket in summary["trend"]), 2)

    async def test_legacy_get_405_reclassified_without_losing_audit_history(self):
        path = self.root / "legacy.sqlite3"
        offline_activity(path).overview(1)
        now = time.time() - 1
        # 混入近似但应算失败的记录，验证迁移只匹配旧版入口 GET 的确切 HTTP 状态。
        with closing(sqlite3.connect(path)) as db, db:
            db.executemany("INSERT INTO calls VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
                (1, now, "http", "GET /mcp/", "probe-only", "error", 983, "HTTP 405"),
                (2, now, "http", "GET /mcp/", "client", "denied", 10, "HTTP 403"),
                (3, now, "http", "GET /mcp/projects/upload", "client", "error", 20, "HTTP 405"),
                (4, now, "http", "POST /mcp/", "client", "error", 30, "HTTP 405"),
                (5, now, "tool", "get_capabilities", "client", "ok", 40, ""),
            ])
        for _ in range(2):
            activity = offline_activity(path)
            summary = activity.overview(1)
            self.assertEqual((summary["total"], summary["failed"], summary["clients"],
                              summary["success_rate"], summary["mean_ms"]), (4, 3, 1, 25.0, 25))
            self.assertEqual(sum(item["total"] for item in summary["trend"]), 4)
            self.assertEqual(sum(item["failed"] for item in summary["trend"]), 3)
            probe, = activity.events(1, "probe", None, "", None, 10)["items"]
            self.assertEqual((probe["id"], probe["at"], probe["detail"], probe["duration_ms"], probe["client"]),
                             (1, now, "HTTP 405", 983, "probe-only"))

    async def test_probe_auth_boundary_and_protocol_without_polluting_activity(self):
        await self.login()
        # 网络替身仅替换域名寻址，站内自检仍须经真实 MCP HTTP 鉴权与协议握手。
        network = httpx.AsyncClient
        def loopback(**options):
            return network(transport=httpx.ASGITransport(self.app), **options)
        with patch("app.mcp.monitor.httpx.AsyncClient", side_effect=loopback):
            result = (await self.web.post("/api/mcp-monitor/check")).json()
        self.assertTrue(result["entry"]["ok"], result)
        self.assertTrue(result["protocol"]["ok"], result)
        summary = (await self.web.get("/api/mcp-monitor/overview")).json()
        self.assertEqual((summary["total"], summary["last_handshake"], summary["probe"]), (0, None, result))
        # 对外网络故障应与可用的本机协议分别呈现，探测本身仍不进入业务指标。
        def unreachable(request):
            raise httpx.ConnectTimeout("测试连接超时")
        with patch("app.mcp.monitor.httpx.AsyncClient", side_effect=lambda **kw:
                   network(transport=httpx.MockTransport(unreachable), **kw)):
            self.app.state.mcp_monitor.last_probe = None
            timeout = (await self.web.post("/api/mcp-monitor/check")).json()
        self.assertFalse(timeout["entry"]["ok"])
        self.assertTrue(timeout["protocol"]["ok"])
        with patch.object(self.auth, "session_user", return_value={"username": "guest", "role": "guest"}):
            self.assertEqual((await self.web.get("/api/mcp-monitor/interfaces")).status_code, 403)

    async def test_retention_restart_and_disabled_service(self):
        path = self.root / "history.sqlite3"
        activity = offline_activity(path)
        with patch("app.services.mcp_activity.time.time", return_value=time.time() - 8 * 86400):
            await activity.record("protocol", "ping", "admin", "ok", time.perf_counter())
        await activity.record("protocol", "initialize", "admin", "ok", time.perf_counter())
        with patch.dict(os.environ, {"GAME_MCP_CONFIG": ""}):
            disabled = application.create_app(auth_store=self.auth, mcp_activity_path=path)
        await self.login()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(disabled), base_url="https://testserver",
                                     cookies=self.web.cookies, headers={"X-Requested-With": "GameAgent"}) as web:
            summary = (await web.get("/api/mcp-monitor/overview?hours=168")).json()
            self.assertFalse(summary["enabled"])
            self.assertEqual(summary["total"], 1)
            self.assertEqual((await web.get("/api/mcp-monitor/interfaces")).json()["items"], [])
            self.assertEqual((await web.post("/api/mcp-monitor/check")).status_code, 409)
