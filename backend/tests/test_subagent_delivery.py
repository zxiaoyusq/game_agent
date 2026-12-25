"""模拟模型决策，真实执行并行委派、工程写入、构建测试和版本交付。"""

import asyncio
import hashlib
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from langchain_core.messages import AIMessage, ToolMessage

from app.services.workflow import engine, validation
from tests import test_workflow_pipeline


class SubagentDeliveryTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_workflow_pipeline.PipelineTests.asyncSetUp
    asyncTearDown = test_workflow_pipeline.PipelineTests.asyncTearDown
    prepare_fixture = test_workflow_pipeline.PipelineTests.prepare_fixture

    async def test_parallel_writes_are_verified_and_archived_by_parent(self):
        self.prepare_fixture()
        original = engine.resolve_workspace(self.project["workspace"])
        # 构建入口同时依赖两个子任务的真实文件。额外测试脚本若被误调将立即暴露。
        build = original / "scripts/build.mjs"
        build.write_text("import {move} from '../rules.mjs';import {goal} from '../level.mjs';"
                         "if(goal!==12||move(9,6)!==goal) throw Error('未合并规则与关卡');" + build.read_text())
        (original / "scripts/test.mjs").write_text("throw Error('开发过程不应自动执行测试');")
        changes = {
            "新增关卡": ("write_file", {"file_path": "/level.mjs", "content": "export const goal = 12;"}),
            "调整规则": ("edit_file", {"file_path": "/rules.mjs", "old_string": "10", "new_string": "12"}),
        }
        version = {"name": "R1", "request": "延长棋盘", "requirements": list(changes)}
        evidence = [{"item": i, "path": args["file_path"].lstrip("/"), "result": goal}
                    for i, (goal, (_, args)) in enumerate(changes.items(), 1)]
        steps = [("write_file", {"file_path": "/workflow/code.md", "content": "棋盘终点调整为 12"}),
                 ("run_validation", {"command": "npm run build"}),
                 ("submit_milestone", {"evidence": evidence})]
        barrier = asyncio.Barrier(2)

        async def scripted(model, messages):
            tools = {item["function"]["name"] for item in model.tool_definitions}
            request = next(item.text for item in messages if item.type == "human")
            results = [item for item in messages if isinstance(item, ToolMessage)]
            for result in results:
                self.assertEqual(result.status, "success", result.text[:400])
            if request in changes:
                parent_only = {"task", "request_user_input", "submit_milestone", "submit_recovery_review"}
                self.assertFalse(parent_only & tools, "子任务不得继续委派、提问或代替主图提交验收")
                if results:
                    return AIMessage(content=request + "完成"), []
                # 串行执行会在这里超时。两个独立上下文故意使用相同的调用编号。
                await asyncio.wait_for(barrier.wait(), timeout=5)
                name, args = changes[request]
                calls = [{"id": "write-1", "name": name, "args": args}]
            elif not results:
                self.assertLessEqual({"task", "submit_milestone"}, tools)
                calls = [{"id": f"task-{i}", "name": "task",
                          "args": {"subagent_type": "general-purpose", "description": goal}}
                         for i, goal in enumerate(changes)]
            else:
                # 主图等两个结果返回后再验证，并以各自的真实改动提交逐项证据。
                self.assertCountEqual([item.text for item in results if item.name == "task"],
                                      [goal + "完成" for goal in changes])
                name, args = steps[len(results) - len(changes)]
                calls = [{"id": f"main-{len(results)}", "name": name, "args": args}]
            return AIMessage(content="", tool_calls=calls), []

        with patch.object(engine.CodexChatModel, "_invoke_cli", scripted):
            started = engine.start_run(self.project["id"], "code", "调整棋盘", execution_mode="standalone",
                                       skill_mode="manual", execution={"milestones": [version]})
            await asyncio.wait_for(engine.WORKERS[started["id"]], timeout=30)
        run = engine.load("runs", started["id"])
        self.assertEqual(run["status"], "completed", run["error"])
        self.assertEqual(run["milestones"][0]["evidence_count"], 2)
        self.assertEqual([e["data"]["command"] for e in run["events"] if e["type"] == "validation_completed"],
                         ["npm run build"])
        # 即便两个子图的模型产生相同编号，工具回执和存档哈希仍应逐文件对应。
        written = validation.written_file_evidence(run)
        receipts = {e["data"]["path"]: e["data"] for e in run["events"] if e["type"] == "file_written"}
        self.assertNotIn("subagent_id", receipts["workflow/code.md"])
        self.assertNotEqual(receipts["level.mjs"]["subagent_id"], receipts["rules.mjs"]["subagent_id"])
        self.assertNotEqual(receipts["level.mjs"]["call_id"], receipts["rules.mjs"]["call_id"])
        with ZipFile(engine.artifact_file(run["id"], run["milestones"][0]["artifact_id"])) as archive:
            for path in ("rules.mjs", "level.mjs"):
                self.assertEqual(receipts[path]["sha256"], written[path])
                self.assertEqual(written[path], hashlib.sha256(archive.read(path)).hexdigest())
        self.assertFalse((original / "level.mjs").exists())
        self.assertIn("10", (original / "rules.mjs").read_text())
