"""通过真实 MCP 请求验证自然语言入口、可读技能快照与慢模型重试。"""

import asyncio
import hashlib
import json
import unittest
from unittest.mock import AsyncMock, patch
from zipfile import ZipFile

import httpx
from langchain_core.messages import AIMessage

from app.services.workflow import engine, model_runtime, production_tools, skill_routing, task_routing
from tests import test_mcp
from tests.game_task_helpers import submit_and_wait, wait_for_dispatch


class UnifiedTaskTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def test_discovery_and_all_stages_with_a_new_catalog_skill(self):
        # 安装不在阶段硬编码规则里的专项 Skill，验证模型选择可实际进入运行快照。
        path = "studio-accessibility/SKILL.md"
        entry = engine.KNOWLEDGE_DIR / "skill/docs" / path
        entry.parent.mkdir(parents=True)
        entry.write_text("---\nname: studio-accessibility\ndescription: 游戏可访问性专项\n---\n阅读输入并检查对比度。")
        project = engine.load("projects", self.project["id"])
        project.update(model_provider="api-key", model_id="claude-opus-5-5", pipeline={"status": "failed"})
        engine.save("projects", project)
        prompts = {example: stage for stage, example in task_routing.STAGE_EXAMPLES.items()}

        async def classify(messages):
            context = json.loads(messages[-1][1])
            self.assertNotIn("skills", context)
            self.assertNotIn("阅读输入并检查对比度", messages[-1][1])
            # 约束只依赖名称和元数据，新技能无需在模型里程碑或路由表中注册。
            args = {"target": prompts[context["request"]], "reason": "按用户要的交付件分派",
                    "categories":["development"]}
            return AIMessage(content="", tool_calls=[{"id":"decision", "name":"TaskIntent", "args":args}])

        with patch.object(model_runtime, "create_api_model") as create_model:
            binding = create_model.return_value.bind_tools
            binding.return_value.ainvoke = AsyncMock(side_effect=classify)
            async with self.client() as client:
                tools = {tool.name: tool for tool in await client.list_tools()}
                schema = tools["submit_task"].input_schema
                self.assertEqual(set(schema["required"]), {"request_id", "prompt"})
                self.assertNotIn("execution_mode", schema["properties"])
                self.assertTrue({"stage", "skill_paths", "references"} <= set(schema["properties"]))
                self.assertTrue({"start_pipeline", "start_standalone_task", "create_project"}.isdisjoint(tools))
                for prompt, stage in prompts.items():
                    result = await self.call(client, "submit_task", project_id=project["id"], prompt=prompt,
                                             request_id="independent-" + stage, model_id="claude-opus-5-5")
                    task = await wait_for_dispatch(self, client, result)
                    self.assertTrue(task["started"], task)
                    self.assertEqual(task["stage"], stage)
                    self.assertEqual(task["understanding"], "按用户要的交付件分派")
                    run = engine.load("runs", task["run_id"])
                    self.assertEqual(run["skill_paths"], [])
                    self.assertEqual(run["skill_selection"]["recommended_paths"], [path])
                    self.assertEqual(run["skill_snapshot"], [])
                    self.assertEqual(run["model"], "claude-opus-5-5")
            self.assertEqual(create_model.call_count, 4)
            create_model.assert_called_with("claude-opus-5-5")
            binding.assert_called_with([task_routing.TaskIntent])

    async def test_combined_art_and_code_scope_matches_the_tools_and_replays(self):
        prompt = "新增关卡，把所有角色和场景重绘成水墨风格，不用测试"
        args = dict(project_id=self.project["id"], prompt=prompt, request_id="bundle")
        async with self.client() as client:
            result = await submit_and_wait(self, client, intent={"art_request":"水墨风格", "verification":"none",
                                                                   "goals":["新增关卡", "换皮"]}, **args)
            self.assertEqual(result["goals"], ["新增关卡", "换皮"])
            run = engine.load("runs", result["run_id"])
            self.assertTrue(run["include_art"])
            self.assertEqual(run["verification"], "none")
            self.assertTrue(production_tools.has_art_work(run))
            self.assertFalse(run["auto_publish"])
            with patch.object(task_routing, "classify_task", side_effect=AssertionError("禁止重新分派")):
                found = await self.call(client, "submit_task", **args)
            self.assertEqual(found["run_id"], result["run_id"])

    async def test_art_permissions_include_explicit_restrictions_without_manual_selection(self):
        for index, (prompt, intent, allowed) in enumerate([
            ("把主角换成熊猫", {}, True),
            ("主角只用我上传的熊猫图", {"assets":[{"object":"主角", "source":"upload"}]}, False),
            ("主角重新生成，背景用附件，UI 不动", {"assets":[
                {"object":"主角", "source":"generate"}, {"object":"背景", "source":"upload"},
                {"object":"UI", "source":"preserve"}]}, True),
            ("改玩法，禁止生图", {"image_generation":False}, False),
        ]):
            async with self.client() as client:
                result = await submit_and_wait(self, client, prompt=prompt, project_id=self.project["id"],
                                               request_id=f"scope-{index}", intent=intent)
                run = engine.load("runs", result["run_id"])
                tools = {tool.name for tool in production_tools.create_production_tools(self.root, run, lambda *args:None)}
                self.assertIn("process_art_image", tools)
                self.assertEqual("generate_art_image" in tools, allowed)

    async def test_explicit_choices_and_exclusions_are_not_defaults(self):
        entry = engine.KNOWLEDGE_DIR / "skill/docs" / skill_routing.ART
        entry.parent.mkdir(parents=True)
        entry.write_text("# 美术专项")
        async with self.client() as client:
            args = dict(project_id=self.project["id"], prompt="画熊猫图", request_id="specific",
                        skill_paths=[skill_routing.ART], stage="art", skill_mode="manual", image_budget=2)
            task = await submit_and_wait(self, client, target="art", **args)
            run = engine.load("runs", task["run_id"])
            self.assertEqual(run["skill_paths"], [skill_routing.ART])
            self.assertFalse(run["discover_skills"])
            self.assertEqual(run["image_budget"], 2)
            conflict = await client.call_tool("submit_task", {**args, "excluded_skill_paths":[skill_routing.ART]},
                                              raise_on_error=False)
            self.assertTrue(conflict.is_error)
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)

    async def test_h5_delivery_identical_with_and_without_event_history(self):
        """普通查询只读封面，独立和全流程同样要能获取运行包和真实回执。"""
        names = ["game-h5.zip", "modified-project.zip", "delivery.json", "package-report.json"]
        artifacts = [{"id": str(i), "path": "releases/" + name, "name": name} for i, name in enumerate(names)]
        async with self.client() as client:
            for mode, stage in (("standalone", "code"), ("workflow", "test")):
                run_id = "h5-" + mode
                now = engine.now()
                engine.save("runs", {
                    "id": run_id, "project_id": self.project["id"], "stage": stage, "status": "completed",
                    "execution_mode": mode, "package_policy": "h5-v1", "progress": 100, "events": [],
                    "created_at": now, "updated_at": now, "artifacts": artifacts[1:] + artifacts[:1],
                })
                summary = await self.call(client, "get_run", run_id=run_id)
                details = await self.call(client, "get_run", run_id=run_id, include_details=True)
                self.assertEqual(summary["delivery"], details["delivery"])
                self.assertEqual(summary["delivery"]["verification"], "import:check")
                if mode == "standalone":
                    self.assertTrue(summary["delivery"]["play_url"].endswith(f"/api/workflow/runs/{run_id}/play"))
                else:
                    self.assertNotIn("play_url", summary["delivery"])
                self.assertEqual([i["name"] for i in summary["delivery"]["items"]], names)

    async def test_h5_build_only_delivery_matches_receipt_for_summary_and_details(self):
        """独立开发和流水线都只记录构建，美术预览保留原标记。"""
        now = engine.now()
        async with self.client() as client:
            for mode, stage, expected in (("standalone", "code", "build_only"),
                                          ("workflow", "test", "build_only"),
                                          ("standalone", "art", "art-preview")):
                run_id = "basic-h5-" + stage
                engine.save("runs", {
                    "id": run_id, "project_id": self.project["id"], "stage": stage, "status": "completed",
                    "execution_mode": mode, "pipeline_id": "pipeline" if mode == "workflow" else None,
                    "verification": "basic", "run_only": stage != "art", "package_policy": "h5-v1",
                    "created_at": now, "updated_at": now, "events": [],
                    "artifacts": [{"id": "h5", "path": "releases/game-h5.zip", "name": "game-h5.zip"}],
                })
                for details in (False, True):
                    result = await self.call(client, "get_run", run_id=run_id, include_details=details)
                    self.assertEqual(result["delivery"]["verification"], expected)
                    if stage != "art":
                        self.assertEqual(result["verification"], "basic")
                        self.assertEqual(result["acceptance"], expected)

    async def test_completed_delivery_prioritizes_final_files_and_protects_downloads(self):
        args = {"project_id": self.project["id"], "prompt": "绘制熊猫主角图", "request_id": "art-delivery"}
        async with self.client() as client:
            run = await submit_and_wait(self, client, target="art", **args)
            run_id = run["run_id"]
            self.assertNotIn("delivery", run)

            # 模拟独立副本生成的交付件。预览没有成为最终素材，仍应保留在完整目录中。
            workspace = self.root / "art-output"
            (workspace / "evidence").mkdir(parents=True)
            for number in range(8):
                (workspace / "evidence" / f"check-{number}.txt").write_text("测试通过", encoding="utf-8")
            engine.publish_generated_preview(run_id, "assets/draft.png", b"draft")
            (workspace / "workflow").mkdir()
            (workspace / "workflow/art.md").write_text("换皮完成", encoding="utf-8")
            (workspace / "workflow/art-manifest.json").write_text('{"assets":[]}', encoding="utf-8")
            (workspace / "releases").mkdir()
            for name in ("assets.zip", "modified-project.zip"):
                with ZipFile(workspace / "releases" / name, "w") as archive:
                    archive.writestr("index.html", "<title>游戏</title>")
            artifacts = engine.collect_artifacts(run_id, workspace, {})
            engine.set_status(run_id, "completed", artifacts=artifacts)

            completed = await self.call(client, "get_run", run_id=run_id)
            delivery = completed["delivery"]
            self.assertEqual(delivery["method"], "GET")
            self.assertIs(delivery["has_more"], True)
            items = delivery["items"]
            self.assertEqual(len(items), 8)
            paths = [item["path"] for item in items]
            self.assertEqual(paths[:2], ["releases/modified-project.zip", "releases/assets.zip"])
            self.assertCountEqual(paths[2:4], ["workflow/art.md", "workflow/art-manifest.json"])
            self.assertNotIn("assets/draft.png", paths)

            # 快捷交付与全目录对相同文件给出相同的身份、哈希和带鉴权下载地址。
            catalog = await self.call(client, "query_artifacts", run_id=run_id)
            by_path = {item["path"]: item for item in catalog["items"]}
            self.assertEqual(len(by_path), 13)
            self.assertIs(by_path["assets/draft.png"]["preview"], True)
            self.assertEqual(items, [by_path[path] for path in paths])
            saved = await self.call(client, "submit_task", **args)
            replay = await self.call(client, "get_run", run_id=saved["run_id"])
            self.assertEqual((replay["id"], replay["status"], replay["delivery"]), (run_id, "completed", delivery))

        async with self.client(self.restricted_token) as limited:
            denied = await limited.call_tool("get_run", {"run_id": run_id}, raise_on_error=False)
            self.assertTrue(denied.is_error)
            self.assertIn("无权访问该项目", denied.content[0].text)

        # 直接跟随工具发放的地址，不在测试中自行拼接。下载必须再次验证项目权限。
        primary = items[0]
        self.assertIn("Bearer", primary["authentication"])
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)) as http:
            url = primary["download_url"]
            self.assertEqual((await http.get(url)).status_code, 401)
            denied = await http.get(url, headers={"Authorization": f"Bearer {self.restricted_token}"})
            self.assertEqual(denied.status_code, 403)
            download = await http.get(url, headers={"Authorization": f"Bearer {self.token}"})
            self.assertEqual(download.status_code, 200)
            self.assertEqual(download.content, (workspace / primary["path"]).read_bytes())
            self.assertEqual(len(download.content), primary["size"])
            self.assertEqual(hashlib.sha256(download.content).hexdigest(), primary["sha256"])

    async def test_natural_request_replay_returns_newly_completed_delivery(self):
        args = {"project_id": self.project["id"], "prompt": "只出一份策划案", "request_id": "design-delivery"}
        route = {"target": "prototype", "reason": "交付策划案", "skill_paths": []}
        with patch.object(task_routing, "classify_task", new_callable=AsyncMock, return_value=route) as classify:
            async with self.client() as client:
                saved = await self.call(client, "submit_task", **args)
                task = await wait_for_dispatch(self, client, saved)
                run = await self.call(client, "get_run", run_id=task["run_id"])
                self.assertNotIn("delivery", run)
            # 首次连接关闭后才出现最终报告，重连必须从原运行取得最新交付。
            workspace = self.root / "design-output"
            report = workspace / "workflow/prototype.md"
            report.parent.mkdir(parents=True)
            report.write_text("策划案", encoding="utf-8")
            engine.set_status(run["id"], "completed", artifacts=engine.collect_artifacts(run["id"], workspace, {}))
            async with self.client() as client:
                saved = await self.call(client, "submit_task", **args)
                replay = await self.call(client, "get_run", run_id=saved["run_id"])
                self.assertEqual((replay["id"], replay["status"]), (run["id"], "completed"))
                catalog = await self.call(client, "query_artifacts", run_id=run["id"])
                self.assertEqual([item["path"] for item in catalog["items"]], ["workflow/prototype.md"])
                self.assertEqual(replay["delivery"], {"method": "GET", "items": catalog["items"], "has_more": False})
            classify.assert_awaited_once()
        self.assertEqual(len(engine.project_runs(self.project["id"])), 1)

    async def test_slow_routing_reconnect_and_idempotent_dispatch(self):
        entered, release = asyncio.Event(), asyncio.Event()

        async def decide(project, prompt, selection):
            entered.set()
            await asyncio.wait_for(release.wait(), 8)
            return {"target":"prototype", "reason":"仅做策划", "skill_paths":[]}

        args = {"project_id":self.project["id"], "prompt":"给一份策划案", "request_id":"slow-intent"}
        with patch.object(task_routing, "classify_task", side_effect=decide) as classify:
            async with self.client() as client:
                result = await self.call(client, "submit_task", **args)
                self.assertFalse(result["started"])
                self.assertIn("task_id", result)
                await asyncio.wait_for(entered.wait(), 5)
            async with self.client(self.restricted_token) as limited:
                denied = await limited.call_tool("get_task", {"task_id":result["task_id"]}, raise_on_error=False)
                self.assertTrue(denied.is_error)
            async with self.client() as client:
                repeated = await self.call(client, "submit_task", **args)
                self.assertEqual(result["task_id"], repeated["task_id"])
                self.assertEqual(repeated["phase"], "understanding")
                release.set()
                final = await wait_for_dispatch(self, client, result)
                self.assertTrue(final["started"], final)
                self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
            classify.assert_awaited_once()

    async def test_cancel_before_model_result_cannot_launch_a_run(self):
        entered, release = asyncio.Event(), asyncio.Event()

        async def decide(project, prompt, selection):
            entered.set()
            await asyncio.wait_for(release.wait(), 8)
            return {"target":"code", "reason":"改玩法", "skill_paths":[]}

        with patch.object(task_routing, "classify_task", side_effect=decide):
            async with self.client() as client:
                result = await self.call(client, "submit_task", project_id=self.project["id"],
                                         request_id="cancel-intent", prompt="加一关")
                await asyncio.wait_for(entered.wait(), 5)
                target = result["control_target"]
                self.assertEqual(target["kind"], "task")
                await self.call(client, "cancel_task", target=target, request_id="cancel-before-routing")
                release.set()
                pending = self.app.state.task_intake.pending.get(result["task_id"])
                if pending:
                    await asyncio.wait_for(asyncio.gather(pending, return_exceptions=True), 5)
                receipt = await self.call(client, "get_task", task_id=result["task_id"])
                self.assertEqual(receipt["status"], "cancelled")
                self.assertFalse(engine.project_runs(self.project["id"]))

    async def test_clarification_preparation_and_failures_never_start_a_run(self):
        async with self.client() as client:
            for target, status in [("needs_clarification", "needs_clarification"), ("prepare_only", "completed")]:
                task = await submit_and_wait(self, client, target=target, prompt="先做准备",
                                             request_id=target, project_id=self.project["id"])
                self.assertEqual(task["status"], status, task)
                self.assertFalse(task["started"])
            with patch.object(task_routing, "classify_task", side_effect=ValueError("模拟模型不可用")):
                request = await self.call(client, "submit_task", project_id=self.project["id"],
                                          prompt="生成游戏", request_id="routing-failed")
                task = await wait_for_dispatch(self, client, request)
                self.assertEqual(task["status"], "failed")
            self.assertFalse(engine.project_runs(self.project["id"]))
