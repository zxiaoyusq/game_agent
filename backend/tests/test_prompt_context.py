"""上下文精简只改变单轮输入，不降低资料完整性或验收要求。"""

import hashlib
import json
import unittest
from unittest.mock import AsyncMock, Mock

from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

from app.services.workflow.context_metrics import estimate_request
from app.services.workflow.prompts import build_run_prompts
from app.services.workflow.visual_context import compact_read_history


class PromptContextTests(unittest.TestCase):
    def test_imported_code_and_recovery_only_need_the_current_build(self):
        """静态导出和历史恢复都使用工程自己的构建入口，保留用户指定的素材与 SDK。"""
        source = {"engine": "static-web", "entry": "index.html", "test_command": "npm test",
                  "engine_profile": {"package_form": "web-export"}}
        run = {"stage": "code", "execution_mode": "standalone", "prompt": "增加排行榜并换背景", "attempt": 2,
               "source_import": source, "run_only": True, "verification": "basic", "package_policy": "h5-v1",
               "include_art": True, "capabilities": {"image_service": {"configured": True}},
               "skill_paths": [], "events": []}
        tools = {"generate_art_image", "optimize_game_assets", "validate_imported_project"}
        system, user = build_run_prompts(run, {}, resume=True, tool_names=tools)
        self.assertEqual(json.loads(user)["request"], run["prompt"])
        self.assertNotIn("npm test", user)
        self.assertEqual(source["test_command"], "npm test")
        self.assertIn("releases/game-h5.zip", system)
        self.assertIn("generate_art_image", system)
        self.assertIn("保留原有广告", system)
        recovery = {**run, "link_pipeline": True, "execution_mode": "workflow", "pipeline_id": "pipeline",
                    "motion_required": True, "validation_policy": "incremental-v1",
                    "source_import": {**source, "origin": {"recovery": {"id": "receipt"}}}}
        restored, _ = build_run_prompts(recovery, {}, resume=True, tool_names=tools)
        self.assertIn("同版脚本", restored)
        for instructions in (system, restored):
            self.assertIn("validate_imported_project(action='build')", instructions)
            for old in ("npm run build", "scripts/import-check.mjs", "tests/smoke.mjs", "workflow/code.md",
                        "prepare_import_browser", "probe_import_gameplay", "check_motion_plan", "submit_recovery_review"):
                self.assertNotIn(old, instructions)

    def test_new_code_ignores_template_tests_but_manual_test_still_uses_them(self):
        profile = {"genre": {"label": "消除", "stage_guidance": {"code": "先补双端脚本"}},
                   "framework": {"label": "Canvas", "instructions": "必须双端试玩",
                                 "required_validations": ["npm run build", "npm test", "npm run check"]}}
        run = {"stage": "code", "prompt": "调整关卡", "skill_paths": ["a/SKILL.md"], "run_only": True,
               "production_profile": profile, "verification": "basic"}
        system, _ = build_run_prompts(run, {})
        self.assertIn("按需用 read_skill", system)
        self.assertIn("Canvas", system)
        self.assertIn("npm run build", system)
        self.assertIn("纯静态工程直接交付 dist/index.html", system)
        for old in ("双端", "npm test", "npm run check", "prepare_web_runtime", "workflow/code.md"):
            self.assertNotIn(old, system)
        delivery, _ = build_run_prompts({**run, "stage": "test", "pipeline_id": "pipeline"}, {})
        self.assertIn("直接归档", delivery)
        self.assertNotIn("workflow/test.md", delivery)
        manual, _ = build_run_prompts({**run, "stage": "test", "verification": "full"}, {})
        self.assertIn("npm test", manual)
        self.assertIn("prepare_web_runtime", manual)
        self.assertIn("workflow/test.md", manual)

    def test_retry_keeps_original_ads_despite_legacy_policy_and_inventory(self):
        """恢复旧工单只保留本轮用户授权，不再注入自动盘点与清理步骤。"""
        run = {"stage": "code", "execution_mode": "standalone", "prompt": "增加排行榜", "attempt": 2,
               "source_import": {"engine": "static-web"}, "ad_policy": "placeholders-v1",
               "ad_inventory": {"files": ["old-sdk.js"]}, "last_error": "发现旧广告 SDK",
               "skill_paths": [], "events": []}
        system, user = build_run_prompts(run, {"brief": "曾经要求去广告"}, resume=True)
        self.assertEqual(json.loads(user)["request"], "增加排行榜")
        self.assertIn("未指定时保留原有广告", system)
        self.assertIn("取消默认清广告要求", system)
        for text in ("发现广告必须清除", "ad-slots.json", "old-sdk.js"):
            self.assertNotIn(text, system + user)

    def test_only_current_stage_and_real_entries_reach_the_model(self):
        # 旧报告、未选的资料和整个源文件清单都不应扩大本次输入。
        other = "其他阶段的大段内容" * 500
        project = {"name": "示例", "brief": "接手原工程", "references": ["过期.zip"],
                   "production_plan": {"art": other}, "pipeline": {"repair_cycles": 1, "events": [other]}}
        run = {"stage": "prototype", "prompt": "完成本轮规划", "references": ["新图.png"],
               "source_import": {"engine": "static-web", "entry": "game/index.html", "manifest": other,
                                 "engine_profile": {"source_engine": "unity", "package_form": "web-export"}},
               "skill_paths": ["a/SKILL.md"], "skill_snapshot": [], "skill_resources": [{"path": "a/a.md"}],
               "skill_selection": {"items": [{"path": "a/SKILL.md", "resource_paths": ["a/a.md", "missing"]}],
                                   "recommended": [other]}}
        system, user = build_run_prompts(run, project, tool_names={"read_reference", "read_skill_resource"})
        data = json.loads(user)
        self.assertEqual(data["project"]["references"], ["新图.png"])
        self.assertEqual(data["project"]["pipeline"], {"repair_cycles": 1})
        self.assertEqual(data["project"]["source_import"]["entry"], "game/index.html")
        self.assertEqual(data["optional_resources"], ["a/a.md"])
        self.assertIn("read_reference", system)
        for forbidden in (other, "过期.zip", "generate_art_image", "export_unity_web_assets", "npm test"):
            self.assertNotIn(forbidden, user + system)

    def test_no_test_and_existing_art_do_not_request_scripts_or_images(self):
        run = {"stage": "code", "execution_mode": "standalone", "skill_paths": [],
               "include_art": True, "verification": "none", "prompt": "改关卡并换皮，只用现有素材，不测试",
               "skill_selection": {"context": {"image_generation": False}}}
        system, user = build_run_prompts(run, {}, tool_names={"process_art_image"})
        self.assertEqual(json.loads(user)["request"], run["prompt"])
        self.assertIn("同一工程副本", system)
        self.assertIn("只使用已有素材", system)
        self.assertIn("未验收", system)
        for forbidden in ("generate_art_image", "验收脚本", "run_validation", "prepare_web_runtime"):
            self.assertNotIn(forbidden, system)

    def test_resume_tracks_only_unread_inputs_and_current_receipts(self):
        digest = hashlib.sha256(b"abc").hexdigest()
        run = {"stage": "code", "prompt": "继续", "attempt": 2, "last_error": "索引缺失" + "x" * 3000,
               "milestones": [{"name": "R1"}, {"name": "R2"}], "milestone_index": 1, "milestone_start_seq": 2,
               "skill_paths": ["a"], "skill_snapshot": [{"path": "a", "sha256": digest, "total_chars": 3}],
               "knowledge_snapshot": [{"path": "b", "sha256": digest, "content": "abc"}],
               "events": [
                   {"seq": 1, "type": "file_written", "data": {"path": "old", "sha256": digest}},
                   {"seq": 2, "type": "validation_completed", "data": {"command": "旧版", "attempt": 2, "exit_code": 0}},
                   {"seq": 3, "type": "file_written", "data": {"path": "new", "sha256": digest}},
                   {"seq": 4, "type": "validation_completed", "data": {"command": "旧轮", "attempt": 1, "exit_code": 0}},
                   {"seq": 5, "type": "validation_completed", "data": {"command": "测试", "attempt": 2, "exit_code": 1}},
                   {"seq": 6, "type": "skill_read", "data": {"path": "a", "sha256": digest, "offset": 0, "end": 3,
                                                             "frozen": True}},
                   {"seq": 7, "type": "knowledge_read", "data": {"path": "b", "sha256": digest, "offset": 1, "end": 3}},
               ]}
        system, user = build_run_prompts(run, {}, resume=True)
        self.assertNotIn("selected_skills", json.loads(user))
        self.assertIn('"pending_knowledge":["b"]', system)
        self.assertIn('"recent_writes":["new"]', system)
        self.assertIn('"checks":{"测试":1}', system)
        self.assertIn("索引缺失", system)
        self.assertNotIn("x" * 1100, system + user)
        self.assertNotIn("旧轮", system)
        self.assertNotIn("旧版", system)


class ReadHistoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_projection_keeps_ids_latest_batch_questions_and_original_receipts(self):
        messages = [HumanMessage("游戏需求")]

        def add(name, identifier, text, status="success"):
            messages.append(AIMessage("", tool_calls=[{"id": identifier, "name": name, "args": {"path": identifier}}]))
            messages.append(ToolMessage(text, name=name, tool_call_id=identifier, status=status))

        add("read_game_knowledge", "a", "重复" * 400)
        add("read_skill_resource", "b", "旧" * 3800)
        add("read_file", "c", "失败" * 2000, "error")
        add("request_user_input", "d", "决定" * 2000)
        add("read_game_knowledge", "e", "重复" * 400)
        add("read_file", "f", "本批" * 25000)
        receive = AsyncMock(return_value=ModelResponse(result=[]))
        await compact_read_history.awrap_model_call(ModelRequest(model=Mock(), messages=messages), receive)
        projected = receive.await_args.args[0].messages
        self.assertEqual([m.tool_call_id for m in projected if m.type == "tool"], list("abcdef"))
        self.assertIn("结果 e", projected[2].text)
        self.assertIn("首尾节选", projected[4].text)
        self.assertEqual(projected[5:], messages[5:])
        self.assertEqual(len(messages[4].text), 3800)
        self.assertEqual(messages[2].text, messages[10].text)

    def test_estimates_keep_only_numeric_diagnostics(self):
        messages = [SystemMessage("系统"), HumanMessage("首条"), AIMessage("历史"), HumanMessage("补充")]
        fields = estimate_request(messages, [{"name": "example"}])
        self.assertTrue(all(type(value) is int and value > 0 for value in fields.values()))
        self.assertEqual(fields["context_tool_count"], 1)
        self.assertNotIn("estimated_tool_tokens", estimate_request(messages, None))
        self.assertLess(estimate_request(messages[:3], [])["estimated_history_tokens"],
                        fields["estimated_history_tokens"])
