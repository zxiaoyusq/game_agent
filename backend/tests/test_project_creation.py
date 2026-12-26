"""项目创建接口、补源重试和并发提交的回归。"""

import errno
import hashlib
import inspect
import os
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

from app import database
from app.services import documents, knowledge, production_library
from app.services.workflow import auto_source, engine, model_runtime, project_imports, projects
from tests.postgres import isolated_schema, postgres_dsn
from tests.test_project_imports import archive_bytes


class ProjectCreationTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.enterContext(patch.object(engine, "STORE", self.root / "state"))
        self.enterContext(patch.object(engine, "KNOWLEDGE_DIR", self.root / "knowledge"))
        self.enterContext(patch.object(knowledge, "KNOWLEDGE_DIR", engine.KNOWLEDGE_DIR))
        self.params = dict(name="链接改版", brief="保留现有玩法", workspace=None, references=[],
                           source_url="https://www.y8.com/games/fixture", request_scope="mcp:test",
                           request_id="request-1", link_action="code")

    def test_request_matches_engine_entry(self):
        # 引擎保留位置参数和仅限关键字参数的顺序，新增字段时须同步传给项目模块。
        expected = inspect.signature(engine.create_project).parameters
        actual = inspect.signature(projects.ProjectRequest).parameters
        self.assertEqual(list(actual.values()), list(expected.values()))

    def test_retry_reuses_first_model_while_waiting_and_after_creation(self):
        waiting = engine.create_project(**self.params)
        self.assertEqual(waiting["status"], "awaiting_source")
        receipt, = (engine.STORE / "awaiting_sources").glob("*.json")
        pending = documents.read(receipt)
        created = engine.create_project("普通项目", "", None, [], request_id="plain")

        # 默认型号升级后，同参重试须核对原摘要。用户主动修改参数仍然会被拒绝。
        with patch.object(model_runtime, "DEFAULT_MODEL", "future-model"):
            self.assertEqual(engine.create_project(**self.params), waiting)
            self.assertEqual(documents.read(receipt), pending)
            self.assertEqual(engine.create_project("普通项目", "", None, [], request_id="plain"), created)
            with self.assertRaisesRegex(ValueError, "不同参数的待补源请求"):
                engine.create_project(**self.params, model_id="another-model")

    def register_package(self):
        production_library.import_production_library()
        package = self.root / "fixture.zip"
        package.write_bytes(archive_bytes())
        digest = hashlib.sha256(package.read_bytes()).hexdigest()
        upload = project_imports.import_registered_zip(
            self.root, self.params["request_scope"], package.name, package, digest
        )
        return {"upload_id": upload["upload_id"], "project_root": "demo"}

    def import_project(self, upload):
        return engine.create_project("上传项目", "基于上传工程来开发", None, [], source_import=upload,
                                     request_scope=self.params["request_scope"], request_id="import-one")

    def test_concurrent_source_acquisition_commits_one_workspace(self):
        upload = self.register_package()
        barrier = threading.Barrier(2)
        extract = project_imports._extract

        def acquire(root, owner, url):
            # 两次取包必须都能离开引擎锁。让两个请求拿到同一原包后再竞争写入。
            barrier.wait(timeout=5)
            return (upload, {"source_url": url}), ""

        def extract_together(*args):
            prepared = extract(*args)
            # 两个解压流程都进入了锁外的私有目录，最终只能有一份工作区和基线。
            barrier.wait(timeout=5)
            return prepared

        self.enterContext(patch.object(auto_source, "acquire_source", side_effect=acquire))
        self.enterContext(patch.object(project_imports, "_extract", side_effect=extract_together))
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(engine.create_project, **self.params, auto_capture=True) for _ in range(2)]
            first, second = (future.result() for future in futures)

        self.assertEqual(first, second)
        # 建档阶段仅准备工作区。是否启动执行由统一任务队列决定。
        self.assertNotIn("pipeline", first)
        self.assertEqual(first["source_import"]["upload_id"], upload["upload_id"])
        self.assertEqual(engine.project_runs(first["id"]), [])
        self.assertEqual(list((self.root / "games").iterdir()), [self.root / first["workspace"]])
        self.assertEqual(len(engine.list_projects()), 1)
        self.assertFalse(any((engine.STORE / "awaiting_sources").glob("*.json")))
        private = project_imports.storage(self.root)
        self.assertFalse(list(private.glob(".extract-*")))
        self.assertEqual(list((private / "baselines").glob("*.json")), [private / "baselines" / (first["id"] + ".json")])

    def test_changed_owner_or_version_rejects_prepared_workspace(self):
        upload = self.register_package()
        private = project_imports.storage(self.root)
        path = private / upload["upload_id"] / "record.json"
        original = documents.read(path)
        extract = project_imports._extract
        for field, exception in (("owner", PermissionError), ("sha256", ValueError)):
            with self.subTest(field=field):
                documents.write(path, original)

                def change_after_extraction(*args):
                    prepared = extract(*args)
                    documents.write(path, {**original, field: "已更换"})
                    return prepared

                with patch.object(project_imports, "_extract", side_effect=change_after_extraction):
                    with self.assertRaises(exception):
                        self.import_project(upload)
                self.assertFalse(engine.list_projects())
                self.assertFalse(list((self.root / "games").iterdir()))
                self.assertFalse(list((private / "baselines").glob("*.json")))
                self.assertFalse(list(private.glob(".extract-*")))

    def test_cross_device_transfer_keeps_files_and_cleans_temporary_directory(self):
        upload = self.register_package()
        replace = Path.replace

        def cross_device(path, target):
            if path.parent.name.startswith(".extract-"):
                raise OSError(errno.EXDEV, "跨卷移动")
            return replace(path, target)

        with patch.object(Path, "replace", cross_device):
            project = self.import_project(upload)
        self.assertEqual(project, self.import_project(upload))
        workspace = self.root / project["workspace"]
        self.assertIn("原游戏", (workspace / "index.html").read_text())
        self.assertFalse(list(project_imports.storage(self.root).glob(".extract-*")))

    def test_existing_workspace_is_never_replaced_or_cleaned_up(self):
        upload = self.register_package()
        existing_id = UUID(int=123)
        directory = self.root / "games" / existing_id.hex
        directory.mkdir(parents=True)
        marker = directory / "index.html"
        marker.write_text("原有工程")
        with patch.object(projects, "uuid4", return_value=existing_id), self.assertRaises(FileExistsError):
            self.import_project(upload)
        self.assertEqual(marker.read_text(), "原有工程")
        self.assertFalse(engine.list_projects())
        self.assertFalse(list(project_imports.storage(self.root).glob(".extract-*")))

    def test_postgres_import_and_replay_share_the_same_baseline(self):
        # 按实际部署的相对目录布局验证，上传记录、原包基线和项目均应进入隔离的文档库。
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        data = self.root / "backend/data"
        self.enterContext(patch.object(engine, "STORE", data / "workflow"))
        self.enterContext(patch.object(documents, "DATA_DIR", data))
        self.enterContext(isolated_schema(documents))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        upload = self.register_package()
        project = self.import_project(upload)
        self.assertEqual(project, self.import_project(upload))
        private = project_imports.storage(self.root)
        path = private / "baselines" / (project["id"] + ".json")
        self.assertFalse(path.exists())
        self.assertEqual(documents.read(path)["source_import"], project["source_import"])
        self.assertEqual(len(documents.paths(private / "baselines")), 1)
        self.assertEqual(len(engine.list_projects(include_preview=False)), 1)
        self.assertFalse(list(private.glob(".extract-*")))
