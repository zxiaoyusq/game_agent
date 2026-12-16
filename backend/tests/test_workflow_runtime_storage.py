"""使用真实 DeepAgents 中间件和临时工程验证工件隔离、旧检查点与来源迁移。"""

import hashlib
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

from deepagents.middleware import FilesystemMiddleware, SummarizationMiddleware
from deepagents.middleware.summarization import SUMMARIZATION_SESSION_ID_KEY
from langchain.agents.middleware import ModelRequest, ModelResponse, ToolCallRequest
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.services.workflow import engine, import_runtime, import_tools, project_imports, runtime_storage, standalone, workspace as files
from app.services.workflow.runtime_storage_migration import migrate_legacy_workspaces


def write_json(path: Path, value: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")


class RuntimeStorageTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = self.root / "backend/data/workflow"
        self.workspace = self.root / "games/game"
        self.workspace.mkdir(parents=True)
        self.enterContext(patch.object(engine, "STORE", self.store))
        self.enterContext(patch.object(engine, "ROOT", self.root))
        self.settings = {"output_dir": "", "entry": "index.html", "engine": "static-web"}
        self.baseline = self.store / "project_imports/baselines/game.json"
        (self.workspace / "index.html").write_text("游戏", encoding="utf-8")
        self.project = {"id": "game", "workspace": "games/game", "source_import": self.settings}
        write_json(self.store / "projects/game.json", self.project)

    def record_original(self):
        original = {p.relative_to(self.workspace).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                    for p in self.workspace.rglob("*") if p.is_file()}
        write_json(self.baseline, {"files": original, "source_import": self.settings})
        return original

    async def test_real_middleware_keeps_source_and_zip_clean_and_preserves_user_names(self):
        run = {"id": "current", "project_id": "game"}
        user_file = self.workspace / "conversation_history/current.md"
        user_file.parent.mkdir()
        user_file.write_text("游戏里的收藏手记", encoding="utf-8")
        self.record_original()
        before = files.source_snapshot(self.workspace)
        backend = runtime_storage.create_runtime_backend(self.store, run, self.workspace)

        # 固定会话 ID 让摘要与游戏文件重名，用消息阈值触发真实的摘要及历史落盘。
        model = FakeMessagesListChatModel(responses=[AIMessage(content="摘要已生成")])
        summaries = SummarizationMiddleware(model=model, backend=backend, trigger=("messages", 3), keep=("messages", 1))
        messages = [HumanMessage("本运行独有的临时上下文"), AIMessage("已收到"), HumanMessage("继续")]
        request = ModelRequest(model=model, messages=messages,
                               state={"messages": messages, SUMMARIZATION_SESSION_ID_KEY: run["id"]})
        receive = AsyncMock(return_value=ModelResponse(result=[AIMessage("完成")]))
        await summaries.awrap_model_call(request, receive)
        saved = runtime_storage.VIRTUAL_ROOT + "conversation_history/current.md"
        self.assertIn(saved, receive.await_args.args[0].messages[0].text)

        # 从工具中间件入口触发大结果外置，模型仅收到私有路径和预览。
        middleware = FilesystemMiddleware(backend=backend, tool_token_limit_before_evict=1)
        call = {"name": "inspect_assets", "id": "tool.1", "args": {}}
        tool_request = ToolCallRequest(tool_call=call, tool=None, state={}, runtime=None)
        message = ToolMessage(content="大结果样本" * 1000, tool_call_id=call["id"], name=call["name"])
        result = await middleware.awrap_tool_call(tool_request, AsyncMock(return_value=message))
        result_path = runtime_storage.VIRTUAL_ROOT + "large_tool_results/tool_1"
        self.assertIn(result_path, result.content)
        self.assertLess(len(result.content), len(message.content))
        self.assertEqual(files.source_snapshot(self.workspace), before)

        reopened = runtime_storage.create_runtime_backend(self.store, run, self.workspace)
        self.assertIn("本运行独有", reopened.read(saved).file_data["content"])
        self.assertEqual(reopened.read(result_path).file_data["content"], message.content)
        self.assertEqual(user_file.read_text(), "游戏里的收藏手记")
        other = runtime_storage.create_runtime_backend(self.store, {**run, "id": "another"}, self.workspace)
        self.assertTrue(other.read(saved).error)
        self.assertTrue(other.read(result_path).error)
        import_tools.write_import_archive(self.workspace, {}, store=self.store, settings={"preserve_paths": []})
        with zipfile.ZipFile(self.workspace / "releases/modified-project.zip") as archive:
            self.assertEqual(set(archive.namelist()), {"index.html", "conversation_history/current.md"})
            self.assertEqual(archive.read("conversation_history/current.md").decode(), "游戏里的收藏手记")

    def test_runtime_only_allows_private_writes_and_still_protects_game(self):
        self.record_original()
        run = {"id": "reader", "runtime_only": True}
        backend = runtime_storage.create_runtime_backend(self.store, run, self.workspace)
        self.assertTrue(backend.edit("/index.html", "游戏", "其它").error)
        self.assertTrue(backend.write("/game.js", "内容").error)
        self.assertIsNone(backend.write("/workflow/test.md", "已测试").error)
        self.assertIsNone(backend.write(runtime_storage.VIRTUAL_ROOT + "conversation_history/reader.md", "运行文件").error)
        self.assertFalse((self.workspace / "conversation_history").exists())

    def test_old_workspace_migration_preserves_frozen_input_and_resumes_exact_reads(self):
        original = self.record_original()
        name = "conversation_history/old.md"
        earlier = b"## Summarized at 2026-12-02T01:02:03+00:00\n\nfirst\n\n"
        latest = earlier + b"## Summarized at 2026-12-03T01:02:03+00:00\n\nsecond\n\n"
        first_hash, last_hash = (hashlib.sha256(data).hexdigest() for data in (earlier, latest))
        old = {"id": "old", "project_id": "game", "source_import": self.settings, "initial_snapshot": original,
               "artifacts": [{"id": "a", "path": name, "stored_path": name, "sha256": last_hash,
                              "provenance": "workspace_observation"}], "events": []}
        artifact = self.store / "artifacts/old" / name
        artifact.parent.mkdir(parents=True)
        artifact.write_bytes(latest)
        write_json(self.store / "runs/old.json", old)
        (self.workspace / name).parent.mkdir()
        (self.workspace / name).write_bytes(latest)

        # 另一个独立试玩副本在摘要追加前冻结，原始清单与历史归档都须保留。
        copy = self.store / "inputs/reader/standalone/workspace"
        (copy / name).parent.mkdir(parents=True)
        (copy / name).write_bytes(earlier)
        (copy / "index.html").write_bytes((self.workspace / "index.html").read_bytes())
        frozen = {**original, name: first_hash}
        record = {"files": frozen, "source_import": self.settings}
        write_json(copy.parent / "import.json", record)
        write_json(self.store / "runs/reader.json", {**old, "id": "reader", "execution_mode": "standalone",
                                                    "initial_snapshot": frozen, "artifacts": []})
        dry = migrate_legacy_workspaces(self.root, self.store, apply=False)
        self.assertEqual(dry["matched"], 2)
        self.assertFalse((self.store / "inputs/old/deepagents").exists())
        self.assertEqual(migrate_legacy_workspaces(self.root, self.store, apply=True)["moved"], 2)
        self.assertEqual(migrate_legacy_workspaces(self.root, self.store, apply=True)["moved"], 0)
        self.assertEqual(artifact.read_bytes(), latest)
        self.assertFalse((copy / name).exists())
        self.assertEqual(json.loads((copy.parent / "import.json").read_bytes()), record)
        self.assertEqual(import_runtime.runtime_source_snapshot(copy), original)
        self.assertEqual(runtime_storage.legacy_runtime_hashes(self.store)["game"][name], {first_hash, last_hash})
        backend = runtime_storage.create_runtime_backend(self.store, old, self.workspace)
        self.assertIsNone(backend.read("/" + name).error)
        self.assertEqual(backend.download_files([runtime_storage.VIRTUAL_ROOT + name])[0].content, latest)

        # 撤下单文件后索引仍可由原始归档回执重建，旧路径不会遮住日后出现的合法用户文件。
        ledger = self.store / "inputs/old/artifact-revisions"
        retained = f"originals/{last_hash}"
        (ledger / retained).parent.mkdir(parents=True)
        artifact.rename(ledger / retained)
        write_json(ledger / "receipts.json", {"revisions": [{"original": old["artifacts"][0], "private_file": retained}]})
        write_json(self.store / "runs/old.json", {**old, "artifacts": []})
        self.assertIn(last_hash, runtime_storage.legacy_runtime_hashes(self.store)["game"][name])
        (self.workspace / name).write_text("用户游戏文件")
        self.assertIn("用户游戏文件", backend.read("/" + name).file_data["content"])

    def test_original_same_name_or_explicitly_written_file_is_never_migrated(self):
        name = "conversation_history/custom.md"
        game = self.workspace / name
        game.parent.mkdir()
        game.write_text("用户保留的正文")
        original = self.record_original()
        run = {"id": "custom", "project_id": "game", "source_import": self.settings, "initial_snapshot": {},
               "artifacts": [], "events": []}
        write_json(self.store / "runs/custom.json", run)
        self.assertNotIn(name, runtime_storage.legacy_runtime_names(run, original))
        explicit = {**run, "events": [{"type": "file_written", "data": {"path": name}}]}
        self.assertNotIn(name, runtime_storage.legacy_runtime_names(explicit, ()))
        self.assertEqual(migrate_legacy_workspaces(self.root, self.store, apply=True)["moved"], 0)
        self.assertEqual(game.read_text(), "用户保留的正文")

    def test_reimported_history_is_excluded_by_hash_from_inputs_changes_and_new_copies(self):
        known = "conversation_history/old.md"
        game = "conversation_history/dialogue.md"
        (self.workspace / known).parent.mkdir()
        (self.workspace / known).write_text("已经核实的旧运行字节")
        (self.workspace / game).write_text("用户游戏对话")
        original = self.record_original()
        record = json.loads(self.baseline.read_bytes())
        previously_tested = files.fingerprint_snapshot(original)
        write_json(self.store / "retired-artifacts.json", {"files": {known: [original[known]], game: [original[known]]},
                                                         "archives": []})
        expected = {name: digest for name, digest in original.items() if name != known}
        self.assertEqual(files.snapshot(self.workspace), expected)
        self.assertEqual(files.source_snapshot(self.workspace), expected)
        self.assertEqual(import_runtime.runtime_source_snapshot(self.workspace), expected)
        clean_changes = {"added": [], "deleted": [], "modified": [], "unchanged_count": len(expected)}
        self.assertEqual(project_imports.changes_from_record(self.workspace, record), clean_changes)
        # 已包含历史字节的旧回执仍须重验，不能将换口径后的输入自动认作上轮成功。
        evidence = {"attempt": 1, "command": "import:build", "exit_code": 0,
                    "source_before": previously_tested, "source_after": previously_tested}
        run = {"events": [{"type": "validation_completed", "data": evidence}],
               "production_profile": {"framework": {"required_validations": ["import:build"]}}}
        with self.assertRaises(ValueError):
            engine.verify_validation_evidence(run, self.workspace)
        with self.assertRaisesRegex(ValueError, "原样保留"):
            standalone.prepare_copy(self.workspace, self.store / "inputs/protected/standalone",
                                    {**self.project, "source_import": {**self.settings, "preserve_paths": [known]}})
        self.assertFalse((self.store / "inputs/protected/standalone/workspace").exists())
        copy = standalone.prepare_copy(self.workspace, self.store / "inputs/fresh/standalone", self.project)
        self.assertEqual(import_runtime.import_record(copy)["files"], expected)
        self.assertFalse((copy / known).exists())
        self.assertTrue((self.workspace / known).is_file())
        self.assertEqual((copy / game).read_bytes(), (self.workspace / game).read_bytes())
        self.assertEqual(json.loads(self.baseline.read_bytes())["files"], original)

        (self.workspace / known).unlink()
        self.assertEqual(project_imports.changes_from_record(self.workspace, record), clean_changes)
        (self.workspace / known).write_text("后来添加的游戏剧情")
        self.assertIn(known, files.source_snapshot(self.workspace))
        self.assertEqual(project_imports.changes_from_record(self.workspace, record)["added"], [known])
