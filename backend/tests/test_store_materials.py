"""上架物料可选工具的权限、固定文件名、内容和只读边界。"""

import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

from app.services.workflow.production_tools import create_production_tools
from app.services.workflow.skill_routing import STORE


def image(size=(512, 512), fmt="PNG"):
    """使用内存中的小测试夹具，不发起生图或网络请求。"""
    output = io.BytesIO()
    Image.new("RGB", size, "white").save(output, fmt)
    return output.getvalue()


class StoreMaterialsTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.workspace = self.root / "project"
        self.ready = self.workspace / "ready"
        self.ready.mkdir(parents=True)
        self.run = {"context_version": 2, "stage": "art", "skill_paths": [STORE]}
        self.tool = self.tools(self.run)["check_store_materials"]

    def tools(self, run):
        return {item.name: item for item in create_production_tools(self.workspace, run, None)}

    def check(self, target="ready", **options):
        return json.loads(self.tool.invoke({"target": target, **options}))

    def test_only_selected_art_tasks_have_the_optional_tool(self):
        for other in ({"context_version": 1}, {"stage": "prototype"}, {"stage": "test"},
                      {"stage": "code", "execution_mode": "standalone", "include_art": True},
                      {"skill_paths": []}, {"runtime_only": True},
                      {"link_pipeline": True, "source_import": {"origin": {"recovery": {"requested_stage": "code"}}}}):
            with self.subTest(other=other):
                self.assertNotIn("check_store_materials", self.tools({**self.run, **other}))
        # 仅需核查已有交付时，图片服务开关不应阻止本地读取。
        tools = self.tools({**self.run, "capabilities": {"image_generation": False}})
        self.assertIn("check_store_materials", tools)
        self.assertNotIn("generate_art_image", tools)
        self.run["skill_paths"] = []
        with self.assertRaisesRegex(ValueError, "只有选中"):
            self.check(slots=[1])

    def test_directory_uses_exact_names_and_never_writes(self):
        files = {"icon_512x512.png": image(), "banner_720x404.png": image((720, 404)),
                 "Monster-Duo-logo.png": image((130, 98)), "gif_164x260.gif": image((164, 260), "GIF"),
                 **{f"float_540x300_{index}.png": image((540, 300)) for index in range(1, 5)}}
        for name, data in files.items():
            (self.ready / name).write_bytes(data)
        (self.ready / "尺寸清单.md").touch()
        (self.ready / "上架物料展示.html").touch()
        result = self.check(slots=[1, 2, 6, 8], floats=4, logo="Monster   Duo")
        self.assertTrue(result["ok"], result)
        self.assertCountEqual(result["expected"], files)
        self.assertEqual({name: (self.ready / name).read_bytes() for name in files}, files)

    def test_missing_extra_disguised_and_wrong_size(self):
        (self.ready / "Icon_512x512.png").write_bytes(image())
        (self.ready / "banner_720x404.png").write_bytes(image())
        (self.ready / "hotgame_360x480.png").write_bytes(image((360, 480), "WEBP"))
        (self.ready / "gif_164x260.gif").write_bytes(image((164, 260)))
        result = self.check(slots=[1, 2, 7, 8])
        self.assertFalse(result["ok"])
        for issue in ("缺失文件 icon", "多余文件 Icon", "尺寸不符", "hotgame_360x480.png 编码", "gif_164x260.gif 编码"):
            self.assertIn(issue, "\n".join(result["errors"]))

    def test_parameters_and_resources_are_bounded(self):
        for selection in ({}, {"slots": [10]}, {"slots": [6], "floats": 6}, {"logo": "../Logo"}):
            with self.subTest(selection=selection), self.assertRaises(ValueError):
                self.check(**selection)
        with (self.ready / "icon_512x512.png").open("wb") as output:
            output.truncate(10_000_001)
        self.assertIn("10MB", self.check(slots=[1])["errors"][0])
        for index in range(64):
            (self.ready / str(index)).touch()
        with self.assertRaisesRegex(ValueError, "64"):
            self.check(slots=[1])

    def test_no_traversal_or_symlinks(self):
        outside = self.root / "outside"
        outside.mkdir()
        (self.workspace / "linked").symlink_to(outside, target_is_directory=True)
        (self.ready / "icon_512x512.png").symlink_to(outside / "secret")
        for target in ("../outside", ".hidden", str(outside), "linked", "ready"):
            with self.subTest(target=target), self.assertRaises(ValueError):
                self.check(target, slots=[1])

    def test_zip_is_verified_without_extracting_or_rewriting(self):
        path = self.workspace / "upload.zip"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as output:
            output.writestr("hd_gif_328x520.gif", image((328, 520), "GIF"))
            output.writestr("尺寸清单.md", "测试清单")
        original = path.read_bytes()
        result = self.check("upload.zip", slots=[9])
        self.assertTrue(result["ok"], result)
        self.assertEqual(path.read_bytes(), original)
        self.assertCountEqual(self.workspace.iterdir(), [self.ready, path])

    def test_zip_rejects_unsafe_paths_and_duplicates(self):
        path = self.workspace / "upload.zip"
        for name in ("../icon_512x512.png", "ready/icon_512x512.png", "icon_512x512.png"):
            with self.subTest(name=name):
                with zipfile.ZipFile(path, "w") as output:
                    output.writestr(name, image())
                    if name == "icon_512x512.png":
                        with self.assertWarns(UserWarning):
                            output.writestr(name, image())
                with self.assertRaises(ValueError):
                    self.check("upload.zip", slots=[1])
