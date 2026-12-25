"""覆盖团队游戏链接的来源查找、等待续接、权限及基线，网络与模型均不参与。"""

import asyncio
import hashlib
import json
import os
import shutil
import threading
import unittest
from unittest.mock import patch
from pathlib import Path

import httpx
from fastapi import FastAPI

from app.api.routes.workflow import router
from app.mcp.link_pipeline import LinkPipelineRequests
from app.services.workflow import auto_source, engine, game_sources, project_imports, submission_status, upload_quota
from tests import test_mcp
from tests.test_project_imports import archive_bytes


class GameSourceTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    url = "https://www.y8.com/games/fixture"
    owned = "https://site.example.com/test/fixture/index.html"

    async def asyncSetUp(self):
        await test_mcp.MCPTests.asyncSetUp(self)
        # 端点测试仍走真实持久化、鉴权和调度；虚构游戏页不可出网，实际获取单独覆盖。
        self.capture = self.stack.enter_context(patch.object(auto_source, "acquire_source", return_value=(None, "缺少测试原包")))
        self.listing = self.stack.enter_context(patch.object(auto_source, "_read_poki_listing",
                                                            return_value={"reason_code": "metadata_only", "game_id": "32929"}))
        self.stack.enter_context(patch.dict(os.environ, {"GAME_IMPORT_OWNED_ROOTS": "https://site.example.com/test/"}))
        skill = "existing-game-iteration"
        dest = self.root / "knowledge/skill/docs" / skill
        dest.mkdir(parents=True)
        shutil.copyfile(Path(__file__).resolve().parents[2] / "skills" / skill / "SKILL.md", dest / "SKILL.md")

    def register(self, files=None):
        # 路径和数据来自临时测试库，测试保留两个版本的原包以核对已绑定版本的幂等。
        data = archive_bytes(files)
        digest = hashlib.sha256(data).hexdigest()
        folder = self.root / "resources/game-sources"
        archive = folder / "archives" / f"{digest}.zip"
        archive.parent.mkdir(parents=True, exist_ok=True)
        archive.write_bytes(data)
        key = hashlib.sha256(self.url.encode()).hexdigest()
        record = folder / "records" / f"{key}.json"
        record.parent.mkdir(exist_ok=True)
        source = {"source_url": self.url, "archive_sha256": digest, "filename": "fixture.zip",
                  "project_root": "demo", "version": "1", "title": "测试游戏", "package_kind": "web-release"}
        record.write_text(json.dumps(source, ensure_ascii=False))
        return record, archive, source

    async def test_auto_capture_and_start_on_disconnect(self):
        # 在采集处可控阻塞。第一次请求返回并断开后不再轮询，也应建好项目并启动原型阶段。
        release = threading.Event()
        saved = []
        def capture(root, owner, url):
            release.wait(timeout=5)
            self.register()
            return game_sources.resolve_registered_source(root, owner, url), "已验证原包"
        self.capture.side_effect = capture
        args = {"name": "海底改版", "request_id": "linked-remake",
                "brief": f"使用MCP对这个游戏进行换皮，然后丰富一下关卡玩法。 {self.url}"}
        with patch.object(LinkPipelineRequests, "reply_timeout", 0.05):
            async with self.client() as client:
                try:
                    pending = await self.call(client, "create_project", **args)
                    self.assertEqual(pending["status"], "acquiring_source")
                    tracked = submission_status.lookup_submission(args["request_id"], "source", "mcp:admin")
                    self.assertEqual(tracked["status"], "acquiring_source")
                    same = await self.call(client, "create_project", **args)
                    self.assertEqual(same, pending)
                    wrong = await client.call_tool("create_project", {**args, "name": "不同参数"}, raise_on_error=False)
                    self.assertTrue(wrong.is_error)
                finally:
                    release.set()
        for _ in range(150):
            saved = [p for p in engine.list_projects() if p.get("name") == args["name"]]
            if saved and saved[0].get("pipeline", {}).get("run_id"):
                break
            await asyncio.sleep(.02)
        self.assertEqual(len(saved), 1)
        project = saved[0]
        self.assertTrue(project["link_pipeline"])
        self.assertTrue(project["production_plan"]["autonomous"])
        self.assertFalse(project["production_plan"]["auto_publish"])
        self.assertEqual([s["id"] for s in project["stages"]], ["prototype", "art", "code", "test"])
        self.assertIsNotNone(project["pipeline"]["run_id"], project["pipeline"])
        tracked = submission_status.lookup_submission(args["request_id"], "source", "mcp:admin")
        self.assertEqual((tracked["status"], tracked["project_id"]), ("submitted", project["id"]))
        async with self.client() as client:
            retry = await self.call(client, "create_project", **args)
            self.assertEqual(retry["pipeline"]["id"], project["pipeline"]["id"])
            self.assertEqual(retry["pipeline"]["run_id"], project["pipeline"]["run_id"])
        self.assertEqual(self.capture.call_count, 1)

    async def test_single_link_task_captures_and_starts_only_requested_stage(self):
        # 仅替换网络下载与付费执行，ZIP 签收、来源推断、独立运行调度和重试均走实际入口。
        package = self.root / "原版.zip"
        package.write_bytes(archive_bytes())
        digest = hashlib.sha256(package.read_bytes()).hexdigest()

        def capture(root, owner, url):
            upload = project_imports.import_registered_zip(root, owner, "fixture.zip", package, digest)
            origin = {"source_url": url, "archive_sha256": digest, "filename": "fixture.zip",
                      "project_root": "demo", "version": "1", "title": "测试游戏", "package_kind": "web-release"}
            return ({"upload_id": upload["upload_id"], "project_root": "demo"}, origin), ""

        self.capture.side_effect = capture
        async with self.client() as client:
            # 分别覆盖正文链接与显式 source_url；重复调用只允许找回已有工程和运行。
            for stage, prompt in (("art", "给这个游戏换皮"), ("code", "加两个关卡")):
                with self.subTest(stage=stage):
                    args = {"name": prompt, "request_id": "single-" + stage, "brief": prompt}
                    if stage == "art":
                        args["brief"] += " " + self.url
                    else:
                        args["source_url"] = self.url
                    created = await self.call(client, "create_project", **args)
                    retry = await self.call(client, "create_project", **args)
                    self.assertEqual(created["source_import"]["origin"]["source_url"], self.url)
                    self.assertIsNone(created["pipeline"])
                    self.assertIsNone(created["production_plan"])
                    self.assertTrue(all(not item["run_id"] for item in created["stages"]))
                    self.assertEqual(retry["id"], created["id"])
                    run, = engine.project_runs(created["id"])
                    self.assertEqual((run["execution_mode"], run["stage"]), ("standalone", stage))
                    for response in (created, retry):
                        self.assertEqual(response["standalone_run"]["id"], run["id"])
                        self.assertEqual(response["standalone_run"]["stage"], stage)
        self.assertEqual(self.capture.call_count, 2)

    async def test_capture_only_background_import_never_starts_production(self):
        # 模拟慢速取包，断开和重复查询都只接续一次工程签收，不得创建阶段或生产计划。
        self.url = self.owned
        release = threading.Event()

        def capture(root, owner, url):
            release.wait(timeout=5)
            self.register()
            result, origin = game_sources.resolve_registered_source(root, owner, url)
            origin["capture"] = {"method": "capture", "level_asset_count": 1}
            return (result, origin), ""

        self.capture.side_effect = capture
        args = dict(name="仅导入", brief={"idea": f"请 capture {self.url}", "scope": "不启动生产，不发布"},
                    request_id="capture-only")
        with patch.object(LinkPipelineRequests, "reply_timeout", .05), patch.object(engine, "run_control") as dispatch:
            async with self.client() as client:
                try:
                    pending = await self.call(client, "create_project", **args)
                    self.assertEqual((pending["status"], pending["started"]), ("acquiring_source", False))
                    self.assertIn("不启动生产", pending["message"])
                    self.assertEqual(await self.call(client, "create_project", **args), pending)
                finally:
                    release.set()
            async with self.client() as client:
                for _ in range(50):
                    project = await self.call(client, "create_project", **args)
                    if project.get("id"):
                        break
                self.assertEqual(project["source_import"]["origin"]["capture"]["level_asset_count"], 1)
                self.assertIsNone(project["pipeline"])
                self.assertIsNone(project["production_plan"])
                self.assertNotIn("standalone_run", project)
                self.assertFalse(engine.project_runs(project["id"]))
                self.assertEqual((await self.call(client, "create_project", **args))["id"], project["id"])
                self.assertEqual(self.capture.call_count, 1)
                dispatch.assert_not_called()

    async def test_capture_only_does_not_trigger_recovery(self):
        # 依赖宿主的运行包仍交给原提交方。即使重复提交，也不启动恢复或四阶段。
        self.capture.return_value = None, auto_source.RecoveryRequired("a" * 32, "b" * 64, "host_bound", "proof")
        args = dict(name="取运行包", brief="导入运行包", request_id="capture-host", source_url=self.owned)
        with patch("app.services.workflow.projects.recover_uploaded") as recover:
            async with self.client() as client:
                waiting = await self.call(client, "create_project", **args)
                self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
                self.assertEqual(waiting["runtime_package"]["sha256"], "b" * 64)
                self.assertIn("未启动恢复", waiting["message"])
                self.assertEqual(await self.call(client, "create_project", **args), waiting)
            self.assertEqual(self.capture.call_count, 1)
            recover.assert_not_called()

    async def test_capture_requires_direct_instruction_without_plan(self):
        for prompt in ("仅获取原包，不启动生产，不发布", "请导入运行包", "取包", "请 capture", "用 MCP capture 这个链接",
                       "仅获取原包，后续再换皮", "只 capture，以后加两关", "下载这个游戏的包"):
            with self.subTest(prompt=prompt):
                self.assertTrue(game_sources.requests_capture(prompt))
                self.assertIsNone(game_sources.link_work(prompt))
                self.assertEqual(game_sources.infer_brief_source(self.root, f"{prompt} {self.owned}"), (self.owned, None))
        plan = {"auto_publish": False, "stages": {name: {"prompt": "真实阶段", "skill_mode": "manual", "skill_paths": []}
                                                  for name, _ in engine.STAGES}}
        async with self.client() as client:
            for index, prompt in enumerate(("仅创建草稿，稍后获取原包", "参考这个链接，获取原包", "能否获取原包",
                                            "先别导入运行包", "不要 capture", "只评估取包成本", "如何 capture？",
                                            "don't capture", "先确认再取包", "只建项目，后续再取包", "给这个网页做个说明")):
                with self.subTest(prompt=prompt):
                    pending = await self.call(client, "create_project", name="待补源", brief=prompt,
                                              request_id=f"no-capture-{index}", source_url=self.owned)
                    self.assertEqual(pending["status"], "awaiting_source")
            planned = await self.call(client, "create_project", name="已有计划", brief="获取原包",
                                      request_id="planned-import", source_url=self.owned, production_plan=plan)
            self.assertEqual(planned["status"], "awaiting_source")
            # 未授权页面只查登记包，不能把纯取包请求当成一个改版任务。
            external = dict(name="仅取登记包", brief="获取原包", request_id="register-only", source_url=self.url)
            self.assertEqual((await self.call(client, "create_project", **external))["status"], "awaiting_source")
            self.register()
            imported = await self.call(client, "create_project", **external)
            self.assertEqual(imported["source_import"]["origin"]["source_url"], self.url)
            self.assertFalse(engine.project_runs(imported["id"]))
            self.capture.assert_not_called()

    async def test_bare_owned_link_captures_without_production(self):
        # 仅自有目录可默认取包，显式来源和纯文本链接都不允许自动开始生产。
        async with self.client() as client:
            for i, params in enumerate(({"brief": self.owned}, {"source_url": self.owned},
                                        {"brief": f"[{self.owned}]({self.owned})"})):
                result = await self.call(client, "create_project", request_id=f"bare-{i}", name="裸链接", **params)
                self.assertEqual(result["status"], "awaiting_source")
                self.assertFalse(result["started"])
                self.assertEqual(self.capture.call_count, i + 1)
            for i, brief in enumerate((self.url, f"参考一下 {self.owned}", f"{self.owned} {self.url}",
                                       {"idea": self.owned, "notes": "等我确认"})):
                await self.call(client, "create_project", request_id=f"query-{i}", name="用途待定", brief=brief)
            self.assertEqual(self.capture.call_count, 3)

    async def test_same_owned_request_can_resume_after_the_site_repairs_a_model(self):
        # 首次仅有待补件回执，原站修复后可重新采集；重复提交已成功的请求不重复取包。
        def capture(root, owner, url):
            if self.capture.call_count == 1:
                return None, "缺少 maps/ridge.glb"
            self.url = self.owned
            self.register()
            spec, origin = game_sources.resolve_registered_source(root, owner, url)
            origin["capture"] = {"method": "capture", "platform": "owned"}
            return (spec, origin), ""

        self.capture.side_effect = capture
        args = {"name": "恢复缺件", "request_id": "retry-model", "brief": self.owned}
        async with self.client() as client:
            first = await self.call(client, "create_project", **args)
            self.assertEqual(first["status"], "awaiting_source")
            self.assertIn("maps/ridge.glb", first["message"])
            project = await self.call(client, "create_project", **args)
            self.assertIn("captured_package", project)
            self.assertIsNone(project["pipeline"])
            self.assertEqual((await self.call(client, "create_project", **args))["id"], project["id"])
            self.assertFalse(engine.project_runs(project["id"]))
            self.assertEqual(self.capture.call_count, 2)

    async def test_owned_link_keeps_requested_work(self):
        # 正文短链接和显式来源均能命中自有入口，明确改版必须继续按原有阶段执行。
        self.url = self.owned
        short = self.url.removesuffix("index.html")
        async with self.client() as client:
            pending = await self.call(client, "create_project", name="仅导入", brief=f"请获取原包 {short}",
                                      request_id="direct-zh")
            self.assertEqual(pending["status"], "awaiting_source")
            self.capture.assert_called_once_with(engine.ROOT, "mcp:admin", short)
            self.register()
            for i, prompt in enumerate(("用 MCP 给这个游戏换皮", "先获取原包，然后给这个游戏换皮")):
                project = await self.call(client, "create_project", name="自有改版", brief=f"{prompt} {self.url}",
                                          request_id=f"owned-art-{i}")
                self.assertEqual(project["standalone_run"]["stage"], "art")

    async def test_link_pipeline_intent_boundaries(self):
        for request in ("给这个游戏换皮、加两关并测试", "给这个游戏换皮、加两关", "做玩法实现和换皮", "换皮并实现新的玩法",
                        "给这个游戏换皮，增加两个关卡并测试改动后能否运行，保留计分逻辑，其他代码不要改。",
                        "对该游戏换皮，新增一个关卡，验证改动后游戏是否能运行，不自动发布",
                        "使用 MCP 对这个游戏换皮成深海珊瑚主题，增加从主页可进入的 Coral Cove 珊瑚挑战关，测试改动后能否正常运行"):
            with self.subTest(request=request):
                self.assertTrue(game_sources.requests_link_pipeline(request))
        for request in ("单独换皮", "给这个游戏换皮、加关卡，不要测试", "参考这款游戏制作新游戏，换皮、加关卡并测试",
                        "换皮、加关卡并测试，先不要实施", "这个游戏换皮、加关卡和测试需要多少人天？",
                        "评估游戏换皮、加关卡并测试的成本", "只需检查换皮和新增关卡的测试是否通过",
                        "给游戏换皮，改关卡和测试，只写一份方案",
                        "如果想换皮、加关卡并测试，该怎么做？", "换皮、改玩法并测试，等我确认才启动"):
            with self.subTest(request=request):
                self.assertFalse(game_sources.requests_link_pipeline(request))

    async def test_registered_level_gap_waits_until_corrected_on_same_request(self):
        args = {"name": "选关", "brief": "取得原包", "request_id": "map-gap", "source_url": self.url}
        files = {"demo/index.html": "<script>const level='levels/two.json'</script>"}
        self.register(files)
        async with self.client() as client:
            waiting = await self.call(client, "create_project", **args)
            self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
            self.assertIn("levels/two.json", waiting["message"])
            self.capture.assert_not_called()
            self.register({**files, "demo/levels/two.json": "{}"})
            created = await self.call(client, "create_project", **args)
            self.assertEqual(created["source_import"]["project_root"], "demo")

    async def test_mcp_wait_register_retry_and_frozen_baseline(self):
        args = {"name": "游戏改版", "brief": "给这个游戏换皮，改关卡，分别试玩", "request_id": "original",
                "source_url": "https://zh.y8.com/games/fixture/?utm_medium=test#play"}
        before = set((engine.STORE / "projects").glob("*.json"))
        workspaces = set((self.root / "games").iterdir())
        async with self.client() as client:
            tools = {tool.name: tool for tool in await client.list_tools()}
            self.assertEqual(len(tools), 21)
            self.assertIn("source_url", tools["create_project"].input_schema["properties"])
            waiting = await self.call(client, "create_project", **args)
            self.assertEqual((waiting["status"], waiting["started"], waiting["source_url"]),
                             ("awaiting_source", False, self.url))
            self.assertEqual(waiting["brief"], args["brief"])
            self.assertEqual(await self.call(client, "create_project", **args), waiting)
            self.assertEqual(set((engine.STORE / "projects").glob("*.json")), before)
            self.assertEqual(set((self.root / "games").iterdir()), workspaces)
            pending, = (engine.STORE / "awaiting_sources").glob("*.json")
            self.assertEqual(json.loads(pending.read_bytes())["request"]["brief"], args["brief"])
            changed = await client.call_tool("create_project", {**args, "brief": "另一个任务"}, raise_on_error=False)
            self.assertTrue(changed.is_error)

            _, _, source = self.register()
            created, concurrent = await asyncio.gather(self.call(client, "create_project", **args),
                                                       self.call(client, "create_project", **args))
            self.assertEqual((created["id"], created["source_import"]["upload_id"]),
                             (concurrent["id"], concurrent["source_import"]["upload_id"]))
            self.assertEqual(created["source_import"]["origin"], source)
            self.assertFalse(pending.exists())
            project = engine.load("projects", created["id"])
            self.assertEqual(project["brief"], args["brief"])
            original = self.root / project["workspace"] / "index.html"
            self.assertEqual(original.read_text(), "<html><h1>原游戏</h1></html>")
            private = project_imports.storage(self.root)
            baseline = json.loads((private / "baselines" / f"{project['id']}.json").read_bytes())
            self.assertEqual(baseline["files"]["index.html"], hashlib.sha256(original.read_bytes()).hexdigest())
            self.assertEqual(baseline["source_import"]["origin"], source)

            # 后续更新来源时，新请求采用新版本，老请求依然拿到原来项目的同一份基线。
            record, _, updated = self.register({"demo/index.html": "<html><h1>新版</h1></html>"})
            try_again = await self.call(client, "create_project", **{**args, "source_url": self.url})
            self.assertEqual((try_again["id"], try_again["source_import"]["sha256"]),
                             (created["id"], source["archive_sha256"]))
            newer = await self.call(client, "create_project", **{**args, "request_id": "new-version"})
            self.assertEqual(newer["source_import"]["sha256"], updated["archive_sha256"])
            record.unlink()
            self.assertEqual((await self.call(client, "create_project", **args))["id"], created["id"])

        async with self.client(self.restricted_token) as limited:
            denied = await limited.call_tool("create_project", args, raise_on_error=False)
            self.assertTrue(denied.is_error)
            denied = await limited.call_tool("inspect_project_import", {"upload_id": created["source_import"]["upload_id"]},
                                             raise_on_error=False)
            self.assertTrue(denied.is_error)

    async def test_rest_wait_then_import_uses_web_identity(self):
        app = FastAPI()
        app.include_router(router, prefix="/api")

        @app.middleware("http")
        async def identity(request, next_handler):
            request.state.user = {"username": request.headers.get("x-test-user", "alice")}
            return await next_handler(request)

        args = {"name": "网页来源", "brief": "对原游戏换皮", "source_url": self.url}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            selection = await client.post("/api/workflow/projects", json={"name": "选择原包", "brief": self.url})
            self.assertEqual(selection.status_code, 202)
            selected_id = selection.json()["request_id"]
            selected = submission_status.lookup_submission(selected_id, "source", "web:alice")
            self.assertEqual(selected["status"], "needs_source_selection")
            waiting = await client.post("/api/workflow/projects", json=args)
            self.assertEqual(waiting.status_code, 202)
            args["request_id"] = waiting.json()["request_id"]
            self.assertTrue(args["request_id"])
            self.assertEqual(submission_status.lookup_submission(args["request_id"], "source", "web:alice")["status"],
                             "awaiting_source")
            with self.assertRaises(FileNotFoundError):
                submission_status.lookup_submission(args["request_id"], "source", "web:bob")
            self.register()
            response = await client.post("/api/workflow/projects", json=args)
            self.assertEqual(response.status_code, 201, response.text)
            tracked = submission_status.lookup_submission(args["request_id"], "source", "web:alice")
            self.assertEqual((tracked["status"], tracked["project_id"]), ("submitted", response.json()["id"]))
            upload = response.json()["source_import"]["upload_id"]
            view = await client.get(f"/api/workflow/project-imports/{upload}")
            self.assertEqual(view.json()["engine"], "static-web")
            denied = await client.get(f"/api/workflow/project-imports/{upload}", headers={"x-test-user": "bob"})
            self.assertEqual(denied.status_code, 403)
            other = await client.post("/api/workflow/projects", json=args, headers={"x-test-user": "bob"})
            self.assertEqual(other.status_code, 201)
            self.assertNotEqual(other.json()["source_import"]["upload_id"], upload)
            # 网页仅把地址写在原话中也须用登录身份签收工程，可在该用户的导入查询读取。
            only_brief = {"name": "原话导入", "brief": f"帮我获取这个游戏的工程 {self.url}。", "request_id": "sentence"}
            inferred = await client.post("/api/workflow/projects", json=only_brief)
            self.assertEqual(inferred.status_code, 201, inferred.text)
            self.assertEqual(inferred.json()["source_import"]["upload_id"], upload)
            legacy_args = {**only_brief, "request_id": "old-web-sentence"}
            with patch.object(game_sources, "infer_brief_source", return_value=(None, None)):
                legacy = await client.post("/api/workflow/projects", json=legacy_args)
            self.assertEqual(legacy.status_code, 201, legacy.text)
            self.assertIsNone(legacy.json().get("source_import"))
            replayed = await client.post("/api/workflow/projects", json=legacy_args)
            self.assertEqual(replayed.json()["id"], legacy.json()["id"])

    async def test_plain_and_markdown_briefs_with_old_receipt_replay(self):
        record, _, _ = self.register()
        sentence = f"对这个游戏换皮、改关卡并测试 {self.url}。"
        markdown = f"给这个游戏换皮、改关卡并测试：[看这里]({self.url})。"
        async with self.client() as client:
            # 旧版相同原话已经建立的普通项目，升级后重放仍返回历史 ID。
            old_args = {"name": "旧项目", "request_id": "before-url-support", "brief": sentence}
            with patch.object(game_sources, "infer_brief_source", return_value=(None, None)):
                legacy = await self.call(client, "create_project", **old_args)
            self.assertIsNone(legacy["source_import"])
            self.assertEqual((await self.call(client, "create_project", **old_args))["id"], legacy["id"])
            for index, value in enumerate([sentence, {"idea": markdown, "scope": "保留内容"},
                                           f"获取 [{self.url}]({self.url}) 的工程"]):
                args = {"name": "直接给原话", "request_id": f"sentence-{index}", "brief": value}
                created = await self.call(client, "create_project", **args)
                self.assertEqual(created["source_import"]["origin"]["source_url"], self.url)
                self.assertEqual(engine.load("projects", created["id"])["brief"], value)
                self.assertEqual((await self.call(client, "create_project", **args))["id"], created["id"])
            record.unlink()
            missing = await self.call(client, "create_project", request_id="not-registered", name="待补", brief=sentence)
            self.assertEqual((missing["status"], missing["source_url"]), ("awaiting_source", self.url))
            count = len(list((engine.STORE / "projects").glob("*.json")))
            for index, value in enumerate((self.url, f"测试一下 {self.url}",
                                           f"对这个游戏换皮 {self.url}，https://www.y8.com/games/other",
                                           f"参考该链接做新游戏，同时对这个游戏换皮：{self.url}",
                                           f"分析这个游戏的换皮成本，{self.url}",
                                           f"不要给这个游戏换皮，{self.url}")):
                with self.subTest(value=value):
                    result = await self.call(client, "create_project", request_id=f"unclear-{index}",
                                             name="确认用途", brief=value)
                    self.assertEqual(result["status"], "needs_source_selection")
                    self.assertFalse(result["started"])
            self.assertEqual(len(list((engine.STORE / "projects").glob("*.json"))), count)
            explicit = await self.call(client, "create_project", name="指定链接优先", request_id="priority",
                                       brief=sentence, source_url="https://other.example/game")
            self.assertEqual(explicit["source_url"], "https://other.example/game")

    async def test_registry_integrity_and_quota(self):
        record, archive, source = self.register()
        other = archive.with_name("outside.zip")
        archive.rename(other)
        archive.symlink_to(other)
        with self.assertRaisesRegex(ValueError, "符号链接"):
            game_sources.resolve_registered_source(self.root, "mcp:owner", self.url)
        archive.unlink()
        archive.write_bytes(b"unrelated")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            game_sources.resolve_registered_source(self.root, "mcp:owner", self.url)
        archive.write_bytes(other.read_bytes())
        for changes in ({"source_url": "https://elsewhere.example/"}, {"archive_path": "../outside.zip"},
                        {"filename": "../outside.zip"}, {"project_root": "../outside"}):
            with self.subTest(changes=changes):
                record.write_text(json.dumps({**source, **changes}))
                with self.assertRaises(ValueError):
                    game_sources.resolve_registered_source(self.root, "mcp:owner", self.url)
        record.write_text(json.dumps(source))
        with patch.object(upload_quota, "MAX_CLIENT_BYTES", archive.stat().st_size):
            first, _ = game_sources.resolve_registered_source(self.root, "mcp:owner", self.url)
            second, _ = game_sources.resolve_registered_source(self.root, "mcp:owner", self.url)
            self.assertEqual(first, second)
            self.register({"demo/index.html": "<canvas></canvas>"})
            with self.assertRaisesRegex(ValueError, "剩余 0 字节"):
                game_sources.resolve_registered_source(self.root, "mcp:owner", self.url)

    async def test_reference_intent_and_url_identity(self):
        self.register()
        async with self.client() as client:
            project = await self.call(client, "create_project", name="参考再创作", request_id="reference",
                                      brief=f"参考 {self.url} 做一款新游戏，自己的版本要换皮")
            self.assertIsNone(project["source_import"])
        self.assertEqual(game_sources.normalize_game_url("https://EXAMPLE.org:443/game?v=2#start"),
                         "https://example.org/game?v=2")
        self.assertEqual(game_sources.normalize_game_url("https://play.y8.com/games/fixture?r=2"),
                         "https://play.y8.com/games/fixture?r=2")
        for url in ("http://y8.com/games/fixture", "file:///tmp/example", "https://user:secret@www.y8.com/game",
                    "https://test.invalid:bad/game"):
            with self.assertRaises(ValueError):
                game_sources.normalize_game_url(url)
