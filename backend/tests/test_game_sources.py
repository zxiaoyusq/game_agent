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
from tests.game_task_helpers import route_to, submit_and_wait, wait_for_dispatch
from app.services.workflow import auto_source, engine, game_sources, project_imports, task_intake, upload_quota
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
        """提交立刻返回，断开 MCP 连接不取消后台取包，也不创建同一任务的第二个运行。"""
        release = threading.Event()

        def capture(root, owner, url):
            release.wait(timeout=5)
            self.register()
            return game_sources.resolve_registered_source(root, owner, url), "已验证原包"

        self.capture.side_effect = capture
        args = {"name": "海底改版", "request_id": "linked-remake",
                "prompt": f"使用MCP对这个游戏进行换皮，然后丰富一下关卡玩法。 {self.url}"}
        with route_to("code", art_request="换皮", source_use="project"):
            try:
                async with self.client() as client:
                    pending = await self.call(client, "submit_task", **args)
                    self.assertIn(pending["status"], {"queued", "running"})
                    same = await self.call(client, "submit_task", **args)
                    self.assertEqual(pending["task_id"], same["task_id"])
            finally:
                release.set()
            async with self.client() as client:
                task = await wait_for_dispatch(self, client, pending)
                self.assertTrue(task.get("run_id"), task)
                retry = await self.call(client, "submit_task", **args)
                self.assertEqual(task["run_id"], retry["run_id"])
        self.capture.assert_called_once()
        run = engine.load("runs", task["run_id"])
        self.assertEqual(run["stage"], "code")
        self.assertTrue(run["include_art"])
        self.assertEqual(run["prompt"], args["prompt"])
        self.assertEqual(len(engine.project_runs(task["project_id"])), 1)

    async def test_single_link_task_captures_and_starts_only_requested_stage(self):
        self.register()
        async with self.client() as client:
            for stage in ("prototype", "art", "test", "code"):
                with self.subTest(stage=stage):
                    task = await submit_and_wait(self, client, target=stage, source_url=self.url,
                                                 prompt="只按指定范围执行", request_id=f"task-{stage}")
                    self.assertTrue(task.get("run_id"), task)
                    project = engine.get_project(task["project_id"])
                    self.assertFalse(project.get("pipeline"))
                    self.assertEqual(engine.load("runs", task["run_id"])["stage"], stage)
                    self.assertEqual(len(engine.project_runs(project["id"])), 1)
        self.capture.assert_not_called()

    async def test_capture_only_background_import_never_starts_production(self):
        self.register()
        with patch.object(engine, "start_worker") as dispatch:
            async with self.client() as client:
                args = dict(request_id="capture-only", source_url=self.url, prepare_only=True,
                            prompt="仅取包，不启动制作")
                task = await submit_and_wait(self, client, **args)
                self.assertEqual(task["status"], "completed", task)
                self.assertFalse(task["started"])
                self.assertEqual(task["phase"], "prepared")
                self.assertFalse(engine.project_runs(task["project_id"]))
                self.assertEqual((await self.call(client, "submit_task", **args))["project_id"], task["project_id"])
                dispatch.assert_not_called()

    async def test_capture_only_does_not_trigger_recovery(self):
        self.capture.return_value = None, auto_source.RecoveryRequired("a" * 32, "b" * 64, "host_bound", "proof")
        with patch("app.services.workflow.projects.recover_uploaded") as recover:
            async with self.client() as client:
                waiting = await submit_and_wait(self, client, name="取运行包", prompt="导入运行包",
                                                request_id="capture-host", source_url=self.owned, prepare_only=True)
            self.assertEqual(waiting["status"], "awaiting_source", waiting)
            recover.assert_not_called()

    async def test_offline_request_never_contacts_a_site(self):
        async with self.client() as client:
            for i, url in enumerate((self.url, self.owned, "https://poki.com/zh/g/fixture")):
                task = await submit_and_wait(self, client, prepare_only=True, source_url=url,
                                             request_id=f"offline-{i}", prompt="严禁联网，只查登记")
                self.assertEqual(task["status"], "awaiting_source", task)
            self.capture.assert_not_called()
            self.listing.assert_not_called()

    async def test_bare_owned_link_captures_without_production(self):
        async with self.client() as client:
            for index, prompt in enumerate((self.owned, f"[{self.owned}]({self.owned})")):
                task = await submit_and_wait(self, client, prompt=prompt, request_id=f"bare-{index}")
                self.assertEqual(task["stage"], "prepare_only", task)
                self.assertEqual(task["status"], "awaiting_source", task)
            self.assertEqual(self.capture.call_count, 2)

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
        args = {"name": "恢复缺件", "request_id": "retry-model", "prompt": self.owned}
        async with self.client() as client:
            first = await submit_and_wait(self, client, **args)
            self.assertEqual(first["status"], "awaiting_source", first)
            self.assertIn("maps/ridge.glb", first["message"])
            project = await submit_and_wait(self, client, **args)
            self.assertEqual(project["status"], "completed", project)
            self.assertEqual(project["task_id"], first["task_id"])
            self.assertEqual((await self.call(client, "submit_task", **args))["project_id"], project["project_id"])
            self.assertFalse(engine.project_runs(project["project_id"]))
            self.assertEqual(self.capture.call_count, 2)

    async def test_registered_level_gap_waits_until_corrected_on_same_request(self):
        args = dict(name="选关", prompt="取得原包", request_id="map-gap", source_url=self.url, prepare_only=True)
        files = {"demo/index.html": "<script>const level='levels/two.json'</script>"}
        self.register(files)
        async with self.client() as client:
            waiting = await submit_and_wait(self, client, **args)
            self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
            self.assertIn("levels/two.json", waiting["message"])
            self.capture.assert_not_called()
            self.register({**files, "demo/levels/two.json": "{}"})
            created = await submit_and_wait(self, client, **args)
            self.assertEqual(engine.get_project(created["project_id"])["source_import"]["project_root"], "demo")

    async def test_mcp_wait_register_retry_and_frozen_baseline(self):
        args = {"name": "游戏改版", "prompt": "给这个游戏换皮，改关卡，分别试玩", "request_id": "original",
                "source_url": "https://zh.y8.com/games/fixture/?utm_medium=test#play"}
        before = len(engine.list_projects())
        workspaces = set((self.root / "games").iterdir())
        async with self.client() as client:
            tools = {tool.name: tool for tool in await client.list_tools()}
            self.assertIn("source_url", tools["submit_task"].input_schema["properties"])
            self.assertFalse({"create_project", "start_pipeline", "start_standalone_task"}.intersection(tools))
            waiting = await submit_and_wait(self, client, **args)
            self.assertEqual((waiting["status"], waiting["started"]), ("awaiting_source", False))
            self.assertEqual(len(engine.list_projects()), before)
            self.assertEqual(set((self.root / "games").iterdir()), workspaces)
            changed = await client.call_tool("submit_task", {**args, "prompt": "另一个任务"}, raise_on_error=False)
            self.assertTrue(changed.is_error)

            _, _, source = self.register()
            requests = [self.call(client, "submit_task", **args) for _ in range(2)]
            created, concurrent = await asyncio.gather(*requests)
            self.assertEqual(created["task_id"], concurrent["task_id"])
            created = await wait_for_dispatch(self, client, created)
            self.assertTrue(created.get("run_id"), created)
            self.assertEqual(len(engine.list_projects()), before + 1)
            project = engine.load("projects", created["project_id"])
            self.assertEqual(project["brief"], args["prompt"])
            self.assertEqual(project["source_import"]["origin"], source)
            original = self.root / project["workspace"] / "index.html"
            self.assertEqual(original.read_text(), "<html><h1>原游戏</h1></html>")
            private = project_imports.storage(self.root)
            baseline = json.loads((private / "baselines" / f"{project['id']}.json").read_bytes())
            self.assertEqual(baseline["files"]["index.html"], hashlib.sha256(original.read_bytes()).hexdigest())
            self.assertEqual(baseline["source_import"]["origin"], source)

            # 后续更新来源时，新请求采用新版本，老请求依然拿到原来项目的同一份基线。
            record, _, updated = self.register({"demo/index.html": "<html><h1>新版</h1></html>"})
            retry = await self.call(client, "submit_task", **args)
            self.assertEqual(retry["run_id"], created["run_id"])
            newer = await submit_and_wait(self, client, **{**args, "request_id": "new-version"})
            updated_project = engine.get_project(newer["project_id"])
            self.assertEqual(updated_project["source_import"]["sha256"], updated["archive_sha256"])
            record.unlink()
            self.assertEqual((await self.call(client, "submit_task", **args))["project_id"], project["id"])

        async with self.client(self.restricted_token) as limited:
            self.assertTrue((await limited.call_tool("submit_task", args, raise_on_error=False)).is_error)
            denied = await limited.call_tool("inspect_project_import", {"upload_id": project["source_import"]["upload_id"]},
                                             raise_on_error=False)
            self.assertTrue(denied.is_error)

    async def test_rest_wait_then_import_uses_web_identity(self):
        app = FastAPI()
        app.include_router(router, prefix="/api")
        app.state.task_intake = task_intake.TaskIntake()
        self.addAsyncCleanup(app.state.task_intake.shutdown)

        @app.middleware("http")
        async def identity(request, next_handler):
            request.state.user = {"username": request.headers.get("x-test-user", "alice")}
            return await next_handler(request)

        args = dict(name="网页来源", prompt="取得游戏原包", source_url=self.url, request_id="web", prepare_only=True)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            async def submit():
                response = await client.post("/api/workflow/tasks", json=args)
                self.assertEqual(response.status_code, 202, response.text)
                data = response.json()
                async with asyncio.timeout(8):
                    while data["status"] in {"queued", "running"}:
                        await asyncio.sleep(.02)
                        data = (await client.get("/api/workflow/tasks/" + data["task_id"])).json()
                return data

            waiting = await submit()
            self.assertEqual(waiting["status"], "awaiting_source")
            self.register()
            current = await submit()
            self.assertEqual(waiting["task_id"], current["task_id"])
            upload = engine.get_project(current["project_id"])["source_import"]["upload_id"]
            view = await client.get(f"/api/workflow/project-imports/{upload}")
            self.assertEqual(view.status_code, 200)
            denied = await client.get(f"/api/workflow/project-imports/{upload}", headers={"x-test-user": "bob"})
            self.assertNotEqual(denied.status_code, 200)

    async def test_plain_and_markdown_prompts_do_not_lose_the_link(self):
        self.register()
        async with self.client() as client:
            for index, text in enumerate((f"对这个游戏换皮、改关卡并测试 {self.url}。",
                                          f"给这个游戏换皮、改关卡并测试：[看这里]({self.url})。")):
                task = await submit_and_wait(self, client, prompt=text, request_id=f"sentence-{index}",
                                             intent={"source_use": "project"})
                self.assertTrue(task.get("run_id"), task)
                self.assertEqual(engine.get_project(task["project_id"])["source_import"]["origin"]["source_url"], self.url)
                self.assertEqual(engine.load("runs", task["run_id"])["prompt"], text)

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
            task = await submit_and_wait(self, client, name="参考再创作", request_id="reference", intent={"source_use": "reference"},
                                         prompt=f"参考 {self.url} 做一款新游戏，自己的版本要换皮")
            self.assertFalse(engine.get_project(task["project_id"]).get("source_import"))
        self.assertEqual(game_sources.normalize_game_url("https://EXAMPLE.org:443/game?v=2#start"),
                         "https://example.org/game?v=2")
        self.assertEqual(game_sources.normalize_game_url("https://play.y8.com/games/fixture?r=2"),
                         "https://play.y8.com/games/fixture?r=2")
        for url in ("http://y8.com/games/fixture", "file:///tmp/example", "https://user:secret@www.y8.com/game",
                    "https://test.invalid:bad/game"):
            with self.assertRaises(ValueError):
                game_sources.normalize_game_url(url)
