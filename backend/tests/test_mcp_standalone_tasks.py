"""通过真实 MCP 请求验证自然语言入口、可读技能快照与慢模型重试。"""

import asyncio
import hashlib
import json
import unittest
from unittest.mock import AsyncMock, patch
from zipfile import ZipFile

import httpx
from langchain_core.messages import AIMessage

from app.services.workflow import engine, model_runtime, production_tools, skill_routing, submission_status, task_routing
from tests import test_mcp


class StandaloneTaskTests(unittest.IsolatedAsyncioTestCase):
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
            self.assertEqual(context["skills"][0]["path"], path)
            self.assertEqual(context["skills"][0]["summary"], "游戏可访问性专项")
            self.assertNotIn("阅读输入并检查对比度", messages[-1][1])
            args = {"target": prompts[context["request"]], "reason": "按用户要的交付件分派", "skill_ids": [0, 0]}
            return AIMessage(content="", tool_calls=[{"id": "decision", "name": "StandaloneDecision", "args": args}])

        with patch.object(model_runtime, "create_api_model") as create_model:
            binding = create_model.return_value.bind_tools
            binding.return_value.ainvoke = AsyncMock(side_effect=classify)
            async with self.client() as client:
                tools = {tool.name: tool for tool in await client.list_tools()}
                schema = tools["start_standalone_task"].input_schema
                self.assertEqual(set(schema["required"]), {"project_id", "request_id"})
                self.assertNotIn("execution_mode", schema["properties"])
                self.assertTrue({"stage", "skill_paths", "runtime_only"} <= set(schema["properties"]))
                formal = tools["start_stage"].input_schema
                self.assertIn("stage", formal["required"])
                self.assertTrue({"execution_mode", "runtime_only"}.isdisjoint(formal["properties"]))
                capabilities = await self.call(client, "get_capabilities")
                self.assertTrue(capabilities["workflow_features"]["natural_language_tasks"])
                self.assertEqual({s["id"] for s in capabilities["standalone_tasks"]["stages"]}, set(dict(engine.STAGES)))
                for prompt, stage in prompts.items():
                    run = await self.call(client, "start_standalone_task", project_id=project["id"], prompt=prompt,
                                          request_id="independent-" + stage)
                    self.assertTrue(run["started"])
                    self.assertEqual((run["stage"], run["execution_mode"]), (stage, "standalone"))
                    self.assertEqual(run["routing_reason"], "按用户要的交付件分派")
                    self.assertEqual(run["skill_paths"], [path])
                    self.assertEqual(run["skill_selection"]["items"][0]["source"], "auto")
                    self.assertEqual(run["skill_snapshot"][0]["path"], path)
                    self.assertEqual(run["model_id"], "claude-opus-5-5")
            self.assertEqual(create_model.call_count, 4)
            create_model.assert_called_with("claude-opus-5-5")
            binding.assert_called_with([task_routing.StandaloneDecision])
        updated = engine.load("projects", project["id"])
        self.assertEqual(updated["stages"], project["stages"])
        self.assertEqual(updated["pipeline"], {"status": "failed"})

    async def test_combined_art_and_code_scope_matches_the_tools_and_replays(self):
        """同一口语需求经显式阶段或免测直达，实际开放的工具与回执一致。"""
        args = dict(project_id=self.project["id"], prompt="新增关卡，把所有角色和场景重绘成水墨风格，不用测试")
        with patch.object(task_routing, "classify_task", side_effect=AssertionError("无需再次付费分派")):
            async with self.client() as client:
                for index, options in enumerate(({}, {"stage": "code"})):
                    params = {**args, **options, "request_id": f"levels-art-{index}"}
                    started = await self.call(client, "start_standalone_task", **params)
                    run = engine.load("runs", started["id"])
                    self.assertEqual((run["stage"], run["verification"], run["include_art"]), ("code", "none", True))
                    self.assertTrue(started["skill_selection"]["context"]["include_art"])
                    exposed = {t.name for t in production_tools.create_production_tools(self.root, run, lambda *_: None)}
                    self.assertEqual(exposed, {"generate_art_image", "process_art_image"})
                    replay = await self.call(client, "start_standalone_task", **params)
                    self.assertEqual(replay["id"], run["id"])
                # 明确禁止生图的任务仍可裁切、装配。旧客户端的 full 与 basic 都只构建。
                for mode in ("basic", "full"):
                    started = await self.call(client, "start_standalone_task", project_id=self.project["id"],
                                              request_id=f"existing-only-{mode}", prompt="改玩法并换皮，禁止生图，不用测试并打包",
                                              execution={"verification": mode})
                    run = engine.load("runs", started["id"])
                    self.assertEqual(run["verification"], "basic")
                    exposed = {t.name for t in production_tools.create_production_tools(self.root, run, lambda *_: None)}
                    self.assertIn("process_art_image", exposed)
                    self.assertNotIn("generate_art_image", exposed)

    async def test_model_art_evidence_must_be_grounded_in_current_request(self):
        entry = engine.KNOWLEDGE_DIR / "skill/docs" / skill_routing.ART
        entry.parent.mkdir(parents=True)
        entry.write_text("# 美术流程\n" + "不应随目录传入模型的正文" * 100)
        cases = [
            ("新增暂停，并让视觉走低多边形路线", "视觉走低多边形路线", True),
            ("新增暂停，保留原有视觉风格", "原有视觉风格", False),
            ("新增暂停，不换皮", "视觉走低多边形路线", False),
            ("新增暂停，只改逻辑", "只改逻辑", False),
        ]
        with patch.object(model_runtime, "create_api_model") as factory:
            replies = [AIMessage(content="", tool_calls=[{"id": "classify", "name": "StandaloneDecision",
                "args": {"target": "code", "reason": "新增功能", "skill_ids": [0], "art_request": quote}}])
                for _, quote, _ in cases]
            invoke = AsyncMock(side_effect=replies)
            factory.return_value.bind_tools.return_value.ainvoke = invoke
            async with self.client() as client:
                for i, (prompt, _, expected) in enumerate(cases):
                    params = dict(project_id=self.project["id"], model_provider="api-key",
                                  request_id=f"art-evidence-{i}", prompt=prompt)
                    started = await self.call(client, "start_standalone_task", **params)
                    run = engine.load("runs", started["id"])
                    self.assertEqual(bool(run.get("include_art")), expected)
                    self.assertEqual(skill_routing.ART in run["skill_paths"], expected)
                    self.assertEqual(run["verification"], "basic")
                    again = await self.call(client, "start_standalone_task", **params)
                    self.assertEqual(again["id"], run["id"])
            self.assertEqual(invoke.await_count, len(cases))
            self.assertNotIn("不应随目录", invoke.await_args.args[0][-1][1])

    async def test_explicit_copy_uses_choices_and_recovers_v2_request_without_routing(self):
        """同一份显式参数跨版本找回原运行，指定的模型、Skill 和原项目状态都保留。"""
        paths = test_mcp.MCPTests.skill_fixture(self)
        options = {"skill_mode": "manual", "skill_paths": paths[:1],
                   "model_provider": "api-key", "model_id": "gpt-6.1-sol"}
        # 2.0.1 的 start_stage(execution_mode="standalone") 直接使用此引擎调用。
        legacy = engine.start_run(self.project["id"], "art", execution_mode="standalone",
                                  request_scope="mcp:admin", request_id="old-skin", **options)
        arguments = {"project_id": self.project["id"], "stage": "art", "request_id": "old-skin", **options}
        original = engine.load("projects", self.project["id"])
        with patch.object(task_routing, "classify_task", new_callable=AsyncMock) as classify:
            async with self.client() as client:
                found = await self.call(client, "start_standalone_task", **arguments)
                self.assertTrue(found["started"])
                self.assertEqual((found["id"], found["request_id"]), (legacy["id"], "old-skin"))
                self.assertEqual((found["execution_mode"], found["stage"]), ("standalone", "art"))
                self.assertEqual((found["model_provider"], found["model_id"]), ("api-key", "gpt-6.1-sol"))
                self.assertEqual(found["skill_paths"], paths[:1])
                # 新旧显式请求都已占用标识；自然语言重用它不能生成分派收据或另启任务。
                natural = await client.call_tool("start_standalone_task", {
                    "project_id": self.project["id"], "request_id": "old-skin", "prompt": "只换皮",
                }, raise_on_error=False)
                self.assertTrue(natural.is_error)
                self.assertIn("request_id", natural.content[0].text)
                self.assertEqual((await self.call(client, "start_standalone_task", **arguments))["id"], legacy["id"])
                changed = await client.call_tool("start_standalone_task", {**arguments, "skill_paths": paths},
                                                 raise_on_error=False)
                self.assertTrue(changed.is_error)
                new = await self.call(client, "start_standalone_task", project_id=self.project["id"],
                                      request_id="new-art", stage="art", prompt="更换背景",
                                      excluded_skill_paths=paths)
                self.assertTrue(new["started"])
                self.assertFalse(set(new["skill_paths"]).intersection(paths))
            classify.assert_not_awaited()
        self.assertEqual(len(engine.project_runs(self.project["id"])), 2)
        self.assertEqual(engine.load("projects", self.project["id"]), original)

    async def test_legacy_copy_flags_cannot_fall_through_to_the_formal_workspace(self):
        """旧客户端错把副本参数发给正式入口，协议必须报错，正式阶段保持待执行。"""
        args = {"project_id": self.project["id"], "request_id": "accidental-formal", "stage": "prototype"}
        async with self.client() as client:
            for extra in ({"execution_mode": "standalone"}, {"runtime_only": True}):
                with self.subTest(extra=extra):
                    result = await client.call_tool("start_stage", {**args, **extra}, raise_on_error=False)
                    self.assertTrue(result.is_error)
                    self.assertIn(next(iter(extra)), result.content[0].text)
            for extra in ({"runtime_only": True}, {"skill_mode": "manual"}, {"skill_paths": ["example/SKILL.md"]}):
                with self.subTest(extra=extra):
                    result = await client.call_tool("start_standalone_task", {
                        "project_id": self.project["id"], "request_id": "missing-stage", "prompt": "帮我测试", **extra,
                    }, raise_on_error=False)
                    self.assertTrue(result.is_error)
                    self.assertIn("stage", result.content[0].text)
        self.assertEqual(engine.project_runs(self.project["id"]), [])
        self.assertEqual(engine.load("projects", self.project["id"])["stages"], self.project["stages"])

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
        args = {"project_id": self.project["id"], "stage": "art", "request_id": "art-delivery"}
        async with self.client() as client:
            run = await self.call(client, "start_standalone_task", **args)
            run_id = run["id"]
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
            replay = await self.call(client, "start_standalone_task", **args)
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
                run = await self.call(client, "start_standalone_task", **args)
                self.assertNotIn("delivery", run)
            # 首次连接关闭后才出现最终报告，重连必须从原运行取得最新交付。
            workspace = self.root / "design-output"
            report = workspace / "workflow/prototype.md"
            report.parent.mkdir(parents=True)
            report.write_text("策划案", encoding="utf-8")
            engine.set_status(run["id"], "completed", artifacts=engine.collect_artifacts(run["id"], workspace, {}))
            async with self.client() as client:
                replay = await self.call(client, "start_standalone_task", **args)
                self.assertEqual((replay["id"], replay["status"]), (run["id"], "completed"))
                catalog = await self.call(client, "query_artifacts", run_id=run["id"])
                self.assertEqual([item["path"] for item in catalog["items"]], ["workflow/prototype.md"])
                self.assertEqual(replay["delivery"], {"method": "GET", "items": catalog["items"], "has_more": False})
            classify.assert_awaited_once()
        self.assertEqual(len(engine.project_runs(self.project["id"])), 1)

    async def test_slow_routing_reconnect_and_idempotent_dispatch(self):
        entered, release = asyncio.Event(), asyncio.Event()

        async def decide(project, prompt, selection):
            self.assertEqual(selection["model_provider"], "api-key")
            entered.set()
            await release.wait()
            return {"target": "art", "reason": "更换外观", "skill_paths": []}

        args = {"project_id": self.project["id"], "prompt": "仅更换外观", "request_id": "same",
                "model_provider": "api-key", "model_id": "gpt-6.1-sol"}
        with patch.object(task_routing, "classify_task", side_effect=decide) as classify, \
                patch.object(task_routing.StandaloneTasks, "reply_timeout", 0.05):
            async with self.client() as client:
                first, second = await asyncio.gather(*(self.call(client, "start_standalone_task", **args) for _ in range(2)))
                self.assertTrue(entered.is_set())
                self.assertEqual(first, second)
                self.assertEqual(first["status"], "routing")
                self.assertFalse(first["started"])
                query = submission_status.lookup_submission("same", "routing", "mcp:admin")
                self.assertEqual((query["status"], query["project_id"]), ("routing", self.project["id"]))
                self.assertNotIn("submission", query)
                with self.assertRaises(FileNotFoundError):
                    submission_status.lookup_submission("same", "routing", "mcp:limited")
                with patch.object(submission_status, "_WORKER", "fixture-restarted"):
                    self.assertEqual(submission_status.lookup_submission("same", "routing", "mcp:admin")["status"],
                                     "interrupted")
                conflict = await client.call_tool("start_standalone_task", {**args, "prompt": "其他需求"}, raise_on_error=False)
                self.assertTrue(conflict.is_error)
                # 回复仍在路由时，任何显式启动都不能抢占同一个 request_id。
                for entry in ("start_standalone_task", "start_stage"):
                    conflict = await client.call_tool(entry, {**args, "stage": "art"}, raise_on_error=False)
                    self.assertTrue(conflict.is_error)
            # MCP 已断线。只读查询等待分派结束，不需要再次提交。
            release.set()
            async with asyncio.timeout(5):
                while (query := submission_status.lookup_submission("same", "routing", "mcp:admin"))["status"] == "routing":
                    await asyncio.sleep(0.01)
            self.assertEqual(query["status"], "submitted")
            async with self.client() as client:
                run = await self.call(client, "start_standalone_task", **args)
                self.assertEqual(query["run_id"], run["id"])
                duplicate = await self.call(client, "start_standalone_task", **args)
                self.assertEqual(run["id"], duplicate["id"])
                conflict = await client.call_tool("start_standalone_task", {**args, "prompt": "其他需求"}, raise_on_error=False)
                self.assertTrue(conflict.is_error)
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
            classify.assert_awaited_once()
            receipt, = (engine.STORE / "submission_status" / "routing").glob("*.json")
            receipt.unlink()
            historical = submission_status.lookup_submission("same", "routing", "mcp:admin")
            self.assertEqual((historical["status"], historical["run_id"]), ("submitted", run["id"]))

    async def test_clarification_pipeline_and_failures_never_start_a_run(self):
        outcomes = ["needs_clarification", "requires_pipeline", "routing_failed"]
        args = {"project_id": self.project["id"], "model_provider": "api-key"}
        # 模拟模型选了已不存在的目录项，必须得到可重复读取的失败回执。
        with patch.object(model_runtime, "create_api_model") as create_model:
            replies = [AIMessage(content="", tool_calls=[{"id": "decision", "name": "StandaloneDecision",
                "args": {"target": target, "reason": "需要明确交付范围", "skill_ids": []}}]) for target in outcomes[:2]]
            replies.append(AIMessage(content="", tool_calls=[{"id": "bad", "name": "StandaloneDecision",
                "args": {"target": "art", "reason": "替换美术", "skill_ids": [999]}}]))
            invoke = AsyncMock(side_effect=replies)
            create_model.return_value.bind_tools.return_value.ainvoke = invoke
            async with self.client(self.restricted_token) as restricted:
                denied = await restricted.call_tool("start_standalone_task", {**args, "prompt": "只做美术",
                                                    "request_id": "denied"}, raise_on_error=False)
                self.assertTrue(denied.is_error)
                self.assertEqual(invoke.await_count, 0)
            async with self.client() as client:
                empty = await client.call_tool("start_standalone_task", {**args, "prompt": " ", "request_id": "blank"},
                                               raise_on_error=False)
                self.assertTrue(empty.is_error)
                for status in outcomes:
                    payload = {**args, "prompt": "处理当前任务", "request_id": status}
                    result = await self.call(client, "start_standalone_task", **payload)
                    self.assertEqual((result["started"], result["status"]), (False, status))
                    self.assertEqual(result, await self.call(client, "start_standalone_task", **payload))
                    conflict = await client.call_tool("start_standalone_task", {**payload, "stage": "art"},
                                                      raise_on_error=False)
                    self.assertTrue(conflict.is_error)
                self.assertIn("目录以外", result["message"])
            self.assertEqual(invoke.await_count, 3)
        self.assertEqual(engine.project_runs(self.project["id"]), [])
