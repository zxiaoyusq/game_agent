"""经 MCP 验证取消请求的执行次数、持久去重和全流程归属。"""

import asyncio
import unittest
from unittest.mock import patch

from app.services.workflow import engine, answers_service, remote_actions
from app.services.workflow.submissions import describe_submission
from tests import test_mcp, test_workflow_pipeline


class RunCancellationTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    start = test_mcp.MCPTests.start

    async def test_resume_standalone_with_a_new_model_binds_the_selection_to_the_receipt(self):
        """模型取自独立运行。无效选择不消耗轮次，同参数重连只返回原收据。"""
        original = "claude-sonnet-5-5-kiro"
        selected = "gpt-6.2-sol"
        run = engine.start_run(self.project["id"], "art", "保留已有美术继续换皮", execution_mode="standalone",
                               model_provider="api-key", model_id=original)
        async with self.client() as client:
            capabilities = await self.call(client, "get_capabilities")
            self.assertTrue(capabilities["workflow_features"]["resume_model_selection"])
            first = await self.call(client, "get_run", run_id=run["id"])
            stopped = await self.call(client, "cancel_task", target=first["control_target"], request_id="stop-art")
            arguments = {"target": stopped["control_target"], "request_id": "switch-art"}
            invalid = await client.call_tool("resume_task", {**arguments, "model_id": "missing-model"}, raise_on_error=False)
            self.assertTrue(invalid.is_error)
            unchanged = await self.call(client, "get_run", run_id=run["id"])
            self.assertEqual((unchanged["attempt"], unchanged["model_id"], unchanged["status"]), (1, original, "cancelled"))
            # 仅传 model_id，应继承运行的 API 来源，即便该项目默认是 Codex 登录。
            resumed = await self.call(client, "resume_task", **arguments, model_id=selected)
            self.assertEqual((resumed["id"], resumed["attempt"], resumed["model_provider"], resumed["model_id"]),
                             (run["id"], 2, "api-key", selected))
            self.assertFalse(resumed["replayed"])
            details = await self.call(client, "get_run", run_id=run["id"], after_event=stopped["event_cursor"])
            event = next(item for item in details["events"] if item["type"] == "resumed")
            self.assertEqual(event["data"], {"attempt": 2, "previous_model_id": original, "previous_model_provider": "api-key",
                                             "model_id": selected, "model_provider": "api-key", "model_changed": True})
            worker = engine.WORKERS[run["id"]]

        async with self.client() as client:
            replay = await self.call(client, "resume_task", **arguments, model_id=selected)
            self.assertTrue(replay["replayed"])
            self.assertEqual(replay["control_target"], resumed["control_target"])
            for altered in ({}, {"model_id": original}, {"model_id": selected, "model_provider": "api-key"}):
                conflict = await client.call_tool("resume_task", {**arguments, **altered}, raise_on_error=False)
                self.assertTrue(conflict.is_error)
                self.assertIn("不同参数", conflict.content[0].text)
            stale = await client.call_tool("resume_task", {**arguments, "request_id": "late", "model_id": selected},
                                           raise_on_error=False)
            self.assertTrue(stale.is_error)
            self.assertIs(engine.WORKERS[run["id"]], worker)
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)


    async def test_cancel_replay_and_first_late_delivery_after_resume(self):
        async with self.client() as client:
            run = await self.start(client)
            run_id = run["id"]
            # 历史记录可能未写 attempt；读取与首次取消须使用同一默认次数。
            record = engine.load("runs", run_id)
            record.pop("attempt")
            engine.save("runs", record)
            first_target = (await self.call(client, "get_run", run_id=run_id))["control_target"]
            self.assertEqual(first_target, {"kind": "run", "run_id": run_id, "attempt": 1})
            first = await self.call(client, "cancel_task", target=first_target, request_id="cancel-one")
            self.assertEqual((first["status"], first["affected_target"]), ("cancelled", first_target))
            self.assertFalse(first["replayed"])
            resumed = await self.call(client, "resume_task", target=first["control_target"], request_id="resume-one")
            self.assertEqual(resumed["attempt"], 2)
            worker = engine.WORKERS[run_id]

        async with self.client() as client:
            # 重连可重放已受理的同一次操作，初次迟到或改参数的操作不得修改最新执行。
            for name, key in (("cancel_task", "cancel-one"), ("resume_task", "resume-one")):
                replay = await self.call(client, name, target=first_target, request_id=key)
                self.assertEqual(replay["control_target"], resumed["control_target"])
                self.assertTrue(replay["replayed"])
                conflict = await client.call_tool(name, {"target": resumed["control_target"], "request_id": key},
                                                  raise_on_error=False)
                self.assertTrue(conflict.is_error)
                self.assertIn("不同参数", conflict.content[0].text)
            for invalid in (first_target, {**first_target, "attempt": 3}, {**first_target, "attempt": True},
                            {"kind": "run", "run_id": run_id},
                            {**first_target, "project_id": self.project["id"]}):
                with self.subTest(target=invalid):
                    late = await client.call_tool("cancel_task", {"target": invalid, "request_id": "first-late"},
                                                  raise_on_error=False)
                    self.assertTrue(late.is_error)
            self.assertIs(engine.WORKERS[run_id], worker)
            self.assertFalse(worker.done())
            stopped = await self.call(client, "cancel_task", target=resumed["control_target"], request_id="cancel-two")
            self.assertEqual((stopped["status"], stopped["attempt"]), ("cancelled", 2))
        receipts = engine.load("projects", self.project["id"])["remote_operations"]
        self.assertEqual([item["request_id"] for item in receipts], ["cancel-one", "resume-one", "cancel-two"])
        # 已完成的收据仍须重新鉴权。
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool("cancel_task", {"target": first_target, "request_id": "cancel-one"},
                                            raise_on_error=False)
            self.assertTrue(denied.is_error)
            self.assertIn("无权", denied.content[0].text)


    async def test_resume_from_another_entry_while_old_worker_is_finishing(self):
        """在等待取消完成期间由另一入口恢复，旧取消返回最新状态并保留新 worker。"""
        cleaning = asyncio.Event()
        finish = asyncio.Event()

        async def execute(run_id, resume=False):
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                if not resume:
                    engine.set_status(run_id, "cancelled")
                    cleaning.set()
                    await finish.wait()
                raise

        with patch.object(engine, "execute_run", execute):
            async with self.client() as client:
                run = await self.start(client)
                stopping = asyncio.create_task(self.call(client, "cancel_task", target=run["control_target"], request_id="racing"))
                try:
                    await asyncio.wait_for(cleaning.wait(), 5)
                    # 网页接口及自动调度与 MCP 共用引擎，不经过 MCP 会话锁。
                    engine.resume_run(run["id"])
                    replacement = engine.WORKERS[run["id"]]
                finally:
                    finish.set()
                result = await asyncio.wait_for(stopping, 5)
                self.assertEqual((result["attempt"], result["status"]), (2, "queued"))
                self.assertIs(engine.WORKERS[run["id"]], replacement)
                self.assertFalse(replacement.done())

    async def test_worker_finishing_after_an_answer_preserves_the_same_attempt(self):
        """HITL 答复延续原轮次，实际旧协程的取消回写与 finally 均不得移除答复启动的新 worker。"""
        await self.check_worker_cleanup_after_answer(raise_cleanup_error=False)

    async def test_checkpoint_cleanup_error_cannot_fail_the_worker_started_by_an_answer(self):
        """检查点清理将 CancelledError 转为 RuntimeError，也只能结束被取消的旧协程。"""
        await self.check_worker_cleanup_after_answer(raise_cleanup_error=True)

    async def test_current_worker_cleanup_error_still_completes_requested_cancellation(self):
        entered = asyncio.Event()

        async def cleanup_fails(model_id):
            entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                raise RuntimeError("模拟模型连接关闭失败")

        with patch.object(engine, "execute_run", self.real_execute), patch.object(engine, "inspect_runtime", cleanup_fails):
            run = engine.start_run(self.project["id"], "prototype", model_provider="codex-login")
            await asyncio.wait_for(entered.wait(), 5)
            async with self.client() as client:
                target = (await self.call(client, "get_run", run_id=run["id"]))["control_target"]
                stopped = await self.call(client, "cancel_task", target=target, request_id="cancel-current")
            self.assertEqual(stopped["status"], "cancelled")
            self.assertNotIn(run["id"], engine.WORKERS)

    async def check_worker_cleanup_after_answer(self, *, raise_cleanup_error):
        entered, cleaning, finish = asyncio.Event(), asyncio.Event(), asyncio.Event()

        async def interrupted_runtime(model_id):
            entered.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                # 模拟已公开问题的图正在异步关闭检查点，期间允许从另一入口回答。
                engine.set_status(run_id, "awaiting_input", interrupts=[{"id": "color", "value": "请选择颜色"}])
                cleaning.set()
                await finish.wait()
                if raise_cleanup_error:
                    raise RuntimeError("模拟旧检查点清理失败")
                raise

        with patch.object(engine, "execute_run", self.real_execute), patch.object(engine, "inspect_runtime", interrupted_runtime):
            run_id = engine.start_run(self.project["id"], "prototype", model_provider="codex-login")["id"]
            await asyncio.wait_for(entered.wait(), 5)
            async with self.client() as client:
                target = (await self.call(client, "get_run", run_id=run_id))["control_target"]
                stopping = asyncio.create_task(self.call(client, "cancel_task", target=target, request_id="old-worker"))
                try:
                    await asyncio.wait_for(cleaning.wait(), 5)
                    with patch.object(engine, "execute_run", self.hold_execution):
                        answered = await self.call(client, "answer_questions", run_id=run_id, request_id="answer-color",
                                                   answers={"color": "蓝色"})
                        replacement = engine.WORKERS[run_id]
                finally:
                    finish.set()
                result = await asyncio.wait_for(stopping, 5)
                self.assertEqual((answered["attempt"], answered["status"]), (1, "queued"))
                self.assertEqual(result["control_target"], answered["control_target"])
                self.assertIs(engine.WORKERS[run_id], replacement)
                self.assertFalse(replacement.done())
