"""通过临时 Unix 套接字验证离线构建服务协议，不连接部署环境或运行项目脚本。"""

import asyncio
import json
import os
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import import_runtime, production_tools, web_runner


class WebRunnerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.workspace = self.root / "games" / "示例"
        self.workspace.mkdir(parents=True)
        self.socket = self.root / "runner.sock"
        self.enterContext(patch.dict(os.environ, {"GAME_WEB_RUNNER_SOCKET": str(self.socket)}))
        self.requests = []
        self.started = asyncio.Event()
        self.closed = asyncio.Event()
        self.reply = b'{"exit_code":0,"output":"","sandbox":"bubblewrap"}\n'
        self.server = await asyncio.start_unix_server(self._respond, path=self.socket, limit=web_runner.MAX_LINE_BYTES)

    async def asyncTearDown(self):
        self.server.close()
        await self.server.wait_closed()

    async def _respond(self, reader, writer):
        try:
            self.requests.append(json.loads(await reader.readline()))
            self.started.set()
            if self.reply is None:
                await reader.read()
            else:
                writer.write(self.reply)
                await writer.drain()
        except ConnectionError:
            # 拒绝超大回执时客户端会提前断开。
            pass
        finally:
            writer.close()
            self.closed.set()

    def test_node_test_paths_match_independent_runner(self):
        """独立服务只挂载 runner.py，两个入口都要拒绝额外启动选项。"""
        runner = runpy.run_path(str(Path(__file__).resolve().parents[2] / "deploy/web-runner/runner.py"))
        for paths, expected in [
            ([], True), (["tests/一.test.cjs", "tests/**/*.mjs"], True),
            (["--import", "tests/x.js"], False), (["--eval=x.js"], False), (["-e"], False),
            (["/tmp/test.js"], False), (["../test.js"], False), (["test.js", "--watch"], False),
        ]:
            args = ["node", "--test", *paths]
            with self.subTest(paths=paths):
                self.assertEqual(web_runner.allowed_node_entry(args), expected)
                self.assertEqual(runner["allowed"](args), expected)

    async def test_all_routes_use_one_connection_per_command_and_never_request_network(self):
        result = {"exit_code": 20, "output": "检查失败\n查看证据", "sandbox": "bubblewrap"}
        self.reply = (json.dumps(result, ensure_ascii=False) + "\n").encode()
        args = ["node", "scripts/check.mjs", "桌面\n手机"]
        for mode in ("pipeline", "standalone"):
            receipt = await production_tools.execute_web_command(
                self.workspace, {"execution_mode": mode}, args, 120, network=True)
            self.assertEqual(receipt, result)
        self.assertEqual(await import_runtime.prepare_browser(self.workspace), result)
        expected = {"workspace": str(self.workspace), "args": args, "timeout": 120}
        self.assertEqual(self.requests[:2], [expected, expected])
        self.assertEqual(len(self.requests), 3)
        self.assertEqual(set(self.requests[-1]), set(expected))
        self.assertEqual(self.requests[-1]["args"][-1], "playwright@1.63.0")
        self.assertEqual(self.requests[-1]["timeout"], 300)

    async def test_runner_error_or_unavailable_socket_never_runs_locally(self):
        with patch.object(import_runtime, "sandbox_command") as sandbox, \
                patch("asyncio.create_subprocess_exec") as spawn:
            self.reply = '{"error":"工作区未映射"}\n'.encode()
            with self.assertRaisesRegex(ValueError, "工作区未映射"):
                await import_runtime.execute(self.workspace, ["npm", "test"])
            os.environ["GAME_WEB_RUNNER_SOCKET"] = str(self.root / "missing.sock")
            with self.assertRaisesRegex(OSError, "连接失败"):
                await production_tools.execute_web_command(self.workspace, {}, ["npm", "test"], 60)
            with self.assertRaisesRegex(OSError, "连接失败"):
                await import_runtime.execute(self.workspace, ["npm", "test"])
            os.environ["GAME_WEB_RUNNER_SOCKET"] = "relative.sock"
            with self.assertRaisesRegex(ValueError, "绝对路径"):
                await production_tools.execute_web_command(self.workspace, {}, ["npm", "test"], 60)
            sandbox.assert_not_called()
            spawn.assert_not_called()

    async def test_malformed_or_incomplete_receipts_cannot_confirm_a_build(self):
        for reply in (b"", self.reply.rstrip(), b"[]\n", b"\xff\n", b"{}\n",
                      self.reply.replace(b":0", b":false"), self.reply.replace(b"bubblewrap", b"local"),
                      b"x" * (web_runner.MAX_LINE_BYTES + 1) + b"\n"):
            with self.subTest(length=len(reply)), self.assertRaisesRegex(ValueError, "回执"):
                self.reply = reply
                await import_runtime.execute(self.workspace, ["npm", "test"])

    async def test_invalid_request_rejected_before_connection(self):
        for workspace, args, timeout in (
            (Path("relative"), ["npm", "test"], 120),
            (self.workspace / "..", ["npm", "test"], 120),
            (self.workspace, ["node", "测" * 180_000], 120),
            (self.workspace, ["npm", "test"], 0),
        ):
            with self.subTest(timeout=timeout), self.assertRaises(ValueError):
                await import_runtime.execute(workspace, args, timeout=timeout)
        self.assertEqual(self.requests, [])

    async def test_cancelling_validation_disconnects_runner(self):
        self.reply = None
        task = asyncio.create_task(import_runtime.execute(self.workspace, ["npm", "test"]))
        await asyncio.wait_for(self.started.wait(), 2)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        await asyncio.wait_for(self.closed.wait(), 2)

    async def test_transport_timeout_allows_cleanup_then_disconnects(self):
        self.reply = None
        timeout = asyncio.timeout
        with patch("asyncio.timeout", side_effect=lambda _: timeout(0.1)) as limit:
            with self.assertRaisesRegex(TimeoutError, "超时"):
                await import_runtime.execute(self.workspace, ["npm", "test"], timeout=12)
            limit.assert_called_once_with(72)
        await asyncio.wait_for(self.closed.wait(), 2)
