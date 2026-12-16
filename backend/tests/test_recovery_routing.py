"""把原包交付、用户上传、版本核验和 MCP 立项串起来，模型使用测试执行器。"""

import asyncio
import hashlib
import json
import os
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import auto_source, engine, game_sources, project_imports, recovery_sources
from tests import test_game_sources, test_recovery_sources
from tests.test_project_imports import chunks


class RecoveryRoutingTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        await test_game_sources.GameSourceTests.asyncSetUp(self)
        self.baseline = len(engine.list_projects())

    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    url = "https://poki.com/zh/g/demo"

    def sample(self):
        sample = test_recovery_sources.RecoverySourceTests()
        self.addCleanup(sample.doCleanups)
        sample.setUp()
        return sample

    def test_capture_keeps_real_package_only(self):
        sample = self.sample()
        digest = hashlib.sha256(sample.runtime.read_bytes()).hexdigest()
        files = project_imports.archive_manifest(sample.runtime)["files"]

        def capture(argv, work, timeout):
            out = Path(argv[-1])
            out.mkdir()
            shutil.copyfile(sample.runtime, out / "game.zip")
            for file, obj in {
                "capture.json": {"platform": "poki", "source_url": self.url, "entry": "game", "files": files,
                                 "status": "host_bound", "filename": "game.zip", "archive_sha256": digest},
                "observation-1.json": {"loaded": True, "entry": "game"},
                "replay.json": {"host_redirect": "https://poki.com", "entry_status": 200, "page_errors": ["宿主缺失"]},
            }.items():
                (out / file).write_text(json.dumps(obj))
            return 2

        with patch.object(auto_source, "_run", capture):
            result, receipt = auto_source._capture(self.root, "owner", "poki", self.url)
            self.assertIsNone(result)
            self.assertIsInstance(receipt, auto_source.RecoveryRequired)
            self.assertEqual(receipt.runtime_sha256, digest)
            self.assertIsNone(project_imports.supplied_runtime(self.root, "owner", digest))
            files[0]["sha256"] = "0" * 64
            _, error = auto_source._capture(self.root, "other", "poki", self.url)
            self.assertIsInstance(error, str)
            self.assertIsNone(project_imports.find_upload_by_digest(self.root, "other", digest))

    async def test_mcp_retry_requires_the_same_version_and_starts_pipeline_once(self):
        sample = self.sample()
        digest = hashlib.sha256(sample.runtime.read_bytes()).hexdigest()
        owner = "mcp:admin"
        item = project_imports.import_registered_zip(self.root, owner, "game.zip", sample.runtime, digest)
        receipt = auto_source.RecoveryRequired(item["upload_id"], digest, "host_bound", "evidence")
        self.capture.return_value = None, receipt
        args = dict(name="测试", brief="给这个游戏换皮 " + self.url, request_id="recover-1")
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **args)
            self.assertEqual(waiting["status"], "awaiting_source")
            self.assertEqual(waiting["runtime_package"]["sha256"], digest)
            await project_imports.upload_project(self.root, "mcp:other", "game.zip", "new", chunks(sample.runtime.read_bytes()))
            self.assertIsNone(project_imports.supplied_runtime(self.root, owner, digest))
            recovery_sources.register_recovery(self.root, "mcp:other", self.url, sample.runtime, sample.handoff)
            self.assertEqual((await self.call(client, "create_project", **args))["status"], "awaiting_source")
            self.assertEqual(len(engine.list_projects()), self.baseline)
            self.assertEqual(self.capture.call_count, 1)
            await project_imports.upload_project(self.root, owner, "game.zip", "new", chunks(sample.runtime.read_bytes()))
            self.assertTrue(project_imports.supplied_runtime(self.root, owner, digest))
            # 用测试目录替代外部解码进程，仍走真实同版匹配、打包、入库和计划启动。
            def prepare(root, runtime, archive, actual):
                return recovery_sources._pack(archive, sample.handoff, runtime, actual, None)

            with patch("app.services.workflow.recovery_sources._prepare_extracted", side_effect=prepare) as unpack:
                project = await self.call(client, "create_project", **args)
                retry = await self.call(client, "create_project", **args)
                unpack.assert_called_once()
            self.assertEqual(project["id"], retry["id"])
            self.assertEqual(project["production_plan"]["template_id"], "recovered-game-project")
            self.assertFalse(project["production_plan"]["auto_publish"])
            self.assertEqual(project["source_import"]["origin"]["recovery"]["requested_stage"], "art")
            self.assertEqual(project["source_import"]["engine_profile"]["source_engine"], "defold")
            self.assertIn("editable_package", project)
            self.assertNotIn("standalone_run", project)
            self.assertEqual(len(engine.list_projects()), self.baseline + 1)
            for _ in range(100):
                if engine.project_runs(project["id"]):
                    break
                await asyncio.sleep(.02)
            run, = engine.project_runs(project["id"])
            self.assertTrue(run["link_pipeline"])
            self.assertEqual(run["stage"], "prototype")

    async def test_recovery_respects_scope(self):
        sample = self.sample()
        recovery_sources.register_recovery(self.root, "mcp:admin", self.url, sample.runtime, sample.handoff)
        async with self.client() as client:
            limited = await self.call(client, "create_project", name="限制", request_id="no-test",
                                      source_url=self.url, brief="给游戏加两关，不测试")
            self.assertEqual(limited["status"], "awaiting_source")
            self.assertEqual(len(engine.list_projects()), self.baseline)
            project = await self.call(client, "create_project", name="加关", request_id="add2",
                                      source_url=self.url, brief="加两个关卡")
            self.assertEqual(project["source_import"]["origin"]["recovery"]["requested_stage"], "code")
            self.assertFalse(project["production_plan"]["auto_publish"])
            self.capture.assert_not_called()

    def test_reskin_and_reconstruction_are_explicit(self):
        self.assertEqual(game_sources.link_work("换皮并重构，不能只改加载页，不修改原站限制"), "pipeline")
        self.assertIsNone(game_sources.link_work("换皮和重构需要多少人天？"))
        self.assertIsNone(game_sources.link_work("参考这个游戏换皮并重构"))
        self.assertTrue(game_sources.excludes_recovery("只做美术，不重构"))

    @unittest.skipUnless(os.getenv("DEFOLD_TEST_ZIP"), "需要专用 Defold 测试原包")
    async def test_uploaded_archive_to_pipeline(self):
        runtime = Path(os.environ["DEFOLD_TEST_ZIP"])
        data = runtime.read_bytes()
        tools = project_imports.storage(self.root).parent / "defold-tools"
        shutil.copytree(Path(__file__).parents[1] / "data/workflow/defold-tools", tools)
        raw = await project_imports.upload_project(self.root, "mcp:admin", "game.zip", "source", chunks(data))
        self.capture.return_value = None, auto_source.RecoveryRequired(raw["upload_id"], raw["sha256"], "host_bound", "proof")
        async with self.client() as client:
            for _ in range(12):
                created = await self.call(client, "create_project", name="联调", request_id="real-archive",
                                          source_url=self.url, brief="给这个游戏换皮")
                if created.get("status") != "acquiring_source":
                    break
            info = created["source_import"]["origin"]["recovery"]
            self.assertEqual(info["verification"], "extracted")
            self.assertGreater(info["compiled_modules"], 0)
            self.assertGreater(info["art_files"], 0)
            self.assertNotIn("standalone_run", created)
            self.assertFalse(created["production_plan"]["auto_publish"])
