"""用临时工作区验证批量资产只读工具的分页、差异、限额和路径边界。"""

import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import batch_reads
from app.services.workflow.artifact_privacy import RetiredArtifacts


class BatchReadTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        self.events = []
        self.bind({"initial_snapshot": {}})

    def bind(self, run):
        self.tools = {t.name: t for t in batch_reads.create_batch_read_tools(
            self.workspace, run, lambda *event: self.events.append(event))}

    def write(self, name, data=b"data"):
        file = self.workspace / name
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_bytes(data)
        return hashlib.sha256(data).hexdigest()

    def inspect(self, **arguments):
        return json.loads(self.tools["batch_inspect_assets"].invoke(arguments))

    def compare(self, **arguments):
        return json.loads(self.tools["compare_asset_manifests"].invoke(arguments))

    def test_summary_and_deduplicated_pages_reuse_only_unchanged_digests(self):
        for i in range(193):
            self.write(f"images/{i:03}.json", str(i % 20).encode())
        with patch.object(hashlib, "file_digest", wraps=hashlib.file_digest) as hash_file:
            result = self.inspect()
            self.assertEqual((result["files"], result["unique"], result["duplicates"]), (193, 20, 173))
            self.assertEqual(result["entries"], [])
            self.assertLess(len(json.dumps(result)), 256)
            first = self.inspect(directory="images", limit=11, deduplicate=True)
            second = self.inspect(directory="images", limit=11, offset=first["next_offset"], deduplicate=True)
            self.assertEqual(first["total"], 20)
            self.assertIsNone(second["next_offset"])
            self.assertEqual([e["path"] for e in first["entries"] + second["entries"]],
                             [f"images/{i:03}.json" for i in range(20)])
            self.assertEqual(hash_file.call_count, 193)
            # 同名、同大小的文件被替换时必须重新计算，不复用翻页缓存。
            digest = self.write("change.tmp", b"X")
            (self.workspace / "change.tmp").replace(self.workspace / "images/000.json")
            changed = self.inspect(limit=1)
            self.assertEqual(changed["entries"][0]["sha256"], digest)
            self.assertEqual(changed["unique"], 21)
            self.assertEqual(hash_file.call_count, 194)
        self.assertTrue(all(kind == "asset_batch_read" and "entries" not in data for kind, _, data in self.events))

    def test_imported_changes_use_authorized_original_only_and_keep_relative_paths(self):
        same = self.write("build/stay.png")
        new = self.write("build/modified.ogg", b"new")
        self.write("build/added.png")
        self.write("output/ignored.png")
        self.write("outside.png")
        self.write("build/old.json")
        before = {"build/stay.png": same, "build/modified.ogg": same, "build/deleted.png": same,
                  "output/ignored.png": new, "build/old.json": same}
        self.bind({"source_import": {"output_dir": "output"}, "initial_snapshot": {}})
        retired = RetiredArtifacts(files={"build/old.json": {same}})
        with patch.object(batch_reads.import_runtime, "import_record", return_value={"files": before}) as record, \
                patch.object(RetiredArtifacts, "load_current", return_value=retired):
            changes = self.compare(directory="build", limit=2)
            record.assert_called_once_with(self.workspace)
            self.assertEqual((changes["added"], changes["deleted"], changes["modified"], changes["unchanged"]),
                             (1, 1, 1, 1))
            self.assertEqual([e["change"] for e in changes["entries"]], ["added", "deleted"])
            rest = self.compare(directory="build", offset=changes["next_offset"], limit=2)
            self.assertEqual(rest["entries"], [{"path": "build/modified.ogg", "change": "modified",
                                                "previous_sha256": same, "sha256": new}])
            self.assertIsNone(rest["next_offset"])
            self.assertEqual(self.compare()["modified"], 1)
            self.assertEqual(self.inspect()["files"], 4)
        with patch.object(batch_reads.import_runtime, "import_record", return_value=None):
            with self.assertRaisesRegex(ValueError, "缺少冻结输入"):
                self.compare()

    def test_initial_snapshot_gaps_are_not_reported_as_proven_additions(self):
        self.write("music.wav")
        current = self.compare(limit=1)
        self.assertEqual(current["untracked"], 1)
        self.assertNotIn("added", current)
        self.assertEqual(current["entries"][0]["change"], "untracked")
        self.bind({})
        with self.assertRaisesRegex(ValueError, "缺少冻结输入"):
            self.compare()

    def test_private_directories_links_and_non_files_are_not_read(self):
        for path in ("dist/out.json", ".game-agent/data.json", "node_modules/pkg/data.json", ".env.json",
                     "workflow/report.png", "credentials.json", "hidden/.private/image.png", "app.js"):
            self.write(path)
        self.assertEqual(self.inspect()["files"], 0)
        (self.root / "private.json").write_text("不允许读取")
        (self.workspace / "outside").symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "目录不能含链接"):
            self.compare()
        for directory in ("../", "/tmp", "a/../b", "outside", "outside/workspace", "node_modules",
                          ".game-agent", "dist", "workflow", "C:\\Users", "x\x00"):
            with self.subTest(directory=directory), self.assertRaises(ValueError):
                self.inspect(directory=directory)
        (self.workspace / "outside").unlink()
        for create in (lambda p: p.symlink_to(self.root / "private.json"),
                       lambda p: p.hardlink_to(self.root / "private.json"), os.mkfifo):
            target = self.workspace / "link.json"
            create(target)
            with self.assertRaisesRegex(ValueError, "普通资源文件"):
                self.inspect()
            target.unlink()
        self.assertEqual(len(self.events), 1)

    def test_scan_and_response_limits_never_return_silent_partial_counts(self):
        for i in range(100):
            self.write(f"{i:03}-{'图' * 64}.png")
        with patch.object(batch_reads, "_MAX_ENTRIES", 99), self.assertRaisesRegex(ValueError, "目录条目"):
            self.inspect()
        with patch.object(batch_reads, "_MAX_BYTES", 399), self.assertRaisesRegex(ValueError, "资源总量"):
            self.inspect()
        for args in ({"offset": -1}, {"limit": -1}, {"limit": 101}):
            with self.subTest(**args), self.assertRaises(ValueError):
                self.inspect(**args)
        self.assertEqual(self.events, [])
        first = self.inspect(limit=100)
        self.assertLess(first["returned"], 100)
        self.assertLess(len(json.dumps(first, ensure_ascii=False).encode()), 16_384)
        self.assertEqual(first["next_offset"], first["returned"])
        self.assertEqual(self.inspect(limit=1, offset=first["next_offset"])["entries"][0]["path"][:3],
                         f"{first['returned']:03}")
