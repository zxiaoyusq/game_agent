"""用真实目录交换验证原位替换、崩溃恢复、回滚文件、输入漂移及私人预览。"""

import hashlib
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import engine, standalone, unity_writeback, writeback_store
from app.services.workflow.workspace import fingerprint_snapshot


class WritebackStoreTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.workspace = self.root / "games/project"
        self.work = self.root / "qa"
        self.stage = self.work / "browser/.game-agent/build/game"
        for path in (self.stage, self.workspace / "game", self.work / "original", self.work / "candidate"):
            path.mkdir(parents=True)
        self.addCleanup(patch.stopall)
        patch.object(engine, "ROOT", self.root).start()
        patch.object(engine, "STORE", self.root / "private").start()
        patch.object(engine, "ensure_workspace_available").start()
        engine.save("projects", {"id": "project", "workspace": "games/project"})
        self.directory = engine.STORE / "unity-writebacks/project" / ("a" * 32)
        self.directory.parent.mkdir(parents=True)
        for folder in (self.work / "original", self.work / "candidate"):
            for name in ("desktop.png", "mobile.png", "report.json"):
                (folder / name).write_bytes(b"evidence")
        (self.workspace / "game/index.html").write_bytes(b"original")
        (self.workspace / "game/unrelated.png").write_bytes(b"unrelated")
        (self.stage / "index.html").write_bytes(b"replacement")
        (self.stage / "logo.webp").write_bytes(b"new")
        self.files = {"game/index.html": self.stage / "index.html", "game/logo.webp": self.stage / "logo.webp"}
        self.before = standalone.input_hashes(self.workspace)
        self.changes = {name: {"before": self.before.get(name), "after": writeback_store.digest(file)}
                        for name, file in self.files.items()}
        self.receipt = {"project_id": "project", "entry": "game/index.html", "runtime_root": "game",
                        "id": self.directory.name, "status": "prepared", "tree_before": fingerprint_snapshot(self.before),
                        "tree_after": fingerprint_snapshot({**self.before, **{k: v["after"] for k, v in self.changes.items()}})}

    def commit(self):
        return writeback_store.commit(self.directory, self.workspace, self.receipt["entry"], self.changes,
            self.files, self.before, self.receipt.copy(), self.work, self.receipt.copy())

    def test_atomic_apply_preserves_unrelated_files_and_verifiable_backup(self):
        result = self.commit()
        self.assertEqual("applied", result["status"])
        self.assertEqual("applied", writeback_store.finish(self.directory, self.workspace, result)["status"])
        self.assertEqual(result["tree_after"], fingerprint_snapshot(standalone.input_hashes(self.workspace)))
        with zipfile.ZipFile(unity_writeback.artifact("project", self.directory.name, "rollback.zip")) as backup:
            self.assertEqual(b"original", backup.read("files/game/index.html"))
            self.assertIsNone(json.loads(backup.read("manifest.json"))["changes"]["game/logo.webp"]["before"])
        view = unity_writeback.private_preview("project", self.root / "missing")
        self.assertEqual(b"replacement", (view[0] / view[1]).read_bytes())

    def test_changed_tree_and_failed_copy_keep_source_intact(self):
        other = self.workspace / "game/unrelated.png"
        other.write_bytes(b"new edit")
        with self.assertRaisesRegex(ValueError, "更新"):
            self.commit()
        self.assertEqual(b"original", (self.workspace / "game/index.html").read_bytes())
        self.assertFalse(self.directory.exists())
        other.write_bytes(b"unrelated")
        self.changes["game/index.html"]["after"] = hashlib.sha256(b"unverified").hexdigest()
        with self.assertRaisesRegex(ValueError, "不一致"):
            self.commit()
        self.assertFalse(self.directory.exists())
        self.assertEqual(self.before, standalone.input_hashes(self.workspace))

    def test_retry_only_finalizes_when_exchange_already_happened(self):
        save = writeback_store.save_json

        def stop_after_exchange(path, record):
            if record.get("status") == "applied":
                raise OSError("模拟交换后进程中断")
            save(path, record)

        with patch.object(writeback_store, "save_json", stop_after_exchange), self.assertRaises(OSError):
            self.commit()
        pending = json.loads((self.directory / "receipt.json").read_bytes())
        self.assertEqual("prepared", pending["status"])
        with patch.object(writeback_store, "exchange", side_effect=AssertionError):
            result = writeback_store.finish(self.directory, self.workspace, pending)
        self.assertEqual("applied", result["status"])
        self.assertFalse((self.directory / "exchange").exists())
