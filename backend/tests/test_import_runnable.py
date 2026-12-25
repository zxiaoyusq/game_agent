"""只构建模式覆盖真实导入、代码交付、历史恢复与运行包归档。"""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
from zipfile import ZipFile

from app.services.workflow import artifact_snapshots, import_runtime, import_tools, project_imports, runnable
from app.services.workflow.validation import verify_validation_evidence
from app.services.workflow.workspace import snapshot, source_snapshot


class ImportRunnableTests(IsolatedAsyncioTestCase):
    async def prepare(self, *, npm=False, lazy=False, extra_files=None):
        """走实际上传和基线写入，保留旧工单原有的 npm 命令声明。"""
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.game = self.root / "games" / ("a" * 32)
        self.game.mkdir(parents=True)
        archive = self.root / "game.zip"
        with ZipFile(archive, "w") as source:
            if npm:
                source.writestr("package.json", json.dumps({"scripts": {"build": "node build.js", "test": "node --test"}}))
            else:
                source.writestr("index.html", '<script src="./game.js"></script>')
            source.writestr("game.js", "let score = 1")
            if lazy:
                source.writestr("lazy.js", "function openAlbum(){return import('./photos.js').catch(()=>null)}")
            for name, content in (extra_files or {}).items():
                source.writestr(name, content)

        async def upload():
            yield archive.read_bytes()

        receipt = await project_imports.upload_project(self.root, "mcp:alice", "game.zip", "one", upload())
        self.settings = project_imports.materialize(self.root, "mcp:alice",
            {"upload_id": receipt["upload_id"], "project_root": "", "output_dir": "dist" if npm else "",
             "preserve_paths": [] if npm else ["index.html"]}, self.game, self.game.name)
        self.run = {"id": "code", "project_id": self.game.name, "stage": "code", "attempt": 2, "events": [],
                    "execution_mode": "standalone", "source_import": self.settings, "package_policy": "h5-v1",
                    "run_only": True, "verification": "basic",
                    "production_profile": {"framework": {"required_validations": ["npm run build", "npm test"]}}}
        (self.game / "game.js").write_text("let score = 2")

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "message": message, "data": data})

    def tools(self):
        return import_tools.create_import_tools(self.root, self.game, self.run, self.emit)

    async def test_static_export_skips_npm_and_packages_the_current_build(self):
        await self.prepare()
        self.settings["standalone_export"] = True
        self.run.update(link_brand=True, ad_policy="placeholders-v1")
        tools = self.tools()
        validate = next(t for t in tools if t.name == "validate_imported_project")
        with patch.object(import_runtime, "execute", side_effect=AssertionError("静态包无需运行外部命令")):
            await import_tools.complete_import_validations(tools, self.run, self.game)
            for action in ("test", "check"):
                with self.assertRaisesRegex(ValueError, "仅构建"):
                    await validate.ainvoke({"action": action})
        build = self.run["events"][-1]["data"]
        self.assertEqual(build["command"], "import:build")
        # 旧工单中失败的测试与已丢失的双端报告都不影响当前构建。
        self.emit("validation_completed", "", {**build, "command": "import:test", "exit_code": 1})
        self.emit("validation_completed", "", {**build, "command": "import:check", "build_sha256": "f" * 64,
                                                 "reused_from_attempt": 1})
        await import_tools.complete_import_validations([], self.run, self.game)
        verify_validation_evidence(self.run, self.game)
        changed = import_tools.verify_import_result(self.root, self.game, self.run)
        self.assertEqual(changed["modified"], ["game.js"])
        import_tools.write_import_archive(self.game, changed, store=self.root, settings=self.settings,
                                          verified_sources=source_snapshot(self.game))
        with patch.object(import_tools, "require_level_assets", side_effect=AssertionError("无需关卡验收")):
            receipt = import_tools.write_runtime_archive(self.game, self.run)
        self.assertEqual(receipt["verification"], "build_only")
        self.assertEqual(receipt["build_sha256"], build["build_sha256"])
        self.assertEqual(json.loads((self.game / "releases/delivery.json").read_text()), receipt)
        for name in ("game-h5.zip", "modified-project.zip"):
            with ZipFile(self.game / "releases" / name) as package:
                self.assertEqual(package.read("game.js"), (self.game / "game.js").read_bytes())
        # 独立发起的测试仍按原来的双端回执核对，不能复用自动交付权限。
        with self.assertRaisesRegex(ValueError, "双端"):
            import_tools.write_runtime_archive(self.game, {**self.run, "stage": "test"})
        (import_runtime.build_directory(self.game) / "game.js").write_text("let score = 3")
        with self.assertRaisesRegex(ValueError, "import:build"):
            import_tools.write_runtime_archive(self.game, self.run)

    async def test_incremental_recovery_and_automatic_delivery_share_one_build(self):
        await self.prepare()
        self.settings["origin"] = {"recovery": {"requested_stage": "code"}}
        self.run.update(execution_mode="pipeline", pipeline_id="pipe", link_pipeline=True,
                        validation_policy="incremental-v1", motion_required=True)
        (self.game / "scripts").mkdir()
        (self.game / "scripts/motion-check.mjs").write_text("// 历史动效检查")
        for stage in ("code", "test"):
            self.run.update(stage=stage, id=stage)
            tools = self.tools()
            names = {t.name for t in tools}
            self.assertIn("validate_imported_project", names)
            self.assertFalse(names & {"validate_incremental", "validate_final", "probe_import_gameplay",
                                      "submit_recovery_review", "check_motion_plan", "prepare_import_browser"})
            await import_tools.complete_import_validations(tools, self.run, self.game)
            import_tools.verify_import_result(self.root, self.game, self.run)
            verify_validation_evidence(self.run, self.game)
        self.assertFalse((import_runtime.build_directory(self.game) / "scripts/motion-check.mjs").exists())
        self.assertEqual([e["data"]["command"] for e in self.run["events"] if e["type"] == "validation_completed"],
                         ["import:build"])

    async def test_npm_project_builds_once_per_source_change(self):
        await self.prepare(npm=True)
        self.run.update(execution_mode="pipeline", pipeline_id="pipe")

        async def execute(workspace, args, **kwargs):
            self.assertEqual(args, ["npm", "run", "build"])
            output = workspace / "dist"
            output.mkdir(exist_ok=True)
            (output / "index.html").write_text("<script>" + (workspace / "game.js").read_text() + "</script>")
            return {"exit_code": 0, "output": "构建成功"}

        with patch.object(import_runtime, "execute", side_effect=execute) as runner, \
                patch.object(import_runtime, "install_project_dependencies", return_value=None) as install:
            tools = self.tools()
            await import_tools.complete_import_validations(tools, self.run, self.game)
            await import_tools.complete_import_validations(tools, self.run, self.game)
            runner.assert_awaited_once()
            install.assert_awaited_once()
            (self.game / "game.js").write_text("let score = 3")
            await import_tools.complete_import_validations(tools, self.run, self.game)
            self.assertEqual(runner.await_count, 2)
            verify_validation_evidence(self.run, self.game)

    async def prepare_npm_game(self, script, originals=None, *, script_path="game/index.js"):
        """模拟 npm 把原始游戏脚本原样复制到 dist，仅替换外部命令，保留真实上传和暂存。"""
        await self.prepare(npm=True, extra_files={script_path: script, **(originals or {})})
        self.run.pop("package_policy")

        async def execute(workspace, args, **kwargs):
            self.assertEqual(args, ["npm", "run", "build"])
            output = workspace / "dist"
            (output / "game").mkdir(parents=True, exist_ok=True)
            (output / "index.html").write_text('<script type="module" src="./game/index.js"></script>')
            if workspace / script_path != output / "game/index.js":
                (output / "game/index.js").write_bytes((workspace / script_path).read_bytes())
            return {"exit_code": 0, "output": "构建成功"}

        self.enterContext(patch.object(import_runtime, "install_project_dependencies", return_value=None))
        return self.enterContext(patch.object(import_runtime, "execute", side_effect=execute))

    async def test_npm_missing_original_chunks_warn_and_survive_automatic_handoff(self):
        names = ["stampede", "climb", "egg"]
        chunks = [f"game/chunks/{name}.js" for name in names]
        script = "\n".join(f"const {name} = () => import('./chunks/{name}.js');" for name in names)
        runner = await self.prepare_npm_game(script)
        # 独立副本与私有流水线都要保留原有缺件提示。发布入口仍要求资源完整。
        await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        self.assertCountEqual(self.run["events"][-1]["data"]["missing_optional_resources"], chunks)
        with self.assertRaisesRegex(ValueError, "stampede.js"):
            import_tools.build_manifest(self.game)
        self.run.update(events=[], execution_mode="workflow", pipeline_id="pipe", auto_publish=False)
        await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        code = self.run
        self.run = {**code, "id": "delivery", "stage": "test", "attempt": 1, "events": []}
        runnable.inherit_build(code, self.run, self.game, self.emit)
        await import_tools.complete_import_validations([], self.run, self.game)
        verify_validation_evidence(self.run, self.game)
        receipt = self.run["events"][-1]["data"]
        self.assertEqual(receipt["from_run_id"], code["id"])
        self.assertCountEqual(receipt["missing_optional_resources"], chunks)
        self.assertEqual(runner.await_count, 2)

    async def test_npm_large_runtime_is_downloadable_only_on_delivery(self):
        """超过普通快照上限的运行包也要进入交付清单，失败现场不能取回旧包或旧回执。"""
        await self.prepare_npm_game("export const ready = true;")
        releases = self.game / "releases"
        releases.mkdir()
        with ZipFile(releases / "game-h5.zip", "w") as archive:
            archive.writestr("index.html", "<main>游戏</main>")
            archive.writestr("data.bin", bytes(5_000_000))
        (releases / "delivery.json").write_text("{}")
        after = snapshot(self.game)
        self.assertNotIn("releases/game-h5.zip", after)
        for ready in (False, True):
            items = artifact_snapshots.collect_artifacts(
                self.root, self.run["id"], self.run, self.game, paths=["releases/delivery.json"],
                after=after.copy(), deliver_source_archive=ready)
            paths = {item["path"] for item in items}
            self.assertEqual(paths, {"releases/game-h5.zip", "releases/delivery.json"} if ready else set())
            for item in items:
                target = artifact_snapshots.verify_snapshot(self.root / "artifacts" / self.run["id"], item)
                self.assertEqual(target.read_bytes(), (self.game / item["path"]).read_bytes())

    async def test_npm_original_script_in_dist_warns_only_for_private_build(self):
        await self.prepare_npm_game("const openEvent = () => import('./event.js');", script_path="dist/game/index.js")
        self.assertFalse((self.game / "game/index.js").exists())
        await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        self.assertEqual(self.run["events"][-1]["data"]["missing_optional_resources"], ["game/event.js"])
        # 改成自动发布时对同一份工程重新构建，不能继续跳过原包缺件。
        self.run.update(events=[], execution_mode="workflow", pipeline_id="pipe", auto_publish=True)
        with self.assertRaisesRegex(ValueError, "import:build"):
            await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        self.assertIn("event.js", self.run["events"][-1]["data"]["output"])

    async def test_npm_new_or_deleted_dependencies_still_fail(self):
        dynamic = "const openEvent = () => import('./event.js');"
        cases = [("import './event.js';", "game/event.js"), (dynamic, "game/event.js"),
                 (dynamic, "dist/game/event.js"), ("", None)]
        for script, original in cases:
            with self.subTest(script=script, original=original):
                await self.prepare_npm_game(script, {original: "export default 1"} if original else {})
                if original:
                    # 原包在源码目录或输出目录提供过该文件，本轮删除后均须拦截。
                    (self.game / original).unlink()
                else:
                    (self.game / "game/index.js").write_text(dynamic)
                with self.assertRaisesRegex(ValueError, "import:build"):
                    await import_tools.complete_import_validations(self.tools(), self.run, self.game)
                self.assertIn("event.js", self.run["events"][-1]["data"]["output"])

    async def test_resume_old_npm_failure_rebuilds_only_after_real_staging(self):
        """复现最终暂存成功、随后因旧缺件规则失败的旧工单。恢复必须产生本轮真实构建。"""
        runner = await self.prepare_npm_game("const load = () => import('./event.js');")
        self.emit("phase_started", "准备交付", {"phase": "final_verification"})
        with patch.object(import_tools, "allow_optional_imports", return_value=False):
            with self.assertRaisesRegex(ValueError, "import:build") as failure:
                await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        failed = self.run["events"][-1]["data"]
        self.run.update(attempt=self.run["attempt"] + 1, last_error=str(failure.exception))
        self.emit("phase_started", "准备恢复", {"phase": "preparing"})
        self.assertTrue(runnable.resume_delivery(self.run, self.game, self.root))
        self.assertFalse(runnable.resume_delivery({**self.run, "auto_publish": True}, self.game, self.root))
        with patch.dict(failed, {"staging": None}):
            self.assertFalse(runnable.resume_delivery(self.run, self.game, self.root))
        with patch.dict(failed, {"source_before": "已变化"}):
            self.assertFalse(runnable.resume_delivery(self.run, self.game, self.root))
        await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        self.assertEqual(runner.await_count, 2)
        verify_validation_evidence(self.run, self.game)
        self.assertEqual(self.run["events"][-1]["data"]["missing_optional_resources"], ["game/event.js"])

    async def test_missing_entry_dependency_and_protected_file_still_fail(self):
        await self.prepare()
        for src in ("./missing.js", "https://example.org/new.js"):
            (self.game / "index.html").write_text(f'<script src="{src}"></script>')
            with self.subTest(src=src), self.assertRaisesRegex(ValueError, "import:build"):
                await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        with self.assertRaisesRegex(ValueError, "原样保留"):
            import_tools.verify_import_result(self.root, self.game, self.run)

    async def test_missing_original_dynamic_module_warns_only_on_unchanged_private_export(self):
        await self.prepare(lazy=True)
        (self.game / "inner.html").write_text('<link rel="icon" href="favicon.ico">')
        await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        self.assertCountEqual(self.run["events"][-1]["data"]["missing_optional_resources"], ["photos.js", "favicon.ico"])
        # 发布、改写后的脚本、新缺失的文件和越界路径仍严格校验。
        with self.assertRaisesRegex(ValueError, "favicon.ico"):
            import_tools.build_manifest(self.game)
        (self.game / "inner.html").unlink()
        await import_tools.complete_import_validations(self.tools(), self.run, self.game)
        with self.assertRaisesRegex(ValueError, "photos.js"):
            import_tools.build_manifest(self.game)
        for target in ("./photos.js", "./new.js", "./../../outside.js", "https://example.org/other.js"):
            (self.game / "lazy.js").write_text(f"function load(){{return import('{target}')}}")
            with self.subTest(target=target), self.assertRaisesRegex(ValueError, "import:build"):
                await import_tools.complete_import_validations(self.tools(), self.run, self.game)
