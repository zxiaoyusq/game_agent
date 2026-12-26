"""验证项目列表和工作区查询的读量、运行归属、预览及删除重试。"""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import Connection

from tests.postgres import isolated_schema, postgres_dsn
from app import database
from app.api.routes.workflow import router
from app.services import documents
from app.services.workflow import engine, preview, run_postgres, run_store


class PostgresProjectListTests(unittest.TestCase):
    def read_cards(self):
        """从工作台实际使用的接口核对项目卡片及编码后的响应。"""
        app = FastAPI()
        app.include_router(router, prefix="/api")
        with TestClient(app) as client:
            response = client.get("/api/workflow/projects")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        data = self.root / "data"
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(isolated_schema(documents))
        self.enterContext(isolated_schema(run_postgres))
        self.enterContext(patch.object(documents, "DATA_DIR", data))
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.enterContext(patch.object(engine, "STORE", data / "workflow"))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        run_store.setup_postgres()

    @staticmethod
    def project(identifier, **extra):
        item = {"id": identifier, "name": identifier, "workspace": "games/" + identifier,
                "created_at": "2026-01-01", "stages": [], **extra}
        engine.save("projects", item)
        return item

    @staticmethod
    def run_record(identifier, project, **extra):
        engine.save("runs", {"id": identifier, "project_id": project["id"], "stage": "art",
                             "status": "completed", "created_at": "2026-01-02", "updated_at": "2026-01-03",
                             "execution_mode": "standalone", "events": [{"type": "private"}], **extra})

    def test_query_count_and_columns_do_not_grow_with_project_count(self):
        # 记录实际 SELECT，防止通过一次全量拉取历史来满足次数目标。
        selects = []
        execute = Connection.execute

        def record(db, query, params=None, **kwargs):
            if str(query).lstrip().upper().startswith("SELECT"):
                selects.append((query, params))
            return execute(db, query, params, **kwargs)

        for index in range(50):
            key = f"card-{index:02d}"
            project = self.project(key)
            self.run_record("run-" + key, project, frozen_inputs="大字段" * 1000)
            if index not in (0, 9, 49):
                continue
            selects.clear()
            with patch.object(Connection, "execute", record):
                cards = self.read_cards()
            self.assertEqual(len(cards), index + 1)
            self.assertTrue(all(card["task_type"] == "standalone" for card in cards))
            self.assertLessEqual(len(selects), 6)
            self.assertFalse(any("run_events" in sql for sql, _ in selects))
            fields, = [params[0] for sql, params in selects if "run_fields" in sql]
            self.assertEqual(set(fields), {"status", "stage", "execution_mode", "created_at", "updated_at", "pipeline_id"})

    def test_mixed_history_pending_deletion_and_private_preview(self):
        standalone = self.project("solo", pipeline={"status": "draft"})
        self.run_record("new", standalone)
        self.run_record("waiting", standalone, status="awaiting_input", created_at="2026-01-01")
        mixed = self.project("mixed")
        self.run_record("mixed-old", mixed, execution_mode=None, created_at="2026-01-01")
        self.run_record("mixed-new", mixed)
        self.project("static", source_import={"engine": "static-web"},
                     production_profile={"framework": {"preview_entry": "dist/index.html"}})
        # 两份已应用的回执中仅新版具有实际预览；最新的准备中回执不能参与选择。
        for index in range(3):
            directory = engine.STORE / "unity-writebacks" / "static" / str(index)
            documents.write(directory / "receipt.json", {"id": str(index), "entry": "dist/index.html",
                            "status": "prepared" if index == 2 else "applied", "applied_at": str(index)})
            if index == 1:
                entry = directory / "preview" / "index.html"
                entry.parent.mkdir(parents=True)
                entry.write_text("<p>预览</p>", encoding="utf-8")
                os.utime(entry, (1, 1))
        documents.write(engine.STORE / "deletions" / "project-removed.json", {
            "kind": "project", "projects": {"removed": {"id": "removed", "created_at": "2026-01-05"}}})
        cards = {item["id"]: item for item in self.read_cards()}
        self.assertEqual(next(iter(cards)), "removed")
        self.assertTrue(cards["removed"]["deletion_pending"])
        self.assertEqual(cards["mixed"]["latest_run"]["id"], "mixed-new")
        self.assertEqual(cards["mixed"]["standalone_run"]["id"], "mixed-new")
        self.assertEqual(cards["solo"]["standalone_run"]["id"], "waiting")
        self.assertEqual(cards["static"]["preview"]["status"], "ready")
        self.assertEqual(cards["static"]["preview"], engine.get_project("static")["preview"])

    def test_workspace_checks_only_overlapping_run_states(self):
        parent = self.project("parent", brief="兼容旧需求中的空字符\0")
        child = self.project("child", workspace="games/parent/child")
        self.run_record("other-active", self.project("other"), status="running", execution_mode="pipeline")
        self.run_record("solo-active", parent, status="running")
        with patch.object(preview, "describe_preview", side_effect=AssertionError("工作区检查不应构建预览")), \
                patch.object(run_store, "load", side_effect=AssertionError("工作区检查不应读完整历史")):
            self.assertEqual(len(engine.list_projects(include_preview=False)), 3)
            engine.ensure_workspace_available(child)
            self.run_record("waiting", parent, status="awaiting_input", execution_mode="pipeline")
            with self.assertRaisesRegex(ValueError, "工作区"):
                engine.ensure_workspace_available(child)
            engine.ensure_workspace_available(child, exclude_run="waiting")
            parent["pipeline"] = {"status": "interrupted"}
            engine.save("projects", parent)
            with self.assertRaisesRegex(ValueError, "另一个全流程"):
                engine.ensure_workspace_available(child, exclude_run="waiting")
