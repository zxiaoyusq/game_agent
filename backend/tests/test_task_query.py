"""通过真实 HTTP 校验任务轮询、阶段交接以及两种登录凭据的访问边界。"""

import hashlib
import io
import json
import os
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from app import config
from tests.offline_business import offline_auth
from app.services.workflow import engine, pipeline
from app.services.workflow.artifact_snapshots import artifact_record
from app.services.workflow.submissions import describe_submission


class TaskQueryTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.store = self.root / "data" / "workflow"
        stack.enter_context(patch.object(engine, "ROOT", self.root))
        stack.enter_context(patch.object(engine, "STORE", self.store))
        stack.enter_context(patch.object(config, "DATA_DIR", self.store.parent))
        # 模块首次导入时同样隔离数据目录。TestClient 不开启生产服务生命周期。
        with patch.dict(os.environ, {"GAME_MCP_CONFIG": ""}):
            from tests import application

        stack.enter_context(patch.object(application, "DATA_DIR", self.store.parent))
        self.project = self.save_project("game-project")
        self.other_project = self.save_project("other-project")
        self.token = "local-task-reader-token"
        self.peer_token = "local-task-peer-token"
        self.creator_token = "local-task-creator-token"
        settings = self.root / "mcp.json"
        clients = [
            {"client_id": client_id, "token_sha256": hashlib.sha256(token.encode()).hexdigest(),
             "project_ids": [self.project["id"]]}
            for client_id, token in [("task-reader", self.token), ("task-peer", self.peer_token)]
        ]
        clients.append({"client_id": "task-creator", "token_sha256": hashlib.sha256(self.creator_token.encode()).hexdigest(),
                        "project_ids": ["*"], "can_create_projects": True})
        settings.write_text(json.dumps({"clients": clients}), encoding="utf-8")
        auth = offline_auth(self.root / "auth" / "test.sqlite3")
        auth.create_user("task-tester", "test-task-query-password")
        with patch.dict(os.environ, {"GAME_MCP_CONFIG": str(settings)}):
            app = application.create_app(auth_store=auth, mcp_activity_path=self.root / "mcp.sqlite3")
        self.http = TestClient(app)
        self.addCleanup(self.http.close)

    def login(self):
        response = self.http.post("/api/auth/login", headers={"X-Requested-With": "GameAgent"},
                                  json={"username": "task-tester", "password": "test-task-query-password"})
        self.assertEqual(response.status_code, 200, response.text)

    def save_project(self, project_id):
        project = {"id": project_id, "name": "任务查询验收", "brief": "", "created_at": engine.now(),
                   "workspace": f"games/{project_id}", "stages": [
                       {"id": stage, "label": label, "status": "pending", "run_id": None, "confirmed_at": None}
                       for stage, label in engine.STAGES]}
        (self.root / project["workspace"]).mkdir(parents=True)
        engine.save("projects", project)
        return project

    def save_run(self, run_id, *, project_id=None, stage="prototype", mode="standalone", pipeline_id=None):
        timestamp = engine.now()
        run = {"id": run_id, "project_id": project_id or self.project["id"], "stage": stage,
               "status": "queued", "created_at": timestamp, "updated_at": timestamp,
               "execution_mode": mode, "pipeline_id": pipeline_id, "attempt": 1, "events": [], "artifacts": []}
        engine.save("runs", run)
        engine.event(run_id, "queued", "已受理任务")
        return run_id

    def publish_artifact(self, run_id, name="result.md"):
        data = "已归档的游戏产物".encode()
        directory = self.store / "artifacts" / run_id
        directory.mkdir(parents=True, exist_ok=True)
        (directory / name).write_bytes(data)
        run = engine.load("runs", run_id)
        artifact = artifact_record(run_id, f"workflow/{name}", name, len(data), hashlib.sha256(data).hexdigest(),
                                   "generated", identifier=name.removesuffix(".md"))
        run["artifacts"].append(artifact)
        engine.save("runs", run)
        return artifact

    def query(self, task_id, *, headers=None, **parameters):
        response = self.http.get(f"/api/tasks/{task_id}", params=parameters, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("no-store", response.headers["cache-control"])
        return response.json()

    @patch("app.services.workflow.h5_prepare.probe_page", return_value="canvas")
    def test_prepare_h5_rechecks_new_url_and_ignores_brief_mentions(self, probe):
        path = "/api/tasks/prepare"
        url = "https://games.example.com/play/index.html"
        bearer = {"Authorization": f"Bearer {self.creator_token}"}
        # 需求文案可能引用其他游戏作参考，同一入口的不同游戏参数也不能混为一条来源。
        self.project["brief"] = url
        self.project["source_import"] = {"origin": {"source_url": url + "?game=other"}}
        engine.save("projects", self.project)
        old_run = self.save_run("finished-art", stage="art")
        engine.set_status(old_run, "completed")
        first = self.http.post(path, headers=bearer, json={"url": url})
        self.assertEqual(first.status_code, 200, first.text)
        task_id = first.json()["task_id"]
        self.assertNotEqual(task_id, old_run)
        retry = self.http.post(path, headers=bearer, json={"url": url})
        self.assertEqual(retry.json()["task_id"], task_id)
        self.assertEqual(probe.call_count, 2)
        for result in (first.json(), self.query(task_id, headers=bearer)):
            self.assertEqual((result["task_id"], result["kind"], result["source_url"]), (task_id, "h5", url))
            self.assertEqual((result["status"], result["status_label"], result["progress"]),
                             ("ready_to_generate", "准备生成", 0))
        self.assertEqual(self.query(old_run, headers=bearer)["status"], "completed")

        self.login()
        self.assertEqual(self.http.get(f"/api/tasks/{task_id}").status_code, 404)
        web = self.http.post(path, headers={"X-Requested-With": "GameAgent"}, json={"url": url})
        self.assertEqual(web.status_code, 200, web.text)
        web_id = web.json()["task_id"]
        self.assertNotEqual(web_id, task_id)
        self.assertEqual(self.query(web_id)["status_label"], "准备生成")
        self.assertEqual(self.http.get(f"/api/tasks/{web_id}", headers=bearer).status_code, 404)

    @patch("app.services.workflow.h5_prepare.probe_page", return_value="canvas")
    def test_prepare_h5_reuses_completed_standalone_for_regional_url(self, probe):
        # 已授权的项目可能由同事导入，并且来源登记的是站点归一化后的链接。
        self.project["submission"] = describe_submission("other-request", "mcp:task-peer", {})
        self.project["source_import"] = {"origin": {"source_url": "https://www.y8.com/games/hole_game"}}
        engine.save("projects", self.project)
        run_id = self.save_run("finished-art", stage="art")
        engine.set_status(run_id, "completed")
        # 更新的空项目还没有运行，查询应继续找到已有的交付。
        self.other_project["source_import"] = self.project["source_import"]
        self.other_project["created_at"] = engine.now()
        engine.save("projects", self.other_project)
        bearer = {"Authorization": f"Bearer {self.creator_token}"}
        response = self.http.post("/api/tasks/prepare", headers=bearer,
                                  json={"url": "https://zh.y8.com/games/hole_game"})
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual((result["task_id"], result["kind"], result["status"], result["progress"]),
                         (run_id, "run", "completed", 100))
        self.assertEqual(result["status_url"], f"/api/tasks/{run_id}")
        self.assertEqual(self.query(run_id, headers=bearer)["status"], "completed")
        self.assertFalse(list(self.store.glob("submission_status/h5/*.json")))
        probe.assert_not_called()

    @patch("app.services.workflow.h5_prepare.probe_page", return_value="canvas")
    def test_prepare_h5_returns_pipeline_id_instead_of_last_stage(self, probe):
        self.login()
        url = "https://games.example.com/game"
        plan_id = "finished-plan"
        run_id = self.save_run("test-run", stage="test", mode="workflow", pipeline_id=plan_id)
        engine.set_status(run_id, "completed")
        self.project["source_import"] = {"origin": {"source_url": url}}
        self.project["pipeline"] = {"id": plan_id, "status": "completed", "run_id": run_id, "current_stage": "test"}
        self.project["stages"][-1].update(status="completed", run_id=run_id)
        engine.save("projects", self.project)
        response = self.http.post("/api/tasks/prepare", headers={"X-Requested-With": "GameAgent"}, json={"url": url})
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual((result["task_id"], result["kind"], result["status"], result["progress"]),
                         (plan_id, "pipeline", "completed", 100))
        self.assertEqual(result["status_url"], f"/api/tasks/{plan_id}")
        self.assertEqual(self.query(plan_id)["run_id"], run_id)
        self.assertFalse(list(self.store.glob("submission_status/h5/*.json")))
        probe.assert_not_called()

    @patch("app.services.workflow.h5_prepare.probe_page", return_value="canvas")
    def test_prepared_h5_id_follows_real_task_without_crossing_scope(self, probe):
        url = "https://games.example.com/new"
        bearer = {"Authorization": f"Bearer {self.creator_token}"}
        first = self.http.post("/api/tasks/prepare", headers=bearer, json={"url": url})
        self.assertEqual(first.status_code, 200, first.text)
        task_id = first.json()["task_id"]
        self.assertEqual(self.query(task_id, headers=bearer)["status"], "ready_to_generate")

        # 实际任务出现后，不用重新提交链接即可用旧 ID 追踪，也不能凭旧 ID 跨客户端查询。
        self.project["source_import"] = {"origin": {"source_url": url}}
        engine.save("projects", self.project)
        run_id = self.save_run("new-art", stage="art")
        engine.set_status(run_id, "running")
        snapshot = self.query(task_id, headers=bearer)
        self.assertEqual((snapshot["task_id"], snapshot["resolved_task_id"], snapshot["status"]),
                         (task_id, run_id, "running"))
        reader = {"Authorization": f"Bearer {self.token}"}
        self.assertEqual(self.query(run_id, headers=reader)["status"], "running")
        self.assertEqual(self.http.get(f"/api/tasks/{task_id}", headers=reader).status_code, 404)

        # 再次提交后，原回执只保留关联，不能让持久化的旧状态盖住正式任务后续的变化。
        retry = self.http.post("/api/tasks/prepare", headers=bearer, json={"url": url})
        self.assertEqual(retry.status_code, 200, retry.text)
        self.assertEqual((retry.json()["task_id"], retry.json()["status"]), (run_id, "running"))
        receipt, = self.store.glob("submission_status/h5/*.json")
        saved = json.loads(receipt.read_text(encoding="utf-8"))
        self.assertEqual((saved["task_id"], saved["resolved_task_id"]), (task_id, run_id))
        self.assertNotIn("status", saved)
        self.assertNotIn("status_label", saved)

        artifact = self.publish_artifact(run_id)
        engine.set_status(run_id, "failed")
        final = self.query(task_id, headers=bearer, kind="h5")
        self.assertEqual((final["status"], final["status_label"]), ("failed", "执行失败"))
        listed, = final["output"]["artifacts"]
        self.assertTrue(listed["download_url"].endswith(f"/mcp/artifacts/{run_id}/{artifact['id']}"))
        self.assertEqual(self.http.get(listed["download_url"], headers=bearer).text, "已归档的游戏产物")
        self.assertEqual(self.http.get(f"/api/tasks/{task_id}", headers=reader).status_code, 404)
        probe.assert_called_once_with(url)

    @patch("app.services.workflow.h5_prepare.probe_page", side_effect=ValueError("未发现游戏画面"))
    def test_prepare_h5_refuses_unauthorized_and_unreachable_pages(self, probe):
        path = "/api/tasks/prepare"
        payload = {"url": "https://games.example.com/missing"}
        reader = {"Authorization": f"Bearer {self.token}"}
        self.assertEqual(self.http.post(path, json=payload).status_code, 401)
        self.assertEqual(self.http.post(path, headers=reader, json=payload).status_code, 403)
        self.login()
        self.assertEqual(self.http.post(path, json=payload).status_code, 403)
        headers = {"X-Requested-With": "GameAgent"}
        invalid = self.http.post(path, headers=headers, json={"url": "file:///tmp/game.html"})
        self.assertEqual(invalid.status_code, 422)
        self.assertNotIn("task_id", invalid.json())
        probe.assert_not_called()
        failed = self.http.post(path, headers=headers, json=payload)
        self.assertEqual(failed.status_code, 422)
        self.assertNotIn("task_id", failed.json())
        probe.assert_called_once()

    def test_run_query_reports_latest_output_and_update_without_writing(self):
        self.login()
        run_id = self.save_run("standalone-run", stage="art")
        self.assertEqual(self.query(run_id)["status"], "queued")
        engine.set_status(run_id, "running")
        engine.event(run_id, "model_started", "已开始模型调用", {"call_id": "model-call"})
        engine.event(run_id, "model_completed", "模型返回", {"call_id": "model-call", "usage": {"total_tokens": 120}})
        engine.event(run_id, "graph_update", "阶段取得结果", {"message": {"type": "ai", "content": [
            {"type": "text", "text": "已定稿茶园配色"}, {"type": "reasoning", "text": "内部推理仅作测试"}]}})
        engine.event(run_id, "graph_update", "写入阶段文件", {"message": {"type": "tool", "content": "仅存工具正文"}})
        artifact = self.publish_artifact(run_id)
        self.publish_artifact(run_id, "details.md")
        record = self.store / "runs" / f"{run_id}.json"
        original = record.read_bytes()
        live = self.query(run_id)
        self.assertEqual((live["task_id"], live["kind"], live["run_id"], live["status"]), (run_id, "run", run_id, "running"))
        self.assertEqual(live["project_id"], self.project["id"])
        self.assertEqual(live["metrics"]["total_tokens"], 120)
        self.assertTrue(live["metrics"]["running"])
        self.assertIn("已定稿茶园配色", live["output"]["text"])
        self.assertEqual(live["output"]["latest_event"]["seq"], 5)
        self.assertEqual(live["output"]["artifact_count"], 2)
        listed = next(item for item in live["output"]["artifacts"] if item["id"] == artifact["id"])
        self.assertEqual(self.http.get(listed["download_url"]).text, "已归档的游戏产物")
        self.assertNotIn("内部推理仅作测试", str(live))
        self.assertNotIn("仅存工具正文", str(live))
        # 即使经过很多事件、冻结输入变大，按 run_id 轮询和游标翻页也不能退回完整回放。
        with patch("app.services.workflow.run_store.load", side_effect=AssertionError("任务轮询读取了整份历史")):
            page = self.query(run_id, after_event=3, limit=1)
        self.assertEqual(page["event_cursor"], 5)
        self.assertEqual(page["output"]["latest_event"]["seq"], 5)
        self.assertEqual([event["seq"] for event in page["events"]], [4])
        self.assertEqual(page["next_event_cursor"], 4)
        self.assertTrue(page["has_more_events"])
        self.assertEqual(len(page["output"]["artifacts"]), 1)
        self.assertEqual(record.read_bytes(), original)
        engine.set_status(run_id, "completed", summary="美术阶段已交付")
        completed = self.query(run_id)
        self.assertEqual(completed["status"], "completed")
        self.assertFalse(completed["metrics"]["running"])
        self.assertEqual(completed["output"]["summary"], "美术阶段已交付")

    def test_pipeline_id_follows_stage_change_and_keeps_previous_artifact(self):
        self.login()
        project_id, plan_id = self.project["id"], "pipeline-plan"
        self.project["pipeline"] = {"id": plan_id, "status": "draft", "run_id": None}
        engine.save("projects", self.project)
        pipeline.update_pipeline(project_id, status="running", approved_at=engine.now(), current_stage="prototype")
        started = self.query(plan_id)
        self.assertEqual((started["task_id"], started["kind"], started["status"], started["run_id"]),
                         (plan_id, "pipeline", "running", None))
        previous = self.save_run("prototype-run", mode="workflow", pipeline_id=plan_id)
        engine.set_status(previous, "running")
        engine.event(previous, "model_completed", "模型返回草案用量", {"usage": {"total_tokens": 75}})
        artifact = self.publish_artifact(previous, "prototype.md")
        engine.set_status(previous, "completed", summary="已确认玩法方案")
        current = self.save_run("art-run", stage="art", mode="workflow", pipeline_id=plan_id)
        project = engine.load("projects", project_id)
        project["stages"][0].update(status="completed", run_id=previous, confirmed_by="pipeline")
        project["stages"][1].update(status="queued", run_id=current)
        engine.save("projects", project)
        pipeline.update_pipeline(project_id, current_stage="art", run_id=current)
        for alias in (plan_id, project_id):
            with self.subTest(task_id=alias):
                snapshot = self.query(alias)
                self.assertEqual((snapshot["task_id"], snapshot["kind"], snapshot["project_id"], snapshot["run_id"],
                                  snapshot["status"]), (alias, "pipeline", project_id, current, "running"))
                self.assertEqual(snapshot["metrics"]["total_tokens"], 75)
                self.assertIn(artifact["id"], [item["id"] for item in snapshot["output"]["artifacts"]])

    def test_token_preserves_mcp_project_permissions_and_login_covers_website(self):
        allowed_run = self.save_run("allowed-run")
        blocked_run = self.save_run("blocked-run", project_id=self.other_project["id"])
        artifact = self.publish_artifact(allowed_run)
        path = f"/api/tasks/{allowed_run}"
        invalid = {"Authorization": "Bearer invalid-test-token"}
        self.assertEqual(self.http.get(path).status_code, 401)
        self.assertEqual(self.http.get(path, headers=invalid).status_code, 401)
        headers = {"Authorization": f"Bearer {self.token}"}
        view = self.query(allowed_run, headers=headers)
        listed, = view["output"]["artifacts"]
        self.assertTrue(listed["download_url"].endswith(f"/mcp/artifacts/{allowed_run}/{artifact['id']}"))
        self.assertEqual(self.http.get(listed["download_url"], headers=headers).text, "已归档的游戏产物")
        blocked = self.http.get(f"/api/tasks/{blocked_run}", headers=headers)
        missing = self.http.get("/api/tasks/missing-run", headers=headers)
        self.assertEqual((blocked.status_code, missing.status_code), (404, 404))
        self.assertEqual(blocked.json(), missing.json())
        self.assertEqual(self.http.get("/api/workflow/projects", headers=headers).status_code, 401)
        self.assertEqual(self.http.post(path, headers=headers).status_code, 401)
        self.login()
        self.assertEqual(self.http.get(path, headers=invalid).status_code, 401)
        self.assertEqual(self.query(blocked_run)["project_id"], self.other_project["id"])

    def test_web_source_receipt_is_pollable_before_a_project_exists(self):
        self.login()
        response = self.http.post("/api/workflow/projects", headers={"X-Requested-With": "GameAgent"},
                                  json={"name": "原工程测试", "brief": "对原游戏换皮",
                                        "source_url": "https://games.example.test/original/index.html"})
        self.assertEqual(response.status_code, 202, response.text)
        request_id = response.json()["request_id"]
        snapshot = self.query(request_id, kind="source")
        self.assertEqual(snapshot["status"], "awaiting_source")
        self.assertIsNone(snapshot["project_id"])
        remote_request = self.http.get(f"/api/tasks/{request_id}?kind=source",
                                       headers={"Authorization": f"Bearer {self.token}"})
        self.assertEqual(remote_request.status_code, 404)
        # 模拟原工程已落盘的回执，新查询地址无需重新创建项目。
        self.project["submission"] = describe_submission(request_id, "web:task-tester", {})
        engine.save("projects", self.project)
        imported = self.query(request_id, kind="source")
        self.assertEqual((imported["kind"], imported["status"], imported["project_id"]),
                         ("source", "completed", self.project["id"]))

    def test_writeback_query_disambiguates_projects_without_widening_token_access(self):
        receipt_id = "b" * 32
        for project in (self.project, self.other_project):
            project_id = project["id"]
            directory = self.store / "unity-writebacks" / project_id / receipt_id
            directory.mkdir(parents=True)
            receipt = {"id": receipt_id, "project_id": project_id, "status": "applied",
                       "artifacts": ["game.zip", "private-cache"], "created_at": engine.now()}
            (directory / "receipt.json").write_text(json.dumps(receipt), encoding="utf-8")
        self.login()
        path = f"/api/tasks/{receipt_id}"
        self.assertEqual(self.http.get(path, params={"kind": "writeback"}).status_code, 409)
        web = self.query(receipt_id, kind="writeback", project_id=self.other_project["id"])
        self.assertEqual(web["status"], "applied")
        self.assertEqual([item["name"] for item in web["output"]["artifacts"]], ["game.zip"])
        token = {"Authorization": f"Bearer {self.token}"}
        scoped = self.query(receipt_id, headers=token, kind="writeback")
        self.assertEqual(scoped["project_id"], self.project["id"])
        artifact, = scoped["output"]["artifacts"]
        self.assertTrue(artifact["download_url"].endswith(f"/{receipt_id}/game.zip"))
        blocked = self.http.get(path, headers=token, params={"kind": "writeback", "project_id": self.other_project["id"]})
        self.assertEqual(blocked.status_code, 404)

    def test_image_job_query_tracks_completion_and_keeps_owner_scope(self):
        job_id = "a" * 32
        project_id = self.project["id"]
        path = f"/api/tasks/{job_id}"
        headers = {"Authorization": f"Bearer {self.token}"}
        peer_headers = {"Authorization": f"Bearer {self.peer_token}"}
        jobs = self.http.app.state.task_image_jobs
        timestamp = engine.now()
        # 直接保存隔离作业回执，避免派发真实生图请求。
        with jobs._db(create=True) as database:
            database.execute("""INSERT INTO jobs (id, owner, request_id, fingerprint, status, project_id, model,
                size, quality, reference_count, created_at, updated_at) VALUES (?, 'task-reader', 'fixture', 'fixture',
                'queued', ?, 'fixture-image-model', '1024x1024', 'medium', 0, ?, ?)""",
                (job_id, project_id, timestamp, timestamp))
        queued = self.query(job_id, headers=headers)
        self.assertEqual((queued["task_id"], queued["kind"], queued["status"], queued["project_id"]),
                         (job_id, "image", "queued", project_id))
        self.assertEqual(queued["output"]["artifacts"], [])
        self.assertEqual(self.http.get(path, headers=peer_headers).status_code, 404)

        # 用本地 PNG 模拟已验收的网关结果，走正常发布和下载路径。
        buffer = io.BytesIO()
        with Image.new("RGB", (1024, 1024), "white") as image:
            image.save(buffer, "PNG")
        png = buffer.getvalue()
        digest = hashlib.sha256(png).hexdigest()
        with jobs._db() as database:
            database.execute("UPDATE jobs SET status='running' WHERE id=?", (job_id,))
        self.assertEqual(self.query(job_id, headers=headers)["status"], "running")
        jobs._publish(job_id, png, (1024, 1024, len(png), digest))
        completed = self.query(job_id, headers=headers)
        self.assertEqual(completed["status"], "completed")
        self.assertEqual(completed["output"]["artifact_count"], 1)
        artifact, = completed["output"]["artifacts"]
        self.assertEqual(artifact["sha256"], digest)
        download = self.http.get(artifact["download_url"], headers=headers)
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download.content, png)
        self.assertEqual(self.http.get(path, headers=peer_headers).status_code, 404)
        self.login()
        self.assertEqual(self.http.get(path).status_code, 404)
