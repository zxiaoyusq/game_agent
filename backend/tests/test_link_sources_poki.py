"""按实际工具入参覆盖 Poki 的建项、仅识别、受限查库、跨语言登记和补件，不访问外网。"""

import json
import unittest
from unittest.mock import patch

from tests.game_task_helpers import submit_and_wait
from app.services.workflow import auto_source, engine, model_runtime, project_imports
from tests import test_game_sources
from tests.test_project_imports import archive_bytes, chunks

URL = "https://poki.com/zh/g/rope-man"
ALIAS = URL.replace("/zh/", "/en/")
BRIEF = f"[{URL}]({URL})\xa0把这个进行非洲的换皮"
VERSION = "poki:32929:1234:00000001-0002-4003-8004-000000000005:2026-12-16T13:52:00Z"


class PokiSourceTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_game_sources.GameSourceTests.asyncSetUp
    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    register = test_game_sources.GameSourceTests.register
    url = URL

    async def test_explicit_restriction_is_kept_on_retries(self):
        args = dict(name="换皮", prompt=BRIEF + "。不要下载运行包。", request_id="original", source_url=URL)
        async with self.client() as client:
            waiting = await submit_and_wait(self, client, **args)
            self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
            check = waiting["source_check"]
            self.assertEqual((check["mode"], check["game_id"], check["capture_attempted"]), ("metadata_only", "32929", False))
            self.assertIn("未下载运行包", waiting["message"])
            self.assertNotIn("source_upload", waiting)
            snapshot = await self.call(client, "get_task", task_id=waiting["task_id"])
            self.assertEqual(snapshot["source_check"], check)
            self.listing.assert_called_once_with(self.root, URL)
            self.register()
            task = await submit_and_wait(self, client, **args)
            self.assertEqual(task["task_id"], waiting["task_id"])
            self.assertEqual(engine.load("runs", task["run_id"])["prompt"], args["prompt"])
            self.capture.assert_not_called()

    async def test_registered_only_does_not_contact_poki(self):
        async with self.client() as client:
            for i, text in enumerate(("只查已登记的工程", "仅从本地查找", "禁止联网", "不要访问原站", "registered_only",
                                      "不允许联网", "严禁联网", "禁止访问网络", "禁止访问公网")):
                task = await submit_and_wait(self, client, prompt=text, source_url=URL, prepare_only=True,
                                             request_id=f"db-only-{i}")
                self.assertEqual(task["source_check"]["mode"], "registered_only")
                self.assertNotIn("source_upload", task)
        self.listing.assert_not_called()
        self.capture.assert_not_called()

    async def test_prepare_only_and_bound_upload_keep_the_same_task(self):
        """只准备时，原始请求、补交和幂等重试均不启动制作或发布。"""
        args = dict(prompt="仅获取原包，后续再改关卡", request_id="fetch", source_url=URL,
                    prepare_only=True, model_provider="api-key", model_id="gpt-6.2-sol")
        with patch.object(model_runtime, "create_api_model") as model, patch.object(engine, "start_worker") as dispatch:
            async with self.client() as client:
                waiting = await submit_and_wait(self, client, **args)
                self.assertTrue(waiting["source_check"]["capture_attempted"])
                self.capture.assert_called_once_with(self.root, "mcp:admin", URL)
                key = waiting["source_upload"]["request_id"]
                upload = await project_imports.upload_project(self.root, "mcp:admin", "fixture.zip", key, chunks(archive_bytes()))
                task = await submit_and_wait(self, client, **args)
                project = engine.get_project(task["project_id"])
                self.assertEqual(project["source_import"]["sha256"], upload["sha256"])
                self.assertFalse(engine.project_runs(task["project_id"]))
                self.assertEqual(task["task_id"], waiting["task_id"])
                self.assertEqual(task["project_id"], (await submit_and_wait(self, client, **args))["project_id"])
            model.assert_not_called()
            dispatch.assert_not_called()

    async def test_one_link_combined_edit_uses_the_dispatched_goal(self):
        self.register()
        prompt = f"{URL} 给这个游戏换皮，加两个关卡并测试"
        async with self.client() as client:
            task = await submit_and_wait(self, client, request_id="edit", prompt=prompt, intent={"art_request": "换皮", "source_use": "project"})
            again = await submit_and_wait(self, client, request_id="edit", prompt=prompt)
            self.assertEqual(task["run_id"], again["run_id"])
            run = engine.load("runs", task["run_id"])
            self.assertEqual(run["stage"], "code")
            self.assertTrue(run["include_art"])
            self.assertEqual(run["prompt"], prompt)
            self.assertEqual(len(engine.project_runs(task["project_id"])), 1)

    async def test_alias_requires_matching_version_and_retains_provenance(self):
        self.url = ALIAS
        path, _, record = self.register()
        self.listing.return_value = {"source_url": URL, "reason_code": "metadata_only", "game_id": "32929",
                                     "registration_version": VERSION, "aliases": [ALIAS, "https://poki.com/zh/g/other"]}
        args = dict(name="同版核对", prompt="不要下载运行包，核对已登记的版本", request_id="alias", source_url=URL, prepare_only=True)
        async with self.client() as client:
            self.assertEqual((await submit_and_wait(self, client, **args))["status"], "awaiting_source")
            path.write_text(json.dumps({**record, "version": VERSION}))
            result = await submit_and_wait(self, client, **args)
            origin = engine.get_project(result["project_id"])["source_import"]["origin"]
            self.assertEqual((origin["registered_url"], origin["source_url"], origin["version"]), (ALIAS, URL, VERSION))
            self.assertFalse(engine.project_runs(result["project_id"]))
            self.capture.assert_not_called()

    async def test_exact_registration_wins_and_verification_stops_capture(self):
        self.listing.return_value = {"reason_code": "verification_required"}
        args = dict(name="身份核验", prompt="只取包", prepare_only=True, request_id="check", source_url=URL)
        async with self.client() as client:
            waiting = await submit_and_wait(self, client, **args)
            self.assertFalse(waiting["source_check"]["capture_attempted"])
            self.assertIn("人机验证", waiting["message"])
            self.register()
            result = await submit_and_wait(self, client, **args)
            self.assertEqual(engine.get_project(result["project_id"])["source_import"]["origin"]["source_url"], URL)
            self.assertEqual(self.listing.call_count, 1)
            self.capture.assert_not_called()

    async def test_invalid_listing_retries_without_session_or_download(self):
        self.listing.return_value = {"reason_code": "unmatched_game"}
        args = dict(name="核对身份", prompt="请获取运行包", prepare_only=True, request_id="id-check", source_url=URL)
        async with self.client() as client:
            waiting = await submit_and_wait(self, client, **args)
            self.assertEqual(waiting["source_check"]["listing"], "unmatched_game")
            self.assertFalse(waiting["source_check"]["capture_attempted"])
            self.capture.assert_not_called()
            # 缓存过期后同参重试。用户补件优先于网络，重新识别后才允许尝试采集。
            self.listing.return_value = {"reason_code": "metadata_only", "game_id": "32929"}
            with patch.dict(auto_source._RECENT, clear=True):
                again = await submit_and_wait(self, client, **args)
            self.assertTrue(again["source_check"]["capture_attempted"])
            self.assertEqual(again["source_upload"], waiting["source_upload"])
            self.capture.assert_called_once()
