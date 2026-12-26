"""用临时 ZIP 和本地 MCP 验证 Three.js 重构的分流、阶段范围及交付门禁。"""

import hashlib
import json
import unittest
from unittest.mock import patch

from app.services.workflow import agent_runner, engine, game_sources, project_imports, three_recovery, three_runtime
from tests import test_game_sources
from tests.game_task_helpers import submit_and_wait
from tests.test_project_imports import archive_bytes, chunks


class ThreeTaskTests(unittest.IsolatedAsyncioTestCase):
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
        return dict(name="三维网页测试", request_id=request_id, prompt=brief or self.brief,
                    model_provider="api-key", model_id="gpt-6.2-sol", source_import={"upload_id": upload["upload_id"]})

    async def dispatch(self, client, **args):
        task = await submit_and_wait(self, client, **args)
        self.assertTrue(task.get("project_id"), task)
        return await self.call(client, "get_project", project_id=task["project_id"])

    async def test_explicit_rebuild_and_skip_tests(self):
        upload = await self.upload()
        args = self.arguments(upload, "three-execute", brief="基于上传工程，独立重构并换皮，不要测试")
        async with self.client() as client:
            start = await submit_and_wait(self, client, intent={"verification": "none"}, **args)
            self.assertTrue(start.get("run_id"), start)
            duplicate = await submit_and_wait(self, client, **args)
            self.assertEqual(duplicate["run_id"], start["run_id"])
        run = engine.load("runs", start["run_id"])
        self.assertEqual(run["stage"], "code")
        self.assertEqual(run["verification"], "none")
        self.assertEqual(run["three_recovery"]["package_sha256"], upload["sha256"])
        self.assertFalse(run["auto_publish"])
        self.assertEqual((run["provider"], run["model"]), ("api-key", "gpt-6.2-sol"))
        self.capture.assert_not_called()

    async def test_restrictions_and_single_image_stay_out_of_recovery(self):
        upload = await self.upload()
        async with self.client() as client:
            for index, (text, target) in enumerate([("换皮、改名，但不要重构", "code"),
                                                     ("是否独立重构并换皮，只评估可行性", "prototype"),
                                                     ("只修改一张背景图", "art")]):
                with self.subTest(text=text):
                    args = self.arguments(upload, f"ordinary-{index}", brief="基于上传工程开发，" + text)
                    project = await self.dispatch(client, target=target, **args)
                    self.assertNotIn("three_recovery", project["source_import"].get("origin") or {})
        self.capture.assert_not_called()

    async def test_remote_script_alone_does_not_trigger_three_recovery(self):
        upload = await self.upload(files={**self.files, "app.js": 'document.querySelector("canvas");'})
        async with self.client() as client:
            project = await self.dispatch(client, **self.arguments(upload, "plain"))
            self.assertNotIn("three_recovery", project["source_import"].get("origin") or {})

    async def test_prepare_only_and_manual_target_preserve_the_user_choice(self):
        upload = await self.upload()
        async with self.client() as client:
            draft = await self.dispatch(client, **self.arguments(upload, "no-run"), prepare_only=True)
            self.assertFalse(engine.project_runs(draft["id"]))
            self.assertNotIn("three_recovery", draft["source_import"].get("origin") or {})
            args = self.arguments(upload, "manual-target")
            args["source_import"]["target_engine"] = "cocos"
            manual = await self.dispatch(client, **args)
            self.assertEqual(manual["source_import"]["target_engine"], "cocos")
            self.assertNotIn("three_recovery", manual["source_import"].get("origin") or {})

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
            for item, key in [(other, "cross-owner"), ({"upload_id": "0" * 32}, "missing")]:
                result = await submit_and_wait(self, client, **self.arguments(item, key))
                self.assertEqual(result["status"], "failed", result)
                self.assertFalse(result.get("run_id"))
            self.assertEqual(len(engine.list_projects()), before)
            project = await self.dispatch(client, **self.arguments(registered, "registered"))
            self.assertIn("three_recovery", project["source_import"]["origin"])
            self.assertNotEqual(project["source_import"]["origin"].get("method"), "user_upload")
        self.capture.assert_not_called()

    async def test_registered_link_keeps_metadata_and_routes_without_capture(self):
        """登记链接可直接识别，不能覆盖原来的版本、包类型或名称。"""
        path, _, original = self.register({"demo/" + name: data for name, data in self.files.items()})
        original["package_kind"] = "developer-source"
        path.write_text(json.dumps(original))
        async with self.client() as client:
            project = await self.dispatch(client, name="三维登记", request_id="three-registered",
                                      source_url=self.url, prompt="请独立重构并换皮，改名和更换 Logo")
        self.capture.assert_not_called()
        origin = project["source_import"]["origin"]
        self.assertEqual({k: v for k, v in origin.items() if k != "three_recovery"}, original)
        self.assertIn("three_recovery", origin)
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
            plain = await self.dispatch(client, **args, request_id="three-get", prepare_only=True,
                                        prompt="仅获取原包，之后再独立重构和换皮")
            self.assertFalse(engine.project_runs(plain["id"]))
            self.assertIn("captured_package", plain)
            self.assertNotIn("runtime_package", plain)
            single = await submit_and_wait(self, client, **args, request_id="three-art", prompt="给游戏换皮")
            self.assertEqual(single["stage"], "code")
            args.update(request_id="three-capture", prompt="请独立重构并换皮，改名和更换 Logo 后测试")
            project = await self.dispatch(client, **args)
            repeat = await self.dispatch(client, **args)
        self.assertEqual(self.capture.call_count, 3)
        self.assertEqual(project["id"], repeat["id"])
        self.assertIn("three_recovery", project["source_import"]["origin"])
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

    async def test_recovery_copies_references_once_and_preserves_delivered_scripts(self):
        """在临时工作区真实执行交接，不加载原工程脚本。"""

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
        cache = self.root / "cache"
        cache.mkdir()
        for name in three_runtime.FILES:
            (cache / name).write_text("测试 " + name)
        digests = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in cache.iterdir()}

        async def develop(run, project, *, workspace, tools, **kwargs):
            by_name = {tool.name: tool for tool in tools}
            for skill in run["skill_paths"]:
                await by_name["read_skill"].ainvoke({"path": skill})
            self.assertTrue(three_recovery.inspect(workspace, run)["detected"])
            if run.get("base_version"):
                self.assertEqual((workspace / "index.html").read_text(), "<main>New entry</main>")
                self.assertEqual((workspace / "public/assets/tile.webp").read_bytes(), b"new-tile")
                (workspace / "index.html").write_text("<main>Second entry</main>")
            else:
                self.assertFalse((workspace / "index.html").exists())
                self.assertEqual((workspace / ".game-agent/three-original/index.html").read_text(), self.files["index.html"])
                self.assertEqual((workspace / "public/assets/tile.webp").read_bytes(), b"fixture-tile.webp")
                (workspace / "public/assets/tile.webp").write_bytes(b"new-tile")
                (workspace / "index.html").write_text("<main>New entry</main>")
                self.assertEqual(three_recovery.prepare_code(workspace, run)["isolated"], 0)
            return "完成"

        with (patch.object(engine, "start_worker"), patch.object(agent_runner, "run_agent", side_effect=develop),
              patch.object(engine, "_check_runtime", side_effect=lambda run: run),
              patch.object(three_runtime, "CACHE", cache), patch.object(three_runtime, "FILES", digests)):
            async with self.client() as client:
                for _ in range(2):
                    task = await submit_and_wait(self, client, **args, intent={"verification": "none"})
                    self.assertTrue(task.get("run_id"), task)
                    await self.real_execute(task["run_id"])
                    run = engine.load("runs", task["run_id"])
                    self.assertEqual(run["status"], "completed", run.get("error"))
                    args = dict(prompt="再加一关", project_id=task["project_id"], request_id="next")
        original = self.root / engine.get_project(task["project_id"])["workspace"]
        self.assertEqual((original / "index.html").read_text(), self.files["index.html"])

    async def test_bound_link_upload_selects_recovery_and_keeps_source(self):
        """只接续当前等待请求的本人上传，保留门户规范链接，不重新取包。"""
        url = "https://poki.com/zh/g/three-fixture"
        args = dict(name="三维补件", request_id="three-link-bound", source_url=url,
                    prompt="请换皮并独立重构，改名和更换 Logo 后测试")
        async with self.client() as client:
            pending = await submit_and_wait(self, client, **args)
            key = pending["source_upload"]["request_id"]
            await project_imports.upload_project(self.root, "mcp:admin", "h5.zip", key, chunks(archive_bytes(self.files)))
            draft = await self.dispatch(client, **args)
            self.assertIn("three_recovery", draft["source_import"]["origin"])
            self.assertEqual(draft["source_import"]["origin"]["source_url"], url)
            self.assertEqual(len(engine.project_runs(draft["id"])), 1)
            self.assertNotIn("standalone_run", draft)
            self.capture.assert_called_once()

    async def test_recovery_receipt_and_art_scope(self):
        from app.services.workflow import three_recovery
        from app.services.workflow.projects import ProjectRequest

        upload = await self.upload()
        args = self.arguments(upload, "three-visibility")
        async with self.client() as client:
            draft = await self.dispatch(client, **args)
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
