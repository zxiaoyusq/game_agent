"""从 MCP 申请授权，改用不带长期凭据的 HTTP 客户端上传，再从 MCP 取回已核对的回执。"""

import asyncio
import hashlib
import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

import httpx

from app.mcp import uploads
from app.services.workflow import project_imports, reference_inputs, upload_quota
from tests import test_mcp
from tests.test_project_imports import archive_bytes


def prepare(kind, name, data):
    return dict(kind=kind, filename=name, sha256=hashlib.sha256(data).hexdigest(), size_bytes=len(data),
                temporary_upload=True)


class UploadTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def asyncSetUp(self):
        await test_mcp.MCPTests.asyncSetUp(self)
        self.mcp = await self.stack.enter_async_context(self.client())
        self.web = await self.stack.enter_async_context(httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)))
        self.verifier = self.app.state.task_mcp_verifier

    async def request(self, spec):
        return await self.call(self.mcp, "get_upload_info", **spec)

    async def send(self, info, content, **overrides):
        options = dict(headers=info["upload_headers"], content=content,
                       params={key: info[key] for key in ("filename", "request_id")})
        return await self.web.post(info["url"], **{**options, **overrides})

    async def test_direct_upload_browser_check_receipt_and_reconnect(self):
        self.assertTrue((await self.call(self.mcp, "get_capabilities"))["workflow_features"]["temporary_upload"])
        for kind, filename, data in (("project", "工程 A.zip", archive_bytes()),
                                     ("reference", "美术+说明.md", "保留动画".encode())):
            spec = prepare(kind, filename, data)
            info = await self.request(spec)
            self.assertEqual(info["expires_in_seconds"], 900)
            self.assertNotIn("browser_upload_url", info)  # 独立部署不能把凭据交给其他站点
            self.assertNotIn(self.token, str(info))
            self.assertEqual(set(info["upload_headers"]), {"X-MCP-Upload"})
            self.assertNotIn(info["upload_headers"][uploads.HEADER], info["url"])
            check = await self.send(info, b"", params={"check": "1"})
            self.assertEqual(check.json(), {key: info[key] for key in ("filename", "request_id", "size_bytes", "sha256")})
            self.assertEqual(check.headers["Cache-Control"], "no-store")
            response = await self.send(info, data)
            self.assertEqual(response.status_code, 200, response.text)
            receipt = response.json()
            self.assertEqual(receipt["sha256"], spec["sha256"])
            self.assertEqual(receipt["bytes"], len(data))
            self.assertEqual((await self.send(info, data)).status_code, 401)
            async with self.client() as other:
                recovered = await self.call(other, "get_upload_info", **spec)
            self.assertEqual(recovered["matched_upload"], receipt)
            self.assertNotIn("upload_headers", recovered)
            self.assertNotIn("browser_upload_url", recovered)
            if kind == "project":
                result = await self.call(self.mcp, "inspect_project_import", upload_id=receipt["upload_id"])
                self.assertEqual(result["project_root"], "demo")
            else:
                self.assertTrue(receipt["reference_path"].startswith("mcp-inputs/admin/"))
            # 临时凭据只在签发响应中出现，不写入监控、文件回执或归档。
            secret = info["upload_headers"][uploads.HEADER]
            self.assertNotIn(secret, json.dumps(self.app.state.mcp_activity.overview(1)))
            for path in self.root.rglob("*.json"):
                self.assertNotIn(secret, path.read_text())

    async def test_binding_rejects_wrong_content_then_allows_retry(self):
        for kind, name, data in (("project", "game.zip", archive_bytes()), ("reference", "plan.md", b"hello")):
            info = await self.request(prepare(kind, name, data))
            params = {"filename": name, "request_id": info["request_id"]}
            for altered in ({**params, "filename": "new.zip"}, {**params, "request_id": "another"},
                            {**params, "filename": [name, name]}):
                self.assertEqual((await self.send(info, data, params=altered)).status_code, 409)
            # 分块传输不声明 Content-Length，也必须在生成文件或回执前核对实际字节。
            async def stream(value):
                yield value[:2]
                yield value[2:]
            for invalid in (data[:-1], data + b"!", b"!" + data[1:]):
                response = await self.send(info, stream(invalid))
                self.assertEqual(response.status_code, 409)
            if kind == "project":
                self.assertFalse(list(project_imports.storage(self.root).glob("*/source.zip")))
            self.assertFalse(list((self.root / "ref/mcp-inputs").rglob("*.md")))
            valid = await self.send(info, stream(data))
            self.assertEqual(valid.status_code, 200)
            if kind == "project":
                # 保留项目回执，下一轮只检查参考文件的暂存目录。
                self.assertEqual(len(list(project_imports.storage(self.root).glob("*/source.zip"))), 1)

    async def test_auth_is_scoped_and_must_not_be_combined(self):
        spec = prepare("project", "game.zip", archive_bytes())
        async with self.client(self.restricted_token) as restricted:
            self.assertTrue((await restricted.call_tool("get_upload_info", spec, raise_on_error=False)).is_error)
        info = await self.request(spec)
        headers = info["upload_headers"]
        key = headers[uploads.HEADER]
        for mixed in ({**headers, "Authorization": "Bearer " + self.token}, {**headers, "X-MCP-Download": key},
                      [(uploads.HEADER, key)] * 2, {"Authorization": "Bearer " + key}):
            self.assertEqual((await self.send(info, b"", headers=mixed, params={"check": 1})).status_code, 401)
        other = info["url"].replace("projects", "references")
        self.assertEqual((await self.web.post(other, headers=headers, params={"check": 1})).status_code, 401)
        with patch.dict(self.verifier.clients, {}, clear=True):
            self.assertEqual((await self.send(info, b"", params={"check": 1})).status_code, 401)

    async def test_size_type_and_request_id_conflicts(self):
        spec = prepare("reference", "design.md", b"art")
        for changes in ({"kind": "project"}, {"size_bytes": 0}, {"size_bytes": reference_inputs.MAX_TEXT_BYTES + 1},
                        {"filename": "../test.md"}, {"filename": "test.exe"}, {"sha256": None},
                        {"request_id": "bad id"}, {"temporary_upload": False},
                        {"kind": "project", "filename": "game.zip", "size_bytes": 500000001}):
            result = await self.mcp.call_tool("get_upload_info", {**spec, **changes}, raise_on_error=False)
            self.assertTrue(result.is_error, changes)
        info = await self.request({**spec, "request_id": "fixed"})
        self.assertEqual((await self.send(info, b"art")).status_code, 200)
        for changes in ({"filename": "new.md"}, {"sha256": "a" * 64}):
            result = await self.mcp.call_tool("get_upload_info", {**spec, "request_id": "fixed", **changes}, raise_on_error=False)
            self.assertTrue(result.is_error)

    async def test_expiry_concurrent_claim_failure_and_browser_link(self):
        now = 1
        tickets = uploads.UploadTickets(timer=lambda: now)
        client = self.verifier.clients["admin"]
        info = await uploads.temporary_upload_info(self.root, tickets, client, "reference", "a.txt", "0" * 64, 5,
                                                   "check", "https://pagent.ahagamecenter.com/mcp/")
        key = info["upload_headers"][uploads.HEADER]
        url = urlsplit(info["browser_upload_url"])
        self.assertEqual(url.fragment, "upload=" + key)
        self.assertNotIn(key, url._replace(fragment="").geturl())
        with self.assertRaises(asyncio.CancelledError):
            with tickets.authorize(key, "reference", self.verifier, check=False):
                with self.assertRaises(ValueError):
                    with tickets.authorize(key, "reference", self.verifier, check=False):
                        self.fail("同一票据不应并行提交")
                raise asyncio.CancelledError()
        with tickets.authorize(key, "reference", self.verifier, check=True) as grant:
            self.assertEqual(grant.expected, upload_quota.ExpectedFile(5, "0" * 64))
        now += uploads.LIFETIME_SECONDS
        with self.assertRaises(PermissionError):
            with tickets.authorize(key, "reference", self.verifier, check=False):
                self.fail("过期票据不应继续生效")
