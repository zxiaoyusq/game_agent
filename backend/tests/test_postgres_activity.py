"""增量活动接口应与既有完整活动记录一致，未追加事件也能更新状态。"""

import json
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import Connection

from app.api.routes.workflow import router
from app.services.workflow import activity_snapshot, engine
from tests import test_postgres_project_list


class PostgresActivityTests(unittest.TestCase):
    setUp = test_postgres_project_list.PostgresProjectListTests.setUp

    def test_detail_and_events_have_bounded_disjoint_pages(self):
        project = engine.create_project("详情分页", "", "games/cursor", [])
        app = FastAPI()
        app.include_router(router, prefix="/api")
        client = self.enterContext(TestClient(app))
        stamp = engine.now()
        engine.save("runs", {"id": "detail", "project_id": project["id"], "stage": "code",
                             "status": "running", "created_at": stamp, "prompt": "保留提示词",
                             "events": [{"type": "note", "time": stamp, "message": str(i), "data": {}}
                                        for i in range(250)]})
        url = "/api/workflow/runs/detail"
        with patch.object(engine.run_store, "load", side_effect=AssertionError("禁止回放完整日志")):
            result = client.get(f"/api/workflow/projects/{project['id']}/runs?summary=true").json()[0]
            self.assertEqual(result["prompt"], "保留提示词")
            self.assertNotIn("events", result)
            first = client.get(url).json()
            self.assertEqual(first["prompt"], result["prompt"])
            self.assertNotIn("_activity_state", first)
            self.assertTrue(first["has_more_events"])
            latest = first["events"]
            self.assertEqual(len(latest), 100)
            self.assertEqual(first["next_event_cursor"], first["event_cursor"])
            older = client.get(url + "/events", params={"before": latest[0]["seq"]}).json()
            earliest = client.get(url + "/events", params={"before": older[0]["seq"]}).json()
            self.assertEqual([int(e["message"]) for e in earliest + older + latest], list(range(250)))
            self.assertEqual(len(client.get(url + "/events").json()), 100)
            self.assertEqual(client.get(url + "/events?before=20&after=10").status_code, 422)
            self.assertEqual(client.get(url + "?limit=1001").status_code, 422)
            engine.event("detail", "note", "新进展")
            page = client.get(url, params={"after": first["event_cursor"]}).json()
            self.assertEqual([e["message"] for e in page["events"]], ["新进展"])
            self.assertNotIn("prompt", page)
            self.assertFalse(page["has_more_events"])

    def test_incremental_poll_refreshes_status_and_does_not_read_unchanged_events(self):
        project = engine.create_project("轮询", "", "games/demo", [])
        project_id = project["id"]
        stamp = "2026-01-02T00:00:00Z"
        project["pipeline"] = {"id": "flow", "status": "running", "approved_at": stamp, "run_id": "code"}
        for stage in project["stages"]:
            run_id = stage["id"]
            stage.update(run_id=run_id, status="queued")
            events = [{"type": "graph_update", "time": stamp, "message": "进展",
                       "data": {"message": {"type": "ai", "content": "生成中"}}} for _ in range(198)]
            events.extend([
                {"type": "model_started", "time": stamp, "message": "请求", "data": {"call_id": run_id}},
                {"type": "model_completed", "time": stamp, "message": "返回",
                 "data": {"call_id": run_id, "usage": {"total_tokens": 40}}},
            ])
            engine.save("runs", {"id": run_id, "project_id": project_id, "stage": run_id, "status": "queued",
                                 "created_at": stamp, "pipeline_id": "flow", "artifacts": [], "events": events})
        engine.save("projects", project)
        app = FastAPI()
        app.include_router(router, prefix="/api")
        client = self.enterContext(TestClient(app))
        path = f"/api/workflow/projects/{project_id}/activity"

        def read(cursors=None):
            headers = {} if cursors is None else {"X-Workflow-Cursors": json.dumps(cursors)}
            response = client.get(path, headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Cache-Control"], "private, no-store")
            return response.json()

        before = read()
        self.assertNotIn("events_after", before["runs"][0])
        first = read({})
        self.assertEqual(sum(len(run["events"]) for run in first["runs"]), 800)
        self.assertEqual(first["project"]["pipeline"]["metrics"]["total_tokens"], 160)
        self.assertEqual([run["events"] for run in first["runs"]], [run["events"] for run in before["runs"]])
        cursors = {run["id"]: run["event_cursor"] for run in first["runs"]}
        engine.set_status("code", "running")
        queries = []
        execute = Connection.execute

        def record(db, sql, *args, **kwargs):
            if "run_events" in str(sql):
                queries.append(sql)
            return execute(db, sql, *args, **kwargs)

        with patch.object(Connection, "execute", record):
            next_result = read(cursors)
        self.assertEqual(queries, [])
        self.assertTrue(all(not r["events"] for r in next_result["runs"]))
        code = next(r for r in next_result["runs"] if r["id"] == "code")
        self.assertEqual(code["status"], "running")
        self.assertEqual(next_result["project"]["pipeline"]["metrics"]["total_tokens"], 160)

        # 不可见的消息也要推进游标，不能让下一次请求重复读取该事件。
        engine.event("code", "graph_update", "内部消息", {"message": {"type": "system"}})
        engine.event("code", "model_completed", "新增用量", {"call_id": "new", "usage": {"total_tokens": 12}})
        with patch.object(Connection, "execute", record):
            added = read(cursors)
        self.assertEqual(len(queries), 1)
        code = next(r for r in added["runs"] if r["id"] == "code")
        self.assertEqual((code["events_after"], code["event_cursor"]), (200, 202))
        self.assertEqual([event["seq"] for event in code["events"]], [202])
        self.assertEqual(added["project"]["pipeline"]["metrics"]["total_tokens"], 172)
        self.assertEqual(added["project"]["pipeline"]["metrics"]["total_tokens"],
                         read()["project"]["pipeline"]["metrics"]["total_tokens"])
        # 越界游标退回全量，不使用用户提交的其他运行 ID 查日志。
        reset = read({"code": 999, "another-project": 1})
        self.assertEqual(sum(len(run["events"]) for run in reset["runs"]), 801)

        # 服务重启或内存淘汰时，只补计量字段，浏览器不会重复收到已有的 800 条事件。
        with patch.dict(activity_snapshot._metric_cache, clear=True):
            cold = read(cursors)
            self.assertEqual(cold["project"]["pipeline"]["metrics"]["total_tokens"], 172)
            self.assertEqual([e["seq"] for r in cold["runs"] for e in r["events"]], [202])
            queries.clear()
            with patch.object(Connection, "execute", record):
                read({**cursors, "code": 202})
            self.assertEqual(queries, [])

    def test_concurrent_update_cannot_mix_project_and_run_states(self):
        project = engine.create_project("快照", "", "games/snapshot", [])
        project["stages"][0].update(status="queued", run_id="demo")
        engine.save("projects", project)
        engine.save("runs", {"id": "demo", "stage": "prototype", "project_id": project["id"], "status": "queued",
                             "events": [], "artifacts": [], "created_at": engine.now()})
        snapshot = activity_snapshot._snapshot

        def set_running(db, project_id, cursors):
            # 读取项目和查询运行之间，另一连接提交一次状态变更。
            engine.set_status("demo", "running")
            return snapshot(db, project_id, cursors)

        with patch.object(activity_snapshot, "_snapshot", set_running):
            first, runs, _ = engine.project_activity_snapshot(project["id"], {})
        self.assertEqual((first["stages"][0]["status"], runs[0]["status"]), ("queued", "queued"))
        latest, runs, _ = engine.project_activity_snapshot(project["id"], {})
        self.assertEqual((latest["stages"][0]["status"], runs[0]["status"]), ("running", "running"))

    def test_standalone_and_malformed_cursors(self):
        project = engine.create_project("独立任务", "", "games/independent", [])
        stamp = engine.now()
        for key in ("first", "second"):
            engine.save("runs", {"id": key, "stage": "art", "project_id": project["id"], "status": "completed",
                                 "execution_mode": "standalone", "created_at": stamp, "artifacts": [],
                                 "events": [{"time": stamp, "type": "model_completed", "message": "回复",
                                             "data": {"usage": {"total_tokens": 11}}}]})
        app = FastAPI()
        app.include_router(router, prefix="/api")
        client = self.enterContext(TestClient(app))
        path = f"/api/workflow/projects/{project['id']}/activity"
        for header in ('[1]', '{', '{"first":true,"second":-1}', '{"first":9223372036854775808}'):
            result = client.get(path, headers={"X-Workflow-Cursors": header}).json()
            self.assertEqual([len(r["events"]) for r in result["runs"]], [1, 1])
        result = client.get(path, headers={"X-Workflow-Cursors": '{"first":1,"second":1}'}).json()
        self.assertTrue(all(r["events"] == [] and r["metrics"]["total_tokens"] == 11 for r in result["runs"]))
        self.assertIsNone(result["project"]["metrics"]["total_tokens"])
