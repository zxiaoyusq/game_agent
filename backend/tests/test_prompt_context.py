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
