"""包体报告以签收 ZIP 和逐文件构建摘要为准。"""

import hashlib
import json
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from app.services.workflow import publishing
from app.services.workflow.package_report import write_package_report


class PackageReportTests(TestCase):
    def setUp(self):
        self.store = Path(self.enterContext(TemporaryDirectory()))
        self.workspace = self.store / "game"
        self.folder = self.workspace / "releases"
        self.folder.mkdir(parents=True)
        self.source = self.store / "project_imports" / ("a" * 32) / "source.zip"
        self.source.parent.mkdir(parents=True)
        self.report = self.folder / "package-report.json"
        self.run = {"id": "example", "source_import": {"upload_id": "a" * 32}}
        self.receipt = {"run_id": "example", "archives": {}, "verification": "art-preview"}
        self.write_zip("modified-project.zip", {"index.html": b"old", "tool.js": b"js", "copy.js": b"js"})
        self.write_zip("game-h5.zip", {"index.html": b"new", "更改.png": b"x"})

    def write_zip(self, name, files):
        archive = self.folder / name
        with zipfile.ZipFile(archive, "w") as z:
            for path, content in files.items():
                z.writestr(path, content)
        self.receipt["archives"][name] = {"bytes": archive.stat().st_size,
                                          "sha256": hashlib.sha256(archive.read_bytes()).hexdigest()}
        if name == "game-h5.zip":
            rows = [{"path": path, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                    for path, data in sorted(files.items())]
            self.receipt["build_sha256"] = publishing._digest(rows)
        return archive.stat().st_size

    def write(self):
        return write_package_report(self.workspace, self.run, self.receipt, store=self.store)

    def test_art_preview_without_original_or_build_event(self):
        self.receipt["optimization"] = {"pruned_count": 2}
        report = self.write()
        self.assertEqual(report, json.loads(self.report.read_bytes()))
        self.assertIsNone(report["source_bytes"])
        self.assertIsNone(report["delta_bytes"])
        self.assertEqual(report["warnings"], [])
        self.assertEqual(report["verification"], "art-preview")
        self.assertEqual(report["optimization"], self.receipt["optimization"])
        # 大小不变的内容替换仍然要记录，多个原文件不能按摘要合并。
        self.assertEqual([item["path"] for item in report["changed"]], ["index.html"])
        self.assertEqual([item["path"] for item in report["added"]], ["更改.png"])
        self.assertEqual([item["path"] for item in report["excluded"]], ["copy.js", "tool.js"])
        project = report["archives"]["modified-project.zip"]
        self.assertEqual(project["by_type"][".js"]["count"], 2)
        self.assertEqual(project["duplicates"][0]["paths"], ["copy.js", "tool.js"])
        self.assertEqual(project["largest"][0]["path"], "index.html")
        self.assertEqual(report["saved_bytes"], report["project_bytes"] - report["runtime_bytes"])

    def test_growth_requires_both_thresholds_and_current_attempt(self):
        self.receipt.pop("verification")
        self.run.update(attempt=2, events=[
            {"type": "validation_completed", "data": {"command": "import:build", "attempt": i,
                                                      "staging": {"package": {"pruned_count": i}}}}
            for i in (2, 1)
        ])
        # 原包 4MB 与 6MB 分别使两个条件成为瓶颈，在界限上不能告警。
        for original in (4_000_000, 6_000_000):
            with zipfile.ZipFile(self.source, "w") as z:
                z.writestr("index.html", b"x" * (original - 118))
            self.assertEqual(self.source.stat().st_size, original)
            self.run["source_import"]["sha256"] = hashlib.sha256(self.source.read_bytes()).hexdigest()
            for increment in (0, 1):
                target = original + max(original // 5, 1_000_000) + increment
                self.write_zip("game-h5.zip", {"index.html": b"x" * (target - 118)})
                result = self.write()
                self.assertEqual(result["delta_bytes"], target - original)
                self.assertEqual(bool(result["warnings"]), bool(increment))
                self.assertEqual(result["optimization"]["pruned_count"], 2)

    def test_invalid_receipts_do_not_overwrite_previous_report(self):
        self.report.write_text("上次报告")
        for record, key in [(self.receipt, "run_id"), (self.receipt, "build_sha256"),
                            (self.receipt["archives"]["game-h5.zip"], "bytes"),
                            (self.receipt["archives"]["modified-project.zip"], "sha256")]:
            previous = record.pop(key)
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.write()
            record[key] = previous
        self.write_zip("game-h5.zip", {"main.js": b"entry"})
        with self.assertRaises(ValueError):
            self.write()
        (self.folder / "modified-project.zip").unlink()
        with self.assertRaises(ValueError):
            self.write()
        self.assertEqual(self.report.read_text(), "上次报告")

    def test_rejects_links_at_input_and_output_paths(self):
        outside = self.store / "outside"
        outside.write_bytes(b"outside")
        for path in (self.report, self.source, self.folder / "game-h5.zip"):
            path.unlink(missing_ok=True)
            path.symlink_to(outside)
            with self.subTest(path=path.name), self.assertRaises(ValueError):
                self.write()
            path.unlink()
        self.assertEqual(outside.read_bytes(), b"outside")
