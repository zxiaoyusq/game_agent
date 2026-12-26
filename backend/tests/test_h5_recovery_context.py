"""隔离核对恢复技能的冻结、执行提示和模型请求副本，不连接生产服务。"""

import base64
import hashlib
import json
import shutil
import tempfile
from pathlib import Path
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, Mock

from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.services.workflow import prompts, run_requests, skill_inputs, skill_routing, validation, visual_context

ROOT = Path(__file__).resolve().parents[2]
ENTRY = skill_routing.H5_RECOVERY


def recovery_project():
    return {
        "name": "新工程", "brief": "按上传的同版工程做局内换皮", "link_pipeline": True,
        "references": ["mcp-inputs/demo/frame.png"],
        "source_import": {
            "engine": "static-web", "engine_profile": {"source_engine": "defold"},
            "origin": {"recovery": {"source_engine": "defold", "requested_stage": "art", "title": "测试原包"}},
        },
        "pipeline": {"validation_policy": "incremental-v1"},
    }


def recovery_run(project, stage="test"):
    return dict(stage=stage, prompt="只测试新增反馈", link_pipeline=True, autonomous=True, events=[],
                skill_paths=[ENTRY], source_import=project["source_import"], validation_policy="incremental-v1",
                motion_required=True, motion_samples="auto")


class RecoverySkillTests(TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.docs = self.root / "skill/docs"
        for package in ["h5-recovery", "existing-game-iteration"]:
            shutil.copytree(ROOT / "skills" / package, self.docs / package)
        self.skills = skill_inputs.list_skills(self.root)
        self.project = recovery_project()

    def test_short_entry_and_references_are_frozen_without_reading_all(self):
        for stage in ("prototype", "art", "code", "test"):
            with self.subTest(stage=stage):
                plan = skill_routing.plan_skill_selection(self.project, stage, "生成图片、换肤", self.skills)
                self.assertEqual(plan["selected_paths"], [ENTRY])
                self.assertEqual(plan["warnings"], [])
        dest = self.root / "frozen"
        run = skill_inputs.freeze_skill_inputs([ENTRY], self.skills, self.root, dest)
        run.update(skill_paths=[ENTRY], events=[])
        shutil.rmtree(self.docs)
        self.assertLessEqual(run["skill_snapshot"][0]["total_chars"], 2000)
        with self.assertRaisesRegex(ValueError, "读取"):
            validation.verify_skill_reads(run, dest)
        content, evidence = skill_inputs.read_frozen_skill(run, ENTRY, dest, entry=True)
        self.assertEqual(hashlib.sha256(content.encode()).hexdigest(), evidence["sha256"])
        run["events"].append({"type": "skill_read", "data": evidence})
        validation.verify_skill_reads(run, dest)
        # 配套资料无需全部读完，选中后仍能从本次归档逐份校验。
        plans = [item["path"] for item in run["skill_resources"] if "/references/" in item["path"]]
        self.assertEqual(len(plans), 7)
        for path in plans:
            text, digest = skill_inputs.read_frozen_skill(run, path, dest)
            self.assertEqual(hashlib.sha256(text.encode()).hexdigest(), digest["sha256"])

    def test_route_uses_the_actual_project_and_limits_suggestions(self):
        plan = skill_routing.plan_skill_selection
        # 恢复依据为已核验的交接记录，不能依靠已删除的流水线字段。
        source = self.project["source_import"]
        recovered = plan({"source_import": source}, "code", "换皮", self.skills)
        self.assertEqual(recovered["selected_paths"], [ENTRY])
        ordinary = plan({"source_import": {**source, "origin": {}}}, "code", "换皮", self.skills)
        self.assertEqual(ordinary["selected_paths"], [skill_routing.ITERATION])
        fallback = plan(self.project, "test", "", [item for item in self.skills if item["path"] != ENTRY])
        self.assertEqual(fallback["selected_paths"], [skill_routing.ITERATION])
        with self.assertRaisesRegex(ValueError, "规范不能排除"):
            plan(self.project, "code", "换皮", self.skills, exclude_paths=[ENTRY])

    def test_recovery_recommends_art_guidance_but_does_not_force_it(self):
        library = self.skills + [{"path": p} for p in (skill_routing.ART, skill_routing.ART_STYLE,
                                                      skill_routing.IMAGE, skill_routing.SKINNING)]
        plan = skill_routing.plan_skill_selection(
            self.project, "code", "换肤", library,
            task_route={"art_request": "换肤", "categories": ["art"], "skill_paths": [skill_routing.IMAGE]})
        self.assertEqual(plan["selected_paths"], [ENTRY])
        self.assertTrue(plan["context"]["include_art"])
        self.assertTrue(0 < len(plan["recommended_paths"]) <= 3)
        self.assertNotIn(ENTRY, plan["recommended_paths"])

    def test_short_prompts_do_not_echo_history_or_discard_failures(self):
        history = "过期的全量报告" * 10000
        self.project.update(pipeline_history=[history], production_plan={"old": history})
        run = recovery_run(self.project)
        run.update(revision_brief=run["prompt"], h5_base={"renderer": "canvas", "sha256": history},
                   change_scope={"paths": [f"res/{i}.png" for i in range(45)], "focus": ["tap"], "risk": "shared"},
                   upstream_decisions=[{"stage": "code", "decision": "保留界面", "options": [history]}],
                   last_error="读取 guide 失败", motion_samples=["tap"], skill_selection={"old": history})
        system, raw = prompts.build_run_prompts(run, self.project, resume=True)
        payload = json.loads(raw)
        self.assertLess(len(system + raw), 2500)
        self.assertEqual(raw.count(run["prompt"]), 1)
        self.assertEqual(payload["motion_samples"], ["tap"])
        self.assertEqual(payload["change_scope"]["path_count"], 45)
        self.assertEqual(len(payload["change_scope"]["paths"]), 24)
        self.assertEqual(payload["change_scope"]["focus"], ["tap"])
        self.assertEqual(payload["last_error"], run["last_error"])
        self.assertEqual(payload["upstream_decisions"][0]["decision"], "保留界面")
        self.assertEqual(payload["project"]["references"], self.project["references"])
        self.assertNotIn(self.project["brief"], raw)
        self.assertNotIn("prepare_project_environment", system)
        self.assertNotIn("probe_import_gameplay", system)
        self.assertIn("submit_recovery_review", system)
        self.assertIn("probe_original_motion", system)
        self.assertNotIn("action='build'", system)
        self.assertEqual(len(run["change_scope"]["paths"]), 45)

    def test_new_initial_task_preserves_brief_and_resume_uses_verified_reads(self):
        run = recovery_run(self.project, "code")
        run.update(skill_snapshot=[{"path": ENTRY, "sha256": "abc", "total_chars": 123}])
        system, raw = prompts.build_run_prompts(run, self.project)
        payload = json.loads(raw)
        self.assertEqual(payload["project"]["brief"], self.project["brief"])
        self.assertEqual(payload["selected_skills"], [ENTRY])
        self.assertNotIn("probe_original_motion", system)
        self.assertNotIn("action='check'", system)
        run["events"] = [{"type": "skill_read", "data": {
            "path": ENTRY, "sha256": "abc", "frozen": True, "offset": 0, "end": 123,
        }}]
        _, resumed = prompts.build_run_prompts(run, self.project, resume=True)
        self.assertEqual(json.loads(resumed)["selected_skills"], [])
        run["events"][0]["data"]["end"] = 122
        _, incomplete = prompts.build_run_prompts(run, self.project, resume=True)
        self.assertEqual(json.loads(incomplete)["selected_skills"], [ENTRY])
        # 未切换交付策略的历史运行仍能还原原有提示。
        run.pop("validation_policy")
        old, _ = prompts.build_run_prompts(run, self.project, resume=True)
        self.assertIn("probe_import_gameplay", old)
        self.assertIn("probe_original_motion", old)
        self.assertNotIn("submit_recovery_review", old)

    def test_renewal_uses_delivered_game_without_installing_another_base(self):
        self.project.update(id="demo", stages=[], current_version={"run_id": "prior"})
        request = run_requests.RunRequest(
            project_id="demo", stage_id="code", prompt="修复教学", skill_paths=[], skill_mode="auto",
            excluded_skill_paths=None, request_id=None, request_scope="test", model_provider=None,
            model_id=None, execution_mode="standalone",
            task_route={"target": "code", "base_run_id": "prior"}, runtime_only=False)
        run = run_requests.prepare_run(request, self.project, model={"model_id": "test", "model_provider": "test"},
                                       skills=self.skills, submission=None)
        self.assertEqual(run["skill_paths"], [ENTRY])
        self.assertNotIn("h5_base", run)
        self.assertEqual(run["prompt"], "修复教学")
        self.assertEqual(run["task_route"]["base_run_id"], "prior")
        self.assertFalse(run["auto_publish"])


class RecoveryContextTests(IsolatedAsyncioTestCase):
    async def project(self, messages, incremental=True):
        workspace = Path(self.enterContext(tempfile.TemporaryDirectory()))
        emit = Mock()
        adapter = visual_context.create_visual_context_adapter(workspace, emit, recovery_stage="test",
                                                              incremental=incremental)
        receive = AsyncMock(return_value=ModelResponse(result=[]))
        request = ModelRequest(model=Mock(), messages=messages)
        await adapter.awrap_model_call(request, receive)
        return receive.await_args.args[0].messages, emit

    async def test_old_reads_are_shortened_without_losing_latest_batch_or_diagnostics(self):
        old = "首行\n" + "旧记录" * 2000 + "尾行"
        newest = "单次主动请求" * 10000
        messages = [
            AIMessage(content="", tool_calls=[{"id": "old", "name": "read_file", "args": {"file_path": "logic.lua"}}]),
            ToolMessage(content=old, name="read_file", tool_call_id="old"),
            ToolMessage(content=old, name="validate_imported_project", tool_call_id="test"),
            ToolMessage(content=old, name="grep", status="error", tool_call_id="error"),
            AIMessage(content="再核对一次"),
            ToolMessage(content=newest, name="read_file", tool_call_id="current"),
        ]
        projected, _ = await self.project(messages)
        self.assertIn("logic.lua", projected[1].content)
        self.assertLess(len(projected[1].content), 800)
        self.assertEqual(messages[1].content, old)
        self.assertEqual(projected[2:], messages[2:])
        self.assertEqual((await self.project(messages, incremental=False))[0], messages)

    async def test_deduplicates_tool_images_by_content_and_keeps_active_pixels(self):
        encoded = base64.b64encode(b"same").decode()
        png = {"type": "image", "mime_type": "image/png", "base64": encoded}
        url = {"type": "image_url", "image_url": {"url": "data:image/png;base64," + encoded}}
        different = {**png, "base64": base64.b64encode(b"else").decode()}
        messages = [HumanMessage(content=[png])]
        for key, block in [("first", png), ("second", different), ("last", url)]:
            messages.append(AIMessage(content="", tool_calls=[{"id": key, "name": "read_file", "args": {}}]))
            messages.append(ToolMessage(content=[block], name="read_file", tool_call_id=key))
        snapshot = [m.model_dump() for m in messages]
        projected, emit = await self.project(messages)
        self.assertEqual([m.model_dump() for m in messages], snapshot)
        self.assertEqual(projected[0].content, [png])
        self.assertIn("last", projected[2].content[0]["text"])
        self.assertEqual(projected[4].content, [different])
        self.assertEqual(projected[-1].content, [url])
        self.assertEqual(emit.call_args.args[2]["after_bytes"], len(encoded) * 2)
        legacy, emit = await self.project(messages, incremental=False)
        self.assertEqual(legacy[2].content, [png])
        emit.assert_not_called()

    async def test_large_identical_reads_are_merged_without_removing_failures_or_validations(self):
        content = "同一份冻结清单" * 256
        messages = [
            ToolMessage(content=content, name="read_file", tool_call_id="old"),
            ToolMessage(content=content, name="read_file", tool_call_id="error", status="error"),
            ToolMessage(content=content, name="validate_imported_project", tool_call_id="check"),
            ToolMessage(content=content, name="read_file", tool_call_id="new"),
        ]
        projected, _ = await self.project(messages)
        self.assertIn("new", projected[0].content)
        self.assertEqual([m.content for m in projected[1:]], [content] * 3)
        self.assertEqual(messages[0].content, content)
