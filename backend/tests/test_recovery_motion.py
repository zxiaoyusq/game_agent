"""恢复工程需要逐组画面证据，旧验收、漏项与同一帧重复上报都不能过关。"""

import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from langchain_core.messages import ToolMessage
from PIL import Image

from app.services.workflow import import_tools, recovery_motion as motion
from app.services.workflow.report_backend import WorkspaceBackend
from app.services.workflow.tools import _reference_reader, create_tool_guard


class RecoveryMotionTests(IsolatedAsyncioTestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.work = self.root / "games" / "demo"
        (self.work / "tests").mkdir(parents=True)
        (self.work / "index.html").write_text("游戏入口")
        data = b"M.TUTOR_INTRO = 1\nM.TUTOR_SECOND = 2"
        (self.work / "config.lua").write_bytes(data)
        self.record = {"files": {"config.lua": hashlib.sha256(data).hexdigest()}}
        self.run = {"stage": "code", "motion_required": True, "events": [], "link_pipeline": True,
                    "source_import": {"origin": {"recovery": {"runtime_sha256": "a" * 64}}}}
        self.plan = {
            "first": {"items": "1", "file": "index.html", "trigger": "首次进入", "expected": "手指点击"},
            "second": {"items": "2", "trigger": "付费入口", "expected": "确认", "outside": "host",
                       "reason": "仅原生端注册"},
        }
        self.save_plan()
        self.rows = motion.inventory(self.work, self.record)

    def save_plan(self):
        (self.work / motion.PLAN).write_text(json.dumps(self.plan))

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "data": data})

    def test_mapping_requires_all_indices_and_actual_game(self):
        motion.read_plan(self.work, self.rows, implemented=True)
        for updates, error in [({"items": "2"}, "缺少"), ({"items": "0"}, "越界"),
                               ({"items": "1-2"}, "教学步骤"), ({"items": "1,1"}, "教学步骤"),
                               ({"file": "../index.html"}, "工作区"), ({"file": "new.mjs"}, "真实游戏"),
                               ({"outside": "unused"}, "reason"), ({"outside": "later", "reason": "待补"}, "宿主")]:
            with self.subTest(updates), patch.dict(self.plan["first"], updates):
                self.save_plan()
                with self.assertRaisesRegex(ValueError, error):
                    motion.read_plan(self.work, self.rows, implemented=True)

    def make_shots(self, directory, keys, colors=("black", "yellow")):
        folder = self.work / directory
        folder.mkdir(parents=True, exist_ok=True)
        report = {}
        for key in keys:
            report[key] = []
            for n, color in enumerate(colors, 1):
                name = f"{key}-{n}.png"
                Image.new("RGB", (20, 20), color).save(folder / name, compress_level=n)
                report[key].append({"file": name, "observed": f"第{n}阶段"})
        (folder / "report.json").write_text(json.dumps(report))

    def test_motion_requires_different_pixels_not_png_compression(self):
        folder = "evidence/motion/frames"
        self.make_shots(folder, ["first"], ("black", "black"))
        with self.assertRaisesRegex(ValueError, "可见阶段"):
            motion.frame_receipt(self.work, folder, ["first"])
        self.make_shots(folder, ["first", "second"])
        with self.assertRaisesRegex(ValueError, "相同画面"):
            motion.frame_receipt(self.work, folder, ["first", "second"])
        with self.assertRaisesRegex(ValueError, "待验场景"):
            motion.frame_receipt(self.work, folder, ["first"])

    async def test_real_tool_order(self):
        files = WorkspaceBackend(self.work)
        guard = create_tool_guard(files, self.emit, link_stage="code", motion_events=[])

        async def invoke(name, path="", status="success"):
            request = SimpleNamespace(tool_call={"name": name, "args": {"file_path": path}, "id": "call"})

            async def handler(_):
                if name == "write_file":
                    self.assertIsNone(files.write(path, "计划").error)
                if name == "edit_file":
                    self.assertIsNone(files.edit(path, "初稿", "完成").error)
                return ToolMessage(status=status, content="完成", tool_call_id="call")

            response = await guard.awrap_tool_call(request, handler)
            return response.status

        # 该用例从尚未生成计划的阶段开始，模拟模型首次新建计划。
        (self.work / motion.PLAN).unlink()
        (self.work / "index.html").write_text("初稿")
        self.assertEqual(await invoke("check_motion_plan"), "error")
        self.assertEqual(await invoke("inspect_original_motion", status="error"), "error")
        self.assertEqual(await invoke("write_file", motion.PLAN), "error")
        self.assertEqual(await invoke("inspect_original_motion"), "success")
        self.assertEqual(await invoke("write_file", motion.INDEX), "error")
        self.assertEqual(await invoke("write_file", motion.PLAN), "success")
        self.assertEqual(await invoke("edit_file", "index.html"), "error")
        self.assertEqual(await invoke("check_motion_plan"), "success")
        self.assertEqual(await invoke("edit_file", "index.html"), "success")

    async def test_incremental_code_cannot_overwrite_generated_report(self):
        events = [{"type": kind, "data": {}} for kind in ("original_motion_inspected", "original_motion_planned")]
        guard = create_tool_guard(WorkspaceBackend(self.work), self.emit, link_stage="code", motion_events=events, incremental=True)
        request = SimpleNamespace(tool_call={"name": "write_file", "args": {"file_path": "/workflow/code.md"}, "id": "call"})
        handler = AsyncMock()
        response = await guard.awrap_tool_call(request, handler)
        self.assertEqual(response.status, "error")
        self.assertIn("submit_recovery_review", str(response.content))
        handler.assert_not_awaited()

    async def test_incremental_test_cannot_change_handed_off_scripts(self):
        events = [{"type": "original_motion_inspected", "data": {}},
                  {"type": "file_written", "data": {"path": "tests/new.mjs", "tool": "write_file"}}]
        files = WorkspaceBackend(self.work)
        guard = create_tool_guard(files, self.emit, link_stage="test", motion_events=events, incremental=True)
        (self.work / "tests").mkdir(exist_ok=True)
        (self.work / "tests/smoke.mjs").write_text("已确认脚本")
        (self.work / "tests/new.mjs").write_text("本轮新增")
        for name, allowed in (("tests/smoke.mjs", False), ("tests/new.mjs", True), ("index.html", False),
                              ("tests/fixture.json", False), ("workflow/test.md", False)):
            request = SimpleNamespace(tool_call={"name": "edit_file", "args": {"file_path": name}, "id": "call"})
            def edit(_):
                self.assertIsNone(files.edit(name, "本轮新增", "补测通过").error)
                return ToolMessage(status="success", content="完成", tool_call_id="call")

            handler = AsyncMock(side_effect=edit)
            response = await guard.awrap_tool_call(request, handler)
            self.assertEqual(response.status, "success" if allowed else "error", name)
            self.assertEqual(handler.await_count, int(allowed))

    async def test_production_tool_evidence_bound_to_attempt_and_test(self):
        async def execute(workspace, args, timeout):
            self.assertEqual(workspace, self.work)
            spec = json.loads(args[-1])
            self.assertEqual(spec["keys"], ["first"])
            self.make_shots(spec["directory"], spec["keys"])
            return {"exit_code": 0}
        with (patch.object(import_tools.import_runtime, "import_record", return_value=self.record),
              patch.object(import_tools.import_runtime, "execute", side_effect=execute),
              patch.object(import_tools, "build_manifest", return_value={"sha256": "build"}),
              patch.object(import_tools, "source_fingerprint", return_value="source")):
            tools = {t.name: t for t in import_tools.create_import_tools(self.root, self.work, self.run, self.emit)}
            await tools["inspect_original_motion"].ainvoke({})
            await tools["check_motion_plan"].ainvoke({})
            reply = json.loads(await tools["probe_original_motion"].ainvoke({}))
        self.assertEqual(reply["exit_code"], 0)
        self.emit("validation_completed", "", {"attempt": 1, "source_after": "source", "exit_code": 0,
                                             "build_sha256": "build", "command": "import:check"})
        motion.verify(self.work, self.record, self.run)
        with self.assertRaisesRegex(ValueError, "最终构建"):
            motion.verify(self.work, self.record, {**self.run, "attempt": 2})
        self.run["stage"] = "test"
        with self.assertRaisesRegex(ValueError, "motion-review"):
            motion.verify(self.work, self.record, self.run)
        review = {"first": {"status": "pass", "comparison": "手指位置正确"}}
        report = self.work / motion.REVIEW
        report.write_text(json.dumps(review))
        with self.assertRaisesRegex(ValueError, "second"):
            motion.review(self.work, self.plan)
        review["second"] = {"status": "excluded", "comparison": "平台专有，非 H5"}
        report.write_text(json.dumps(review))
        call = {"id": "review", "name": "write_file", "args": {"file_path": motion.REVIEW, "content": report.read_text()}}
        self.emit("model_completed", "", {"tool_calls": [call]})
        self.emit("graph_update", "", {"message": {"type": "tool", "status": "success", "tool_call_id": "review",
                                                 "content": "Updated file " + motion.REVIEW}})
        motion.verify(self.work, self.record, self.run)
        (self.work / reply["directory"] / "first-2.png").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "取证后"):
            motion.verify(self.work, self.record, self.run)

    def test_uploaded_image_identity_and_content(self):
        sample = b"png"
        sha = hashlib.sha256(sample).hexdigest()
        name = f"mcp-inputs/alice/{sha}/demo.png"
        target = self.root / "ref" / name
        target.parent.mkdir(parents=True)
        target.write_bytes(sample)
        read = _reference_reader(self.root, self.emit, scope="mcp:alice")
        self.assertEqual(read.invoke({"path": name})[0]["mime_type"], "image/png")
        with self.assertRaises(PermissionError):
            _reference_reader(self.root, self.emit, scope="mcp:bob").invoke({"path": name})
        target.write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError, "摘要"):
            read.invoke({"path": name})

    def test_mcp_motion_events_omit_unbounded_payloads(self):
        from app.services.workflow.remote import event_page
        run = {"events": [{"type": "original_motion_probed", "seq": 1, "time": "now", "message": "已核对",
                           "data": {"output": "调试日志", "plan": {"total": 2, "keys": ["first"], "outside": ["second"]},
                                    "attempt": 1, "exit_code": 0, "files": {"report.json": "", "a": "", "b": ""}}}]}
        data = event_page(run, 0, 20)["events"][0]["data"]
        self.assertEqual(data, {"attempt": 1, "exit_code": 0, "total": 2, "scenes": 1, "excluded": 1, "unsampled": 0, "frames": 2})

    def test_motion_report_escapes_captions_and_refuses_missing_evidence(self):
        from importlib.util import module_from_spec, spec_from_file_location
        location = Path(__file__).resolve().parents[2] / "scripts/game-import/motion_report.py"
        spec = spec_from_file_location("motion_report", location)
        report = module_from_spec(spec)
        spec.loader.exec_module(report)
        motion.inspect_original(self.work, self.record, self.emit)
        directory = "evidence/motion/session"
        self.make_shots(directory, ["first"])
        verdict = {"first": {"status": "pass", "comparison": "<script>示例</script>"},
                   "second": {"status": "excluded", "comparison": "外部平台专用"}}
        (self.work / motion.REVIEW).write_text(json.dumps(verdict))
        output = report.render(self.work, directory, "abcd")
        self.assertIn("实测 1 个场景", output)
        self.assertIn("2 张截图", output)
        self.assertNotIn("<script>", output)
        (self.work / directory / "first-1.png").unlink()
        with self.assertRaisesRegex(ValueError, "PNG"):
            report.render(self.work, directory, "abcd")

    def test_unmarked_plan_prefers_numbered_steps_and_resources_over_entry_script(self):
        # 入口脚本同时涉及三类行为，不能据此漏过真正的教学和局内表现。
        rows = [{"kind": kind, "path": "start.lua"} for kind in ("tutorial", "animation", "effect")]
        rows += [{"kind": "tutorial", "path": "config.lua", "step": 0},
                 {"kind": "animation", "path": "hand.spinejson", "duration": 0.7},
                 {"kind": "effect", "path": "hint.particlefx"}]
        groups = {key: {"items": items} for key, items in
                  [("entry", "1-3"), ("guide", "4"), ("hand", "5"), ("hint", "6")]}
        plan = {"keys": list(groups)}
        sampled = motion.select_scenes(groups, plan, rows, "auto")
        self.assertEqual(sampled["keys"], ["guide", "hand", "hint"])
        self.assertEqual(sampled["unsampled"], ["entry"])
        self.assertEqual(motion.select_scenes(groups, plan, rows, ["entry"])["keys"], ["entry"])
        self.assertEqual(motion.select_scenes(groups, plan, rows, None)["keys"], list(groups))

    def test_sampling_retains_scope_but_reviews_only_selected_evidence(self):
        self.plan["second"] = {**self.plan["first"], "items": "2", "priority": True}
        self.save_plan()
        groups, all_items = motion.read_plan(self.work, self.rows, implemented=True)
        summary = motion.select_scenes(groups, all_items, self.rows, "auto")
        self.assertEqual(summary["keys"], ["second"])
        self.assertEqual(summary["unsampled"], ["first"])
        self.assertEqual(summary["total"], 2)
        with self.assertRaises(ValueError):
            motion.select_scenes(groups, all_items, self.rows, ["missing"])
        motion.inspect_original(self.work, self.record, self.emit)
        (self.work / motion.REVIEW).write_text(json.dumps({"second": {"status": "pass", "comparison": "手势可辨"}}))
        motion.review(self.work, groups, unsampled=summary["unsampled"])
        with self.assertRaisesRegex(ValueError, "first"):
            motion.review(self.work, groups)
