"""用临时 ZIP 和本地 MCP 验证 Three.js 重构的分流、阶段范围及交付门禁。"""

import asyncio
import hashlib
import json
import unittest
from unittest.mock import patch

from app.services.workflow import engine, game_sources, model_runtime, project_imports, run_requests, validation
from app.services.workflow.verification_policy import required_validations
from tests import test_game_sources
from tests.test_project_imports import archive_bytes, chunks


class ThreePipelineTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_game_sources.GameSourceTests.asyncSetUp
    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    register = test_game_sources.GameSourceTests.register
    url = "https://poki.com/zh/g/three-fixture"

    brief = "基于上传工程开发，独立重构，东南亚换皮、改名和更换 Logo 并测试"
    files = {
        "index.html": '<title>Demo</title><script src="https://ads.example.invalid/adsdk.js"></script>'
                      '<script type="module" src="./app.js"></script>',
        "app.js": "import { Scene, WebGLRenderer } from 'three'; const scene = new Scene();",
    }

    async def upload(self, *, files=None):
        return await project_imports.upload_project(
            self.root, "mcp:admin", "demo.zip", "three-upload", chunks(archive_bytes(files or self.files)))

    def arguments(self, upload, request_id, *, brief=None):
        return dict(name="三维网页测试", request_id=request_id, brief=brief or self.brief,
                    model_provider="api-key", model_id="gpt-6.2-sol", source_import={"upload_id": upload["upload_id"]})

    def assert_ordinary(self, project):
        self.assertIsNone(project["pipeline"])
        self.assertIsNone(project["production_plan"])
        self.assertNotIn("three_recovery", project["source_import"].get("origin") or {})
        self.assertFalse(engine.project_runs(project["id"]))

    def test_only_current_browser_failure_skips_duplicate_test(self):
        """有同版双端实操失败回执时直接限次返修，旧失败、换版和工具故障不可触发。"""
        from app.services.workflow import pipeline

        def receipt(command, code):
            return {"type": "validation_completed", "data": {"command": command, "attempt": 1,
                    "exit_code": code, "source_before": "a", "source_after": "a"}}

        smoke = receipt("import:check", 1)
        smoke["data"].update(browser_exit_code=1, project_check_exit_code=0, output="desktop 简测失败，目标未出现")
        run = dict(id="r", stage="test", three_recovery={"brand": {"name": True}}, link_pipeline=True,
                   pipeline_id="p", run_only=True, events=[receipt("import:build", 0), smoke])
        self.assertTrue(pipeline._three_smoke_failed(run))
        self.assertFalse(pipeline._three_smoke_failed({**run, "attempt": 2}))
        self.assertFalse(pipeline._three_smoke_failed({**run, "three_recovery": None}))
        project = {"id": "demo", "pipeline": {"id": "p", "repair_cycles": 1}}
        with patch.object(engine, "load", return_value=project), patch.object(engine, "resume_run") as resume:
            self.assertIsNone(pipeline._retry_or_repair(project, "test", run))
            resume.assert_not_called()
        with patch.dict(smoke["data"], {"source_after": "b"}):
            self.assertFalse(pipeline._three_smoke_failed(run))
        with patch.dict(smoke["data"], {"output": "浏览器未启动"}):
            self.assertFalse(pipeline._three_smoke_failed(run))

    async def test_upload_prepares_draft_and_only_start_pipeline_dispatches(self):
        # 执行器由临时 MCP 夹具挂起，建项、权限、去重、调度和输入冻结都经过真实逻辑。
        upload = await self.upload()
        args = self.arguments(upload, "three-draft")
        async with self.client() as client:
            with patch.object(model_runtime, "create_api_model") as model:
                draft = await self.call(client, "create_project", **args)
                repeated = await self.call(client, "create_project", **args)
                self.assertEqual(repeated["id"], draft["id"])
                self.assertEqual(draft["pipeline"]["status"], "draft")
                self.assertFalse(engine.project_runs(draft["id"]))
                model.assert_not_called()
            self.assertEqual([s["id"] for s in draft["stages"]], ["prototype", "art", "code", "test"])
            self.assertNotIn("standalone_run", draft)
            self.assertTrue(engine.load("projects", draft["id"])["link_pipeline"])
            plan = draft["production_plan"]
            self.assertEqual(plan["template_id"], "three-web-recovery")
            self.assertFalse(plan["auto_publish"])
            source = draft["source_import"]
            self.assertEqual(source["sha256"], upload["sha256"])
            self.assertEqual(source["origin"]["method"], "user_upload")
            frozen = source["origin"]["three_recovery"]
            self.assertEqual(frozen["brand"], {"name": True, "logo": True, "reskin": True})

            start = dict(project_id=draft["id"], request_id="three-start")
            await self.call(client, "start_pipeline", **start)
            await self.call(client, "start_pipeline", **start)
            for _ in range(100):
                if engine.project_runs(draft["id"]):
                    break
                await asyncio.sleep(.02)
            prototype, = engine.project_runs(draft["id"])
            self.assertEqual(prototype["stage"], "prototype")
            self.assertEqual(prototype["pipeline_id"], draft["pipeline"]["id"])
            self.assertEqual(prototype["three_recovery"], frozen)
            self.assertEqual((prototype["provider"], prototype["model"]), ("api-key", "gpt-6.2-sol"))
        self.capture.assert_not_called()

    async def test_restrictions_and_single_image_stay_out_of_recovery(self):
        upload = await self.upload()
        async with self.client() as client:
            for i, text in enumerate(("换皮、改名，但不要重构", "能否独立重构并换皮？只评估可行性，先不执行",
                                      "只修改一张背景图", "独立重构并换皮，不要测试")):
                with self.subTest(text=text):
                    args = self.arguments(upload, f"ordinary-{i}", brief="基于上传工程开发，" + text)
                    self.assert_ordinary(await self.call(client, "create_project", **args))
        self.capture.assert_not_called()

    async def test_remote_script_alone_does_not_trigger_three_recovery(self):
        upload = await self.upload(files={**self.files, "app.js": 'document.querySelector("canvas");'})
        async with self.client() as client:
            self.assert_ordinary(await self.call(client, "create_project", **self.arguments(upload, "plain")))

    async def test_explicit_production_plan_is_not_replaced(self):
        # 客户端有意提交自定义草稿时，识别到 Three.js 也不应替换计划或抢先启动。
        upload = await self.upload()
        async with self.client() as client:
            args = self.arguments(upload, "explicit-plan")
            args["production_plan"] = {
                "template_id": "custom-iteration", "auto_publish": False,
                "stages": {stage: {"prompt": "按自定义要求执行"} for stage in ("prototype", "art", "code", "test")},
            }
            draft = await self.call(client, "create_project", **args)
            self.assertEqual(draft["production_plan"]["template_id"], "custom-iteration")
            self.assertEqual(draft["pipeline"]["status"], "draft")
            self.assertFalse(engine.project_runs(draft["id"]))

    async def test_registered_receipt_works_only_for_its_owner(self):
        # 同一身份的工程回执可以直接使用。即使两个包的内容摘要完全一致也不能跨身份串用。
        raw = archive_bytes(self.files)
        other = await project_imports.upload_project(self.root, "mcp:other", "demo.zip", "other-upload", chunks(raw))
        archive = self.root / "registered.zip"
        archive.write_bytes(raw)
        registered = project_imports.import_registered_zip(
            self.root, "mcp:admin", "demo.zip", archive, hashlib.sha256(raw).hexdigest())
        before = len(engine.list_projects())
        async with self.client() as client:
            result = await client.call_tool("create_project", self.arguments(other, "cross-owner"), raise_on_error=False)
            self.assertTrue(result.is_error)
            missing = self.arguments({"upload_id": "0" * 32}, "missing")
            self.assertTrue((await client.call_tool("create_project", missing, raise_on_error=False)).is_error)
            self.assertEqual(len(engine.list_projects()), before)
            args = self.arguments(registered, "registered")
            project = await self.call(client, "create_project", **args)
            self.assertEqual(project["production_plan"]["template_id"], "three-web-recovery")
            self.assertEqual(project["pipeline"]["status"], "draft")
            self.assertNotEqual(project["source_import"]["origin"].get("method"), "user_upload")
        self.capture.assert_not_called()

    async def test_registered_link_keeps_metadata_and_routes_without_capture(self):
        """登记链接可直接识别，不能覆盖原来的版本、包类型或名称。"""
        path, _, original = self.register({"demo/" + name: data for name, data in self.files.items()})
        original["package_kind"] = "developer-source"
        path.write_text(json.dumps(original))
        async with self.client() as client:
            project = await self.call(client, "create_project", name="三维登记", request_id="three-registered",
                                      source_url=self.url, brief="请独立重构并换皮，改名和更换 Logo")
        self.capture.assert_not_called()
        origin = project["source_import"]["origin"]
        self.assertEqual({k: v for k, v in origin.items() if k != "three_recovery"}, original)
        self.assertEqual(project["production_plan"]["template_id"], "three-web-recovery")
        self.assertEqual(project["runtime_package"]["sha256"], original["archive_sha256"])
        self.assertNotIn("captured_package", project)

    async def test_link_capture_keeps_origin_and_respects_requested_scope(self):
        """模拟采集器签收 ZIP，实际走 MCP 建项、解压、引擎识别和调度，不访问外站或执行模型。"""
        proof = {"method": "capture", "platform": "poki", "status": "baseline_required", "evidence_id": "a" * 64}

        def capture(root, owner, url):
            path, _, _ = self.register({"demo/" + name: data for name, data in self.files.items()})
            spec, origin = game_sources.resolve_registered_source(root, owner, url)
            path.unlink()
            return (spec, {**origin, "capture": proof}), ""

        self.capture.side_effect = capture
        async with self.client() as client:
            args = dict(name="三维链接", source_url=self.url)
            plain = await self.call(client, "create_project", **args, request_id="three-get",
                                    brief="仅获取原包，之后再独立重构和换皮")
            self.assert_ordinary(plain)
            self.assertIn("captured_package", plain)
            self.assertNotIn("runtime_package", plain)
            single = await self.call(client, "create_project", **args, request_id="three-art", brief="给游戏换皮")
            self.assertIsNone(single["pipeline"])
            self.assertEqual(single["standalone_run"]["stage"], "art")
            args.update(request_id="three-capture", brief="请独立重构并换皮，改名和更换 Logo 后测试")
            project = await self.call(client, "create_project", **args)
            repeat = await self.call(client, "create_project", **args)
        self.assertEqual(self.capture.call_count, 3)
        self.assertEqual(project["pipeline"]["id"], repeat["pipeline"]["id"])
        self.assertEqual(project["pipeline"]["status"], "running")
        self.assertEqual(project["production_plan"]["template_id"], "three-web-recovery")
        self.assertFalse(project["production_plan"]["auto_publish"])
        self.assertNotIn("standalone_run", project)
        source = project["source_import"]
        self.assertEqual(source["origin"]["capture"], proof)
        self.assertEqual(source["origin"]["source_url"], self.url)
        self.assertNotEqual(source["origin"].get("method"), "user_upload")
        self.assertEqual(project["captured_package"], project["runtime_package"])
        self.assertEqual(project["runtime_package"]["sha256"], source["sha256"])
        shared = project_imports.with_recovery_downloads({"source_import": source}, authorized=False)
        self.assertNotIn("upload_id", shared["source_import"])
        self.assertNotIn("inventory", shared["source_import"]["origin"]["three_recovery"])
        self.assertNotIn("runtime_package", shared)
        self.assertNotIn("captured_package", shared)

    async def test_only_final_stage_requires_browser_evidence_on_same_build(self):
        upload = await self.upload()
        async with self.client() as client:
            draft = await self.call(client, "create_project", **self.arguments(upload, "validation"))
        project = engine.load("projects", draft["id"])
        frozen = project["source_import"]["origin"]["three_recovery"]

        def prepare(stage):
            # 从草稿分别构造开发与交付输入，不运行模型，也不伪造已经完成的前序阶段。
            request = run_requests.RunRequest(
                project_id=project["id"], stage_id=stage, prompt="按计划执行", skill_mode="manual",
                skill_paths=[], excluded_skill_paths=None, request_id=None, request_scope="mcp:admin",
                model_provider=None, model_id=None, pipeline_id=project["pipeline"]["id"],
                execution_mode="workflow", task_route=None, runtime_only=False)
            return run_requests.prepare_run(request, project, model=project, skills=[], submission=None,
                                            inherited_art={}, load_run=lambda _: self.fail("草稿没有上游运行"))

        code, final = prepare("code"), prepare("test")
        self.assertEqual(code["three_recovery"], frozen)
        self.assertEqual(required_validations(code), ["import:build"])
        self.assertEqual(final["three_recovery"], frozen)
        self.assertEqual(final["link_brand"], frozen["brand"])
        self.assertEqual(required_validations(final), ["import:build", "import:check"])
        self.assertFalse(final["auto_publish"])
        # 仅构建通过、浏览器验的是旧网页，这两种情况都不能凭构建回执交付。
        for command, digest in (("import:build", "a"), ("import:check", "b")):
            final["events"].append({"type": "validation_completed", "data": {
                "attempt": 1, "command": command, "exit_code": 0, "build_sha256": digest * 64}})
            with self.assertRaises(ValueError):
                validation.require_checked_build(final, "a" * 64)
        final["events"][-1]["data"]["build_sha256"] = "a" * 64
        validation.require_checked_build(final, "a" * 64)

    async def test_scripts_handoff_without_model_and_preserve_new_entry(self):
        """通过真实调度跑到代码图入口。只测试工厂，不执行被测包的脚本。"""
        from app.services.workflow import three_recovery, three_runtime

        upload = await self.upload()
        paths = []
        for name in ("tile.webp", "logo.webp"):
            payload = ("fixture-" + name).encode()
            digest = hashlib.sha256(payload).hexdigest()
            ref = f"mcp-inputs/admin/{digest}/{name}"
            dest = self.root / "ref" / ref
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(payload)
            paths.append(ref)
        args = self.arguments(upload, "three-handoff", brief=self.brief + "。复用指定素材。")
        args["references"] = paths
        reached = asyncio.Event()

        async def pause_before_code(run, *_):
            if run["stage"] != "code":
                raise AssertionError("原型和已有美术交接不得调用模型")
            reached.set()
            await asyncio.Event().wait()

        # 即使离线依赖尚未预缓存，仍可测试实际安装和重试逻辑。
        cache = self.root / "cache"
        cache.mkdir()
        for name in three_runtime.FILES:
            (cache / name).write_text("测试 " + name)
        digests = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in cache.iterdir()}
        with patch.object(engine, "execute_run", self.real_execute), patch.object(engine, "_execute_graph", pause_before_code), \
                patch.object(model_runtime, "inspect_runtime", return_value={"available": True}) as runtime, \
                patch.object(three_runtime, "CACHE", cache), patch.object(three_runtime, "FILES", digests):
            async with self.client() as client:
                project = await self.call(client, "create_project", **args)
                await self.call(client, "start_pipeline", project_id=project["id"], request_id="three-testing")
                for _ in range(160):
                    p = engine.load("projects", project["id"])
                    if reached.is_set() or p["pipeline"]["status"] == "failed":
                        break
                    await asyncio.sleep(.05)
                runs = engine.project_runs(project["id"])
                self.assertTrue(reached.is_set(), [(r["stage"], r["status"], r.get("error")) for r in runs])
                runtime.assert_awaited_once()
                self.assertEqual([s["status"] for s in p["stages"][:2]], ["completed", "completed"])
                workspace = self.root / p["workspace"]
                self.assertFalse((workspace / "index.html").exists())
                self.assertEqual((workspace / ".game-agent/three-original/index.html").read_text(), self.files["index.html"])
                self.assertEqual((workspace / "public/assets/tile.webp").read_bytes(), b"fixture-tile.webp")
                code = engine.load("runs", p["stages"][2]["run_id"])
                self.assertTrue(three_recovery.inspect(workspace, code)["detected"])
                self.assertEqual(code["references"], [])
                tools, _, _ = engine._execution_tools(code, workspace)
                names = {tool.name for tool in tools}
                self.assertIn("inspect_three_recovery", names)
                self.assertTrue(names.isdisjoint({"read_reference", "inspect_bundle", "generate_art_image"}))
                (workspace / "index.html").write_text("测试入口")
                self.assertEqual(three_recovery.prepare_code(workspace, code)["isolated"], 0)
                self.assertEqual((workspace / "index.html").read_text(), "测试入口")

    async def test_bound_link_upload_selects_recovery_and_keeps_source(self):
        """只接续当前等待请求的本人上传，保留门户规范链接，不重新取包。"""
        url = "https://poki.com/zh/g/three-fixture"
        args = dict(name="三维补件", request_id="three-link-bound", source_url=url,
                    brief="请换皮并独立重构，改名和更换 Logo 后测试")
        async with self.client() as client:
            pending = await self.call(client, "create_project", **args)
            key = pending["source_upload"]["request_id"]
            await project_imports.upload_project(self.root, "mcp:admin", "h5.zip", key, chunks(archive_bytes(self.files)))
            draft = await self.call(client, "create_project", **args)
            self.assertEqual(draft["production_plan"]["template_id"], "three-web-recovery")
            self.assertEqual(draft["source_import"]["origin"]["source_url"], url)
            self.assertEqual(draft["pipeline"]["status"], "running")
            self.assertNotIn("standalone_run", draft)
            self.capture.assert_called_once()

    async def test_recovery_receipt_and_art_scope(self):
        from app.services.workflow import three_recovery
        from app.services.workflow.projects import ProjectRequest

        upload = await self.upload()
        args = self.arguments(upload, "three-visibility")
        async with self.client() as client:
            draft = await self.call(client, "create_project", **args)
        self.assertEqual(draft["runtime_package"]["sha256"], upload["sha256"])
        shared = project_imports.with_recovery_downloads({"source_import": draft["source_import"]}, authorized=False)
        self.assertNotIn("upload_id", shared["source_import"])
        self.assertNotIn("assets", shared["source_import"]["origin"]["three_recovery"])
        role = {"reskin": True, "logo": False}
        ref = "mcp-inputs/admin/" + "a" * 64 + "/ground.png"
        for text, refs in (("不要复用已有素材", [ref]), ("复用已有资源", [ref.replace("admin", "other")]),
                           ("复用现有素材", [ref, ref.replace("ground", "tile")])):
            request = ProjectRequest("三维工程", text, None, refs, request_scope="mcp:admin")
            self.assertEqual(three_recovery._ready_assets(request, role, {}), [])
