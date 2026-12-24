"""在显式指定的隔离 PostgreSQL 中验证运行迁移、分页与原子追加。"""

import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from tests.postgres import isolated_schema, postgres_dsn
from app.services.workflow import run_postgres, run_store


class PostgresRunStoreTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.store = Path(directory.name) / "workflow"
        self.runs = self.store / "runs"
        self.runs.mkdir(parents=True)
        self.project_id = "test-" + uuid4().hex
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(isolated_schema(run_postgres))
        run_store.setup_postgres()

    def fresh(self):
        path = self.runs / (uuid4().hex + ".json")
        record = {"id": path.stem, "project_id": self.project_id, "status": "running",
                  "created_at": "2026-01-01T00:00:00+00:00", "events": [],
                  "submission": {"request_id": path.stem, "sha256": "test-hash", "scope": self.project_id}}
        self.addCleanup(run_store.delete, path)
        return path, record

    @staticmethod
    def events():
        return [
            {"seq": 1, "type": "model_started", "time": "2026-01-01T00:00:01+00:00",
             "data": {"call_id": "call", "messages": 2}, "message": "推理开始"},
            {"seq": 2, "type": "model_completed", "time": "2026-01-01T00:00:04+00:00",
             "data": {"call_id": "call", "usage": {"total_tokens": 17}, "content": "模型返回\0正文"}, "message": "推理完成"},
        ]

    def test_incremental_worker_reads_only_current_revision_evidence(self):
        path, record = self.fresh()
        run_store.save(path, {**record, "events": self.events()})
        run_store.update(path, {"revision_start_seq": 2, "revision_count": 1},
                         {"type": "resumed", "time": "2026-01-01T00:02:00+00:00", "data": {"attempt": 2}})
        self.assertEqual([e["seq"] for e in run_store.execution_run(path)["events"]], [3])
        self.assertEqual([e["seq"] for e in run_store.load(path)["events"]], [1, 2, 3])
        self.assertEqual(run_store.header(path)["revision_count"], 1)

    def test_both_legacy_layouts_migrate_and_verify_without_mutation(self):
        path, record = self.fresh()
        path2, record2 = self.fresh()
        record["events"] = self.events()
        record2["events"] = self.events()
        path.write_text(json.dumps(record, ensure_ascii=False))
        # 第二条模拟已经使用独立 SQLite 的运行，并保存尚未结束的调用。
        with patch.dict(os.environ, {"GAME_DATABASE_URL": ""}):
            run_store.save(path2, record2)
            run_store.update(path2, {"status": "running"}, {"type": "model_started", "data": {"call_id": "pending"},
                                                          "time": "2026-01-01T00:00:05+00:00"})
            second = run_store.load(path2)
            before = run_store.page(path2, 1, 3)
        raw = path.read_bytes()
        result = run_store.migrate_to_postgres(self.store)
        self.assertEqual((result["runs"], result["events"], result["copied"]), (2, 5, 2))
        self.assertEqual(path.read_bytes(), raw)
        self.assertEqual(run_store.load(path), record)
        self.assertEqual(run_store.load(path2), second)
        self.assertEqual(run_store.page(path2, 1, 3), before)
        head, entries, last, latest = run_store.page(path, 1, 1)
        self.assertEqual(entries[0]["data"]["elapsed_seconds"], 3)
        self.assertEqual(entries[0]["data"]["messages"], 2)
        self.assertEqual(head["usage_summary"], {"total_tokens": 17, "usage_complete": True})
        self.assertEqual((last, latest["seq"]), (2, 2))
        self.assertEqual(run_store.find_identity(self.runs, self.project_id, path.stem)["id"], path.stem)
        self.assertEqual(set(run_store.keys(self.runs, self.project_id)), {path.stem, path2.stem})
        self.assertEqual(run_store.migrate_to_postgres(self.store)["skipped"], 2)
        run_store.update(path2, {}, {"type": "model_completed", "data": {"call_id": "pending", "usage": {"total_tokens": 7}},
                                    "time": "2026-01-01T00:00:07+00:00"})
        final_head, entries, _, _ = run_store.page(path2, 3, 1)
        self.assertEqual(entries[0]["data"]["elapsed_seconds"], 2)
        self.assertEqual(final_head["usage_summary"], {"total_tokens": 24, "usage_complete": True})
        with self.assertRaisesRegex(ValueError, "拒绝从旧源覆盖"):
            run_store.migrate_to_postgres(self.store)

    def test_serialized_writes_rollback_and_paginate(self):
        path, record = self.fresh()
        run_store.save(path, record)
        self.assertFalse(path.exists(), "正式存储不需要写出 SQLite 或定位 JSON")
        self.assertTrue(run_store.exists(path))
        record["submission"]["sha256"] = "updated-hash"
        run_store.update(path, {"submission": record["submission"]})
        self.assertEqual(run_store.find_identity(self.runs, self.project_id, path.stem)["submission"], record["submission"])
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda i: run_store.update(path, {"progress": i}, {"type": "graph_update"}), range(20)))
        snapshot, entries, last, latest = run_store.page(path, 9, 2)
        self.assertEqual([entry["seq"] for entry in entries], [10, 11])
        self.assertEqual((last, latest["seq"]), (20, 20))
        self.assertEqual(snapshot["_activity_state"]["graph_messages"], 20)
        self.assertEqual(run_store.page(path, 10**30, 2)[1], [])
        # 故意在已计算状态修改后写入重复序号，验证字段与事件一起回滚。
        with self.assertRaisesRegex(ValueError, "序号"):
            run_store.update(path, {"status": "failed"}, {"type": "failed", "seq": 12})
        self.assertEqual(run_store.fields(path, ("status",)), {"status": "running"})
        self.assertEqual(run_store.page(path, None, 1)[2], 20)
        self.assertEqual([e["seq"] for e in run_store.load(path)["events"]], list(range(1, 21)))
        run_store.delete(path)
        self.assertFalse(run_store.exists(path))
