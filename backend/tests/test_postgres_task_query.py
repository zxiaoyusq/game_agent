"""以同一份 PostgreSQL 数据核对全流程查询和原完整回放。"""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from psycopg import Connection

from tests.postgres import isolated_schema, postgres_dsn
from tests.test_workflow_task_metrics import event, stamp
from app import database
from app.services import documents
from app.services.workflow import engine, run_postgres, run_store, task_query


class PostgresTaskQueryTests(unittest.TestCase):
    def setUp(self):
        data = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(isolated_schema(documents))
        self.enterContext(isolated_schema(run_postgres))
        self.enterContext(patch.object(documents, "DATA_DIR", data))
        self.enterContext(patch.object(engine, "STORE", data / "workflow"))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        run_store.setup_postgres()
        self.project = {"id": "game", "created_at": stamp(0), "stages": []}

    def save_run(self, identifier, events, *, active=True, **extra):
        if active:
            self.project["stages"].append({"id": identifier, "run_id": identifier, "status": "completed",
                                           "confirmed_by": "pipeline"})
        run = {"id": identifier, "stage": identifier, "project_id": self.project["id"],
               "status": "completed", "created_at": stamp(len(self.project["stages"])),
               "artifacts": [{"id": identifier, "name": identifier + ".png"}],
               "events": [{"message": "事件", **item} for item in events], **extra}
        engine.save("runs", run)

    def compare(self, after=None, limit=20):
        # 仅切换查询策略，实际落库、完整回放和游标分页共享同一个隔离数据库。
        with patch.object(task_query, "database") as provider:
            provider.offline_test_mode.return_value = True
            expected = task_query._pipeline_result(self.project, None, limit, after)
        with patch.object(run_store, "load", side_effect=AssertionError("不应整份加载运行")):
            result = task_query._pipeline_result(self.project, None, limit, after)
        self.assertEqual(result, expected)
        return result

    def test_four_stage_window_is_bounded_and_skips_frozen_input(self):
        stages = ["prototype", "art", "code", "test"]
        self.project["pipeline"] = {"id": "plan", "run_id": "test", "status": "completed",
                                    "approved_at": stamp(0), "completed_at": stamp(210)}
        for stage in stages:
            self.save_run(stage, [event("graph_update", i, message={"type": "ai", "content": f"回答 {i}"})
                                  for i in range(200)], pipeline_id="plan", frozen_inputs="私有大字段" * 10000)
        engine.save("projects", self.project)
        selects = []
        execute = Connection.execute

        def measure(db, query, params=None, **kwargs):
            cursor = execute(db, query, params, **kwargs)
            if str(query).lstrip().startswith("SELECT"):
                result = cursor.pgresult
                size = sum(len(result.get_value(i, j) or b"") for i in range(result.ntuples) for j in range(result.nfields))
                selects.append((query, cursor.rowcount, size))
            return cursor

        with patch.object(Connection, "execute", measure):
            snapshot = task_query._pipeline_result(self.project, None, 20, None)
        self.assertEqual(snapshot["output"]["text"], "回答 199")
        self.assertEqual([e["seq"] for e in snapshot["events"]], list(range(181, 201)))
        self.assertEqual(sum(n for query, n, _ in selects if "run_events" in query), 20)
        self.assertLess(sum(size for _, _, size in selects), 20000)
        self.assertLessEqual(len(selects), 5)
        self.compare()
        self.compare(7, 2)
        self.compare(200)
        self.compare(10**30)

    def test_adoption_retry_late_receipt_duplicate_unknown_and_nul(self):
        self.project.update(brief="需求\0正文", pipeline={
            "id": "plan", "status": "completed", "approved_at": stamp(10), "completed_at": stamp(75),
            "run_id": "code", "active_spans": [{"start": stamp(10), "end": stamp(20)},
                                                 {"start": stamp(65), "end": stamp(75)}]})
        self.save_run("art", [
            event("model_started", 9, call_id="manual"),
            event("model_completed", 12, call_id="manual", usage={"total_tokens": 900}),
            event("image_generation_started", 15, call_id="image"),
            event("image_usage_reported", 16, call_id="image", usage={"total_tokens": 100}),
            event("image_usage_reported", 17, call_id="image", usage={"total_tokens": 100}),
        ])
        self.save_run("old", [event("model_completed", 19, usage={"total_tokens": 5})],
                      active=False, status="failed", pipeline_id="plan")
        self.save_run("solo", [event("model_completed", 19, usage={"total_tokens": 650})],
                      active=False, execution_mode="standalone")
        self.save_run("code", [
            event("model_started", 70, call_id="code", messages=3),
            event("model_completed", 76, call_id="code", usage={"total_tokens": 200}, content="交付\0完成"),
        ], pipeline_id="plan")
        engine.save("projects", self.project)
        self.assertIsNone(task_query._project_for_pipeline("plan", ["other"]))
        self.assertEqual(task_query._project_for_pipeline("plan", ["game"]), self.project)
        self.assertEqual(task_query._project_for_pipeline("plan", ["*"]), self.project)
        result = self.compare(limit=1)
        self.assertEqual(result["metrics"]["total_tokens"], 305)
        self.assertEqual(result["output"]["artifact_count"], 2)
        self.assertEqual(result["output"]["latest_event"]["data"]["messages"], 3)
        self.compare(after=0, limit=1)
        run_store.update(engine.run_key("code"), {}, {**event("model_started", 71, call_id="pending"), "message": "尚无回执"})
        self.assertFalse(self.compare()["metrics"]["usage_complete"])

    def test_manual_overlap_legacy_and_empty_current_record(self):
        self.save_run("old", [event("runtime_checked", 1), event("failed", 11), event("resumed", 21),
                              event("model_started", 22), event("model_completed", 26, usage={"total_tokens": 8}),
                              event("artifacts_collected", 27)])
        self.save_run("current", [], active_spans=[{"start": stamp(6), "end": stamp(24)}])
        engine.save("projects", self.project)
        result = self.compare(90)
        self.assertEqual(result["metrics"]["elapsed_seconds"], 26)
        self.assertEqual(result["metrics"]["total_tokens"], 8)
        self.assertEqual(result["run_id"], "current")
        self.assertEqual(result["next_event_cursor"], 0)
