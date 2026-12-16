"""历史工件维护只枚举在线存储，保留切换前的运行和项目快照。"""

import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import database
from app.services import documents
from app.services.workflow import run_postgres, run_store
from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.artifact_snapshots import artifact_record
from app.services.workflow.migrate_runtime_artifacts import migrate
from tests.postgres import isolated_schema, postgres_dsn


class PostgresMaintenanceTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = self.root / "data/workflow"
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(patch.object(documents, "DATA_DIR", self.store.parent))
        self.enterContext(isolated_schema(documents))
        self.enterContext(isolated_schema(run_postgres))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        run_store.setup_postgres()

    def test_apply_keeps_old_indexes_and_uses_only_database_for_discovery(self):
        workspace = self.root / "games/sample"
        name = "conversation_history/record.md"
        artifact = self.store / "artifacts/record" / name
        content = b"## Summarized at 2026-01-02T03:04:05Z\nexample\n\n"
        for path in (workspace / name, artifact):
            path.parent.mkdir(parents=True)
            path.write_bytes(content)
        digest = hashlib.sha256(content).hexdigest()
        original = artifact_record("record", name, name, len(content), digest, "workspace_observation")
        documents.write(documents.project_key(self.store, "sample"), {"id": "sample", "workspace": "games/sample"})
        run = {"id": "record", "project_id": "sample", "status": "completed", "initial_snapshot": {},
               "artifacts": [original], "events": [{"seq": 1, "type": "completed", "message": "完成", "data": {}}]}
        run_store.save("record", run)
        # 相同键的旧项目、已删除运行以及旧登记表都不能被读取或回写。
        sources = ["projects/sample.json", "runs/deleted.json", "retired-artifacts.json"]
        for relative in sources:
            path = self.store / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"old snapshot")
        self.assertEqual(migrate(self.root, self.store, apply=False)["runs_changed"], 1)
        self.assertEqual(run_store.load("record"), run)
        self.assertTrue((workspace / name).exists())
        with database.own_postgres_store(), self.assertRaisesRegex(RuntimeError, "PostgreSQL 工作流已由"):
            migrate(self.root, self.store, apply=True)
        applied = migrate(self.root, self.store, apply=True)
        self.assertEqual(applied["files_withdrawn"], 1)
        self.assertEqual(applied["workspaces"]["moved"], 1)
        self.assertEqual(run_store.load("record"), {**run, "artifacts": []})
        self.assertTrue(RetiredArtifacts.load(self.store).matches(name, digest))
        self.assertEqual(migrate(self.root, self.store, apply=True)["runs_changed"], 0)
        self.assertEqual(artifact.read_bytes(), content)
        self.assertFalse((self.store / "runs/record.json").exists())
        for relative in sources:
            self.assertEqual((self.store / relative).read_bytes(), b"old snapshot")
