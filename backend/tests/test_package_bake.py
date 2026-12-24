"""验证浏览器预处理的原件保护、离线模块、同源图像和隔离临时文件。"""

import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from app.services.workflow import import_runtime, package_bake


class BakeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.events = []
        self.run = {"stage": "code", "events": self.events, "source_import": {
            "engine": "static-web", "output_dir": "", "entry": "index.html"}}
        (self.root / "index.html").write_text("<script>window.unwanted=true</script>")
        self.script = self.root / package_bake.SCRIPT
        self.script.parent.mkdir()
        self.script.write_text("export default async function () {return {}}")

    def emit(self, kind, _, data):
        self.events.append({"type": kind, "data": data})

    async def test_protects_files_and_rejects_paths_before_writing(self):
        target = self.root / "public/baked/current.webp"
        target.parent.mkdir(parents=True)
        target.write_bytes(b"keep")
        content = {"public/baked/new.webp": b"new", "public/baked/current.webp": b"result"}
        with self.assertRaisesRegex(ValueError, "已有文件"):
            package_bake._save(self.root, self.run, content, self.emit, 84)
        self.assertEqual(target.read_bytes(), b"keep")
        self.assertFalse((target.parent / "new.webp").exists())
        target.unlink()
        target.symlink_to(self.script)
        with self.assertRaisesRegex(ValueError, "链接"):
            package_bake._save(self.root, self.run, content, self.emit, 84)
        self.assertFalse(self.events)
        for change in [{"stage": "test"}, {"runtime_only": True}, {"source_import": {"engine": "node-web"}}]:
            with self.assertRaisesRegex(ValueError, "静态 H5"):
                await package_bake.bake_assets(self.root, {**self.run, **change}, self.emit)

    async def test_rejects_malformed_sandbox_output_and_cleans_up(self):
        async def bad_output(_, args, **kwargs):
            folder = self.root / json.loads(args[-1])["directory"]
            folder.mkdir(parents=True)
            (folder / "bad.png").symlink_to(self.script)
            return {"exit_code": 0, "output": ""}
        with (patch.object(import_runtime, "import_record", return_value={}),
              patch.object(package_bake.recovery_checks, "ensure_browser"),
              patch.object(import_runtime, "execute", side_effect=bad_output)):
            with self.assertRaisesRegex(ValueError, "链接"):
                await package_bake.bake_assets(self.root, self.run, self.emit)
        self.assertFalse(list((self.root / "evidence/bake").iterdir()))
        self.assertFalse((self.root / "public").exists())

    async def test_rolls_back_unrecorded_batch_and_respects_protected_paths(self):
        saved = "public/baked/old.webp"
        extra = "public/baked/extra.webp"
        package_bake._save(self.root, self.run, {saved: b"first"}, self.emit, 84)

        def failed(*args):
            raise OSError("模拟记录失败")

        change = {saved: b"next", extra: b"new"}
        with self.assertRaisesRegex(OSError, "记录失败"):
            package_bake._save(self.root, self.run, change, failed, 84)
        self.assertEqual((self.root / saved).read_bytes(), b"first")
        self.assertFalse((self.root / extra).exists())
        self.run["source_import"]["preserve_paths"] = [saved]
        with self.assertRaisesRegex(ValueError, "受保护"):
            package_bake._save(self.root, self.run, change, self.emit, 84)
        self.run["source_import"]["preserve_paths"] = []
        (self.root / saved).write_bytes(b"other")
        with self.assertRaisesRegex(ValueError, "已有文件"):
            package_bake._save(self.root, self.run, change, self.emit, 84)

    @unittest.skipUnless(os.environ.get("H5_BASE_BROWSER_TEST") == "1", "需要隔离 Chromium 运行环境")
    async def test_real_browser_imports_only_script_and_keeps_source_and_evidence(self):
        root = Path(__file__).resolve().parents[2]
        modules = Path(os.environ.get("H5_BASE_PLAYWRIGHT_MODULES", root / "games/ball-sort-fusion/node_modules"))
        for name in ("playwright", "playwright-core"):
            shutil.copytree(modules / name, self.root / ".game-agent/browser/node_modules" / name)
        image = Image.new("RGBA", (32, 16), (255, 40, 56, 56))
        image.paste((240, 255, 5, 0), (3, 2, 6, 7))
        output = io.BytesIO()
        image.save(output, "PNG")
        (self.root / "sprite.png").write_bytes(output.getvalue())
        report = self.root / "evidence/import-browser.json"
        report.parent.mkdir()
        report.write_text("保留")
        self.script.write_text("""
export default async function () {
  if (window.unwanted) throw new Error('不能运行游戏页面')
  const image = new Image()
  image.src = './sprite.png'
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d').drawImage(image, 0, 0)
  return { sample: canvas, raw: image, 'item_1-a': canvas.toDataURL() }
}
""")
        with patch.object(import_runtime, "import_record", return_value={}):
            result = await package_bake.bake_assets(self.root, self.run, self.emit)
        self.assertEqual(result["count"], 3)
        self.assertEqual(result["paths"], ["public/baked/item_1-a.webp", "public/baked/raw.webp", "public/baked/sample.webp"])
        for name in result["paths"]:
            with Image.open(self.root / name) as rendered:
                self.assertEqual(rendered.format, "WEBP")
                self.assertEqual(rendered.size, image.size)
                self.assertEqual(rendered.getchannel("A").tobytes(), image.getchannel("A").tobytes())
        self.assertEqual(report.read_text(), "保留")
        self.assertEqual((self.root / "sprite.png").read_bytes(), output.getvalue())
        self.assertFalse(list((self.root / "evidence/bake").iterdir()))
        self.assertEqual(self.events[-1]["type"], "package_assets_baked")
        self.assertEqual(len(self.events[-1]["data"]["files"]), 3)
        with patch.object(import_runtime, "import_record", return_value={}):
            await package_bake.bake_assets(self.root, self.run, self.emit, quality=86)
            self.script.write_text("export default async function () {return {'../bad': 'png'}}")
            with self.assertRaisesRegex(ValueError, "图片名"):
                await package_bake.bake_assets(self.root, self.run, self.emit)
