"""普通导入工程收尾回归：真实暂存与指纹配合可控的进程返回，覆盖首轮和恢复。"""

import hashlib
import json
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from app.services.workflow import import_runtime, import_tools, project_imports
from app.services.workflow.validation import verify_validation_evidence
from app.services.workflow.workspace import source_snapshot


class ImportFinalValidationTests(IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.workspace = self.root / "games" / ("a" * 32)
        self.workspace.mkdir(parents=True)
        self.source = self.workspace / "game.js"
        self.source.write_bytes(b"version=1")
        self.settings = {"engine": "npm-web", "output_dir": "dist", "entry": "index.html",
                         "build_command": "npm run build", "test_command": "npm test"}
        baseline = project_imports.storage(self.root) / "baselines" / f"{self.workspace.name}.json"
        baseline.parent.mkdir(parents=True)
        baseline.write_text(json.dumps({"files": {"game.js": hashlib.sha256(self.source.read_bytes()).hexdigest()},
                                        "source_import": self.settings}))
        self.manifests = self.root / "private" / "validation-sources"
        self.run = {"stage": "code", "execution_mode": "standalone", "attempt": 1, "source_import": self.settings,
                    "production_profile": {"framework": {"required_validations": ["import:build", "import:test", "import:check"]}},
                    "events": []}
        self.tools = import_tools.create_import_tools(self.root, self.workspace, self.run, self.emit,
                                                     manifest_dir=self.manifests)
        self.validate = next(tool for tool in self.tools if tool.name == "validate_imported_project")
        self.builds = 0
        self.test_exit = 0
        self.modify_source_during_build = False
        self.replace_output_in_browser = False
        runner = patch.object(import_runtime, "execute", side_effect=self.execute)
        runner.start()
        self.addCleanup(runner.stop)

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "message": message, "data": data})

    async def execute(self, workspace, args, **kwargs):
        """让同一源码两次构建生成不同标记。后端完成实际暂存、文件哈希、回执与收尾。"""
        if args == ["npm", "run", "build"]:
            self.builds += 1
            dist = workspace / "dist"
            dist.mkdir(exist_ok=True)
            (dist / "index.html").write_text(f"<h1>构建 {self.builds}</h1>", encoding="utf-8")
            if self.modify_source_during_build:
                (workspace / "unexpected.js").write_bytes(b"changed")
        if args == ["npm", "test"]:
            return {"exit_code": self.test_exit, "output": "单元测试"}
        if args == ["node", "/opt/game-agent/browser-check.mjs"]:
            report = workspace / "evidence/import-browser.json"
            report.parent.mkdir(exist_ok=True)
            report.write_text("{}")
            if self.replace_output_in_browser:
                (import_runtime.build_directory(workspace) / "index.html").write_text("<h1>竞争写入</h1>")
        return {"exit_code": 0, "output": "检查完成"}

    def commands(self):
        return [event["data"]["command"] for event in self.run["events"] if event["type"] == "validation_completed"]

    async def finish(self):
        await import_tools.complete_import_validations(self.tools, self.run, self.workspace, manifest_dir=self.manifests)

    async def test_project_and_platform_reports_stay_separate(self):
        await self.validate.ainvoke({"action": "build"})
        report = self.workspace / "evidence/import-browser.json"

        async def check(workspace, args, **kwargs):
            if args == ["node", "scripts/import-check.mjs"]:
                report.parent.mkdir(exist_ok=True)
                report.write_text('{"passed":false}')
                return {"exit_code": 1, "output": "项目检查未通过"}
            return await self.execute(workspace, args, **kwargs)

        with patch.object(import_runtime, "execute", check):
            result = json.loads(await self.validate.ainvoke({"action": "check"}))
        self.assertEqual(result["exit_code"], 1)
        self.assertEqual(report.read_text(), "{}")
        self.assertEqual((self.workspace / result["project_browser_report"]).read_text(), '{"passed":false}')
        # 未产生自有报告时不复制上次的工厂检查结果。
        retry = json.loads(await self.validate.ainvoke({"action": "check"}))
        self.assertNotIn("project_browser_report", retry)

    async def test_first_standalone_rebuild_rechecks_only_the_new_web_bytes(self):
        await self.validate.ainvoke({"action": "build"})
        self.source.write_bytes(b"version=2")
        await self.validate.ainvoke({"action": "test"})
        previous_check = json.loads(await self.validate.ainvoke({"action": "check"}))
        await self.finish()
        self.assertEqual(self.commands(), ["import:build", "import:test", "import:check", "import:build", "import:check"])
        latest = self.run["events"][-1]["data"]
        self.assertNotEqual(previous_check["build_sha256"], latest["build_sha256"])
        verify_validation_evidence(self.run, self.workspace)
        await self.finish()
        self.assertEqual(len(self.commands()), 5)
        # 前后快照及三种命令只在私有目录落下两个不同版本的文件清单。
        self.assertEqual(len(list(self.manifests.glob("*.json"))), 2)

    async def test_actual_failure_is_preserved_until_source_changes(self):
        self.test_exit = 1
        await self.validate.ainvoke({"action": "test"})
        with self.assertRaisesRegex(ValueError, "首次运行.*import:test 退出码 1"):
            await self.finish()
        self.assertEqual(self.commands(), ["import:test"])
        self.source.write_bytes(b"fixed=1")
        self.test_exit = 0
        await self.finish()
        verify_validation_evidence(self.run, self.workspace)

    async def test_writes_during_validation_stop_the_single_pass_and_name_the_file(self):
        self.modify_source_during_build = True
        with self.assertRaisesRegex(ValueError, "import:build.*新增 unexpected.js"):
            await self.finish()
        self.assertEqual(self.commands(), ["import:build"])

    async def test_old_and_new_receipts_keep_the_same_gate_after_a_file_change(self):
        await self.finish()
        self.source.write_bytes(b"edited")
        with self.assertRaisesRegex(ValueError, "import:build.*修改 game.js"):
            verify_validation_evidence(self.run, self.workspace, manifest_dir=self.manifests)
        # 升级前只记录总指纹时也必须重验；现有记录不能证明具体是哪个文件。
        with self.assertRaisesRegex(ValueError, "import:build.*重新验证") as old:
            verify_validation_evidence(self.run, self.workspace)
        self.assertNotIn("game.js", str(old.exception))

    async def test_runtime_art_and_subset_follow_their_frozen_requirements(self):
        self.run["runtime_only"] = True
        await self.finish()
        self.run.update(runtime_only=False, stage="art")
        await self.finish()
        self.assertEqual(self.commands(), [])
        self.run.update(stage="test", attempt=2)
        self.run["production_profile"]["framework"]["required_validations"] = ["import:test"]
        await self.finish()
        self.assertEqual(self.commands(), ["import:test"])
        verify_validation_evidence(self.run, self.workspace)

    async def test_stage_rejects_browser_receipt_after_only_the_staged_build_changed(self):
        await self.finish()
        output = import_runtime.build_directory(self.workspace) / "index.html"
        output.write_text("<h1>改动了暂存版本</h1>")
        with self.assertRaisesRegex(ValueError, "相同字节版本"):
            verify_validation_evidence(self.run, self.workspace)

    async def test_browser_cannot_certify_files_replaced_while_it_was_running(self):
        self.replace_output_in_browser = True
        with self.assertRaisesRegex(ValueError, "import:check 退出码 1"):
            await self.finish()
        self.assertIn("浏览器验收期间构建字节发生变化", self.run["events"][-1]["data"]["output"])

    def test_repack_excludes_exact_retired_bytes_and_keeps_a_legal_same_name(self):
        store = self.root / "state"
        store.mkdir()
        relative = "conversation_history/dialogue.md"
        user_file = self.workspace / relative
        user_file.parent.mkdir()
        user_file.write_bytes(b"old platform history")
        digest = hashlib.sha256(user_file.read_bytes()).hexdigest()
        (store / "retired-artifacts.json").write_text(json.dumps({"files": {relative: [digest]}, "archives": []}))
        import_tools.write_import_archive(self.workspace, {}, store=store, settings=self.settings)
        archive = self.workspace / "releases/modified-project.zip"
        with zipfile.ZipFile(archive) as result:
            self.assertNotIn(relative, result.namelist())
        original_archive = hashlib.sha256(archive.read_bytes()).hexdigest()
        with self.assertRaisesRegex(ValueError, "要求原样保留.*dialogue.md"):
            import_tools.write_import_archive(self.workspace, {}, store=store, settings={**self.settings, "preserve_paths": [relative]})
        self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(), original_archive)
        user_file.write_text("游戏原有的对话资源", encoding="utf-8")
        import_tools.write_import_archive(self.workspace, {}, store=store, settings={**self.settings, "preserve_paths": [relative]})
        with zipfile.ZipFile(archive) as result:
            self.assertEqual(result.read(relative), user_file.read_bytes())

    def test_archive_rejects_changed_added_and_missing_inputs_after_final_validation(self):
        inputs = source_snapshot(self.workspace)
        def pack():
            import_tools.write_import_archive(self.workspace, {}, store=self.root / "state",
                                             settings=self.settings, verified_sources=inputs)
        # 已配置的导出目录另有网页验收，可以随工程附带。
        output = self.workspace / "dist/index.html"
        output.parent.mkdir()
        output.write_text("<h1>导出</h1>")
        pack()
        archive = self.workspace / "releases/modified-project.zip"
        original_archive = archive.read_bytes()
        with zipfile.ZipFile(archive) as result:
            self.assertEqual(result.read("game.js"), self.source.read_bytes())
            self.assertIn("dist/index.html", result.namelist())
        self.source.write_bytes(b"after-validation")
        with self.assertRaisesRegex(ValueError, "发生变化.*game.js"):
            pack()
        self.source.unlink()
        with self.assertRaisesRegex(ValueError, "缺少.*game.js"):
            pack()
        self.source.write_bytes(b"version=1")
        (self.workspace / "new-game.js").write_bytes(b"new")
        with self.assertRaisesRegex(ValueError, "未验证的文件.*new-game.js"):
            pack()
        self.assertEqual(archive.read_bytes(), original_archive)
