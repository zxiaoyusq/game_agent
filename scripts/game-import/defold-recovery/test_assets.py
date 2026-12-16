"""小型自制 TextureSet 夹具，用于测试图集导出和不可信输入校验。"""

import hashlib
import json
import os
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import archive
import assets
from test_archive import _field


def _fixture(root, *, name="player", texture="/game/ui.texturec", dimension=4, geometry=0, page=0):
    decoded = root / "decoded/game"
    decoded.mkdir(parents=True)
    # 左侧是普通 2x1 帧，右侧是按顺时针打包的 2x1 帧。动画按右、左顺序播放。
    left = struct.pack("<8f", 0, .5, 0, 1, .5, 1, .5, .5)
    right = struct.pack("<8f", .75, 1, 1, 1, 1, 0, .75, 0)
    coords = left + right + left + right + right + left
    frames = b""
    for anim, start, end in ((name, 2, 3), ("icon", 3, 4), ("walk", 4, 6)):
        data = b"".join(_field(tag, value) for tag, value in enumerate(
            [anim.encode(), 2, 1, start, end, 8, 3 if anim == "walk" else 0], 1))
        frames += _field(2, data)
    resource = (_field(1, texture.encode()) + frames + _field(6, 2) + _field(18, coords)
                + _field(21, geometry) + _field(25, page) + b"".join(_field(22, n) for n in (0, 1, 0, 1, 1, 0)))
    (decoded / "ui.a.texturesetc").write_bytes(resource)
    layer = b"".join(_field(tag, value) for tag, value in (
        (1, dimension), (2, 2), (3, dimension), (4, 2), (5, 2), (8, b"mock"), (9, 3)))
    (decoded / "ui.texturec").write_bytes(_field(1, layer) + _field(2, 1) + _field(3, 1))
    spine = {"bones": [{"name": "root"}], "animations": {"run": {}},
             "skins": [{"name": "default", "attachments": {"head": {"icon": {}}}}]}
    (decoded / "head.spinejsonc").write_text(json.dumps(spine))
    (decoded / "head.spinescenec").write_bytes(
        _field(1, b"/game/head.spinejsonc") + _field(2, b"/game/ui.a.texturesetc"))


class DefoldAssetsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.out = root / "out"
        self.basisu = root / "basisu"
        self.basisu.write_bytes(b"mock")
        self.sheet = Image.new("RGBA", (4, 2))
        self.sheet.putpixel((3, 0), (255, 0, 0, 255))
        self.sheet.putpixel((3, 1), (0, 255, 0, 255))

    def run_fixture(self):
        with patch.object(assets, "BASISU_SHA256", hashlib.sha256(b"mock").hexdigest()), \
                patch.object(assets, "_unpack", return_value=self.sheet):
            return assets.extract_assets(self.out, self.basisu)

    def test_rotation_animation_and_spine(self):
        _fixture(self.out)
        result = self.run_fixture()
        self.assertEqual((result["images"], result["rotated"], result["spine_references"]), (2, 1, 1))
        path = self.out / "defold/game"
        with Image.open(path / "images/ui/icon.png") as icon:
            self.assertEqual(icon.size, (2, 1))
            self.assertEqual(icon.getpixel((0, 0)), (255, 0, 0, 255))
            self.assertEqual(icon.getpixel((1, 0)), (0, 255, 0, 255))
        self.assertIn("PLAYBACK_LOOP_FORWARD", (path / "ui.atlas").read_text())
        self.assertIn('atlas: "/game/ui.atlas"', (path / "head.spinescene").read_text())
        self.assertEqual((path / "head.spinejson").read_bytes(), (self.out / "decoded/game/head.spinejsonc").read_bytes())
        index = json.loads((self.out / "index/art.json").read_bytes())
        self.assertEqual(index["atlases"][0]["animations"][-1]["indices"], [1, 0])
        self.assertEqual(index["skeletons"][0]["references"][0]["image"], "icon")

    def test_decline_unsafe_unsupported_and_oversized(self):
        for options in ({"name": "../../escape"}, {"texture": "/../../../escape.texturec"}, {"name": "iCON"},
                        {"geometry": 1}, {"page": 2}, {"dimension": 2**30}):
            with self.subTest(options=options), tempfile.TemporaryDirectory() as d:
                self.out = Path(d)
                _fixture(self.out, **options)
                with self.assertRaises(ValueError):
                    self.run_fixture()

    def test_foreign_binary_symlink_and_bad_spine(self):
        _fixture(self.out)
        with self.assertRaises(ValueError):
            assets.extract_assets(self.out, self.basisu)
        link = self.out / "defold"
        link.symlink_to(self.out.parent, target_is_directory=True)
        with self.assertRaises(ValueError):
            self.run_fixture()
        link.unlink()
        path = self.out / "decoded/game/head.spinejsonc"
        path.write_text(path.read_text().replace("icon", "absent"))
        with self.assertRaises(ValueError):
            self.run_fixture()

    def test_basis_header_and_alpha(self):
        # 使用合成的单切片 Basis 头和模拟解码器，校验切片越界会在启动进程前终止。
        buf = bytearray(116)
        buf[:6] = b"sB\x13\x00M\x00"
        buf[8], buf[14], buf[17], buf[20], buf[65] = 39, 1, 1, 1, 77
        struct.pack_into("<HHHHII", buf, 82, 1, 2, 1, 1, 100, 16)
        with patch.object(assets.subprocess, "run") as run:
            with self.assertRaises(ValueError):
                assets._unpack(buf, (1, 4), self.basisu)
            run.assert_not_called()

            def fake_decode(command, **kwargs):
                self.assertIn("--unshare-all", command)
                self.assertEqual(kwargs["env"], {})
                work = Path(command[command.index("--bind") + 1])
                rgb = Image.new("RGB", (1, 2), (12, 40, 140))
                alpha = Image.new("L", (1, 2))
                alpha.putpixel((0, 1), 128)
                rgb.save(work / "sheet_unpacked_rgb_UASTC_4x4_0000.png")
                alpha.save(work / "sheet_unpacked_a_UASTC_4x4_0000.png")

            run.side_effect = fake_decode
            image = assets._unpack(buf, (1, 2), self.basisu)
            self.assertEqual(image.getpixel((0, 0)), (24, 80, 255, 128))
            self.assertEqual(image.getpixel((0, 1)), (0, 0, 0, 0))

    @unittest.skipUnless(all(os.getenv(k) for k in ("DEFOLD_TEST_ZIP", "DEFOLD_TEST_BOB", "DEFOLD_TEST_BASISU")),
                         "未提供本机授权夹具和工具")
    def test_authorized_package(self):
        archive.extract(Path(os.environ["DEFOLD_TEST_ZIP"]), self.out, Path(os.environ["DEFOLD_TEST_BOB"]))
        result = assets.extract_assets(self.out, Path(os.environ["DEFOLD_TEST_BASISU"]))
        index = json.loads((self.out / "index/art.json").read_bytes())
        self.assertEqual(result, index["summary"])
        expected = os.getenv("DEFOLD_TEST_ART")
        for atlas in index["atlases"]:
            for frame in atlas["frames"]:
                png = self.out / atlas["root"] / frame["file"]
                self.assertEqual(hashlib.sha256(png.read_bytes()).hexdigest(), frame["sha256"])
        if expected:
            for path in (self.out / "defold").rglob("*"):
                if path.suffix in (".png", ".atlas", ".spinejson", ".spinescene"):
                    self.assertEqual(path.read_bytes(), (Path(expected) / path.relative_to(self.out / "defold")).read_bytes())


if __name__ == "__main__":
    unittest.main()
