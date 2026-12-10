"""工作台耗时、暂停续跑和真实模型回包的统计回归。"""

from datetime import datetime, timedelta, timezone
import unittest

from app.services.workflow.task_metrics import manual_project_metrics, pipeline_metrics, record_active_span, run_metrics


BASE = datetime(2026, 12, 10, tzinfo=timezone.utc)


def stamp(seconds):
    return (BASE + timedelta(seconds=seconds)).isoformat()


def event(kind, seconds, **data):
    return {"time": stamp(seconds), "type": kind, "data": data}


def transition(record, status, seconds, *, ended_at=None):
    record_active_span(record, status, stamp(seconds), ended_at=ended_at)
    record["status"] = status


class WorkflowTaskMetricsTests(unittest.TestCase):
    def test_run_accumulates_all_attempts_without_queue_or_human_wait(self):
        run = {"status": "queued"}
        for status, when in [("running", 0), ("awaiting_input", 10), ("queued", 40), ("running", 41),
                             ("cancelled", 61), ("queued", 90), ("running", 93)]:
            transition(run, status, when)
        live = run_metrics(run, BASE.timestamp() + 100)
        self.assertEqual((live["elapsed_seconds"], live["running"], live["elapsed_complete"]), (37, True, True))
        transition(run, "completed", 108)
        completed = run_metrics(run, BASE.timestamp() + 200)
        self.assertEqual((completed["elapsed_seconds"], completed["running"]), (45, False))

    def test_legacy_logs_skip_manual_wait_and_inactive_confirmation(self):
        run = {"status": "completed", "events": [
            event("runtime_checked", 5), event("failed", 15), event("resumed", 35),
            event("runtime_checked", 36), event("human_input_requested", 40), event("human_input_answered", 60),
            event("runtime_checked", 62), event("artifacts_collected", 66), event("confirmed", 80),
        ]}
        metrics = run_metrics(run, BASE.timestamp() + 100)
        self.assertEqual(metrics, {"elapsed_seconds": 18, "running": False, "elapsed_complete": False,
                                   "total_tokens": None, "usage_complete": False})
        transition(run, "queued", 95)
        transition(run, "running", 100)
        transition(run, "interrupted", 900, ended_at=stamp(115))
        metrics = run_metrics(run, BASE.timestamp() + 1000)
        self.assertEqual((metrics["elapsed_seconds"], metrics["running"], metrics["elapsed_complete"]), (33, False, False))

    def test_model_and_image_usage_count_real_results_once(self):
        run = {"events": [
            event("model_started", 1, call_id="gateway"), event("model_completed", 2, call_id="gateway",
                usage={"total_tokens": 125, "input_tokens": 100, "output_tokens": 25}),
            event("model_completed", 2, call_id="gateway", usage={"total_tokens": 125}),
            event("graph_update", 3, message={"usage_metadata": {"total_tokens": 125}}),
            event("model_started", 4), event("model_completed", 5, usage=[{"type": "turn.completed", "usage": {
                "input_tokens": 300, "output_tokens": 20, "cached_input_tokens": 200, "reasoning_output_tokens": 15,
            }}]),
            event("image_generation_started", 6, call_id="fallback"),
            event("image_model_unavailable", 7, call_id="fallback"),
            event("image_generation_started", 8, call_id="image"),
            event("image_usage_reported", 9, call_id="image", usage={"input_tokens": 5, "output_tokens": 19}),
        ]}
        metrics = run_metrics(run, BASE.timestamp() + 100)
        self.assertEqual((metrics["total_tokens"], metrics["usage_complete"]), (469, True))
        run["events"] += [event("model_started", 10, call_id="pending"), event("image_generation_started", 15)]
        metrics = run_metrics(run, BASE.timestamp() + 100)
        self.assertEqual((metrics["total_tokens"], metrics["usage_complete"]), (469, False))

    def test_pipeline_excludes_standalone_and_unowned_requests_in_old_stage(self):
        plan = {"id": "plan", "status": "draft", "approved_at": stamp(10), "run_id": "code"}
        transition(plan, "running", 10)
        transition(plan, "awaiting_input", 20)
        transition(plan, "running", 65)
        transition(plan, "completed", 75)
        project = {"pipeline": plan, "stages": [{"run_id": "art", "confirmed_by": "pipeline"}, {"run_id": "code"}]}
        art = {"id": "art", "events": [
            event("model_started", 9, call_id="manual"),
            event("model_completed", 12, call_id="manual", usage={"total_tokens": 900}),
            event("model_started", 15, call_id="pipeline-art"),
            event("model_completed", 18, call_id="pipeline-art", usage={"total_tokens": 100}),
        ]}
        code = {"id": "code", "pipeline_id": "plan", "events": [
            event("model_started", 70, call_id="pipeline-code"),
            event("model_completed", 76, call_id="pipeline-code", usage={"total_tokens": 200}),
        ]}
        standalone = {"id": "another", "execution_mode": "standalone", "events": [
            event("model_completed", 70, usage={"total_tokens": 1000}),
        ]}
        metrics = pipeline_metrics(project, [art, code, standalone], BASE.timestamp() + 100)
        self.assertEqual(metrics, {"elapsed_seconds": 20, "running": False, "elapsed_complete": True,
                                   "total_tokens": 300, "usage_complete": True})

    def test_manual_workflow_counts_previous_attempts_and_excludes_independent_runs(self):
        first = {"id": "first", "status": "queued", "events": [
            event("model_completed", 5, usage={"total_tokens": 300}),
        ]}
        retry = {"id": "retry", "status": "queued", "events": [
            event("model_completed", 25, usage={"total_tokens": 200}),
        ]}
        transition(first, "running", 0)
        transition(first, "failed", 10)
        transition(retry, "running", 20)
        transition(retry, "completed", 30)
        standalone = {**retry, "id": "standalone", "execution_mode": "standalone"}
        metrics = manual_project_metrics([first, retry, standalone], BASE.timestamp() + 100)
        self.assertEqual(metrics, {"elapsed_seconds": 20, "running": False, "elapsed_complete": True,
                                   "total_tokens": 500, "usage_complete": True})
