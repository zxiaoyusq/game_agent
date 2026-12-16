"""仅使用临时构造的存档验证分片、摘要、路径与隔离边界。"""

import hashlib
import io
import json
import os
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import lz4.block
import archive


def _integer(value):
    head = bytearray()
    while value >= 128:
        head.append((value & 127) | 128)
        value >>= 7
    return bytes(head) + bytes([value])


def _field(number, value):
    if isinstance(value, int):
        return _integer(number << 3) + _integer(value)
    return _integer(number << 3 | 2) + _integer(len(value)) + value


def _fixture(filename, *, path="/custom/levels/a.lua", offset=None, corrupt=False, version=5):
    """构造一条 Lua 文本数据。正常用例模拟签名验证，额外集成用例独立执行官方工具。"""
    body = b"return {1, 2}"
    stored = lz4.block.compress(body, store_size=False)
    digest = hashlib.sha1(stored).digest()
    table = digest.ljust(64, b"\0") + struct.pack(">4I", 0, len(body), len(stored), 2)
    index = struct.pack(">I12x4I", version, 1, 112, 48, 20) + hashlib.md5(table).digest() + table
    entry = (_field(1, _field(1, digest)) + _field(2, path.encode()) + _field(3, 1)
             + _field(4, len(body)) + _field(5, len(stored)) + _field(6, 9))
    manifest = _field(1, _field(3, entry)) + _field(3, index[32:48]) + _field(4, 5)
    content = []
    with zipfile.ZipFile(filename, "w") as z:
        parts = {"game.arci": index, "game.arcd": b"x" + stored[1:] if corrupt else stored,
                 "game.dmanifest": manifest, "game.public.der": b"mock", "game.projectc": b"[project]"}
        for name, data in parts.items():
            halves = [(0, data[:2]), (2, data[2:])] if name == "game.arcd" else [(0, data)]
            pieces = []
            for number, (start, value) in enumerate(halves):
                key = name + str(number)
                z.writestr("game/archive/" + key, value)
                pieces.append({"name": key, "offset": offset if number and offset is not None else start})
            content.append({"name": name, "size": len(data), "pieces": pieces})
        z.writestr("game/archive/archive_files.json", json.dumps({"content": content}))
    return body


class DefoldArchiveTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.runtime, self.out, self.bob = root / "package.zip", root / "out", root / "bob.jar"

    def test_split_and_decode(self):
        body = _fixture(self.runtime)
        self.out.mkdir()
        with patch.object(archive, "_read_modules") as bob:
            index = archive.extract(self.runtime, self.out, self.bob)
        bob.assert_called_once()
        self.assertEqual(index["config_files"], 1)
        self.assertEqual(index["unresolved"], 0)
        self.assertEqual((self.out / "defold/custom/levels/a.lua").read_bytes(), body)
        self.assertEqual((self.out / "decoded/custom/levels/a.lua").read_bytes(), body)
        self.assertEqual(json.loads((self.out / "source-index.json").read_bytes()), index)
        self.assertEqual(index["files"][0]["editable_sha256"], hashlib.sha256(body).hexdigest())

    def test_corrupt_data_and_unsafe_paths_leave_no_output(self):
        for changes in ({"version": 6}, {"path": "/../../escape.lua"}, {"offset": 5}, {"corrupt": True}):
            with self.subTest(changes=changes):
                _fixture(self.runtime, **changes)
                with patch.object(archive, "_read_modules") as bob, self.assertRaises(ValueError):
                    archive.extract(self.runtime, self.out, self.bob)
                bob.assert_not_called()
                self.assertFalse(self.out.exists())

    def test_config_paths_do_not_rewrite_gui_text_or_unavailable_resources(self):
        text = b'''script: "/ui/play.gui_scriptc"
  texture: "/images/game.a.texturesetc"
  tile_source: "/builtins/graphics/dot.t.texturesetc"
  particlefx: "/effects/glow.particlefxc"
  path: "/hand.spinescenec"
  material: "/builtins/materials/gui.materialc"
  font: "/ui/special.fontc"
  text: "/example.particlefxc"
'''
        row = {}
        converted = archive._config_text(text, row).decode()
        for target in ("play.gui_script", "game.atlas", "dot.tilesource", "glow.particlefx",
                       "hand.spinescene", "gui.material", "special.fontc", "example.particlefxc"):
            self.assertIn(target + '"', converted)
        self.assertEqual(row["runtime_only_references"], ["/ui/special.fontc"])
        with self.assertRaises(ValueError):
            archive._config_text(b'  texture: "/../game.a.texturesetc"', {})

    def test_visual_config_not_counted_as_lua(self):
        def read_config(bob, inputs, outputs):
            self.assertTrue((inputs / "0.raw").is_file())
            (outputs / "0.bin").write_bytes(body)
            (outputs / "0.config").write_bytes(b'particlefx: "/effects/glow.particlefxc"')

        for suffix in ("guic", "particlefxc"):
            with self.subTest(suffix=suffix), patch.object(archive, "_read_modules", read_config):
                body = _fixture(self.runtime, path="/effects/glow." + suffix)
                target = self.out / suffix
                result = archive.extract(self.runtime, target, self.bob)
                self.assertEqual((result["compiled_modules"], result["config_files"]), (0, 1))
                self.assertEqual(result[suffix[:-1] + "_files"], 1)
                record = result["files"][0]
                self.assertEqual(record["editable_path"], "effects/glow." + suffix[:-1])
                data = (target / "defold" / record["editable_path"]).read_bytes()
                self.assertEqual(data, b'particlefx: "/effects/glow.particlefx"')
                self.assertEqual(hashlib.sha256(data).hexdigest(), record["editable_sha256"])

    def test_reject_wrong_bob_and_nonempty_destination(self):
        _fixture(self.runtime)
        self.bob.write_bytes(b"untrusted")
        with self.assertRaises(ValueError):
            archive.extract(self.runtime, self.out, self.bob)
        self.assertFalse(self.out.exists())
        self.out.mkdir()
        (self.out / "keep").touch()
        with self.assertRaisesRegex(ValueError, "空目录"):
            archive.extract(self.runtime, self.out, self.bob)
        self.assertTrue((self.out / "keep").is_file())

    def test_protobuf_duplicate_and_limit(self):
        data = _field(3, 300) + _field(3, b"abcd")
        self.assertEqual(list(archive.fields(data)), [(3, 300), (3, b"abcd")])
        for invalid in (data[:-1], b"\x00", b"\x0f", b"\x80" * 10):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                list(archive.fields(invalid))

    def test_extra_requires_same_manifest(self):
        data = b"sound"
        digest = hashlib.sha1(data).digest()
        inner = io.BytesIO()
        with zipfile.ZipFile(inner, "w") as archive_zip:
            archive_zip.writestr("liveupdate.game.dmanifest", b"same")
            archive_zip.writestr(digest.hex(), struct.pack(">IB11x", len(data), 0) + data)
        with zipfile.ZipFile(self.runtime, "w") as outer:
            outer.writestr("live.zip", inner.getvalue())
        with zipfile.ZipFile(self.runtime) as outer:
            names = archive._names(outer)
            self.assertEqual(archive._extras(outer, names, b"diff", {digest}), {})
            self.assertEqual(archive._extras(outer, names, b"same", {digest})[digest][-1], data)

    @unittest.skipUnless(os.getenv("DEFOLD_TEST_ZIP") and os.getenv("DEFOLD_TEST_BOB"), "未提供本机授权夹具")
    def test_user_provided_fixture(self):
        result = archive.extract(Path(os.environ["DEFOLD_TEST_ZIP"]), self.out, Path(os.environ["DEFOLD_TEST_BOB"]))
        self.assertTrue(result["compiled_modules"])
        self.assertTrue(result["code_files"])
        for item in result["files"]:
            if item["path"].endswith((".guic", ".particlefxc")) and item["status"] == "decoded":
                self.assertEqual(item["editable_path"], item["path"][:-1])
                self.assertIn("runtime_only_references", item)
            if item["sha256"]:
                data = (self.out / "decoded" / item["path"]).read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest(), item["sha256"])
            if item["editable_path"]:
                data = (self.out / "defold" / item["editable_path"]).read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest(), item["editable_sha256"])


if __name__ == "__main__":
    unittest.main()
