"""复现静态包逐词搜索、长行定位、批量越额和子任务交回。只使用合成文本和脚本模型。"""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from deepagents import create_deep_agent
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from app.services.workflow import agent_runner, delegation, search_budget
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.execution_budget import ExecutionBudget, GraphStalled
from app.services.workflow.tools import create_workflow_tools
from tests.test_subagent_tools import DelegationModel


class RecordingModel(DelegationModel):
    """逐次记录实际绑定给模型的搜索入口，检查调度器不会改掉下一次请求。"""

    menus: list[set[str]] = []

    def bind_tools(self, tools, **kwargs):
        self.menus.append({t.name if hasattr(t, "name") else t.get("name") for t in tools})
        return self


def greps(start, count):
    return AIMessage(content="", tool_calls=[
        {"name": "grep", "id": f"g{i}", "args": {"pattern": f"marker{i};", "output_mode": "content"}}
        for i in range(start, start + count)
    ])


def call(name, key, **args):
    return AIMessage(content="", tool_calls=[{"name": name, "id": key, "args": args}])


class SearchGuardTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.work = self.root / "work"
        self.work.mkdir()
        self.run = {"id": "lookup", "context_version": 2, "stage": "code", "events": [],
                    "execution_mode": "standalone", "initial_snapshot": {}, "source_import": {"engine": "static-web"}}
        self.budget = ExecutionBudget(self.run, self.emit)
        (self.work / "app.js").write_text("x" * 5000 + "marker0;marker0;private_label;" + "y" * 5000
                                         + "".join(f"\nmarker{i};" for i in range(1, 32)))

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "message": message, "data": compact_event(kind, data)})

    def events(self, kind):
        return [e["data"] for e in self.run["events"] if e["type"] == kind]

    async def execute(self, *responses):
        self.model = RecordingModel(responses=list(responses))
        store = self.root / "state"
        backend = agent_runner.create_runtime_backend(store, self.run, self.work)
        tools = create_workflow_tools(root=self.root, knowledge_dir=self.root / "knowledge", workspace=self.work,
                                      run=self.run, emit=self.budget, load_run=lambda: self.run)
        layers = agent_runner._middleware(self.run, self.model, "local", self.work, store, self.budget,
                                          lambda: self.run, False, backend=backend, tools=tools)
        graph = create_deep_agent(model=self.model, backend=backend, tools=tools, middleware=layers,
                                  subagents=agent_runner._delegation(self.run, tools, layers, "只读查询"),
                                  checkpointer=InMemorySaver())
        async with asyncio.timeout(15):
            result = await agent_runner._invoke(graph, self.run, "检查定位", resume=False, emit=self.budget, pause=Mock())
        self.assertEqual(result, "结束")
        return await graph.aget_state({"configurable": {"thread_id": self.run["id"]}})

    async def test_bulk_cutoff_keeps_targeted_lookup_and_real_edits(self):
        # 第三轮的单批调用跨过配额，只有实际允许的请求能发出 tool_started。
        state = await self.execute(
            greps(0, 12), greps(12, 16),
            call("inspect_bundle", "query", file_path="/app.js", patterns=["marker0;", "private_label"]),
            call("write_file", "save", file_path="/check.txt", content="已核对位置"),
            AIMessage(content="结束"),
        )
        self.assertFalse(state.next)
        self.assertIn("grep", self.model.menus[1])
        self.assertNotIn("grep", self.model.menus[2])
        self.assertIn("inspect_bundle", self.model.menus[2])
        self.assertIn("grep", self.model.menus[-1])
        self.assertIn("inspect_bundle", self.model.replies["g0"].text)
        self.assertEqual(sum(e["tool"] == "grep" for e in self.events("tool_started")), 24)
        self.assertEqual(len(self.events("search_skipped")), 4)
        self.assertEqual(self.model.replies["g24"].status, "error")
        self.assertEqual((self.work / "check.txt").read_text(), "已核对位置")
        self.assertEqual([e["searches"] for e in self.events("graph_budget_warning")], [12, 24])
        page = json.loads(self.model.replies["query"].text)
        self.assertEqual([x["offset"] for x in page["matches"]], [5000, 5008, 5016])
        filtered = [e["message"] for e in self.events("graph_update") if e["message"].get("name") == "inspect_bundle"]
        self.assertEqual(len(filtered), 1)
        self.assertNotIn("private_label", str(filtered + self.events("bundle_inspected")))
        self.assertEqual(len(self.budget.receipts), 1)

    async def test_misses_hide_grep_early_and_leave_other_tools_available(self):
        await self.execute(greps(100, 10), call("inspect_bundle", "locate", file_path="app.js", patterns=["marker0;"]),
                           AIMessage(content="结束"))
        self.assertEqual(len(self.events("search_skipped")), 2)
        self.assertEqual(self.events("graph_budget_warning")[0]["stale_searches"], 8)
        self.assertNotIn("grep", self.model.menus[1])
        self.assertEqual(self.model.replies["locate"].status, "success")

    def test_repeated_result_with_different_keywords_counts_once(self):
        guard = self.budget.search
        for i in range(9):
            self.budget("tool_started", "", {"tool": "grep", "call_id": str(i)})
            guard.grep_result("", "app.js:17")
        self.assertTrue(guard.blocked("grep", ""))
        self.assertFalse(guard.blocked("grep", "child"))
        self.assertFalse(guard.blocked("inspect_bundle", ""))
        self.assertFalse(guard.blocked("edit_file", ""))

    async def test_uncooperative_child_returns_error_and_parent_can_continue(self):
        state = await self.execute(
            call("task", "delegate", subagent_type="general-purpose", description="查找标记"),
            greps(0, 26), greps(26, 2), greps(28, 2),
            call("write_file", "parent", file_path="/log.txt", content="已收到阻塞原因"), AIMessage(content="结束"),
        )
        self.assertFalse(state.next)
        self.assertEqual(self.model.replies["delegate"].status, "error")
        self.assertIn("停止", self.model.replies["delegate"].text)
        self.assertEqual((self.work / "log.txt").read_text(), "已收到阻塞原因")
        self.assertEqual([m.tool_call_id for m in state.values["messages"] if isinstance(m, ToolMessage)],
                         ["delegate", "parent"])
        self.assertTrue(all(e.get("subagent_id") for e in self.events("search_skipped")))
        self.assertFalse(self.events("graph_budget_stopped"))
        self.assertEqual(delegation.current.get(), "")

    async def test_uncooperative_parent_stops_before_next_inference(self):
        with self.assertRaises(GraphStalled):
            await self.execute(greps(0, 25), greps(25, 1), greps(26, 1), AIMessage(content="结束"))
        self.assertEqual(len(self.model.menus), 3)
        self.assertEqual(len(self.events("graph_budget_stopped")), 1)

    def test_shared_limit_and_receipts_are_scoped(self):
        guard = self.budget.search
        for scope in ("first", "second"):
            for i in range(search_budget.SEARCH_LIMIT):
                self.budget("tool_started", "", {"subagent_id": scope, "tool": "inspect_bundle", "call_id": str(i)})
        self.assertEqual(guard.before_model("")[1], {"grep", "inspect_bundle", "task"})
        self.budget("file_written", "", {"path": "a", "sha256": "x", "reused": True})
        self.budget("validation_completed", "", {"command": "test", "source_after": "x", "exit_code": 1})
        self.assertTrue(guard.blocked("grep", delegation.current.get()))
        self.budget("image_generated", "", {"path": "a", "sha256": "x"})
        self.assertFalse(guard.blocked("grep", delegation.current.get()))
        token = delegation.current.set("first")
        try:
            self.assertTrue(guard.blocked("inspect_bundle", delegation.current.get()))
            self.budget("file_written", "", {"path": "a", "sha256": "x"})
            self.assertTrue(guard.blocked("grep", delegation.current.get()))
            self.budget("file_written", "", {"path": "a", "sha256": "y"})
            self.assertFalse(guard.blocked("grep", delegation.current.get()))
        finally:
            delegation.current.reset(token)

    def test_answer_restores_usage_and_keeps_other_stages_unchanged(self):
        self.budget.start_segment(None)
        for _ in range(search_budget.GREP_LIMIT):
            self.budget("tool_started", "", {"tool": "grep"})
        self.budget("human_input_requested", "", {})
        restored = ExecutionBudget({**self.run, "pending_answers": {"q": "继续"}}, self.emit)
        self.assertTrue(restored.search.blocked("grep", delegation.current.get()))
        self.assertFalse(restored.search.blocked("inspect_bundle", delegation.current.get()))
        for settings in ({"stage": "prototype"}, {"stage": "test"}, {"runtime_only": True}, {"source_import": {}}):
            self.assertIsNone(ExecutionBudget({**self.run, **settings}, self.emit).search)
