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
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.execution_budget import ExecutionBudget, GraphBudgetExceeded, GraphStalled
from app.services.workflow.run_activity import diagnostic_fields, run_activity
from app.services.workflow.runtime_storage import VIRTUAL_ROOT, create_runtime_backend


class ProbeModel(FakeMessagesListChatModel):
    def bind_tools(self, tools, **kwargs):
        return self


def snapshot(step):
    return SimpleNamespace(metadata={"step": step}, next=("model",), interrupts=())


def read_batch(index, *paths, **options):
    """一条模型消息算一轮；每次生成新的调用编号，允许并发读多个文件。"""
    return AIMessage(content="", tool_calls=[
        {"name": "read_file", "id": f"read-{index}-{i}", "args": {"file_path": path, **options}}
        for i, path in enumerate(paths)
    ])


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

    def test_answer_restores_read_history_but_excludes_wait_and_other_threads(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        request = read_batch(0, "/plan", offset=50, limit=1).model_dump(mode="json")
        result = ToolMessage(name="read_file", tool_call_id="read-0-0",
                             content="@@ lines 51-51 of 51 @@\n计划").model_dump(mode="json")
        segment = {"thread_id": "probe", "attempt": 1, "segment": 1, "segment_start_step": 0}
        # 归档会省略请求的分页参数，重建时仍应认出同一页。等待一天不占用总预算。
        self.run.update(pending_answers={"q": "继续"}, events=[
            {"type": "graph_segment_started", "data": segment, "time": "2026-01-01T00:00:00Z"},
            {"type": "graph_update", "data": compact_event("graph_update", {"node": "model", "message": request})},
            {"type": "graph_update", "data": compact_event("graph_update", {"node": "tools", "message": result})},
            {"type": "human_input_requested", "time": "2026-01-01T00:20:00Z"},
            {"type": "human_input_answered", "time": "2026-01-02T00:20:00Z"},
            {"type": "graph_segment_started", "data": dict(segment, thread_id="other")},
            {"type": "model_completed", "data": {"usage": {"total_tokens": 55}}},
        ])
        budget = ExecutionBudget(self.run, self.emit)
        self.assertEqual(budget.start_segment(snapshot(10)), 990)
        self.assertEqual((clock.return_value - budget.started, budget.tokens), (1200, 0))
        clock.return_value = 1799
        budget._check_budget()
        budget("graph_update", "", {"message": read_batch(1, "/plan", offset=50, limit=10).model_dump(mode="json")})
        budget("graph_update", "", {"message": dict(result, tool_call_id="read-1-0")})
        clock.return_value = 1800
        with self.assertRaisesRegex(GraphStalled, "30 分钟"):
            budget._check_budget()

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

    async def test_real_graph_stops_after_six_batches_not_six_tool_results(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        for path in "abcd":
            (self.root / path).write_text("本地证据", encoding="utf-8")
        # 每批两次成功读取。第二遍交换批内顺序，首轮发现的文件不能掩盖完整的三轮循环。
        batches = [read_batch(i, *sorted(("/d", "/" + path), reverse=i >= 3))
                   for i, path in enumerate("abcabc")]
        model = ProbeModel(responses=[*batches, AIMessage(content="不应调用")])
        budget = ExecutionBudget(self.run, self.emit)
        graph = self.graph(budget, model)

        def advance(kind, message, data):
            if kind == "graph_update" and data["node"] == "model":
                clock.return_value += 150

        self.emit.side_effect = advance
        with self.assertRaisesRegex(GraphStalled, "15 分钟.*3 轮"):
            await agent_runner._invoke(graph, self.run, "核对", resume=False, emit=budget, pause=Mock())
        events = [c.args for c in self.emit.call_args_list]
        updates = [data for kind, _, data in events if kind == "graph_update"]
        self.assertEqual([len(d["message"]["tool_calls"]) for d in updates if d["node"] == "model"], [2] * 6)
        self.assertEqual([d["message"]["status"] for d in updates if d["node"] == "tools"], ["success"] * 12)
        self.assertEqual(model.i, 6)
        self.assertFalse(budget.receipts)
        self.assertEqual(events[-1][0], "graph_budget_stopped")
        self.assertEqual(events[-1][2]["idle_seconds"], 900)

    def test_only_complete_repeated_suffixes_stop_scans(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        budget = ExecutionBudget(self.run, self.emit)
        budget.start_segment(None)
        clock.return_value = 900
        # 少数目标不等于循环。新文件、同文件新页和长路径末端的差异都必须保留。
        prefix = "/" + "a" * 170
        pages = [("a", 0)] * 5 + [("b", 0)] + [("b", i) for i in range(1, 8)]
        for i, (path, offset) in enumerate(pages):
            msg = read_batch(i, prefix + path, offset=offset).model_dump(mode="json")
            budget("graph_update", "", {"node": "model", "message": msg})
            budget._check_budget()
        cycle = "abcdefghijkl"
        for i, path in enumerate((cycle * 2)[:-1]):
            msg = read_batch(i, prefix + path).model_dump(mode="json")
            budget("graph_update", "", {"message": msg})
            budget._check_budget()
        budget("graph_update", "", {"message": read_batch(23, prefix + "l").model_dump(mode="json")})
        with self.assertRaisesRegex(GraphStalled, "12 轮"):
            budget._check_budget()

    def test_small_cycles_need_six_rounds_and_fifteen_minutes(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        for sequence in ("aaaaaa", "ababab", "abcabc"):
            with self.subTest(sequence=sequence):
                clock.return_value = 0
                budget = ExecutionBudget(self.run, self.emit)
                budget.start_segment(None)
                for i, path in enumerate(sequence):
                    options = {"offset": 0} if i >= 3 else {}
                    batch = read_batch(i, "/" + path, **options)
                    budget("graph_update", "", {"message": batch.model_dump(mode="json")})
                    if i < 5:
                        self.assertIsNone(budget._loop_period())
                clock.return_value = 899
                budget._check_budget()
                clock.return_value = 900
                with self.assertRaisesRegex(GraphStalled, "15 分钟"):
                    budget._check_budget()

    async def test_first_successful_reads_protect_long_scan_but_not_retries_or_errors(self):
        self.run.update(stage="prototype")
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        (self.root / "plan").write_text("第一部分\n第二部分\n第三部分", encoding="utf-8")
        batches = [read_batch(i, "/plan", offset=i, limit=1) for i in range(3)]
        # 放大最后一页的范围实际仍只读到第三行。空读、搜索无匹配也可能返回成功状态。
        empty = AIMessage(content="", tool_calls=[
            {"name": "read_file", "id": "missing", "args": {"file_path": "/missing"}},
            {"name": "read_file", "id": "empty", "args": {"file_path": "/plan", "limit": 0}},
            {"name": "grep", "id": "none", "args": {"path": "/", "pattern": "不存在"}},
        ])
        batches.extend([read_batch(3, "/plan", offset=2, limit=10), empty])
        model = ProbeModel(responses=[*batches, AIMessage(content="不应调用")])
        budget = ExecutionBudget(self.run, self.emit)
        graph = self.graph(budget, model)

        def advance(kind, message, data):
            if kind == "graph_update" and data["node"] == "model":
                clock.return_value += 15 * 60

        self.emit.side_effect = advance
        with self.assertRaisesRegex(GraphStalled, "30 分钟.*恢复"):
            await agent_runner._invoke(graph, self.run, "扫描", resume=False, emit=budget, pause=Mock())
        self.assertEqual(model.i, 5)
        self.assertFalse(budget.receipts)
        self.assertEqual(self.emit.call_args.args[0], "graph_budget_stopped")
        self.assertEqual(self.emit.call_args.args[2]["idle_seconds"], 1800)

    def test_timeout_does_not_need_a_loop_or_count_activity_as_progress(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        budget = ExecutionBudget(self.run, self.emit)
        budget.start_segment(None)
        clock.return_value = 1799
        budget("graph_update", "", {"message": read_batch(1, "/missing").model_dump(mode="json")})
        budget("graph_update", "", {"message": {"type": "tool", "tool_call_id": "other", "name": "read_file",
                                                  "status": "success", "content": "未配对"}})
        budget("model_completed", "", {"usage": {"total_tokens": 42}})
        budget("graph_update", "", {"message": {"tool_calls": [{"name": "write_todos", "args": {}}]}})
        budget("validation_completed", "", {"command": "test", "exit_code": 1, "source_after": "v1"})
        budget._check_budget()
        clock.return_value = 1800
        budget("image_usage_reported", "", {"usage": {"total_tokens": 5}})
        with self.assertRaisesRegex(GraphStalled, "30 分钟"):
            budget.require_progress(snapshot(1000))
        self.assertEqual(self.emit.call_args.args[2]["known_tokens"], 47)

    def test_new_evidence_is_not_a_segment_receipt_and_duplicates_do_not_renew_it(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        budget = ExecutionBudget(self.run, self.emit)
        budget.start_segment(None)
        page = {"path": "design", "sha256": "v1", "offset": 0, "end": 10}
        clock.return_value = 1200
        budget("knowledge_read", "", page)
        clock.return_value = 2400
        budget._check_budget()
        budget("knowledge_read", "", dict(page, offset=10, end=20))
        clock.return_value = 3600
        budget._check_budget()
        with self.assertRaisesRegex(GraphBudgetExceeded, "没有近期新增"):
            budget.require_progress(snapshot(1000))
        budget("knowledge_read", "", page)
        budget("knowledge_read", "", dict(page, offset=20, end=20))
        budget("knowledge_read", "", dict(page, reused=True, sha256="v2"))
        clock.return_value = 4200
        with self.assertRaisesRegex(GraphStalled, "30 分钟"):
            budget._check_budget()

    def test_non_code_evidence_counts_once_per_target_not_per_invocation(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        assets = [{"path": "a", "sha256": "1"}, {"path": "b", "sha256": "2"}]
        probe = {"entry": "index.html", "viewport": "mobile", "exit_code": 0, "directory": "first"}
        for kind, first, repeat in (
            ("assets_inspected", {"assets": assets}, {"assets": list(reversed(assets))}),
            ("import_gameplay_probed", probe, dict(probe, directory="next")),
            ("import_baseline_checked", {"ready": True, "build_sha256": "a"},
             {"development_ready": True, "build_sha256": "a"}),
        ):
            with self.subTest(kind=kind):
                clock.return_value = 0
                budget = ExecutionBudget(dict(self.run, stage="prototype"), self.emit)
                budget.start_segment(None)
                clock.return_value = 1500
                budget(kind, "", first)
                clock.return_value = 3000
                budget._check_budget()
                budget(kind, "", repeat)
                clock.return_value = 3300
                with self.assertRaisesRegex(GraphStalled, "30 分钟"):
                    budget._check_budget()
                self.assertFalse(budget.receipts)

    def test_long_image_and_milestone_finish_before_next_boundary(self):
        clock = self.enterContext(patch.object(execution_budget, "monotonic", return_value=0))
        budget = ExecutionBudget(dict(self.run, stage="art"), self.emit)
        budget.start_segment(None)
        image = {"path": "art.png", "sha256": "a"}
        budget("image_generation_started", "", {"destination": image["path"]})
        clock.return_value = 2100
        budget("image_usage_reported", "", {"usage": {"total_tokens": 10}})
        budget("image_generated", "", image)
        budget._check_budget()
        budget.require_progress(snapshot(1000))
        clock.return_value += 600
        budget.start_segment(snapshot(1000), continuation=True)
        clock.return_value += 1200
        budget("image_generated", "", image)
        with self.assertRaisesRegex(GraphStalled, "30 分钟"):
            budget._check_budget()

        version = ExecutionBudget(dict(self.run, checkpoint_thread_id="probe:version:2"), self.emit)
        version.start_segment(None)
        clock.return_value += 2100
        receipt = {"index": 1, "source_sha256": "v2", "report_sha256": "report"}
        version("milestone_submitted", "", receipt)
        version._check_budget()
        clock.return_value += 1800
        version("milestone_submitted", "", receipt)
        with self.assertRaises(GraphStalled):
            version._check_budget()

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
