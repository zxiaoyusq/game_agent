"""通过真实 MCP 握手验证运行增量、问题分页和产物正文分页互相独立。"""

import json
import unittest

from app.services.workflow import engine
from tests import test_mcp


class MCPReadViewTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def test_model_timeout_keeps_original_duration_and_paginates_safe_diagnostics(self):
        run = {"id": "poll-timeout", "project_id": self.project["id"], "stage": "code", "status": "failed",
               "attempt": 1, "execution_mode": "standalone", "progress": 85, "artifacts": [], "error": "Request timed out.",
               "created_at": "2026-12-09T01:00:00Z", "updated_at": "2026-12-09T01:25:00Z", "events": []}
        for stamp, kind, data in [
            ("01:00:00", "model_started", {"model": "demo", "call_id": "call-1", "messages": 66, "graph_step": 40}),
            ("01:20:01", "model_error", {"call_id": "call-1", "error": run["error"], "content": "不应返回的诊断正文"}),
            ("01:20:02", "failed", {"error": run["error"]}),
        ]:
            run["events"].append({"seq": len(run["events"]) + 1, "type": kind, "message": "事件",
                                  "time": "2026-12-09T" + stamp + "Z", "data": data})
        engine.save("runs", run)
        async with self.client() as client:
            page = await self.call(client, "get_run", run_id=run["id"], after_event=1, event_limit=1)
        activity = page["activity"]
        self.assertIsNone(page["progress"])
        self.assertEqual((activity["phase"], activity["error_kind"], activity["graph_step"]),
                         ("model_inference", "model_timeout", 40))
        self.assertEqual((activity["elapsed_seconds"], activity["messages"], activity["call_id"]), (1201, 66, "call-1"))
        self.assertEqual(page["events"][0]["data"]["elapsed_seconds"], 1201)
        self.assertNotIn("不应返回的诊断正文", json.dumps(page, ensure_ascii=False))

    async def test_run_poll_combines_incremental_events_and_pending_questions(self):
        run = {"id": "poll-views", "project_id": self.project["id"], "stage": "art", "status": "awaiting_input",
               "execution_mode": "standalone", "attempt": 3, "progress": 40, "events": [], "artifacts": [],
               "skill_paths": ["art/SKILL.md"], "skill_snapshot": [{"path": "art/SKILL.md", "version": "1"}],
               "interrupts": [{"id": f"q-{i}", "value": {"question": f"问题 {i}"}} for i in range(22)]}
        engine.save("runs", run)
        engine.event(run["id"], "skill_read", "已读取美术技能", {"path": "art/SKILL.md", "frozen": True})
        engine.event(run["id"], "graph_update", "图已更新", {"model_context": "仅存于检查点"})
        async with self.client() as client:
            status = await self.call(client, "get_run", run_id=run["id"])
            self.assertTrue(status["requires_input"])
            self.assertEqual((status["event_cursor"], status["interrupt_count"], status["next_question_offset"]), (2, 22, 20))
            for name in ("events", "next_event_cursor", "skill_selection", "skill_snapshot", "skill_reads"):
                self.assertNotIn(name, status)

            # 一次返回日志首条和问题末页；事件的持久序号、问题的条数各走自己的翻页参数。
            joined = await self.call(client, "get_run", run_id=run["id"], after_event=0, event_limit=1,
                                     question_offset=status["next_question_offset"], question_limit=2)
            self.assertEqual([item["id"] for item in joined["interrupts"]], ["q-20", "q-21"])
            self.assertEqual(joined["next_question_offset"], 22)
            self.assertFalse(joined["has_more_interrupts"])
            self.assertEqual(joined["next_event_cursor"], 1)
            self.assertTrue(joined["has_more_events"])
            tail = await self.call(client, "get_run", run_id=run["id"], after_event=joined["next_event_cursor"])
            self.assertEqual([event["seq"] for event in tail["events"]], [2])
            self.assertFalse(tail["has_more_events"])
            self.assertNotIn("仅存于检查点", json.dumps(tail, ensure_ascii=False))

            idle = await self.call(client, "get_run", run_id=run["id"], after_event=tail["next_event_cursor"])
            self.assertEqual((idle["events"], idle["next_event_cursor"]), ([], 2))
            engine.event(run["id"], "test", "检查点已继续")
            engine.set_status(run["id"], "completed")
            finished = await self.call(client, "get_run", run_id=run["id"], after_event=idle["next_event_cursor"],
                                       question_offset=22, include_details=True)
            self.assertEqual([event["seq"] for event in finished["events"]], [3])
            self.assertEqual(finished["interrupts"], [])
            self.assertFalse(finished["requires_input"])
            self.assertEqual(finished["skill_snapshot"], run["skill_snapshot"])
            self.assertEqual(finished["skill_reads"][0]["path"], "art/SKILL.md")

    async def test_artifact_list_position_and_text_character_position_are_independent(self):
        run_id = "read-views"
        text = "棋盘🎲与é"
        workspace = engine.resolve_workspace(self.project["workspace"])
        report = workspace / "workflow/test.md"
        report.parent.mkdir(parents=True)
        report.write_text(text, encoding="utf-8")
        run = {"id": run_id, "project_id": self.project["id"], "stage": "test", "events": [], "artifacts": []}
        engine.save("runs", run)
        run["artifacts"] = engine.collect_artifacts(run_id, workspace, {})
        engine.save("runs", run)
        async with self.client() as client:
            listed = await self.call(client, "query_artifacts", run_id=run_id, text_offset=100, text_limit=1)
            self.assertEqual((listed["offset"], listed["next_offset"], listed["total"]), (0, 1, 1))
            artifact, = listed["items"]
            self.assertNotIn("text", artifact)
            detail = await self.call(client, "query_artifacts", run_id=run_id, artifact_id=artifact["id"],
                                     offset=100, limit=1, text_offset=1, text_limit=2)
            self.assertEqual((detail["text"], detail["text_offset"], detail["next_text_offset"]), ("盘🎲", 1, 3))
            self.assertTrue(detail["has_more_text"])
            self.assertEqual(detail["download_url"], artifact["download_url"])
            final = await self.call(client, "query_artifacts", run_id=run_id, artifact_id=artifact["id"],
                                    text_offset=detail["next_text_offset"])
            self.assertEqual(final["text"], "与é")
            self.assertFalse(final["has_more_text"])
            end = await self.call(client, "query_artifacts", run_id=run_id, artifact_id=artifact["id"], text_offset=200)
            self.assertEqual((end["text"], end["next_text_offset"]), ("", len(text)))
