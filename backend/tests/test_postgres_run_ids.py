"""运行 ID 存储边界、旧数据只读导入与失败回滚。"""

import json
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from app import database
from app.services.workflow import run_postgres, run_store
from tests.postgres import isolated_schema, postgres_dsn


def _record():
    return {"id": "run-1", "project_id": "p", "status": "running",
            "submission": {"request_id": "request-1", "scope": "p", "sha256": "old"},
            "events": [{"seq": 4, "type": "queued", "data": {}}]}


class RunBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": ""}))
        self.runs = Path(self.enterContext(tempfile.TemporaryDirectory())) / "runs"
        self.runs.mkdir()
        self.path = self.runs / "run-1.json"

    def test_missing_dsn_never_uses_old_files_in_production(self):
        self.enterContext(patch.object(database, "_offline_tests", False))
        raw = json.dumps(_record()).encode()
        self.path.write_bytes(raw)
        self.assertEqual(run_store.key(self.runs, "run-1"), "run-1")
        for operation, args in ((run_store.load, (self.path,)), (run_store.save, (self.path, _record())),
                                (run_store.delete, (self.path,)), (run_store.keys, (self.runs,))):
            with self.subTest(operation=operation.__name__), self.assertRaisesRegex(RuntimeError, "GAME_DATABASE_URL"):
                operation(*args)
        self.assertEqual(self.path.read_bytes(), raw)
        self.assertFalse((self.runs.parent / "inputs").exists())

    def test_offline_discovery_checks_transaction_and_workspace(self):
        # 更新摘要后，旧发现索引仍记录初次提交值。
        run_store.save(self.path, _record())
        updated = {**_record()["submission"], "sha256": "new"}
        run_store.update(self.path, {"submission": updated})
        (self.runs / "other.json").write_text("{")
        self.assertEqual(run_store.find_identity(self.runs, "p", "request-1")["submission"], updated)
        self.assertIsNone(run_store.find_identity(self.runs, "p", "request-1", project_id="other"))
        self.assertEqual(list(run_store.project_fields(self.runs, {"p"}, ("status",))),
                         [{"id": "run-1", "project_id": "p", "status": "running"}])
        with self.assertRaises(ValueError):
            list(run_store.project_fields(self.runs, {"p"}, ("status",), check_workspace=True))
        index = json.loads(self.path.read_bytes())
        self.path.write_text(json.dumps({**index, "project_id": "other"}))
        with self.assertRaisesRegex(ValueError, "提交身份与发现索引不一致"):
            run_store.find_identity(self.runs, "p", "request-1")

    def test_only_explicit_deletion_retry_may_skip_a_removed_fixture(self):
        run_store.save(self.path, _record())
        (self.runs.parent / "inputs" / "run-1" / "run.sqlite").unlink()
        with self.assertRaises(OSError):
            list(run_store.project_fields(self.runs, {"p"}, ("status",), check_workspace=True))
        self.assertEqual(list(run_store.project_fields(self.runs, {"p"}, ("status",), check_workspace=True,
                                                      exclude_run_ids={"run-1"})), [])


class PostgresRunIdTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(isolated_schema(run_postgres))
        run_store.setup_postgres()
        self.store = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.runs = self.store / "runs"
        self.runs.mkdir()
        self.path = self.runs / "run-1.json"

    def test_direct_ids_and_old_path_arguments_share_only_postgres(self):
        self.path.write_text("旧文件保持原样")
        self.enterContext(patch.object(sqlite3, "connect", side_effect=AssertionError("不应访问 SQLite")))
        self.assertEqual(run_store.key(self.runs, "run-1"), "run-1")
        run_store.save("run-1", _record())
        self.assertEqual(run_store.keys(self.runs, "p"), ["run-1"])
        self.assertEqual(run_store.load(self.path), _record())
        self.assertEqual(run_store.identity("run-1"), run_store.find_identity(self.runs, "p", "request-1"))
        run_store.update("run-1", {"status": "completed"}, {"type": "completed"})
        head, events, last_seq, latest = run_store.page("run-1", 4, 2)
        self.assertEqual((events, last_seq, latest["seq"]), ([latest], 5, 5))
        self.assertEqual(head, run_store.header(self.path))
        self.assertEqual(list(run_store.project_fields(self.runs, {"p"}, ("status",))),
                         [{"id": "run-1", "project_id": "p", "status": "completed"}])
        self.assertEqual(list(run_store.project_fields(self.runs, {"p"}, ("status",), check_workspace=True,
                                                      exclude_run_ids={"run-1"})), [])
        for invalid in ("", "../run-1", "run-1.json", "x" * 129):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                run_store.delete(invalid)
        run_store.delete(self.path)
        self.assertFalse(run_store.exists("run-1"))
        self.assertEqual(self.path.read_text(), "旧文件保持原样")

    def test_readonly_import_includes_wal_and_rolls_back_invalid_reimport(self):
        with patch.dict(os.environ, {"GAME_DATABASE_URL": ""}):
            run_store.save(self.path, _record())
        source = self.store / "inputs" / "run-1" / "run.sqlite"
        with closing(sqlite3.connect(source)) as writer:
            # 保持源连接打开，让本次状态更新仅存在于已提交的 WAL 中。
            writer.execute("PRAGMA wal_autocheckpoint=0")
            writer.execute("UPDATE fields SET value=? WHERE name='status'", (json.dumps("completed"),))
            writer.commit()
            originals = {path: path.read_bytes() for path in (self.path, source, source.with_name("run.sqlite-wal"))}
            with patch.object(sqlite3, "connect", wraps=sqlite3.connect) as opened:
                self.assertEqual(run_store.migrate_to_postgres(self.store)["copied"], 1)
                self.assertIn("?mode=ro", opened.call_args.args[0])
                self.assertTrue(opened.call_args.kwargs["uri"])
            self.assertEqual(run_store.migrate_to_postgres(self.store)["skipped"], 1)
            self.assertEqual({path: path.read_bytes() for path in originals}, originals)
            expected = {**_record(), "status": "completed"}
            self.assertEqual(run_store.load("run-1"), expected)
            writer.execute("UPDATE cursor SET event_count=event_count+1")
            writer.commit()
            with self.assertRaisesRegex(ValueError, "源事件序号不一致"):
                run_store.migrate_to_postgres(self.store)
            self.assertEqual(run_store.load("run-1"), expected)
