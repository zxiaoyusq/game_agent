"""从零开发、免测、验收、续做和并发交付的本地回归。模型通过脚本夹具替代。"""

import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from PIL import Image, ImageDraw

from app.services import knowledge, production_library
from app.services.workflow import agent_runner, engine, game_delivery, import_runtime, preview, project_imports, remote, run_store, visual_review
from tests.game_task_helpers import offline_browser


class GameDeliveryTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.multiple(engine, ROOT=self.root, STORE=self.root / "state",
                                         KNOWLEDGE_DIR=self.root / "knowledge"))
        self.enterContext(patch.object(knowledge, "KNOWLEDGE_DIR", engine.KNOWLEDGE_DIR))
        self.enterContext(patch.object(engine, "start_worker"))
        self.enterContext(patch.object(engine, "_check_runtime", side_effect=lambda run: run))
        self.review = self.enterContext(patch.object(visual_review, "review", return_value={"status": "reviewed"}))
        production_library.import_production_library()
        self.project = engine.create_project("蓝色关卡", "", "games/levels", [])

    def submit(self, *, verification="none", base_run_id=None, prompt="设计关卡", execution=None):
        route = {"target": "code", "goals": [prompt]}
        if base_run_id:
            route["base_run_id"] = base_run_id
        return engine.start_run(self.project["id"], "code", prompt, [], execution_mode="standalone",
                                execution=execution or {"verification": verification}, task_route=route)

    async def complete(self, run, develop, status="completed"):
        async def task(record, project, *, workspace, tools, **kwargs):
            by_name = {tool.name: tool for tool in tools}
            for skill in record["skill_paths"]:
                by_name["read_skill"].invoke({"path": skill})
            await develop(workspace, by_name)
            return "提交当前成果"
        with patch.object(agent_runner, "run_agent", side_effect=task):
            await engine.execute_run(run["id"])
        result = engine.load("runs", run["id"])
        self.assertEqual(result["status"], status, result.get("error"))
        return result

    @staticmethod
    async def create_game(workspace, tools):
        (workspace / "index.html").write_text('<main>Level 1</main><script src="game.js"></script>')
        (workspace / "game.js").write_text("window.level = 1;")
        (workspace / ".env").write_text("private")

    @staticmethod
    async def update_game(workspace, tools):
        assert (workspace / "game.js").read_text() == "window.level = 1;"
        (workspace / "game.js").write_text("window.level = 2;")

    def content(self, run, name):
        item = next(item for item in run["artifacts"] if item["path"] == name)
        with ZipFile(engine.artifact_file(run["id"], item["id"])) as archive:
            return {path: archive.read(path) for path in archive.namelist()}

    async def test_create_then_continue_from_signed_source(self):
        with patch.object(import_runtime, "execute", side_effect=AssertionError("免测不会执行浏览器")):
            first = await self.complete(self.submit(), self.create_game)
        project = engine.get_project(self.project["id"])
        self.assertEqual(first["delivery_check"]["verification"], "none")
        self.assertEqual(project["current_version"]["run_id"], first["id"])
        self.assertEqual(project["preview"]["revision"], first["delivery_check"]["build_sha256"])
        self.assertFalse((self.root / project["workspace"] / "index.html").exists())
        source = self.content(first, game_delivery.SOURCE_ZIP)
        self.assertEqual(set(source), {"index.html", "game.js"})
        self.assertEqual(source, self.content(first, game_delivery.RUNTIME_ZIP))
        delivery = remote.run_view(first, public_url="https://example.test/mcp")["delivery"]
        self.assertIn(first["id"] + "/play", delivery["play_url"])
        # 覆盖工作副本不影响冻结后的预览，也不影响下一轮接力。
        work = engine.STORE / "inputs" / first["id"] / "standalone/workspace"
        (work / "game.js").write_text("tampered")
        (work / ".game-agent/build/game.js").write_text("tampered")
        header = run_store.header(engine.run_key(first["id"]))
        info = preview.standalone_preview(engine.STORE, header, "session")
        self.assertIn(first["delivery_check"]["build_sha256"], info["url"])
        with preview.open_standalone_asset(engine.STORE, first["id"], info["revision"] + "/game.js") as file:
            self.assertEqual(file.read(), b"window.level = 1;")
        second = await self.complete(self.submit(prompt="再加一关"), self.update_game)
        self.assertEqual(second["base_version"]["run_id"], first["id"])
        self.assertEqual(self.content(second, game_delivery.RUNTIME_ZIP)["game.js"], b"window.level = 2;")
        third = await self.complete(self.submit(base_run_id=first["id"]), self.update_game)
        self.assertEqual(third["base_version"]["run_id"], first["id"])
        self.review.assert_not_awaited()

    async def import_static_game(self):
        skill = engine.KNOWLEDGE_DIR / "skill/docs/existing-game-iteration/SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("沿用现有工程。")
        data = io.BytesIO()
        with ZipFile(data, "w") as archive:
            archive.writestr("index.html", '<main>Start</main><script src="game.js"></script>')
            archive.writestr("game.js", "window.level = 0;")

        async def chunks():
            yield data.getvalue()

        receipt = await project_imports.upload_project(self.root, "rest", "demo.zip", "upload", chunks())
        self.project = engine.create_project("已有游戏", "基于上传工程来开发", None, [],
                                             source_import={"upload_id": receipt["upload_id"], "preserve_paths": ["index.html"]})

    async def test_uploaded_static_project_uses_previous_change_and_preserves_original(self):
        await self.import_static_game()
        self.fake_browser()

        async def first(workspace, tools):
            (workspace / "game.js").write_text("window.level = 1;")

        async def violate(workspace, tools):
            (workspace / "index.html").write_text("bad")

        one = await self.complete(self.submit(verification="basic"), first)
        second = await self.complete(self.submit(), self.update_game)
        self.assertEqual(second["base_version"]["run_id"], one["id"])
        self.assertEqual(self.content(second, game_delivery.RUNTIME_ZIP)["game.js"], b"window.level = 2;")
        self.assertEqual((self.root / self.project["workspace"] / "game.js").read_text(), "window.level = 0;")
        rejected = await self.complete(self.submit(), violate, "failed")
        self.assertIn("原样保留", rejected["error"])

    async def test_old_project_requires_explicit_choice_after_external_changes_or_second_archive(self):
        """升级前没有版本索引时，仅原件未变且交付唯一才允许自动续做。"""
        await self.import_static_game()

        async def first(workspace, tools):
            (workspace / "game.js").write_text("window.level = 1;")

        def drop_index():
            project = engine.load("projects", self.project["id"])
            project.pop("current_version")
            engine.save("projects", project)

        initial = await self.complete(self.submit(), first)
        drop_index()
        automatic = self.submit()
        self.assertEqual(automatic["base_version"]["run_id"], initial["id"])
        (self.root / self.project["workspace"] / "game.js").write_text("window.level = 8;")
        blocked = await self.complete(automatic, self.update_game, "failed")
        self.assertIn("原工程已被修改", blocked["error"])
        second = await self.complete(self.submit(base_run_id=initial["id"]), self.update_game)
        self.assertEqual(second["base_version"]["run_id"], initial["id"])
        drop_index()
        with self.assertRaisesRegex(ValueError, "多个历史工程包"):
            self.submit()

    async def test_same_base_cannot_overwrite_completed_version(self):
        first, concurrent = self.submit(), self.submit()
        done = await self.complete(first, self.create_game)
        failed = await self.complete(concurrent, self.create_game, status="failed")
        self.assertIn("已有新版本", failed["error"])
        self.assertEqual(engine.get_project(self.project["id"])["current_version"]["run_id"], done["id"])
        self.project = engine.create_project("其他项目", "", "games/other", [])
        with self.assertRaisesRegex(ValueError, "同一项目"):
            self.submit(base_run_id=first["id"])

    async def test_only_evidence_allows_no_changes(self):
        async def noop(workspace, tools):
            pass

        async def prove_original(workspace, tools):
            tools["record_existing_goal"].invoke({"path": "game.js", "goal": "设计关卡", "snippet": "window.level = 1;"})

        await self.complete(self.submit(), self.create_game)
        failed = await self.complete(self.submit(), noop, "failed")
        self.assertIn("未交付游戏文件改动", failed["error"])
        await self.complete(self.submit(), prove_original)

    def fake_browser(self, *, empty=False, errors=None):
        """模拟沙箱浏览器，只生成隔离目录内的回执，实际验收和打包都走正式代码。"""
        async def execute(workspace, command, **kwargs):
            self.assertIn("/opt/game-agent/browser-check.mjs", command)
            self.assertTrue((workspace / ".game-agent/build/index.html").exists())
            self.assertFalse((workspace / "game.js").exists())
            evidence = workspace / "evidence"
            evidence.mkdir()
            report = {"passed": True, "views": []}
            for name, size in (("desktop", (1280, 800)), ("mobile", (390, 844))):
                image = Image.new("RGB", size)
                if not empty:
                    ImageDraw.Draw(image).rectangle((20, 20, 90, 90), fill="blue")
                image.save(evidence / f"import-{name}.png")
                report["views"].append({"name": name, "status": 200, "errors": errors or []})
            (evidence / "import-browser.json").write_text(json.dumps(report))
            return {"exit_code": 0, "output": ""}
        self.enterContext(patch.object(import_runtime, "prepare_browser", return_value={"exit_code": 0}))
        self.enterContext(patch.object(import_runtime, "execute", side_effect=execute))

    async def test_blank_page_does_not_become_version(self):
        self.fake_browser(empty=True)
        failed = await self.complete(self.submit(verification="basic"), self.create_game, "failed")
        self.assertIn("首屏空白", failed["error"])
        self.assertFalse(engine.get_project(self.project["id"]).get("current_version"))

    async def test_script_error_fails(self):
        self.fake_browser(errors=["SyntaxError"])
        failed = await self.complete(self.submit(verification="basic"), self.create_game, "failed")
        self.assertIn("SyntaxError", failed["error"])
        self.review.assert_not_awaited()

    async def test_static_dist_is_editable_and_previewable(self):
        async def create_dist(workspace, tools):
            (workspace / "dist").mkdir()
            (workspace / "dist/index.html").write_text("<main>Level 1</main>")

        self.fake_browser()
        done = await self.complete(self.submit(verification="basic"), create_dist)
        self.assertEqual(done["delivery_check"]["verification"], "browser")
        self.assertEqual(set(done["delivery_check"]["screens"]), {"desktop", "mobile"})
        self.assertIn("dist/index.html", self.content(done, game_delivery.SOURCE_ZIP))
        self.assertIn("index.html", self.content(done, game_delivery.RUNTIME_ZIP))
        self.review.assert_awaited_once()

    @unittest.skipUnless(os.environ.get("GAME_TEST_PLAYWRIGHT_MODULES"), "需要离线 Playwright 依赖和独立沙箱")
    async def test_real_browser(self):
        """仅替换联网安装，双端 Chromium 在实际隔离环境中运行。"""
        with patch.object(import_runtime, "prepare_browser", side_effect=offline_browser):
            await self.complete(self.submit(verification="basic"), self.create_game)

    @unittest.skipUnless(os.environ.get("GAME_TEST_PLAYWRIGHT_MODULES"), "需要离线 Playwright 依赖和独立沙箱")
    async def test_real_npm_build_and_rejected_scripts(self):
        """在隔离沙箱内编译、运行三个网页版本，只有具备实际画面的健康版本可成为续作起点。"""
        async def create_npm(workspace, tools):
            (workspace / "package.json").write_text(json.dumps({"scripts": {"build": "node build.cjs"}}))
            (workspace / "build.cjs").write_text(
                "const fs = require('fs'); fs.mkdirSync('dist',{recursive:true});"
                "fs.copyFileSync('page.html','dist/index.html');")
            (workspace / "page.html").write_text("<main>Score 99</main>")

        async def broken_script(workspace, tools):
            (workspace / "page.html").write_text("<main>Score 99</main><script>const x = ;</script>")

        async def blank(workspace, tools):
            (workspace / "page.html").write_text("<canvas width=500 height=600></canvas>")

        with patch.object(import_runtime, "prepare_browser", side_effect=offline_browser):
            first = await self.complete(self.submit(verification="basic"), create_npm)
            source = self.content(first, game_delivery.SOURCE_ZIP)
            self.assertEqual(set(source), {"page.html", "package.json", "build.cjs"})
            self.assertEqual(self.content(first, game_delivery.RUNTIME_ZIP), {"index.html": b"<main>Score 99</main>"})
            for callback, expected in ((broken_script, "Unexpected token"), (blank, "首屏空白")):
                with self.subTest(expected=expected):
                    failed = await self.complete(self.submit(verification="basic"), callback, "failed")
                    self.assertIn(expected, failed["error"])
                    self.assertEqual(engine.get_project(self.project["id"])["current_version"]["run_id"], first["id"])
            self.review.assert_awaited_once()
