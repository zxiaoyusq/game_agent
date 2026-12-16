"""回归运行日志的体积、真实写入凭据和用户可见输出，所有文件仅在临时目录。"""

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import engine
from app.services.workflow.task_metrics import run_metrics
from app.services.workflow.validation import written_file_evidence


class WorkflowEventPayloadTests(unittest.TestCase):
    def test_receipt_requires_matching_tool_path_and_result(self):
        """回执优先于提示文字。调用 ID、路径、工具或结果不符都不能据此认领文件。"""
        call = {"id": "write", "name": "write_file", "args": {"file_path": "/game.js", "content": "实际内容"}}
        digest = hashlib.sha256("实际内容".encode()).hexdigest()
        saved = {"call_id": "write", "tool": "write_file", "path": "game.js", "sha256": digest}
        message = {"type": "tool", "tool_call_id": "write", "name": "write_file", "status": "success", "content": "已新建"}

        def evidence(receipt, reply):
            return written_file_evidence({"events": [
                {"type": "model_completed", "data": {"tool_calls": [call]}},
                {"type": "file_written", "data": receipt},
                {"type": "graph_update", "data": {"message": reply}},
            ]})

        self.assertEqual(evidence(saved, message), {"game.js": digest})
        self.assertEqual(evidence(saved, {**message, "status": "error"}), {})
        self.assertEqual(evidence(saved, {**message, "tool_call_id": "other"}), {})
        for mismatch in ({"path": "other.js"}, {"tool": "edit_file"}, {"sha256": "无效摘要"}):
            with self.subTest(mismatch=mismatch):
                self.assertEqual(evidence({**saved, **mismatch}, {**message, "content": "Updated file /game.js"}), {})

    def test_large_records_preserve_usage_output_and_confirmed_file_hash(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(engine, "STORE", Path(directory)):
            engine.save("runs", {"id": "run", "events": [], "status": "running"})
            blob = "大段工具内容" * 300_000
            calls = [{"id": "write", "name": "write_file", "args": {"file_path": "game.js", "content": blob}}]
            blocks = [{"type": "reasoning", "encrypted_content": blob}, {"type": "text", "text": "已生成关卡"}]
            engine.event("run", "model_started", "模型开始", {"call_id": "m", "model": "example"})
            engine.event("run", "model_completed", "模型完成", {
                "call_id": "m", "model": "example", "usage": {"total_tokens": 500}, "content": blocks, "tool_calls": calls})
            engine.event("run", "graph_update", "工具请求", {"message": {
                "type": "ai", "content": blocks, "tool_calls": calls, "response_metadata": {"private": blob}}})
            self.assertEqual(written_file_evidence(engine.load("runs", "run")), {})
            engine.event("run", "graph_update", "工具成功", {"message": {
                "type": "tool", "status": "success", "tool_call_id": "write", "content": "Updated file game.js"}})
            engine.event("run", "graph_update", "读取图片", {"message": {
                "type": "tool", "tool_call_id": "img", "content": [{"type": "image", "base64": "a" * 2_000_000}]}})
            file = Path(directory) / "runs/run.json"
            self.assertLess(file.stat().st_size, 8192)
            run = engine.load("runs", "run")
            self.assertEqual(run["events"][1]["data"]["content"], "已生成关卡")
            self.assertEqual(run_metrics(run, 0)["total_tokens"], 500)
            self.assertEqual(written_file_evidence(run), {"game.js": hashlib.sha256(blob.encode()).hexdigest()})
            self.assertNotIn("encrypted_content", json.dumps(run))
            self.assertLess(len(json.dumps(run, ensure_ascii=False).encode()), 8192)
