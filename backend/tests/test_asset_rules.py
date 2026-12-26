"""实测上传签收、素材来源链与对象级保留证据。全部输入和输出只位于临时目录。"""

import hashlib
import io
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from app.services.workflow import asset_rules, import_tools, production_tools, reference_inputs, reference_tools
from tests.test_project_imports import archive_bytes, chunks


def _image(color: str, size: int = 16) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", (size, size), color).save(output, "PNG")
    return output.getvalue()


class AssetEvidenceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.game = self.root / "game"
        self.game.mkdir()
        original = {"ui.png": _image("red"), "atlas.png": _image("blue"), "wall.png": _image("pink")}
        for path, content in original.items():
            (self.game / path).write_bytes(content)
        self.run = {
            "stage": "code", "execution_mode": "standalone", "context_version": 2,
            "submission": {"scope": "mcp:alice"}, "references": [], "events": [],
            "initial_snapshot": {name: hashlib.sha256(data).hexdigest() for name, data in original.items()},
            "task_route": {"target": "code", "assets": []},
        }

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "data": data})

    def tools(self):
        items = asset_rules.create_asset_tools(self.root, self.game, self.run, self.emit, lambda: self.run)
        return {item.name: item for item in items}

    def verify(self):
        return asset_rules.verify_assets(self.root, self.game, self.run)

    def test_no_tools_for_unspecified_or_read_only(self):
        self.assertEqual(self.tools(), {})
        self.assertEqual(self.verify(), {})
        self.run["task_route"]["assets"] = [{"object": "背景", "source": "upload"}]
        self.run["read_only"] = True
        self.assertEqual(self.tools(), {})

    async def test_explicit_sources_rechecked_after_cropping_and_replacing(self):
        self.run["task_route"]["assets"] = [
            {"object": "背景", "source": "upload"}, {"object": "UI", "source": "preserve"},
            {"object": "主角", "source": "generate"}, {"object": "图标", "source": "reuse"},
        ]
        uploaded = await reference_inputs.upload_reference(self.root, "alice", "wall.png", "bg", chunks(_image("green", 32)))
        self.run["references"] = [uploaded["reference_path"]]
        tools = self.tools()
        self.assertEqual(self.verify()["status"], "unverified")
        await tools["copy_uploaded_image"].ainvoke({"reference_path": uploaded["reference_path"],
                                                   "destination": "assets/green.png"})
        production = production_tools.create_production_tools(self.game, self.run, self.emit)
        crop = next(item for item in production if item.name == "process_art_image")
        await crop.ainvoke({"source_path": "assets/green.png", "destination": "public/assets/crop.png",
                            "crop": [4, 4, 16, 16]})
        receipt = self.run["initial_snapshot"]
        replacement = import_tools.prepare_imported_texture(self.game, {}, {"files": receipt},
                                                             "public/assets/crop.png", "wall.png", receipt["wall.png"])
        (self.game / "wall.png").write_bytes(replacement.content)
        self.emit("image_processed", "替换", replacement.receipt)
        # 只模拟付费服务的成功回执；回执字节和最终游戏文件仍按真实摘要比对。
        hero = _image("orange")
        (self.game / "hero.png").write_bytes(hero)
        self.emit("image_generated", "生成", {"sha256": hashlib.sha256(hero).hexdigest(), "path": "hero.png"})
        for obj, path in [("UI", "ui.png"), ("主角", "hero.png"), ("背景", "wall.png"), ("图标", "atlas.png")]:
            await tools["record_asset_evidence"].ainvoke({"object_name": obj, "paths": [path]})
        self.assertEqual(self.verify()["status"], "verified")
        (self.game / "hero.png").unlink()
        self.assertEqual(self.verify()["status"], "failed")
        (self.game / "hero.png").write_bytes(hero)
        (self.game / "ui.png").write_bytes(_image("purple"))
        report = self.verify()
        self.assertEqual(report["status"], "failed")
        self.assertEqual([item["object"] for item in report["items"] if item["status"] == "failed"], ["UI"])

    async def test_zip_proof_requires_the_signed_upload_and_matching_member_bytes(self):
        self.run["task_route"]["assets"] = [{"object": "背景", "source": "upload"}]
        data = archive_bytes({"images/sky.png": _image("cyan")})
        uploaded = await reference_inputs.upload_reference(self.root, "alice", "bg.zip", "zip", chunks(data))
        path = uploaded["reference_path"]
        self.run["references"] = [path]
        extract = next(t for t in reference_tools.create_reference_tools(self.root, self.game, self.emit)
                       if t.name == "extract_reference_asset")
        await extract.ainvoke({"path": path, "member": "images/sky.png", "destination": "public/assets/sky.png"})
        await self.tools()["record_asset_evidence"].ainvoke({"object_name": "背景", "paths": ["public/assets/sky.png"]})
        self.assertEqual(self.verify()["status"], "verified")
        self.run["submission"]["scope"] = "mcp:bob"
        self.assertEqual(self.verify()["status"], "failed")
        self.run["submission"]["scope"] = "mcp:alice"
        (self.game / "public/assets/sky.png").write_bytes(_image("orange"))
        self.assertEqual(self.verify()["status"], "failed")

    async def test_inline_visuals_are_distinct_from_changed_media_files(self):
        """改计分和 CSS 时，不能用 HTML 整体变化推断内嵌素材被替换或已核实。"""
        self.run["initial_snapshot"]["index.html"] = hashlib.sha256(b"<style></style>").hexdigest()
        (self.game / "index.html").write_text("<style>body{color:teal}</style>")
        self.run["task_route"]["assets"] = [{"object": "背景", "source": "reuse"}]
        tool = self.tools()["record_asset_evidence"]
        await tool.ainvoke({"object_name": "背景", "paths": ["index.html"]})
        self.assertEqual(self.verify()["status"], "unverified")
        for rule in ("preserve", "upload", "generate"):
            self.run["task_route"]["assets"][0]["source"] = rule
            self.assertEqual(self.verify()["status"], "failed")
        self.run["task_route"]["assets"][0]["source"] = "reuse"
        (self.game / "wall.png").write_bytes(_image("blueviolet"))
        await tool.ainvoke({"object_name": "背景", "paths": ["index.html", "wall.png"]})
        self.assertEqual(self.verify()["status"], "failed")

    async def test_mixed_atlas_and_unknown_paths_do_not_claim_verification(self):
        self.run["task_route"]["assets"] = [{"object": "UI", "source": "preserve"}]
        tool = self.tools()["record_asset_evidence"]
        with self.assertRaises(ValueError):
            await tool.ainvoke({"object_name": "UI", "paths": ["../ui.png"]})
        with self.assertRaises(ValueError):
            await tool.ainvoke({"object_name": "UI", "paths": ["missing.png"]})
        self.assertEqual(self.verify()["status"], "unverified")
        await tool.ainvoke({"object_name": "UI", "paths": ["atlas.png"], "shared_atlas": True})
        self.assertEqual(self.verify()["status"], "verified")
        (self.game / "atlas.png").write_bytes(_image("gold"))
        self.assertEqual(self.verify()["status"], "unverified")
