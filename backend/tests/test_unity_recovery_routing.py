"""用合成 WebGL 文件验证 MCP 补件、同版校验和四阶段启动，隔离外部采集和模型执行。"""

import asyncio
import hashlib
import json
import os
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx

from app.services.workflow import auto_source, engine, model_runtime, pipeline, project_imports
from tests import test_game_sources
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
                         brief="给这个游戏换皮，名字和 LOGO 都改下")

    def captured(self):
        """采集器签收也会落到上传库，但不能凭此替用户确认提交。"""
        archive = self.root / "captured.zip"
        archive.write_bytes(self.raw)
        item = project_imports.import_registered_zip(self.root, self.owner, "game.zip", archive, self.digest)
        self.capture.return_value = None, auto_source.RecoveryRequired(
            item["upload_id"], self.digest, "host_bound", "evidence", source_engine="unity")

    async def upload(self, client, waiting, content):
        """完整使用本次补件的临时票据和 ASGI 上传入口，确认重查时能找回同一回执。"""
        prompt = waiting["source_upload"]
        self.assertEqual((prompt["tool"], prompt["kind"], prompt["temporary_upload"]), ("get_upload_info", "project", True))
        spec = {key: prompt[key] for key in ("kind", "temporary_upload", "request_id")}
        spec.update(filename="unity.zip", sha256=hashlib.sha256(content).hexdigest(), size_bytes=len(content))
        grant = await self.call(client, prompt["tool"], **spec)
        self.assertIsNone(grant.get("matched_upload"))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)) as web:
            response = await web.post(grant["url"], headers=grant["upload_headers"], content=content,
                                      params={"filename": spec["filename"], "request_id": spec["request_id"]})
        response.raise_for_status()
        receipt = response.json()
        self.assertEqual((await self.call(client, prompt["tool"], **spec))["matched_upload"], receipt)
        return receipt

    async def assert_single_pipeline(self, client, upload):
        # 同一补件完成后并发轮询，重复提交只能复用一条管线和一条原型运行。
        first, duplicate = await asyncio.gather(*(self.call(client, "create_project", **self.args) for _ in range(2)))
        retry = await self.call(client, "create_project", **self.args)
        for project in (duplicate, retry):
            self.assertEqual(project["id"], first["id"])
            self.assertEqual(project["pipeline"]["id"], first["pipeline"]["id"])
        self.assertEqual(len(engine.list_projects()), self.baseline + 1)
        self.assertNotIn("standalone_run", first)
        self.assertEqual([s["id"] for s in first["stages"]], ["prototype", "art", "code", "test"])
        self.assertEqual(first["production_plan"]["template_id"], "unity-webgl-recovery")
        self.assertTrue(first["production_plan"]["autonomous"])
        self.assertFalse(first["production_plan"]["auto_publish"])
        source = first["source_import"]
        self.assertEqual(source["upload_id"], upload["upload_id"])
        self.assertEqual(source["engine_profile"]["source_engine"], "unity")
        self.assertEqual(source["origin"]["method"], "user_upload")
        frozen = source["origin"]["unity_recovery"]
        self.assertEqual(frozen["package_sha256"], upload["sha256"])
        self.assertEqual(frozen["brand"], dict(name=True, logo=True, reskin=True))
        self.assertEqual(set(source["preserve_paths"]), set(self.files) - {"index.html"})
        for _ in range(100):
            if engine.project_runs(first["id"]):
                break
            await asyncio.sleep(.02)
        run, = engine.project_runs(first["id"])
        self.assertTrue(run["link_pipeline"])
        self.assertEqual(run["stage"], "prototype")
        self.assertEqual(run["unity_recovery"], frozen)
        return frozen

    async def test_link_waits_for_same_build_and_starts_once(self):
        self.captured()
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **self.args)
            self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
            self.assertEqual(waiting["runtime_package"]["sha256"], self.digest)
            self.assertEqual(waiting["source_check"]["recovery_route"], "unity-webgl")
            self.assertIsNone(project_imports.supplied_runtime(self.root, self.owner, self.digest))
            self.assertEqual(len(engine.list_projects()), self.baseline)
            # 外层页面和本地依赖可补齐，核心四个组件须与首次签收的文件逐一对应。
            package = archive_bytes({**self.files, "index.html": b"<canvas id='game'></canvas>", "local.js": b"/* local */"})
            upload = await self.upload(client, waiting, package)
            self.assertNotEqual(upload["sha256"], self.digest)
            frozen = await self.assert_single_pipeline(client, upload)
            self.assertEqual(frozen["runtime_sha256"], self.digest)
            self.assertEqual(frozen["original_status"], "host_bound")
        self.capture.assert_called_once()

    async def test_exact_runtime_requires_a_real_upload_even_when_the_digest_is_known(self):
        self.captured()
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **self.args)
            package = waiting["runtime_package"]
            self.assertEqual(package["sha256"], self.digest)
            with self.assertRaisesRegex(ValueError, "本客户端上传"):
                project_imports.unity_build(self.root, self.owner, package["upload_id"], supplied=True)
            # 用户直接提交了字节一致的文件，按摘要续接也只能选择这份主动上传的回执。
            upload = await project_imports.upload_project(self.root, self.owner, "unity.zip", "my-upload", chunks(self.raw))
            self.assertNotEqual(upload["upload_id"], package["upload_id"])
            frozen = await self.assert_single_pipeline(client, upload)
            self.assertEqual(frozen["runtime_sha256"], frozen["package_sha256"])
        self.capture.assert_called_once()

    async def test_cross_owner_and_mismatched_build_never_start(self):
        self.captured()
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **self.args)
            key = waiting["source_upload"]["request_id"]
            other = await project_imports.upload_project(self.root, "mcp:other", "unity.zip", key, chunks(self.raw))
            with self.assertRaises(PermissionError):
                project_imports.unity_build(self.root, self.owner, other["upload_id"], supplied=True)
            still_waiting = await self.call(client, "create_project", **self.args)
            self.assertEqual(still_waiting["status"], "awaiting_source")
            self.assertEqual(still_waiting["source_upload"], waiting["source_upload"])
            # 文件名、同名入口甚至文件大小都一致，也要识别实际程序内容不同。
            await self.upload(client, waiting, archive_bytes({**self.files, "Build/demo.wasm": b"\0asX"}))
            rejected = await self.call(client, "create_project", **self.args)
            self.assertEqual((rejected["status"], rejected["started"]), ("awaiting_source", False))
            self.assertIn("版本不一致", rejected["message"])
            self.assertEqual(rejected["runtime_package"], waiting["runtime_package"])
        self.assertEqual(len(engine.list_projects()), self.baseline)
        self.capture.assert_called_once()

    async def test_download_or_excluded_recovery_never_starts_with_matching_upload(self):
        self.captured()
        await project_imports.upload_project(self.root, self.owner, "unity.zip", "prior", chunks(self.raw))
        async with self.client() as client:
            for index, brief in enumerate(("只下载原包", "给这个游戏换皮，不重构", "给这个游戏加两关，不测试")):
                with self.subTest(brief=brief):
                    args = {**self.args, "request_id": f"limited-{index}", "brief": brief}
                    waiting = await self.call(client, "create_project", **args)
                    self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
                    self.assertEqual(waiting["runtime_package"]["sha256"], self.digest)
                    self.assertNotIn("source_upload", waiting)
                    self.assertEqual(await self.call(client, "create_project", **args), waiting)
        self.assertEqual(len(engine.list_projects()), self.baseline)

    async def test_explicit_unity_upload_requires_its_own_temporary_receipt(self):
        self.args["unity_upload"] = True
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **self.args)
            self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
            self.assertEqual(waiting["source_check"]["mode"], "user_upload")
            self.assertFalse(waiting["source_check"]["capture_attempted"])
            self.assertNotIn("runtime_package", waiting)
            await project_imports.upload_project(self.root, self.owner, "unity.zip", "unrelated", chunks(self.raw))
            self.assertEqual(await self.call(client, "create_project", **self.args), waiting)
            upload = await self.upload(client, waiting, self.raw)
            frozen = await self.assert_single_pipeline(client, upload)
            self.assertEqual(frozen["original_status"], "developer_upload")
            self.assertEqual(frozen["runtime_sha256"], self.digest)
        self.capture.assert_not_called()

    async def test_explicit_upload_cannot_turn_download_only_or_other_sites_into_production(self):
        async with self.client() as client:
            for changes in ({"brief": "只下载原包"}, {"brief": "只换皮，不重构"},
                            {"source_url": "https://www.y8.com/games/fixture"}):
                with self.subTest(changes=changes):
                    args = {**self.args, **changes, "unity_upload": True}
                    result = await client.call_tool("create_project", args, raise_on_error=False)
                    self.assertTrue(result.is_error)
        self.assertEqual(len(engine.list_projects()), self.baseline)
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

    @unittest.skipUnless(os.getenv("H5_BASE_BROWSER_TEST") == "1", "需要隔离 Chromium 运行环境")
    async def test_mcp_recovery_to_verified_download(self):
        """用本地测试替身模拟三次生产，真正执行 MCP 调度、阶段验收、浏览器和归档。"""
        stages = []

        async def execute(run, project, workspace, resume):
            stage = run["stage"]
            stages.append(stage)
            tools, _, _ = engine._execution_tools(run, workspace)
            available = {tool.name: tool for tool in tools}
            for path in run["skill_paths"]:
                await available["read_skill"].ainvoke({"path": path})
            for item in run["knowledge_snapshot"]:
                await available["read_game_knowledge"].ainvoke({"path": item["path"]})
            (workspace / "workflow").mkdir(exist_ok=True)
            (workspace / "workflow" / (stage + ".md")).write_text("# 测试交接 " + stage)
            if stage == "prototype":
                await available["inspect_unity_recovery"].ainvoke({})
                await available["prepare_project_environment"].ainvoke({})
            elif stage == "art":
                install_fixture(workspace)
            elif stage == "code":
                # 工厂对没有手动运行构建命令的代码任务自动补验。
                self.assertIn("validate_imported_project", available)
            else:
                self.fail("最终试玩不能启动模型")
            return "已完成测试夹具交接", tools

        with patch.object(engine, "execute_run", self.real_execute), \
                patch.object(engine, "_execute_graph", execute), \
                patch.object(model_runtime, "inspect_runtime", AsyncMock(return_value={"available": True})):
            async with self.client() as client:
                args = {**self.args, "unity_upload": True, "model_provider": "api-key", "model_id": "gpt-6.2-sol"}
                waiting = await self.call(client, "create_project", **args)
                await self.upload(client, waiting, archive_bytes(fixture_files()))
                project = await self.call(client, "create_project", **args)
                project_id = project["id"]
                if task := pipeline.PIPELINES.get(project_id):
                    await asyncio.wait_for(asyncio.shield(task), timeout=60)
                final = await self.call(client, "get_project", project_id=project_id)
                self.assertEqual(final["pipeline"]["status"], "completed", final["pipeline"].get("error"))
                self.assertEqual(stages, ["prototype", "art", "code"])
                self.assertTrue(all(stage["status"] == "completed" for stage in final["stages"]))
                self.assertFalse(final["production_plan"]["auto_publish"])
                check = await self.call(client, "get_run", run_id=final["stages"][-1]["run_id"])
                self.assertEqual(check["delivery"]["verification"], "import:check")
                self.assertTrue(check["delivery"]["play_url"].endswith(f"/projects/{project_id}/preview/index.html"))
                self.assertNotIn("未执行额外测试", check["summary"])
                files = {item["path"] for item in check["delivery"]["items"]}
                self.assertTrue({"releases/game-h5.zip", "releases/modified-project.zip"} <= files)
