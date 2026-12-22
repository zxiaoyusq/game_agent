"""运行协程的启动失败、提前取消、关停归属和人工答复交接。"""

import asyncio
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.services.workflow import engine, pipeline, run_store, runs
from tests.test_workflow_pipeline import simple_plan


class WorkerLifecycleTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(engine, "ROOT", root))
        self.enterContext(patch.object(engine, "STORE", root / "data/workflow"))
        self.enterContext(patch.object(engine, "KNOWLEDGE_DIR", root / "knowledge"))
        self.enterContext(patch.dict(engine.WORKERS, clear=True))
        self.enterContext(patch.dict(engine._ACTIVE_ATTEMPTS, clear=True))
        self.enterContext(patch.dict(pipeline.PIPELINES, clear=True))
        self.addAsyncCleanup(engine.shutdown_workers, persist=False)
        self.project_id = engine.create_project("任务生命周期", "", "games/demo", [])["id"]

    async def hold(self, *args, **kwargs):
        await asyncio.Event().wait()

    def status(self, run_id):
        run = engine.load("runs", run_id)
        stage = engine.load("projects", self.project_id)["stages"][0]
        self.assertEqual((stage["run_id"], stage["status"]), (run_id, run["status"]))
        return run["status"]

    async def test_workspace_error_fails_and_unregisters_before_model_call(self):
        run_id = engine.start_run(self.project_id, "prototype")["id"]
        with patch.object(engine, "resolve_workspace", side_effect=ValueError("工作目录已移动")), \
                patch.object(engine, "collect_artifacts") as collect:
            await engine.WORKERS[run_id]
        self.assertEqual(self.status(run_id), "failed")
        run = engine.load("runs", run_id)
        self.assertIn("工作目录已移动", run["error"])
        self.assertEqual(run["events"][-1]["type"], "failed")
        collect.assert_not_called()
        self.assertNotIn(run_id, engine.WORKERS)

    async def test_cancel_before_first_step_survives_shutdown(self):
        # 两次调用之间绝不让出事件循环，确保协程尚未进入 try 块。
        run_id = engine.start_run(self.project_id, "prototype")["id"]
        await engine.cancel_run(run_id)
        self.assertNotIn(run_id, engine.WORKERS)
        await engine.shutdown_workers()
        self.assertEqual(self.status(run_id), "cancelled")

    async def test_shutdown_before_first_step_allows_next_attempt(self):
        run_id = engine.start_run(self.project_id, "prototype")["id"]
        await engine.shutdown_workers()
        self.assertEqual(self.status(run_id), "interrupted")
        self.assertNotIn(run_id, engine.WORKERS)
        retry = engine.resume_run(run_id)
        self.assertEqual(retry["attempt"], 2)
        await engine.cancel_run(run_id, expected_attempt=2)

    async def test_user_cancel_in_progress_wins_over_shutdown(self):
        entered, closing, finish = asyncio.Event(), asyncio.Event(), asyncio.Event()

        async def worker(run_id, resume=False):
            entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                closing.set()
                await finish.wait()

        with patch.object(engine, "execute_run", worker):
            run_id = engine.start_run(self.project_id, "prototype")["id"]
            await asyncio.wait_for(entered.wait(), 5)
            cancel = asyncio.create_task(engine.cancel_run(run_id))
            await asyncio.wait_for(closing.wait(), 5)
            asyncio.get_running_loop().call_soon(finish.set)
            await engine.shutdown_workers()
            await cancel
        self.assertEqual(self.status(run_id), "cancelled")
        self.assertFalse(engine.WORKERS)
        self.assertFalse(engine._ACTIVE_ATTEMPTS)

    async def test_pipeline_shutdown_preserves_new_question(self):
        project = engine.create_project("全流程提问", "", "games/plan", [], production_plan=simple_plan())
        pipeline.start_pipeline(project["id"])
        run = engine.start_run(project["id"], "prototype", pipeline_id=project["pipeline"]["id"])
        pipeline.update_pipeline(project["id"], run_id=run["id"])
        engine.set_status(run["id"], "awaiting_input", interrupts=[{"id": "name", "value": "名称"}])
        await engine.shutdown_workers()
        self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "awaiting_input")
        self.assertEqual(engine.load("runs", run["id"])["status"], "awaiting_input")
        self.assertFalse(pipeline.PIPELINES)

    async def test_missing_transition_run_does_not_block_recovery(self):
        project = engine.create_project("阶段切换", "", "games/plan", [], production_plan=simple_plan())
        pipeline.update_pipeline(project["id"], status="running", run_id="next-stage")
        pipeline.recover_pipelines()
        self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "interrupted")
        self.assertFalse(pipeline.PIPELINES)

    async def test_shutdown_preserves_question_and_drops_old_worker(self):
        # 模拟人工提问刚落库，检查点连接仍在退出，服务此时关停。
        run_id = engine.start_run(self.project_id, "prototype")["id"]
        engine.set_status(run_id, "awaiting_input", interrupts=[{"id": "color", "value": "选择颜色"}])
        await engine.shutdown_workers()
        self.assertEqual(self.status(run_id), "awaiting_input")
        self.assertNotIn(run_id, engine.WORKERS)
        answered = pipeline.answer_run(run_id, {"color": "蓝色"})
        self.assertEqual((answered["status"], answered["attempt"]), ("queued", 1))
        await engine.cancel_run(run_id)

    async def test_shutdown_only_releases_old_attempt(self):
        entered = asyncio.Event()

        async def worker(run_id, resume=False):
            entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                # 另一执行者已提交下一轮，此时旧协程才完成清理。
                engine.set_status(run_id, "queued", attempt=2)

        with patch.object(engine, "execute_run", worker):
            run_id = engine.start_run(self.project_id, "prototype")["id"]
            await asyncio.wait_for(entered.wait(), 5)
            await engine.shutdown_workers()
        self.assertEqual(self.status(run_id), "queued")
        self.assertNotIn(run_id, engine.WORKERS)

    async def test_ownership_loss_cancels_without_storage_access(self):
        project = engine.create_project("调度器", "", "games/plan", [], production_plan=simple_plan())
        pipeline.start_pipeline(project["id"])
        run_id = engine.start_run(self.project_id, "prototype")["id"]
        # 失去数据库锁后，原进程只能关闭本地任务，状态交给新所有者恢复。
        with patch.object(engine, "load", side_effect=AssertionError("不应读取业务记录")), \
                patch.object(engine, "set_status", side_effect=AssertionError("不应写入运行状态")), \
                patch.object(pipeline, "update_pipeline", side_effect=AssertionError("不应写入流程状态")):
            await engine.shutdown_workers(persist=False)
        self.assertFalse(engine.WORKERS)
        self.assertFalse(pipeline.PIPELINES)
        self.assertEqual(self.status(run_id), "queued")
        self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "running")

    async def test_failed_dispatch_replays_interruption_and_accepts_explicit_resume(self):
        """提交回执保留，断线重试不能再调用一次模型或消耗下一轮。"""
        with patch.object(engine, "start_worker", side_effect=RuntimeError("派发失败")) as start:
            with self.assertRaisesRegex(RuntimeError, "派发失败"):
                await engine.run_control(engine.start_run, self.project_id, "prototype", request_id="start")
            first = engine.start_run(self.project_id, "prototype", request_id="start")
            run_id = first["id"]
            self.assertEqual((first["status"], self.status(run_id)), ("interrupted", "interrupted"))
            with self.assertRaisesRegex(RuntimeError, "派发失败"):
                engine.resume_run(run_id, request_id="resume")
            second = engine.resume_run(run_id, request_id="resume")
            self.assertEqual((second["status"], second["attempt"]), ("interrupted", 2))
            self.assertEqual(start.call_count, 2)
        self.assertFalse(engine.WORKERS)
        self.assertEqual([e["type"] for e in second["events"]].count("interrupted"), 2)
        with patch.object(engine, "execute_run", AsyncMock(side_effect=self.hold)) as execute:
            third = await engine.run_control(engine.resume_run, run_id, request_id="retry")
            self.assertEqual(third["attempt"], 3)
            self.assertIs(engine.WORKERS[run_id].get_loop(), asyncio.get_running_loop())
            await asyncio.sleep(0)
            execute.assert_awaited_once_with(run_id, resume=True)

    async def test_failed_answer_dispatch_preserves_input_and_retracts_partially_started_worker(self):
        project = engine.create_project("答复派发失败", "", "games/plan", [], production_plan=simple_plan())
        pid = project["id"]
        pipeline.start_pipeline(pid)
        run_id = engine.start_run(pid, "prototype", pipeline_id=project["pipeline"]["id"])["id"]
        engine.set_status(run_id, "awaiting_input", interrupts=[{"id": "color", "value": "配色"}])
        await engine.shutdown_workers()
        answer = {"color": "蓝色"}
        with patch.object(pipeline, "launch", side_effect=RuntimeError("调度器故障")), \
                patch.object(engine, "execute_run", new_callable=AsyncMock) as execute:
            with self.assertRaisesRegex(RuntimeError, "调度器故障"):
                await engine.run_control(pipeline.answer_run, run_id, answer, request_id="answer")
            await asyncio.sleep(0)
            execute.assert_not_awaited()
            replay = pipeline.answer_run(run_id, answer, request_id="answer")
        self.assertFalse(engine.WORKERS)
        self.assertFalse(engine._ACTIVE_ATTEMPTS)
        self.assertEqual((replay["status"], replay["pending_answers"]), ("interrupted", answer))
        current = engine.load("projects", pid)
        self.assertEqual((current["pipeline"]["status"], current["stages"][0]["status"]),
                         ("interrupted", "interrupted"))
        self.assertEqual(len(current["human_answers"]), 1)
        self.assertEqual(len(replay["answer_submissions"]), 1)

    async def test_scheduler_dispatch_failure_stops_queued_child_but_not_unrelated_submissions(self):
        project = engine.create_project("恢复计划", "", "games/plan", [], production_plan=simple_plan())
        pid = project["id"]
        with patch.object(pipeline, "launch", side_effect=RuntimeError("未提交")):
            with self.assertRaisesRegex(RuntimeError, "未提交"):
                pipeline.start_pipeline(pid)
        self.assertEqual(engine.load("projects", pid)["pipeline"]["status"], "draft")
        pipeline.start_pipeline(pid)
        run_id = engine.start_run(pid, "prototype", pipeline_id=project["pipeline"]["id"])["id"]
        await engine.shutdown_workers()
        launch, main = pipeline.launch, threading.get_ident()

        def fail_after_commit(project_id):
            if threading.get_ident() == main:
                raise RuntimeError("提交后派发失败")
            return launch(project_id)

        def submit():
            pipeline.resume_pipeline(pid)
            engine.start_run(self.project_id, "prototype", request_id="independent")

        with patch.object(pipeline, "launch", side_effect=fail_after_commit), patch.object(engine, "execute_run", self.hold):
            with self.assertRaisesRegex(RuntimeError, "提交后派发失败"):
                await engine.run_control(submit)
        self.assertEqual(engine.load("projects", pid)["pipeline"]["status"], "interrupted")
        self.assertEqual(engine.load("runs", run_id)["status"], "interrupted")
        self.assertNotIn(run_id, engine.WORKERS)
        self.assertNotIn(pid, pipeline.PIPELINES)
        other = engine.start_run(self.project_id, "prototype", request_id="independent")
        self.assertIn(other["id"], engine.WORKERS)

    async def test_unexpected_worker_and_scheduler_exit_await_explicit_resume(self):
        worker = AsyncMock(side_effect=RuntimeError("协程意外退出"))
        with patch.object(engine, "execute_run", worker):
            run_id = engine.start_run(self.project_id, "prototype")["id"]
            with self.assertRaisesRegex(RuntimeError, "意外退出"):
                await engine.WORKERS[run_id]
        self.assertEqual(self.status(run_id), "interrupted")
        project = engine.create_project("调度器意外退出", "", "games/plan", [], production_plan=simple_plan())
        pid = project["id"]
        pipeline.start_pipeline(pid)
        scheduler = pipeline.PIPELINES[pid]
        scheduler.cancel()
        await asyncio.gather(scheduler, return_exceptions=True)
        self.assertEqual(engine.load("projects", pid)["pipeline"]["status"], "interrupted")
        self.assertNotIn(pid, pipeline.PIPELINES)

    async def _delay_dispatch(self):
        """在真实提交后、返回主循环前拦住工作线程，稳定复现并发窗口。"""
        submitted, finish = threading.Event(), threading.Event()

        def submit():
            run = engine.start_run(self.project_id, "prototype")
            submitted.set()
            finish.wait(5)
            return run

        self.enterContext(patch.object(engine, "execute_run", self.hold))
        request = asyncio.create_task(engine.run_control(submit))
        self.assertTrue(await asyncio.to_thread(submitted.wait, 5))
        return request, finish, engine.load("projects", self.project_id)["stages"][0]["run_id"]

    async def test_delayed_thread_dispatch_cannot_replace_resumed_attempt(self):
        """第二次执行已在其他入口开始，第一次的登记才回到事件循环。"""
        request, finish, run_id = await self._delay_dispatch()
        try:
            await engine.cancel_run(run_id)
            engine.resume_run(run_id)
            replacement = engine.WORKERS[run_id]
        finally:
            finish.set()
        await request
        self.assertIs(engine.WORKERS[run_id], replacement)
        self.assertEqual(engine._ACTIVE_ATTEMPTS[replacement], 2)

    async def test_client_disconnect_still_dispatches_committed_work(self):
        request, finish, run_id = await self._delay_dispatch()
        request.cancel()
        finish.set()
        with self.assertRaises(asyncio.CancelledError):
            await request
        self.assertIn(run_id, engine.WORKERS)
        self.assertFalse(runs._CONTROLS)

    async def test_shutdown_during_dispatch_never_starts_a_new_worker(self):
        request, finish, run_id = await self._delay_dispatch()
        try:
            await engine.shutdown_workers()
        finally:
            finish.set()
        await request
        self.assertNotIn(run_id, engine.WORKERS)
        self.assertEqual(self.status(run_id), "interrupted")

    async def test_lost_owner_drops_pending_registration_without_writing(self):
        request, finish, run_id = await self._delay_dispatch()
        try:
            await engine.shutdown_workers(persist=False)
        finally:
            finish.set()
        await request
        self.assertNotIn(run_id, engine.WORKERS)
        self.assertEqual(self.status(run_id), "queued")
        engine.recover_interrupted_runs()
        self.assertEqual(self.status(run_id), "interrupted")

    async def test_pipeline_cancel_never_replays_historical_events(self):
        project = engine.create_project("轻量取消", "", "games/plan", [], production_plan=simple_plan())
        pid = project["id"]
        pipeline.start_pipeline(pid)
        run = engine.start_run(pid, "prototype", pipeline_id=project["pipeline"]["id"])
        with patch.object(run_store, "load", side_effect=AssertionError("取消不应回放项目事件")):
            await engine.cancel_pipeline(pid)
        self.assertEqual(engine.load("runs", run["id"])["status"], "cancelled")
