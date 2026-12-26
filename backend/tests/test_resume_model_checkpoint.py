"""用真实 DeepAgents、SQLite、Claude 与 OpenAI SDK 验证换模型恢复；HTTP 在内存里响应。"""

import hashlib
import json
import sqlite3
import unittest
from contextlib import closing
from unittest.mock import patch

import httpx2

from app import config
from app.providers import llm
from app.services.workflow import engine, answers_service
from tests import test_model_runtime
from tests.offline_checkpoints import checkpoint_path


CLAUDE = "claude-sonnet-5-5-kiro"
GPT = "gpt-6.2-sol"
ASSET = "assets/stall.svg"
ART = "<svg xmlns='http://www.w3.org/2000/svg'><rect width='20' height='10'/></svg>"


def response(model, *, call=None, text=None, reasoning=False):
    """两个模型返回原生协议和工具 ID，由实际 SDK 转成写入检查点的消息。"""
    response_id = call[0] if call else "final"
    if model == CLAUDE:
        content = []
        if reasoning:
            content.append({"type": "thinking", "thinking": "测试元数据", "signature": "fixture-claude-signature"})
        if call:
            identifier, name, args = call
            content.append({"type": "tool_use", "id": identifier, "name": name, "input": args})
        if text:
            content.append({"type": "text", "text": text})
        return model, httpx2.Response(200, json={
            "id": f"msg-claude-{response_id}", "type": "message", "role": "assistant", "model": model,
            "stop_reason": "tool_use" if call else "end_turn", "stop_sequence": None,
            "content": content, "usage": {"input_tokens": 8, "output_tokens": 4},
        })
    output = []
    if reasoning:
        output.append({"type": "reasoning", "id": "rs-foreign", "summary": [], "encrypted_content": "fixture-gpt-opaque"})
    if call:
        identifier, name, args = call
        output.append({"type": "function_call", "call_id": identifier, "id": "fc-" + identifier,
                       "name": name, "arguments": json.dumps(args), "status": "completed"})
    if text:
        output.append({"type": "message", "id": f"msg-gpt-{response_id}", "role": "assistant", "status": "completed",
                       "content": [{"type": "output_text", "text": text, "annotations": []}]})
    return model, httpx2.Response(200, json={
        "id": f"resp-fixture-{response_id}", "object": "response", "created_at": 1, "status": "completed", "model": model,
        "output": output, "usage": {"input_tokens": 8, "output_tokens": 4, "total_tokens": 12,
                                   "input_tokens_details": {"cached_tokens": 0}, "output_tokens_details": {"reasoning_tokens": 0}},
    })


class ResumeModelCheckpointTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_model_runtime.ApiModelWorkflowTests.asyncTearDown

    async def asyncSetUp(self):
        await test_model_runtime.ApiModelWorkflowTests.asyncSetUp(self)
        self.patches.enter_context(patch.object(config, "LLM_OPENAI_API", "responses"))
        self.patches.enter_context(patch.object(llm, "get_llm_base_url", lambda provider:
            "https://workflow-test.invalid" if provider == "anthropic" else "https://workflow-test.invalid/v1"))
        self.replies = []

    def create_test_model(self, model_id, **options):
        if model_id == GPT:
            return test_model_runtime.ApiModelWorkflowTests.create_test_model(self, model_id, **options)
        # 通过适配包的公开参数注入测试客户端，避免依赖 SDK 内部的工厂名称。
        return llm.get_chat_model(model_id, http_client=self.http_client, http_async_client=self.async_client, **options)

    def dispatch_request(self, request):
        """只接收测试网关；同时检查每次真实 SDK 调用采用了指定模型的协议。"""
        self.assertEqual(request.url.host, "workflow-test.invalid")
        model, result = self.replies.pop(0)
        self.assertEqual(request.url.path, "/v1/messages" if model == CLAUDE else "/v1/responses")
        payload = json.loads(request.content)
        self.assertEqual(payload["model"], model)
        self.requests.append(payload)
        return result

    async def start_copy(self, model):
        project = engine.create_project("换模型继续既有资产", "保留已有素材", None, [],
                                        model_provider="api-key", model_id=model)
        run = engine.start_run(project["id"], "prototype", skill_mode="manual", execution_mode="standalone")
        run_id = run["id"]
        await engine.WORKERS[run_id]
        return engine.load("runs", run_id)

    async def resume_copy(self, run_id, model):
        engine.resume_run(run_id, model_provider="api-key", model_id=model)
        await engine.WORKERS[run_id]
        return engine.load("runs", run_id)

    def queue_asset(self, model):
        self.replies.append(response(model, call=("asset_write", "write_file", {"file_path": "/" + ASSET, "content": ART}),
                                     reasoning=True))

    def queue_report(self, model):
        self.replies.extend((response(model, call=("report_write", "write_file", {
            "file_path": "/workflow/prototype.md", "content": "# 已复用集市资源"})),
                             response(model, text="交付完成")))

    def checkpoint_hashes(self, run_id):
        """在同一线程核实旧检查点仍在且内容不变，包括提供商的原始消息。"""
        with closing(sqlite3.connect(checkpoint_path(engine.STORE, engine.load("runs", run_id)))) as db:
            rows = db.execute("SELECT checkpoint_id, checkpoint FROM checkpoints "
                              "WHERE thread_id = ? AND checkpoint_ns = ''", (run_id,))
            return {(identifier, hashlib.sha256(blob).hexdigest()) for identifier, blob in rows}

    def assert_reuse_instruction(self, payload):
        """从两种协议实际发送的系统指令中核实复用要求，覆盖直接续跑挂起节点的路径。"""
        system = [payload.get("system"), payload.get("instructions")]
        system.extend(message.get("content") for message in payload.get("input", [])
                      if message.get("role") in {"system", "developer"})
        self.assertIn("复用已完成的素材", json.dumps(system, ensure_ascii=False))

    def assert_finished(self, run, model, checkpoints):
        self.assertEqual(run["status"], "completed", run["error"])
        self.assertEqual((run["attempt"], run["model"], run["provider"]), (2, model, "api-key"))
        self.assertLess(checkpoints, self.checkpoint_hashes(run["id"]))
        asset = next(a for a in run["artifacts"] if a["path"] == ASSET)
        self.assertEqual(asset["sha256"], hashlib.sha256(ART.encode()).hexdigest())
        self.assertEqual(engine.artifact_file(run["id"], asset["id"]).read_text(), ART)
        copies = [e for e in run["events"] if e["type"] == "file_written" and e["data"]["path"] == ASSET]
        self.assertEqual(len(copies), 1, "检查点里已完成的素材写入应只发生一次")
        self.assertFalse(self.replies)
        self.codex_probe.assert_not_called()
        self.codex_model.assert_not_called()

    async def test_failed_claude_copy_resumes_with_gpt_responses_and_existing_asset(self):
        self.queue_asset(CLAUDE)
        self.replies.append((CLAUDE, httpx2.Response(400, json={"type": "error", "error": {
            "type": "invalid_request_error", "message": "测试中断模型请求"}})))
        paused = await self.start_copy(CLAUDE)
        self.assertEqual(paused["status"], "failed")
        run_id = paused["id"]
        checkpoints = self.checkpoint_hashes(run_id)
        self.assertTrue(checkpoints)
        self.assertEqual((engine.STORE / "inputs" / run_id / "standalone/workspace" / ASSET).read_text(), ART)

        self.queue_report(GPT)
        finished = await self.resume_copy(run_id, GPT)
        self.assert_finished(finished, GPT, checkpoints)
        first_gpt = next(req for req in self.requests if req["model"] == GPT)
        self.assert_reuse_instruction(first_gpt)
        history = first_gpt["input"]
        self.assertEqual([b["call_id"] for b in history if b.get("type") == "function_call"], ["asset_write"])
        self.assertEqual([b["call_id"] for b in history if b.get("type") == "function_call_output"], ["asset_write"])
        self.assertNotIn("fixture-claude-signature", json.dumps(first_gpt))

    async def test_old_unmarked_run_resumes_from_shared_database_with_new_shard_present(self):
        """模拟升级前的中断检查点，确保同一项目的新库不会遮住原模型历史。"""
        self.queue_asset(CLAUDE)
        self.replies.append((CLAUDE, httpx2.Response(400, json={"type": "error", "error": {
            "type": "invalid_request_error", "message": "模拟旧进程退出前的失败"}})))
        old = await self.start_copy(CLAUDE)
        self.assertEqual(old["status"], "failed", old["error"])
        shard = checkpoint_path(engine.STORE, old)
        # 所有连接已退出，只在该用例临时目录中构造一个升级前的单库快照。
        shard.rename(engine.STORE / "checkpoints.sqlite")
        old.pop("checkpoint_store")
        engine.save("runs", old)
        history = self.checkpoint_hashes(old["id"])
        self.assertTrue(history)
        self.queue_report(GPT)
        new = engine.start_run(old["project_id"], "prototype", skill_mode="manual", execution_mode="standalone",
                               model_provider="api-key", model_id=GPT)
        await engine.WORKERS[new["id"]]
        self.assertEqual(engine.load("runs", new["id"])["status"], "completed")
        self.assertTrue(shard.is_file())
        self.assertEqual(history, self.checkpoint_hashes(old["id"]))
        self.queue_report(GPT)
        self.assert_finished(await self.resume_copy(old["id"], GPT), GPT, history)

    async def test_cancelled_question_survives_switch_from_gpt_responses_to_claude(self):
        self.queue_asset(GPT)
        self.replies.append(response(GPT, call=("ask_theme", "request_user_input", {"question": "保留哪张贴图？"})))
        paused = await self.start_copy(GPT)
        self.assertEqual(paused["status"], "awaiting_input", paused["error"])
        run_id, questions = paused["id"], paused["interrupts"]
        checkpoints = self.checkpoint_hashes(run_id)
        await engine.cancel_run(run_id)
        waiting = await self.resume_copy(run_id, CLAUDE)
        self.assertEqual((waiting["status"], waiting["interrupts"]), ("awaiting_input", questions))
        self.assertFalse(any(req["model"] == CLAUDE for req in self.requests))
        self.queue_report(CLAUDE)
        answers_service.answer_run(run_id, {questions[0]["id"]: "保留原集市贴图"})
        await engine.WORKERS[run_id]
        self.assert_finished(engine.load("runs", run_id), CLAUDE, checkpoints)
        first_claude = next(req for req in self.requests if req["model"] == CLAUDE)
        self.assert_reuse_instruction(first_claude)
        blocks = [b for msg in first_claude["messages"] if isinstance(msg["content"], list) for b in msg["content"]]
        self.assertEqual([b["id"] for b in blocks if b["type"] == "tool_use"], ["asset_write", "ask_theme"])
        self.assertEqual([b["tool_use_id"] for b in blocks if b["type"] == "tool_result"], ["asset_write", "ask_theme"])
        self.assertIn("保留原集市贴图", json.dumps(first_claude, ensure_ascii=False))
        self.assertNotIn("fixture-gpt-opaque", json.dumps(first_claude))
