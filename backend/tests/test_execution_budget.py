"""真实本地图 + 预制模型响应。图步上限调小只用于离线复现持续写入、停滞和接力。"""

import asyncio
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from deepagents import create_deep_agent
from langchain_anthropic import ChatAnthropic
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.tools import tool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.errors import GraphRecursionError

from app.services.workflow import agent_runner, execution_budget
from app.services.workflow.execution_budget import ExecutionBudget, GraphBudgetExceeded, GraphStalled
from app.services.workflow.run_activity import diagnostic_fields, run_activity
from app.services.workflow.runtime_storage import VIRTUAL_ROOT, create_runtime_backend


class ProbeModel(FakeMessagesListChatModel):
    def bind_tools(self, tools, **kwargs):
        return self


def snapshot(step):
    return SimpleNamespace(metadata={"step": step}, next=("model",), interrupts=())


class ExecutionBudgetTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.run = {"id": "probe", "stage": "code", "execution_mode": "standalone", "events": []}
        self.emit = Mock()

    def graph(self, budget, model, tools=()):
        backend = create_runtime_backend(self.root / "state", self.run, self.root)
        layers = agent_runner._middleware(self.run, model, "local", self.root, self.root, budget,
                                          Mock(), False, backend=backend)
        return create_deep_agent(model=model, middleware=layers, backend=backend, tools=list(tools),
                                 checkpointer=InMemorySaver(), subagents=[])

    async def test_same_checkpoint_continues_without_replaying_input_or_writes(self):
        writes = [AIMessage(content="", tool_calls=[{"name": "write_file", "id": f"c{i}",
                  "args": {"file_path": f"/{i}.txt", "content": "测试"}}]) for i in range(9)]
        model = ProbeModel(responses=[*writes, AIMessage(content="九次写入完成")])
        self.run.update(checkpoint_thread_id="probe:version:2")
        with patch.object(execution_budget, "step_limit", return_value=12):
            budget = ExecutionBudget(self.run, self.emit)
        graph = self.graph(budget, model)
        result = await agent_runner._invoke(graph, self.run, "开始", resume=False, emit=budget, pause=Mock())
        self.assertEqual(result, "九次写入完成")
        events = [(c.args[0], c.args[2]) for c in self.emit.call_args_list]
        segments = [d for kind, d in events if kind == "graph_segment_started"]
        self.assertEqual([d["segment"] for d in segments], [1, 2, 3])
        self.assertTrue(all(d["thread_id"] == "probe:version:2" for d in segments))
        self.assertIn("graph_budget_warning", [kind for kind, _ in events])
        state = await graph.aget_state({"configurable": {"thread_id": "probe:version:2"}})
        messages = state.values["messages"]
        self.assertEqual(sum(isinstance(m, HumanMessage) for m in messages), 1)
        self.assertEqual([m.tool_call_id for m in messages if isinstance(m, ToolMessage)],
                         [f"c{i}" for i in range(9)])
        self.assertNotIn("本段剩余", str(messages))

    async def test_no_progress_no_auto_resume_and_cancellation_is_propagated(self):
        for error, expected in [(GraphRecursionError(), GraphBudgetExceeded),
                                (asyncio.CancelledError(), asyncio.CancelledError)]:
            graph = SimpleNamespace(aget_state=AsyncMock(return_value=snapshot(1000)))
            with patch.object(agent_runner, "_stream", side_effect=error) as stream:
                with self.assertRaises(expected):
                    await agent_runner._invoke(graph, self.run, "任务", resume=False, emit=self.emit, pause=Mock())
                self.assertEqual(stream.await_count, 1)
            if expected == asyncio.CancelledError:
                graph.aget_state.assert_not_called()

    def test_progress_requires_new_evidence_in_every_segment_and_limits_total(self):
        budget = ExecutionBudget(self.run, self.emit)
        validation = {"command": "npm test", "source_after": "a", "exit_code": 0}
        budget.start_segment(None)
        budget("validation_completed", "", validation)
        budget.require_progress(snapshot(1000))
        budget.start_segment(snapshot(1000), continuation=True)
        for receipt in (validation, dict(validation, exit_code=1), dict(validation, source_after="b", reused=True)):
            budget("validation_completed", "", receipt)
        with self.assertRaisesRegex(GraphBudgetExceeded, "没有近期新增"):
            budget.require_progress(snapshot(2000))
        budget("file_written", "", {"path": "demo.js", "sha256": "b"})
        budget.require_progress(snapshot(2000))
        budget.start_segment(snapshot(2000), continuation=True)
        budget("file_written", "", {"path": "demo.js", "sha256": "c"})
        with self.assertRaisesRegex(GraphBudgetExceeded, "已执行 3 段"):
            budget.require_progress(snapshot(3000))

    def test_human_answers_do_not_restore_spent_steps_tokens_or_reuse_previous_evidence(self):
        common = {"thread_id": "probe", "attempt": 1}
        self.run.update(pending_answers={"q": "继续"}, events=[
            {"type": "graph_segment_started", "data": dict(common, segment=1, segment_start_step=0)},
            {"type": "file_written", "data": {"sha256": "old", "path": "a"}},
            {"type": "model_completed", "data": {"usage": {"total_tokens": 15}}},
            {"type": "graph_segment_started", "data": dict(common, segment=2, segment_start_step=1000)},
            {"type": "human_input_requested"}, {"type": "human_input_answered"},
        ])
        budget = ExecutionBudget(self.run, self.emit)
        self.assertEqual(budget.start_segment(snapshot(1450)), 550)
        self.assertEqual((budget.segment, budget.tokens), (2, 15))
        with self.assertRaisesRegex(GraphBudgetExceeded, "没有近期新增"):
            budget.require_progress(snapshot(2000))
        self.run.update(attempt=2)
        self.assertEqual(ExecutionBudget(self.run, self.emit).tokens, 0)

    def test_stall_requires_both_repetition_and_absence_of_progress(self):
        budget = ExecutionBudget(self.run, self.emit)
        budget.start_segment(None)
        budget.last_progress -= execution_budget.STALL_SECONDS + 1
        for i in range(6):
            call = {"id": str(i), "name": "read_file", "args": {"file_path": f"{i}.txt"}}
            budget("graph_update", "", {"message": {"tool_calls": [call]}})
        budget._check_budget()
        for i in range(6):
            budget("graph_update", "", {"message": {"tool_calls": [dict(call, id=str(i))]}})
        with self.assertRaisesRegex(GraphStalled, "15 分钟"):
            budget._check_budget()
        budget("file_written", "", {"path": "new.txt", "sha256": "new"})
        budget._check_budget()
        budget("model_completed", "", {"usage": {"total_tokens": execution_budget.MAX_KNOWN_TOKENS}})
        with self.assertRaisesRegex(GraphBudgetExceeded, "Token"):
            budget._check_budget()

    def test_projected_activity_ignores_old_subgraph_regression_and_hides_thread(self):
        segment = {"segment": 1, "max_segments": 3, "segment_start_step": 0, "step_limit": 1000,
                   "remaining_steps": 1000, "thread_id": "private"}
        events = [{"type": "graph_segment_started", "data": segment},
                  {"type": "model_started", "data": {"graph_step": 254}},
                  {"type": "model_started", "data": {"graph_step": 2}}]
        run = dict(self.run, events=events, status="running")
        activity = run_activity(run)
        self.assertEqual((activity["graph_step"], activity["remaining_steps"]), (254, 746))
        self.assertNotIn("thread_id", diagnostic_fields(events, 0))
        events.extend([events[0], events[-1]])
        self.assertEqual(run_activity(run)["graph_step"], 2)

    def test_claude_dated_gateway_alias_does_not_enable_general_subagent(self):
        agent_runner.register_profiles()
        for name in ("claude-opus-5-5", "claude-opus-5-5-20260820"):
            model = ChatAnthropic(model=name, api_key="test", base_url="https://mock.invalid")
            graph = create_deep_agent(model=model)
            self.assertNotIn("task", graph.get_graph().nodes["tools"].data.tools_by_name)

    async def test_version_receipt_ends_graph_and_isolates_previous_thread(self):
        @tool
        def submit_milestone(evidence: list[dict]) -> str:
            """模拟里程碑工具签收。"""
            return "已签收"

        self.run.update(milestones=[{}, {}], milestone_index=0, milestone_start_seq=0)
        private = VIRTUAL_ROOT + "large_tool_results/same-id"
        first = create_runtime_backend(self.root / "state", self.run, self.root)
        self.assertIsNone(first.write(private, "上一个版本").error)
        self.run.update(milestone_index=1, checkpoint_thread_id="probe:version:2", milestone_start_seq=2,
                        events=[{"seq": 1, "type": "resumed", "data": {"model_changed": True}}])
        second = create_runtime_backend(self.root / "state", self.run, self.root)
        self.assertIsNone(second.write(private, "本版").error)
        self.assertEqual(agent_runner._thread_events(self.run), [])
        items = [{"item": 1, "path": "demo.js", "result": "已回填"}]
        submit = AIMessage(content="", tool_calls=[{"id": "s", "name": "submit_milestone",
                                                    "args": {"evidence": items}}])
        model = ProbeModel(responses=[submit, AIMessage(content="额外调用")])
        budget = ExecutionBudget(self.run, self.emit)
        graph = self.graph(budget, model, [submit_milestone])
        result = await agent_runner._invoke(graph, self.run, "交接", resume=False, emit=budget, pause=Mock())
        self.assertEqual(result, "第 1 项 · 已回填")
        self.assertEqual(model.i, 1)
