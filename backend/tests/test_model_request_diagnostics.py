"""验证请求投影的图片计量、网络诊断和面向网页及 MCP 的字段边界。"""

import json
import unittest
from unittest.mock import patch

import httpx2
from langchain_core.messages import HumanMessage, ToolMessage
from langchain_openai import ChatOpenAI
from openai import APIConnectionError, InternalServerError

from app.services.workflow import activity, model_runtime, remote


class ModelRequestDiagnosticsTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.callback = model_runtime.ModelEvents("gpt-6.2-sol", self.emit)

    def emit(self, kind, message, data):
        seq = len(self.events) + 1
        self.events.append({"seq": seq, "type": kind, "message": message, "data": data,
                            "time": f"2026-12-10T00:00:{seq:02d}Z"})

    def test_counts_only_encoded_image_payloads_in_actual_message_blocks(self):
        # 同图在不同位置会再次计入请求大小。外部 URL、音频、工具参数和普通字符串不属于内联图片。
        payload = "YWJjZA=="
        url = "data:image/png;base64," + payload
        content = [
            {"type": "image", "mime_type": "image/png", "base64": payload},
            {"type": "image_url", "image_url": {"url": url}},
            {"type": "text", "text": "data:image/png;base64,这是普通文本"},
            {"type": "image_url", "image_url": {"url": "https://example.test/logo.png"}},
            {"type": "audio", "base64": payload},
            {"type": "tool_use", "input": {"type": "image", "base64": payload}},
            {"type": "image", "file_id": "file-abc"},
            {"type": "image", "url": "data:image/png,unencoded"},
        ]
        result = ToolMessage(tool_call_id="file-read", content=[
            {"type": "tool_result", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": payload}},
                {"type": "image", "source_type": "base64", "mime_type": "image/png", "data": payload},
            ]},
            {"type": "function_call_output", "output": [{"type": "input_image", "image_url": url}]},
        ])
        self.callback.on_chat_model_start(None, [[HumanMessage(content=content), result]],
                                          run_id="model-1", metadata={"langgraph_step": 119})
        data = self.events[0]["data"]
        self.assertEqual((data["messages"], data["graph_step"]), (2, 119))
        self.assertEqual((data["inline_image_count"], data["inline_image_base64_bytes"]), (5, 5 * len(payload)))
        self.assertNotIn(payload, json.dumps(data))

    def test_real_sdk_callbacks_measure_the_responses_request_sent_to_mock_transport(self):
        # 使用真实 SDK 完成消息转换和错误回调，仅由进程内的模拟传输接收请求。
        encoded = "YWJjZA=="
        observed = []

        def reject(request):
            body = json.loads(request.content)
            observed.extend(block["image_url"] for item in body["input"] for block in item["content"]
                            if block["type"] == "input_image")
            return httpx2.Response(503, headers={"x-request-id": "req_mock-503"},
                                  json={"error": {"message": "模拟响应", "type": "server_error"}})

        with httpx2.Client(transport=httpx2.MockTransport(reject)) as client:
            model = ChatOpenAI(model="test", api_key="fixture", base_url="https://example.invalid/v1",
                               use_responses_api=True, http_client=client, callbacks=[self.callback], max_retries=0)
            model = model.bind_tools([{"type": "function", "name": "test_read", "parameters": {"type": "object"}}])
            with self.assertRaises(InternalServerError):
                model.invoke([HumanMessage(content=[{"type": "image", "mime_type": "image/png", "base64": encoded}])])
        self.assertEqual(observed, ["data:image/png;base64," + encoded])
        start, fail = [event["data"] for event in self.events]
        self.assertEqual((start["inline_image_count"], start["inline_image_base64_bytes"]), (1, len(encoded)))
        self.assertEqual(start["context_tool_count"], 1)
        self.assertGreater(start["estimated_tool_tokens"], 0)
        self.assertEqual(start["estimated_user_tokens"], 0)
        self.assertEqual(start["call_id"], fail["call_id"])
        self.assertEqual((fail["http_status"], fail["upstream_request_id"]), (503, "req_mock-503"))

    def test_compaction_and_network_failure_metrics_reach_both_views(self):
        compacted = {"before_bytes": 32000, "after_bytes": 8, "referenced_images": 2,
                     "full_images": 0, "preview_images": 1, "budget_bytes": 16000,
                     "retry_graph_step": 119, "full_resolution_preview_images": 1, "reduced_batch_uploads": 1}
        self.emit("visual_context_compacted", "已压缩工具图片", {**compacted, "content": "私有图像及路径"})
        self.callback.on_chat_model_start(None, [[HumanMessage(content=[
            {"type": "image_url", "image_url": {"url": "data:image/png;base64,YWJjZA=="}},
        ])]], run_id="model-1")
        self.callback.on_chat_model_start(None, [[HumanMessage(content="另一次调用")]], run_id="model-2")
        request = httpx2.Request("POST", "https://example.test/secret-route")
        error = APIConnectionError(request=request)
        error.__cause__ = httpx2.ReadTimeout("私有底层错误", request=request)
        self.callback.on_llm_error(error, run_id="model-1")
        self.emit("failed", "执行失败", {"error": "Connection error."})
        run = {"id": "art-run", "project_id": "project", "stage": "art", "execution_mode": "standalone",
               "created_at": self.events[0]["time"], "status": "failed", "events": self.events, "artifacts": []}
        for view in (remote.run_view(run, after_event=0), activity.activity_run(run)):
            self.assertGreater(view["events"][2]["data"]["estimated_user_tokens"], 0)
            data = view["events"][3]["data"]
            self.assertEqual(data["error_cause_types"], ["httpx2.ReadTimeout"])
            self.assertEqual(data["error_kind"], "model_timeout")
            self.assertNotIn("http_status", data)
            self.assertNotIn("upstream_request_id", data)
            self.assertEqual((data["inline_image_count"], data["inline_image_base64_bytes"]), (1, 8))
            self.assertEqual(view["events"][0]["data"], compacted)
            self.assertEqual(view["activity"]["inline_image_count"], 1)
            for private in ("secret-route", "私有底层错误", "完整原图", "私有图像及路径", "YWJjZA=="):
                self.assertNotIn(private, json.dumps(view, ensure_ascii=False))

    def test_only_safe_identifiers_and_http_status_are_taken_from_real_response(self):
        request = httpx2.Request("POST", "https://example.test")
        body = {"error": {"message": "上游暂时不可用", "debug": "私有正文"}, "request": "私有请求"}
        for header, expected in (("req_atlas-503", "req_atlas-503"), ("not an id", None), ("fixture-secret", None)):
            response = httpx2.Response(503, request=request, headers={"x-request-id": header, "Authorization": "机密".encode()})
            error = InternalServerError("完整原图及请求内容", response=response, body=body)
            with patch.object(model_runtime.config, "LLM_API_KEY", "fixture-secret"):
                self.callback.on_llm_error(error, run_id="model-3")
            fields = self.events[-1]["data"]
            self.assertEqual(fields["http_status"], 503)
            self.assertEqual(fields.get("upstream_request_id"), expected)
            self.assertIn("上游暂时不可用", fields["error"])
            for private in ("私有", "完整原图", "机密", "fixture-secret"):
                self.assertNotIn(private, json.dumps(fields, ensure_ascii=False))
