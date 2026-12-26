"""上传、历史项目和技能分派共用引擎证据，内层 Web 入口不能替代编辑器源码。"""

import hashlib
import json
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from app.services.workflow import engine, import_runtime, import_tools, project_engines, project_imports, skill_routing, unity_assets
from tests.test_project_imports import archive_bytes, chunks


class ImportEngineProfileTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    async def inspect(self, files, selected=None):
        receipt = await project_imports.upload_project(self.root, "alice", "game.zip", "case", chunks(archive_bytes(files)))
        return project_imports.inspect_project(self.root, "alice", receipt["upload_id"], selected)

    async def test_art_preview_supports_svg_without_claiming_visibility(self):
        build = self.root / "dist"
        build.mkdir()
        asset = build / "pattern.svg"
        asset.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')
        portrait = build / "portrait.webp"
        portrait.write_bytes(b"portrait")
        (build / "index.html").write_text('<img src="pattern.svg">')
        digest = hashlib.sha256(asset.read_bytes()).hexdigest()
        run = {"source_import": {"engine": "static-web"}, "stage": "art", "execution_mode": "standalone"}
        tools = import_tools.create_import_tools(self.root, self.root, run, lambda *args: None)
        preview = next(tool for tool in tools if tool.name == "preview_imported_art")

        async def observe(workspace, args):
            plan = json.loads(args[-1])
            self.assertEqual(plan["sha256"], digest)
            mobile_digest = digest
            if "portrait" in plan:
                mobile_digest = hashlib.sha256(portrait.read_bytes()).hexdigest()
                self.assertEqual(plan["portrait"], {"asset": portrait.name, "sha256": mobile_digest})
            folder = workspace / plan["directory"]
            folder.mkdir(parents=True)
            # 资源已被获取，但有转屏遮挡或未能定位元素，都不能证明显示。
            views = [{"name": "desktop", "receivedSha256": digest},
                     {"name": "mobile", "receivedSha256": mobile_digest, "imageScreenshot": "m.png", "requiresLandscape": True},
                     {"name": "mobile-landscape", "receivedSha256": digest, "imageScreenshot": "l.png"}]
            (folder / "report.json").write_text(json.dumps({"views": views}))
            return {"exit_code": 0}

        with patch.object(import_runtime, "stage_build"), patch.object(import_runtime, "execute", observe):
            result = json.loads(await preview.ainvoke({"asset": asset.name}))
            self.assertEqual(result["received_on"], ["desktop", "mobile", "mobile-landscape"])
            self.assertEqual(result["visible_on"], ["mobile-landscape"])
            separate = json.loads(await preview.ainvoke({"asset": asset.name, "portrait_asset": portrait.name}))
            self.assertEqual(separate["received_on"], result["received_on"])
            self.assertEqual(separate["portrait"]["asset"], portrait.name)
            with self.assertRaisesRegex(ValueError, "未找到该贴图"):
                await preview.ainvoke({"asset": asset.name, "portrait_asset": "absent.webp"})
            with self.assertRaisesRegex(ValueError, "未找到该贴图"):
                await preview.ainvoke({"asset": "missing.svg"})
            with self.assertRaisesRegex(ValueError, "只支持"):
                await preview.ainvoke({"asset": "index.html"})
            with self.assertRaisesRegex(ValueError, "原游戏入口"):
                await preview.ainvoke({"asset": asset.name, "entry": "tools/art-preview.html"})

    async def test_standalone_art_probes_fresh_build_only_for_independent_runtime(self):
        workspace = self.root
        build = workspace / "dist"
        build.mkdir()
        source = {"engine": "static-web"}
        run = {"source_import": source, "stage": "art", "execution_mode": "standalone"}

        def available():
            return {tool.name: tool for tool in import_tools.create_import_tools(workspace, workspace, run, lambda *args: None)}

        def stage(*args):
            (build / "index.html").write_text("<canvas></canvas>")

        probe = available()["probe_import_gameplay"]
        with patch.object(import_runtime, "stage_build", side_effect=stage) as stage_build, \
             patch.object(import_runtime, "execute", return_value={"exit_code": 0}) as execute:
            result = json.loads(await probe.ainvoke({"viewport": "mobile", "actions": [{"action": "tap"}]}))
        stage_build.assert_called_once_with(workspace, source)
        self.assertEqual(result["viewport"], "mobile")
        self.assertEqual(json.loads(execute.await_args.args[1][-1])["actions"][0]["action"], "tap")
        run["execution_mode"] = "pipeline"
        self.assertNotIn("probe_import_gameplay", available())
        run["execution_mode"] = "standalone"
        source["origin"] = {"capture": {"status": "host_bound"}}
        self.assertNotIn("probe_import_gameplay", available())

    def test_host_bound_history_cannot_start_any_stage(self):
        source = {"origin": {"capture": {"status": "host_bound"}}}
        for stage in ("prototype", "art", "code", "test"):
            for standalone in (True, False):
                with self.subTest(stage=stage, standalone=standalone):
                    with self.assertRaisesRegex(ValueError, "可独立运行"):
                        project_engines.restrict_stage(source, stage, standalone=standalone)

    def test_unity_payload_requires_four_unique_files_beside_the_selected_entry(self):
        for prefix in ("", "Build/"):
            for suffix in ("", ".unityweb", ".br", ".gz"):
                with self.subTest(prefix=prefix, suffix=suffix):
                    # 构建文件可能分别使用不同内容哈希，必须保留真实路径。
                    expected = {"loader": prefix + "a.loader.js", "framework": prefix + "b.framework.js" + suffix,
                                "wasm": prefix + "c.wasm" + suffix, "data": prefix + "d.data" + suffix}
                    names = {"index.html", "docs/extra.wasm", *expected.values()}
                    self.assertEqual(project_engines.unity_payload(names), expected)
                    profile = project_engines.detect_engine(names, {}, lambda _: "", npm_build=False)
                    self.assertEqual((profile["source_engine"], profile["package_form"]), ("unity", "web-export"))
                    self.assertEqual(profile["unity_data_paths"], [expected["data"]])
                    self.assertIsNone(project_engines.unity_payload(names - {"index.html"}))
                    for path in expected.values():
                        self.assertIsNone(project_engines.unity_payload(names - {path}))
                        other = prefix + "other" + path.removeprefix(prefix)
                        self.assertIsNone(project_engines.unity_payload(names | {other}))

    def test_unity_payload_rejects_mixed_directories_and_defold(self):
        files = {"a.loader.js", "b.framework.js.br", "c.wasm.gz", "d.data.unityweb"}
        names = {"index.html", *files}
        self.assertIsNotNone(project_engines.unity_payload(names))
        self.assertIsNone(project_engines.unity_payload((names - {"a.loader.js"}) | {"a.loader.js.gz"}))
        self.assertIsNone(project_engines.unity_payload((names - {"c.wasm.gz"}) | {"Build/c.wasm.gz"}))
        self.assertIsNone(project_engines.unity_payload(names | {"Build/other.data"}))
        self.assertIsNone(project_engines.unity_payload({"index.html", *("sub/" + p for p in names)}))
        for markers in ({"defold/game.project", "game-data/lua.json", "game-data/art.json"},
                        {"dmloader.js", "archive/archive_files.json", "archive/game.arci0"}):
            self.assertIsNone(project_engines.unity_payload(names | markers))
            profile = project_engines.detect_engine(names | markers, {}, lambda _: "", npm_build=False)
            self.assertEqual(profile["source_engine"], "defold")
            self.assertEqual(profile["unity_data_paths"], [])

    async def test_flat_unity_webgl_paths_are_relative_to_selected_root(self):
        files = {"game/index.html": "", "game/demo.loader.js": "", "game/demo.framework.js.br": "",
                 "game/demo.wasm.br": b"wasm", "game/demo.data.br": b"data"}
        info = await self.inspect(files, "game")
        self.assertEqual(info["engine_profile"]["source_engine"], "unity")
        self.assertEqual(info["engine_profile"]["unity_data_paths"], ["demo.data.br"])
        self.assertIsNone(project_engines.unity_payload(set(files)))

    async def test_unity_inside_web_shell_routes_by_source_even_with_cocos_target(self):
        files = {"game/index.html": "<iframe src='inner/index.html'>", "game/inner/index.html": "Unity",
                 "game/inner/Build/test.loader.js": "", "game/inner/Build/test.data.unityweb": b"binary"}
        info = await self.inspect(files, "game")
        self.assertEqual(info["engine"], "static-web")
        profile = info["engine_profile"]
        self.assertEqual((profile["source_engine"], profile["package_form"]), ("unity", "web-export"))
        self.assertEqual(profile["web_entries"], ["inner/index.html"])
        # 同一旧项目仍可识别；客户端重试不会更改其原始输入或把目标 Cocos 当来源。
        old = {key: info[key] for key in ("upload_id", "sha256", "project_root", "engine")}
        source = project_imports.with_engine_profile(self.root, old)
        self.assertNotIn("engine_profile", old)
        self.assertEqual(source["engine_profile"], profile)
        source["target_engine"] = "cocos"
        project = {"source_import": source, "framework_id": "native-web"}
        available = [{"path": p} for p in ("existing-game-iteration/SKILL.md", skill_routing.H5_RESKIN,
                     skill_routing.SKINNING, skill_routing.COCOS, skill_routing.ART)]
        for model_skills in (None, [skill_routing.H5_RESKIN, skill_routing.COCOS]):
            plan = skill_routing.plan_skill_selection(project, "art", "只换加载页 Logo，保留原动画", available,
                                                      task_route={"categories": ["art"], "skill_paths": model_skills or []})
            self.assertEqual(plan["context"]["source_engine"], "unity")
            self.assertEqual(plan["context"]["target_engine"], "cocos")
            self.assertIn(skill_routing.SKINNING, plan["recommended_paths"])
            self.assertNotIn(skill_routing.H5_RESKIN, plan["recommended_paths"])
            self.assertNotIn(skill_routing.COCOS, plan["selected_paths"])
        manual = skill_routing.plan_skill_selection(project, "art", "", available, mode="manual",
                                                    include_paths=[skill_routing.H5_RESKIN])
        self.assertEqual(next(s for s in manual["items"] if s["path"] == skill_routing.H5_RESKIN)["usage"], "reference")

    async def test_custom_webgl_data_and_old_profile_get_an_executable_asset_skill(self):
        files = {"index.html": '<iframe src="game/index.html">', "game/index.html": '<script src="main.js"></script>',
                 "game/Build/webgl.loader.js": "", "game/Build/payload.bin": b"data", "game/Build/code.bin": b"wasm",
                 "game/main.js": "createUnityInstance(canvas, {dataUrl: 'Build/payload.bin', codeUrl:'Build/code.bin'})"}
        info = await self.inspect(files, "")
        old = {key: info[key] for key in ("upload_id", "sha256", "project_root", "engine")}
        old["engine_profile"] = {"source_engine": "unknown", "package_form": "web-project"}
        source = project_imports.with_engine_profile(self.root, old)
        self.assertEqual(source["engine_profile"]["unity_data_paths"], ["game/Build/payload.bin"])
        self.assertEqual(source["engine_profile"]["source_engine"], "unity")
        self.assertEqual(old["engine_profile"]["source_engine"], "unknown")
        project = {"source_import": source}
        library = [{"path": path} for path in ("existing-game-iteration/SKILL.md", unity_assets.SKILL)]
        with patch.object(unity_assets, "available", return_value=True):
            plan = skill_routing.plan_skill_selection(project, "prototype", "拆出美术，导出贴图分析 JS 复用", library,
                                                        task_route={"categories": ["recovery"]})
            self.assertEqual(next(item for item in plan["recommended_items"] if item["path"] == unity_assets.SKILL)["usage"], "workflow")
            plan = skill_routing.plan_skill_selection(project, "prototype", "只盘点，不提取素材", library)
            self.assertNotIn(unity_assets.SKILL, plan["selected_paths"])
            run = {"source_import": source, "stage": "prototype", "execution_mode": "standalone"}
            tools = import_tools.create_import_tools(self.root, self.root, run, lambda *_: None)
            self.assertIn("export_unity_web_assets", [t.name for t in tools])
        with self.assertRaisesRegex(ValueError, "请选择"):
            await unity_assets.export(self.root, source["engine_profile"], "game/Build/code.bin")

    async def test_an_unrelated_binary_beside_a_loader_is_not_a_unity_data_file(self):
        files = {"index.html": "<canvas/>", "Build/test.loader.js": "", "Build/code.bin": b"data",
                 "main.js": "createUnityInstance(canvas,{dataUrl:'Build/absent.bin'})"}
        info = await self.inspect(files)
        self.assertEqual(info["engine_profile"]["source_engine"], "unknown")
        self.assertEqual(info["engine_profile"]["unity_data_paths"], [])

    def test_export_larger_than_the_workspace_snapshot_is_downloadable_by_its_actual_digest(self):
        workspace = self.root / "game"
        releases = workspace / "releases"
        releases.mkdir(parents=True)
        source = self.root / "source.zip"
        with zipfile.ZipFile(source, "w", compression=zipfile.ZIP_STORED) as archive:
            archive.writestr("assets/Mesh/1_10.obj", b"v 0 0 0\n" * 630_000)
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        name = f"releases/unity-assets-{digest}.zip"
        source.rename(workspace / name)
        event = {"type": "unity_assets_exported", "data": {"sha256": digest, "path": name}}
        run = {"stage": "prototype", "events": [event]}
        with patch.object(engine, "STORE", self.root / "state"), patch.object(engine, "load", return_value=run):
            artifacts = engine.collect_artifacts("run", workspace, {})
            self.assertEqual([(a["path"], a["sha256"]) for a in artifacts], [(name, digest)])
            with (workspace / name).open("ab") as changed:
                changed.write(b"changed")
            self.assertEqual(engine.collect_artifacts("run", workspace, {}), [])

    async def test_creator_source_with_web_export_can_select_each_root(self):
        files = {"demo/package.json": json.dumps({"creator": {"version": "3.8.7"}}),
                 "demo/assets/role.png.meta": "{}", "demo/assets/walk.anim": "{}",
                 "demo/build/web-mobile/index.html": "Cocos", "demo/build/web-mobile/cocos-js/cc.a1.js": ""}
        ambiguous = await self.inspect(files)
        self.assertEqual(ambiguous["candidates"], ["demo", "demo/build/web-mobile"])
        def select(root):
            return project_imports.inspect_project(self.root, "alice", ambiguous["upload_id"], root)
        source, export = select("demo"), select("demo/build/web-mobile")
        self.assertEqual(source["engine_profile"]["package_form"], "source-and-export")
        self.assertEqual(source["engine_profile"]["editor_version"], "3.8.7")
        self.assertTrue(source["importable"])
        self.assertFalse(source["supported"])
        self.assertEqual((export["engine_profile"]["package_form"], export["supported"]), ("web-export", True))
        workspace = self.root / "games" / "sample"
        workspace.mkdir(parents=True)
        meta = project_imports.materialize(self.root, "alice", {"upload_id": source["upload_id"], "project_root": "demo"},
                                          workspace, "sample")
        for stage in ("art", "prototype"):
            project_engines.restrict_stage(meta, stage, standalone=True)
        with self.assertRaisesRegex(ValueError, "重新构建"):
            project_engines.restrict_stage(meta, "prototype", standalone=False)
        with self.assertRaisesRegex(ValueError, "重新构建"):
            project_engines.restrict_stage(meta, "test", standalone=True)
        run = {"source_import": meta, "stage": "art", "execution_mode": "standalone"}
        names = {t.name for t in import_tools.create_import_tools(self.root, workspace, run, lambda *_: None)}
        self.assertIn("replace_imported_texture", names)
        self.assertNotIn("preview_imported_art", names)

    async def test_changed_creator_source_cannot_validate_the_unchanged_packaged_export(self):
        files = {"package.json": '{"creator":{"version":"3.8.7"},"scripts":{"build":"node build.js"}}',
                 "assets/hero.png": b"original", "assets/hero.png.meta": "{}",
                 "dist/index.html": "<html></html>", "dist/cocos-js/cc.js": "engine", "dist/hero.png": b"original"}
        source = await self.inspect(files, "")
        self.assertIn("dist", source["candidates"])
        workspace = self.root / "games" / "sample"
        workspace.mkdir(parents=True)
        settings = project_imports.materialize(self.root, "alice", {"upload_id": source["upload_id"]}, workspace, "sample")
        import_runtime.stage_build(workspace, settings)
        (workspace / "assets/hero.png").write_bytes(b"new texture")
        with self.assertRaisesRegex(ValueError, "仍与上传包相同"):
            import_runtime.stage_build(workspace, settings)
        (workspace / "dist/hero.png").write_bytes(b"new texture")
        import_runtime.stage_build(workspace, settings)
        self.assertEqual((workspace / ".game-agent/build/hero.png").read_bytes(), b"new texture")

    async def test_pure_unity_editor_source_is_discoverable_without_html(self):
        info = await self.inspect({"wrapped/ProjectSettings/ProjectVersion.txt": "m_EditorVersion: 2022.3.19f1",
                                   "wrapped/Packages/manifest.json": "{}", "wrapped/Assets/Art.png.meta": ""})
        self.assertEqual(info["project_root"], "wrapped")
        self.assertEqual(info["engine_profile"]["source_engine"], "unity")
        self.assertEqual(info["engine_profile"]["editor_version"], "2022.3.19f1")

    async def test_generic_wasm_and_metadata_do_not_imply_unity_or_creator(self):
        info = await self.inspect({"package.json": '{"scripts":{"build":"vite build"},"creator":{"name":"A"}}',
                                   "index.html": "<canvas/>", "core.wasm": b"wasm", "assets/art.png": ""})
        self.assertEqual(info["engine"], "npm-web")
        self.assertEqual(info["engine_profile"]["source_engine"], "unknown")
        self.assertEqual(info["engine_profile"]["evidence"], [])

    async def test_canvas_evidence_allows_native_reskin(self):
        info = await self.inspect({"index.html": "<canvas/>", "src/game.js": "canvas.getContext('2d')"})
        self.assertEqual(info["engine_profile"]["source_engine"], "native-web")
        self.assertEqual(info["engine_profile"]["evidence"][0]["path"], "src/game.js")
