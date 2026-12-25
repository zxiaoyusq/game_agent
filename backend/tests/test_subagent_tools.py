"""用脚本模型驱动真实主图和子图，核对子任务的工具权限、并发与回执。"""

import asyncio
import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from deepagents import create_deep_agent
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from app.services import art_image
from app.services.workflow import agent_runner, delegation
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.execution_budget import ExecutionBudget
from app.services.workflow.runtime_storage import VIRTUAL_ROOT
from app.services.workflow.tools import create_workflow_tools
from tests.test_parallel_art_generation import generate
from tests.test_production_tools import image_bytes


class DelegationModel(FakeMessagesListChatModel):
    """记录子图实际收到的工具结果，避免把主图收到的摘要当作执行成功。"""

    replies: dict[str, ToolMessage] = {}

    def bind_tools(self, tools, **kwargs):
        return self

    async def _agenerate(self, messages, **kwargs):
        self.replies.update({m.tool_call_id: m for m in messages if isinstance(m, ToolMessage)})
        return await super()._agenerate(messages, **kwargs)


class SubagentToolTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.work = self.root / "game"
        self.work.mkdir()
        self.run = {"id": "delegation", "context_version": 2, "stage": "code", "events": [],
                    "execution_mode": "standalone", "initial_snapshot": {}}

    def emit(self, kind, message, data):
        events = self.run["events"]
        events.append({"type": kind, "seq": len(events) + 1, "data": compact_event(kind, data)})

    def events(self, kind):
        return [e["data"] for e in self.run["events"] if e["type"] == kind]

    def test_three_repair_does_not_repeat_delegated_exploration(self):
        three = {**self.run, "three_recovery": {"brand": {"name": True}}}
        for change in ({"repair": True}, {"revision_brief": "统一标题"}):
            self.assertFalse(agent_runner._delegation({**three, **change}, [], [], ""))
            self.assertTrue(agent_runner._delegation({**self.run, **change}, [], [], ""))
        self.assertTrue(agent_runner._delegation(three, [], [], ""))

    async def test_separate_private_files_for_the_same_tool_id(self):
        """父子图可使用同一个虚拟路径，长结果和摘要不会相互覆盖。"""
        backend = agent_runner.create_runtime_backend(self.root / "state", self.run, self.work)
        path = VIRTUAL_ROOT + "large_tool_results/first"
        barrier = asyncio.Barrier(3)

        async def verify(name):
            token = delegation.current.set(delegation.identifier(name) if name else "")
            try:
                content = name or "主图"
                result = await backend.awrite(path, content)
                self.assertIsNone(result.error)
                await asyncio.wait_for(barrier.wait(), 3)
                self.assertIn(content, str(await backend.aread(path)))
            finally:
                delegation.current.reset(token)

        await asyncio.gather(verify(""), verify("关卡"), verify("美术"))
        self.assertFalse((self.work / ".game-agent").exists())

    async def play(self, child_calls, parent_calls=()):
        task = {"name": "task", "id": "delegate", "args": {"subagent_type": "general-purpose",
                                                            "description": "独立检查并处理关卡资源"}}
        model = DelegationModel(responses=[
            AIMessage(content="", tool_calls=[*parent_calls, task]),
            AIMessage(content="", tool_calls=child_calls),
            AIMessage(content="已检查"), AIMessage(content="结束"),
        ])
        store = self.root / "state"
        budget = ExecutionBudget(self.run, self.emit)
        backend = agent_runner.create_runtime_backend(store, self.run, self.work)
        tools = create_workflow_tools(root=self.root, knowledge_dir=self.root / "knowledge",
                                      workspace=self.work, run=self.run, emit=budget, load_run=lambda: self.run)
        layers = agent_runner._middleware(self.run, model, "local", self.work, store, budget,
                                          lambda: self.run, False, backend=backend, tools=tools)
        delegates = agent_runner._delegation(self.run, tools, layers, "按授权处理关卡资源")
        graph = create_deep_agent(model=model, backend=backend, tools=tools, middleware=layers,
                                  subagents=delegates, checkpointer=InMemorySaver())
        async with asyncio.timeout(10):
            result = await agent_runner._invoke(graph, self.run, "执行", resume=False, emit=budget, pause=Mock())
        self.assertEqual(result, "结束")
        return model.replies

    async def test_child_eval_is_read_only_and_cannot_change_confirmed_art(self):
        self.run.update(interpreter_reason="inventory", execution_mode="workflow", link_pipeline=True)
        (self.work / "level.json").write_text("{}")
        manifest = self.work / "workflow/art-manifest.json"
        manifest.parent.mkdir()
        manifest.write_text('{"locked":true}')
        # 主图与子图分别运行解释器，每次只有本调用的只读桥接和用量记录。
        parent = {"name": "eval", "id": "inventory",
                  "args": {"code": "globalThis.marker = 42; (await tools.batchInspectAssets({})).files"}}
        code = """const item = (await tools.inspectAssets({paths:['level.json']}))[0];
                  [item.path, typeof marker, typeof tools.writeFile, typeof task, 'PRIVATE_RESULT'].join('/')"""
        replies = await self.play([
            {"name": "eval", "id": "scan", "args": {"code": code}},
            {"name": "edit_file", "id": "alter", "args": {"file_path": "/workflow/art-manifest.json",
                                                            "old_string": "true", "new_string": "false"}},
        ], [parent])
        self.assertEqual(replies["inventory"].status, "success")
        self.assertIn("level.json/undefined/undefined/undefined/PRIVATE_RESULT", replies["scan"].content)
        self.assertNotIn("PRIVATE_RESULT", str(self.run["events"]))
        reads = self.events("interpreter_read")
        self.assertCountEqual([(e["tool"], bool(e.get("subagent_id"))) for e in reads],
                              [("inspect_assets", True), ("batch_inspect_assets", False)])
        self.assertCountEqual([(e["call_id"], e["success"], e["reads"]) for e in self.events("interpreter_completed")],
                              [(e["call_id"], True, 1) for e in reads])
        # 同一子图改用原生工具，也不能修改已确认交接文件。
        self.assertEqual(replies["alter"].status, "error")
        self.assertIn("已确认", replies["alter"].content)
        self.assertEqual(manifest.read_text(), '{"locked":true}')
        self.assertFalse(self.events("file_written"))

    async def test_parent_and_child_share_image_slots_destinations_and_usage(self):
        self.run["include_art"] = True
        pair = asyncio.Event()
        active = peak = 0

        async def provider(**options):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            if active == 2:
                pair.set()
            # 主图等待子图的首张有效请求，两个图共用两路并发和同一份占用路径表。
            await pair.wait()
            await asyncio.sleep(0)
            options["on_usage"]({"total_tokens": 5})
            active -= 1
            return image_bytes()

        with patch.object(art_image, "generate", side_effect=provider) as generate_image:
            replies = await self.play([generate("重复", "board.png"), generate("图标", "icon.png"),
                                       generate("背景", "bg.png")], [generate("棋盘", "board.png")])
        self.assertEqual(replies["重复"].status, "error")
        self.assertIn("正在生成", replies["重复"].content)
        self.assertEqual((generate_image.await_count, peak), (3, 2))
        started = {e["call_id"]: e["destination"] for e in self.events("image_generation_started")}
        saved = self.events("image_generated")
        self.assertEqual(set(started.values()), {"assets/board.png", "assets/icon.png", "assets/bg.png"})
        self.assertCountEqual([(e["call_id"], e.get("subagent_id")) for e in self.events("image_usage_reported")],
                              [(e["call_id"], e.get("subagent_id")) for e in saved])
        self.assertEqual(started, {e["call_id"]: e["path"] for e in saved})
        for event in saved:
            self.assertEqual(bool(event.get("subagent_id")), event["path"] != "assets/board.png")
            self.assertEqual(event["sha256"], hashlib.sha256((self.work / event["path"]).read_bytes()).hexdigest())
