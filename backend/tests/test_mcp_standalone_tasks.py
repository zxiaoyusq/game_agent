"""通过真实 MCP 请求验证自然语言入口、可读技能快照与慢模型重试。"""

import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch

from langchain_core.messages import AIMessage

from app.services.workflow import engine, model_runtime, task_routing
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
            args = {"target": prompts[context["request"]], "reason": "按用户要的交付件分派", "skill_ids": [0, 0]}
            return AIMessage(content="", tool_calls=[{"id": "decision", "name": "StandaloneDecision", "args": args}])

        with patch.object(model_runtime, "create_api_model") as create_model:
            binding = create_model.return_value.bind_tools
            binding.return_value.ainvoke = AsyncMock(side_effect=classify)
            async with self.client() as client:
                tools = {tool.name: tool for tool in await client.list_tools()}
                schema = tools["start_standalone_task"].input_schema
                self.assertEqual(set(schema["required"]), {"project_id", "prompt", "request_id"})
                self.assertTrue({"execution_mode", "stage", "skill_paths"}.isdisjoint(schema["properties"]))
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
                conflict = await client.call_tool("start_standalone_task", {**args, "prompt": "其他需求"}, raise_on_error=False)
                self.assertTrue(conflict.is_error)
            # MCP 已断线，后台仍可完成分派。新客户端沿用标识取回原运行。
            release.set()
            async with self.client() as client:
                run = await self.call(client, "start_standalone_task", **args)
                duplicate = await self.call(client, "start_standalone_task", **args)
                self.assertEqual(run["id"], duplicate["id"])
                conflict = await client.call_tool("start_standalone_task", {**args, "prompt": "其他需求"}, raise_on_error=False)
                self.assertTrue(conflict.is_error)
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)
            classify.assert_awaited_once()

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
                self.assertIn("目录以外", result["message"])
            self.assertEqual(invoke.await_count, 3)
        self.assertEqual(engine.project_runs(self.project["id"]), [])
