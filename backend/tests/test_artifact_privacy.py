"""验证旧工件撤回、同名用户资源、不可变新回执和中断重试。"""

import hashlib
import json
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from app.services.workflow import engine, remote
from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.artifact_snapshots import artifact_record
from app.services.workflow.migrate_runtime_artifacts import migrate_artifact_records


def sha(content):
    return hashlib.sha256(content).hexdigest()


class ArtifactPrivacyTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Path(temp.name)
        self.run_id = "a" * 32
        self.base = self.store / "artifacts" / self.run_id
        self.history = f"conversation_history/{'b' * 32}.md"
        self.private_bytes = b"framework history"
        self.rules = RetiredArtifacts({self.history: {sha(self.private_bytes)}})
        self.state = self.store / "runs" / (self.run_id + ".json")
        self.state.parent.mkdir()
        self.ledger = self.store / "inputs" / self.run_id / "artifact-revisions/receipts.json"

    def _add(self, name, content):
        path = self.base / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return artifact_record(self.run_id, name, name, len(content), sha(content), "workspace_observation")

    def _run(self, artifacts):
        record = {"id": self.run_id, "status": "failed", "project_id": "project", "error": "原始验收结果",
                  "events": [{"seq": 1, "type": "failed"}], "artifacts": artifacts}
        self.state.write_text(json.dumps(record))
        return record

    def test_cross_project_revision_preserves_other_bytes_and_is_replayable(self):
        original_file = self._add(self.history, self.private_bytes)
        game_file = self._add("assets/" + self.history, b"user asset")
        name = "releases/modified-project.zip"
        path = self.store / "incoming.zip"
        entry = zipfile.ZipInfo("bin/build.sh", (2020, 1, 2, 3, 4, 6))
        entry.external_attr = 0o100755 << 16
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(self.history, self.private_bytes)
            archive.writestr("assets/" + self.history, b"user asset")
            archive.writestr(entry, b"build")
            archive.comment = b"demo"
        old = self._add(name, path.read_bytes())
        record = self._run([original_file, game_file, old])

        counts = migrate_artifact_records(self.store, self.rules, apply=False)
        self.assertEqual(counts, {"files_withdrawn": 1, "archives_replaced": 1, "runs_changed": 1})
        self.assertEqual(json.loads(self.state.read_bytes()), record)
        self.assertFalse(self.ledger.exists())

        self.assertEqual(migrate_artifact_records(self.store, self.rules, apply=True), counts)
        current = json.loads(self.state.read_bytes())
        self.assertEqual({k: v for k, v in current.items() if k != "artifacts"},
                         {k: v for k, v in record.items() if k != "artifacts"})
        user, replacement = current["artifacts"]
        self.assertEqual(user, game_file)
        self.assertEqual((replacement["path"], replacement["replaces_artifact_id"], replacement["replaces_sha256"]),
                         (name, old["id"], old["sha256"]))
        self.assertNotEqual(old["sha256"], replacement["sha256"])
        audit = json.loads(self.ledger.read_bytes())["revisions"]
        self.assertEqual(len(audit), 2)
        for revision in audit:
            self.assertEqual(sha((self.ledger.parent / revision["private_file"]).read_bytes()),
                             revision["original"]["sha256"])
        self.assertEqual(migrate_artifact_records(self.store, self.rules, apply=True)["runs_changed"], 0)
        # 模拟进程在保存审计清单后、替换运行记录前中断；重试须返回同一个 ID 和摘要。
        self._run(record["artifacts"])
        migrate_artifact_records(self.store, self.rules, apply=True)
        self.assertEqual(json.loads(self.state.read_bytes()), current)
        with patch.object(engine, "STORE", self.store):
            for previous in (original_file, old):
                with self.assertRaises(FileNotFoundError):
                    engine.artifact_file(self.run_id, previous["id"])
            result, clean = engine.verified_artifact(current, replacement["id"])
        self.assertEqual(remote.artifact_view(self.run_id, result, "https://example.org")["replaces_sha256"], old["sha256"])
        with zipfile.ZipFile(clean) as archive:
            self.assertEqual(archive.namelist(), ["assets/" + self.history, "bin/build.sh"])
            self.assertEqual(archive.comment, b"demo")
            self.assertEqual(archive.getinfo("bin/build.sh").external_attr, entry.external_attr)
            self.assertEqual(archive.read("bin/build.sh"), b"build")

    def test_user_file_with_the_same_name_and_mismatch_do_not_get_rewritten(self):
        user = self._add(self.history, b"game dialogue")
        record = self._run([user])
        self.assertEqual(migrate_artifact_records(self.store, self.rules, apply=True)["runs_changed"], 0)
        self.assertFalse(self.rules.matches_file(self.history, self.base / self.history))
        self.assertEqual(json.loads(self.state.read_bytes()), record)
        # 若旧回执与实际字节不符，应保留现场供修复，绝不能发布假造的净化回执。
        user["sha256"] = sha(self.private_bytes)
        self._run([user])
        with self.assertRaisesRegex(ValueError, "原始回执不匹配"):
            migrate_artifact_records(self.store, self.rules, apply=True)
        self.assertFalse(self.ledger.exists())
