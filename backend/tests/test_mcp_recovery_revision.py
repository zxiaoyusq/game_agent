"""恢复工程返修复用原工作区和交付，MCP 测试通过隔离执行器拦截付费模型。"""

import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
from uuid import uuid4

from app.services.workflow import engine, pipeline, templates, workspace
from tests import test_mcp


class RecoveryRevisionTests(IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    def completed_project(self):
        """建立含共享脚本的四阶段真实归档，开发已在美术版本上修改脚本。"""
        skill = engine.KNOWLEDGE_DIR / "skill/docs/existing-game-iteration/SKILL.md"
        skill.parent.mkdir(parents=True, exist_ok=True)
        skill.write_text("---\nname: existing-game-iteration\ndescription: 已有工程迭代测试\n---\n请读取已有报告。")
        plan = {**templates.recovery_plan(), "auto_publish": True, "publish_slug": "old"}
        project = engine.create_project("恢复工程", "原换皮要求", None, [], production_plan=plan,
                                        model_provider="api-key", model_id="gpt-6.2-sol")
        project.update(link_pipeline=True, source_import={"engine": "static-web", "origin": {
            "recovery": {"requested_stage": "art", "runtime_sha256": "f" * 64}}})
        project["pipeline"].update(status="completed", completed_at=engine.now(), repair_cycles=1)
        work = engine.resolve_workspace(project["workspace"])
        (work / "workflow").mkdir()
        for stage in project["stages"]:
            name, run_id = stage["id"], uuid4().hex
            stage.update(status="completed", run_id=run_id, confirmed_at=engine.now(), confirmed_by="pipeline")
            run = {"id": run_id, "stage": name, "status": "completed", "project_id": project["id"],
                   "pipeline_id": project["pipeline"]["id"], "link_pipeline": True, "events": [],
                   "created_at": engine.now(), "updated_at": engine.now(), "artifacts": []}
            before = engine.snapshot(work)
            (work / f"workflow/{name}.md").write_text("旧版" + name)
            if name == "art":
                (work / "main.js").write_text("1")
                assets = [{"path": "main.js", "sha256": workspace.source_snapshot(work)["main.js"]}]
                (work / "workflow/art-manifest.json").write_text(json.dumps({"assets": assets}))
            if name == "code":
                run["initial_game_files"] = workspace.source_snapshot(work)
                (work / "main.js").write_text("2")
                call = {"name": "write_file", "id": "js", "args": {"file_path": "main.js", "content": "2"}}
                run["events"] = [
                    engine.event_entry("model_completed", "写入脚本", {"tool_calls": [call]}),
                    engine.event_entry("graph_update", "写入成功", {"message": {"type": "tool", "status": "success",
                                       "tool_call_id": "js", "content": "Updated file main.js"}}),
                ]
                digest = workspace.fingerprint_snapshot(workspace.source_snapshot(work))
                for command in ("npm run build", "npm test"):
                    run["events"].append(engine.event_entry("validation_completed", "验证通过", {
                        "command": command, "attempt": 1, "exit_code": 0, "source_before": digest, "source_after": digest,
                    }))
            engine.save("runs", run)
            run["artifacts"] = engine.collect_artifacts(run_id, work, before)
            engine.save("runs", run)
            project["pipeline"]["run_id"] = run_id
        engine.save("projects", project)
        return project

    async def test_three_revision_only_reopens_code_and_smoke(self):
        """显式返修保留前两阶段，不给 Three.js 添加 Defold 验收项。"""
        project = self.completed_project()
        project["source_import"]["origin"] = {"three_recovery": {"brand": {"name": True}, "assets": []}}
        project["production_plan"]["template_id"] = "three-web-recovery"
        engine.save("projects", project)
        args = dict(project_id=project["id"], request_id="three-fix", revision_brief="统一标题与图标")
        async with self.client() as client:
            answer = await self.call(client, "start_pipeline", **args)
            current = engine.load("projects", project["id"])
            self.assertEqual(current["stages"][:2], project["stages"][:2])
            self.assertEqual(current["pipeline"]["previous_pipeline_id"], project["pipeline"]["id"])
            self.assertNotIn("validation_policy", current["pipeline"])
            self.assertFalse(answer["production_plan"]["auto_publish"])
            self.assertIsNotNone(current["pipeline"]["run_id"], current["pipeline"])
            run = engine.load("runs", current["pipeline"]["run_id"])
            self.assertTrue(run["three_recovery"])
            self.assertIn(args["revision_brief"], run["prompt"])
            self.assertEqual(run["stage"], "code")
            self.assertEqual((await self.call(client, "start_pipeline", **args))["pipeline"]["id"],
                             current["pipeline"]["id"])

    async def test_explicit_modes_and_lightweight_polling(self):
        project = self.completed_project()
        args = dict(project_id=project["id"], request_id="full-regression", revision_brief="修复教学并全量回归",
                    validation_mode="full", motion_review="sample")
        async with self.client() as client:
            answer = await self.call(client, "start_pipeline", **args)
            self.assertEqual(answer["pipeline"]["validation_mode"], "full")
            current = engine.load("projects", project["id"])
            rid = current["pipeline"]["run_id"]
            run = engine.load("runs", rid)
            self.assertEqual(run["motion_samples"], "auto")
            self.assertEqual(run["validation_mode"], "full")
            duplicate = await client.call_tool("start_pipeline", {**args, "validation_mode": "auto"},
                                               raise_on_error=False)
            self.assertTrue(duplicate.is_error)
            # 摘要随事件原子更新。后续翻页和普通轮询都不需要载入全部模型输出。
            summary = {"verdict": "PASS", "samples": ["guide"], "cases": ["tests/hand.test.mjs"]}
            engine.event(rid, "recovery_review_saved", "已签收", {"attempt": 1, "summary": summary})
            engine.event(rid, "phase_started", "归档中", {"phase": "archiving"})
            view = await self.call(client, "get_run", run_id=rid)
            self.assertEqual(view["validation_summary"], summary)
            self.assertNotIn("events", view)
            self.assertFalse(current["production_plan"]["auto_publish"])

    async def test_same_workspace_revision_preserves_delivery_and_rejects_stale_controls(self):
        project = self.completed_project()
        pid, old = project["id"], project["pipeline"]["id"]
        original = {item["id"]: item["run_id"] for item in project["stages"]}
        args = dict(project_id=pid, request_id="revision", revision_brief="补齐教学动画")
        async with self.client() as client:
            unchanged = await self.call(client, "start_pipeline", project_id=pid, request_id="normal")
            self.assertEqual(unchanged["pipeline"]["status"], "completed")
            started = await self.call(client, "start_pipeline", **args)
            self.assertEqual(started["previous_delivery"], original)
            self.assertNotEqual(started["pipeline"]["id"], old)
            self.assertFalse(started["production_plan"]["auto_publish"])
            replay = await self.call(client, "start_pipeline", **args)
            self.assertEqual(replay["control_target"], started["control_target"])
            current = engine.load("projects", pid)
            self.assertEqual(current["workspace"], project["workspace"])
            self.assertEqual(current["brief"], project["brief"])
            self.assertEqual(current["stages"][:2], project["stages"][:2])
            self.assertEqual(current["pipeline_history"][0]["stages"], project["stages"])
            self.assertIsNone(current["stages"][-1]["run_id"])
            self.assertNotIn("repair_cycles", current["pipeline"])
            self.assertEqual(current["pipeline"]["status"], "running", current["pipeline"])
            run = engine.load("runs", current["pipeline"]["run_id"])
            self.assertEqual((run["stage"], run["provider"], run["model"]), ("code", "api-key", "gpt-6.2-sol"))
            self.assertTrue(run["motion_required"])
            self.assertEqual(run["motion_samples"], "auto")
            self.assertIn("main.js", run["inherited_art_revisions"])
            self.assertEqual(run["revision_brief"], args["revision_brief"])
            self.assertIn(args["revision_brief"], run["prompt"])
            self.assertIn(args["revision_brief"], pipeline.stage_prompt(current, "test"))
            # 独立验收发现缺失退回开发时，原返修要求和本轮缺陷都应进入下一次运行。
            failed = {**run, "stage": "test", "error": "验收未过",
                      "events": [engine.event_entry("failed", "待修复", {"error_type": "RecoveryRepairRequired"})]}
            with patch.object(pipeline, "_start_stage") as repair, patch.object(pipeline, "update_pipeline"):
                self.assertTrue(pipeline._retry_or_repair(current, "test", failed))
                self.assertIn(args["revision_brief"], repair.call_args.args[2])
                self.assertIn("验收未过", repair.call_args.args[2])
            self.assertTrue(engine.load("runs", original["test"])["artifacts"])
            for altered in ({"request_id": "second"}, {"revision_brief": "其他目标"}):
                rejected = await client.call_tool("start_pipeline", {**args, **altered}, raise_on_error=False)
                self.assertTrue(rejected.is_error)
            stale = {**started["control_target"], "pipeline_id": old}
            rejected = await client.call_tool("cancel_task", {"target": stale, "request_id": "stop"}, raise_on_error=False)
            self.assertTrue(rejected.is_error)
            self.assertEqual(len(engine.project_runs(pid)), 5)
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool("start_pipeline", args, raise_on_error=False)
            self.assertTrue(denied.is_error)
            self.assertIn("无权", denied.content[0].text)

    async def test_revision_after_verified_repair_preserves_last_delivery_and_samples(self):
        project = self.completed_project()
        pid = project["id"]
        previous = {"pipeline": project["pipeline"].copy(), "stages": [s.copy() for s in project["stages"]]}
        project["pipeline_history"] = [previous]
        test = engine.load("runs", project["pipeline"]["run_id"])
        project["pipeline"].update(id=uuid4().hex, status="failed", current_stage="test", motion_samples=["guide"])
        test.update(id=uuid4().hex, pipeline_id=project["pipeline"]["id"], status="failed",
                    source_import=project["source_import"])
        project["pipeline"]["run_id"] = test["id"]
        project["stages"][-1].update(status="failed", run_id=test["id"])
        engine.save("projects", project)
        engine.save("runs", test)
        args = dict(project_id=pid, request_id="retry-repair", revision_brief="修复回归用例")
        async with self.client() as client:
            # 普通失败及被替换的报告均不能开启新计划。
            self.assertTrue((await client.call_tool("start_pipeline", args, raise_on_error=False)).is_error)
            name = "workflow/test.md"
            content = "随机用例前提不稳定\n验收结论=REPAIR"
            call = {"name": "write_file", "id": "report", "args": {"file_path": name, "content": content}}
            test["events"] = [
                engine.event_entry("model_completed", "写入报告", {"tool_calls": [call]}),
                engine.event_entry("graph_update", "写入成功", {"message": {"type": "tool", "status": "success",
                                   "tool_call_id": "report", "content": "Updated file " + name}}),
                engine.event_entry("failed", "退回开发", {"error_type": "RecoveryRepairRequired"}),
            ]
            engine.save("runs", test)
            self.assertTrue((await client.call_tool("start_pipeline", args, raise_on_error=False)).is_error)
            (engine.resolve_workspace(project["workspace"]) / name).write_text(content)
            result = await self.call(client, "start_pipeline", **args)
            self.assertEqual(result["previous_delivery"]["test"], previous["pipeline"]["run_id"])
            self.assertEqual(result["pipeline"]["motion_samples"], ["guide"])
            self.assertEqual(result["pipeline"]["current_stage"], "code")
            self.assertFalse(result["production_plan"]["auto_publish"])

    async def test_invalid_project_and_failed_commit_do_not_schedule_or_store_receipt(self):
        project = self.completed_project()
        pid = project["id"]
        for changed in ({"link_pipeline": False}, {"pipeline": {**project["pipeline"], "status": "draft"}}):
            engine.save("projects", {**project, **changed})
            with self.assertRaisesRegex(ValueError, "仅已完成"):
                pipeline.start_pipeline(pid, revision_brief="返修")
        engine.save("projects", project)
        with self.assertRaisesRegex(ValueError, "不能为空"):
            pipeline.start_pipeline(pid, revision_brief="  ")
        with patch.object(pipeline, "change_pipeline", side_effect=ValueError("提交失败")):
            with self.assertRaisesRegex(ValueError, "提交失败"):
                pipeline.start_pipeline(pid, revision_brief="返修", control_receipt={"request_id": "failed"})
        self.assertNotIn(pid, pipeline.PIPELINES)
        self.assertEqual(engine.load("projects", pid), project)

    async def test_sample_choice_survives_checkpoint_and_is_bound_to_resume_receipt(self):
        project = self.completed_project()
        pid = project["id"]
        async with self.client() as client:
            started = await self.call(client, "start_pipeline", project_id=pid, request_id="full-1",
                                      revision_brief="补齐引导", motion_review="full")
            rid = engine.load("projects", pid)["pipeline"]["run_id"]
            self.assertNotIn("motion_samples", engine.load("runs", rid))
            paused = await self.call(client, "cancel_task", target=started["control_target"], request_id="pause-1")
            rows = [{"kind": "tutorial"}, {"kind": "effect"}]
            args = {"target": paused["control_target"], "request_id": "focus-1", "motion_samples": ["guide"]}
            with (patch("app.services.workflow.import_runtime.import_record", return_value={}),
                  patch("app.services.workflow.recovery_motion.inventory", return_value=rows),
                  patch("app.services.workflow.recovery_motion.read_plan",
                        return_value=({}, {"keys": ["guide", "burst"], "outside": []}))):
                resumed = await self.call(client, "resume_task", **args)
                self.assertEqual(resumed["pipeline"]["motion_samples"], ["guide"])
                self.assertEqual(resumed["pipeline"]["motion_review"], "sample")
                self.assertEqual(engine.load("runs", rid)["motion_samples"], ["guide"])
                self.assertTrue((await self.call(client, "resume_task", **args))["replayed"])
                rejected = await client.call_tool("resume_task", {**args, "motion_samples": ["burst"]},
                                                  raise_on_error=False)
                self.assertTrue(rejected.is_error)
