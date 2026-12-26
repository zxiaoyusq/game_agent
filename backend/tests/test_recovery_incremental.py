"""恢复流程只收本轮验证证据，单点、双端简测和完整回归各有独立范围。"""

import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from PIL import Image

from app.services.workflow import (
    artifact_snapshots, import_runtime, import_tools, recovery_checks, recovery_motion, recovery_reports, recovery_scope,
    recovery_validation, tools as workflow_tools, validation, workspace,
)


class IncrementalTests(IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.game = self.root / "games" / ("c" * 32)
        self.game.mkdir(parents=True)
        for name in ("tests", "scripts", "workflow", "defold", "game-data"):
            (self.game / name).mkdir()
        self.put("defold/config.lua", "M.TUTOR_INTRO = 1\nM.TUTOR_COMPLETE = 2\n")
        self.put("game-data/lua.json", "{}")
        self.put("index.html", "原始入口")
        origin = {"runtime_sha256": "a" * 64, "package_sha256": "b" * 64, "source_engine": "defold"}
        settings = {"sha256": origin["package_sha256"], "entry": "index.html", "output_dir": "",
                    "engine": "static-web", "origin": {"recovery": origin}}
        self.record = {"source_import": settings, "files": workspace.source_snapshot(self.game)}
        self.enterContext(patch.object(import_runtime, "import_record", return_value=self.record))
        self.groups = {
            key: {"items": str(i), "trigger": "进入教学", "expected": "显示或关闭指引",
                  "file": key + ".mjs", "resources": [key + ".json"], "tests": [f"tests/{key}.test.mjs"]}
            for i, key in enumerate(("hand", "done"), 1)
        }
        for key in self.groups:
            self.put(key + ".mjs", "export default 0")
            self.put(key + ".json", "{}")
            self.put(f"tests/{key}.test.mjs", "import test from 'node:test'; test('行为通过', () => {})")
        self.put("tests/motion-plan.json", json.dumps(self.groups))
        self.put("scripts/motion-check.mjs", "export const scenes = {}")
        self.put("workflow/art-manifest.json", '{"assets":[]}')
        self.put("index.html", "<html>实际工程入口</html>")
        self.run = {"stage": "code", "id": "demo", "source_import": settings, "link_pipeline": True,
                    "events": [], "attempt": 1, "validation_policy": recovery_scope.POLICY,
                    "motion_samples": "auto", "revision_brief": "修复手势", "motion_required": True,
                    "initial_game_files": workspace.source_snapshot(self.game)}
        self.tools = self.make_tools()

    def put(self, name, text):
        (self.game / name).write_text(text)

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "message": message, "data": data})

    def make_tools(self):
        tools = import_tools.create_import_tools(self.root, self.game, self.run, self.emit, load_run=lambda: self.run)
        return {t.name: t for t in tools}

    def plan(self, **kwargs):
        return recovery_checks.motion_plan(self.game, self.run, **kwargs)[1]

    async def validate(self, **kwargs):
        return json.loads(await self.tools["validate_imported_project"].ainvoke(kwargs))

    def test_request_can_expand_only_the_selected_review(self):
        self.assertEqual(recovery_scope.requested_modes("换皮后请做全量回归，不用逐项对照动画"), ("full", "sample"))
        self.assertEqual(recovery_scope.requested_modes("不要全量测试，动效逐项验收"), ("auto", "full"))
        self.assertEqual(recovery_scope.requested_modes("完整跑四阶段，梳理所有动画"), ("auto", "sample"))
        self.assertEqual(recovery_scope.requested_modes("补齐全部动画和特效，验收抽查即可"), ("auto", "sample"))
        self.assertEqual(recovery_scope.requested_modes("修复按钮不显示并全量回归"), ("full", "sample"))
        self.assertEqual(recovery_scope.requested_modes({"idea": "完整功能回归", "scope": "逐项验收动效"}),
                         ("full", "full"))

    def test_asset_catalog_finds_bad_images_and_measures_real_transparency(self):
        tool = workflow_tools._asset_inspector(self.game, self.run, self.emit)
        image = Image.new("RGBA", (10, 16), (255, 0, 0, 255))
        image.putpixel((0, 1), (255, 0, 0, 0))
        image.save(self.game / "button.png")
        self.put("broken.png", "无效图片")
        image_info, invalid = json.loads(tool.invoke({"paths": ["button.png", "broken.png"]}))
        self.assertEqual((image_info["width"], image_info["height"]), (10, 16))
        self.assertEqual(image_info["transparent_pixels"], 1)
        self.assertEqual(image_info["alpha_range"], [0, 255])
        self.assertIn("pixel_error", invalid)
        for i in range(50):
            self.put(f"atlas-{i}.json", "{}")
        self.assertLess(len(tool.invoke({})), 1200)

    def test_ordinary_test_change_skips_old_samples_but_honors_defects_and_explicit_selection(self):
        self.put("tests/hand.test.mjs", "修改断言")
        self.run.update(inherited_samples=True, motion_samples=["done", "hand"])
        p = self.plan(focus=["hand"])
        self.assertEqual(p["keys"], [])
        self.assertEqual(p["unsampled"], ["hand", "done"])
        self.assertEqual(p["scope"]["cases"], ["tests/hand.test.mjs"])
        self.run.update(defects=["done"])
        self.assertEqual(self.plan(focus=["hand"])["keys"], ["done"])
        self.run.update(inherited_samples=False, motion_samples=["hand"])
        self.assertEqual(self.plan()["keys"], ["hand", "done"])
        self.run.pop("motion_samples")
        self.assertEqual(self.plan()["keys"], ["hand", "done"])
        self.run.update(defects=["unknown"])
        with self.assertRaisesRegex(ValueError, "缺陷"):
            self.plan()

    def test_selection_uses_changes_and_rejects_broken_links(self):
        self.put("hand.json", '{"speed":1}')
        p = self.plan()
        self.assertEqual(p["keys"], ["hand"])
        self.assertEqual(p["scope"]["cases"], ["tests/hand.test.mjs"])
        self.assertEqual(p["scope"]["paths"], ["hand.json"])
        for name in ("../shared.mjs", "missing.mjs", "/game.js"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                recovery_scope.validate_links({"resources": [name]}, "hand", self.game, True)
        with self.assertRaisesRegex(ValueError, "只填单测路径"):
            recovery_scope.validate_links({"tests": ["tests/smoke.mjs"]}, "hand", self.game, False)
        for name in ("-a.test.mjs", "../a.test.js", "/tests/a.test.mjs", "tests/absent.test.mjs"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                recovery_scope.selected_cases(p["scope"], self.run["initial_game_files"], [name])
        self.put("tests/motion-plan.json", json.dumps({"hand": self.groups["hand"]}))
        with self.assertRaisesRegex(ValueError, "缺少"):
            self.plan()

    def test_shared_files_and_full_mode_expand_functional_tests(self):
        self.put("hand.mjs", "export default 1")
        self.put("src-core.mjs", "export default 2")
        p = self.plan()
        self.assertTrue(p["scope"]["risk"])
        self.assertEqual(p["scope"]["reason"], "公共模块")
        self.assertEqual(p["scope"]["cases"], ["tests/done.test.mjs", "tests/hand.test.mjs"])
        self.run.update(validation_mode="full", motion_samples=["hand"])
        p = self.plan()
        self.assertEqual(p["scope"]["reason"], "用户指定完整回归")
        self.assertEqual(len(p["scope"]["cases"]), 2)
        self.assertEqual(p["keys"], ["hand"])
        # 开发交接的改动不得因独立测试在新快照启动而消失。
        self.run.update(stage="test", change_scope=p["scope"], initial_game_files=workspace.source_snapshot(self.game))
        self.assertEqual(self.plan()["scope"], p["scope"])

    def test_sampling_bounds_and_mandatory_defects(self):
        groups = {str(i): {"file": "hand.mjs", "priority": True, "items": str(i)} for i in range(1, 11)}
        rows = [{"kind": kind, "path": "file.lua"} for kind in ["tutorial", "effect", "animation"] + ["effect"] * 7]
        plan = {"keys": list(groups), "total": len(rows)}
        def sample():
            return recovery_motion.scoped_plan(self.game, self.run, groups, plan, rows)["keys"]
        self.run.pop("revision_brief")
        self.assertEqual(len(sample()), 5)
        self.assertTrue({"1", "2", "3"} <= set(sample()))
        self.run.update(repair=True, defects=["10"])
        self.assertEqual(sample(), ["10"])
        self.run.update(defects=[])
        self.assertEqual(len(sample()), 3)
        self.run.update(defects=list(groups)[:7])
        self.assertEqual(len(sample()), 7)

    async def test_separate_tool_contracts_and_report_bound_to_current_evidence(self):
        self.put("hand.mjs", "export default 2")
        self.assertNotIn("actions_by_view", self.tools["validate_imported_project"].args)
        self.assertNotIn("probe_original_motion", self.tools)
        self.assertNotIn("prepare_import_browser", self.tools)
        await self.tools["inspect_original_motion"].ainvoke({})
        response = json.loads(await self.tools["check_motion_plan"].ainvoke({}))
        self.assertEqual(list(response["targets"]), ["hand"])
        self.assertEqual(response["targets"]["hand"]["file"], "hand.mjs")
        self.assertNotIn("targets", recovery_scope.last_event(self.run, "original_motion_planned"))
        self.assertEqual((await self.validate(action="build"))["exit_code"], 0)
        self.assertFalse((self.game / ".game-agent/build/scripts/motion-check.mjs").exists())
        first = await self.validate(action="test")
        self.assertEqual(first["cases"], ["tests/hand.test.mjs"])
        self.assertEqual(first["exit_code"], 0, first)
        # 只有报告发生变化时不需要重新执行用例。
        self.put("workflow/code.md", "本轮改动")
        self.assertTrue((await self.validate(action="test"))["reused"])
        await self.tools["submit_recovery_review"].ainvoke({"summary": "手势已修正"})
        recovery_reports.verify_review(self.game, self.run)
        self.put("workflow/code.md", "试图改写签收报告")
        with self.assertRaisesRegex(ValueError, "已变化"):
            recovery_reports.verify_review(self.game, self.run)
        await self.tools["submit_recovery_review"].ainvoke({"summary": "重新签收"})
        await self.tools["check_motion_plan"].ainvoke({"focus": ["done"]})
        with self.assertRaisesRegex(ValueError, "范围"):
            recovery_reports.verify_review(self.game, self.run)
        self.run["attempt"] += 1
        self.assertNotIn("reused", await self.validate(action="test"))
        self.run.update(stage="test")
        qa = self.make_tools()
        self.assertNotIn("cases", qa["validate_imported_project"].args)
        self.assertIn("probe_original_motion", qa)
        self.assertEqual(validation.required_validations(self.run), ["import:build", "import:check"])

    async def test_subset_is_not_a_gate_and_later_failure_invalidates_group(self):
        self.put("input.mjs", "export default 1")
        await self.tools["check_motion_plan"].ainvoke({})
        await self.validate(action="build")
        a, b = ["tests/hand.test.mjs"], ["tests/done.test.mjs"]
        with patch.object(import_runtime, "execute", new_callable=AsyncMock) as execute:
            execute.side_effect = lambda *args, **kwargs: {"exit_code": 0, "output": "# tests 1\n# pass 1\n"}
            for group in (a, b, a):
                result = await self.validate(action="test", cases=group)
                self.assertEqual(result["command"], "import:focus")
            self.assertEqual(execute.await_count, 2)
            with self.assertRaisesRegex(ValueError, "import:test"):
                validation.verify_validation_evidence(self.run, self.game)
            await self.validate(action="test")
            # 测试脚本变化后不能使用旧结果，后续单点失败也不得被旧的整组成功掩盖。
            self.put("input.mjs", "export default 2")
            await self.validate(action="build")
            self.assertNotIn("reused", await self.validate(action="test"))
            execute.side_effect = lambda *args, **kwargs: {"exit_code": 1, "output": "失败"}
            self.assertEqual((await self.validate(action="test", cases=a))["exit_code"], 1)
            with self.assertRaisesRegex(ValueError, "单点"):
                recovery_reports.save_review(self.game, self.run, self.emit, "忽略失败", "PASS", None, None)
            self.assertEqual((await self.validate(action="test"))["exit_code"], 1)

    async def test_finished_feature_can_run_before_other_planned_implementations_exist(self):
        self.run.pop("revision_brief")
        (self.game / "done.mjs").unlink()
        (self.game / "tests/done.test.mjs").unlink()
        await self.tools["check_motion_plan"].ainvoke({})
        result = await self.validate(action="test", cases=["tests/hand.test.mjs"])
        self.assertEqual(result["exit_code"], 0)
        with self.assertRaisesRegex(ValueError, "真实游戏实现"):
            await self.validate(action="test")
        with self.assertRaisesRegex(ValueError, "真实游戏实现"):
            await self.tools["submit_recovery_review"].ainvoke({"summary": "仍有未实现部分"})

    async def test_failed_extra_case_is_rechecked_after_source_changes(self):
        self.put("hand.mjs", "改动")
        self.emit("validation_completed", "失败的附加测试", {
            "command": "import:focus", "attempt": 1, "exit_code": 1,
            "source_before": workspace.source_fingerprint(self.game), "cases": ["tests/done.test.mjs"]})
        self.put("hand.mjs", "再次改动")
        result = await self.validate(action="test")
        self.assertEqual(result["exit_code"], 0)
        self.assertEqual(result["cases"], ["tests/done.test.mjs", "tests/hand.test.mjs"])
        self.assertEqual(result["cases"], self.plan()["scope"]["cases"])

    async def test_test_stage_helpers_do_not_ship_to_the_player(self):
        self.put("scripts/player.mjs", "export function play(){}")
        self.run.update(stage="test", change_scope=self.plan()["scope"], initial_snapshot=workspace.snapshot(self.game))
        self.put("scripts/assert-ui.mjs", "export function check(){}")
        self.emit("file_written", "补测", {"path": "scripts/assert-ui.mjs", "tool": "write_file"})
        # 仅替换浏览器调用，仍由 check 自动暂存本轮完整工程。
        actions = [{"action": "observe"}, {"action": "tap", "expect_text": "已完成"}]
        with patch.object(recovery_checks, "_smoke", return_value={"exit_code": 0}):
            result = json.loads(await self.make_tools()["validate_imported_project"].ainvoke(
                {"action": "check", "actions_by_view": {"desktop": actions, "mobile": actions}}))
        self.assertEqual(result["exit_code"], 0)
        scripts = self.game / ".game-agent/build/scripts"
        self.assertTrue((scripts / "player.mjs").is_file())
        self.assertFalse((scripts / "assert-ui.mjs").exists())

    async def test_repair_stops_early_and_preserves_required_keys(self):
        self.put("hand.mjs", "修复")
        self.put(recovery_motion.REVIEW, "上一轮的通过报告")
        self.run.update(stage="test", change_scope=self.plan()["scope"])
        review = self.make_tools()["submit_recovery_review"]
        await review.ainvoke({"summary": "手势仍然缺失", "verdict": "REPAIR", "defects": ["hand"]})
        recovery_validation.verify_repair_report(self.game, self.run)
        self.assertEqual(recovery_scope.last_event(self.run, "recovery_review_saved")["defects"], ["hand"])
        self.assertEqual(validation.attempt_validations(self.run), {})
        artifacts = artifact_snapshots.collect_artifacts(
            self.root / "store", self.run["id"], self.run, self.game,
            paths=[recovery_motion.REVIEW], after=workspace.snapshot(self.game), deliver_source_archive=False)
        self.assertNotIn(recovery_motion.REVIEW, {item["path"] for item in artifacts})
        with self.assertRaisesRegex(ValueError, "有缺陷"):
            await review.ainvoke({"summary": "存在缺陷", "defects": ["hand"]})

    def test_smoke_requires_input_and_result_and_checks_all_saved_bytes(self):
        actions = {"desktop": [{"action": "observe"}, {"action": "tap", "expect_text": "已成功"}],
                   "mobile": [{"action": "observe"}, {"action": "tap", "expect_text": "已成功"}]}
        self.assertIsNotNone(recovery_checks.smoke_actions(self.game, actions, import_tools.GameplayAction))
        actions["mobile"][1]["action"] = "press"
        with self.assertRaisesRegex(ValueError, "手机"):
            recovery_checks.smoke_actions(self.game, actions, import_tools.GameplayAction)
        actions["mobile"][1] = {"action": "tap"}
        with self.assertRaisesRegex(ValueError, "expect_text"):
            recovery_checks.smoke_actions(self.game, actions, import_tools.GameplayAction)
        self.put("tests/step.png", "帧")
        files = {"tests/step.png": hashlib.sha256("帧".encode()).hexdigest()}
        self.assertTrue(recovery_validation.same_smoke(self.game, {"evidence_files": files}))
        self.put("tests/step.png", "变化")
        self.assertFalse(recovery_validation.same_smoke(self.game, {"evidence_files": files}))
        self.put("tests/smoke.mjs", "实际测试脚本")
        with self.assertRaisesRegex(ValueError, "已有双端"):
            recovery_checks.smoke_actions(self.game, actions, import_tools.GameplayAction)

    def test_mixed_changes_cannot_hide_an_unmapped_shared_file(self):
        groups = {**self.groups, "third": {**self.groups["done"], "resources": []}}
        self.put("done.mjs", "改动共享文件")
        self.put("hand.json", "改动单独的资源")
        scope = recovery_scope.scope_for(self.game, self.run, groups)
        self.assertTrue(scope["risk"])
        self.assertEqual(len(scope["cases"]), 2)
        focused = recovery_scope.scope_for(self.game, self.run, groups, focus=["done"])
        self.assertFalse(focused["risk"])
        self.assertEqual(set(focused["focus"]), {"done", "hand"})
