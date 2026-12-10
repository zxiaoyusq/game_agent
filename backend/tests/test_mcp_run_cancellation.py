"""经 MCP 验证取消请求的执行次数、持久去重和全流程归属。"""

import asyncio
import unittest
from unittest.mock import patch

from app.services.workflow import engine, pipeline, remote_actions
from app.services.workflow.submissions import describe_submission
from tests import test_mcp, test_workflow_pipeline


class RunCancellationTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    start = test_mcp.MCPTests.start

    async def test_resume_standalone_with_a_new_model_binds_the_selection_to_the_receipt(self):
        """模型取自独立运行。无效选择不消耗轮次，同参数重连只返回原收据。"""
        original = "claude-sonnet-5-5-kiro"
        selected = "gpt-6.2-sol"
        run = engine.start_run(self.project["id"], "art", "保留已有美术继续换皮", execution_mode="standalone",
                               model_provider="api-key", model_id=original)
        async with self.client() as client:
            capabilities = await self.call(client, "get_capabilities")
            self.assertTrue(capabilities["workflow_features"]["resume_model_selection"])
            first = await self.call(client, "get_run", run_id=run["id"])
            stopped = await self.call(client, "cancel_task", target=first["control_target"], request_id="stop-art")
            arguments = {"target": stopped["control_target"], "request_id": "switch-art"}
            invalid = await client.call_tool("resume_task", {**arguments, "model_id": "missing-model"}, raise_on_error=False)
            self.assertTrue(invalid.is_error)
            unchanged = await self.call(client, "get_run", run_id=run["id"])
            self.assertEqual((unchanged["attempt"], unchanged["model_id"], unchanged["status"]), (1, original, "cancelled"))
            # 仅传 model_id，应继承运行的 API 来源，即便该项目默认是 Codex 登录。
            resumed = await self.call(client, "resume_task", **arguments, model_id=selected)
            self.assertEqual((resumed["id"], resumed["attempt"], resumed["model_provider"], resumed["model_id"]),
                             (run["id"], 2, "api-key", selected))
            self.assertFalse(resumed["replayed"])
            details = await self.call(client, "get_run", run_id=run["id"], after_event=stopped["event_cursor"])
            event = next(item for item in details["events"] if item["type"] == "resumed")
            self.assertEqual(event["data"], {"attempt": 2, "previous_model_id": original, "previous_model_provider": "api-key",
                                             "model_id": selected, "model_provider": "api-key", "model_changed": True})
            worker = engine.WORKERS[run["id"]]

        async with self.client() as client:
            replay = await self.call(client, "resume_task", **arguments, model_id=selected)
            self.assertTrue(replay["replayed"])
            self.assertEqual(replay["control_target"], resumed["control_target"])
            for altered in ({}, {"model_id": original}, {"model_id": selected, "model_provider": "api-key"}):
                conflict = await client.call_tool("resume_task", {**arguments, **altered}, raise_on_error=False)
                self.assertTrue(conflict.is_error)
                self.assertIn("不同参数", conflict.content[0].text)
            stale = await client.call_tool("resume_task", {**arguments, "request_id": "late", "model_id": selected},
                                           raise_on_error=False)
            self.assertTrue(stale.is_error)
            self.assertIs(engine.WORKERS[run["id"]], worker)
            self.assertEqual(len(engine.project_runs(self.project["id"])), 1)

    async def test_between_stage_resume_rejects_model_selection_and_preserves_normal_resume(self):
        """阶段间暂停尚无可恢复的运行。仍可用原目标和未消费的请求标识继续调度。"""
        project = engine.create_project("阶段交界", "", None, [], production_plan=test_workflow_pipeline.simple_plan())
        pipeline.update_pipeline(project["id"], status="interrupted")
        async with self.client() as client:
            before = await self.call(client, "get_project", project_id=project["id"])
            arguments = {"target": before["control_target"], "request_id": "resume-between"}
            rejected = await client.call_tool("resume_task", {**arguments, "model_id": "gpt-6.2-sol"}, raise_on_error=False)
            self.assertTrue(rejected.is_error)
            self.assertIn("没有可换模型恢复的阶段运行", rejected.content[0].text)
            after = await self.call(client, "get_project", project_id=project["id"])
            self.assertEqual(after["pipeline"], before["pipeline"])
            self.assertNotIn(project["id"], pipeline.PIPELINES)
            resumed = await self.call(client, "resume_task", **arguments)
            self.assertFalse(resumed["replayed"])
            self.assertEqual(resumed["pipeline"]["status"], "running")
            await self.call(client, "cancel_task", target=resumed["control_target"], request_id="stop-between")

    async def test_cancel_replay_and_first_late_delivery_after_resume(self):
        async with self.client() as client:
            run = await self.start(client)
            run_id = run["id"]
            # 历史记录可能未写 attempt；读取与首次取消须使用同一默认次数。
            record = engine.load("runs", run_id)
            record.pop("attempt")
            engine.save("runs", record)
            first_target = (await self.call(client, "get_run", run_id=run_id))["control_target"]
            self.assertEqual(first_target, {"kind": "run", "run_id": run_id, "attempt": 1})
            first = await self.call(client, "cancel_task", target=first_target, request_id="cancel-one")
            self.assertEqual((first["status"], first["affected_target"]), ("cancelled", first_target))
            self.assertFalse(first["replayed"])
            resumed = await self.call(client, "resume_task", target=first["control_target"], request_id="resume-one")
            self.assertEqual(resumed["attempt"], 2)
            worker = engine.WORKERS[run_id]

        async with self.client() as client:
            # 重连可重放已受理的同一次操作，初次迟到或改参数的操作不得修改最新执行。
            for name, key in (("cancel_task", "cancel-one"), ("resume_task", "resume-one")):
                replay = await self.call(client, name, target=first_target, request_id=key)
                self.assertEqual(replay["control_target"], resumed["control_target"])
                self.assertTrue(replay["replayed"])
                conflict = await client.call_tool(name, {"target": resumed["control_target"], "request_id": key},
                                                  raise_on_error=False)
                self.assertTrue(conflict.is_error)
                self.assertIn("不同参数", conflict.content[0].text)
            for invalid in (first_target, {**first_target, "attempt": 3}, {**first_target, "attempt": True},
                            {"kind": "run", "run_id": run_id},
                            {**first_target, "project_id": self.project["id"]}):
                with self.subTest(target=invalid):
                    late = await client.call_tool("cancel_task", {"target": invalid, "request_id": "first-late"},
                                                  raise_on_error=False)
                    self.assertTrue(late.is_error)
            self.assertIs(engine.WORKERS[run_id], worker)
            self.assertFalse(worker.done())
            stopped = await self.call(client, "cancel_task", target=resumed["control_target"], request_id="cancel-two")
            self.assertEqual((stopped["status"], stopped["attempt"]), ("cancelled", 2))
        receipts = engine.load("projects", self.project["id"])["remote_operations"]
        self.assertEqual([item["request_id"] for item in receipts], ["cancel-one", "resume-one", "cancel-two"])
        # 已完成的收据仍须重新鉴权。
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool("cancel_task", {"target": first_target, "request_id": "cancel-one"},
                                            raise_on_error=False)
            self.assertTrue(denied.is_error)
            self.assertIn("无权", denied.content[0].text)

    async def test_pipeline_child_cancel_requires_matching_current_run_pipeline_and_attempt(self):
        project = engine.create_project("归属测试", "", None, [], production_plan=test_workflow_pipeline.simple_plan())
        async with self.client() as client:
            await self.call(client, "start_pipeline", project_id=project["id"], request_id="start-plan")
            owner = await self.call(client, "get_project", project_id=project["id"])
            plan_target = owner["control_target"]
            self.assertEqual(plan_target, {"kind": "pipeline", "project_id": project["id"],
                                           "pipeline_id": owner["pipeline"]["id"], "attempt": 1})
            run_id = owner["pipeline"]["run_id"]
            current = engine.load("runs", run_id)
            # 接管已有手动阶段时，运行没有原生 pipeline_id，仍然须明确这是对整条计划的操作。
            current.pop("pipeline_id")
            engine.save("runs", current)
            target = (await self.call(client, "get_run", run_id=run_id))["control_target"]
            self.assertEqual(target, {**plan_target, "run_id": run_id, "run_attempt": 1})
            for wrong in ({"kind": "run", "run_id": run_id, "attempt": 1},
                          {**target, "pipeline_id": "unrelated"}, {**target, "run_attempt": 2},
                          {**plan_target, "run_id": run_id}):
                rejected = await client.call_tool("cancel_task", {"target": wrong, "request_id": "wrong-scope"},
                                                  raise_on_error=False)
                self.assertTrue(rejected.is_error)
                self.assertEqual(engine.load("projects", project["id"])["pipeline"]["status"], "running")

            stopped = await self.call(client, "cancel_task", target=target, request_id="cancel-child")
            self.assertEqual(stopped["pipeline"]["status"], "cancelled")
            # 恢复失败既不能消耗轮次，也不能把未受理的 request_id 标为已成功。
            with patch.object(engine, "resume_run", side_effect=ValueError("模拟准备检查点失败")):
                failed = await client.call_tool("resume_task", {
                    "target": stopped["control_target"], "request_id": "resume-plan"}, raise_on_error=False)
                self.assertTrue(failed.is_error)
            rolled_back = await self.call(client, "get_project", project_id=project["id"])
            self.assertEqual(rolled_back["pipeline"], stopped["pipeline"])
            self.assertNotIn(project["id"], pipeline.PIPELINES)
            with patch.object(pipeline, "launch", side_effect=RuntimeError("模拟调度器启动失败")):
                failed = await client.call_tool("resume_task", {
                    "target": stopped["control_target"], "request_id": "resume-plan"}, raise_on_error=False)
                self.assertTrue(failed.is_error)
            self.assertEqual(engine.load("runs", run_id)["status"], "cancelled")
            switched = {"target": stopped["control_target"], "request_id": "resume-plan",
                        "model_provider": "api-key", "model_id": "gpt-6.2-sol"}
            await self.call(client, "resume_task", **switched)
            active = await self.call(client, "get_run", run_id=run_id)
            self.assertEqual(active["control_target"], {**target, "attempt": 2, "run_attempt": 2})
            self.assertEqual((active["model_provider"], active["model_id"]), ("api-key", "gpt-6.2-sol"))
            self.assertTrue((await self.call(client, "resume_task", **switched))["replayed"])
            conflict = await client.call_tool("resume_task", {**switched, "model_id": "gpt-6.1-sol"}, raise_on_error=False)
            self.assertTrue(conflict.is_error)
            self.assertIn("不同参数", conflict.content[0].text)
            replay = await self.call(client, "cancel_task", target=target, request_id="cancel-child")
            self.assertEqual(replay["pipeline"]["status"], "running")
            # 项目与步骤两种旧目标的初次迟到均被拦住。
            for stale in (target, plan_target):
                rejected = await client.call_tool("cancel_task", {"target": stale, "request_id": "too-late"},
                                                  raise_on_error=False)
                self.assertTrue(rejected.is_error)
            await self.call(client, "cancel_task", target=active["control_target"], request_id="cancel-active")

    async def test_v2_control_receipts_survive_stage_changes_and_reconnection(self):
        """用发布过的 2.x 摘要格式写入历史记录，3.0 回放读取当前运行而非重复执行。"""
        scope = "mcp:admin"
        project = engine.create_project("历史流水线", "", None, [], production_plan=test_workflow_pipeline.simple_plan())
        async with self.client() as client:
            await self.call(client, "start_pipeline", project_id=project["id"], request_id="plan")
            owner = await self.call(client, "get_project", project_id=project["id"])
            run_id = owner["pipeline"]["run_id"]
            pinned = (await self.call(client, "get_run", run_id=run_id))["control_target"]
            await engine.cancel_run(run_id, expected_attempt=1)
            legacy = describe_submission("child-v2", scope, {"operation": "cancel_run", "run_id": run_id,
                                                              "expected_attempt": 1})
            remote_actions.record_operation(project["id"], legacy, "cancel_run")
            for operation in ("cancel_pipeline", "resume_pipeline"):
                receipt = describe_submission(operation, scope, {"operation": operation, "project_id": project["id"]})
                remote_actions.record_operation(project["id"], receipt, operation)
            pipeline.resume_pipeline(project["id"])
            # 模拟项目已经推进到另一阶段，原阶段仍保留记录，旧请求可以安全读取当前状态。
            await asyncio.sleep(0)
            pipeline.update_pipeline(project["id"], run_id="next-stage")
            for tool, target, key in (("cancel_task", pinned, "child-v2"),
                                      ("cancel_task", owner["control_target"], "cancel_pipeline"),
                                      ("resume_task", owner["control_target"], "resume_pipeline")):
                replay = await self.call(client, tool, target=target, request_id=key)
                self.assertTrue(replay["replayed"])
                self.assertEqual((replay["pipeline"]["status"], replay["pipeline"]["attempt"]), ("running", 2))
                self.assertEqual(replay["pipeline"]["run_id"], "next-stage")
            altered = await client.call_tool("resume_task", {"target": owner["control_target"], "request_id": "resume_pipeline",
                                                             "model_id": "gpt-6.2-sol"}, raise_on_error=False)
            self.assertTrue(altered.is_error)
            self.assertIn("不同参数", altered.content[0].text)
            altered = await client.call_tool("cancel_task", {"target": pinned, "request_id": "cancel_pipeline"},
                                             raise_on_error=False)
            self.assertTrue(altered.is_error)
            self.assertIn("不同参数", altered.content[0].text)
            stale = await client.call_tool("cancel_task", {"target": pinned, "request_id": "late-v2"},
                                           raise_on_error=False)
            self.assertTrue(stale.is_error)

            manual = await self.start(client)
            target = manual["control_target"]
            await engine.cancel_run(manual["id"], expected_attempt=1)
            receipt = describe_submission("single-v2", scope, {"operation": "cancel_run", "run_id": manual["id"],
                                                               "expected_attempt": 1})
            remote_actions.record_operation(self.project["id"], receipt, "cancel_run")
            engine.resume_run(manual["id"], request_id="resume-v2", request_scope=scope)
            for tool, key in (("cancel_task", "single-v2"), ("resume_task", "resume-v2")):
                replay = await self.call(client, tool, target=target, request_id=key)
                self.assertEqual((replay["status"], replay["attempt"]), ("queued", 2))
            changed = await client.call_tool("resume_task", {"target": target, "request_id": "resume-v2",
                                                             "model_id": "gpt-6.2-sol"}, raise_on_error=False)
            self.assertTrue(changed.is_error)
            self.assertIn("不同参数", changed.content[0].text)
            conflict = await client.call_tool("cancel_task", {"target": replay["control_target"], "request_id": "resume-v2"},
                                              raise_on_error=False)
            self.assertTrue(conflict.is_error)
            self.assertIn("不同参数", conflict.content[0].text)
            self.assertEqual(engine.load("runs", manual["id"])["status"], "queued")

    async def test_web_can_resume_a_cancelled_child_independently(self):
        """网页只恢复步骤后，MCP 能实际停止这一个 worker，并仍保留计划原有的取消状态。"""
        project = engine.create_project("手动接手", "", None, [], production_plan=test_workflow_pipeline.simple_plan())
        async with self.client() as client:
            started = await self.call(client, "start_pipeline", project_id=project["id"], request_id="plan")
            owner = await self.call(client, "get_project", project_id=project["id"])
            run_id = owner["pipeline"]["run_id"]
            await self.call(client, "cancel_task", target=started["control_target"], request_id="cancel")
            engine.resume_run(run_id)
            active = await self.call(client, "get_run", run_id=run_id)
            self.assertEqual(active["control_target"], {"kind": "run", "run_id": run_id, "attempt": 2})
            self.assertIsNone(active["pipeline_id"])
            stopped = await self.call(client, "cancel_task", target=active["control_target"], request_id="stop-manual")
            self.assertEqual(stopped["status"], "cancelled")
            worker = engine.WORKERS.get(run_id)
            self.assertTrue(worker is None or worker.done())
            plan = await self.call(client, "get_project", project_id=project["id"])
            self.assertEqual(plan["pipeline"]["status"], "cancelled")
            self.assertEqual(plan["control_target"], started["control_target"])
            noop = {"target": plan["control_target"], "request_id": "already-cancelled"}
            self.assertFalse((await self.call(client, "cancel_task", **noop))["replayed"])
            self.assertTrue((await self.call(client, "cancel_task", **noop))["replayed"])

    async def test_project_bound_target_does_not_reveal_foreign_runs(self):
        """向有权限的计划填入外部或不存在的步骤，服务端给出完全相同的错误。"""
        project = engine.load("projects", self.other_project["id"])
        project.update(production_plan=test_workflow_pipeline.simple_plan(),
                       pipeline={"id": "authorized-pipeline", "status": "draft", "run_id": None})
        engine.save("projects", project)
        other = engine.start_run(self.project["id"], "prototype")
        async with self.client(self.restricted_token) as client:
            started = await self.call(client, "start_pipeline", project_id=project["id"], request_id="start")
            messages = []
            for run_id in (other["id"], "missing-child"):
                target = {**started["control_target"], "run_id": run_id, "run_attempt": 1}
                result = await client.call_tool("cancel_task", {"target": target, "request_id": "wrong-child"},
                                                raise_on_error=False)
                self.assertTrue(result.is_error)
                messages.append(result.content[0].text)
            self.assertEqual(messages[0], messages[1])
            self.assertEqual(engine.load("runs", other["id"])["status"], "queued")

    async def test_resume_from_another_entry_while_old_worker_is_finishing(self):
        """在等待取消完成期间由另一入口恢复，旧取消返回最新状态并保留新 worker。"""
        cleaning = asyncio.Event()
        finish = asyncio.Event()

        async def execute(run_id, resume=False):
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                if not resume:
                    engine.set_status(run_id, "cancelled")
                    cleaning.set()
                    await finish.wait()
                raise

        with patch.object(engine, "execute_run", execute):
            async with self.client() as client:
                run = await self.start(client)
                stopping = asyncio.create_task(self.call(client, "cancel_task", target=run["control_target"], request_id="racing"))
                try:
                    await asyncio.wait_for(cleaning.wait(), 5)
                    # 网页接口及自动调度与 MCP 共用引擎，不经过 MCP 会话锁。
                    engine.resume_run(run["id"])
                    replacement = engine.WORKERS[run["id"]]
                finally:
                    finish.set()
                result = await asyncio.wait_for(stopping, 5)
                self.assertEqual((result["attempt"], result["status"]), (2, "queued"))
                self.assertIs(engine.WORKERS[run["id"]], replacement)
                self.assertFalse(replacement.done())

    async def test_worker_finishing_after_an_answer_preserves_the_same_attempt(self):
        """HITL 答复延续原轮次，实际旧协程的取消回写与 finally 均不得移除答复启动的新 worker。"""
        await self.check_worker_cleanup_after_answer(raise_cleanup_error=False)

    async def test_checkpoint_cleanup_error_cannot_fail_the_worker_started_by_an_answer(self):
        """检查点清理将 CancelledError 转为 RuntimeError，也只能结束被取消的旧协程。"""
        await self.check_worker_cleanup_after_answer(raise_cleanup_error=True)

    async def test_current_worker_cleanup_error_still_completes_requested_cancellation(self):
        entered = asyncio.Event()

        async def cleanup_fails(model_id):
            entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                raise RuntimeError("模拟模型连接关闭失败")

        with patch.object(engine, "execute_run", self.real_execute), patch.object(engine, "inspect_runtime", cleanup_fails):
            run = engine.start_run(self.project["id"], "prototype", model_provider="codex-login")
            await asyncio.wait_for(entered.wait(), 5)
            async with self.client() as client:
                target = (await self.call(client, "get_run", run_id=run["id"]))["control_target"]
                stopped = await self.call(client, "cancel_task", target=target, request_id="cancel-current")
            self.assertEqual(stopped["status"], "cancelled")
            self.assertNotIn(run["id"], engine.WORKERS)

    async def check_worker_cleanup_after_answer(self, *, raise_cleanup_error):
        entered, cleaning, finish = asyncio.Event(), asyncio.Event(), asyncio.Event()

        async def interrupted_runtime(model_id):
            entered.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                # 模拟已公开问题的图正在异步关闭检查点，期间允许从另一入口回答。
                engine.set_status(run_id, "awaiting_input", interrupts=[{"id": "color", "value": "请选择颜色"}])
                cleaning.set()
                await finish.wait()
                if raise_cleanup_error:
                    raise RuntimeError("模拟旧检查点清理失败")
                raise

        with patch.object(engine, "execute_run", self.real_execute), patch.object(engine, "inspect_runtime", interrupted_runtime):
            run_id = engine.start_run(self.project["id"], "prototype", model_provider="codex-login")["id"]
            await asyncio.wait_for(entered.wait(), 5)
            async with self.client() as client:
                target = (await self.call(client, "get_run", run_id=run_id))["control_target"]
                stopping = asyncio.create_task(self.call(client, "cancel_task", target=target, request_id="old-worker"))
                try:
                    await asyncio.wait_for(cleaning.wait(), 5)
                    with patch.object(engine, "execute_run", self.hold_execution):
                        answered = await self.call(client, "answer_questions", run_id=run_id, request_id="answer-color",
                                                   answers={"color": "蓝色"})
                        replacement = engine.WORKERS[run_id]
                finally:
                    finish.set()
                result = await asyncio.wait_for(stopping, 5)
                self.assertEqual((answered["attempt"], answered["status"]), (1, "queued"))
                self.assertEqual(result["control_target"], answered["control_target"])
                self.assertIs(engine.WORKERS[run_id], replacement)
                self.assertFalse(replacement.done())
