"""经真实 MCP 传输验证 Unity 原位回写的发现、权限和验收交付契约。"""

import hashlib
import json
import unittest
from unittest.mock import AsyncMock, patch
from urllib.parse import urlsplit

import httpx

from app.services.workflow import engine, unity_writeback, writeback_store
from tests import test_mcp


class MCPUnityWritebackTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def asyncSetUp(self):
        await test_mcp.MCPTests.asyncSetUp(self)
        self.http = await self.stack.enter_async_context(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=self.app), base_url="http://testserver"))
        self.args = {"project_id": self.project["id"], "request_id": "swap-reviewed",
                     "plan_reference": "mcp-inputs/admin/packet/readiness.zip"}
        self.headers = {"Authorization": "Bearer " + self.token}
        self.restricted = {"Authorization": "Bearer " + self.restricted_token}

    def store_receipt(self):
        """用隔离存储中的完整回执验证实际下载与哈希复验，省略本套协议测试之外的 Unity 运算。"""
        receipt_id = "f" * 32
        directory = engine.STORE / "unity-writebacks" / self.project["id"] / receipt_id
        directory.mkdir(parents=True)
        hashes = {}
        for name in writeback_store.ARTIFACTS:
            data = b'{"ok":true}' if name.endswith(".json") else b"PK" + name.encode()
            (directory / name).write_bytes(data)
            hashes[name] = hashlib.sha256(data).hexdigest()
        receipt = {"id": receipt_id, "project_id": self.project["id"], "status": "applied", "replaced_count": 2,
                   "adjusted_crunch_count": 1, "preserved_object_count": 40, "web_file_count": 1,
                   "changed_files": ["index.html", "build/data.bin"], "submission": {"internal": True},
                   "applied_at": "2026-01-01", "plan_reference": self.args["plan_reference"],
                   "artifacts": list(writeback_store.ARTIFACTS), "artifact_sha256": hashes}
        (directory / "receipt.json").write_text(json.dumps(receipt), encoding="utf-8")
        return receipt, directory

    async def test_discovery_and_same_projection_for_operation_and_query(self):
        async with self.client() as client:
            tools = {tool.name: tool for tool in await client.list_tools()}
            schema = tools["apply_unity_web_replacements"].input_schema
            self.assertEqual(set(schema["required"]), {"project_id", "request_id", "plan_reference"})
            self.assertTrue(tools["apply_unity_web_replacements"].annotations.idempotent_hint)
            caps = await self.call(client, "get_capabilities")
            discovered = caps["import_runtime"]["unity_writeback"]
            self.assertEqual(discovered["tool"], "apply_unity_web_replacements")
            self.assertIsInstance(discovered["available"], bool)
            self.assertEqual(set(discovered["artifacts"]), {"game.zip", "report.json", "verification.zip", "rollback.zip"})
            self.assertIsNone((await self.call(client, "get_project", project_id=self.project["id"]))["unity_writeback"])
            receipt, _ = self.store_receipt()
            with patch.object(unity_writeback, "apply", new=AsyncMock(return_value=receipt)) as operation:
                result = await self.call(client, "apply_unity_web_replacements", **self.args)
            operation.assert_awaited_once()
            kwargs = operation.await_args.kwargs
            self.assertEqual((kwargs["client_id"], kwargs["project"]["id"], kwargs["data_path"]),
                             ("admin", self.project["id"], ""))
            self.assertEqual((kwargs["request_id"], kwargs["plan_reference"]),
                             (self.args["request_id"], self.args["plan_reference"]))
            self.assertEqual(result, (await self.call(client, "get_project", project_id=self.project["id"]))["unity_writeback"])
            self.assertNotIn("submission", result)
            self.assertEqual(result["adjusted_crunch_count"], 1)
            self.assertEqual(set(result["download_urls"]), set(receipt["artifacts"]))
            for name, url in result["download_urls"].items():
                self.assertEqual(urlsplit(url).path, f"/mcp/unity-writebacks/{self.project['id']}/{receipt['id']}/{name}")

    async def test_project_allowlist_precedes_apply_and_lookup(self):
        with patch.object(unity_writeback, "apply", new=AsyncMock()) as operation, patch.object(unity_writeback, "latest") as lookup:
            async with self.client(self.restricted_token) as client:
                for tool, args in (("apply_unity_web_replacements", self.args), ("get_project", {"project_id": self.project["id"]})):
                    result = await client.call_tool(tool, args, raise_on_error=False)
                    self.assertTrue(result.is_error)
                    self.assertIn("无权访问该项目", str(result.content))
        operation.assert_not_awaited()
        lookup.assert_not_called()

    async def test_private_download_checks_auth_artifact_integrity_and_requested_project(self):
        receipt, directory = self.store_receipt()
        base = f"/mcp/unity-writebacks/{self.project['id']}/{receipt['id']}"
        self.assertEqual((await self.http.get(base + "/report.json")).status_code, 401)
        self.assertEqual((await self.http.get(base + "/report.json", headers=self.restricted)).status_code, 403)
        self.assertEqual((await self.http.get(base + "/receipt.json", headers=self.headers)).status_code, 404)
        for name in receipt["artifacts"]:
            with self.subTest(filename=name):
                response = await self.http.get(base + "/" + name, headers=self.headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["cache-control"], "no-store")
                self.assertIn("attachment", response.headers["content-disposition"])
                self.assertEqual(hashlib.sha256(response.content).hexdigest(), receipt["artifact_sha256"][name])
        # 即便来访者可读另一个项目，也不能换用那个项目 ID 下载这里的回执。
        wrong = f"/mcp/unity-writebacks/{self.other_project['id']}/{receipt['id']}/report.json"
        self.assertEqual((await self.http.get(wrong, headers=self.restricted)).status_code, 404)
        (directory / "report.json").write_bytes(b"altered")
        self.assertEqual((await self.http.get(base + "/report.json", headers=self.headers)).status_code, 409)
