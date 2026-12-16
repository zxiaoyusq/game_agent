"""核对分页查询用的活动摘要与旧运行全量回放的结果，覆盖交错返回和失败恢复。"""

import sqlite3
import unittest
from contextlib import closing

from app.services.workflow import event_activity
from app.services.workflow.run_activity import activity_fields


class ActivitySummaryTests(unittest.TestCase):
    def test_serial_tool_start_overrides_queued_read(self):
        # 同批请求先出图再读文件，界面应显示正在出图，耗时从真正取得文件锁时开始计算。
        events = [
            {"type": "graph_update", "time": "2026-12-13T01:00:00Z", "data": {"message": {
                "type": "ai", "tool_calls": [{"id": "a", "name": "generate_art_image"}, {"id": "b", "name": "read_file"}]}}},
            {"type": "tool_started", "time": "2026-12-13T01:00:05Z", "data": {"call_id": "a", "tool": "generate_art_image"}},
            {"type": "image_generation_started", "time": "2026-12-13T01:00:06Z", "data": {"call_id": "gateway"}},
        ]
        run = {"status": "running", "events": events, "updated_at": "2026-12-13T01:00:10Z"}
        state = activity_fields(run, live=False)["activity"]
        self.assertEqual((state["tool"], state["call_id"], state["elapsed_seconds"]), ("generate_art_image", "a", 5))
        events.append({"type": "graph_update", "data": {"message": {"type": "tool", "tool_call_id": "a"}}})
        self.assertEqual(activity_fields(run, live=False)["activity"]["call_id"], "b")

    def test_activity_matches_full_history_at_every_boundary(self):
        fixture = [
            ("queued", {}), ("phase_started", {"phase": "preparing"}),
            ("model_started", {"call_id": "m", "graph_step": 6, "messages": 5}),
            ("model_completed", {"call_id": "m"}),
            ("graph_update", {"message": {"type": "ai", "tool_calls": [
                {"id": "a", "name": "read_file"}, {"id": "b", "name": "edit_file"}]}}),
            ("tool_started", {"call_id": "a", "tool": "read_file"}),
            ("tool_started", {"call_id": "b", "tool": "edit_file"}),
            ("graph_update", {"message": {"type": "tool", "tool_call_id": "b"}}),
            ("graph_update", {"message": {"type": "ai", "tool_calls": [{"id": "b", "name": "edit_file"}]}}),
            ("validation_started", {"command": "npm test"}),
            ("validation_completed", {"command": "npm test", "exit_code": 0}),
            ("model_started", {"call_id": "m2", "messages": 6, "graph_step": 9}),
            ("model_error", {"call_id": "m2", "error_type": "TimeoutError"}),
            ("failed", {"error": "模拟超时"}), ("metadata_reconciled", {}),
            ("resumed", {}), ("graph_update", {"message": {"type": "ai", "tool_calls": [{"id": "b", "name": "ls"}]}}),
            ("human_input_requested", {}), ("human_input_answered", {}),
        ]
        with closing(sqlite3.connect(":memory:")) as db:
            event_activity.setup(db)
            run = {"created_at": "2026-12-12T00:00:00+00:00", "status": "running", "events": [], "attempt": 1}
            for index, (kind, data) in enumerate(fixture):
                stamp = f"2026-12-12T00:00:{index + 1:02d}+00:00"
                event = {"type": kind, "time": stamp, "data": data, "seq": index + 1}
                run["events"].append(event)
                run["updated_at"] = stamp
                if kind in {"failed", "resumed"}:
                    run.update(status="failed" if kind == "failed" else "running", attempt=2 if kind == "resumed" else 1)
                event_activity.record_event(db, event, run["created_at"])
                header = {**run, "events": [], **event_activity.read_state(db)}
                with self.subTest(index=index, kind=kind):
                    self.assertEqual(activity_fields(header, live=False), activity_fields(run, live=False))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM activity_state").fetchone()[0], 1)
