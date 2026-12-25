"""用真实消息协议验证搜索历史的请求投影，不修改检查点和最新一批回执。"""

import json
import unittest
from unittest.mock import AsyncMock, Mock

from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.services.workflow.visual_context import compact_read_history


def batch(*items):
    """模拟一次模型调用及其配对的工具结果。"""
    calls = [{"name": name, "id": key, "args": args} for key, name, args, _ in items]
    return [AIMessage("", tool_calls=calls), *[
        ToolMessage(text, name=name, tool_call_id=key) for key, name, _, text in items
    ]]


class SearchHistoryTests(unittest.IsolatedAsyncioTestCase):
    async def project(self, messages):
        before = [m.model_dump() for m in messages]
        receive = AsyncMock(return_value=ModelResponse(result=[]))
        await compact_read_history.awrap_model_call(ModelRequest(model=Mock(), messages=messages), receive)
        projected = receive.await_args.args[0].messages
        self.assertEqual([m.model_dump() for m in messages], before)
        self.assertEqual([m.tool_call_id if m.type == "tool" else m for m in projected],
                         [m.tool_call_id if m.type == "tool" else m for m in messages])
        return projected

    async def test_grep_keeps_match_in_middle_of_long_line_and_actual_path(self):
        raw = ("/src/one.js:\n  8- 前文\n  9: [345 chars clipped] " + "a" * 970
               + "obj.Widget() + 4" + "b" * 1010 + " [398 chars clipped]\n"
               + "/src/two.js:\n  23: anotherWidget()")
        args = {"path": "/src", "pattern": "widget", "ignore_case": True}
        messages = batch(("old", "grep", args, raw)) + batch(("last", "read_file", {}, "x" * 48_000))
        result = await self.project(messages)
        self.assertIn("/src/one.js:9", result[1].text)
        self.assertIn("obj.Widget() + 4", result[1].text)
        self.assertIn("/src/two.js:23", result[1].text)
        self.assertLess(len(result[1].text), 512)
        self.assertEqual(result[-1], messages[-1])

    async def test_only_older_successful_searches_are_deduplicated(self):
        raw = "/src/main.js:\n  1: " + "a" * 160
        args = {"pattern": "a"}
        messages = [HumanMessage("检查代码")]
        messages += batch(("a", "grep", args, raw), ("b", "edit_file", {}, raw))
        messages += batch(("c", "grep", args, raw))
        messages[-1].status = "error"
        messages += batch(("d", "grep", args, raw), ("e", "grep", args, raw))
        result = await self.project(messages)
        self.assertIn("结果 e", result[2].text)
        self.assertLess(len(result[2].text), len(raw))
        self.assertEqual(result[3:], messages[3:])

    async def test_short_misses_and_recent_hits_do_not_expand(self):
        miss = "No matches found"
        recent = "/src/app.js:\n  1: " + "x" * 2000
        messages = batch(("a", "grep", {"pattern": "q"}, miss), ("b", "grep", {"pattern": "x"}, recent))
        messages += batch(("c", "grep", {"pattern": "z"}, miss))
        self.assertEqual(await self.project(messages), messages)

    async def test_bundle_keeps_version_keywords_and_continuation(self):
        page = {"path": "src/main.js", "sha256": "b" * 64, "offset": 88, "chars": 18000,
                "first_offsets": {"x": 600, "y": -1}, "next_offset": 13000, "returned": 2,
                "matches": [{"offset": i, "context": "x" * 1024} for i in (600, 9000)]}
        text = json.dumps(page)
        args = {"file_path": "/src/main.js", "patterns": ["x", "y"]}
        messages = batch(("a", "inspect_bundle", args, text), ("b", "inspect_bundle", args, "旧" * 3000))
        messages += batch(("last", "read_file", {}, "x" * 48_000))
        result = await self.project(messages)
        summary = json.loads(result[1].text)
        for key in ("path", "sha256", "first_offsets", "next_offset", "offset"):
            self.assertEqual(summary[key], page[key])
        self.assertEqual(summary["match_offsets"], [600, 9000])
        self.assertNotIn("context", summary)
        self.assertIn("首尾节选", result[2].text)
