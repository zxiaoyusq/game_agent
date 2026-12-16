"""用实际 DeepAgents 后端验证同步和异步入口，所有读写仅发生在临时工程。"""

import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from app.services.workflow import agent_runner, engine, import_runtime
from app.services.workflow.runtime_storage import VIRTUAL_ROOT, create_runtime_backend


class BackendPermissionTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.workspace = root / "game"
        self.store = root / "data"
        (self.workspace / "docs").mkdir(parents=True)
        self.source = self.workspace / "docs/input.md"
        self.source.write_text("原件", encoding="utf-8")
        self.normal = create_runtime_backend(self.store, {"id": "normal"}, self.workspace)
        with patch.object(import_runtime, "import_record", return_value={"files": {"docs/input.md": "原件"}}):
            self.reader = create_runtime_backend(self.store, {"id": "reader", "runtime_only": True}, self.workspace)

    async def test_create_once_across_runs_and_edit_explicitly(self):
        # 不同运行没有共享工具锁，只有一次排他创建能成功。
        other = create_runtime_backend(self.store, {"id": "other"}, self.workspace)
        name = "/scripts/main.js"
        results = await asyncio.gather(self.normal.awrite(name, "甲"), other.awrite(name, "乙"))
        self.assertEqual(sum(r.error is None for r in results), 1)
        first = "甲" if results[0].error is None else "乙"
        self.assertIn("文件已存在", self.normal.write(name, "覆盖").error)
        self.assertEqual((self.workspace / "scripts/main.js").read_text(), first)
        self.assertIsNone((await self.normal.aedit(name, first, "完成")).error)
        receipt = self.normal.default.last_write
        self.assertTrue((await self.normal.aedit(name, "完成", "完成")).error)
        self.assertIs(self.normal.default.last_write, receipt)
        self.assertEqual((self.workspace / "scripts/main.js").read_text(), "完成")

    async def test_readonly_originals_and_links_are_protected(self):
        (self.workspace / "docs/alias.md").symlink_to(self.source)
        (self.workspace / "docs/copy.md").hardlink_to(self.source)
        for name in ("/docs/input.md", "/docs/alias.md", "/docs/copy.md", "/game.js",
                     "/workflow/../docs/secret.md", "/workflow/.hidden/secret.json"):
            with self.subTest(name=name):
                self.assertTrue((await self.reader.awrite(name, "改写")).error)
                self.assertTrue((await self.reader.aedit(name, "原件", "改写")).error)
        self.assertEqual(self.source.read_text(), "原件")
        self.assertIsNone(self.reader.write("/workflow/result.md", "初稿").error)
        self.assertIsNone(self.reader.edit("/workflow/result.md", "初稿", "定稿").error)
        self.assertTrue(self.reader.write("/workflow/result.md", "同名覆盖").error)

    async def test_batch_upload_only_writes_private_storage_and_delete_is_disabled(self):
        private = VIRTUAL_ROOT + "blobs/image.png"
        batch = [("/docs/input.md", b"overwrite"), (private, b"image"), ("/docs/new.md", b"new")]
        for backend in (self.normal, self.reader):
            for result in (backend.upload_files(batch), await backend.aupload_files(batch)):
                self.assertEqual([item.path for item in result], [name for name, _ in batch])
                self.assertEqual([item.error for item in result], ["permission_denied", None, "permission_denied"])
            for name in ("/docs", "/docs/input.md", private, VIRTUAL_ROOT):
                self.assertTrue(backend.delete(name).error)
                self.assertTrue((await backend.adelete(name)).error)
            self.assertEqual(backend.download_files([private])[0].content, b"image")
        self.assertEqual(self.source.read_text(), "原件")
        self.assertFalse((self.workspace / "docs/new.md").exists())
        self.assertFalse((self.workspace / ".game-agent").exists())

    async def test_graph_rejects_delete_and_private_edits_even_if_model_requests_them(self):
        """用真实工具分发验证未知工具、私有目录保护和待办列表，不请求模型供应商。"""
        private = VIRTUAL_ROOT + "conversation_history/saved.md"
        self.assertIsNone(self.reader.write(private, "原始记录").error)
        run = {"id": "reader", "stage": "test", "events": [], "runtime_only": True}
        model = engine.CodexChatModel()
        layers = agent_runner._middleware(run, model, "codex-login", self.workspace, self.store / "inputs/reader",
                                          lambda *args: None, lambda: run, False, backend=self.reader)
        calls = [
            {"id": "remove", "name": "delete", "args": {"file_path": "/docs/input.md"}},
            {"id": "overwrite", "name": "edit_file", "args": {
                "file_path": private, "old_string": "原始记录", "new_string": "篡改记录"}},
            {"id": "plan", "name": "write_todos", "args": {
                "todos": [{"content": "确认原件仍在", "status": "in_progress"}]}},
        ]

        async def infer(bound, messages, **kwargs):
            tools = {definition["function"]["name"] for definition in bound.tool_definitions}
            self.assertFalse({"delete", "execute", "task"} & tools)
            self.assertIn("write_todos", tools)
            index = sum(isinstance(message, ToolMessage) for message in messages)
            reply = AIMessage(content="", tool_calls=[calls[index]]) if index < len(calls) else AIMessage(content="完成")
            return ChatResult(generations=[ChatGeneration(message=reply)])

        with patch.object(engine.CodexChatModel, "_agenerate", infer):
            agent = engine.create_deep_agent(model=model, backend=self.reader, middleware=layers)
            state = await agent.ainvoke({"messages": [{"role": "user", "content": "检查文件保护"}]})
        replies = {item.tool_call_id: item.status for item in state["messages"] if isinstance(item, ToolMessage)}
        self.assertEqual(replies, {"remove": "error", "overwrite": "error", "plan": "success"})
        self.assertEqual(state["todos"], calls[-1]["args"]["todos"])
        self.assertEqual(self.source.read_text(), "原件")
        self.assertEqual(self.reader.read(private).file_data["content"], "原始记录")
