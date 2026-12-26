"""在已交付的静态 H5 版本上继续开发。只使用隔离目录、真实 MCP 和模型替身。"""

import asyncio
import hashlib
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import agent_runner, engine, import_runtime, milestones, model_runtime, run_store, standalone
from app.services.workflow.skill_routing import GAME_ADS, ITERATION
from tests import test_mcp, test_mcp_project_import
from tests.game_task_helpers import route_to, submit_and_wait, wait_for_dispatch
from tests.test_project_imports import archive_bytes


class VersionedTaskTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    upload = test_mcp_project_import.MCPProjectImportTests.upload

    async def complete_source(self, client):
        """构造一次旧版美术交付。项目没有 current_version，只能依赖原归档的完整回执。"""
        for path in (ITERATION, GAME_ADS):
            entry = engine.KNOWLEDGE_DIR / "skill/docs" / path
            entry.parent.mkdir(parents=True, exist_ok=True)
            entry.write_bytes((Path(__file__).resolve().parents[2] / "skills" / path).read_bytes())
        source = {"demo/index.html": "<h1>Original</h1>", "demo/docs/verified.md": "核对玩法后继续开发"}
        receipt = (await self.upload(content=archive_bytes(source))).json()
        with patch.object(engine, "start_worker"):
            first = await submit_and_wait(
                self, client, target="art", request_id="original", name="签收工程",
                prompt="基于上传工程做一批贴图",
                source_import={"upload_id": receipt["upload_id"], "project_root": "demo"})
        self.assertIn("run_id", first, first)
        self.run_id = first["run_id"]
        self.project = engine.load("projects", first["project_id"])
        self.original = engine.resolve_workspace(self.project["workspace"])
        self.original_hashes = standalone.input_hashes(self.original)
        directory = engine.STORE / "inputs" / self.run_id / "standalone"
        self.game = standalone.prepare_copy(self.original, directory, self.project)
        before = engine.snapshot(self.game)
        (self.game / "index.html").write_text("<h1>First version</h1>")
        (self.game / "releases").mkdir()
        self.archive = archive_bytes({path: (self.game / path).read_bytes() for path in self.original_hashes})
        (self.game / "releases/modified-project.zip").write_bytes(self.archive)
        artifacts = engine.collect_artifacts(self.run_id, self.game, before)
        engine.event(self.run_id, "import_baseline_checked", "旧版基线", {"ready": True})
        engine.set_status(self.run_id, "completed", summary="已换皮", progress=100, artifacts=artifacts)
        old = await self.call(client, "get_run", run_id=self.run_id)
        self.old = next(item for item in old["delivery"]["items"] if item["path"].endswith(".zip"))
        self.assertFalse(engine.load("projects", self.project["id"]).get("current_version"))
        return dict(project_id=self.project["id"], request_id="revision", prompt="保留广告位，优化包体，不用测试",
                    model_provider="api-key", model_id="gpt-6.2-sol")

    def assert_originals_unchanged(self):
        self.assertEqual(standalone.input_hashes(self.original), self.original_hashes)
        self.assertEqual(engine.artifact_file(self.run_id, self.old["id"]).read_bytes(), self.archive)
        self.assertEqual(engine.load("runs", self.run_id)["attempt"], 1)

    async def test_old_delivery_reused_once_without_mutating_history_or_inheriting_policy(self):
        async with self.client() as client:
            args = await self.complete_source(client)
            run_store.update(engine.run_key(self.run_id), {"ad_policy": "placeholders-v1"})
            # 签收之后对旧工作目录的改动不能混入下一轮。
            (self.game / "index.html").write_text("签收后改动")
            with patch.object(engine, "start_worker") as worker, route_to("code", verification="none") as classify:
                result = await self.call(client, "submit_task", **args)
                current = await wait_for_dispatch(self, client, result)
                replay = await self.call(client, "submit_task", **args)
                self.assertEqual(current["task_id"], replay["task_id"])
                self.assertEqual(current["run_id"], replay["run_id"])
                worker.assert_called_once()
                classify.assert_awaited_once()
                denied = await client.call_tool("submit_task", dict(args, prompt="不同任务"), raise_on_error=False)
                self.assertTrue(denied.is_error)
            run = engine.load("runs", current["run_id"])
            self.assertNotEqual(run["id"], self.run_id)
            self.assertEqual(run["base_version"]["run_id"], self.run_id)
            self.assertEqual(run["base_version"]["sha256"], hashlib.sha256(self.archive).hexdigest())
            self.assertFalse(run["auto_publish"])
            self.assertNotIn("ad_policy", run)
            self.assertNotIn(GAME_ADS, run["skill_paths"])
            self.assertEqual(len(engine.project_runs(self.project["id"])), 2)
            self.assert_originals_unchanged()

    async def test_explicit_selection_checks_project_and_keeps_milestone_goals_separate(self):
        async with self.client() as client:
            args = await self.complete_source(client)
            versions = [{"name": "R1", "request": "新增排行榜"}, {"name": "R2", "request": "接入激励广告"}]
            result = await submit_and_wait(self, client, **dict(args, prompt="按计划逐版开发"),
                                           execution={"milestones": versions}, base_run_id=self.run_id)
            run = engine.load("runs", result["run_id"])
            self.assertEqual(run["base_version"]["run_id"], self.run_id)
            self.assertNotIn("激励广告", milestones.current_request(run))
            self.assertIn("激励广告", milestones.current_request(dict(run, milestone_index=1)))
            with self.subTest("不能跨项目选版"):
                foreign = await submit_and_wait(self, client, project_id=self.other_project["id"],
                                                request_id="wrong-project", prompt="修改标题", base_run_id=self.run_id)
                self.assertEqual(foreign["status"], "failed")
                self.assertFalse(foreign["started"])
            async with self.client(self.restricted_token) as limited:
                denied = await limited.call_tool("submit_task", dict(args, base_run_id=self.run_id), raise_on_error=False)
                self.assertTrue(denied.is_error)
            self.assert_originals_unchanged()

    async def test_replaced_archive_is_rejected_before_model_execution(self):
        async with self.client() as client:
            args = await self.complete_source(client)
            engine.artifact_file(self.run_id, self.old["id"]).write_bytes(b"other")
            with patch.object(engine, "execute_run", self.real_execute), \
                    patch.object(agent_runner, "run_agent", side_effect=AssertionError("损坏的版本不得执行")) as model:
                task = await submit_and_wait(self, client, **args, base_run_id=self.run_id)
                if worker := engine.WORKERS.get(task["run_id"]):
                    await asyncio.wait_for(asyncio.shield(worker), timeout=20)
                run = engine.load("runs", task["run_id"])
                self.assertEqual(run["status"], "failed", run.get("error"))
                model.assert_not_called()
                self.assertEqual(standalone.input_hashes(self.original), self.original_hashes)

    async def test_worker_uses_receipted_h5_and_advances_to_the_newly_verified_version(self):
        """真实提取和打包，执行模型用替身。旧工程、工作区、历史工单都不可覆盖。"""
        async def model(run, project, *, workspace, tools, resume, **kwargs):
            self.assertNotEqual(workspace, self.game)
            self.assertNotEqual(workspace, self.original)
            self.assertFalse(resume)
            self.assertEqual((workspace / "index.html").read_text(), "<h1>First version</h1>")
            self.assertEqual((run["provider"], run["model"]), ("api-key", "gpt-6.2-sol"))
            self.assertEqual(run["prompt"], args["prompt"])
            available = {item.name: item for item in tools}
            self.assertIn("optimize_game_assets", available)
            self.assertIn("find_skills", available)
            self.assertIn("process_art_image", available)
            for path in run["skill_paths"]:
                await available["read_skill"].ainvoke({"path": path})
            (workspace / "index.html").write_text("<h1>New version</h1>")
            await available["optimize_game_assets"].ainvoke({"runtime_images": []})
            return "完成增量修改"

        async with self.client() as client:
            args = await self.complete_source(client)
            (self.game / "index.html").write_text("未签收内容")
            with patch.object(engine, "execute_run", self.real_execute), \
                    patch.object(model_runtime, "inspect_runtime", return_value={"available": True}), \
                    patch.object(agent_runner, "run_agent", side_effect=model), \
                    patch.object(import_runtime, "execute", side_effect=AssertionError("静态网页不应执行命令")):
                task = await submit_and_wait(self, client, intent={"verification": "none"}, **args,
                                             execution={"baseline_path": "docs/verified.md"})
                self.assertIn("run_id", task, task)
                if worker := engine.WORKERS.get(task["run_id"]):
                    await asyncio.wait_for(asyncio.shield(worker), timeout=25)
            current = await self.call(client, "get_run", run_id=task["run_id"])
            self.assertEqual(current["status"], "completed", engine.load("runs", task["run_id"]).get("error"))
            items = current["delivery"]["items"]
            self.assertEqual([a["name"] for a in items[:2]], ["game-h5.zip", "modified-project.zip"])
            for item in items[:2]:
                with zipfile.ZipFile(engine.artifact_file(task["run_id"], item["id"])) as archive:
                    self.assertIn("New version", archive.read("index.html").decode())
            project = engine.load("projects", self.project["id"])
            self.assertEqual(project["current_version"]["run_id"], task["run_id"])
            following = await submit_and_wait(self, client, request_id="again", project_id=project["id"], prompt="加一关")
            run = engine.load("runs", following["run_id"])
            self.assertEqual(run["base_version"]["run_id"], task["run_id"])
            self.assertEqual(run["attempt"], 1)
            self.assert_originals_unchanged()
