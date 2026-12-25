"""隔离测试可复用的命令行脚本，使用本地 MCP 与真实上传入口，不调用模型。"""

import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import AsyncMock, patch
from zipfile import ZipFile

import httpx

from app.services.workflow import engine
from tests import test_mcp
from tests.test_production_tools import image_bytes
from tests.test_project_imports import archive_bytes


_SCRIPT = Path(__file__).resolve().parents[2] / "scripts/game-import/three-recover-mcp.py"
_SPEC = importlib.util.spec_from_file_location("three_cli", _SCRIPT)
cli = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(cli)


class ThreeCliTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    endpoint = "http://127.0.0.1:8003/mcp"

    async def test_zip_upload_autoselect_deduplicate_and_no_dispatch(self):
        source = self.root / "工程.zip"
        source.write_bytes(archive_bytes({"h5/index.html": '<script type="module">import * as T from "three"</script>'}))
        argv = ["three", "--zip", str(source), "--request-id", "three-upload-one", "--name", "测试工程",
                "--brief", "基于上传工程开发，独立重构，换皮、改名和更换 Logo 并测试"]
        with patch.object(sys, "argv", argv):
            args = cli.arguments()
        sent = []
        factory = httpx.AsyncClient

        async def check_header(request):
            self.assertNotIn("authorization", request.headers)
            self.assertIn("x-mcp-upload", request.headers)
            sent.append(request.url.path)

        def local(**options):
            return factory(transport=httpx.ASGITransport(app=self.app), event_hooks={"request": [check_header]}, **options)

        async with self.client(mode="legacy") as client, factory() as http:
            with patch.object(cli.httpx, "AsyncClient", local):
                pid = await cli.create(client, http, self.endpoint, args)
                self.assertEqual(pid, await cli.create(client, http, self.endpoint, args))
                tile = image_bytes("WEBP")
                for _ in range(2):
                    path = await cli.upload(client, self.endpoint, "reference", "tile.webp", tile)
                    self.assertTrue(path.endswith("/tile.webp"))
        self.assertEqual(sent, ["/mcp/projects/upload", "/mcp/references/upload"])
        project = engine.load("projects", pid)
        self.assertEqual(project["source_import"]["project_root"], "h5")
        self.assertEqual(project["pipeline"]["status"], "draft")
        self.assertFalse(engine.project_runs(pid))

    async def test_rejects_mismatched_build_and_reused_output(self):
        """即使 ZIP 完整，错误的已验收构建摘要也不能通过交付。"""
        raw = io.BytesIO()
        with ZipFile(raw, "w") as archive:
            archive.writestr("index.html", "测试内容")
        data = raw.getvalue()
        digest = hashlib.sha256(data).hexdigest()
        index = {"path": "index.html", "bytes": len("测试内容".encode()),
                 "sha256": hashlib.sha256("测试内容".encode()).hexdigest()}
        expected = hashlib.sha256(json.dumps([index], sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        names = ["game-h5.zip", "modified-project.zip"]
        receipt = {"run_id": "test", "build_sha256": "0" * 64,
                   "archives": {name: {"bytes": len(data), "sha256": digest} for name in names}}
        items = [{"path": "releases/" + name, "size": len(data), "sha256": digest} for name in names + ["delivery.json"]]
        answer = {"status": "completed", "delivery": {"verification": "import:check", "play_url": "试玩", "items": items}}
        output = self.root / "out"

        async def fetch(http, endpoint, run_id, item):
            return json.dumps(receipt).encode() if item["path"].endswith(".json") else data

        with patch.object(cli, "call", AsyncMock(return_value=answer)), patch.object(cli, "download", fetch):
            with self.assertRaisesRegex(ValueError, "已验收构建"):
                await cli.deliver(None, None, self.endpoint, "test", output)
            self.assertFalse(list(output.iterdir()))
            receipt["build_sha256"] = expected
            await cli.deliver(None, None, self.endpoint, "test", output)
            self.assertEqual((output / names[0]).read_bytes(), data)
            with self.assertRaisesRegex(ValueError, "不覆盖"):
                cli.save_checked(output / names[0], b"other")
