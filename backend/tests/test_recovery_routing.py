"""把原包交付、用户上传、版本核验和 MCP 立项串起来，模型使用测试执行器。"""

import hashlib
import json
import os
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import auto_source, engine, game_sources, project_imports, recovery_sources
from tests import test_game_sources, test_recovery_sources
from tests.game_task_helpers import submit_and_wait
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
            self.assertEqual(project_imports.supplied_runtime(self.root, "owner", digest).read_bytes(), sample.runtime.read_bytes())
            files[0]["sha256"] = "0" * 64
            _, error = auto_source._capture(self.root, "other", "poki", self.url)
            self.assertIsInstance(error, str)
            self.assertIsNone(project_imports.find_upload_by_digest(self.root, "other", digest))

    async def test_mcp_reuses_same_version_and_starts_once(self):
        sample = self.sample()
        digest = hashlib.sha256(sample.runtime.read_bytes()).hexdigest()
        owner = "mcp:admin"
        item = project_imports.import_registered_zip(self.root, owner, "game.zip", sample.runtime, digest)
        receipt = auto_source.RecoveryRequired(item["upload_id"], digest, "host_bound", "evidence")
        self.capture.return_value = None, receipt
        args = dict(name="测试", prompt="给这个游戏换皮 " + self.url, request_id="recover-1", intent={"source_use": "project"})

        def prepare(root, runtime, archive, actual):
            return recovery_sources._pack(archive, sample.handoff, runtime, actual, None)

        # 已持有同版原包，恢复解码仅执行一次，不再要求用户把它重新上传一遍。
        with patch.object(recovery_sources, "_prepare_extracted", side_effect=prepare) as unpack:
            async with self.client() as client:
                first = await submit_and_wait(self, client, **args)
                self.assertTrue(first.get("run_id"), first)
                again = await submit_and_wait(self, client, **args)
                self.assertEqual(first["run_id"], again["run_id"])
                project = await self.call(client, "get_project", project_id=first["project_id"])
                self.assertEqual(project["runtime_package"]["sha256"], digest)
                self.assertIn("editable_package", project)
            unpack.assert_called_once()
        self.capture.assert_called_once()
        self.assertEqual(len(engine.list_projects()), self.baseline + 1)
        self.assertIsNone(project_imports.supplied_runtime(self.root, "mcp:other", digest))
        run = engine.load("runs", first["run_id"])
        self.assertEqual(run["stage"], "code")
        self.assertEqual(run["recovery"]["runtime_sha256"], digest)
        self.assertEqual(run["source_import"]["engine_profile"]["source_engine"], "defold")
        self.assertFalse(run["auto_publish"])

    async def test_recovery_respects_scope(self):
        sample = self.sample()
        recovery_sources.register_recovery(self.root, "mcp:admin", self.url, sample.runtime, sample.handoff)
        async with self.client() as client:
            limited = await submit_and_wait(self, client, name="限制", request_id="no-code",
                                            source_url=self.url, prompt="给游戏加两关，不重构")
            self.assertEqual(limited["status"], "awaiting_source", limited)
            self.assertEqual(len(engine.list_projects()), self.baseline)
            task = await submit_and_wait(self, client, name="加关", request_id="add2",
                                         source_url=self.url, prompt="加两个关卡，不测试", intent={"verification": "none"})
            self.assertTrue(task.get("run_id"), task)
            run = engine.load("runs", task["run_id"])
            self.assertEqual(run["verification"], "none")
            self.assertEqual(run["recovery"]["requested_stage"], "code")
            self.assertFalse(run["auto_publish"])
            self.capture.assert_not_called()

    def test_reconstruction_exclusion_is_distinct_from_testing(self):
        self.assertTrue(game_sources.excludes_recovery("只做美术，不重构"))
        self.assertFalse(game_sources.excludes_recovery("给我重做这个游戏，不用测试"))

    @unittest.skipUnless(os.getenv("DEFOLD_TEST_ZIP"), "需要专用 Defold 测试原包")
    async def test_uploaded_archive_to_task(self):
        runtime = Path(os.environ["DEFOLD_TEST_ZIP"])
        data = runtime.read_bytes()
        tools = project_imports.storage(self.root).parent / "defold-tools"
        shutil.copytree(Path(__file__).parents[1] / "data/workflow/defold-tools", tools)
        raw = await project_imports.upload_project(self.root, "mcp:admin", "game.zip", "source", chunks(data))
        self.capture.return_value = None, auto_source.RecoveryRequired(raw["upload_id"], raw["sha256"], "host_bound", "proof")
        async with self.client() as client:
            result = await submit_and_wait(self, client, name="联调", request_id="real-archive",
                                           source_url=self.url, prompt="给这个游戏换皮")
            self.assertTrue(result.get("run_id"), result)
            run = engine.load("runs", result["run_id"])
            info = run["source_import"]["origin"]["recovery"]
            self.assertEqual(info["verification"], "extracted")
            self.assertGreater(info["compiled_modules"], 0)
            self.assertGreater(info["art_files"], 0)
            self.assertFalse(run["auto_publish"])
