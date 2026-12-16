"""运行协程的启动失败、提前取消、关停归属和人工答复交接。"""

import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import engine, pipeline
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
