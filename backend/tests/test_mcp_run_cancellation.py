"""经 MCP 验证取消请求的执行次数、持久去重和全流程归属。"""

import asyncio
import unittest
from unittest.mock import patch

from app.services.workflow import engine
from tests import test_mcp, test_workflow_pipeline


class RunCancellationTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    start = test_mcp.MCPTests.start

    async def test_cancel_replay_and_first_late_delivery_after_resume(self):
        async with self.client() as client:
            run = await self.start(client)
            run_id = run["id"]
            # 历史记录可能未写 attempt；读取与首次取消须使用同一默认次数。
            record = engine.load("runs", run_id)
            record.pop("attempt")
            engine.save("runs", record)
            self.assertEqual((await self.call(client, "get_run", run_id=run_id))["attempt"], 1)
            first = await self.call(client, "cancel_run", run_id=run_id, request_id="cancel-one")
            self.assertEqual(first["status"], "cancelled")
            self.assertEqual(await self.call(client, "cancel_run", run_id=run_id), first)
            resumed = await self.call(client, "resume_run", run_id=run_id, request_id="resume-one")
            self.assertEqual(resumed["attempt"], 2)
            worker = engine.WORKERS[run_id]

        async with self.client() as client:
            # 重连复用同一收据可成功返回当前状态；不同参数不能重用原标识。
            replay = await self.call(client, "cancel_run", run_id=run_id, expected_attempt=1, request_id="cancel-one")
            self.assertEqual(replay, resumed)
            conflict = await client.call_tool("cancel_run", {"run_id": run_id, "request_id": "cancel-one",
                                                              "expected_attempt": 2}, raise_on_error=False)
            self.assertTrue(conflict.is_error)
            self.assertIn("不同参数", conflict.content[0].text)
            for arguments in ({}, {"request_id": "first-late"}, {"expected_attempt": 1}, {"expected_attempt": 3}):
                with self.subTest(arguments=arguments):
                    late = await client.call_tool("cancel_run", {"run_id": run_id, **arguments}, raise_on_error=False)
                    self.assertTrue(late.is_error)
                    self.assertIn("expected_attempt", late.content[0].text)
            self.assertIs(engine.WORKERS[run_id], worker)
            self.assertFalse(worker.done())
            self.assertEqual(await self.call(client, "get_run", run_id=run_id), resumed)
            stopped = await self.call(client, "cancel_run", run_id=run_id, expected_attempt=2, request_id="cancel-two")
            self.assertEqual((stopped["status"], stopped["attempt"]), ("cancelled", 2))
        receipts = engine.load("projects", self.project["id"])["remote_operations"]
        self.assertEqual([item["request_id"] for item in receipts], ["cancel-one", "cancel-two"])
        # 历史收据仍受项目权限限制。
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool("cancel_run", {"run_id": run_id, "request_id": "cancel-one"},
                                            raise_on_error=False)
            self.assertTrue(denied.is_error)
            self.assertIn("无权", denied.content[0].text)

    async def test_pipeline_child_cancel_requires_matching_current_run_pipeline_and_attempt(self):
        project = engine.create_project("归属测试", "", None, [], production_plan=test_workflow_pipeline.simple_plan())
        async with self.client() as client:
            await self.call(client, "start_pipeline", project_id=project["id"], request_id="start-plan")
            owner = (await self.call(client, "get_project", project_id=project["id"]))["pipeline"]
            run_id = owner["run_id"]
            current = engine.load("runs", run_id)
            # 即使历史记录仍标为活动，旧流程 ID 或同一流程的非当前阶段都不能取消当前项目。
            for stale in ({**current, "id": "past-stage"}, {**current, "pipeline_id": "past-plan"}):
                with self.subTest(stale=stale["id"]):
                    engine.save("runs", stale)
                    rejected = await client.call_tool("cancel_run", {"run_id": stale["id"]}, raise_on_error=False)
                    self.assertTrue(rejected.is_error)
                    self.assertIn("当前全流程", rejected.content[0].text)
                    self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "running")
            engine.save("runs", current)
            # 旧版本或手动开始的阶段也可能已被流水线接管，由当前 run_id 精确定位。
            current.pop("pipeline_id")
            engine.save("runs", current)
            # 测试夹具中的历史阶段已经结束，恢复前清除其模拟的活动状态。
            engine.set_status("past-stage", "interrupted")
            stopped = await self.call(client, "cancel_run", run_id=run_id, request_id="cancel-child")
            self.assertEqual(stopped["status"], "cancelled")
            self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "cancelled")
            await self.call(client, "resume_pipeline", project_id=project["id"], request_id="resume-plan")
            current = await self.call(client, "get_run", run_id=run_id)
            self.assertEqual(current["attempt"], 2)
            replay = await self.call(client, "cancel_run", run_id=run_id, request_id="cancel-child")
            self.assertEqual(replay, current)
            rejected = await client.call_tool("cancel_run", {"run_id": run_id}, raise_on_error=False)
            self.assertTrue(rejected.is_error)
            self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "running")
            await self.call(client, "cancel_run", run_id=run_id, expected_attempt=current["attempt"])
            self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "cancelled")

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
                stopping = asyncio.create_task(self.call(client, "cancel_run", run_id=run["id"], request_id="racing"))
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

        async def cleanup_fails():
            entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                raise RuntimeError("模拟模型连接关闭失败")

        with patch.object(engine, "execute_run", self.real_execute), patch.object(engine, "inspect_runtime", cleanup_fails):
            run = engine.start_run(self.project["id"], "prototype", model_provider="codex-login")
            await asyncio.wait_for(entered.wait(), 5)
            async with self.client() as client:
                stopped = await self.call(client, "cancel_run", run_id=run["id"], request_id="cancel-current")
            self.assertEqual(stopped["status"], "cancelled")
            self.assertNotIn(run["id"], engine.WORKERS)

    async def check_worker_cleanup_after_answer(self, *, raise_cleanup_error):
        entered, cleaning, finish = asyncio.Event(), asyncio.Event(), asyncio.Event()

        async def interrupted_runtime():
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
                stopping = asyncio.create_task(self.call(client, "cancel_run", run_id=run_id, request_id="old-worker"))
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
                self.assertEqual(result, answered)
                self.assertIs(engine.WORKERS[run_id], replacement)
                self.assertFalse(replacement.done())
