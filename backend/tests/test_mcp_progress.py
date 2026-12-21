"""用合成回执核对 MCP 进展、增量封面和旧历史；不启动服务或调用模型。"""

import json
import tempfile
import unittest
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from fastmcp import Client, FastMCP

from app.mcp.task_tools import register_task_tools
from app.services.workflow import engine, remote, run_postgres, run_store
from app.services.workflow.run_activity import activity_fields, activity_state


def event(seq, kind, **data):
    return {"seq": seq, "type": kind, "time": f"2026-06-08T01:{seq // 60:02}:{seq % 60:02}Z",
            "message": "运行事件", "data": data}


def sample(*events, status="running", **fields):
    return {"id": "progress", "project_id": "demo", "stage": "code", "status": status,
            "execution_mode": "standalone", "created_at": "2026-06-08T01:00:00Z", "artifacts": [],
            "progress": 80, "events": list(events), **fields}


class MCPProgressTests(unittest.IsolatedAsyncioTestCase):
    async def test_summary_old_page_caught_up_and_details(self):
        # 真实工具走进程内传输；只用测试进程挂载的离线运行库。
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(engine, "STORE", Path(root)))
        engine.save("projects", {"id": "demo"})
        server = FastMCP("进展测试")
        register_task_tools(server, lambda: SimpleNamespace(project_ids=["demo"]), public_url="",
                            run_view=remote.run_view, standalone_tasks=None, image_jobs=None, tickets=None)
        write = event(3, "file_written", path="src/game.ts", sha256="a" * 64, tool="edit_file", call_id="edit")
        run = sample(event(1, "skill_read", path="game/SKILL.md", content="私有正文"), write,
                     event(4, "model_completed", content="私有正文"),
                     event(8, "tool_started", tool="extract_reference_asset", call_id="material"))
        engine.save("runs", run)

        async with Client(server) as client:
            async def get(**options):
                return (await client.call_tool("get_run", {"run_id": run["id"], **options})).data

            with patch.object(run_store, "load", side_effect=AssertionError("轮询不得全量加载")):
                summary = await get()
                first = await get(after_event=0, event_limit=1)
                caught = await get(after_event=8)
            details = await get(after_event=1, event_limit=1, include_details=True)

        self.assertNotIn("events", summary)
        self.assertNotIn("work_progress", activity_fields(run))
        self.assertEqual((first["next_event_cursor"], first["has_more_events"]), (1, True))
        self.assertEqual((caught["events"], caught["next_event_cursor"], caught["has_more_events"]), ([], 8, False))
        self.assertEqual(details["events"][0]["data"]["path"], "src/game.ts")
        self.assertEqual(details["skill_reads"][0]["path"], "game/SKILL.md")
        for page in (summary, first, caught, details):
            self.assertEqual(page["work_progress"], {
                "last_work": "已写入文件：src/game.ts", "last_work_at": write["time"],
                "last_work_type": "file_written", "last_work_seq": 3, "current_action": "正在提取参考素材",
                "blocked_reason": None, "stalled": False,
            })
            self.assertEqual(page["event_cursor"], 8)
            self.assertIsNone(page["progress"])
            self.assertNotIn("私有正文", str(page))
        self.assertEqual(engine.load("runs", run["id"]), run)


class WorkEvidenceTests(unittest.TestCase):
    def test_old_postgres_header_filters_receipts_and_stops_at_resume(self):
        # 旧封面没有工作字段，最近一次回执之后连续 53 条都是模型和图更新。
        db = Mock()
        row = ("progress", "demo", None, 317, 317, None, None)
        write = event(264, "file_written", path="game.js", sha256="a" * 64, note="旧值\x00")
        events = [write] + [event(n, "graph_update" if n % 2 else "model_completed", content="私有正文\x00")
                            for n in range(265, 318)]
        # 旧封面已有最新操作，缺少的只是工作回执摘要。
        old = activity_state(sample(*events))
        old.pop("work")
        db.execute.return_value = [(json.dumps(write),)]
        with (patch.object(run_postgres, "_locked_run", return_value=nullcontext((db, row))) as locked,
              patch.object(run_postgres, "_header", return_value=sample(_activity_state=old)),
              patch.object(run_postgres, "_event_window", return_value=([], events[-1]))):
            run, page, last, _ = run_postgres.page("progress", 317, 1)
        locked.assert_called_once_with("progress", read_only=True)
        query, (_, kinds) = db.execute.call_args.args
        self.assertIn("LIMIT 512", query)
        self.assertIn("left(entry,", query)
        self.assertNotIn("::json", query)
        self.assertTrue({"file_written", "resumed"} <= set(kinds))
        self.assertTrue({"graph_update", "model_completed", "model_started"}.isdisjoint(kinds))
        self.assertEqual((page, last), ([], 317))
        summary = remote.run_view(run, include_details=False)["work_progress"]
        self.assertEqual(summary["last_work_seq"], 264)
        self.assertEqual(remote.run_view(sample(*events), include_details=True)["work_progress"], summary)
        self.assertNotIn("work", old)
        db.execute.return_value = [(json.dumps(event(300, "resumed")),), (json.dumps(write),)]
        self.assertNotIn("last", run_postgres._legacy_activity(db, "progress", None)["work"])

    def test_evidence_is_not_renewed_by_replays_empty_reads_or_inference(self):
        read = {"archive": "/internal/pack.zip", "member": "private/path.txt", "offset": 0,
                "end": 32, "sha256": "a" * 64, "content": "私有正文"}
        run = sample(event(1, "reference_archive_read", **read),
                     event(2, "reference_archive_read", **read),
                     event(3, "reference_archive_read", **{**read, "offset": 32}),
                     event(4, "reference_asset_copied", reused=True, path="a.png", sha256="b" * 64),
                     event(5, "validation_completed", command="npm test", exit_code=0, source_after="v1", reused_from_attempt=1),
                     event(6, "validation_completed", command="npm test", exit_code=0),
                     event(7, "model_started", call_id="m", prompt="私有正文"))
        view = remote.run_view(run, after_event=0)
        progress = view["work_progress"]
        self.assertEqual((progress["last_work_seq"], progress["last_work_type"]), (1, "reference_archive_read"))
        self.assertIn("推理", progress["current_action"])
        self.assertFalse(progress["stalled"])
        self.assertTrue(view["events"][4]["data"]["reused"])
        for text in (read["archive"], read["member"], read["content"]):
            self.assertNotIn(text, str(view))

    def test_material_and_validation_errors_until_corrected(self):
        run = sample(event(1, "tool_error", tool="extract_reference_asset", call_id="a",
                           error="包内不存在指定文件：/internal/input", arguments={"member": "不可见"}))
        view = remote.run_view(run, after_event=0)
        self.assertIsNone(view["work_progress"]["last_work"])
        self.assertIn("取材失败", view["work_progress"]["blocked_reason"])
        self.assertIn("未找到", view["events"][0]["data"]["reason"])
        run["events"].extend([
            event(2, "reference_asset_copied", path="public/assets/a.png", sha256="b" * 64, archive="/internal/pack"),
            event(3, "validation_completed", command="npm test", exit_code=1, output="不可见"),
        ])
        view = remote.run_view(run, after_event=0)
        self.assertIn("public/assets/a.png", view["work_progress"]["last_work"])
        self.assertIn("验证失败", view["work_progress"]["blocked_reason"])
        self.assertEqual(view["events"][-1]["data"]["error_kind"], "validation_error")
        self.assertNotIn("/internal", str(view))
        self.assertNotIn("不可见", str(view))
        valid = dict(command="npm test", exit_code=0, source_before="v1", source_after="v1")
        run["events"].extend([event(4, "validation_completed", **valid), event(5, "validation_completed", **valid)])
        progress = remote.run_view(run)["work_progress"]
        self.assertEqual(progress["last_work_seq"], 4)
        self.assertIn("npm test", progress["last_work"])
        self.assertIsNone(progress["blocked_reason"])

    def test_graph_stall_terminal_states_and_resume(self):
        messages = ("连续 15 分钟重复操作且没有新增文件或有效验证，已停止空转",
                    "连续 30 分钟没有新产出、有效验证或首次读取的新证据。")
        for status, message in zip(("failed", "interrupted"), messages):
            with self.subTest(status=status):
                budget = event(2, "graph_budget_stopped", idle_seconds=900, thread_id="/internal/graph")
                budget["message"] = message
                run = sample(event(1, "image_generated", path="art/test.png", sha256="a" * 64), budget,
                             event(3, status, error_type="GraphStalled", error=message),
                             status=status, error=message)
                view = remote.run_view(run, after_event=1)
                self.assertEqual((view["status"], view["error"]), (status, message))
                self.assertTrue(view["work_progress"]["stalled"])
                self.assertEqual(view["work_progress"]["last_work_seq"], 1)
                self.assertIn("停滞", view["work_progress"]["blocked_reason"])
                self.assertEqual(view["activity"]["error_kind"], "graph_stalled")
                self.assertEqual([e["data"]["error_kind"] for e in view["events"]], ["graph_stalled"] * 2)
                self.assertNotIn("/internal", str(view))
                run["events"].append(event(4, "resumed", attempt=2))
                run.update(status="running", error=None, attempt=2)
                progress = remote.run_view(run)["work_progress"]
                self.assertIsNone(progress["last_work"])
                self.assertFalse(progress["stalled"])
                self.assertIsNone(progress["blocked_reason"])

    def test_waiting_and_budget_exhaustion_are_not_stalls(self):
        run = sample(event(1, "tool_error", tool="extract_reference_asset"),
                     event(2, "human_input_requested"), status="awaiting_input")
        view = remote.run_view(run, after_event=2)
        self.assertTrue(view["requires_input"])
        self.assertIn("等待用户", view["work_progress"]["blocked_reason"])
        run["events"].extend([event(3, "human_input_answered"), event(4, "model_started", call_id="a")])
        run["status"] = "running"
        self.assertIsNone(remote.run_view(run)["work_progress"]["blocked_reason"])
        run["events"].extend([event(5, "graph_budget_stopped", idle_seconds=3000),
                              event(6, "failed", error_type="GraphBudgetExceeded")])
        run["status"] = "failed"
        progress = remote.run_view(run)["work_progress"]
        self.assertFalse(progress["stalled"])
        self.assertIn("预算", progress["blocked_reason"])

    def test_missing_phase_and_private_failure_details(self):
        cases = [("read_reference_archive", "参考文本必须使用有效 UTF-8 编码", "UTF-8"),
                 ("run_validation", "工作副本缺少 package.json，未执行 npm", "package.json")]
        for tool, problem, marker in cases:
            with self.subTest(tool=tool):
                private = "/internal/input prompt=不可见 token=私密响应"
                failure = event(3, "tool_error", tool=tool, error=problem + private, response=private,
                                arguments={"command": private}, call_id="call-1")
                failure["message"] = private
                run = sample(event(1, "file_written", path="/internal/output", sha256="f" * 64),
                             event(2, "validation_started", command="node scripts/check.js " + private),
                             failure, event(4, "failed", error=private), status="failed", error=private)
                view = remote.run_view(run, after_event=0)
                diagnostic = view["events"][2]["data"]
                self.assertNotIn("phase", diagnostic)
                self.assertEqual(diagnostic["call_id"], "call-1")
                self.assertIn(marker, diagnostic["reason"])
                self.assertIn(marker, view["work_progress"]["blocked_reason"])
                for text in ("/internal", "不可见", "私密响应"):
                    self.assertNotIn(text, str(view))
