"""工程删除与 ZIP 导入的中断、回滚及重试。仅在临时工作区和隔离的 PostgreSQL 中操作。"""

import hashlib
import os
import shutil
import stat
import tempfile
import unittest
import zipfile
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from psycopg import OperationalError

from app import database
from app.services import game_deletion_receipts as receipts
from app.services import documents, knowledge, produced_game_deletion as deletion, produced_games, production_library
from app.services.workflow import checkpoint_store, engine, project_imports, run_postgres, run_store
from tests.postgres import isolated_schema, postgres_dsn
from tests.test_project_imports import archive_bytes


@contextmanager
def unavailable_document_writes():
    """允许完成预检，在文档事务已写入、尚未提交时断开，验证回滚后的重试。"""
    connection = database.connection

    @contextmanager
    def interrupt(schema, **kwargs):
        with connection(schema, **kwargs) as db:
            yield db
            if schema == documents.SCHEMA and kwargs.get("workflow_write"):
                raise OperationalError("模拟文档库提交前断开")

    with patch.object(database, "connection", interrupt):
        yield


class ProjectStorageFailureTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = self.root / "backend/data/workflow"
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.enterContext(patch.object(engine, "STORE", self.store))
        self.enterContext(patch.object(engine, "KNOWLEDGE_DIR", self.root / "knowledge"))
        self.enterContext(patch.object(knowledge, "KNOWLEDGE_DIR", engine.KNOWLEDGE_DIR))
        self.enterContext(patch.object(produced_games, "ROOT", self.root))
        self.enterContext(patch.object(produced_games, "PROJECTS_DIR", self.store / "projects"))
        self.enterContext(patch.object(documents, "DATA_DIR", self.store.parent))
        self.enterContext(isolated_schema(documents))
        self.enterContext(isolated_schema(run_postgres))
        self.enterContext(isolated_schema(checkpoint_store, "CHECKPOINT_SCHEMA"))
        self.enterContext(database.own_postgres_store(schema=run_postgres.SCHEMA))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        run_store.setup_postgres()
        checkpoint_store.setup_postgres_checkpoints()

    def published_project(self):
        owner = engine.create_project("已发布工程", "", "games/source", [])["id"]
        game = self.root / "games/source/index.html"
        game.write_text("原工作区")
        release = self.root / "frontend/public/games/release/index.html"
        release.parent.mkdir(parents=True)
        release.write_text("已发布版本")
        documents.write(self.store / "publications/release.json", {"project_id": owner, "slug": "release"})
        engine.save("runs", {"id": "task", "project_id": owner, "stage": "code", "status": "completed",
                             "attempt": 1, "created_at": engine.now(), "events": [], "artifacts": []})
        return owner, game, release

    def test_failed_receipt_commit_prevents_any_cleanup(self):
        owner, game, release = self.published_project()
        with unavailable_document_writes(), self.assertRaises(OSError):
            deletion.delete_project(owner)
        self.assertEqual(game.read_text(), "原工作区")
        self.assertEqual(release.read_text(), "已发布版本")
        self.assertEqual(engine.load("runs", "task")["project_id"], owner)
        self.assertFalse(receipts.pending_run_ids(self.store))
        self.assertFalse(list((self.store / "deletions").glob("*.json")))
        self.assertEqual(deletion.delete_project(owner)["deleted_ids"], ["release", "source"])

    def test_retry_by_another_alias_after_publication_and_run_are_gone(self):
        owner, game, release = self.published_project()
        project = documents.project_key(self.store, owner)
        remove = documents.delete

        def interrupt(key, **kwargs):
            if key == project:
                raise OSError("模拟删除项目记录时断开")
            remove(key, **kwargs)

        with patch.object(documents, "delete", interrupt), self.assertRaises(OSError):
            deletion.delete_game("release")
        self.assertFalse(game.exists() or release.exists())
        self.assertFalse(documents.exists(self.store / "publications/release.json"))
        self.assertFalse(run_store.keys(self.store / "runs"))
        self.assertEqual(receipts.pending_run_ids(self.store), {"task"})
        with self.assertRaises(deletion.GameDeletionConflict):
            receipts.ensure_workspace_not_deleting(self.root, self.store, game.parent)
        result = deletion.delete_game("source")
        self.assertEqual(result["deleted_project_ids"], [owner])
        self.assertEqual(result["deleted_ids"], ["release", "source"])
        self.assertFalse(documents.exists(project))
        self.assertFalse(receipts.pending_run_ids(self.store))

    def test_upload_and_baseline_failures_leave_no_uncommitted_workspace(self):
        production_library.import_production_library()
        package = self.root / "game.zip"
        package.write_bytes(archive_bytes())
        digest = hashlib.sha256(package.read_bytes()).hexdigest()
        private = project_imports.storage(self.root)

        def register():
            return project_imports.import_registered_zip(self.root, "mcp:test", package.name, package, digest)

        with unavailable_document_writes(), self.assertRaises(OSError):
            register()
        self.assertFalse(list(private.iterdir()))
        self.assertFalse(documents.paths(private, "*/record.json"))
        receipt = register()

        def create():
            selection = {"upload_id": receipt["upload_id"], "project_root": "demo"}
            return engine.create_project("原工程", "基于上传工程来开发", None, [], source_import=selection,
                                         request_scope="mcp:test", request_id="import-1")

        with unavailable_document_writes(), self.assertRaises(OSError):
            create()
        self.assertFalse(list(private.glob(".extract-*")))
        self.assertFalse(list((self.root / "games").iterdir()))
        self.assertFalse(documents.paths(private / "baselines"))
        self.assertFalse(documents.read_projects(self.store))
        self.assertEqual(register(), receipt)

        # 只有项目文档违反约束，先写入的基线也必须回滚。
        with database.connection(documents.SCHEMA) as db:
            db.execute("ALTER TABLE records ADD CONSTRAINT reject_project CHECK (path NOT LIKE 'workflow/projects/%')")
        with self.assertRaises(OSError):
            create()
        self.assertFalse(documents.paths(private / "baselines"))
        self.assertFalse(list((self.root / "games").iterdir()))
        with database.connection(documents.SCHEMA) as db:
            db.execute("ALTER TABLE records DROP CONSTRAINT reject_project")

        # 模拟提交已生效但调用方没收到响应。重试必须复用原工作区和基线，不能重新解压覆盖。
        commit = documents.create_imported_project

        def lose_response(*args):
            commit(*args)
            raise OSError("模拟提交响应丢失")

        with patch.object(documents, "create_imported_project", lose_response), self.assertRaises(OSError):
            create()
        project, = documents.read_projects(self.store).values()
        self.assertEqual(create(), engine.get_project(project["id"]))
        self.assertEqual(documents.read_projects(self.store), {project["id"]: project})
        self.assertEqual(len(documents.paths(private / "baselines")), 1)
        self.assertEqual(list((self.root / "games").iterdir()), [self.root / project["workspace"]])


class ProjectExtractionTests(unittest.TestCase):
    def test_partial_copy_is_private_and_retry_only_retains_execute_bits(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        package = root / "game.zip"
        with zipfile.ZipFile(package, "w") as archive:
            for name, mode in (("index.html", 0o666), ("build.sh", 0o7777)):
                info = zipfile.ZipInfo("demo/" + name)
                info.external_attr = (stat.S_IFREG | mode) << 16
                archive.writestr(info, name)
        digest = hashlib.sha256(package.read_bytes()).hexdigest()
        record = project_imports.import_registered_zip(root, "web:test", package.name, package, digest)
        selection = {"upload_id": record["upload_id"], "project_root": "demo"}
        copy = shutil.copyfileobj

        def interrupted_copy(source, target, size):
            if Path(target.name).name == "build.sh":
                raise OSError("模拟磁盘写入失败")
            copy(source, target, size)

        with patch.object(shutil, "copyfileobj", interrupted_copy), self.assertRaises(OSError):
            with project_imports.stage_import(root, "web:test", selection, None):
                self.fail("不允许交付部分解压的工作区")
        self.assertFalse(list(project_imports.storage(root).glob(".extract-*")))
        with project_imports.stage_import(root, "web:test", selection, None) as prepared:
            self.assertEqual(stat.S_IMODE((prepared.directory / "build.sh").stat().st_mode), 0o755)
            self.assertEqual(stat.S_IMODE((prepared.directory / "index.html").stat().st_mode), 0o644)
            self.assertEqual(set(prepared.files), {"index.html", "build.sh"})
