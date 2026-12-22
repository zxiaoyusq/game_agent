"""验证生产文档迁移的来源切换及项目查询。"""

import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tests.postgres import isolated_schema, postgres_dsn
from app import database
from app.services import documents


class PostgresDocumentTests(unittest.TestCase):
    def setUp(self):
        self.data = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.schema = self.enterContext(isolated_schema(documents))
        self.enterContext(patch.object(documents, "DATA_DIR", self.data))

    def old_record(self, relative, payload):
        path = self.data / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes((json.dumps(payload, ensure_ascii=False) + "\r\n").encode("utf-8"))
        return path

    def test_migration_switches_reads_and_writes_without_falling_back(self):
        project = self.old_record("workflow/projects/game.json", {"id": "game", "name": "旧项目"})
        source = self.old_record("workflow/reference_uploads/receipts/client/h5.json", {"client_id": "client"})
        media_index = self.old_record("knowledge/art/images/index.json", {"items": [], "folders": []})
        upload = self.old_record("workflow/project_imports/package/record.json", {"upload_id": "package"})
        original = project.read_bytes()
        self.assertEqual(documents.migrate(self.data), {"documents": 4})
        self.assertEqual(documents.read_bytes(project), original)
        self.assertEqual(documents.paths(source.parents[1], "*/*.json"), [source])
        self.assertEqual(documents.paths(upload.parents[1], "*/record.json"), [upload])
        self.assertEqual(documents.read(media_index), {"items": [], "folders": []})
        documents.write(project, {"id": "game", "name": "已更新"})
        self.assertEqual(documents.read(project)["name"], "已更新")
        self.assertEqual(project.read_bytes(), original)
        documents.delete(project)
        self.assertEqual(documents.paths(project.parent), [])
        self.assertFalse(documents.exists(project))
        with self.assertRaises(FileNotFoundError):
            documents.read(project)

    def test_active_target_rejects_old_import(self):
        documents.require_import_target()
        with database.connection(self.schema) as db:
            documents.activate(db)
        with self.assertRaisesRegex(RuntimeError, "禁止用旧库覆盖"):
            documents.require_import_target()
        # 单独调用文档导入也不能绕过保护或清空已启用库。
        key = documents.project_key(self.data / "workflow", "live")
        documents.write(key, {"id": "live"})
        with self.assertRaisesRegex(RuntimeError, "禁止用旧库覆盖"):
            documents.migrate(self.data)
        self.assertEqual(documents.read(key), {"id": "live"})

    def test_upgrade_indexes_preexisting_projects_and_tracks_later_edits(self):
        store = self.data / "workflow"
        key = documents.project_key(store, "sample")
        raw = json.dumps({"brief": "旧资料\x00正文", "remote_operations": [{"request_id": "old"}]})
        with database.connection(self.schema) as db:
            # 模拟升级前已在数据库内的项目，不走文件迁移。
            database.create_schema(db, self.schema)
            db.execute("CREATE TABLE records (path TEXT PRIMARY KEY, body JSON NOT NULL)")
            db.execute("INSERT INTO records VALUES (%s,%s::json)", (key, raw))
            documents.setup(db)
            documents.setup(db)
        self.assertEqual(documents.read_bytes(key), raw.encode())
        self.assertEqual(len(list(documents.request_candidates(store / "projects", "old"))), 1)
        with database.connection(self.schema) as db, documents.edit(key, db) as project:
            project["remote_operations"] = [{"request_id": "new"}]
        self.assertFalse(list(documents.request_candidates(store / "projects", "old")))
        self.assertEqual(len(list(documents.request_candidates(store / "projects", "new"))), 1)

    def test_existing_keys_signatures_escaped_ids_and_receipt_scopes(self):
        store = self.data / "workflow"
        scope, request_id = "mcp-alpha", "send:1"
        project = {"id": "sample", "brief": "旧数据\x00正文", "submission": {
            "scope": scope, "request_id": request_id, "sha256": "original-signature"}}
        source = self.old_record("workflow/projects/sample.json", project)
        # 早期 JSON 的请求标识可能包含手工转义，按完整键复核仍可找到记录。
        raw = source.read_bytes().replace(b"send:1", br"\u0073end:1")
        source.write_bytes(raw)
        digest = hashlib.sha256(f"{scope}\0{request_id}".encode()).hexdigest()
        receipt = self.old_record(f"workflow/submission_status/routing/{digest}.json", {"status": "submitted"})
        self.old_record(f"workflow/awaiting_sources/{digest}.json", {"status": "awaiting_source"})
        self.assertEqual(documents.migrate(self.data), {"documents": 3})
        self.assertEqual(documents.read_bytes(documents.project_key(store, "sample")), raw)
        self.assertEqual(documents.read_projects(store, fields=("id",)), {"sample": {"id": "sample"}})
        self.assertEqual(documents.find_project_request(store, scope, request_id), project)
        self.assertIsNone(documents.find_project_request(store, "other", request_id))
        key = documents.receipt_key(store, "routing", scope, request_id)
        self.assertEqual(key, receipt.relative_to(self.data).as_posix())
        self.assertEqual(documents.read(key), {"status": "submitted"})
        self.assertFalse(documents.exists(documents.receipt_key(store, "source", scope, request_id)))
        self.assertFalse(documents.exists(documents.receipt_key(store, "routing", "other", request_id)))
        pending = documents.receipt_key(store, "awaiting_sources", scope, request_id)
        self.assertEqual(documents.read(pending), {"status": "awaiting_source"})
        documents.delete(pending)
        self.assertFalse(documents.exists(pending))
        self.assertEqual(source.read_bytes(), raw)
        with self.assertRaises(ValueError):
            documents.project_key(store, "../sample")
        with self.assertRaises(ValueError):
            documents.receipt_key(store, "../sample", scope, request_id)
