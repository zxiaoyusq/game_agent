"""链接改名和 Logo 默认只构建，原有双端验收仍可回看。只使用临时按钮页。"""

import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from app.services.workflow import import_tools, link_brand, production_tools, project_imports, prompts, run_requests
from app.services.workflow.skill_routing import ITERATION


BRAND = {"name": True, "logo": True, "reskin": True}


def make_run(settings, brand, prompt, scope="link-standalone"):
    project_id = "a" * 32
    project = {"id": project_id, "stages": [], "source_import": settings, "link_stage": "code", "link_brand": brand}
    request = run_requests.RunRequest(
        project_id=project_id, stage_id="code", prompt=prompt, skill_paths=None, skill_mode="auto",
        excluded_skill_paths=None, request_id=project_id, request_scope=scope, model_provider=None, model_id=None,
        pipeline_id=None, execution_mode="standalone", task_route=None, runtime_only=False,
    )
    return run_requests.prepare_run(request, project, model={"model_id": "test", "model_provider": "api-key"},
                                    skills=[{"path": ITERATION}], submission=None, inherited_art={}, load_run=lambda _: None)


class LinkBrandTests(unittest.IsolatedAsyncioTestCase):
    def test_only_initial_request_inherits_brand_and_art(self):
        settings = {"engine": "static-web", "entry": "index.html", "output_dir": ""}
        logo = make_run(settings, {**BRAND, "name": False, "reskin": False}, "LOGO改下")
        self.assertTrue(production_tools.has_art_work(logo))
        self.assertIn("Logo", prompts._stage_goal(logo))
        self.assertNotIn("玩法与美术", prompts._stage_goal(logo))
        self.assertIn("validate_imported_project(action='build')", prompts._verification(logo, False))
        self.assertNotIn("tests/smoke.mjs", prompts._verification(logo, False))
        self.assertNotIn("data-game-logo", prompts._stage_goal(logo))
        self.assertFalse(logo["auto_publish"])
        logo["context_version"] = 2
        tools = production_tools.create_production_tools(self.game, logo, lambda *_: None)
        self.assertIn("generate_art_image", {tool.name for tool in tools})
        restricted = make_run(settings, BRAND, "换皮并改名字和Logo，但禁止生图")
        restricted["context_version"] = 2
        tools = production_tools.create_production_tools(self.game, restricted, lambda *_: None)
        self.assertNotIn("generate_art_image", {tool.name for tool in tools})
        name = make_run(settings, {**BRAND, "logo": False, "reskin": False}, "游戏改名")
        self.assertFalse(production_tools.has_art_work(name))
        self.assertIn("<title>", prompts._stage_goal(name))
        for run in (make_run(settings, BRAND, "调整计分", "mcp:other"), make_run(settings, None, "加两个关卡")):
            self.assertNotIn("link_brand", run)
            self.assertFalse(production_tools.has_art_work(run))
            self.assertIn("validate_imported_project(action='build')", prompts._verification(run, False))
            self.assertNotIn("scripts/import-check.mjs", prompts._verification(run, False))

    def test_preload_or_logo_alone_cannot_count_as_reskin(self):
        view = {"name": "mobile", "received": ["logo.svg", "tile.png", "style.css", "play.js"], "drawn": ["logo.svg"]}
        changes = set(view["received"])
        with self.assertRaisesRegex(ValueError, "局内换皮"):
            link_brand._visible_changes(view, changes, BRAND)
        with self.assertRaisesRegex(ValueError, "Logo"):
            link_brand._visible_changes(view, changes - {"logo.svg"}, BRAND)
        # 可见独立图片和来自实际修改文件的 CSS 字标、程序绘制分别适用。
        view["drawn"].append("tile.png")
        self.assertEqual(link_brand._visible_changes(view, changes, BRAND)["skin"], ["tile.png"])
        view.update(drawn=[], logo=["style.css"], skin=["play.js"])
        self.assertEqual(link_brand._visible_changes(view, changes, BRAND)["logo"], ["style.css"])

    async def asyncSetUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.game = self.root / "games" / ("a" * 32)
        self.game.mkdir(parents=True)
        archive = self.root / "sample.zip"
        with ZipFile(archive, "w") as package:
            package.writestr("index.html", "<title>Sample</title><button>Click</button>")

        async def upload():
            yield archive.read_bytes()

        receipt = await project_imports.upload_project(self.root, "mcp:alice", "sample.zip", "one", upload())
        self.settings = project_imports.materialize(self.root, "mcp:alice",
            {"upload_id": receipt["upload_id"], "project_root": ""}, self.game, self.game.name)
        self.run_state = make_run(self.settings, BRAND, "换皮，名字和 LOGO 都改下")

    def test_old_brand_review_keeps_its_contract_without_blocking_new_builds(self):
        (self.game / "logo.svg").write_text("<svg/>")
        with self.assertRaisesRegex(ValueError, "标题|title"):
            link_brand.changed_title(self.root, self.settings, self.game / "index.html")
        (self.game / "index.html").write_text("<title>Renamed</title>")
        changed = import_tools.verify_import_result(self.root, self.game, self.run_state)
        self.assertIn("index.html", changed["modified"])
        legacy = {**self.run_state, "verification": "full", "run_only": False}
        self.assertIn("tests/smoke.mjs", prompts._verification(legacy, False))
        with self.assertRaisesRegex(ValueError, "双端"):
            import_tools.verify_import_result(self.root, self.game, legacy)

    def test_explicit_no_test_still_requires_integration(self):
        run = make_run(self.settings, {**BRAND, "name": False, "reskin": False}, "只改Logo，不用测试")
        self.assertEqual(run["verification"], "none")
        (self.game / "logo.svg").write_text("<svg/>")
        with self.assertRaisesRegex(ValueError, "孤立素材"):
            import_tools.verify_import_result(self.root, self.game, run)
        (self.game / "index.html").write_text('<title>Sample</title><img src="logo.svg"><button>Click</button>')
        import_tools.verify_import_result(self.root, self.game, run)

    @unittest.skipUnless(os.getenv("H5_BASE_BROWSER_TEST") == "1", "需要隔离 Chromium 运行环境")
    async def test_real_dual_view_and_download(self):
        modules = Path(os.environ.get("H5_BASE_PLAYWRIGHT_MODULES",
                                     Path(__file__).resolve().parents[2] / "games/ball-sort-fusion/node_modules"))
        for name in ("playwright", "playwright-core"):
            shutil.copytree(modules / name, self.game / ".game-agent/browser/node_modules" / name)
        # 模拟升级前已经按双端规则生成的完整工单，保留回看旧交付的覆盖。
        run = {**self.run_state, "verification": "full", "run_only": False}
        (self.game / "index.html").write_text("""
            <title>Renamed</title><link rel="stylesheet" href="ui.css">
            <h1 data-game-logo="ui.css">Renamed</h1>
            <button onclick="this.textContent='Done'"><img src="tile.svg">Click</button>""")
        (self.game / "ui.css").write_text("h1{color:teal}button{position:fixed;inset:40%}")
        (self.game / "tile.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30">'
                                           '<circle cx="15" cy="15" r="10" fill="teal"/></svg>')
        (self.game / "tests").mkdir()
        (self.game / "tests/check.test.mjs").write_text(
            """import {readFileSync} from 'node:fs'
               import assert from 'node:assert'
               assert.match(readFileSync('index.html', 'utf8'), /Renamed/)""")
        (self.game / "tests/smoke.mjs").write_text("""export default async ({step}) => {
            await step({action:'observe',wait_ms:50})
            await step({action:'tap',expect_text:'Done',wait_ms:50})
        }""")

        def emit(kind, _, data):
            run["events"].append({"type": kind, "data": data})

        tools = import_tools.create_import_tools(self.root, self.game, run, emit)
        validate = next(t for t in tools if t.name == "validate_imported_project")
        for action in ("build", "test", "check"):
            result = json.loads(await validate.ainvoke({"action": action}))
            self.assertEqual(result["exit_code"], 0, result)
        self.assertEqual(set(result["brand_views"]), {"desktop", "mobile"})
        changed = import_tools.verify_import_result(self.root, self.game, run)
        import_tools.write_import_archive(self.game, changed, store=self.root, settings=self.settings)
        delivery = import_tools.write_runtime_archive(self.game, run)
        self.assertNotEqual(delivery.get("verification"), "art-preview")
        for name in ("game-h5.zip", "modified-project.zip"):
            with ZipFile(self.game / "releases" / name) as package:
                self.assertIn(b"<title>Renamed</title>", package.read("index.html"))
                self.assertIn("ui.css", package.namelist())
                self.assertIn("tile.svg", package.namelist())
        (self.game / next(file for file in result["evidence_files"] if file.endswith(".png"))).unlink()
        with self.assertRaisesRegex(ValueError, "双端"):
            import_tools.verify_import_result(self.root, self.game, run)
