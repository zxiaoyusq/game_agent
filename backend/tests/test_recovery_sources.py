"""仅用临时目录测试受托管 H5 恢复工程的交接，不访问游戏站点或模型。"""

import asyncio
import hashlib
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

from app.services.workflow import project_imports, recovery_sources


class RecoverySourceTests(unittest.TestCase):
    url = "https://poki.com/zh/g/demo"
    owner = "mcp:fixture"

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.runtime = self.root / "original.zip"
        self.vendor = self.root / "dependencies"
        self.vendor.mkdir()
        (self.vendor / "lua.js").write_bytes(b"// test")
        self.handoff = self.root / "handoff"
        with zipfile.ZipFile(self.runtime, "w") as archive:
            for name, data in {"index.html": b"<title>Host</title>", "game.wasm": b"game"}.items():
                archive.writestr(name, data)
                self.write("web/original/" + name, data)
        self.write("defold/game.project", b"[project]\ntitle = Demo\nversion = 1")
        Image.new("RGB", (4, 4)).save(self.handoff / "defold/board.png")
        self.write("defold/path.lua", b"return true")
        self.write("defold/custom/levels/01.lua", b"return {1}")
        self.write("docs/start.md", b"[Lua](../project/path.lua)")
        self.write("index/level-rules.csv", b"1,project/custom/levels/01.lua")
        self.write("compiled/path.luac", b"compiled")
        code = hashlib.sha256(b"compiled").hexdigest()
        level = hashlib.sha256(b"return {1}").hexdigest()
        self.write("verification/build-roundtrip.csv",
                   f"file,original,rebuilt,same\npath.luac,{code},{code},1\ncustom/levels/01.lua,{level},{level},1\n".encode())
        self.checksums()

    def write(self, name, data):
        path = self.handoff / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def checksums(self):
        lines = [hashlib.sha256(path.read_bytes()).hexdigest() + "  " + path.relative_to(self.handoff).as_posix()
                 for path in self.handoff.rglob("*") if path.is_file() and path.name != "SHA256SUMS.txt"]
        self.write("SHA256SUMS.txt", "\n".join(lines).encode())

    def register(self):
        return recovery_sources.register_recovery(self.root, self.owner, self.url, self.runtime,
                                                  self.handoff, vendor=self.vendor)

    def resolve(self, **kwargs):
        return recovery_sources.resolve_recovery(self.root, kwargs.pop("owner", self.owner),
                                                 kwargs.pop("url", self.url), **kwargs)

    def test_owner_version_and_repeat_import(self):
        selection, origin = self.register()
        digest = hashlib.sha256(self.runtime.read_bytes()).hexdigest()
        self.assertEqual(self.register(), (selection, origin))
        self.assertIsNone(self.resolve(owner="mcp:other"))
        self.assertIsNone(self.resolve(digest="f" * 64))
        self.assertIsNone(self.resolve(url=self.url + "?version=2"))
        self.assertEqual(self.resolve(url=self.url + "/?utm_source=n#1", digest=digest), (selection, origin))
        recovery = origin["recovery"]
        self.assertEqual(recovery["runtime_sha256"], digest)
        self.assertFalse(recovery["standalone_verified"])
        self.assertEqual((recovery["art_files"], recovery["code_files"], recovery["level_files"]), (1, 2, 1))
        self.assertNotIn(self.owner, json.dumps(origin))
        self.assertNotIn(str(self.root), json.dumps(origin))
        with project_imports.stage_import(self.root, self.owner, selection, origin) as result:
            self.assertEqual(result.metadata["engine"], "static-web")
            self.assertEqual(result.metadata["sha256"], recovery["package_sha256"])
            legacy = {**result.metadata, "engine_profile": {"source_engine": "unknown", "unity_data_paths": []}}
            identified = project_imports.with_engine_profile(self.root, legacy)
            self.assertEqual(identified["engine_profile"]["source_engine"], "defold")
            self.assertEqual(legacy["engine_profile"]["source_engine"], "unknown")
            self.assertIn("当前不能试玩", (result.directory / "index.html").read_text())
            self.assertFalse((result.directory / "web").exists())
            self.assertIn("game-data/lua.json", result.metadata["preserve_paths"])
            scripts = json.loads((result.directory / "game-data/lua.json").read_bytes())
            self.assertEqual(scripts["path.lua"], "return true")
            self.assertEqual(scripts["custom/levels/01.lua"], "return {1}")
            self.assertIn("board.png", json.loads((result.directory / "game-data/art.json").read_bytes()))
            self.assertEqual((result.directory / "vendor/lua.js").read_bytes(), b"// test")
            self.assertIn("../defold/path.lua", (result.directory / "docs/start.md").read_text())
            self.assertIn(",defold/custom/levels/01.lua", (result.directory / "index/level-rules.csv").read_text())

    def test_runtime_must_match_every_original(self):
        self.write("web/original/game.wasm", b"different")
        self.checksums()
        with self.assertRaisesRegex(ValueError, "逐一匹配"):
            self.register()
        self.assertIsNone(self.resolve())

    def test_bad_handoff_does_not_replace_registered_version(self):
        previous = self.register()
        self.write("defold/board.png", b"changed")
        with self.assertRaisesRegex(ValueError, "清单不符"):
            self.register()
        self.assertEqual(self.resolve(), previous)

    def test_incomplete_build_coverage(self):
        self.write("defold/extra.script", b"return {}")
        self.checksums()
        with self.assertRaisesRegex(ValueError, "未完整覆盖"):
            self.register()

    def test_unreadable_image_and_mixed_receipts_rejected(self):
        self.register()
        self.write("defold/board.png", b"bad")
        self.checksums()
        with self.assertRaisesRegex(ValueError, "图片无效"):
            self.register()
        # 索引和包内的摘要与计数必须相互印证，不能通过修改索引夸大交接范围。
        record = recovery_sources._record(self.root, self.owner, self.url)
        origin = json.loads(record.read_bytes())
        origin["recovery"]["art_files"] = 100
        record.write_text(json.dumps(origin))
        with self.assertRaisesRegex(ValueError, "版本不一致"):
            self.resolve()

    def test_symlink_and_private_file_rejected(self):
        (self.vendor / "redirect").symlink_to(self.runtime)
        with self.assertRaisesRegex(ValueError, "符号链接"):
            self.register()
        (self.vendor / "redirect").unlink()
        (self.vendor / ".env").touch()
        with self.assertRaisesRegex(ValueError, "不允许"):
            self.register()

    def test_tampered_archive_rejected_on_lookup(self):
        selection, origin = self.register()
        for upload_id in (selection["upload_id"], origin["recovery"]["runtime_upload_id"]):
            with self.subTest(upload_id=upload_id):
                path = project_imports.storage(self.root) / upload_id / "source.zip"
                data = path.read_bytes()
                path.write_bytes(b"tampered")
                with self.assertRaises(ValueError):
                    self.resolve()
                path.write_bytes(data)

    def test_duplicate_upload_keeps_bound_receipt(self):
        selection, origin = self.register()

        async def chunks():
            yield self.runtime.read_bytes()

        other = asyncio.run(project_imports.upload_project(self.root, self.owner, "copy.zip", "again", chunks()))
        self.assertNotEqual(other["upload_id"], origin["recovery"]["runtime_upload_id"])
        self.assertEqual((selection, origin), self.resolve())
        # 不能在指定回执丢失时，擅自返回内容相同的另一份回执。
        self.assertIsNone(project_imports.find_upload_by_digest(self.root, self.owner, other["sha256"],
                                                               upload_id="0" * 32))
