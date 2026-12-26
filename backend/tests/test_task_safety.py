"""统一任务的安全边界和故障恢复。使用实际回执、存储和 MCP，仅隔离外部模型与计费。"""

import asyncio
from functools import partial
import unittest
from unittest.mock import patch

from app.models.game_task import GameTask
from app.services import documents
from app.services.workflow import engine, image_budget, task_intake, visual_review
from tests import test_mcp
from tests.game_task_helpers import route_to, submit_and_wait


class TaskSafetyTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def test_atomic_budget_retry_resume_and_decline(self):
        """最后一个额度只能被抢到一次。重试计费、恢复不清零，拒绝后停止重复追问。"""
        async with self.client() as client:
            task = await submit_and_wait(self, client, project_id=self.project["id"], prompt="画背景",
                                         request_id="draw", target="art", image_budget=1)
            run_id = task["run_id"]
            emit = partial(engine.event, run_id)
            results = await asyncio.gather(*[
                asyncio.to_thread(emit, "image_generation_started", "准备生图", {"call_id": str(i)})
                for i in range(3)], return_exceptions=True)
            self.assertEqual(results.count(None), 1)
            self.assertEqual(sum(isinstance(v, image_budget.BudgetExceeded) for v in results), 2)
            with self.assertRaises(image_budget.BudgetExceeded):
                emit("image_generation_retry", "重试", {})
            stopped = await self.call(client, "cancel_task", target=task["control_target"], request_id="stop")
            await self.call(client, "resume_task", target=stopped["control_target"], request_id="resume")
            with patch.object(image_budget, "interrupt", side_effect=["追加 1 次", "停止生图"]) as confirm:
                params = {"destination": "hero.png"}
                self.assertTrue(await image_budget.begin(emit, params))
                self.assertFalse(await image_budget.begin(emit, params))
                self.assertFalse(await image_budget.begin(emit, params))
                self.assertEqual(confirm.call_count, 2)
            result = await self.call(client, "get_task", task_id=task["task_id"])
            self.assertEqual((result["attempt"], result["image_attempts"], result["image_budget"]), (2, 2, 2))
            page = await self.call(client, "get_run", run_id=run_id, after_event=0, event_limit=1)
            self.assertEqual(page["task_id"], task["task_id"])
            self.assertEqual((page["image_attempts"], page["image_budget"]), (2, 2))

    async def test_review_survives_paging_without_repeating_asset_paths(self):
        """状态页传递复核结论。只有主动读详情才附上完整的贴图路径。"""
        async with self.client() as client:
            task = await submit_and_wait(self, client, project_id=self.project["id"],
                                         prompt="保留背景", request_id="review")
            run = engine.load("runs", task["run_id"])
            run["visual_review"] = {"status": "completed", "results": []}
            item = {"object": "背景", "source": "reuse", "status": "unverified", "paths": ["index.html"]}
            run["asset_check"] = {"status": "unverified", "items": [item]}
            engine.save("runs", run)
            status = await self.call(client, "get_task", task_id=task["task_id"])
            page = await self.call(client, "get_run", run_id=run["id"], after_event=0, event_limit=1)
            detail = await self.call(client, "get_run", run_id=run["id"], include_details=True)
            for view in (status, page):
                self.assertEqual(view["visual_review"], run["visual_review"])
                self.assertEqual(view["asset_check"]["status"], "unverified")
                self.assertNotIn("paths", view["asset_check"]["items"][0])
            self.assertEqual(detail["asset_check"], run["asset_check"])

    async def test_task_recovery_does_not_repeat_model_or_launch(self):
        """模拟回填 task_id 前重启。后台只找回同一次提交的 run_id。"""
        async with self.client() as client:
            task = await submit_and_wait(self, client, target="prototype", project_id=self.project["id"],
                                         prompt="只写策划", request_id="recover-intake")
            key = task_intake._key(task["task_id"])
            record = documents.read(key)
            record.pop("run_id")
            task_intake._save(record, status="running", phase="dispatching")
            service = task_intake.TaskIntake()
            with patch.object(task_intake.task_routing, "classify_task") as classify:
                await service.recover(self.app.state.task_mcp_verifier)
                await asyncio.gather(*list(service.pending.values()))
                classify.assert_not_awaited()
            recovered = await self.call(client, "get_task", task_id=task["task_id"])
            self.assertEqual(recovered.get("run_id"), task["run_id"], recovered)
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)

    async def test_queued_task_recovers_and_unauthorized_scope_is_not_dispatched(self):
        for scope in ("mcp:admin", "mcp:revoked"):
            task_intake._register(GameTask(request_id="queued", project_id=self.project["id"], prompt="只提供方案"),
                                  scope, ("*",), True)
        with route_to("prototype"):
            service = task_intake.TaskIntake()
            await service.recover(self.app.state.task_mcp_verifier)
            await asyncio.gather(*list(service.pending.values()))
        records = documents.read_all(engine.STORE / "submission_status/task")
        self.assertEqual({r["scope"]: r["status"] for r in records.values()},
                         {"mcp:admin": "submitted", "mcp:revoked": "failed"})
        self.assertEqual(len(engine.project_runs(self.project["id"])), 1)

    async def test_ambiguous_request_never_creates_a_project(self):
        async with self.client() as client:
            before = len(engine.list_projects())
            result = await submit_and_wait(self, client, target="needs_clarification", prompt="按昨天说的改",
                                           request_id="clarify")
            self.assertEqual(result["status"], "needs_clarification")
            self.assertFalse(result["started"])
            self.assertEqual(len(engine.list_projects()), before)
            self.assertNotIn("run_id", result)

    async def test_verifier_is_advisory_and_does_not_fall_back_to_paid_model(self):
        run = {"goals": ["点击后积分增加"], "provider": "codex-login"}
        with patch.object(visual_review.model_runtime, "create_api_model") as api:
            result = await visual_review.review(run, self.root, None, store=engine.STORE)
            self.assertEqual(result["status"], "skipped")
            api.assert_not_called()
            result = await visual_review.review(dict(run, provider="api-key"), self.root, None, store=engine.STORE)
            self.assertEqual(result["status"], "unavailable")
            self.assertFalse(result["results"])
