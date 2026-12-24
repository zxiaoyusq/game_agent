"""通过独立的 PostgreSQL 表验证工作流提交、故障恢复和服务交接。"""

import asyncio
import hashlib
import os
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from threading import Event
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import Connection

from app import database, lifespan
from app.api.auth import LoginRequiredMiddleware
from app.services import documents
from app.services.workflow import checkpoint_store, engine, pipeline, remote_actions, run_postgres, run_store
from app.services.workflow.submissions import describe_submission, find_submission
from app.services.workflow.transitions import edit_project
from tests import test_workflow_pipeline
from tests.postgres import isolated_schema, postgres_dsn


class PostgresWorkflowTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = self.root / "data/workflow"
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.enterContext(patch.object(engine, "STORE", self.store))
        self.enterContext(patch.object(engine, "KNOWLEDGE_DIR", self.root / "knowledge"))
        self.enterContext(patch.object(documents, "DATA_DIR", self.store.parent))
        self.enterContext(isolated_schema(documents))
        self.enterContext(isolated_schema(run_postgres))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        run_store.setup_postgres()
        self.project = engine.create_project("事务测试", "", "games/sample", [])
        self.project_id = self.project["id"]
        self.addAsyncCleanup(engine.shutdown_workers)

    def save_stage(self, status, **extra):
        project = engine.load("projects", self.project_id)
        project["stages"][0].update(status=status, run_id="sample")
        engine.save("projects", project)
        run = {"id": "sample", "project_id": self.project_id, "stage": "prototype",
               "status": status, "attempt": 1, "events": [], "artifacts": [],
               "created_at": engine.now(), "updated_at": engine.now(), **extra}
        engine.save("runs", run)
        return run

    @contextmanager
    def reject_project_change(self):
        # 已有数据仍可读。在最后写项目时由数据库拒绝更新，验证此前运行及事件全部回滚。
        with database.connection(documents.SCHEMA) as db:
            db.execute("ALTER TABLE records ADD CONSTRAINT reject_change CHECK (false) NOT VALID")
        try:
            with self.assertRaises(OSError):
                yield
        finally:
            with database.connection(documents.SCHEMA) as db:
                db.execute("ALTER TABLE records DROP CONSTRAINT reject_change")

    async def test_start_and_status_roll_back_before_dispatch(self):
        with self.reject_project_change():
            engine.start_run(self.project_id, "prototype")
        self.assertFalse(engine.project_runs(self.project_id))
        self.assertFalse(engine.WORKERS)
        before = self.save_stage("queued")
        with self.reject_project_change():
            engine.set_status("sample", "running", event_entry=engine._event_entry("phase_started", "执行"))
        self.assertEqual(engine.load("runs", "sample"), before)
        self.assertEqual(engine.load("projects", self.project_id)["stages"][0]["status"], "queued")
        # 提交已成功但派发前退出，恢复只能标为中断，不自动发起模型请求。
        engine.recover_interrupted_runs()
        self.assertEqual(engine.load("runs", "sample")["status"], "interrupted")
        self.assertFalse(engine.WORKERS)

    async def test_answer_replay_has_one_answer_event_receipt_and_dispatch(self):
        before = self.save_stage("awaiting_input", interrupts=[{"id": "color", "value": "选择颜色"}])
        project = engine.load("projects", self.project_id)
        project["pipeline"] = {"id": "flow", "status": "awaiting_input", "run_id": "sample"}
        engine.save("projects", project)

        def answer():
            return pipeline.answer_run("sample", {"color": "绿色"}, request_id="once", request_scope="mcp:test")

        with patch.object(engine, "start_worker") as worker, patch.object(pipeline, "launch") as launch:
            with self.reject_project_change():
                answer()
            self.assertEqual(engine.load("projects", self.project_id), project)
            self.assertEqual(engine.load("runs", "sample"), before)
            worker.assert_not_called()
            launch.assert_not_called()
            first = answer()
            self.assertEqual(first, answer())
            worker.assert_called_once()
            launch.assert_called_once()
        project = engine.load("projects", self.project_id)
        self.assertEqual(project["pipeline"]["status"], "running")
        self.assertEqual(len(project["human_answers"]), 1)
        self.assertEqual(first["pending_answers"], {"color": "绿色"})
        self.assertEqual(len(first["answer_submissions"]), 1)
        self.assertEqual([e["type"] for e in first["events"]], ["human_input_answered"])

    async def test_resume_plan_and_run_share_one_commit(self):
        before = self.save_stage("cancelled", pipeline_id="flow")
        project = engine.load("projects", self.project_id)
        project["pipeline"] = {"id": "flow", "status": "cancelled", "run_id": "sample", "attempt": 1}
        engine.save("projects", project)
        with self.reject_project_change():
            pipeline.resume_pipeline(self.project_id, control_receipt={"request_id": "retry"})
        self.assertEqual(engine.load("projects", self.project_id), project)
        self.assertEqual(engine.load("runs", "sample"), before)
        self.assertNotIn(self.project_id, pipeline.PIPELINES)

    def test_request_lookup_keeps_caller_scope_and_skips_unrelated_records(self):
        request = describe_submission("same.key", "mcp:test", {"input": "问题"})
        other = {**request, "scope": "web:test"}
        for k in range(8):
            project_id = f"other{k}"
            # 同样的标识可能出现在项目名称、其他调用方，以及旧数据中的转义空字符附近。
            engine.save("projects", {"id": project_id, "name": "same.key", "brief": "一段\0文字",
                                     "submission": other, "remote_operations": [other]})
            engine.save("runs", {"id": project_id, "project_id": project_id, "stage": "art", "status": "completed",
                                 "events": [], "created_at": engine.now(), "answer_submissions": [other]})
        self.save_stage("completed", answer_submissions=[request])
        project = engine.load("projects", self.project_id)
        project.update(submission=request, remote_operations=[request])
        engine.save("projects", project)
        queries = []
        execute = Connection.execute

        def record(db, sql, *args, **kwargs):
            if str(sql).lstrip().startswith("SELECT"):
                queries.append(str(sql))
            return execute(db, sql, *args, **kwargs)

        with patch.object(Connection, "execute", record):
            self.assertEqual(find_submission(self.store / "projects", request)["id"], self.project_id)
            self.assertEqual(remote_actions.find_operation_receipt("mcp:test", "same.key"), request)
            self.assertEqual(len(queries), 2)
            self.assertEqual(pipeline._find_answer_submission(request)["id"], "sample")
            self.assertEqual(sum("answer_submissions" in q for q in queries), 1)
        for lookup in (lambda r: find_submission(self.store / "projects", r), remote_actions.find_operation,
                       pipeline._find_answer_submission):
            self.assertIsNone(lookup({**request, "scope": "other"}))
            with self.assertRaisesRegex(ValueError, "不同参数"):
                lookup({**request, "sha256": "changed"})
        self.assertNotIn("sample", engine.WORKERS)

    async def test_confirm_validates_every_file_once_and_saves_receipt_with_event(self):
        base = self.store / "artifacts/sample"
        base.mkdir(parents=True)
        artifacts = []
        for i in range(100):
            path = base / f"file-{i}.txt"
            path.write_bytes(f"产物{i}".encode())
            artifacts.append({"id": str(i), "path": path.name, "stored_path": path.name,
                              "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        run = self.save_stage("awaiting_confirmation", artifacts=artifacts)

        def confirm():
            return remote_actions.perform_project_action(self.project_id, "confirm_stage", "once",
                                                         "mcp:test", stage="prototype", run_id="sample")

        with self.reject_project_change():
            confirm()
        self.assertEqual(engine.load("runs", "sample"), run)
        self.assertFalse(engine.load("projects", self.project_id).get("remote_operations"))
        # 不能复用上一次的成功核验结果。请求之间替换文件应被拒绝。
        last = base / "file-99.txt"
        original = last.read_bytes()
        last.write_bytes(b"modified")
        with self.assertRaisesRegex(ValueError, "哈希"):
            confirm()
        last.write_bytes(original)
        with patch.object(run_store, "load", wraps=run_store.load) as load, \
             patch.object(engine.RetiredArtifacts, "load", wraps=engine.RetiredArtifacts.load) as retired, \
             patch.object(hashlib, "file_digest", wraps=hashlib.file_digest) as digest:
            result = confirm()
        self.assertEqual((load.call_count, retired.call_count, digest.call_count), (1, 1, 100))
        self.assertEqual(confirm(), result)
        self.assertEqual(len(result["remote_operations"]), 1)
        self.assertEqual(result["stages"][0]["confirmed_by"], "user")
        saved = engine.load("runs", "sample")
        self.assertEqual(saved["status"], "completed")
        self.assertEqual([event["type"] for event in saved["events"]], ["confirmed"])

    def test_concurrent_project_changes_and_event_cursor(self):
        self.save_stage("queued")
        path = self.store / "runs/sample.json"
        started = Event()

        def edit_other_field():
            started.set()
            with edit_project(self.store, self.project_id) as (project, _):
                project["second"] = True

        with ThreadPoolExecutor(max_workers=2) as pool:
            with edit_project(self.store, self.project_id) as (project, db):
                project["first"] = True
                future = pool.submit(edit_other_field)
                self.assertTrue(started.wait(5))
                run_store.update(path, {}, engine._event_entry("first", "第一条"), transaction=db)
                later = pool.submit(run_store.update, path, {}, engine._event_entry("second", "第二条"))
                self.assertEqual(run_store.page(path, 0, 2)[2], 0)
                self.assertFalse(later.done())
            future.result(timeout=5)
            later.result(timeout=5)
        project = engine.load("projects", self.project_id)
        self.assertTrue(project["first"] and project["second"])
        pages = [run_store.page(path, after, 1)[1][0] for after in (0, 1)]
        self.assertEqual(pages, run_store.load(path)["events"])

    async def test_other_instance_cannot_start_or_allow_stale_write_after_takeover(self):
        # 子进程使用不同目录，同一隔离库。只释放测试会话的锁，模拟旧进程还未发现断线。
        self.save_stage("queued")
        script = """
import sys
from pathlib import Path
from app import database, lifespan
with lifespan.own_workflow_store(Path(sys.argv[1])):
    try:
        with database.own_postgres_store(schema=sys.argv[2]):
            print("已接管")
    except RuntimeError:
        print("已有实例")
"""
        async def second_instance():
            child = await asyncio.create_subprocess_exec(
                sys.executable, "-c", script, str(self.root / "second"), run_postgres.SCHEMA,
                stdout=asyncio.subprocess.PIPE)
            stdout, _ = await asyncio.wait_for(child.communicate(), 30)
            self.assertEqual(child.returncode, 0)
            return stdout.decode().strip()

        with lifespan.own_workflow_store(self.store), database.own_postgres_store(schema=run_postgres.SCHEMA) as owner:
            self.assertEqual(await second_instance(), "已有实例")
            engine.set_status("sample", "running")
            owner.session.execute("SELECT pg_advisory_unlock_all()")
            self.assertEqual(await second_instance(), "已接管")
            with self.assertRaises(database.OwnershipLost):
                engine.set_status("sample", "completed")
            with self.assertRaises(database.OwnershipLost):
                engine.event("sample", "stale", "旧实例")
            self.assertTrue(database.ownership_lost())
            self.assertEqual(engine.load("runs", "sample")["status"], "running")
            with patch.object(engine, "shutdown_workers", new_callable=AsyncMock) as stop:
                await lifespan._monitor_owner(owner, asyncio.Event())
                stop.assert_awaited_once_with(persist=False)
        self.assertFalse(database.ownership_lost())

    async def test_owner_connection_lost_does_not_replace_cancelled_state(self):
        self.save_stage("cancelled")
        with database.own_postgres_store(schema=run_postgres.SCHEMA) as owner:
            owner.session.close()
            await lifespan._monitor_owner(owner, asyncio.Event())
            with self.assertRaises(database.OwnershipLost):
                engine.set_status("sample", "running")
            with self.assertRaises(database.OwnershipLost):
                engine.start_worker("sample")
            with self.assertRaises(database.OwnershipLost):
                pipeline.launch(self.project_id)
            app = FastAPI()
            app.add_middleware(LoginRequiredMiddleware)
            with TestClient(app) as client:
                for path in ("/api/health", "/api/workflow/projects", "/mcp/"):
                    self.assertEqual(client.get(path).status_code, 503)
        self.assertEqual(engine.load("runs", "sample")["status"], "cancelled")

    def test_import_preflight_only_acquires_the_session_lock(self):
        with patch.object(database, "create_schema", side_effect=AssertionError("导入前不应写入实例信息")):
            with database.own_postgres_store() as owner:
                self.assertIsNone(owner)
                with self.assertRaisesRegex(RuntimeError, "另一个后端"):
                    with database.own_postgres_store(schema=run_postgres.SCHEMA):
                        self.fail("迁移锁生效时不允许启动")

    # 复用现有模型替身与真实构建夹具，额外在 PostgreSQL 上跑完整图和发布流程。
    prepare_fixture = test_workflow_pipeline.PipelineTests.prepare_fixture
    scripted_model = test_workflow_pipeline.PipelineTests.scripted_model
    wait_pipeline = test_workflow_pipeline.PipelineTests.wait_pipeline

    def prepare_graph(self):
        """新建独立的图检查点和工程；用真实的数据库持有者与平台验收流程运行。"""
        self.enterContext(isolated_schema(checkpoint_store, "CHECKPOINT_SCHEMA"))
        self.enterContext(database.own_postgres_store(schema=run_postgres.SCHEMA))
        checkpoint_store.setup_postgres_checkpoints()
        self.enterContext(patch.object(engine, "inspect_runtime", AsyncMock(return_value={"available": True})))
        self.project = engine.create_project("流程测试", "", None, [],
                                             production_plan=test_workflow_pipeline.simple_plan())

    async def test_postgres_interrupt_resume_four_stages_and_publish(self):
        self.prepare_graph()
        await test_workflow_pipeline.PipelineTests.test_native_interrupt_resume_and_four_stage_delivery(self)

    async def test_postgres_parallel_subagent_delivery(self):
        from tests.test_subagent_delivery import SubagentDeliveryTests

        self.prepare_graph()
        await SubagentDeliveryTests.test_parallel_writes_are_verified_and_archived_by_parent(self)
