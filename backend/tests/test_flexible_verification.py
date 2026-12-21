"""分级交付、原版复核与恢复验证的离线回归。真实临时工作区，只模拟外部构建进程。"""

import json
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from app.services.workflow import execution_plan, import_runtime, import_tools, project_imports, prompts
from app.services.workflow import standalone, tools, validation, verification_reuse
from app.services.workflow.workspace import source_snapshot


class FlexibleVerificationTests(IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.workspace = self.root / "games" / ("b" * 32)
        self.workspace.mkdir(parents=True)
        (self.workspace / "index.html").write_text('<script src="game.js"></script>')
        self.source = self.workspace / "game.js"
        self.source.write_text("score=1")
        self.review = self.workspace / "baseline.md"
        self.review.write_text("已核对旧版本的基础规则")
        self.settings = {"engine": "static-web", "output_dir": "", "entry": "index.html", "preserve_paths": ["index.html"]}
        self.baseline = project_imports.storage(self.root) / "baselines" / f"{self.workspace.name}.json"
        self.baseline.parent.mkdir(parents=True)
        self.baseline.write_text(json.dumps({"files": standalone.input_hashes(self.workspace), "source_import": self.settings}))
        self.run = {
            "id": "run", "project_id": self.workspace.name, "source_import": self.settings,
            "stage": "code", "execution_mode": "standalone", "attempt": 1, "events": [],
            "prompt": "修改玩法并换皮", "skill_paths": [], "reuse_validation": True,
            "milestone_snapshot": source_snapshot(self.workspace),
            "production_profile": {"framework": {"id": "import", "label": "导入", "instructions": "沿用原有技术栈",
                                      "required_validations": ["import:build", "import:test", "import:check"]},
                                   "genre": {"id": "action", "label": "动作"}, "knowledge_paths": []},
        }
        self.report = self.workspace / "evidence/import-browser.json"
        self.runner = self.enterContext(patch.object(import_runtime, "execute", side_effect=self.execute))

    def emit(self, kind, message, data):
        events = self.run["events"]
        events.append({"seq": len(events) + 1, "type": kind, "message": message, "data": data})

    async def execute(self, workspace, args, **kwargs):
        if args == ["node", "/opt/game-agent/browser-check.mjs"]:
            self.report.parent.mkdir(exist_ok=True)
            self.report.write_text('{"views":[]}')
        return {"exit_code": 0, "output": "模拟执行完成"}

    def current_tools(self):
        available = tools.create_workflow_tools(root=self.root, knowledge_dir=self.root / "knowledge", workspace=self.workspace,
                                                run=self.run, emit=self.emit, load_run=lambda: self.run)
        return {item.name: item for item in available}

    async def finish(self):
        await import_tools.complete_import_validations(list(self.current_tools().values()), self.run, self.workspace)

    async def test_none_no_testing_in_model_or_backend_and_protected_files(self):
        self.run.update(verification="none", include_art=True)
        for stage in ("code", "art"):
            self.run.update(stage=stage)
            available = self.current_tools()
            self.assertTrue({"generate_art_image", "process_art_image", "replace_imported_texture"} <= available.keys())
            self.assertFalse({"prepare_project_environment", "preview_imported_art", "validate_imported_project",
                              "prepare_import_browser", "prepare_web_runtime", "probe_import_gameplay", "run_validation"}
                             & available.keys())
            await self.finish()
            validation.verify_validation_evidence(self.run, self.workspace)
            instructions, _ = prompts.build_run_prompts(self.run, {}, resume=True)
            self.assertIn("明确标注未验收", instructions)
            self.assertNotIn("上一次验证成功且文件未变也须重跑", instructions)
            self.assertTrue(import_tools.delivers_source_archive(self.run))
        self.runner.assert_not_called()
        (self.workspace / "index.html").write_text("覆盖原入口")
        with self.assertRaisesRegex(ValueError, "保留的文件"):
            import_tools.verify_import_result(self.root, self.workspace, self.run)
        with self.assertRaisesRegex(ValueError, "完整重测"):
            validation.require_checked_build(self.run, "stale", for_publication=True)

    def test_empty_submission_and_previous_milestone_changes_do_not_count(self):
        self.run.update(verification="none")
        (self.workspace / "workflow").mkdir()
        (self.workspace / "workflow/code.md").write_text("已交付")
        (self.workspace / "game.test.js").write_text("check()")
        with self.assertRaisesRegex(ValueError, "未交付游戏文件"):
            validation.verify_effective_changes(self.run, self.workspace)
        self.source.write_text("score=2")
        validation.verify_effective_changes(self.run, self.workspace)
        self.run.update(milestone_snapshot=source_snapshot(self.workspace))
        with self.assertRaisesRegex(ValueError, "未交付游戏文件"):
            validation.verify_effective_changes(self.run, self.workspace)

    async def test_source_and_archive_exclude_reports_and_previous_delivery(self):
        self.run.update(verification="none")
        self.source.write_text("score=2")
        inputs = source_snapshot(self.workspace)
        (self.workspace / "workflow").mkdir()
        (self.workspace / "workflow/code.md").write_text("仅交付源码，未验证")
        for _ in range(2):
            await self.finish()
            changes = import_tools.verify_import_result(self.root, self.workspace, self.run)
            validation.verify_effective_changes(self.run, self.workspace, inputs=inputs)
            import_tools.write_import_archive(self.workspace, changes, store=self.root / "private",
                                              settings=self.settings, verified_sources=inputs)
            with zipfile.ZipFile(self.workspace / "releases/modified-project.zip") as archive:
                self.assertEqual(set(archive.namelist()), {"index.html", "game.js", "baseline.md"})
                self.assertEqual(archive.read("game.js"), b"score=2")
            self.assertEqual(source_snapshot(self.workspace), inputs)
        self.runner.assert_not_called()
        # 普通项目也不能把报告、交付物或上一个版本的验证回执计为游戏文件。
        self.baseline.unlink()
        self.assertEqual(set(source_snapshot(self.workspace)), {"index.html", "game.js"})

    async def test_basic_import_build_is_the_only_command_and_art_can_use_it(self):
        self.run.update(verification="basic", stage="art")
        validator = self.current_tools()["validate_imported_project"]
        with self.assertRaisesRegex(ValueError, "仅构建"):
            await validator.ainvoke({"action": "check"})
        await self.finish()
        self.runner.assert_not_called()
        self.assertEqual(list(validation.attempt_validations(self.run)), ["import:build"])
        validation.verify_validation_evidence(self.run, self.workspace)
        (import_runtime.build_directory(self.workspace) / "index.html").write_text("与原构建不符")
        with self.assertRaisesRegex(ValueError, "网页"):
            validation.verify_validation_evidence(self.run, self.workspace)

    async def test_ordinary_modes_and_resumed_build(self):
        self.baseline.unlink()
        self.run.pop("source_import")
        self.run.pop("production_profile")
        self.run.update(verification="none")
        self.assertNotIn("run_validation", self.current_tools())
        self.run.update(verification="basic")
        validator = self.current_tools()["run_validation"]
        with self.assertRaisesRegex(ValueError, "仅构建"):
            await validator.ainvoke({"command": "npm test"})
        # 此处模拟的是普通 npm 构建，不能复用静态导出包缺少清单的输入。
        (self.workspace / "package.json").write_text('{"scripts":{"build":"node scripts/build.js"}}')
        (self.workspace / "dist").mkdir()
        (self.workspace / "dist/index.html").write_text("构建产物")
        with patch.object(tools, "execute_web_command", return_value={"exit_code": 0, "output": ""}):
            await validator.ainvoke({"command": "npm run build"})
        self.run.update(attempt=2)
        self.assertTrue(verification_reuse.reuse_previous_validations(self.run, self.workspace, self.emit))
        validation.verify_validation_evidence(self.run, self.workspace)
        (self.workspace / "dist/index.html").write_text("替换构建产物")
        with self.assertRaisesRegex(ValueError, "复用"):
            validation.verify_validation_evidence(self.run, self.workspace)

    async def test_reviewed_baseline_binds_input_and_remains_protected(self):
        self.run.update(stage="prototype", execution_mode="workflow", baseline_mode="reuse", baseline_path=self.review.name)
        self.run["baseline_receipt"] = execution_plan.verify_baseline(self.workspace, self.run)
        self.assertNotIn("prepare_project_environment", self.current_tools())
        import_tools.verify_import_result(self.root, self.workspace, self.run)
        self.source.write_text("score=2")
        import_tools.verify_import_result(self.root, self.workspace, self.run)
        self.review.write_text("清单被修改")
        with self.assertRaisesRegex(ValueError, "复核清单"):
            import_tools.verify_import_result(self.root, self.workspace, self.run)
        self.runner.assert_not_called()

    async def test_reusing_baseline_still_prepares_dependencies_for_current_version(self):
        self.run.update(execution_mode="workflow", baseline_mode="reuse", baseline_path=self.review.name)
        self.run["baseline_receipt"] = execution_plan.verify_baseline(self.workspace, self.run)
        instructions, _ = prompts.build_run_prompts(self.run, {})
        self.assertIn("prepare_import_browser", instructions)
        self.assertIn(self.review.name, instructions)
        with patch.object(import_runtime, "install_project_dependencies", return_value=None) as install:
            await self.current_tools()["prepare_import_browser"].ainvoke({})
            install.assert_awaited_once_with(self.workspace)
        self.assertEqual(self.runner.await_count, 1)

    async def test_minimal_never_becomes_full_and_full_bypasses_old_cache(self):
        self.run.update(stage="prototype", execution_mode="workflow", baseline_mode="minimal")
        self.assertNotIn("probe_import_gameplay", self.current_tools())
        prepare = self.current_tools()["prepare_project_environment"]
        result = json.loads(await prepare.ainvoke({}))
        self.assertTrue(result["development_ready"])
        self.assertFalse(result["ready"])
        self.assertTrue(json.loads(await prepare.ainvoke({}))["reused"])
        self.runner.assert_not_called()
        import_tools.verify_import_result(self.root, self.workspace, self.run)
        self.run.update(baseline_mode="full", events=[])
        with self.assertRaisesRegex(ValueError, "完整复核"):
            import_tools.verify_import_result(self.root, self.workspace, self.run)
        prepare = self.current_tools()["prepare_project_environment"]
        self.assertTrue(json.loads(await prepare.ainvoke({}))["ready"])
        import_tools.verify_import_result(self.root, self.workspace, self.run)
        count = self.runner.await_count
        self.assertGreater(count, 0)
        self.run["events"].clear()
        await prepare.ainvoke({})
        self.assertEqual(self.runner.await_count, count * 2)

    async def test_budget_limits_tool_calls_and_time_but_not_game_testing(self):
        self.run.update(stage="prototype")
        for _ in range(3):
            async with import_tools._baseline_budget(self.run, self.emit, "probe"):
                pass
        with self.assertRaisesRegex(ValueError, "上限"):
            async with import_tools._baseline_budget(self.run, self.emit, "probe"):
                self.fail()
        self.run["events"][0]["data"]["elapsed_seconds"] = 600
        with self.assertRaisesRegex(ValueError, "上限"):
            async with import_tools._baseline_budget(self.run, self.emit, "prepare"):
                self.fail()
        self.run.update(stage="test")
        async with import_tools._baseline_budget(self.run, self.emit, "probe"):
            pass

    async def test_successful_reuse_skips_commands_and_rechecks_after_changes(self):
        await self.finish()
        self.run.update(attempt=2)
        self.assertTrue(verification_reuse.reuse_previous_validations(self.run, self.workspace, self.emit))
        self.runner.reset_mock()
        await self.finish()
        self.runner.assert_not_called()
        validation.verify_validation_evidence(self.run, self.workspace)
        instructions, _ = prompts.build_run_prompts(self.run, {}, resume=True)
        self.assertIn("无需重复执行", instructions)
        self.assertTrue(all(v["reused_from_attempt"] == 1 for v in validation.attempt_validations(self.run).values()))
        with self.assertRaisesRegex(ValueError, "完整重测"):
            validation.require_checked_build(self.run, "stale", for_publication=True)
        self.report.write_text("过期报告")
        with self.assertRaisesRegex(ValueError, "已复用"):
            validation.verify_validation_evidence(self.run, self.workspace)
        await self.finish()
        self.assertGreater(self.runner.await_count, 0)
        validation.verify_validation_evidence(self.run, self.workspace)

    async def test_no_reuse_across_scope_input_build_dependencies_or_attempt(self):
        await self.finish()
        self.run.update(attempt=2)
        receipts = verification_reuse.reusable_receipts
        self.assertTrue(receipts(self.run, self.workspace))
        for updates in ({"attempt": 3}, {"stage": "test"}, {"reuse_validation": False}, {"milestone_start_seq": 2},
                        {"runtime_only": True}, {"motion_required": True}):
            with self.subTest(updates=updates):
                self.assertFalse(receipts({**self.run, **updates}, self.workspace))
        for name in ("scripts/import-check.mjs", "node_modules/lib/index.js", ".game-agent/browser/node_modules/module.js"):
            path = self.workspace / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("altered=1")
            self.assertFalse(receipts(self.run, self.workspace))
            path.unlink()
            while path.parent != self.workspace and not any(path.parent.iterdir()):
                path = path.parent
                path.rmdir()
        self.assertTrue(receipts(self.run, self.workspace))
        self.emit("validation_started", "重测已中断", {"command": "import:check", "attempt": 1})
        self.assertFalse(receipts(self.run, self.workspace))
        self.run["events"].pop()
        (import_runtime.build_directory(self.workspace) / "index.html").write_text("替换产物")
        self.assertFalse(receipts(self.run, self.workspace))
