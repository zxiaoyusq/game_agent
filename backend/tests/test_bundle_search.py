"""在临时工作区用合成代码验证长行定位、分页、只读和访问边界。"""

import asyncio
import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path

from app.services.workflow import bundle_search
from app.services.workflow.report_backend import RuntimeReportBackend, WorkspaceBackend


class BundleSearchTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        self.files = WorkspaceBackend(self.workspace)
        self.events = []
        self.tool = bundle_search.create_bundle_search(self.files, lambda *event: self.events.append(event))

    def write(self, name, data):
        file = self.workspace / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data.encode() if isinstance(data, str) else data)
        return file

    def inspect(self, name, patterns, **kwargs):
        reply = self.tool.invoke({"file_path": name, "patterns": patterns, **kwargs})
        self.assertLessEqual(len(reply.encode()), 16_000)
        return json.loads(reply)

    def test_long_line_exact_offsets_and_summary_only_event(self):
        prefix = "// 临时数据\r\n" + "a" * 1_000_000 + "🌍"
        text = prefix + 'run(1);END\rabc\n'
        path = self.write("src/app.min.js", text)
        result = self.inspect("/src/app.min.js", ["run(", "run(", "run(1)", ".*", "ABC", "abc"], radius=2)
        self.assertEqual(self.tool.name, "inspect_bundle")
        self.assertEqual(result["path"], "src/app.min.js")
        self.assertEqual(result["chars"], len(text))
        self.assertEqual(result["sha256"], hashlib.sha256(text.encode()).hexdigest())
        self.assertEqual(result["first_offsets"], {"run(": len(prefix), "run(1)": len(prefix),
                                                   ".*": -1, "ABC": -1, "abc": text.index("abc")})
        self.assertEqual(result["returned"], 2)
        self.assertIsNone(result["next_offset"])
        first, second = result["matches"]
        self.assertEqual(first, {"offset": len(prefix), "line": 2, "column": 1_000_002,
                                 "patterns": ["run(", "run(1)"], "start": len(prefix) - 2,
                                 "context": "a🌍run(1);E"})
        self.assertEqual((second["line"], second["column"]), (3, 1))
        self.assertEqual(path.read_bytes(), text.encode())
        self.assertIsNone(self.files.last_write)
        event, _, summary = self.events[0]
        self.assertEqual(event, "bundle_inspected")
        self.assertEqual(summary["returned"], 2)
        self.assertNotIn("run(", str(summary))
        self.assertNotIn("matches", summary)

    def test_pagination_preserves_overlaps_and_rare_keyword_jump(self):
        text = "x" * 49 + "关键函数()"
        self.write("build/bundle.mjs", text)
        patterns = ["x", "xx", "x", "关键函数"]
        offset, positions = 0, []
        while offset is not None:
            result = self.inspect("build/bundle.mjs", patterns, offset=offset, radius=0)
            self.assertEqual(result["first_offsets"]["关键函数"], 49)
            self.assertTrue(1 <= result["returned"] <= 12)
            self.assertEqual(result["matches"][0]["offset"], offset)
            positions.extend(row["offset"] for row in result["matches"])
            offset = result["next_offset"]
            if offset is not None:
                self.assertGreater(offset, positions[-1])
        self.assertEqual(positions, list(range(50)))
        last = self.inspect("build/bundle.mjs", patterns, offset=49, radius=0)
        self.assertEqual(last["matches"][0]["context"], "关键函数")
        self.assertEqual(self.inspect("build/bundle.mjs", patterns, offset=len(text))["matches"], [])

    def test_output_budget_measures_encoded_bytes_and_advances(self):
        # 同时包含四字节字符和 JSON 转义，必须按字节提前翻页，不切断字符串。
        text = ('🌍' * 510 + '"\nX' + '🌍' * 512) * 10
        self.write("src/test.ts", text)
        first = self.inspect("src/test.ts", ["X"], radius=512)
        self.assertTrue(0 < first["returned"] < 10)
        self.assertGreater(first["next_offset"], first["matches"][-1]["offset"])
        second = self.inspect("src/test.ts", ["X"], radius=512, offset=first["next_offset"])
        self.assertEqual(second["matches"][0]["offset"], first["next_offset"])
        for row in first["matches"] + second["matches"]:
            self.assertEqual(row["context"], text[row["offset"] - 512:row["offset"] + 513])

    def test_all_supported_types_empty_file_and_changed_content(self):
        for suffix in ("mjs", "cjs", "js", "jsx", "ts", "tsx", "CSS", "html", "htm"):
            with self.subTest(suffix=suffix):
                name = f"src/code.{suffix}"
                self.write(name, "")
                empty = self.inspect(name, ["body"])
                self.assertEqual(empty["first_offsets"], {"body": -1})
                self.assertIsNone(empty["next_offset"])
                self.write(name, "body")
                current = self.inspect(name, ["body"])
                self.assertNotEqual(current["sha256"], empty["sha256"])
                self.assertEqual(current["matches"][0]["context"], "body")

    def test_runtime_report_backend_keeps_original_read_only(self):
        self.write("src/main.js", "call()")
        backend = RuntimeReportBackend(self.workspace, {"src/main.js": "冻结"})
        result = bundle_search.inspect_bundle_file(backend, "src/main.js", ["call"])
        self.assertEqual(result["returned"], 1)
        self.assertIsNone(backend.last_write)

    def test_async_tool_call_includes_id_and_default_context(self):
        self.write("src/main.js", "x" * 500 + "LOAD()" + "y" * 500)
        # 使用工作流实际传给 LangChain 的工具调用结构，核对异步回执和默认参数。
        reply = asyncio.run(self.tool.ainvoke({
            "name": "inspect_bundle", "id": "call_1", "type": "tool_call",
            "args": {"file_path": "/src/main.js", "patterns": ["LOAD()"]},
        }))
        self.assertEqual((reply.name, reply.tool_call_id, reply.status), ("inspect_bundle", "call_1", "success"))
        match = json.loads(reply.content)["matches"][0]
        self.assertEqual(match["context"], "x" * 180 + "LOAD()" + "y" * 180)

    def test_invalid_arguments_rejected_before_emitting_events(self):
        self.write("app.js", "123")
        for words in ([], [""], ["  "], ["a" * 129], ["a"] * 9, ["a" * 128] * 5):
            with self.subTest(words=words), self.assertRaises(ValueError):
                self.inspect("app.js", words)
        for kwargs in ({"offset": -1}, {"offset": 4}, {"radius": -1}, {"radius": 513}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                self.inspect("app.js", ["a"], **kwargs)
        self.assertEqual(self.events, [])

    def test_disallowed_virtual_paths_and_linked_files(self):
        outside = self.root / "outside.js"
        outside.write_text("secret")
        source = self.write("lib/main.js", "source")
        (self.workspace / "escape.js").symlink_to(outside)
        (self.workspace / "link.js").symlink_to(source)
        (self.workspace / "nested").symlink_to(source.parent, target_is_directory=True)
        (self.workspace / "linkdir").symlink_to(self.root, target_is_directory=True)
        (self.workspace / "hard.js").hardlink_to(outside)
        os.mkfifo(self.workspace / "pipe.js")
        private = [".game-agent/deepagents/tool.js", ".env.js", "conversation_history/data.js",
                   "large_tool_results/test.js", "workflow/code.js", "node_modules/pkg/test.js", "lib/file..js"]
        for name in private:
            self.write(name, "secret")
        for name in private + ["../outside.js", "lib/../lib/main.js", "//lib/main.js", "lib\\main.js",
                               "C:/lib/main.js", "escape.js", "link.js", "nested/main.js", "linkdir/outside.js",
                               "hard.js", "pipe.js", "/lib/main.js/", "missing.js", "lib/main.js\0"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.inspect(name, ["secret"])
        self.assertEqual(self.events, [])

    def test_rejects_binary_and_oversized_files(self):
        self.write("bad.ts", b"\xff\x80")
        self.write("null.js", b"a\0b")
        self.write("control.css", b"abc\x01")
        self.write("script.bin", "abc")
        with (self.workspace / "large.js").open("wb") as stream:
            stream.truncate(bundle_search._MAX_BYTES + 1)
        for name in ["bad.ts", "null.js", "control.css", "script.bin", "large.js"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.inspect(name, ["abc"])
        self.assertEqual(self.events, [])
