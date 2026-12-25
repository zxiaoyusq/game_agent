"""隔离采集服务只传未解压证据，签收时复核归属及每一关的实际加载。"""

import io
import json
import os
import socket
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import auto_source, capture_transport, game_sources, project_imports


class CaptureServiceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_transfer(self):
        capture = self.root / "capture"
        capture.mkdir()
        for name, body in (("capture.json", b"{}"), ("game.zip", b"PK\x03\x04"), ("replay.png", b"\x89PNG")):
            (capture / name).write_bytes(body)
        stream = io.BytesIO()
        capture_transport.send_result(stream, capture)
        data = stream.getvalue()
        capture_transport.receive_result(io.BytesIO(data), self.root / "result")
        for file in capture.iterdir():
            self.assertEqual(file.read_bytes(), (self.root / "result" / file.name).read_bytes())
        for index, invalid in enumerate((data[:-1], data + b"x", b"{}", b'{"error":"failed"}\n')):
            with self.assertRaises(ValueError):
                capture_transport.receive_result(io.BytesIO(invalid), self.root / str(index))

    def test_only_known_files(self):
        for item in ({"../x.zip": 1}, {"x.zip": 1, "y.zip": 1}, {"replay.png": -1}, {"game.zip": 10**12},
                     {"index.html": 1}, {"observation.json": True}):
            header = json.dumps({"files": {"capture.json": 2, **item}}).encode() + b"\n"
            with self.assertRaises(ValueError):
                capture_transport.receive_result(io.BytesIO(header), self.root / "out")
            self.assertFalse((self.root / "out").exists())

    def test_poki_identity_requires_matching_listing_without_resources(self):
        """核对来源时只能发送只读指令。不能把其他游戏或含文件的回执用于同版匹配。"""
        url = "https://poki.com/zh/g/puzzle-demo"
        listing = {"source_url": url, "platform": "poki", "coverage": "listing", "files": [],
                   "reason_code": "metadata_only", "game_id": "12345"}

        def reply(service, target, folder, *, metadata_only):
            self.assertEqual((service, target, metadata_only), ("test.sock", url, True))
            folder.mkdir()
            (folder / "capture.json").write_text(json.dumps({**listing, **change}))

        with patch.object(capture_transport, "socket_path", return_value="test.sock"), \
                patch.object(capture_transport, "capture", side_effect=reply):
            for change in ({"source_url": url + "-other"}, {"coverage": "observed-runtime"},
                           {"files": [{"path": "index.html"}]}, {"game_id": "unknown"}, {"platform": "owned"}):
                with self.subTest(change=change):
                    self.assertEqual(auto_source._read_poki_listing(self.root, url), {"reason_code": "invalid_listing"})
            change = {}
            result = auto_source._read_poki_listing(self.root, url)
            self.assertEqual(result, {"source_url": url, "reason_code": "metadata_only", "game_id": "12345"})

    def test_directory_grant(self):
        root = "https://owned.example/releases/"
        with patch.dict(os.environ, {"GAME_WEB_RUNNER_SOCKET": str(self.root / "runner.sock")}, clear=True):
            self.assertEqual(capture_transport.socket_path(), str(self.root / "capture.sock"))
            self.assertFalse(capture_transport.socket_ready())
            with socket.socket(socket.AF_UNIX) as sock:
                sock.bind(capture_transport.socket_path())
                self.assertTrue(capture_transport.socket_ready())
            self.assertIsNone(game_sources.portal_page(root + "new/"))
            (self.root / "capture-roots.txt").write_text(root + "\n")
            self.assertEqual(game_sources.portal_page(root + "new/"), ("owned", root + "new/index.html"))
            for raw in ("../a/", "a/b/", "a/index.html?v=2", "a/index.html#frag", "a/%2E%2E", "a/.env"):
                self.assertIsNone(game_sources.portal_page(root + raw))

    def test_shared_resource_does_not_cover_a_missing_map(self):
        stage = {"kind": "map", "marker": "lake", "index": 2, "status": "observed",
                 "local_loaded": ["click.ogg", "lake.glb"]}
        self.assertEqual(auto_source._unmatched_stages([stage], [stage]), [])
        for delta in ({"local_loaded": ["click.ogg"]}, {"marker": "bay"}, {"index": 1}):
            self.assertEqual(auto_source._unmatched_stages([stage], [{**stage, **delta}]), ["lake"])

    def test_only_submitter_gets_capture_download(self):
        view = {"source_import": {"origin": {"capture": {"method": "capture"}},
                                  "upload_id": "sample", "sha256": "hash"}}
        options = {"download_base": "https://api.example/mcp/"}
        own = project_imports.with_recovery_downloads(view, authorized=True, **options)
        self.assertEqual(own["captured_package"]["download_url"], "https://api.example/mcp/projects/sample/source.zip")
        other = project_imports.with_recovery_downloads(view, authorized=False, **options)
        self.assertNotIn("captured_package", other)
        self.assertNotIn("upload_id", other["source_import"])
        self.assertNotIn("captured_package", view)
