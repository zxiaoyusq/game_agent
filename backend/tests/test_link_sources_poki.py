"""按实际工具入参覆盖 Poki 的建项、仅识别、受限查库、跨语言登记和补件，不访问外网。"""

import json
import unittest
from unittest.mock import patch

from app.mcp import source_text
from app.services.workflow import auto_source, engine, game_sources, model_runtime, project_imports, task_query, task_routing
from tests import test_game_sources
from tests.test_project_imports import archive_bytes, chunks

URL = "https://poki.com/zh/g/rope-man"
ALIAS = URL.replace("/zh/", "/en/")
BRIEF = f"[{URL}]({URL})\xa0把这个进行非洲的换皮"
VERSION = "poki:32929:1234:00000001-0002-4003-8004-000000000005:2026-12-16T13:52:00Z"
NOTICE = "仅核对游戏来源，公开页面只用于识别工程来源。"


def plan(requirements="仅换皮"):
    return {"art_requirements": requirements, "auto_publish": False,
            "stages": {stage: {"prompt": BRIEF if stage == "art" else "保留原玩法"} for stage, _ in engine.STAGES}}


class PokiSourceTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_game_sources.GameSourceTests.asyncSetUp
    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    register = test_game_sources.GameSourceTests.register
    url = URL

    def test_find_package_does_not_authorize_later_production(self):
        for brief in ("仅找包，后续再换皮", "只找一下包，以后加两关", "请自动获取包", "仅获取游戏包，之后换皮改关卡"):
            with self.subTest(brief=brief):
                self.assertTrue(game_sources.requests_capture(brief))
                self.assertIsNone(game_sources.link_work(brief))
        for brief in ("查找包含 Logo 的文件", "分析找包的脚本", "不要获取包", "获取包体大小"):
            self.assertFalse(game_sources.requests_capture(brief))

    async def test_explicit_download_restriction_survives_plan_cleanup(self):
        args = dict(name="换皮", brief=BRIEF, request_id="original", source_url=URL,
                    production_plan=plan("从已登记的授权工程读取美术资源。仅换皮。公开页面只用于识别工程来源。不要下载运行包。"))
        async with self.client() as client:
            result = await self.call(client, "create_project", **args)
            self.assertEqual((result["status"], result["started"]), ("awaiting_source", False))
            check = result["source_check"]
            self.assertEqual((check["mode"], check["game_id"], check["capture_attempted"]), ("metadata_only", "32929", False))
            self.assertIn("未下载运行包", result["message"])
            self.assertNotIn("source_upload", result)
            self.assertEqual(await self.call(client, "create_project", **args), result)
            self.listing.assert_called_once_with(self.root, URL)
            snapshot = task_query.query_task("original", kind="source", allowed=["*"], scope="mcp:admin",
                                             download_base="https://example.org/mcp", image_jobs=None, image_owner=None,
                                             can_create_projects=True, project_id=None, limit=10, after_event=None)
            self.assertEqual(snapshot["source_check"], check)
            self.register()
            project = await self.call(client, "create_project", **args)
            self.assertEqual(project["pipeline"]["status"], "draft")
            self.assertEqual(project["production_plan"]["art_requirements"], "仅换皮。不要下载运行包。")
            self.assertFalse(engine.project_runs(project["id"]))
            self.capture.assert_not_called()

    async def test_no_network_and_reference_do_not_contact_poki(self):
        async with self.client() as client:
            for i, text in enumerate(("只查已登记的工程", "仅从本地查找", "禁止联网", "不要访问原站", "registered_only",
                                      "不允许联网", "严禁联网", "禁止访问网络", "禁止访问公网")):
                args = dict(name="查登记", brief=NOTICE + BRIEF, source_url=URL, request_id=f"db-only-{i}", production_plan=plan(text))
                result = await self.call(client, "create_project", **args)
                self.assertEqual(result["source_check"]["mode"], "registered_only")
                self.assertNotIn("source_upload", result)
            for i, text in enumerate(("只评估换皮成本", "不要找包", "怎么找包？", "只创建草稿", "只画一张 Logo", "参考这个游戏另做一款")):
                await self.call(client, "create_project", name="非工程执行", source_url=URL, brief=text, request_id=f"no-{i}")
            self.listing.assert_not_called()
            self.capture.assert_not_called()

    async def test_legacy_notice_with_one_link_attempts_capture_without_production(self):
        """原样提交曾经提前返回的 brief，检查回执、待补件与导入成功后的真实持久化状态。"""
        cases = [dict(source_url=URL, brief=NOTICE), dict(brief=URL + " 仅核对游戏来源"),
                 dict(brief=NOTICE + f"[Rope Man]({URL})"), dict(brief={"idea": URL, "scope": NOTICE}),
                 dict(source_url=URL, brief={"name": "Rope Man", "scope": "仅核对来源。"}),
                 dict(source_url=URL, brief="公开页面只用于识别工程来源。")]
        with patch.object(model_runtime, "create_api_model") as model, patch.object(engine, "run_control") as dispatch:
            async with self.client() as client:
                for index, case in enumerate(cases):
                    params = {"name": "原包", "request_id": f"notice-{index}", **case}
                    result = await self.call(client, "create_project", **params)
                    check = result["source_check"]
                    self.assertEqual((check["game_id"], check["mode"], check["capture_attempted"]), ("32929", "capture", True))
                    self.assertFalse(result["started"])
                    self.assertNotIn("来源", str(result["brief"]))
                    self.capture.assert_called_with(self.root, "mcp:admin", URL)
                self.listing.assert_called_once_with(self.root, URL)
                self.assertEqual(self.capture.call_count, len(cases))
                for file in (engine.STORE / "awaiting_sources").glob("*.json"):
                    self.assertNotIn("来源", str(json.loads(file.read_bytes())["request"]["brief"]))
                self.register()
                created = await self.call(client, "create_project", **params)
                self.assertEqual(created["id"], (await self.call(client, "create_project", **params))["id"])
                self.assertFalse(engine.project_runs(created["id"]))
                self.assertEqual(engine.load("projects", created["id"])["brief"], "")
            model.assert_not_called()
            dispatch.assert_not_called()

    async def test_clean_brief_reaches_project_and_standalone_prompt(self):
        self.register()
        requirement = "用mcp把这个进行非洲的换皮，名字和LOGO都改下"
        args = dict(name="改版", request_id="original-user", source_url=URL,
                    brief={"idea": NOTICE + requirement, "scope": "不发布。" + NOTICE, "notes": NOTICE})
        async with self.client() as client:
            result = await self.call(client, "create_project", **args)
            saved = engine.load("projects", result["id"])
            self.assertEqual(saved["brief"], {"idea": requirement, "scope": "不发布。", "notes": ""})
            self.assertEqual(saved["link_brand"], {"name": True, "logo": True, "reskin": True})
            run = engine.load("runs", result["standalone_run"]["id"])
            self.assertEqual(run["stage"], "code")
            self.assertEqual(run["prompt"].strip(), requirement + "\n不发布。")
            # 老客户端和去掉固定说明的新客户端重复提交同一有效请求，不重复开任务。
            retry = await self.call(client, "create_project", **{**args, "brief": saved["brief"]})
            self.assertEqual(retry["standalone_run"]["id"], run["id"])
            self.assertEqual(len(engine.project_runs(result["id"])), 1)

    async def test_plan_is_clean_before_lookup_and_stays_a_draft(self):
        draft = plan("从已登记的授权工程读取美术资源。仅换皮。公开页面只用于识别工程来源。")
        draft["stages"]["prototype"]["prompt"] = NOTICE
        draft["stages"]["art"]["prompt"] = NOTICE + "更新主界面。"
        draft["execution"] = {"milestones": [{"name": "调整", "request": NOTICE + "修改按钮",
                                              "requirements": [NOTICE, "保留存档。" + NOTICE]}]}
        args = dict(name="草稿", brief=BRIEF, request_id="old-plan", production_plan=draft)
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **args)
            self.assertTrue(waiting["source_check"]["capture_attempted"])
            self.capture.assert_called_once_with(self.root, "mcp:admin", URL)
            pending, = (engine.STORE / "awaiting_sources").glob("*.json")
            payload = json.loads(pending.read_bytes())["request"]
            self.assertNotIn("来源", str(payload["production_plan"]))
            self.register()
            result = await self.call(client, "create_project", **args)
            saved = engine.load("projects", result["id"])
            self.assertEqual(saved["pipeline"]["status"], "draft")
            self.assertFalse(engine.project_runs(saved["id"]))
            self.assertEqual(saved["production_plan"]["art_requirements"], "仅换皮。")
            self.assertEqual(saved["production_plan"]["stages"]["art"]["prompt"], "更新主界面。")
            self.assertEqual(saved["production_plan"]["execution"]["milestones"][0],
                             {"name": "调整", "request": "修改按钮", "requirements": ["保留存档。"]})

    def test_unrelated_text_is_unchanged(self):
        for text in ("仅核对游戏来源是否合法？", "请不要仅核对游戏来源", "只核对工程来源说明",
                     "把“仅核对游戏来源”写进教学", "  只做一个 Logo  ", URL + "?q=仅核对游戏来源"):
            self.assertEqual(source_text.strip_notice(text), text)

    async def test_clean_before_routing_an_existing_task(self):
        route = {"target": "art", "reason": "只更换外观", "skill_paths": []}
        with patch.object(task_routing, "classify_task", return_value=route) as classify:
            async with self.client() as client:
                args = dict(project_id=self.project["id"], request_id="route-clean", prompt=NOTICE + "仅更换外观")
                result = await self.call(client, "start_standalone_task", **args)
                self.assertEqual(classify.await_args.args[1], "仅更换外观")
                self.assertEqual(engine.load("runs", result["id"])["prompt"], "仅更换外观")
                blocked = await client.call_tool("start_standalone_task", {**args, "prompt": NOTICE, "request_id": "empty"},
                                                 raise_on_error=False)
                self.assertTrue(blocked.is_error)
                classify.assert_awaited_once()

    async def test_clean_before_automatic_pipeline(self):
        self.register()
        brief = f"{URL} 给这个游戏换皮，加两个关卡并测试"
        async with self.client() as client:
            created = await self.call(client, "create_project", name="完整改版", request_id="auto-clean",
                                      brief=NOTICE + brief)
            saved = engine.load("projects", created["id"])
            self.assertEqual(saved["brief"], brief)
            self.assertTrue(saved["link_pipeline"])
            self.assertFalse(saved["production_plan"]["auto_publish"])
            self.assertIsNotNone(saved["pipeline"]["run_id"])

    async def test_no_target_or_multiple_targets_does_not_start_anything(self):
        async with self.client() as client:
            empty = await client.call_tool("create_project", dict(name="无目标", request_id="missing", brief=NOTICE),
                                           raise_on_error=False)
            self.assertTrue(empty.is_error)
            for i, text in enumerate((URL + " " + ALIAS, "参考这个游戏另做一款 " + URL,
                                      "只分析换皮成本 " + URL, URL + " 怎么换皮？")):
                await self.call(client, "create_project", name="待确认", request_id=f"multiple-{i}", brief=NOTICE + text)
            self.listing.assert_not_called()
            self.capture.assert_not_called()

    async def test_package_only_never_starts_model_or_stage(self):
        """传入模型配置只做校验，纯取包和原参重试都不能调用生产模型或启动阶段。"""
        args = dict(name="只取包", request_id="no-inference", source_url=URL, brief="仅获取原包",
                    model_provider="api-key", model_id="gpt-6.2-sol")
        with patch.object(model_runtime, "create_api_model") as model, patch.object(engine, "run_control") as dispatch:
            async with self.client() as client:
                waiting = await self.call(client, "create_project", **args)
                self.assertTrue(waiting["source_check"]["capture_attempted"])
                self.register()
                result = await self.call(client, "create_project", **args)
                self.assertEqual(result["id"], (await self.call(client, "create_project", **args))["id"])
                self.assertFalse(engine.project_runs(result["id"]))
            model.assert_not_called()
            dispatch.assert_not_called()

    async def test_ordinary_plan_captures_without_dispatch_and_accepts_bound_upload(self):
        args = dict(name="完整计划", brief=BRIEF, request_id="plan", production_plan=plan())
        with patch.object(engine, "run_control") as dispatch:
            async with self.client() as client:
                waiting = await self.call(client, "create_project", **args)
                self.assertTrue(waiting["source_check"]["capture_attempted"])
                self.capture.assert_called_once_with(self.root, "mcp:admin", URL)
                key = waiting["source_upload"]["request_id"]
                upload = await project_imports.upload_project(self.root, "mcp:admin", "fixture.zip", key, chunks(archive_bytes()))
                result = await self.call(client, "create_project", **args)
                self.assertEqual(result["source_import"]["sha256"], upload["sha256"])
                self.assertEqual(result["pipeline"]["status"], "draft")
                self.assertEqual(result["production_plan"]["art_requirements"], "仅换皮")
                self.assertFalse(engine.project_runs(result["id"]))
                self.capture.assert_called_once()
                dispatch.assert_not_called()

    async def test_poki_package_only_and_normal_edit_take_separate_paths(self):
        def capture(root, owner, url):
            self.register()
            spec, origin = game_sources.resolve_registered_source(root, owner, url)
            origin["capture"] = {"method": "capture", "platform": "poki"}
            game_sources._record_path(root, url).unlink()
            return (spec, origin), ""

        self.capture.side_effect = capture
        async with self.client() as client:
            for i, (text, stage) in enumerate((("仅获取原包", None), ("请帮我找包", None),
                                                ("给这个游戏换皮", "art"), ("用mcp把这个进行非洲的换皮，名字和LOGO都改下", "code"))):
                args = dict(name="入口", request_id=f"poki-{i}", brief=f"{URL} {text}")
                result = await self.call(client, "create_project", **args)
                self.assertEqual(result["source_import"]["origin"]["source_url"], URL)
                self.assertEqual(result.get("standalone_run", {}).get("stage"), stage)
                self.assertIn("captured_package", result)
                self.assertFalse(result["pipeline"])
                self.assertEqual((await self.call(client, "create_project", **args))["id"], result["id"])
                self.assertEqual(self.capture.call_count, i + 1)
            self.listing.assert_called_once()

    async def test_alias_requires_matching_version_and_retains_provenance(self):
        self.url = ALIAS
        path, _, record = self.register()
        self.listing.return_value = {"source_url": URL, "reason_code": "metadata_only", "game_id": "32929",
                                     "registration_version": VERSION, "aliases": [ALIAS, "https://poki.com/zh/g/other"]}
        args = dict(name="同版核对", brief=BRIEF, request_id="alias", production_plan=plan("不要下载运行包"))
        async with self.client() as client:
            self.assertEqual((await self.call(client, "create_project", **args))["status"], "awaiting_source")
            path.write_text(json.dumps({**record, "version": VERSION}))
            result = await self.call(client, "create_project", **args)
            origin = result["source_import"]["origin"]
            self.assertEqual((origin["registered_url"], origin["source_url"], origin["version"]), (ALIAS, URL, VERSION))
            self.assertFalse(engine.project_runs(result["id"]))
            self.capture.assert_not_called()

    async def test_exact_registration_wins_and_verification_stops_capture(self):
        self.listing.return_value = {"reason_code": "verification_required"}
        args = dict(name="身份核验", brief="只取包", request_id="check", source_url=URL)
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **args)
            self.assertFalse(waiting["source_check"]["capture_attempted"])
            self.assertIn("人机验证", waiting["message"])
            self.register()
            result = await self.call(client, "create_project", **args)
            self.assertEqual(result["source_import"]["origin"]["source_url"], URL)
            self.assertEqual(self.listing.call_count, 1)
            self.capture.assert_not_called()

    async def test_invalid_listing_retries_without_session_or_download(self):
        self.listing.return_value = {"reason_code": "unmatched_game"}
        args = dict(name="核对身份", brief="请获取运行包", request_id="id-check", source_url=URL)
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **args)
            self.assertEqual(waiting["source_check"]["listing"], "unmatched_game")
            self.assertFalse(waiting["source_check"]["capture_attempted"])
            self.capture.assert_not_called()
            # 缓存过期后同参重试。用户补件优先于网络，重新识别后才允许尝试采集。
            self.listing.return_value = {"reason_code": "metadata_only", "game_id": "32929"}
            with patch.dict(auto_source._RECENT, clear=True):
                again = await self.call(client, "create_project", **args)
            self.assertTrue(again["source_check"]["capture_attempted"])
            self.assertEqual(again["source_upload"], waiting["source_upload"])
            self.capture.assert_called_once()
