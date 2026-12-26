"""验证真实目录锁、重复启动时任务不变，以及异常退出后的恢复。"""

import asyncio
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app import lifespan
from app.services.workflow import engine


class WorkflowInstanceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.store = self.root / "backend/data/workflow"
        # 恢复代码正常运行，但只能看到本测试的工程、运行记录和资料导入桩。
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.enterContext(patch.object(engine, "STORE", self.store))
        self.skills = self.enterContext(patch.object(lifespan, "import_skill_library"))
        self.library = self.enterContext(patch.object(lifespan, "import_production_library"))

    async def test_intake_recovery_and_shutdown_follow_workflow_ownership(self):
        # 正式服务进入生命周期后才恢复排队任务，退出时先停止受理，避免并发派发新执行。
        intake = AsyncMock()
        verifier = object()
        app = SimpleNamespace(state=SimpleNamespace(task_intake=intake, task_mcp_verifier=verifier))
        async with lifespan.backend_lifespan(app):
            intake.recover.assert_awaited_once_with(verifier)
            intake.shutdown.assert_not_awaited()
            with self.assertRaisesRegex(RuntimeError, "另一个后端实例"):
                async with lifespan.backend_lifespan(app):
                    self.fail("重复进程不得再次恢复同一任务")
        intake.shutdown.assert_awaited_once()
        intake.recover.assert_awaited_once()

    async def test_second_lifespan_cannot_interrupt_live_run(self):
        async with lifespan.backend_lifespan(None):
            engine.save("projects", {"id": "demo", "workspace": "games/demo", "created_at": engine.now(),
                                     "stages": [{"id": "art", "run_id": "drawing"}]})
            engine.save("runs", {"id": "drawing", "project_id": "demo", "stage": "art",
                                 "status": "running", "events": [], "updated_at": engine.now()})
            path = self.store / "runs/drawing.json"
            original = path.read_bytes()
            with self.assertRaisesRegex(RuntimeError, "另一个后端实例"):
                async with lifespan.backend_lifespan(None):
                    self.fail("第二个实例不能开始服务")
            self.assertEqual(path.read_bytes(), original)
            self.skills.assert_called_once()
            self.library.assert_called_once()

        # 原进程已退出；下一个合法所有者能在独占状态下恢复原来未结束的任务。
        async with lifespan.backend_lifespan(None):
            run = engine.load("runs", "drawing")
            self.assertEqual(run["status"], "interrupted")
            self.assertEqual([event["type"] for event in run["events"]], ["interrupted"])

    async def test_crashed_process_releases_lock_and_other_directory_is_independent(self):
        # 使用独立解释器进程模拟崩溃；它只接触该测试的临时目录。
        child = await asyncio.create_subprocess_exec(
            sys.executable, "-c",
            "import fcntl, os, sys; fd=os.open(sys.argv[1], os.O_DIRECTORY); "
            "fcntl.flock(fd, fcntl.LOCK_EX); print('ready', flush=True); sys.stdin.read()",
            str(self.root), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        )
        try:
            self.assertEqual(await asyncio.wait_for(child.stdout.readline(), timeout=10), b"ready\n")
            alias = self.root / "alias"
            alias.symlink_to(self.root, target_is_directory=True)
            with self.assertRaisesRegex(RuntimeError, "另一个后端实例"), lifespan.own_workflow_store(alias):
                self.fail("目录别名不能获得第二份锁")
            with lifespan.own_workflow_store(self.store):
                self.assertTrue(self.store.is_dir())
        finally:
            child.kill()
            await child.wait()
        with lifespan.own_workflow_store(self.root):
            self.assertTrue(self.root.is_dir())

    async def test_damaged_skill_library_does_not_prevent_workflow_recovery(self):
        self.skills.side_effect = lifespan.KnowledgeIndexError("模拟单个索引损坏")
        with self.assertLogs("uvicorn.error", level="ERROR") as message:
            async with lifespan.backend_lifespan(None):
                self.library.assert_called_once_with(skip_damaged=True)
        self.assertIn("跳过技能库启动导入", message.output[0])

    async def test_lock_covers_shutdown_and_releases_after_startup_error(self):
        self.library.side_effect = RuntimeError("模拟启动失败")
        with self.assertRaisesRegex(RuntimeError, "模拟启动失败"):
            async with lifespan.backend_lifespan(None):
                self.fail("初始化失败不能继续服务")
        self.library.side_effect = None

        async def check_shutdown():
            with self.assertRaisesRegex(RuntimeError, "另一个后端实例"), lifespan.own_workflow_store(self.store):
                self.fail("退出清理结束前不能交还目录")
        with patch.object(engine, "shutdown_workers", side_effect=check_shutdown) as shutdown:
            async with lifespan.backend_lifespan(None):
                pass
            shutdown.assert_awaited_once()
        with lifespan.own_workflow_store(self.store):
            self.assertTrue(self.store.is_dir())
