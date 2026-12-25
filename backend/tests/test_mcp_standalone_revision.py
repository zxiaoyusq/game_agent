"""正式 MCP 在同一静态 H5 独立任务内续做。使用隔离副本和模拟模型，禁止向外请求。"""

import json
from pathlib import Path
import unittest
import zipfile
from unittest.mock import patch

from app.services.workflow import agent_runner, engine, import_runtime, milestones, model_runtime, run_store, standalone, task_routing
from app.services.workflow.skill_routing import GAME_ADS
from tests import test_mcp, test_mcp_project_import


class StandaloneRevisionTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    upload = test_mcp_project_import.MCPProjectImportTests.upload

    async def complete_source(self, client):
        # 上传与签收只在测试实例中造样本，原始任务和副本分别保存。
        skill = engine.KNOWLEDGE_DIR / "skill/docs/existing-game-iteration/SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("保留原有工程结构。")
        # 加载实际广告专项，区分目录中存在但未选用、明确需求才冻结两种情况。
        ads = engine.KNOWLEDGE_DIR / "skill/docs" / GAME_ADS
        ads.parent.mkdir(parents=True)
        ads.write_bytes((Path(__file__).resolve().parents[2] / "skills" / GAME_ADS).read_bytes())
        receipt = (await self.upload()).json()
        project = await self.call(client, "create_project", request_id="original", name="签收工程",
                                  brief="基于上传工程换皮", source_import={"upload_id": receipt["upload_id"], "project_root": "demo"})
        self.project = engine.load("projects", project["id"])
        with patch.object(engine, "start_worker"):
            first = await self.call(client, "start_standalone_task", project_id=project["id"],
                                    request_id="art", stage="art", prompt="换皮")
        self.run_id = first["id"]
        first_run = engine.load("runs", self.run_id)
        self.assertNotIn("ad_policy", first_run)
        self.assertNotIn(GAME_ADS, first_run["skill_paths"])
        directory = engine.STORE / "inputs" / self.run_id / "standalone"
        self.game = standalone.prepare_copy(self.root / self.project["workspace"], directory, self.project)
        before = engine.snapshot(self.game)
        (self.game / "index.html").write_text("已换皮")
        (self.game / "releases").mkdir()
        (self.game / "releases/modified-project.zip").write_bytes(b"original")
        artifacts = engine.collect_artifacts(self.run_id, self.game, before)
        engine.event(self.run_id, "import_baseline_checked", "旧版基线", {"ready": True})
        engine.set_status(self.run_id, "completed", summary="已换皮", progress=100, artifacts=artifacts)
        old = await self.call(client, "get_run", run_id=self.run_id)
        self.old = next(item for item in old["delivery"]["items"] if item["path"].endswith(".zip"))
        return dict(target=old["control_target"], request_id="increment", revision_brief="保留广告位，优化包体",
                    model_provider="api-key", model_id="gpt-6.2-sol")

    async def test_revise_checks_receipts_and_keeps_history(self):
        async with self.client() as client:
            args = await self.complete_source(client)
            self.assertEqual(args["target"], {"kind": "run", "run_id": self.run_id, "attempt": 1})
            # 旧工单可能冻结了自动清广告策略，减包续做不能继承。
            run_store.update(engine.run_key(self.run_id), {"ad_policy": "placeholders-v1"})
            (self.game / "index.html").write_text("已换皮并压缩")
            with patch.object(engine, "start_worker") as worker:
                current = await self.call(client, "resume_task", **args)
                replay = await self.call(client, "resume_task", **args)
                self.assertTrue(replay["replayed"])
                worker.assert_called_once()
                for params in (dict(args, revision_brief="不同任务"), dict(args, request_id="stale")):
                    denied = await client.call_tool("resume_task", params, raise_on_error=False)
                    self.assertTrue(denied.is_error)
            self.assertEqual((current["id"], current["stage"], current["attempt"]), (self.run_id, "code", 2))
            run = run_store.execution_run(engine.run_key(self.run_id))
            self.assertEqual(run["initial_snapshot"], engine.snapshot(self.game))
            self.assertEqual([e["type"] for e in run["events"]], ["resumed"])
            self.assertFalse(run["auto_publish"])
            self.assertIsNone(run.get("ad_policy"))
            self.assertNotIn(GAME_ADS, run["skill_paths"])
            self.assertEqual(run["checkpoint_thread_id"], self.run_id + ":revision:1")
            self.assertEqual(engine.artifact_file(self.run_id, self.old["id"]).read_bytes(), b"original")
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
            self.assertEqual(self.project["stages"], engine.load("projects", self.project["id"])["stages"])
            (self.game / "releases/modified-project.zip").write_bytes(b"next")
            updated = engine.collect_artifacts(self.run_id, self.game, run["initial_snapshot"])
            engine.set_status(self.run_id, "completed", artifacts=updated)
            passed = await self.call(client, "get_run", run_id=self.run_id, include_details=True)
            self.assertNotIn("import_baseline", passed)
            self.assertEqual(passed["revision_history"][0]["items"][0]["id"], self.old["id"])
            self.assertNotIn(self.old["id"], [item["id"] for item in passed["delivery"]["items"]])
            await self.call(client, "query_artifacts", run_id=self.run_id, artifact_id=self.old["id"])
            self.assertEqual(engine.artifact_file(self.run_id, self.old["id"]).read_bytes(), b"original")

    async def test_ad_requirement_in_next_version_does_not_change_first_request(self):
        """分版交付共用冻结资料，后续版本的广告动作不能进入当前目标。"""
        async with self.client() as client:
            await self.complete_source(client)
            versions = [{"name": "R1", "request": "新增排行榜"},
                        {"name": "R2", "request": "调整结算页", "requirements": ["移除插屏广告"]}]
            with patch.object(engine, "start_worker"):
                result = await self.call(client, "start_standalone_task", project_id=self.project["id"],
                                         request_id="versions", stage="code", prompt="按版本依次开发",
                                         execution={"milestones": versions})
            run = engine.load("runs", result["id"])
            self.assertNotIn("ad_policy", run)
            self.assertIn(GAME_ADS, run["skill_paths"])
            self.assertNotIn("移除插屏广告", milestones.current_request(run))
            self.assertIn("移除插屏广告", milestones.current_request(dict(run, milestone_index=1)))

    async def test_natural_maintenance_resumes_once_and_does_not_fork_while_running(self):
        async with self.client() as client:
            args = await self.complete_source(client)
            project = await self.call(client, "get_project", project_id=self.project["id"])
            self.assertEqual([row["control_target"] for row in project["standalone_revisions"]], [args["target"]])
            request = dict(project_id=self.project["id"], request_id="maintenance",
                           prompt="这个项目清理广告并减包", model_provider="api-key", model_id="gpt-6.2-sol")
            route = dict(target="code", reason="增量优化", skill_paths=[], h5_maintenance=True)
            with patch.object(task_routing, "classify_task", return_value=route) as classify, \
                    patch.object(engine, "start_worker") as worker:
                for _ in range(2):
                    result = await self.call(client, "start_standalone_task", **request)
                    self.assertTrue(result["started"])
                    self.assertEqual((result["id"], result["attempt"]), (self.run_id, 2))
                classify.assert_awaited_once()
                replay = await client.call_tool("start_standalone_task", dict(request, prompt="别的需求"), raise_on_error=False)
                self.assertTrue(replay.is_error)
                waiting = await self.call(client, "start_standalone_task", **dict(request, request_id="while-running"))
                self.assertEqual((waiting["started"], waiting["status"]), (False, "needs_clarification"))
                worker.assert_called_once()
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
            run = engine.load("runs", self.run_id)
            self.assertEqual(run["prompt"], request["prompt"])
            self.assertIn(GAME_ADS, run["skill_paths"])
            self.assertNotIn("ad_policy", run)

    async def test_refuse_replaced_archive_and_implicit_resume(self):
        async with self.client() as client:
            args = await self.complete_source(client)
            async with self.client(self.restricted_token) as limited:
                denied = await limited.call_tool("resume_task", args, raise_on_error=False)
                self.assertTrue(denied.is_error)
            for brief in ("", "  ", None):
                denied = await client.call_tool("resume_task", dict(args, revision_brief=brief), raise_on_error=False)
                self.assertTrue(denied.is_error)
            engine.artifact_file(self.run_id, self.old["id"]).write_bytes(b"other")
            denied = await client.call_tool("resume_task", args, raise_on_error=False)
            self.assertTrue(denied.is_error)
            self.assertEqual(engine.load("runs", self.run_id)["attempt"], 1)

    async def test_worker_uses_new_code_evidence_and_archives_both_packages(self):
        """模拟开发模型，静态副本自动完成构建、归档和下载，无需命令行或浏览器测试。"""
        async def model(run, project, *, workspace, tools, resume, **kwargs):
            self.assertEqual(workspace, self.game)
            self.assertFalse(resume)
            self.assertEqual((run["provider"], run["model"]), ("api-key", "gpt-6.2-sol"))
            self.assertEqual(run["prompt"], args["revision_brief"])
            available = {t.name: t for t in tools}
            self.assertIn("optimize_game_assets", available)
            self.assertNotIn("generate_art_image", available)
            for path in run["skill_paths"]:
                await available["read_skill"].ainvoke({"path": path})
            (workspace / "index.html").write_text("<h1>沿用换皮并更新入口</h1>")
            await available["optimize_game_assets"].ainvoke({"runtime_images": []})
            (workspace / "workflow").mkdir(exist_ok=True)
            (workspace / "workflow/code.md").write_text("完成增量修改")
            return "完成增量修改"

        async with self.client() as client:
            args = await self.complete_source(client)
            with patch.object(engine, "execute_run", self.real_execute), \
                    patch.object(model_runtime, "inspect_runtime", return_value={"available": True}), \
                    patch.object(agent_runner, "run_agent", side_effect=model), \
                    patch.object(import_runtime, "execute", side_effect=AssertionError("静态网页不应执行命令")):
                await self.call(client, "resume_task", **args)
                await engine.runs.wait_for_run(self.run_id)
            current = await self.call(client, "get_run", run_id=self.run_id)
            self.assertEqual(current["status"], "completed", engine.load("runs", self.run_id).get("error"))
            items = current["delivery"]["items"]
            self.assertEqual([a["name"] for a in items[:2]], ["game-h5.zip", "modified-project.zip"])
            for item in items[:2]:
                with zipfile.ZipFile(engine.artifact_file(self.run_id, item["id"])) as archive:
                    self.assertIn("更新入口", archive.read("index.html").decode())
            self.assertEqual(engine.artifact_file(self.run_id, self.old["id"]).read_bytes(), b"original")
            current_run = run_store.execution_run(engine.run_key(self.run_id))
            checks = [e["data"]["command"] for e in current_run["events"] if e["type"] == "validation_completed"]
            self.assertEqual(checks, ["import:build"])
            # 再次续做只继承本任务工具登记的清单摘要，不得复用上次浏览器和验收结果。
            signed = next(e["data"]["sha256"] for e in current_run["events"] if e["type"] == "package_plan_saved")
            with patch.object(engine, "start_worker"):
                await self.call(client, "resume_task", **dict(args, target=current["control_target"],
                                                             request_id="increment-again"))
            following = run_store.execution_run(engine.run_key(self.run_id))
            self.assertEqual(following["package_plan_sha256"], signed)
            self.assertEqual(following["attempt"], 3)
            self.assertEqual(len(following["revision_history"]), 2)
            self.assertEqual([e["type"] for e in following["events"]], ["resumed"])
