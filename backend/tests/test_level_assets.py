"""关卡依赖核验只用自制的本地 ZIP，不访问外部平台。"""

import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from app.services.workflow import level_assets


def model():
    """含一个空场景的最小 glTF 2.0 二进制文件。"""
    body = b'{"asset":{"version":"2.0"},"scenes":[{}]}'
    body += b" " * (-len(body) % 4)
    return struct.pack("<4sIII4s", b"glTF", 2, 20 + len(body), len(body), b"JSON") + body


class LevelAssetTests(unittest.TestCase):
    def pack(self, **files):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        archive = folder / "game.zip"
        with ZipFile(archive, "w") as package:
            for name, content in files.items():
                package.writestr(name, content)
        return archive

    def test_dynamically_loaded_glb_also_requires_a_valid_header(self):
        archive = self.pack(**{"index.html": "<canvas></canvas>", "maps/a.glb": b"<html>missing</html>"})
        audit = level_assets.audit_level_assets(archive, replay={"stage_probes": [{"local_loaded": ["maps/a.glb"]}]})
        self.assertEqual(audit["invalid"], ["maps/a.glb"])
        self.assertFalse(audit["declared"])

    def test_declarations_are_distinct_from_actual_loads(self):
        archive = self.pack(**{
            "dist/index.html": "<script>const a='maps/a.glb?token=private'</script>",
            "dist/src/config.js": """const rooms = ['maps/a.glb', '../maps/b.glb', '/maps/C.GB#entry',
                'maps/space%201.glb', 'maps/d.glb', 'maps/e.glb', 'maps/f.glb'];
                // 'maps/unused.glb'
                /* 'maps/optional.glb' */
                const remote = ['https://example.org/maps/remote.glb', '//example.org/maps/z.glb'];
                const dynamic = `maps/${id}.glb`;""",
            "dist/maps/a.glb": model(), "dist/maps/b.glb": model(), "dist/maps/C.GB": b"ok",
            "maps/d.glb": model(), "dist/other/f.glb": model(), "examples/game.js": "'maps/outside.glb'",
        })
        audit = level_assets.audit_level_assets(archive, project_root="dist", replay={"local_loaded": ["maps/a.glb"]})
        self.assertEqual(audit["missing"], ["maps/d.glb", "maps/e.glb", "maps/f.glb", "maps/space 1.glb"])
        self.assertEqual(audit["loaded"], ["maps/a.glb"])
        self.assertEqual(audit["unobserved"], ["maps/C.GB", "maps/b.glb"])
        self.assertEqual(audit["dynamic_sources"], ["src/config.js"])
        self.assertNotIn("private", str(audit))
        self.assertEqual(audit["declared"]["maps/d.glb"], "src/config.js")

    def test_relative_manifest_buffers_and_nested_tiles(self):
        archive = self.pack(**{
            "maps/levels.json": r'["cave.gltf","textures\/grass.png","zone.tmj"]',
            "maps/cave.gltf": '{"buffers":[{"uri":"./cave.bin"}],"images":[{"uri":"data:image/png;base64,AAAA"},'
                              '{"uri":"../sun.png?v=3"},{"uri":"water.png"}]}',
            "maps/zone.tmj": '{"tilesets":[{"source":"tiles/stone.tsj"}]}',
            "maps/tiles/stone.tsj": '{"image":"stone.png"}',
            "maps/textures/grass.png": b"ok", "sun.png": b"ok", "cave.bin": b"wrong-folder",
        })
        audit = level_assets.audit_level_assets(archive)
        self.assertEqual(audit["missing"], ["maps/cave.bin", "maps/tiles/stone.png", "maps/water.png"])
        self.assertEqual(audit["declared"]["maps/water.png"], "maps/cave.gltf")
        self.assertNotIn("data:", str(audit))

    def test_partial_or_html_response_cannot_fill_model_slot(self):
        archive = self.pack(**{"game.js": "load('a.glb','b.glb','c.glb','levels/empty.json')",
                               "a.glb": model()[:-1], "b.glb": b"<!DOCTYPE html><body>fallback</body>",
                               "c.glb": b"", "levels/empty.json": b""})
        with self.assertRaisesRegex(level_assets.LevelAssetError, "异常 4 项"):
            level_assets.require_level_assets(archive, replay={"local_loaded": ["b.glb"]})

    def test_shared_room_does_not_confirm_the_selected_stage(self):
        archive = self.pack(**{"rooms.js": "const files = ['maps/red.glb','maps/blue.glb']",
                               "maps/red.glb": model(), "maps/blue.glb": model()})
        replay = {"local_loaded": ["maps/red.glb", "maps/blue.glb"], "stage_probes": [
            {"marker": "red", "status": "observed", "local_loaded": ["maps/red.glb"]},
            {"marker": "blue", "status": "observed", "local_loaded": ["maps/red.glb"]}]}
        audit = level_assets.require_level_assets(archive, replay=replay)
        self.assertEqual(audit["missing"], [])
        self.assertEqual(audit["stage_gaps"], ["maps/blue.glb"])

    def test_dynamic_or_truncated_are_unconfirmed_not_fictitious_filenames(self):
        archive = self.pack(**{"game.js": """let a = 'maps/' + id + '.glb'; let b = `levels/${id}.json`;
            let c = 'data:application/octet-stream;base64,AAA'; let d = '../outside.glb';"""})
        audit = level_assets.require_level_assets(archive)
        self.assertEqual(audit["dynamic_sources"], ["game.js"])
        self.assertEqual(audit["declared"], {})
        with patch.object(level_assets, "_MAX_TEXT", 12):
            audit = level_assets.audit_level_assets(archive, replay={"stage_probes_truncated": True})
        self.assertTrue(audit["scan_truncated"])
        self.assertTrue(audit["replay_truncated"])
