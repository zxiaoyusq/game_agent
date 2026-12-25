"""通过 MCP、真实 DeepAgents 图和隔离工作区验证分版交接，不访问付费模型。"""

import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch
from zipfile import ZipFile

from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.routes.workflow import router
from app.services.workflow import engine, execution_plan, game_sources, pipeline, project_imports, task_routing
from app.services.workflow.execution_budget import GraphStalled
from app.services.workflow.execution_plan import ExecutionOptions, requested_milestones, requested_verification
from app.services.workflow.skill_routing import ITERATION
from tests import test_mcp, test_workflow_pipeline
from tests.test_project_imports import archive_bytes, chunks
from tests.test_workflow_pipeline import simple_plan


class ScopeTests(unittest.TestCase):
    def test_language_keeps_explicit_boundaries(self):
        for value in ["请开发 R1.1–R6 不做测试", "先做 R1.1，再按计划推进到 R6。"]:
            self.assertEqual([v["name"] for v in requested_milestones(value)], ["R1.1", "R2", "R3", "R4", "R5", "R6"])
        for value in ["只做 R1，R2-R6 以后再开发", "评估开发 R1-R6", "开发 R1 到 R3 是否可行？"]:
            self.assertEqual(requested_milestones(value), [])
        for value in ["不测试", "不用验证测试", "跳过测试", "不用测试并打包", "no tests", "No tests needed.",
                      "Skip all tests and deliver the ZIP"]:
            self.assertEqual(requested_verification(value), "none")
        for value in ["不要跳过测试", "可以不测试吗？", "不用测试广告，必须测试游戏", "不用测试 广告模块", "don't skip tests",
                      "skip tests for ads", "without testing the ads", "we must not skip tests", "Can we skip tests"]:
            self.assertEqual(requested_verification(value), "full")
        self.assertEqual(game_sources.link_work("改玩法并换皮，不用验证测试"), "code")
        self.assertEqual(game_sources.link_work("改玩法并换皮，不用测试 https://games.example/game/demo"), "code")
        self.assertIsNone(game_sources.link_work("改玩法并换皮，不用验证测试吗？"))

    def test_invalid_scope_cannot_weaken_release(self):
        with self.assertRaises(ValueError):
            execution_plan.configure({"execution_mode": "workflow", "stage": "code"}, {}, {"verification": "none"})
        with self.assertRaises(ValueError):
            ExecutionOptions(milestones=[{"name": name, "request": "任务"} for name in ("R1", "r1")])
        with self.assertRaises(ValueError):
            ExecutionOptions(baseline_path="../旧基线.md")
        with self.assertRaises(ValueError):
            requested_milestones("开发R1至R13")


class MilestoneTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def test_web_form_starts_once_and_keeps_the_plan(self):
        app = FastAPI()
        app.include_router(router, prefix="/api")
        plan = simple_plan(standalone_code=True, execution={
            "milestones": [{"name": "R1", "request": "换皮"}, {"name": "R2", "request": "新增奖励关"}],
            "verification": "none",
        })
        payload = {"name": "网页副本", "brief": {"idea": "改玩法"}, "request_id": "web-milestones",
                   "production_plan": plan, "start_immediately": True, "framework_id": "canvas-web"}
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post("/api/workflow/projects", json=payload)
            self.assertEqual(response.status_code, 201, response.text[:500])
            project = response.json()
            repeated = await client.post("/api/workflow/projects", json=payload)
            self.assertEqual(project["standalone_run"]["id"], repeated.json()["standalone_run"]["id"])
            run = engine.load("runs", project["standalone_run"]["id"])
            self.assertEqual(run["execution_mode"], "standalone")
            self.assertIn(plan["art_requirements"], run["prompt"])
            self.assertIn(plan["stages"]["code"]["prompt"], run["prompt"])
            self.assertTrue(run["include_art"])
            self.assertEqual([v["verification"] for v in run["milestones"]], ["none", "none"])
            self.assertEqual(len(engine.project_runs(project["id"])), 1)
            with self.assertRaisesRegex(ValueError, "独立编码"):
                pipeline.start_pipeline(project["id"])
            activity = (await client.get(f"/api/workflow/projects/{project['id']}/activity")).json()
            self.assertIn("milestones", json.dumps(activity))

    async def test_imported_baseline_and_untested_zip_are_bound_to_original(self):
        skill = engine.KNOWLEDGE_DIR / "skill/docs" / ITERATION
        skill.parent.mkdir(parents=True)
        skill.write_text("# 已有工程迭代\n保留原版功能。")
        data = archive_bytes({"demo/index.html": "<title>Original</title>", "demo/docs/checked.md": "版本清单"})
        upload = await project_imports.upload_project(self.root, "mcp:admin", "game.zip", "zip-1", chunks(data))
        project = engine.create_project("复用清单", "基于上传工程开发", None, [], request_scope="mcp:admin",
            source_import={"upload_id": upload["upload_id"], "project_root": "demo"})
        original = engine.resolve_workspace(project["workspace"])
        options = {"verification": "none", "baseline_path": "docs/checked.md"}
        prompts = []

        async def scripted(model, messages, **kwargs):
            prompts.append(messages[0].text)
            actions = [("read_skill", {"path": ITERATION}),
                       ("edit_file", {"file_path": "/index.html", "old_string": "Original", "new_string": "New"})]
            result = AIMessage(content="开发完成") if len(prompts) > 1 else AIMessage(content="", tool_calls=[
                {"id": f"call-{n}", "name": op, "args": params} for n, (op, params) in enumerate(actions)])
            return ChatResult(generations=[ChatGeneration(message=result)])

        with (patch.object(engine, "execute_run", self.real_execute),
              patch.object(engine, "inspect_runtime", AsyncMock(return_value={"available": True})),
              patch.object(engine.CodexChatModel, "_agenerate", scripted)):
            for changed in (False, True):
                if changed:
                    (original / "index.html").write_text("<title>Unreviewed</title>")
                started = engine.start_run(project["id"], "code", "修改标题", execution_mode="standalone",
                                           execution=options, skill_mode="manual")
                await engine.WORKERS[started["id"]]
                run = engine.load("runs", started["id"])
                if changed:
                    self.assertEqual(run["status"], "failed")
                    self.assertIn("指纹不一致", run["error"])
                    self.assertEqual(len(prompts), 2)
                    continue
                self.assertEqual(run["status"], "completed", run["error"])
                self.assertIn(options["baseline_path"], prompts[0])
                self.assertFalse(any(e["type"] == "validation_started" for e in run["events"]))
                item = next(it for it in run["artifacts"] if it["path"] == "releases/modified-project.zip")
                with ZipFile(engine.artifact_file(run["id"], item["id"])) as archive:
                    self.assertIn(b"New", archive.read("index.html"))
                    self.assertEqual(archive.read("docs/checked.md").decode(), "版本清单")
                self.assertIn("Original", (original / "index.html").read_text())

    async def test_mcp_automatic_code_and_scope_replay(self):
        arguments = dict(project_id=self.project["id"], request_id="solo-natural",
                         prompt="改游戏玩法并换皮，不用验证测试")
        with patch.object(task_routing, "classify_task", AsyncMock(side_effect=AssertionError("不应重复分派"))):
            async with self.client() as client:
                result = await self.call(client, "start_standalone_task", **arguments)
                self.assertEqual((result["stage"], result["verification"], result["acceptance"]),
                                 ("code", "none", "unverified"))
                self.assertTrue(engine.load("runs", result["id"])["include_art"])
                found = await self.call(client, "start_standalone_task", **arguments)
                self.assertEqual(found["id"], result["id"])
                error = await client.call_tool("start_standalone_task", {**arguments, "execution": {
                    "verification": "basic"}}, raise_on_error=False)
                self.assertTrue(error.is_error)

    async def test_real_graph_preserves_first_delivery_across_interruption(self):
        # 第一版只写实际代码。第二版修改后打断，恢复时模拟旧检查点仍提交一条非必需的证据。
        calls = []
        versions = [{"name": "R1", "request": "初始关卡"},
                    {"name": "R2", "request": "丰富关卡", "requirements": ["地图", "计分"]}]

        async def scripted(model, messages, **kwargs):
            index = len(calls)
            calls.append(messages)
            if index == 0:
                operations = [("write_file", {"file_path": "/game.js", "content": "let level=1;"})]
            elif index == 2:
                operations = [("edit_file", {"file_path": "/game.js", "old_string": "let level=1;",
                                             "new_string": "let level=2,score=0;"})]
            elif index == 3:
                raise GraphStalled("模拟第二版运行中断")
            elif index == 4:
                operations = [("submit_milestone", {"evidence": [
                    {"item": 1, "path": "game.js", "result": "已添加地图"}]})]
            else:
                operations = []
            result = AIMessage(content="" if operations else "任务已完成", tool_calls=[
                {"id": f"call-{index}-{n}", "name": op, "args": params} for n, (op, params) in enumerate(operations)])
            return ChatResult(generations=[ChatGeneration(message=result)])

        args = dict(project_id=self.project["id"], prompt="分版完成，不测试", request_id="flow-versions",
                    execution={"verification": "none", "milestones": versions})
        with (patch.object(engine, "execute_run", self.real_execute),
              patch.object(engine, "inspect_runtime", AsyncMock(return_value={"available": True})),
              patch.object(engine.CodexChatModel, "_agenerate", scripted)):
            async with self.client() as client:
                started = await self.call(client, "start_standalone_task", **args)
                run_id = started["id"]
                if worker := engine.WORKERS.get(run_id):
                    await asyncio.wait_for(asyncio.shield(worker), timeout=40)
                actual = engine.load("runs", run_id)
                view = await self.call(client, "get_run", run_id=run_id, after_event=0)
                self.assertEqual(view["delivery_state"], "partial", (view.get("error"), len(calls),
                    [e["message"] for e in actual["events"][-8:]]))
                self.assertEqual(view["milestone_progress"], {"completed": 1, "total": 2, "current": "R2"})
                self.assertEqual(view["status"], "interrupted")
                self.assertIn("模拟第二版运行中断", view["error"])
                first = view["milestones"][0]["artifact_id"]
                result = await self.call(client, "resume_task", target=view["control_target"], request_id="flow-resume")
                self.assertEqual(result["id"], run_id)
                if worker := engine.WORKERS.get(run_id):
                    await asyncio.wait_for(asyncio.shield(worker), timeout=40)
                final = await self.call(client, "get_run", run_id=run_id, include_details=True)
                self.assertEqual(final["status"], "completed", (final.get("error"), len(calls)))
                self.assertEqual(final["delivery_state"], "complete")
                self.assertEqual(final["milestones"][0]["artifact_id"], first)
                self.assertEqual(final["acceptance"], "unverified")
                self.assertEqual([(r["name"], len(r["evidence"])) for r in final["milestone_receipts"]], [("R2", 1)])
                self.assertFalse(any(e["type"] == "validation_started" for e in engine.load("runs", run_id)["events"]))
                for number, version in enumerate(final["milestones"], 1):
                    with ZipFile(engine.artifact_file(run_id, version["artifact_id"])) as archive:
                        self.assertEqual(archive.namelist(), ["game.js"])
                        self.assertIn(f"level={number}", archive.read("game.js").decode())
                    receipt = await self.call(client, "query_artifacts", run_id=run_id, artifact_id=version["artifact_id"])
                    self.assertIn("download_url", json.dumps(receipt))
                self.assertFalse((self.root / "games/demo/game.js").exists())
                self.assertEqual(len(calls), 5, "旧提交工具成功后直接完成，恢复不重做第一版")
                self.assertNotIn("let level=1;", str(calls[2]))
                self.assertEqual(len(engine.project_runs(self.project["id"])), 1)


class PipelineMilestoneTests(unittest.IsolatedAsyncioTestCase):
    """模型替身只负责发出工具调用，四阶段调度、文件、构建与验收均沿用真实实现。"""
    asyncSetUp = test_workflow_pipeline.PipelineTests.asyncSetUp
    asyncTearDown = test_workflow_pipeline.PipelineTests.asyncTearDown
    wait_pipeline = test_workflow_pipeline.PipelineTests.wait_pipeline
    prepare_fixture = test_workflow_pipeline.PipelineTests.prepare_fixture

    async def test_old_full_versions_build_without_required_qa_or_evidence(self):
        await self._run_versions("full", ["basic", "basic"])

    async def test_explicit_intermediate_waiver_only_builds_the_final_version(self):
        await self._run_versions("none", ["none", "basic"])

    async def _run_versions(self, intermediate, expected):
        versions = [{"name": "R1", "request": "第一版地图"}, {"name": "R2", "request": "增加关卡"}]
        plan = simple_plan(execution={"milestones": versions, "verification": "full",
                                      "intermediate_verification": intermediate})
        self.project = engine.create_project("正式版本", "完成计划", None, [], production_plan=plan)
        self.prepare_fixture()
        other_stages = test_workflow_pipeline.PipelineTests.scripted_model(self, ask=False)

        async def scripted(model, messages, **kwargs):
            context = next(json.loads(item.content) for item in messages if item.type == "human")
            self.assertNotEqual(context["stage"], "test")
            if context["stage"] != "code":
                return await other_stages(model, messages, **kwargs)
            first = '"本次版本": "R1"' in context["request"]
            version = 1 if first else 2
            count = sum(item.type == "tool" for item in messages)
            if not count:
                actions = [("write_file", {"file_path": f"/map-{version}.js", "content": f"export default {version};"})]
            elif count == 1 and not first:
                # 最后一版显式构建。第一版不发命令，用于核对工厂只补做必要的构建。
                actions = [("run_validation", {"command": "npm run build"})]
            else:
                actions = []
            result = AIMessage(content="" if actions else "结束", tool_calls=[
                {"id": f"map-{version}-{count}-{i}", "name": op, "args": args}
                for i, (op, args) in enumerate(actions)])
            return ChatResult(generations=[ChatGeneration(message=result)])

        with patch.object(engine.CodexChatModel, "_agenerate", scripted):
            pipeline.start_pipeline(self.project["id"])
            project = await self.wait_pipeline()
        self.assertEqual(project["pipeline"]["status"], "completed", project["pipeline"].get("error"))
        code = engine.load("runs", project["stages"][2]["run_id"])
        self.assertEqual(code["milestone_index"], 2)
        self.assertEqual([v["verification"] for v in code["milestones"]], expected)
        self.assertTrue(all(v["status"] == "completed" and v["evidence_count"] == 0 for v in code["milestones"]))
        self.assertFalse(any(e["type"] == "milestone_submitted" for e in code["events"]))
        delivery = engine.load("runs", project["stages"][3]["run_id"])
        test_workflow_pipeline.assert_automatic_delivery(self, code, delivery, expected.count("basic"))
        validations = [e for e in code["events"] if e["type"] == "validation_completed"]
        self.assertEqual(sum(e["seq"] > code["milestone_start_seq"] for e in validations), 1)
        self.assertEqual(project["stages"][3]["status"], "completed")
        self.assertNotIn("publication", project)

