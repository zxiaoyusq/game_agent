"""覆盖同事原话、跨语言来源、补件权限及错误工具拦截。测试不访问外网。"""

from argparse import Namespace
from contextlib import redirect_stdout
import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import shutil
import sys
import unittest
from unittest.mock import patch

import httpx
from fastmcp.exceptions import ToolError

from app.services.workflow import auto_source, engine, game_sources, project_imports
from tests import test_mcp
from tests.game_task_helpers import submit_and_wait
from tests.test_project_imports import archive_bytes, chunks


URL = "https://yandex.com/games/zh/app/dop-4-remove-unnecessary-272037#goog_game_inter"
CANONICAL = "https://yandex.com/games/app/272037"
BRIEF = URL + " 用mcp把这个进行非洲的换皮，名字和LOGO都改下"
ENTRY = "https://team.example.com/h5/demo/index.html"


class LinkSourceTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    def test_page_and_scope(self):
        for url in (URL, CANONICAL, "https://yandex.ru/games/ru/app/name-272037/?utm_source=test"):
            self.assertEqual(game_sources.portal_page(game_sources.normalize_game_url(url)), ("yandex", CANONICAL))
        for url in (CANONICAL + "?build=2", CANONICAL + "/other", CANONICAL + ".zip",
                    "https://yandex.com.example.org/games/app/272037", "https://yandex.com:8181/games/app/272037"):
            self.assertIsNone(game_sources.portal_page(game_sources.normalize_game_url(url)))
        self.assertEqual(game_sources.brand_changes(BRIEF), (True, True))
        self.assertEqual(game_sources.brand_changes("换皮并改下名称和游戏 Logo"), (True, True))
        self.assertEqual(game_sources.brand_changes("替换 Logo，保留游戏名"), (False, True))
        self.assertEqual(game_sources.brand_changes("游戏名改成小球，Logo不改"), (True, False))
        self.assertFalse(game_sources.requests_reskin("不要换皮，只改名"))
        for prompt in ("改按钮", "优化游戏启动速度", "给这个游戏接入 SDK", "只测试这个游戏", "只读试玩", "测试游戏能否运行"):
            self.assertTrue(game_sources.infer_brief_source(self.root, URL + " " + prompt)[0])
        for prompt in ("参考这个游戏设计一款新游戏", "只画一个Logo", "怎么改名？", "先别优化", "只评估换皮成本",
                       "改名建议", "只想看改Logo效果图", "仅画一张改名后的Logo"):
            self.assertFalse(game_sources.needs_game_project(URL + " " + prompt))

    def test_isolated_listing_never_loads_runtime(self):
        tools = Path(__file__).resolve().parents[2] / "scripts/game-import"
        with patch.object(sys, "path", [str(tools), *sys.path]):
            capture = runpy.run_path(str(tools / "portal_release.py"))["capture_portal"]
        for expected, page in (("verification_required", "<html><title>Are you not a robot?</title></html>"),
                               ("metadata_only", "<html><title>游戏</title><script>captcha</script></html>")):
            out = self.root / expected
            args = Namespace(url=URL, output=out, sessions=1, require_files=None, compare_build=None, actions=None)
            with patch.dict(capture.__globals__, read_page=lambda url: page, run_sessions=None), redirect_stdout(io.StringIO()):
                self.assertEqual(capture(args), 2)
            receipt = json.loads((out / "capture.json").read_bytes())
            self.assertEqual(receipt["source_url"], CANONICAL)
            self.assertEqual(receipt["reason_code"], expected)
            self.assertFalse(receipt["files"] or receipt["eligible_for_registration"])

    async def test_wait_for_source_then_resume_exact_upload(self):
        skill = Path("existing-game-iteration/SKILL.md")
        dest = self.root / "knowledge/skill/docs" / skill
        dest.parent.mkdir(parents=True)
        shutil.copyfile(Path(__file__).resolve().parents[2] / "skills" / skill, dest)
        args = dict(name="测试工程", request_id="yandex-source", prompt=BRIEF)
        with patch.object(auto_source, "_capture", return_value=(None, "等待补件")) as lookup:
            async with self.client() as client:
                waiting = await submit_and_wait(self, client, intent={"art_request": "换皮", "source_use": "project"}, **args)
                self.assertEqual(waiting["status"], "awaiting_source")
                self.assertFalse(waiting["started"])
                self.assertEqual(waiting["source_check"]["canonical_url"], CANONICAL)
                lookup.assert_called_once_with(self.root, "mcp:admin", "yandex", CANONICAL)
                receipt = await self.call(client, "get_task", task_id=waiting["task_id"])
                self.assertEqual(receipt["source_upload"], waiting["source_upload"])
                key = waiting["source_upload"]["request_id"]
                for owner, request_id in (("mcp:limited", key), ("mcp:admin", "other-upload")):
                    await project_imports.upload_project(self.root, owner, "game.zip", request_id, chunks(archive_bytes()))
                self.assertEqual((await submit_and_wait(self, client, intent={"art_request": "换皮", "source_use": "project"}, **args))["status"], "awaiting_source")
                # 和客户端一样走临时授权、HTTP 上传和回执找回，不直接构造成功的内部记录。
                content = archive_bytes()
                spec = dict(kind="project", temporary_upload=True, request_id=key, filename="game.zip",
                            size_bytes=len(content), sha256=hashlib.sha256(content).hexdigest())
                grant = await self.call(client, "get_upload_info", **spec)
                self.assertIsNone(grant.get("matched_upload"))
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)) as web:
                    response = await web.post(grant["url"], headers=grant["upload_headers"], content=content,
                                              params={"filename": "game.zip", "request_id": key})
                response.raise_for_status()
                package = response.json()
                self.assertEqual((await self.call(client, "get_upload_info", **spec))["matched_upload"], package)
                task = await submit_and_wait(self, client, intent={"art_request": "换皮", "source_use": "project"}, **args)
                self.assertTrue(task.get("run_id"), task)
                created = engine.get_project(task["project_id"])
                self.assertEqual(created["source_import"]["sha256"], package["sha256"])
                self.assertEqual(created["source_import"]["origin"]["method"], "user_upload")
                self.assertFalse(created.get("publication"))
                run = engine.load("runs", task["run_id"])
                self.assertEqual(run["stage"], "code")
                self.assertTrue(run["skill_selection"]["context"]["include_art"])
                self.assertEqual(run["prompt"], BRIEF)
                self.assertFalse(run["auto_publish"])
                retry = await submit_and_wait(self, client, intent={"art_request": "换皮", "source_use": "project"}, **args)
                self.assertEqual(retry["run_id"], run["id"])
                self.assertEqual(len(engine.project_runs(created["id"])), 1)

    async def test_registered_id_beats_online_lookup_and_same_project_accepts_alias(self):
        from tests.test_game_sources import GameSourceTests

        self.url = CANONICAL
        GameSourceTests.register(self)
        with patch.object(auto_source, "acquire_source", side_effect=AssertionError("已有登记不能出网")):
            async with self.client() as client:
                task = await submit_and_wait(self, client, name="已登记原包", prompt="仅取包", prepare_only=True,
                                             source_url=URL, request_id="registered")
                created = engine.get_project(task["project_id"])
                self.assertEqual(created["source_import"]["origin"]["source_url"], CANONICAL)
                self.assertFalse(engine.project_runs(created["id"]))
                game_sources.require_linked_project(self.root, BRIEF, created)
                with self.assertRaisesRegex(ValueError, "submit_task"):
                    game_sources.require_linked_project(self.root, BRIEF.replace("272037", "272038"), created)
                game_sources.require_linked_project(self.root, "参考这个游戏设计一张海报 " + URL)
                game_sources.require_linked_project(self.root, "只画一个Logo " + URL)

    async def test_unrelated_project_and_image_fallback_are_blocked(self):
        async with self.client() as client:
            with self.assertRaisesRegex(ToolError, "submit_task"):
                await self.call(client, "start_image_job", request_id="image-request", prompt=BRIEF)
            with self.assertRaisesRegex(ValueError, "submit_task"):
                game_sources.require_linked_project(self.root, URL + " 修复按钮问题", self.project)
            self.assertFalse(engine.project_runs(self.project["id"]))

    async def test_authorized_release_and_source_only_request(self):
        root = self.root / "resources/game-sources/yandex"
        root.mkdir(parents=True)
        binding = root / "272037.json"
        binding.write_text(json.dumps({"app_id": "272037", "entry": "https://other.example.com/h5/demo/"}))
        with self.assertRaisesRegex(ValueError, "授权发布目录"):
            game_sources.yandex_release(self.root, CANONICAL)
        binding.write_text(json.dumps({"app_id": "272037", "entry": ENTRY}))
        archive = self.root / "release.zip"
        archive.write_bytes(archive_bytes())
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        upload = project_imports.import_registered_zip(self.root, "mcp:admin", "demo.zip", archive, digest)
        origin = {"source_url": ENTRY, "archive_sha256": digest, "capture": {"platform": "owned"}}
        result = ({"upload_id": upload["upload_id"], "project_root": "demo"}, origin), ""
        with patch.dict(os.environ, GAME_IMPORT_OWNED_ROOTS="https://team.example.com/h5/"), \
                patch.object(auto_source, "_capture", return_value=result) as lookup:
            async with self.client() as client:
                task = await submit_and_wait(self, client, name="取包", request_id="get-package",
                                             prompt="仅取包", prepare_only=True, source_url=URL)
                project = engine.get_project(task["project_id"])
                self.assertEqual(project["source_import"]["origin"]["yandex"]["release_url"], ENTRY)
                self.assertEqual(project["source_import"]["origin"]["source_url"], CANONICAL)
                self.assertEqual(origin["source_url"], ENTRY)
                self.assertFalse(engine.project_runs(project["id"]))
                lookup.assert_called_once_with(self.root, "mcp:admin", "owned", ENTRY)
