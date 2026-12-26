"""离线模型驱动真实 DeepAgents、QuickJS、原生验证脚本和检查点，不消费 API 额度。"""

import asyncio
import json
import os
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest.mock import Mock, patch

from deepagents import create_deep_agent
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from app import database
from app.services import documents
from app.services.workflow import agent_runner, checkpoint_store, interpreter, remote, skill_routing
from app.services.workflow.codex_model import CodexChatModel
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.execution_budget import ExecutionBudget
from app.services.workflow.tools import create_workflow_tools
from tests.postgres import isolated_schema, postgres_dsn


class ProbeModel(FakeMessagesListChatModel):
    def bind_tools(self, tools, **kwargs):
        return self


def call(key, name="eval", **args):
    return AIMessage(content="", tool_calls=[{"name": name, "id": key, "args": args}])


class InterpreterTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.work = self.root / "game"
        self.work.mkdir()
        (self.root / "ref").mkdir()
        self.run = {"id": "analysis", "stage": "code", "execution_mode": "workflow", "events": [],
                    "interpreter_reason": "inventory", "interpreter_archives": ["assets.zip"], "initial_snapshot": {}}
        self.store = self.root / "state"
        self.budget = ExecutionBudget(self.run, self.log)
        self.tools = create_workflow_tools(root=self.root, knowledge_dir=self.root / "knowledge",
                                           workspace=self.work, run=self.run, emit=self.budget, load_run=lambda: self.run)
        self.saver = InMemorySaver()

    def log(self, kind, message, data):
        events = self.run["events"]
        events.append({"type": kind, "seq": len(events) + 1, "time": "2026-12-20T01:02:03Z", "message": message,
                       "data": compact_event(kind, data)})

    def events(self, kind):
        return [item["data"] for item in self.run["events"] if item["type"] == kind]

    def graph(self, *calls):
        backend = agent_runner.create_runtime_backend(self.store, self.run, self.work)
        model = ProbeModel(responses=[*calls, AIMessage(content="结束")])
        layers = agent_runner._middleware(self.run, model, "local", self.work, self.store, self.budget,
                                          lambda: self.run, False, backend=backend, tools=self.tools)
        return create_deep_agent(model=model, backend=backend, tools=self.tools, middleware=layers,
                                 subagents=[], checkpointer=self.saver)

    async def play(self, *calls):
        graph = self.graph(*calls)
        result = await agent_runner._invoke(graph, self.run, "执行", resume=False, emit=self.budget, pause=Mock())
        self.assertEqual(result, "结束")
        state = await graph.aget_state({"configurable": {"thread_id": self.run["id"]}})
        self.assertFalse(state.values.get("_quickjs_snapshot_payload"))
        return {m.tool_call_id: m for m in state.values["messages"] if isinstance(m, ToolMessage)}

    def test_routing_and_archive_scope(self):
        cases = [("prototype", "拆解基线", "baseline"), ("art", "批量分析图集映射", "inventory"),
                 ("code", "丰富关卡配置", "config"), ("test", "对比报告", "report"),
                 ("art", "只改一个 logo", None), ("code", "把标题调大", None),
                 ("art", "换皮", "reskin"), ("art", "不用批量处理，保留原图", None)]
        for stage, prompt, expected in cases:
            run = {"stage": stage, "source_import": {"file_count": 300}, "execution_mode": "standalone"}
            if expected in {"config", "inventory", "reskin"}:
                run["task_route"] = {"analysis": expected}
            with self.subTest(prompt=prompt):
                self.assertEqual(skill_routing.analysis_reason(run, prompt, {"brief": "上次要求批量改图"}), expected)
                self.assertIsNone(skill_routing.analysis_reason({**run, "runtime_only": True}, prompt, {}))
        self.assertEqual(interpreter.allowed_archives(["ref/public.zip", "mcp-inputs/a/hash/a.zip",
                         "mcp-inputs/b/hash/other.zip", "folder", "plain.txt"], "mcp:a"),
                         ["public.zip", "mcp-inputs/a/hash/a.zip"])
        with patch.dict(os.environ, GAME_CODE_INTERPRETER="off"):
            self.assertFalse(interpreter.available())
        # 历史运行不根据最新简报或工具目录重新选择。
        self.assertFalse(interpreter.create_layers({"stage": "art"}, self.work, self.tools, self.log))
        with patch.object(interpreter, "CodeInterpreterMiddleware", None):
            self.assertFalse(interpreter.create_layers(self.run, self.work, self.tools, self.log))
            self.assertTrue(self.events("interpreter_unavailable"))

    async def test_real_archive_pagination_and_private_audit(self):
        with zipfile.ZipFile(self.root / "ref/assets.zip", "w") as archive:
            for i in range(280):
                archive.writestr(f"data/{i:03}.json", str(i % 230))
        script = """
            const hashes = new Set()
            let offset = 0, files = 0
            do {
                const page = await tools.listReferenceArchive({path:"ref/assets.zip",offset})
                for (const item of page.entries) { hashes.add(item.sha256); files++ }
                offset = page.next_offset
            } while (offset !== null)
            const first = await tools.readReferenceArchive({path:"assets.zip",member:"data/000.json"});
            [files, hashes.size, files-hashes.size, Number(first.content), "PRIVATE_RESULT"].join("/")
        """
        result = await self.play(call("index", code=script))
        self.assertIn("280/230/50/0/PRIVATE_RESULT", result["index"].content)
        self.assertEqual([e["offset"] for e in self.events("reference_archive_listed")], [0, 100, 200])
        self.assertEqual([e["tool"] for e in self.events("tool_started")], ["eval"])
        self.assertEqual(self.events("interpreter_completed")[0]["reads"], 4)
        self.assertFalse(self.budget.receipts)
        self.assertNotIn("PRIVATE_RESULT", str(self.run["events"]))
        page = remote.event_page(self.run, 0, 100)
        self.assertEqual([e["data"]["call_id"] for e in page["events"] if e["type"] == "interpreter_read"], ["index"] * 4)

    async def test_codex_tool_catalog_keeps_script_and_skill_tools(self):
        """使用真实登录模型适配器，只替代 CLI 进程。分析摘要不能冒充验证回执。"""
        model = CodexChatModel()
        backend = agent_runner.create_runtime_backend(self.store, self.run, self.work)
        layers = agent_runner._middleware(self.run, model, "codex-login", self.work, self.store, self.budget,
                                          lambda: self.run, False, backend=backend, tools=self.tools)

        async def infer(bound, messages):
            names = {item["function"]["name"] for item in bound.tool_definitions}
            self.assertTrue({"eval", "read_skill", "read_skill_resource", "run_validation", "write_file",
                             "list_reference_archive", "extract_reference_asset"}.issubset(names))
            self.assertTrue({"task", "delete", "execute"}.isdisjoint(names))
            if isinstance(messages[-1], ToolMessage):
                self.assertIn("npm test passed", messages[-1].content)
                return AIMessage(content="结束"), []
            return call("claim", code="'npm test passed'"), []

        with patch.object(CodexChatModel, "_invoke_cli", infer):
            graph = create_deep_agent(model=model, tools=self.tools, backend=backend, middleware=layers,
                                      checkpointer=self.saver, subagents=[])
            await agent_runner._invoke(graph, self.run, "分析", resume=False, emit=self.budget, pause=Mock())
        self.assertEqual(len(self.events("interpreter_completed")), 1)
        self.assertFalse(self.events("validation_completed"))
        self.assertFalse(self.budget.receipts)

    async def test_script_runs_after_analyzing_assets_and_eval_cannot_issue_receipt(self):
        (self.work / "scripts").mkdir()
        (self.work / "scripts/proof.mjs").write_text('console.log("native-script-ok")')
        for i in range(193):
            (self.work / f"{i}.json").write_text(str(i % 20))
        result = await self.play(
            call("scan", code="globalThis.tempValue = 11; const a = await tools.batchInspectAssets({}); "
                              "[a.files, a.unique, a.duplicates].join('/')"),
            call("scope", code="[typeof tempValue,typeof fs,typeof task,typeof fetch,typeof require,"
                               "typeof tools.runValidation,typeof tools.writeFile,typeof tools.extractReferenceAsset,"
                               "typeof tools.generateArtImage,typeof tools.requestUserInput].join('/')"),
            call("detail", code="(await tools.inspectAssets({paths:['0.json']}))[0].path"),
            call("raw", "inspect_assets", paths=["0.json"]),
            call("script", "run_validation", command="node scripts/proof.mjs"),
        )
        self.assertIn("193/20/173", result["scan"].content)
        self.assertIn("/".join(["undefined"] * 10), result["scope"].content)
        self.assertIn("0.json", result["detail"].content)
        self.assertEqual(json.loads(result["raw"].content)[0]["path"], "0.json")
        self.assertIn("native-script-ok", result["script"].content)
        self.assertEqual(len(self.events("validation_completed")), 1)
        self.assertEqual(len(self.budget.receipts), 1)
        self.assertEqual(self.events("validation_completed")[0]["exit_code"], 0)

    async def test_rejected_reads_and_image_blocks_keep_normal_tools_usable(self):
        with zipfile.ZipFile(self.root / "ref/other.zip", "w") as archive:
            archive.writestr("x.txt", "OTHER_CONTENT")
        with zipfile.ZipFile(self.root / "ref/assets.zip", "w") as archive:
            archive.writestr("Library/cache.json", "PRIVATE_CACHE")
            archive.writestr("Auth.json", "PRIVATE_CONFIG")
        result = await self.play(
            call("outside", code="await tools.listReferenceArchive({path:'other.zip'})"),
            call("cache", code="await tools.readReferenceArchive({path:'assets.zip',member:'Library/cache.json'})"),
            call("secret", code="await tools.readReferenceArchive({path:'assets.zip',member:'Auth.json'})"),
            call("guess", code="await tools.inspectAssets({paths:['../config.json']})"),
            call("image", code="({type:'image',base64:'AAAA',mime_type:'image/png'})"),
            call("write", code="await tools.applyAssetMapping({mappings:[]})"),
            call("budget", code="for(let i=0;i<33;i++) await tools.batchInspectAssets({})"),
            call("after", "write_file", file_path="/result.txt", content="原工具可用"),
        )
        for key in ("outside", "cache", "secret", "guess", "image", "write", "budget"):
            self.assertEqual(result[key].status, "error", result[key])
            self.assertIsInstance(result[key].content, str)
        self.assertFalse(self.events("reference_archive_listed"))
        self.assertFalse(self.events("reference_archive_read"))
        self.assertNotIn("OTHER_CONTENT", str(result))
        self.assertEqual(result["after"].status, "success")
        self.assertEqual([e["path"] for e in self.events("file_written")], ["result.txt"])
        self.assertEqual(self.events("interpreter_completed")[-1]["reads"], 32)

    async def test_cancel_waits_for_host_read_and_releases_file_lock(self):
        entered, release, finished = threading.Event(), threading.Event(), threading.Event()
        original = interpreter._read

        def slow_read(*args):
            entered.set()
            try:
                release.wait(5)
                return original(*args)
            finally:
                finished.set()

        graph = self.graph(call("scan", code="await tools.batchInspectAssets({})"))
        with patch.object(interpreter, "_read", slow_read):
            task = asyncio.create_task(agent_runner._invoke(
                graph, self.run, "开始清点", resume=False, emit=self.budget, pause=Mock()))
            try:
                self.assertTrue(await asyncio.to_thread(entered.wait, 5))
                task.cancel()
                await asyncio.sleep(0.05)
                self.assertFalse(task.done(), "宿主仍在读取，不能将工作区提前交给下一轮")
            finally:
                release.set()
                with self.assertRaises(asyncio.CancelledError):
                    await task
        self.assertTrue(finished.is_set())
        self.assertFalse(self.events("interpreter_completed")[-1]["success"])
        self.assertFalse(self.budget.receipts)

    async def test_parallel_eval_and_native_write_are_serialized(self):
        batch = AIMessage(content="", tool_calls=[
            call("scan1", code="await tools.batchInspectAssets({})").tool_calls[0],
            call("native", "write_file", file_path="/item.json", content="{}").tool_calls[0],
            call("scan2", code="await tools.batchInspectAssets({})").tool_calls[0],
        ])
        replies = await self.play(batch)
        self.assertTrue(all(reply.status == "success" for reply in replies.values()), replies)
        active = None
        for event in self.run["events"]:
            if event["type"] == "tool_started":
                self.assertIsNone(active)
                active = event["data"]["call_id"]
            if event["type"] in {"file_written", "interpreter_completed"}:
                self.assertEqual(event["data"]["call_id"], active)
                active = None
        self.assertIsNone(active)
        self.assertEqual(len(self.budget.receipts), 1)

    async def test_real_postgres_interrupt_resume_uses_new_graph_and_no_replayed_read(self):
        dsn = postgres_dsn()
        self.enterContext(isolated_schema(checkpoint_store, "CHECKPOINT_SCHEMA"))
        self.enterContext(patch.dict(os.environ, GAME_DATABASE_URL=dsn))
        self.enterContext(isolated_schema(documents))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        await asyncio.to_thread(checkpoint_store.setup_postgres_checkpoints)
        query = "(await tools.batchInspectAssets({})).files"
        pause = Mock()
        async with checkpoint_store.open_checkpointer(self.store, self.run) as self.saver:
            graph = self.graph(call("before", code=query), call("wait", "request_user_input", question="要保留哪些贴图？"))
            self.assertIsNone(await agent_runner._invoke(graph, self.run, "分析", resume=False, emit=self.budget, pause=pause))
        self.run["pending_answers"] = {pause.call_args.args[0][0]["id"]: "保留原图"}
        async with checkpoint_store.open_checkpointer(self.store, self.run) as self.saver:
            graph = self.graph(call("after", code=query))
            self.assertEqual(await agent_runner._invoke(graph, self.run, "恢复", resume=True,
                                                        emit=self.budget, pause=pause), "结束")
            state = await graph.aget_state({"configurable": {"thread_id": self.run["id"]}})
            for message in state.values["messages"]:
                if isinstance(message, ToolMessage):
                    self.assertEqual(message.status, "success", message)
        self.assertEqual([data["call_id"] for data in self.events("interpreter_read")], ["before", "after"])
        self.assertTrue(all(data["success"] for data in self.events("interpreter_completed")))
        pause.assert_called_once()
