"""检查点清理只操作已确认归属的 PostgreSQL 线程，保留旧版迁移源。"""

import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from unittest.mock import patch

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg import Connection, OperationalError, sql
from psycopg.conninfo import make_conninfo

from app import database
from app.services import game_deletion_receipts as receipts
from app.services import documents, produced_game_deletion as deletion
from app.services.workflow import checkpoint_store, engine, run_postgres, run_store
from tests.postgres import isolated_schema, postgres_dsn
from tests.test_postgres_checkpoints import _graph


class CheckpointConfigurationTests(unittest.TestCase):
    def test_missing_configuration_never_creates_a_local_store(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": ""}))
        self.enterContext(patch.object(database, "_offline_tests", False))
        store = Path(self.enterContext(tempfile.TemporaryDirectory()))
        with self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
            checkpoint_store.setup_postgres_checkpoints()
        with self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
            checkpoint_store.open_checkpointer(store, {"project_id": "old", "checkpoint_store": "project"})
        with self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
            checkpoint_store.prepare_deletion(store, {"old"}, {"run"}, set())
        self.assertFalse(list(store.iterdir()))

    def test_concurrent_first_setup_and_busy_lock_timeout(self):
        dsn = postgres_dsn()
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": dsn}))
        schema = self.enterContext(isolated_schema(checkpoint_store, "CHECKPOINT_SCHEMA"))
        start = Barrier(4)

        def initialize():
            start.wait(timeout=10)
            checkpoint_store.setup_postgres_checkpoints()

        # 等待建表的连接不能让官方并发索引迁移一直等旧事务。
        with ThreadPoolExecutor(max_workers=4) as pool:
            pending = [pool.submit(initialize) for _ in range(4)]
            for future in pending:
                future.result(timeout=30)

        with database.connection(schema) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM checkpoints").fetchone(), (0,))
            db.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", ("game_checkpoints.setup",))
            # 模拟另一会话长期持锁，超时后禁止继续初始化或写入。
            with patch.object(checkpoint_store, "monotonic", side_effect=[0, 61]):
                with self.assertRaisesRegex(TimeoutError, "等待检查点初始化超时"):
                    checkpoint_store.setup_postgres_checkpoints(make_conninfo(dsn, options="-clock_timeout=2s"))


class PostgresCheckpointCleanupTests(unittest.IsolatedAsyncioTestCase):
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
        self.enterContext(isolated_schema(checkpoint_store, "CHECKPOINT_SCHEMA"))
        self.enterContext(database.own_postgres_store(schema=run_postgres.SCHEMA))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        run_store.setup_postgres()
        checkpoint_store.setup_postgres_checkpoints()
        self.owner = engine.create_project("待清理工程", "", "games/owner", [])["id"]
        self.workspace = self.root / "games/owner"
        self.workspace.mkdir(parents=True, exist_ok=True)

    def save_run(self, run_id, project_id, **fields):
        run = {"id": run_id, "project_id": project_id, "stage": "prototype", "status": "completed",
               "attempt": 1, "events": [], "artifacts": [], "created_at": engine.now(), **fields}
        engine.save("runs", run)
        return run

    def check_threads(self, expected):
        # 必须核对待提交写入和通道值，不能仅验证主表。
        with database.connection(checkpoint_store.CHECKPOINT_SCHEMA) as db:
            for table in ("checkpoints", "checkpoint_writes", "checkpoint_blobs"):
                rows = db.execute(sql.SQL("SELECT DISTINCT thread_id FROM {}").format(sql.Identifier(table)))
                self.assertEqual({row[0] for row in rows}, expected, table)

    def test_missing_status_query_or_active_run_prevents_removal(self):
        self.save_run("active", self.owner, status="running")
        with patch.object(run_postgres, "project_fields", side_effect=OperationalError("模拟查询失败")):
            with self.assertRaises(OSError):
                deletion.delete_project(self.owner)
        with self.assertRaises(deletion.GameDeletionConflict):
            deletion.delete_project(self.owner)
        self.assertTrue(self.workspace.is_dir())
        self.assertFalse(receipts.pending_run_ids(self.store))

    async def test_migrated_threads_retry_keeps_snapshots_and_unrelated_threads(self):
        other = engine.create_project("保留工程", "", "games/other", [])["id"]
        snapshots = ["checkpoints.sqlite", f"checkpoints/{self.owner}.sqlite", f"checkpoints/{self.owner}.sqlite-wal",
                     "runs/first.json", "inputs/first/run.sqlite", "inputs/first/run.sqlite-wal"]
        for name in snapshots:
            path = self.store / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"old-snapshot")
        material = self.store / "inputs/first/brief.md"
        material.write_text("本次输入材料", encoding="utf8")
        # 输入中的链接只能移除入口，不能遍历它指向的另一份材料。
        outside = self.root / "保留"
        outside.mkdir()
        (outside / "other.md").write_text("其他任务", encoding="utf8")
        (material.parent / "linked").symlink_to(outside, target_is_directory=True)

        # 迁移后的记录保留原来的布局字段。真实中断图会同时创建根图、子图和待提交写入。
        runs = [self.save_run("first", self.owner), self.save_run("second", self.owner, checkpoint_store="project"),
                self.save_run("keep", other)]
        for run in runs:
            async with checkpoint_store.open_checkpointer(self.store, run) as saver:
                self.assertIsInstance(saver, AsyncPostgresSaver)
                config = {"configurable": {"thread_id": run["id"]}}
                result = await _graph(saver).ainvoke({"messages": [HumanMessage(content="任务")]}, config)
                self.assertTrue(result["__interrupt__"])

        execute = Connection.execute

        def fail_last_delete(db, query, *args, **kwargs):
            if str(query).startswith("DELETE FROM checkpoints "):
                raise OperationalError("模拟最后一张表清理失败")
            return execute(db, query, *args, **kwargs)

        # 最后一次删除失败时，前两张表也要回滚。重试使用原收据，避免扩大范围。
        with patch.object(Connection, "execute", fail_last_delete), self.assertRaises(OSError):
            deletion.delete_project(self.owner)
        self.assertEqual(receipts.pending_run_ids(self.store), {"first", "second"})
        self.check_threads({"first", "second", "keep"})
        with patch.object(run_store, "delete", wraps=run_store.delete) as remove:
            deletion.delete_project(self.owner)
            self.assertCountEqual([call.args[0] for call in remove.call_args_list], ["first", "second"])
        self.assertFalse(receipts.pending_run_ids(self.store))
        self.assertEqual(run_store.keys(self.store / "runs"), ["keep"])
        self.check_threads({"keep"})
        self.assertFalse(material.exists())
        self.assertTrue((outside / "other.md").is_file())
        self.assertFalse((material.parent / "linked").is_symlink())
        self.assertFalse(self.workspace.exists())
        for name in snapshots:
            self.assertEqual((self.store / name).read_bytes(), b"old-snapshot", name)
