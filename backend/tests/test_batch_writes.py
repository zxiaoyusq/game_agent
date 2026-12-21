"""在临时导入工程验证原生批处理。模型仅用离线回复，所有改动均经过真实工具与文件系统。"""

import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from deepagents import create_deep_agent
from langchain_core.messages import AIMessage
from langchain_core.utils.function_calling import convert_to_openai_tool
from langgraph.checkpoint.memory import InMemorySaver
from PIL import Image

from app.services.workflow import agent_runner, batch_writes, import_runtime, import_tools, validation
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.runtime_storage import create_runtime_backend
from tests.test_execution_budget import ProbeModel


def digest(data):
    return hashlib.sha256(data).hexdigest()


def png(color, size=4):
    buffer = io.BytesIO()
    Image.new("RGB", (size, size), color).save(buffer, format="PNG")
    return buffer.getvalue()


class BatchWriteTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        self.backups = self.root / "private" / "backups"
        self.config = b'{"name":"A-123true\\"7", "levels":[{"speed":1.5, "boss":false}], "other":1.000000000000000001}\r\n'
        files = {"a.png": png("red"), "b.png": png("green"), "a.png.meta": b"uuid",
                 "levels.json": self.config, "package.json": self.config}
        self.files = {name: digest(data) for name, data in files.items()}
        for name, data in files.items():
            (self.workspace / name).write_bytes(data)
        (self.workspace / "candidate.png").write_bytes(png("blue"))
        self.settings = {"engine": "static-web", "output_dir": "", "engine_profile": {"package_form": "editor-source"}}
        self.run = {"id": "batch", "events": [], "execution_mode": "standalone", "stage": "code",
                    "source_import": self.settings, "include_art": True}
        self.enterContext(patch.object(import_runtime, "import_record",
                                       return_value={"files": self.files, "source_import": self.settings}))
        self.allowed = {"get_project_changes", "replace_imported_texture"}
        self.tools = self.make_tools()
        self.mappings = [{"candidate": "candidate.png", "destination": name, "expected_sha256": self.files[name]}
                         for name in ("a.png", "b.png")]
        self.params = {"file_path": "levels.json", "expected_sha256": self.files["levels.json"],
                       "updates": [{"keys": ["levels", 0, "speed"], "value": 2.5},
                                   {"keys": ["levels", 0, "boss"], "value": True}]}

    def emit(self, kind, _message, data):
        self.run["events"].append({"type": kind, "data": compact_event(kind, data)})

    def make_tools(self, **fields):
        tools = batch_writes.create_batch_write_tools(self.workspace, {**self.run, **fields}, self.emit,
                                                      backup_dir=self.backups, allowed_tools=self.allowed)
        return {tool.name: tool for tool in tools}

    async def call(self, name, **args):
        return await self.tools[name].ainvoke({"type": "tool_call", "name": name, "id": "real-call", "args": args})

    def test_no_authority_in_readonly_or_restricted_stages(self):
        self.assertEqual(set(self.tools), {"apply_asset_mapping", "batch_update_game_config"})
        for entry in self.tools.values():
            self.assertNotIn("call_id", convert_to_openai_tool(entry)["function"]["parameters"]["properties"])
        for fields in ({"source_import": None}, {"stage": "test"}, {"stage": "prototype"}, {"link_pipeline": True},
                       {"motion_required": True}, {"runtime_only": True}, {"validation_policy": "incremental-v1"}):
            with self.subTest(fields=fields):
                self.assertFalse(self.make_tools(**fields))
        self.assertEqual(set(self.make_tools(stage="art")), {"apply_asset_mapping"})
        self.allowed.remove("replace_imported_texture")
        self.assertEqual(set(self.make_tools()), {"batch_update_game_config"})
        self.assertFalse(self.make_tools(stage="art"))
        self.allowed.clear()
        self.assertFalse(self.make_tools())

    async def test_complete_preflight_before_any_texture_write(self):
        (self.workspace / "large.png").write_bytes(png("black", 8))
        (self.workspace / "link.png").symlink_to("candidate.png")
        for item in ({"candidate": "large.png"}, {"expected_sha256": "0" * 64}, {"candidate": "link.png"},
                     {"candidate": "../outside.png"}, {"destination": "candidate.png"}, self.mappings[0]):
            with self.subTest(item=item), self.assertRaises(ValueError):
                await self.call("apply_asset_mapping", mappings=[self.mappings[0], {**self.mappings[1], **item}])
        self.settings["preserve_paths"] = ["b.png"]
        with self.assertRaisesRegex(ValueError, "允许修改"):
            await self.call("apply_asset_mapping", mappings=self.mappings)
        self.assertEqual(digest((self.workspace / "a.png").read_bytes()), self.files["a.png"])
        self.assertFalse(self.backups.exists())
        self.assertFalse(self.run["events"])

    async def test_fault_on_second_write_restores_first_file(self):
        real_replace = import_tools.replace_file_bytes

        def fail_second(path, content):
            if path.name == "b.png":
                raise OSError("模拟第二个目标落盘失败")
            real_replace(path, content)

        with patch.object(import_tools, "replace_file_bytes", side_effect=fail_second), self.assertRaises(OSError):
            await self.call("apply_asset_mapping", mappings=self.mappings)
        for name in ("a.png", "b.png"):
            self.assertEqual(digest((self.workspace / name).read_bytes()), self.files[name])
        self.assertFalse(self.run["events"])

    async def test_hash_recheck_does_not_overwrite_external_change(self):
        real_replace = import_tools.replace_file_bytes

        def change_during_batch(path, content):
            real_replace(path, content)
            if path.name == "a.png" and content == png("blue"):
                (self.workspace / "b.png").write_bytes(png("black"))

        with patch.object(import_tools, "replace_file_bytes", side_effect=change_during_batch), self.assertRaises(ValueError):
            await self.call("apply_asset_mapping", mappings=self.mappings)
        self.assertEqual((self.workspace / "a.png").read_bytes(), png("red"))
        self.assertEqual((self.workspace / "b.png").read_bytes(), png("black"))
        self.assertFalse(self.run["events"])

    async def test_limits_baseline_and_private_backup_path(self):
        self.tools = self.make_tools(baseline_path="levels.json")
        with self.assertRaisesRegex(ValueError, "已复核"):
            await self.call("batch_update_game_config", **self.params)
        with patch.object(batch_writes, "MAX_BATCH_BYTES", 1), self.assertRaisesRegex(ValueError, "小批次"):
            await self.call("apply_asset_mapping", mappings=self.mappings)
        self.backups = self.workspace / "public"
        self.tools = self.make_tools()
        with self.assertRaisesRegex(ValueError, "工作区外"):
            await self.call("apply_asset_mapping", mappings=self.mappings)
        self.assertFalse(self.backups.exists())
        self.assertFalse(self.run["events"])

    async def test_textures_keep_engine_metadata_and_backups_are_private(self):
        response = await self.call("apply_asset_mapping", mappings=self.mappings)
        summary = json.loads(response.content)
        self.assertEqual(summary["files"][0]["import_metadata"]["sha256"], self.files["a.png.meta"])
        self.assertEqual(len(self.run["events"]), 2)
        for event in self.run["events"]:
            record = event["data"]
            self.assertEqual((event["type"], record["call_id"]), ("image_processed", "real-call"))
            self.assertEqual((self.workspace / record["path"]).read_bytes(), png("blue"))
            self.assertEqual(record["sha256"], digest(png("blue")))
            previous = self.files[record["path"]]
            self.assertEqual(digest((self.backups / previous).read_bytes()), previous)
        self.assertFalse((self.workspace / (summary["batch_id"] + ".json")).exists())

    async def test_real_graph_pairs_configuration_receipt_without_reformatting_other_fields(self):
        self.run["interpreter_reason"] = "config"
        probe = {"id": "probe", "name": "eval",
                 "args": {"code": "[typeof tools.applyAssetMapping,typeof tools.batchUpdateGameConfig].join('/')"}}
        request = {"id": "config", "name": "batch_update_game_config", "args": self.params}
        model = ProbeModel(responses=[AIMessage(content="", tool_calls=[probe]), AIMessage(content="", tool_calls=[request]),
                                      AIMessage(content="完成")])
        backend = create_runtime_backend(self.root / "state", self.run, self.workspace)
        layers = agent_runner._middleware(self.run, model, "local", self.workspace, self.root, self.emit,
                                         lambda: self.run, False, backend=backend, tools=list(self.tools.values()))
        graph = create_deep_agent(model=model, middleware=layers, backend=backend, tools=list(self.tools.values()),
                                  checkpointer=InMemorySaver(), subagents=[])
        await agent_runner._invoke(graph, self.run, "改关卡", resume=False, emit=self.emit, pause=Mock())
        state = await graph.aget_state({"configurable": {"thread_id": self.run["id"]}})
        answer = next(m for m in state.values["messages"] if getattr(m, "tool_call_id", None) == "probe")
        self.assertIn("undefined/undefined", answer.content)
        expected = self.config.replace(b"1.5", b"2.5").replace(b"false", b"true")
        self.assertEqual((self.workspace / "levels.json").read_bytes(), expected, self.run["events"])
        self.assertEqual(validation.written_file_evidence(self.run), {"levels.json": digest(expected)})
        receipt = next(event for event in self.run["events"] if event["type"] == "file_written")
        self.assertEqual(receipt["data"]["call_id"], "config")
        receipt["data"]["call_id"] = "wrong"
        self.assertFalse(validation.written_file_evidence(self.run))

    async def test_config_cannot_touch_scripts_protected_or_non_numeric_fields(self):
        for fields in ({"file_path": "package.json"}, {"file_path": "../levels.json"}, {"expected_sha256": "0" * 64},
                       {"updates": self.params["updates"] * 2}, {"updates": []},
                       {"updates": [{"keys": ["levels", 0, "speed"], "value": "1"}]},
                       {"updates": [{"keys": ["levels", 0, "speed"], "value": False}]},
                       {"updates": [{"keys": ["levels", 0, "lives"], "value": 8}]},
                       {"updates": [{"keys": ["other"], "value": 8}]}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                await self.call("batch_update_game_config", **{**self.params, **fields})
        self.settings["preserve_paths"] = ["levels.json"]
        with self.assertRaises(ValueError):
            await self.call("batch_update_game_config", **self.params)
        self.assertFalse(self.run["events"])
        self.assertEqual((self.workspace / "levels.json").read_bytes(), self.config)
