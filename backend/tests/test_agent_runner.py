"""隔离模型调用，核对执行器送入图的内容、事件顺序和中断行为。"""

import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from deepagents import create_deep_agent
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.tools import tool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command, Interrupt

from app.services.workflow import agent_runner


def checkpoint(*questions, next_nodes=(), messages=()):
    # 并发工具可以在同一步各自挂起问题，恢复时必须按 ID 一次性对应。
    interrupts = tuple(Interrupt(id=key, value=value) for key, value in questions)
    return SimpleNamespace(interrupts=interrupts, next=next_nodes, values={"messages": list(messages)})


class AgentRunnerTests(unittest.IsolatedAsyncioTestCase):
    async def test_incremental_review_finishes_only_after_tool_success(self):
        """真实构图，首次提交返回工具错误，第二次成功后不再向模型发第三次请求。"""
        class ReviewModel(FakeMessagesListChatModel):
            def bind_tools(self, tools, **kwargs):
                return self

        @tool
        def submit_recovery_review(summary: str) -> str:
            """核对模拟验收结论。"""
            if summary == "缺失证据":
                raise ValueError("缺少独立验收结果")
            return "已签收"

        def submit(key, summary):
            return AIMessage(content="", tool_calls=[{"id": key, "name": "submit_recovery_review",
                                                       "args": {"summary": summary}}])

        good = submit("ok", "已核对实际结果")
        model = ReviewModel(responses=[submit("bad", "缺失证据"), good, AIMessage(content="多余调用")])
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            run = {"id": "review-check", "stage": "test", "events": [], "validation_policy": "incremental-v1"}
            backend = agent_runner.create_runtime_backend(workspace / "state", run, workspace)
            layers = agent_runner._middleware(run, model, "local", workspace, workspace, Mock(), Mock(), False,
                                              backend=backend)
            graph = create_deep_agent(model=model, tools=[submit_recovery_review], middleware=layers, backend=backend,
                                      checkpointer=InMemorySaver(), subagents=[])
            result = await agent_runner._invoke(graph, run, "提交", resume=False, emit=Mock(), pause=Mock())
        self.assertEqual(result, "已核对实际结果")
        self.assertEqual(model.i, 2)
        reply = ToolMessage(name="submit_recovery_review", tool_call_id="ok", content="已签收")
        self.assertIsNone(agent_runner._review_summary([good, reply.model_copy(update={"status": "error"})]))
        self.assertIsNone(agent_runner._review_summary([good, reply.model_copy(update={"tool_call_id": "old"})]))
        mixed = good.model_copy(update={"tool_calls": good.tool_calls * 2})
        self.assertIsNone(agent_runner._review_summary([mixed, reply]))

    async def invoke(self, *states, answers=None, resume=True, updates=()):
        self.emit, self.pause = Mock(), Mock()
        self.inputs = []
        config = {"configurable": {"thread_id": "run-one"}, "recursion_limit": 1000}

        async def stream(inputs, supplied, *, stream_mode, version, subgraphs):
            self.assertEqual(supplied, config)
            self.assertTrue(subgraphs)
            self.assertEqual(stream_mode, "updates")
            self.assertEqual(version, "v2")
            self.inputs.append(inputs)
            for update in updates:
                yield {"type": "updates", "ns": (), "data": update}

        graph = SimpleNamespace(aget_state=AsyncMock(side_effect=states), astream=stream)
        run = {"id": "run-one", "pending_answers": answers or {}}
        result = await agent_runner._invoke(graph, run, "任务要求", resume=resume, emit=self.emit, pause=self.pause)
        self.assertEqual(graph.aget_state.await_count, len(states))
        for call in graph.aget_state.await_args_list:
            self.assertEqual(call.args, (config,))
        return result

    async def test_fresh_and_empty_checkpoint_submit_one_user_message(self):
        for resume in (False, True):
            with self.subTest(resume=resume):
                states = [checkpoint()] if resume else []
                result = await self.invoke(*states, checkpoint(), resume=resume)
                self.assertEqual(self.inputs, [{"messages": [{"role": "user", "content": "任务要求"}]}])
                self.assertEqual(result, "")  # 无摘要仍要继续验收，不能当作暂停。
                self.pause.assert_not_called()

    async def test_graph_step_limits_for_regular_and_recovery_stages(self):
        """普通阶段共用默认额度，动效任务优先使用对应阶段的专项额度。"""
        cases = [
            ("prototype", False, False, 1000),
            ("art", False, False, 1000),
            ("code", False, False, 1000),
            ("test", False, False, 1000),
            ("art", True, False, 1000),
            ("code", True, False, 450),
            ("test", True, False, 1000),
            ("code", True, True, 1000),
            ("test", True, True, 600),
        ]
        for stage, link, motion, limit in cases:
            with self.subTest(stage=stage, link=link, motion=motion):
                graph = SimpleNamespace(aget_state=AsyncMock(return_value=checkpoint()))
                run = {"id": "recovery", "stage": stage, "link_pipeline": link, "motion_required": motion,
                       "source_import": {"origin": {"recovery": {"runtime_sha256": "a" * 64}}}}
                with patch.object(agent_runner, "_stream", new_callable=AsyncMock) as stream:
                    await agent_runner._invoke(graph, run, "工程适配", resume=False, emit=Mock(), pause=Mock())
                self.assertEqual(stream.await_args.args[1]["recursion_limit"], limit)

    async def test_pending_node_does_not_insert_a_user_message(self):
        await self.invoke(checkpoint(next_nodes=("tools",)), checkpoint())
        self.assertEqual(self.inputs, [None])

    async def test_incomplete_or_obsolete_answers_do_not_advance(self):
        state = checkpoint(("a", "颜色"), ("b", "难度"), next_nodes=("tools",))
        for answers in ({}, {"a": "红"}, {"a": "红", "old": "简单"}, {"a": "红", "b": "简单", "old": "无"}):
            with self.subTest(answers=answers):
                self.assertIsNone(await self.invoke(state, answers=answers))
                self.assertEqual(self.inputs, [])
                self.emit.assert_not_called()
                self.pause.assert_called_once_with([{"id": "a", "value": "颜色"}, {"id": "b", "value": "难度"}],
                                                   new=False)

    async def test_answers_resume_original_interrupts_and_allow_new_questions(self):
        answers = {"b": "简单", "a": "红"}
        result = await self.invoke(checkpoint(("a", "颜色"), ("b", "难度")), checkpoint(("c", "背景")),
                                   answers=answers, updates=[{"__interrupt__": ()}])
        self.assertIsNone(result)
        self.assertEqual(len(self.inputs), 1)
        self.assertIsInstance(self.inputs[0], Command)
        self.assertEqual(self.inputs[0].resume, answers)
        self.pause.assert_called_once_with([{"id": "c", "value": "背景"}], new=True)
        self.assertEqual([call.args[0] for call in self.emit.call_args_list], ["graph_segment_started"])

    async def test_update_order_and_final_non_tool_summary(self):
        answer = AIMessage(content="本次交付")
        tool = AIMessage(content="调用工具", tool_calls=[{"id": "one", "name": "read_file", "args": {}}])
        events = [{"model": {"messages": [answer, tool]}}, {"tools": {"messages": [{"text": "已读"}]}}]
        result = await self.invoke(checkpoint(messages=[answer, tool]), resume=False, updates=events)
        self.assertEqual(result, "本次交付")
        self.assertEqual([call.args[2] for call in self.emit.call_args_list if call.args[0] == "graph_update"], [
            {"node": "model", "message": answer.model_dump(mode="json")},
            {"node": "model", "message": tool.model_dump(mode="json")},
            {"node": "tools", "message": {"text": "已读"}},
        ])

    def test_transport_and_model_handoff_order(self):
        workspace = Path(self.enterContext(tempfile.TemporaryDirectory()))
        model = SimpleNamespace(use_responses_api=True)
        for transport in ("openai", "anthropic", "codex-login", "deepseek"):
            for changed in (True, False):
                with self.subTest(transport=transport, changed=changed):
                    provider = "codex-login" if transport == "codex-login" else "api-key"
                    run = {"provider": provider, "model": "test-model", "stage": "art",
                           "events": [{"type": "resumed", "data": {"model_changed": changed}}]}
                    backend = agent_runner.create_runtime_backend(workspace / "state", {"id": "test"}, workspace)
                    layers = agent_runner._middleware(run, model, transport, workspace, workspace, Mock(), Mock(), True,
                                                      backend=backend)
                    expected = ["FilesystemMiddleware", "TodoListMiddleware", "recover_tool_errors"]
                    if transport in {"openai", "anthropic"}:
                        expected.append("compact_visual_context")
                    expected.append("CheckpointImageMiddleware")
                    if changed:
                        expected.append("adapt_model_handoff")
                    if transport == "openai":
                        expected.append("move_tool_images")
                    self.assertEqual([layer.name for layer in layers], expected)
