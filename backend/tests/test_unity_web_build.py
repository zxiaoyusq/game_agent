"""用合成 WebGL 文件验证导入、暂存、私有预览与公开发布的边界。"""

import gzip
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services import unity_web
from app.services.workflow import engine, import_runtime, preview, project_imports, publishing
from tests.test_project_imports import archive_bytes, chunks


class UnityWebBuildTests(unittest.IsolatedAsyncioTestCase):
    async def stage(self, files):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        upload = await project_imports.upload_project(root, "alice", "game.zip", "case", chunks(archive_bytes(files)))
        workspace = root / "games" / ("1" * 32)
        workspace.mkdir(parents=True)
        settings = project_imports.materialize(root, "alice", {"upload_id": upload["upload_id"], "project_root": ""},
                                               workspace, workspace.name)
        with patch.object(engine, "STORE", root / "state"):
            import_runtime.stage_build(workspace, settings)
        return workspace, import_runtime.build_directory(workspace)

    async def test_only_unity_payloads_reach_private_builds(self):
        # Brotli 数据是 node:zlib 对 asset 的压缩结果，测试无需额外的 Python 依赖。
        content = {".br": bytes.fromhex("0b0280617373657403"), ".gz": gzip.compress(b"asset"), "": b"asset"}
        types = {"data": "application/octet-stream", "wasm": "application/wasm", "framework.js": "application/javascript"}
        denied = {"Build/config.json.gz", "extra.js.br", "notes/file.data", "lib/sample.wasm.br", "Build/docs/a.data.gz"}
        for directory, suffix in (("", ".br"), ("Build/", ".gz"), ("Build/", "")):
            with self.subTest(directory=directory, suffix=suffix):
                prefix = directory + "demo."
                files = {"index.html": f'<script src="{prefix}loader.js"></script>', prefix + "loader.js": ""}
                files.update({prefix + role + suffix: content[suffix] for role in types})
                workspace, build = await self.stage({**files, **dict.fromkeys(denied, b"private")})
                manifest = publishing.build_manifest(workspace)
                self.assertEqual({item["path"] for item in manifest["files"]}, set(files))
                with self.assertRaisesRegex(ValueError, "不可公开"):
                    publishing.build_manifest(workspace, for_publication=True)
                for name in files:
                    os.utime(build / name, (1, 1))
                self.assertEqual(preview.describe_preview("sample", build, "index.html")["file_count"], len(files))
                for role, media in types.items():
                    path = preview.preview_file(build, prefix + role + suffix)
                    self.assertEqual(path.read_bytes(), content[suffix])
                    if suffix or role == "data":
                        headers = unity_web.response_headers(path)
                        self.assertEqual(headers["Content-Type"], media)
                        self.assertEqual(headers.get("Content-Encoding"), {".br": "br", ".gz": "gzip"}.get(suffix))
                for name in denied:
                    with self.assertRaises(ValueError):
                        preview.preview_file(build, name)

    async def test_ordinary_web_upload_does_not_gain_unity_extensions(self):
        files = {"index.html": "<p>示例</p>", "demo.data": "a", "demo.wasm.br": "b", "Build/demo.framework.js.gz": "c"}
        workspace, build = await self.stage(files)
        self.assertEqual(publishing.build_manifest(workspace)["file_count"], 1)
        with self.assertRaises(ValueError):
            preview.preview_file(workspace, "demo.data")
        (build / "demo.data").write_bytes(b"private")
        with self.assertRaisesRegex(ValueError, "不可公开"):
            publishing.build_manifest(workspace)
