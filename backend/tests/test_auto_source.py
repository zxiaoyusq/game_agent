"""自动取包以请求身份签收，候选基线仍须在原型阶段实际试玩。"""

import hashlib
import json
import os
import sys
import tempfile
import threading
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import auto_source, game_sources, project_imports


class AutoSourceTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.url = "https://www.crazygames.com/game/puzzle-demo"
        self.entry = "https://puzzle-demo.game-files.crazygames.com/puzzle-demo/2/index.html"
        self.runs = []

    def simulate_channels(self, argv, work, timeout):
        """模拟 CLI 输出。原包校验、配额、上传及证据保存仍由产品代码完成。"""
        self.runs.append(argv)
        if argv[0] == "node":
            self.assertTrue((Path(argv[2]) / "index.html").is_file())
            self._write_replay(Path(argv[3]))
            return 0
        self.assertEqual(argv[:3], [sys.executable, str(auto_source.TOOLS / "game-source.py"), "capture"])
        url = argv[3]
        dest = Path(argv[-1])
        dest.mkdir()
        is_y8 = "y8.com" in url
        archive = dest / "puzzle.zip"
        with zipfile.ZipFile(archive, "w") as package:
            package.writestr("index.html", '<canvas width="320" height="320"></canvas>')
        info = {"source_url": url, "entry": self.entry, "filename": archive.name,
                "archive_sha256": hashlib.sha256(archive.read_bytes()).hexdigest(), "files": [{"path": "index.html"}]}
        if not is_y8:
            info.update(platform="crazygames", title="试玩", version="2", status="observed_runtime", failures=[])
            self._write_replay(dest / "replay.json")
        (dest / "capture.json").write_text(json.dumps(info))
        obs = dest / ("observation.json" if is_y8 else "observation-1.json")
        obs.write_text(json.dumps({"entry": self.entry, "loaded": True}))
        return 0 if is_y8 else 2

    @staticmethod
    def _write_replay(path):
        path.write_text(json.dumps({"entry_status": 200, "surface": {"kind": "canvas", "width": 320, "height": 320},
                                    "gameplay_verified": False, "local_failures": [], "page_errors": []}))

    def test_packed_defold_loader_is_not_a_gameplay_baseline(self):
        def capture(argv, work, timeout):
            self.simulate_channels(argv, work, timeout)
            dest = Path(argv[-1])
            archive = dest / "puzzle.zip"
            with zipfile.ZipFile(archive, "a") as package:
                for name in ("dmloader.js", "archive/archive_files.json", "archive/game.arci0", "archive/game.arcd0"):
                    package.writestr(name, b"fixture")
                if editable:
                    package.writestr("game/board.atlas", b"fixture")
            info = json.loads((dest / "capture.json").read_bytes())
            info.update(files=project_imports.archive_manifest(archive)["files"],
                        archive_sha256=hashlib.sha256(archive.read_bytes()).hexdigest())
            if verified:
                info["status"] = "verified_runtime"
                replay = json.loads((dest / "replay.json").read_bytes())
                (dest / "replay.json").write_text(json.dumps({**replay, "gameplay_verified": True}))
            (dest / "capture.json").write_text(json.dumps(info))
            return 0 if verified else 2

        with patch.object(auto_source, "_run", capture):
            for verified, editable in [(False, False), (True, False), (False, True)]:
                result, reason = auto_source._capture(self.root, "client", "crazygames", self.url)
                if verified or editable:
                    self.assertTrue(result)
                else:
                    self.assertIsNone(result)
                    self.assertEqual(reason.status, "packed_defold")

    def test_source_is_private_and_online_identity_is_canonical(self):
        with patch.object(auto_source, "_run", self.simulate_channels):
            resolved, reason = auto_source.acquire_source(self.root, "one", self.url + "?utm_medium=test")
            self.assertFalse(reason)
            selection, origin = resolved
            self.assertEqual(origin["source_url"], self.url)
            self.assertEqual(origin["capture"]["status"], "baseline_required")
            self.assertFalse(origin["capture"]["gameplay_verified"])
            self.assertEqual(self.runs[0][3], self.url)
            replay, reason = auto_source.acquire_source(self.root, "one", self.url)
            self.assertEqual(replay, resolved)
            other, reason = auto_source.acquire_source(self.root, "two", self.url)
        self.assertNotEqual(other[0]["upload_id"], selection["upload_id"])
        self.assertEqual(len(self.runs), 2)
        self.assertIsNone(game_sources.resolve_registered_source(self.root, "one", self.url))
        with self.assertRaises(PermissionError):
            project_imports.inspect_project(self.root, "two", selection["upload_id"])
        proof = project_imports.storage(self.root) / selection["upload_id"] / "captures" / origin["capture"]["evidence_id"]
        self.assertEqual(json.loads((proof / "capture.json").read_bytes())["archive_sha256"], origin["archive_sha256"])
        self.assertTrue((proof / "replay.json").is_file())

    def test_unsupported_page_does_not_start_capture(self):
        with patch.object(auto_source, "_run") as run:
            result, reason = auto_source.acquire_source(self.root, "one", "https://play.example/game")
            self.assertIsNone(result)
            self.assertIn("暂无", reason)
            run.assert_not_called()

    def test_missing_level_rejected_even_with_old_success_receipt(self):
        def incomplete(argv, work, timeout):
            self.simulate_channels(argv, work, timeout)
            dest = Path(argv[-1])
            archive = dest / "puzzle.zip"
            with zipfile.ZipFile(archive, "a") as package:
                package.writestr("game.js", "const map = 'maps/east.glb';")
            info = json.loads((dest / "capture.json").read_bytes())
            info.update(files=project_imports.archive_manifest(archive)["files"], status="verified_runtime",
                        archive_sha256=hashlib.sha256(archive.read_bytes()).hexdigest(), level_assets={"missing": []})
            (dest / "capture.json").write_text(json.dumps(info))
            return 0

        with patch.object(auto_source, "_run", incomplete):
            result, reason = auto_source.acquire_source(self.root, "one", self.url)
        self.assertIsNone(result)
        self.assertIn("maps/east.glb", reason)
        self.assertFalse(list(project_imports.storage(self.root).glob("*/source.zip")))

    def test_source_and_offline_evidence_required(self):
        for index, (changes, replay_changes) in enumerate((
                ({"source_url": self.url + "-other"}, {}),
                ({"status": "host_bound"}, {}),
                ({"status": "incomplete_runtime"}, {}),
                ({"missing_required": ["board.png"]}, {}),
                ({"failures": [{"path": "sfx.mp3"}]}, {}),
                ({}, {"host_redirect": "https://poki.com/sitelock"}),
                ({}, {"surface": None}),
                ({}, {"page_errors": ["加载错误"]}),
                ({"archive_sha256": "0" * 64}, {}))):
            def reject(argv, work, timeout):
                self.simulate_channels(argv, work, timeout)
                out = Path(argv[-1])
                for file, delta in (("capture.json", changes), ("replay.json", replay_changes)):
                    current = json.loads((out / file).read_bytes())
                    (out / file).write_text(json.dumps({**current, **delta}))
                return 2
            with self.subTest(changes=changes, replay=replay_changes), patch.object(auto_source, "_run", reject):
                result, reason = auto_source.acquire_source(self.root, f"user-{index}", self.url)
                self.assertIsNone(result)
                self.assertTrue(reason)
        self.assertEqual(list(project_imports.storage(self.root).glob("*/record.json")), [])

    def test_package_failure_distinguishes_online_and_local_errors(self):
        """不能把 HTTP 200 后缓存丢失报成本地入口损坏，也不能输出外部回执的原文。"""
        describe = auto_source._package_failure
        files = {"files": [{}] * 10}
        valid = {"entry_status": 200}
        evicted = [{"path": "内部路径/" + suffix, "reason": "浏览器已清除缓存中的响应体"}
                   for suffix in ("a.wasm.unityweb", "a.data.unityweb")]
        problem = describe({**files, "failures": evicted}, valid)
        for text in ("10 个文件", "2 个在线响应", ".wasm.unityweb", ".data.unityweb"):
            self.assertIn(text, problem)
        self.assertNotIn("内部路径", problem)
        self.assertNotIn("入口", problem)
        self.assertIn("入口返回 HTTP 503", describe(files, {"entry_status": 503}))
        self.assertIn("未收到入口响应", describe(files, {}))
        self.assertIn("缺少 1 个必需文件", describe({**files, "missing_required": ["x"]}, valid))
        self.assertEqual(describe(files, valid), "")

    def test_y8_requires_local_replay(self):
        with patch.object(auto_source, "_run", self.simulate_channels):
            result, _ = auto_source.acquire_source(self.root, "one", "https://zh.y8.com/games/demo")
        self.assertTrue(result)
        self.assertEqual(result[1]["capture"]["platform"], "y8")
        self.assertEqual([argv[0] for argv in self.runs], [sys.executable, "node"])

    def test_concurrent_retries_share_one_capture(self):
        started, release = threading.Event(), threading.Event()

        def capture(argv, work, timeout):
            started.set()
            release.wait(2)
            return self.simulate_channels(argv, work, timeout)

        with patch.object(auto_source, "_run", capture), ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(auto_source.acquire_source, self.root, "one", self.url)
            self.assertTrue(started.wait(2))
            second = executor.submit(auto_source.acquire_source, self.root, "one", self.url)
            release.set()
            self.assertEqual(first.result(), second.result())
        self.assertEqual(len(self.runs), 1)

    def test_child_process_does_not_inherit_model_key(self):
        # 用受控子进程记录环境变量名称，凭据原值不进入日志或测试产物。
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test", "GITHUB_TOKEN": "test"}):
            code = auto_source._run([sys.executable, "-c", "import os; print('就绪'); "
                                     "assert 'OPENAI_API_KEY' not in os.environ and 'GITHUB_TOKEN' not in os.environ"],
                                    self.root, timeout=5)
        self.assertEqual(code, 0)

    def test_capacity_does_not_commit_a_failed_request(self):
        capacity = threading.BoundedSemaphore(1)
        capacity.acquire()
        with patch.object(auto_source, "_SLOTS", capacity), patch.object(auto_source, "_run", self.simulate_channels):
            with self.assertRaises(auto_source.CaptureBusy):
                auto_source.acquire_source(self.root, "one", self.url)
            capacity.release()
            resolved, _ = auto_source.acquire_source(self.root, "one", self.url)
        self.assertTrue(resolved)
