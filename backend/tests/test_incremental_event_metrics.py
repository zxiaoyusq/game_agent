"""用隔离 SQLite 对比逐条追加与全历史统计，覆盖恢复边界和重复模型回执。"""

import copy
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone

from app.services.workflow import event_metrics
from app.services.workflow.run_activity import diagnostic_fields
from app.services.workflow.task_metrics import manual_project_metrics, run_metrics


BASE = datetime(2026, 12, 12, tzinfo=timezone.utc)


def _stamp(offset):
    return (BASE + timedelta(seconds=offset)).isoformat()


def _event(offset, kind, **data):
    return {"seq": offset + 1, "time": _stamp(offset), "type": kind, "data": data}


class IncrementalEventMetricsTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        event_metrics.setup(self.db)
        self.db.commit()

    def view(self, run, **changes):
        return {**{key: value for key, value in run.items() if key != "events"}, **changes,
                "usage_summary": event_metrics.usage_summary(self.db), "legacy_timing": event_metrics.timing_summary(self.db)}

    def test_each_receipt_matches_history_and_never_queries_events(self):
        run = {"status": "running", "events": []}
        pairs = [("model_started", {"call_id": "repeat", "messages": 6, "graph_step": 4}),
                 ("model_error", {"call_id": "repeat", "error_type": "ConnectionTimeout", "http_status": 504}),
                 ("failed", {}), ("resumed", {}), ("model_started", {"call_id": "repeat", "messages": 2}),
                 ("model_completed", {"call_id": "repeat", "usage": {"total_tokens": 0}}),
                 ("model_completed", {"call_id": "repeat", "usage": {"input_tokens": 5, "output_tokens": 2}}),
                 ("model_completed", {"call_id": "repeat", "usage": {"total_tokens": 1}}),
                 ("model_started", {}), ("model_started", {}),
                 ("model_completed", {"usage": [{"type": "turn.completed", "usage": {"total_tokens": 8}}]}),
                 ("image_generation_started", {"call_id": "repeat"}),
                 ("image_usage_reported", {"call_id": "repeat", "usage": {"total_tokens": 99}}),
                 ("image_model_unavailable", {"call_id": "repeat"}),
                 ("model_error", {}), ("image_generation_started", {}), ("image_model_unavailable", {}),
                 ("human_input_requested", {}), ("human_input_answered", {}), ("runtime_checked", {}),
                 ("image_usage_reported", {"usage": {"input_tokens": 9, "output_tokens": 3}})]
        for i, (kind, data) in enumerate(pairs):
            with self.subTest(index=i, kind=kind):
                original = _event(i, kind, **data)
                run["events"].append(original)
                new = copy.deepcopy(original)
                event_metrics.record_event(self.db, new)
                if kind in {"model_completed", "model_error"}:
                    expected = diagnostic_fields(run["events"], i)
                    self.assertEqual(new["data"], {**expected, **data})
                self.assertEqual(run_metrics(self.view(run), BASE.timestamp() + i + 1),
                                 run_metrics(run, BASE.timestamp() + i + 1))

    def test_migration_combines_early_clock_and_explicit_spans_without_reading_history(self):
        old = {"status": "interrupted", "active_spans": [{"start": _stamp(10), "end": _stamp(20), "estimated_end": True}],
               "events": [_event(0, "runtime_checked"), _event(4, "failed"), _event(6, "resumed"),
                          _event(7, "phase_started"), _event(8, "model_started", call_id="a"),
                          _event(9, "model_completed", call_id="a", usage={"total_tokens": 13}),
                          _event(11, "model_started", call_id="b"), _event(12, "model_error", call_id="b"),
                          _event(14, "failed")]}
        event_metrics.seed_timing(self.db, old)
        untouched = copy.deepcopy(old)
        for event in old["events"]:
            event_metrics.record_event(self.db, event, enrich=False)
        self.assertEqual(old, untouched)
        self.assertEqual(run_metrics(self.view(old), BASE.timestamp() + 30), run_metrics(old, BASE.timestamp() + 30))
        # 手动项目用时需要真实区间做并集，继续用历史/区间，单项用量则可直接读摘要。
        self.assertEqual(manual_project_metrics([{**old, **self.view(old)}], BASE.timestamp() + 30),
                         manual_project_metrics([old], BASE.timestamp() + 30))

    def test_legacy_run_without_active_spans_can_start_and_finish_a_measured_attempt(self):
        run = {"status": "interrupted", "events": [_event(1, "phase_started"), _event(7, "interrupted")]}
        event_metrics.seed_timing(self.db, run)
        for event in run["events"]:
            event_metrics.record_event(self.db, event, enrich=False)
        resumed = _event(10, "resumed")
        run["events"].append(resumed)
        event_metrics.record_event(self.db, resumed)
        run.update(status="running", active_spans=[{"start": _stamp(12)}])
        event_metrics.seed_timing(self.db, run)
        event = _event(13, "phase_started")
        run["events"].append(event)
        event_metrics.record_event(self.db, event)
        self.assertEqual(run_metrics(self.view(run), BASE.timestamp() + 30), run_metrics(run, BASE.timestamp() + 30))
        run.update(status="completed")
        run["active_spans"][0]["end"] = _stamp(32)
        self.assertEqual(run_metrics(self.view(run), BASE.timestamp() + 90), run_metrics(run, BASE.timestamp() + 90))

    def test_diagnostic_pairing_resets_at_resumption_and_human_reply(self):
        for boundary in ("resumed", "human_input_answered"):
            start = _event(1, "model_started", call_id="m", graph_step=4, messages=55, inline_image_count=3)
            event_metrics.record_event(self.db, start)
            event_metrics.record_event(self.db, _event(2, boundary))
            result = _event(3, "model_completed", call_id="m", graph_step=8)
            event_metrics.record_event(self.db, result)
            self.assertNotIn("messages", result["data"])
            self.assertNotIn("elapsed_seconds", result["data"])
            self.assertEqual(result["data"]["graph_step"], 8)
        # 重复完成回执不会复制上次耗时；消费计费回执仍按同一个调用 ID 去重。
        event_metrics.record_event(self.db, _event(4, "model_started", call_id="m", messages=8))
        for i in (5, 6):
            result = _event(i, "model_completed", call_id="m", usage={"total_tokens": 9})
            event_metrics.record_event(self.db, result)
            self.assertEqual("elapsed_seconds" in result["data"], i == 5)
        self.assertEqual(event_metrics.usage_summary(self.db), {"total_tokens": 9, "usage_complete": True})

    def test_transaction_rollback_does_not_consume_start_or_add_tokens(self):
        with self.db:
            event_metrics.record_event(self.db, _event(0, "model_started", call_id="m", graph_step=3))
        with self.assertRaises(RuntimeError), self.db:
            event_metrics.record_event(self.db, _event(1, "model_completed", call_id="m", usage={"total_tokens": 100}))
            raise RuntimeError("模拟事件写入失败")
        self.assertEqual(event_metrics.usage_summary(self.db), {"total_tokens": None, "usage_complete": False})
        final = _event(2, "model_completed", call_id="m", usage={"total_tokens": 0})
        event_metrics.record_event(self.db, final)
        self.assertEqual(final["data"]["graph_step"], 3)
        self.assertEqual(event_metrics.usage_summary(self.db), {"total_tokens": 0, "usage_complete": True})
