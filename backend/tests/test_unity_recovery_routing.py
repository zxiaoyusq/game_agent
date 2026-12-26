"""用合成 WebGL 文件验证 MCP 补件、同版校验与工程直接续做，隔离外部采集和模型执行。"""

import hashlib
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from app.services.workflow import auto_source, engine, import_runtime, project_imports, unity_recovery, visual_review
from tests import test_game_sources
from tests.game_task_helpers import offline_browser, submit_and_wait
from tests.test_project_imports import archive_bytes, chunks
from tests.test_unity_recovery_delivery import fixture_files, install_fixture


class UnityRecoveryRoutingTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    url = "https://poki.com/zh/g/unity-fixture"
    owner = "mcp:admin"

    async def asyncSetUp(self):
        await test_game_sources.GameSourceTests.asyncSetUp(self)
        self.baseline = len(engine.list_projects())
        self.files = {"index.html": b"<canvas></canvas>", "Build/demo.loader.js": b"/* loader */",
                      "Build/demo.framework.js": b"/* framework */", "Build/demo.wasm": b"\0asm", "Build/demo.data": b"data"}
        self.raw = archive_bytes(self.files)
        self.digest = hashlib.sha256(self.raw).hexdigest()
        self.args = dict(name="合成工程", source_url=self.url, request_id="unity-fixture",
                         prompt="给这个游戏换皮，名字和 LOGO 都改下")

    def captured(self):
        """旧的上传和自动采集共用同一个身份，按相同字节规则复用。"""
        archive = self.root / "captured.zip"
        archive.write_bytes(self.raw)
        item = project_imports.import_registered_zip(self.root, self.owner, "game.zip", archive, self.digest)
        self.capture.return_value = None, auto_source.RecoveryRequired(
            item["upload_id"], self.digest, "host_bound", "evidence", source_engine="unity")

        return item

    async def test_exact_runtime_is_reused_with_one_dispatch(self):
        item = self.captured()
        async with self.client() as client:
            task = await submit_and_wait(self, client, **self.args)
            self.assertTrue(task.get("run_id"), task)
            retry = await submit_and_wait(self, client, **self.args)
            self.assertEqual(retry["run_id"], task["run_id"])
        self.assertEqual(len(engine.list_projects()), self.baseline + 1)
        self.assertEqual(len(engine.project_runs(task["project_id"])), 1)
        run = engine.load("runs", task["run_id"])
        source = run["source_import"]
        self.assertEqual(run["stage"], "code")
        self.assertFalse(run["auto_publish"])
        self.assertEqual(source["upload_id"], item["upload_id"])
        self.assertEqual(source["engine_profile"]["source_engine"], "unity")
        self.assertEqual(source["origin"]["method"], "verified_runtime")
        self.assertEqual(set(source["preserve_paths"]), set(self.files) - {"index.html"})
        frozen = source["origin"]["unity_recovery"]
        self.assertEqual(frozen["package_sha256"], self.digest)
        self.assertEqual(frozen["runtime_sha256"], self.digest)
        self.assertEqual(frozen["brand"], dict(name=True, logo=True, reskin=True))
        self.assertEqual(run["unity_recovery"], frozen)
        self.capture.assert_called_once()

    async def test_same_program_allows_new_shell_but_not_cross_owner_or_wrong_version(self):
        self.captured()
        _, receipt = self.capture.return_value
        other = await project_imports.upload_project(self.root, "mcp:other", "unity.zip", "other", chunks(self.raw))
        with self.assertRaises(PermissionError):
            project_imports.unity_build(self.root, self.owner, other["upload_id"], supplied=True)
        changed = archive_bytes({**self.files, "Build/demo.wasm": b"\0asX"})
        wrong = await project_imports.upload_project(self.root, self.owner, "unity.zip", "wrong", chunks(changed))
        with self.assertRaisesRegex(ValueError, "版本不一致"):
            unity_recovery.prepare(self.root, self.owner, self.url, self.args["prompt"], wrong["upload_id"], receipt)
        package = archive_bytes({**self.files, "index.html": b"<canvas id='game'></canvas>", "local.js": b"/* local */"})
        upload = await project_imports.upload_project(self.root, self.owner, "unity.zip", "new", chunks(package))
        selection, origin = unity_recovery.prepare(self.root, self.owner, self.url, self.args["prompt"],
                                                   upload["upload_id"], receipt)
        self.assertEqual(selection["upload_id"], upload["upload_id"])
        self.assertEqual(origin["unity_recovery"]["runtime_sha256"], self.digest)
        self.assertEqual(origin["unity_recovery"]["package_sha256"], upload["sha256"])
        self.assertNotEqual(self.digest, upload["sha256"])
        self.assertEqual(len(engine.list_projects()), self.baseline)

    async def test_scope_is_distinct_from_request_to_skip_tests(self):
        self.captured()
        async with self.client() as client:
            for index, prompt in enumerate(("只下载原包", "给这个游戏换皮，不重构")):
                args = {**self.args, "request_id": f"limited-{index}", "prompt": prompt}
                waiting = await submit_and_wait(self, client, prepare_only=index == 0, **args)
                self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
                self.assertEqual(waiting["runtime_package"]["sha256"], self.digest)
            self.assertEqual(len(engine.list_projects()), self.baseline)
            args = {**self.args, "request_id": "no-test", "prompt": "加两关，不测试"}
            task = await submit_and_wait(self, client, intent={"verification": "none"}, **args)
            self.assertTrue(task.get("run_id"), task)
            self.assertEqual(engine.load("runs", task["run_id"])["verification"], "none")

    async def test_explicit_source_import_does_not_require_a_portal(self):
        upload = await project_imports.upload_project(self.root, self.owner, "unity.zip", "upload", chunks(self.raw))
        async with self.client() as client:
            task = await submit_and_wait(self, client, prompt="基于上传工程换皮", request_id="upload-task",
                                         source_import={"upload_id": upload["upload_id"]})
            self.assertTrue(task.get("run_id"), task)
            source = engine.load("runs", task["run_id"])["source_import"]
            self.assertEqual(source["engine_profile"]["source_engine"], "unity")
            self.assertEqual(source["sha256"], self.digest)
        self.capture.assert_not_called()

    def test_offline_canvas_without_loaded_unity_program_or_data_requires_recovery(self):
        """只有外层画布与加载器就绪时，原始 ZIP 可交付，不能据此宣称局内可运行。"""
        shell = ["index.html", "Build/demo.loader.js", "Build/demo.framework.js"]

        def capture(argv, work, timeout):
            out = Path(argv[-1])
            out.mkdir()
            archive = out / "game.zip"
            archive.write_bytes(self.raw)
            for file, obj in {
                "capture.json": {"source_url": self.url, "platform": "poki", "status": "observed_runtime",
                                 "entry": "game", "filename": archive.name, "archive_sha256": self.digest,
                                 "files": project_imports.archive_manifest(archive)["files"]},
                "observation-1.json": {"entry": "game", "loaded": True},
                "replay.json": {"entry_status": 200, "surface": {"kind": "canvas", "width": 800, "height": 600},
                                "local_loaded": shell + loaded, "local_loaded_truncated": False},
            }.items():
                (out / file).write_text(json.dumps(obj))
            return 0

        with patch.object(auto_source.capture_transport, "socket_path", return_value=""), \
             patch.object(auto_source, "_run", capture):
            for loaded in ([], ["Build/demo.wasm"], ["Build/demo.data"]):
                with self.subTest(loaded=loaded):
                    result, receipt = auto_source._capture(self.root, self.owner, "poki", self.url)
                    self.assertIsNone(result)
                    self.assertIsInstance(receipt, auto_source.RecoveryRequired)
                    self.assertEqual((receipt.source_engine, receipt.status), ("unity", "incomplete_runtime"))
                    self.assertEqual(receipt.runtime_sha256, self.digest)
            # 两项都读到了才允许进入原有普通基线检查，仍不声称已验证玩法。
            loaded = ["Build/demo.wasm", "Build/demo.data"]
            result, message = auto_source._capture(self.root, self.owner, "poki", self.url)
            self.assertEqual(message, "")
            self.assertEqual(result[1]["capture"]["status"], "baseline_required")

    @unittest.skipUnless(os.getenv("GAME_TEST_PLAYWRIGHT_MODULES"), "需要离线 Playwright 依赖和隔离 Chromium")
    async def test_mcp_recovery_to_verified_download(self):
        """不使用外部模型或付费接口。真实提交、启动浏览器、下载两份包并核对摘要。"""
        self.raw = archive_bytes(fixture_files())
        self.digest = hashlib.sha256(self.raw).hexdigest()
        self.captured()

        async def execute(run, project, workspace, resume):
            self.assertEqual(run["stage"], "code")
            tools, _, _ = engine._execution_tools(run, workspace)
            available = {tool.name: tool for tool in tools}
            for path in run["skill_paths"]:
                await available["read_skill"].ainvoke({"path": path})
            install_fixture(workspace)
            self.assertIn("validate_imported_project", available)
            return "完成测试夹具编辑", tools

        with (patch.object(engine, "start_worker"), patch.object(engine, "_execute_graph", execute),
              patch.object(engine, "_check_runtime", side_effect=lambda run: run),
              patch.object(visual_review, "review", return_value={"status": "reviewed"}),
              patch.object(import_runtime, "prepare_browser", side_effect=offline_browser),
              patch.dict(os.environ, H5_BASE_PLAYWRIGHT_MODULES=os.environ["GAME_TEST_PLAYWRIGHT_MODULES"])):
            async with self.client() as client:
                task = await submit_and_wait(self, client, **self.args)
                self.assertTrue(task.get("run_id"), task)
                await self.real_execute(task["run_id"])
                check = await self.call(client, "get_run", run_id=task["run_id"])
                self.assertEqual(check["status"], "completed", check.get("error"))
                self.assertEqual(check["delivery"]["verification"], "browser")
                self.assertIn(task["run_id"] + "/play", check["delivery"]["play_url"])
                files = {item["path"]: item for item in check["delivery"]["items"]}
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)) as http:
                    for name in ("releases/game-h5.zip", "releases/modified-project.zip"):
                        item = files[name]
                        response = await http.get(item["download_url"], headers={"Authorization": "Bearer " + self.token})
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(hashlib.sha256(response.content).hexdigest(), item["sha256"])
