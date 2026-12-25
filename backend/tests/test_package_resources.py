"""静态 H5 减包只豁免原 ZIP 已经使用的可选网络依赖。"""

import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from app.services.workflow import ad_tools, import_tools, project_imports, publishing, web_resources


class PackageResourcesTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.game = self.root / "games" / ("a" * 32)
        self.game.mkdir(parents=True)
        self.sdk = "https://cdn.y8.com/minimal-sdk/2-0/y8.min.js"
        self.font = "https://fonts.googleapis.com/css2?family=Rubik&amp;display=swap"
        self.html = (f'<script src="{self.sdk}"></script><link rel="stylesheet" href="{self.font}">'
                     '<script type="importmap">{"imports":{"three":"./lib.js"}}</script>')
        self.code = "import 'three'; const sdk='https://sdk.crazygames.com/crazygames-sdk-v3.js';"
        self.files = {"index.html": self.html, "a.js": self.code, "lib.js": "// 模块"}

    def test_module_url_accepts_existing_asset_base_but_never_a_path_outside_package(self):
        folder = self.game / "game/chunks"
        folder.mkdir(parents=True)
        files = [{"path": "game/chunks/root.js"}]
        for name in ("../../", "../", "./"):
            (folder / "root.js").write_text(f"const root = new URL('{name}', import.meta.url)")
            self.assertEqual(web_resources.verify_resource_links(self.game, files), [])
        for name in ("../../../", "../missing/", "./missing.js"):
            (folder / "root.js").write_text(f"const root = new URL('{name}', import.meta.url)")
            with self.subTest(name=name), self.assertRaises(ValueError):
                web_resources.verify_resource_links(self.game, files)

    def test_local_directory_imports_check_each_module_and_the_longest_alias(self):
        # Three.js 等库通过目录前缀导入插件，实际模块与引入脚本并非位于同一目录。
        aliases = {"three/": "./vendor/", "three/addons/": "./vendor/extra/", "three": "./vendor/core.js"}
        files = ["src/main.js", "vendor/core.js", "vendor/extra/scene.js", "vendor/addons/other.js", "index.html"]
        for name in files:
            (self.game / name).parent.mkdir(parents=True, exist_ok=True)
            (self.game / name).write_text("")

        def check(ref, **changes):
            mapping = json.dumps({"imports": {**aliases, **changes}})
            (self.game / "index.html").write_text(f'<script type="importmap">{mapping}</script>')
            (self.game / "src/main.js").write_text(f"import 'three'; import('{ref}')")
            return web_resources.verify_resource_links(self.game, [{"path": name} for name in files],
                                                       package_resources=[])

        self.assertEqual(check("three/addons/scene.js?v=2"), [])
        for ref in ("other.js", "missing.js", "../core.js", "%2e%2e/core.js", "/core.js", ""):
            with self.subTest(ref=ref), self.assertRaises(ValueError):
                check("three/addons/" + ref)
        for target in ("./missing/", "./vendor/core.js/", "./vendor", "../vendor/", "https://example.org/"):
            with self.subTest(target=target), self.assertRaises(ValueError):
                check("three/core.js", **{"other/": target})

    async def test_leaderboard_change_preserves_original_aha_shell_through_delivery(self):
        """模拟旧工单续做，原样保留官方 SDK 和游戏调用，构建仍须经过原有验收。"""
        shell = ('<script src="https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js"></script>'
                 '<iframe src="./game/index.html"></iframe>')
        game = "<script>function bonus(){adBreak({type:'reward'})}</script>"
        archive = self.root / "game.zip"
        with ZipFile(archive, "w") as source:
            source.writestr("index.html", shell)
            source.writestr("game/index.html", game)

        async def upload():
            yield archive.read_bytes()

        receipt = await project_imports.upload_project(self.root, "mcp:alice", "game.zip", "one", upload())
        settings = project_imports.materialize(self.root, "mcp:alice",
            {"upload_id": receipt["upload_id"], "project_root": ""}, self.game, self.game.name)
        game += "<button>排行榜</button>"
        (self.game / "game/index.html").write_text(game)
        run = {"stage": "code", "source_import": settings, "package_policy": "h5-v1", "id": "code",
               "execution_mode": "standalone", "ad_policy": "placeholders-v1", "attempt": 1, "events": []}
        tools = import_tools.create_import_tools(self.root, self.game, run, lambda *_: None)
        validate = next(t for t in tools if t.name == "validate_imported_project")
        result = json.loads(await validate.ainvoke({"action": "build"}))
        self.assertEqual(result["exit_code"], 0, result)
        audit = ad_tools.create_ad_audit_tool(self.game, lambda *_: None, lambda: run)
        inspected = json.loads(audit.invoke({"target": "build"}))
        self.assertIn("index.html", inspected["files"])
        self.assertIn("game/index.html", inspected["files"])
        import_tools.write_import_archive(self.game, {}, store=self.root, settings=settings)
        with self.assertRaisesRegex(ValueError, "双端"):
            import_tools.write_runtime_archive(self.game, run)
        # 用本次构建指纹模拟测试回执，核对两个 ZIP 的实际字节。
        run["events"].append({"type": "validation_completed", "data": {
            "attempt": 1, "command": "import:check", "exit_code": 0, "build_sha256": result["build_sha256"]}})
        import_tools.write_runtime_archive(self.game, run)
        for name in ("game-h5.zip", "modified-project.zip"):
            with ZipFile(self.game / "releases" / name) as package:
                self.assertEqual(package.read("index.html"), shell.encode())
                self.assertEqual(package.read("game/index.html"), game.encode())
                self.assertNotIn("ad-slots.json", package.namelist())

    async def test_only_local_static_packages_can_use_original_dependencies(self):
        async def upload():
            yield archive.read_bytes()

        archive = self.root / "game.zip"
        with ZipFile(archive, "w") as source:
            for name, content in self.files.items():
                source.writestr("site/" + name, content)
        receipt = await project_imports.upload_project(self.root, "mcp:alice", "game.zip", "one", upload())
        settings = project_imports.materialize(self.root, "mcp:alice",
            {"upload_id": receipt["upload_id"], "project_root": "site"}, self.game, self.game.name)

        async def validate(**kwargs):
            run = {"stage": "code", "source_import": settings, "package_policy": "h5-v1", **kwargs}
            tools = import_tools.create_import_tools(self.root, self.game, run, lambda *_: None)
            tool = next(t for t in tools if t.name == "validate_imported_project")
            return json.loads(await tool.ainvoke({"action": "build"}))

        for mode in ("standalone", "pipeline"):
            result = await validate(execution_mode=mode)
            self.assertEqual(result["exit_code"], 0, result)
            self.assertEqual(len(result["original_ad_scripts"]), 2)
        # 正式发布仍按默认门禁核对同一份文件。
        with self.assertRaisesRegex(ValueError, "远程资源|文件不存在"):
            publishing.build_manifest(self.game)
        self.assertEqual((await validate(auto_publish=True))["exit_code"], 1)
        self.assertEqual((await validate(package_policy=None))["exit_code"], 1)

        resources = web_resources.original_package_resources(self.root, settings)
        for name, content in [
            ("index.html", self.html.replace("Rubik", "Other")),
            ("index.html", self.html.replace("stylesheet", "icon")),
            ("index.html", self.html.replace(self.sdk, self.sdk + "?new=1")),
            ("index.html", self.html.replace("./lib.js", "./missing.js")),
            ("index.html", self.html.replace("./lib.js", "https://example.org/lib.js")),
            ("a.js", self.code.replace("v3.js", "v4.js")),
            ("a.js", self.code + "new URL('three', import.meta.url)"),
        ]:
            with self.subTest(content=content), self.assertRaises(ValueError):
                (self.game / name).write_text(content)
                web_resources.verify_resource_links(self.game, [{"path": path} for path in self.files],
                                                    package_resources=resources)
            (self.game / name).write_text(self.files[name])
