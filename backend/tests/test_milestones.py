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
from app.services.workflow import engine, execution_plan, project_imports, task_routing
from app.services.workflow.execution_budget import GraphStalled
from app.services.workflow.execution_plan import ExecutionOptions
from app.services.workflow.skill_routing import ITERATION
from tests import test_mcp
from tests.test_project_imports import archive_bytes, chunks
from tests.game_task_helpers import route_to, submit_and_wait


class ScopeTests(unittest.TestCase):
    def test_semantic_versions_and_explicit_scope(self):
        # 版本范围由意图模型解析，计划层只消费结构化结果，不能被历史简报里的关键词影响。
        labels = ["R1.1", "R2", "R3", "R4", "R5", "R6"]
        for request, route, expected in [
            ("请开发 R1.1–R6，不做测试", {"verification":"none", "versions":labels}, ["none"] * 6),
            ("先做 R1.1，再按计划推进到 R6，只测试最终版", {"final_tests_only":True, "versions":labels},
             ["none"] * 5 + ["basic"]),
            ("只做 R1，R2-R6 以后再开发", {"versions":[]}, []),
        ]:
            run = {"stage":"code", "prompt":request, "task_route":route, "execution_mode":"standalone"}
            execution_plan.configure(run, {"brief":"以前的简报：不验证，不测试"}, None)
            self.assertEqual([item["verification"] for item in run.get("milestones", [])], expected)
            self.assertEqual([item["name"] for item in run.get("milestones", [])], route["versions"])
        run = {"stage":"code", "task_route":{"verification":"none", "versions":labels}, "execution_mode":"standalone"}
        execution_plan.configure(run, {}, {"verification":"basic", "milestones":[]})
        self.assertNotIn("milestones", run)
        self.assertEqual(run["verification"], "basic")

    def test_invalid_scope_cannot_weaken_release(self):
        with self.assertRaises(ValueError):
            execution_plan.configure({"execution_mode": "workflow", "stage": "code"}, {}, {"verification": "none"})
        with self.assertRaises(ValueError):
            ExecutionOptions(milestones=[{"name": name, "request": "任务"} for name in ("R1", "r1")])
        with self.assertRaises(ValueError):
            ExecutionOptions(baseline_path="../旧基线.md")
        with self.assertRaises(ValueError):
            task_routing.TaskIntent(target="code", reason="逐版", versions=[f"R{i}" for i in range(1, 14)])


class MilestoneTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def test_web_form_starts_once_and_keeps_the_plan(self):
        app = FastAPI()
        app.include_router(router, prefix="/api")
        app.state.task_intake = self.app.state.task_intake

        @app.middleware("http")
        async def fixture_identity(request, call_next):
            request.state.user = {"username":"demo"}
            return await call_next(request)

        payload = {"prompt":"改玩法并换皮", "request_id":"web-milestones", "framework_id":"canvas-web",
                   "project_id":self.project["id"], "execution":{
                       "milestones":[{"name":"R1", "request":"换皮"}, {"name":"R2", "request":"新增奖励关"}],
                       "verification":"none"}}
        with route_to("code", art_request="换皮") as classifier:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                response = await client.post("/api/workflow/tasks", json=payload)
                self.assertEqual(response.status_code, 202, response.text[:500])
                task = response.json()
                repeated = await client.post("/api/workflow/tasks", json=payload)
                self.assertEqual(task["task_id"], repeated.json()["task_id"])
                async with asyncio.timeout(10):
                    while not task.get("run_id") and task["status"] in {"queued", "running"}:
                        await asyncio.sleep(0.02)
                        task = (await client.get("/api/workflow/tasks/" + task["task_id"])).json()
                self.assertIn("run_id", task, task)
                run = engine.load("runs", task["run_id"])
                self.assertEqual(run["task_id"], task["task_id"])
                self.assertEqual(run["prompt"], payload["prompt"])
                self.assertTrue(run["include_art"])
                self.assertEqual([v["verification"] for v in run["milestones"]], ["none", "none"])
                self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
                self.assertEqual(classifier.await_count, 1)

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
            for changed in (True, False):
                if changed:
                    (original / "index.html").write_text("<title>Unreviewed</title>")
                started = engine.start_run(project["id"], "code", "修改标题", execution_mode="standalone",
                                           execution=options, skill_mode="manual")
                await engine.WORKERS[started["id"]]
                run = engine.load("runs", started["id"])
                if changed:
                    self.assertEqual(run["status"], "failed")
                    self.assertIn("指纹不一致", run["error"])
                    self.assertEqual(len(prompts), 0)
                    (original / "index.html").write_text("<title>Original</title>")
                    continue
                self.assertEqual(run["status"], "completed", run["error"])
                self.assertIn(options["baseline_path"], prompts[0])
                self.assertEqual(run["verification"], "none")
                item = next(it for it in run["artifacts"] if it["path"] == "releases/modified-project.zip")
                with ZipFile(engine.artifact_file(run["id"], item["id"])) as archive:
                    self.assertIn(b"New", archive.read("index.html"))
                    self.assertEqual(archive.read("docs/checked.md").decode(), "版本清单")
                self.assertIn("Original", (original / "index.html").read_text())

    async def test_mcp_automatic_code_and_scope_replay(self):
        arguments = dict(project_id=self.project["id"], request_id="solo-natural",
                         prompt="改游戏玩法并换皮，不用验证测试")
        with route_to("code", art_request="换皮", verification="none") as classifier:
            async with self.client() as client:
                from tests.game_task_helpers import wait_for_dispatch
                start = await self.call(client, "submit_task", **arguments)
                task = await wait_for_dispatch(self, client, start)
                self.assertIn("run_id", task, task)
                result = await self.call(client, "get_run", run_id=task["run_id"])
                self.assertEqual((result["stage"], result["verification"], result["acceptance"]),
                                 ("code", "none", "unverified"))
                self.assertTrue(engine.load("runs", result["id"])["include_art"])
                found = await self.call(client, "submit_task", **arguments)
                self.assertEqual(found["run_id"], result["id"])
                error = await client.call_tool("submit_task", {**arguments, "execution":{
                    "verification":"basic"}}, raise_on_error=False)
                self.assertTrue(error.is_error)
                self.assertEqual(classifier.await_count, 1)

    async def test_real_graph_preserves_first_delivery_across_interruption(self):
        # 第一版只写实际代码。第二版修改后打断，恢复时模拟旧检查点仍提交一条非必需的证据。
        calls = []
        versions = [{"name": "R1", "request": "初始关卡"},
                    {"name": "R2", "request": "丰富关卡", "requirements": ["地图", "计分"]}]

        async def scripted(model, messages, **kwargs):
            index = len(calls)
            calls.append(messages)
            if index == 0:
                operations = [("write_file", {"file_path":"/game.js", "content":"let level=1;"}),
                              ("write_file", {"file_path":"/index.html",
                                              "content":"<h1>Level</h1><script src='game.js'></script>"})]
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
                started = await submit_and_wait(self, client, model_provider="codex-login", **args)
                self.assertIn("run_id", started, started)
                run_id = started["run_id"]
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
                for number, version in enumerate(final["milestones"], 1):
                    with ZipFile(engine.artifact_file(run_id, version["artifact_id"])) as archive:
                        self.assertEqual(set(archive.namelist()), {"game.js", "index.html"})
                        self.assertIn(f"level={number}", archive.read("game.js").decode())
                    receipt = await self.call(client, "query_artifacts", run_id=run_id, artifact_id=version["artifact_id"])
                    self.assertIn("download_url", json.dumps(receipt))
                self.assertFalse((self.root / "games/demo/game.js").exists())
                self.assertEqual(len(calls), 5, "旧提交工具成功后直接完成，恢复不重做第一版")
                self.assertNotIn("let level=1;", str(calls[2]))
                self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
