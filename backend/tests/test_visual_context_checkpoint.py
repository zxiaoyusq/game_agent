"""通过真实 DeepAgents、SQLite 及两种 SDK 验证视觉上下文压缩，只替换网关 HTTP。"""

import base64
import hashlib
import io
import json
import random
import sqlite3
import unittest
from collections import Counter
from contextlib import closing
from unittest.mock import patch

import httpx2
from langchain_core.messages import ToolMessage
from PIL import Image

from app.services.workflow import engine, visual_context
from app.services.workflow.checkpoint_store import open_checkpointer
from app.services.workflow.visual_retry import visual_retry_step
from tests import test_resume_model_checkpoint as checkpoint
from tests.offline_checkpoints import checkpoint_path


ART_DIR = "public/assets"
OLD = ART_DIR + "/old.png"
MIDDLE = ART_DIR + "/middle.png"
LATEST = [ART_DIR + "/new-a.png", ART_DIR + "/new-b.png"]


def file_sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inspect_wire(payload):
    """仅读取模型实际接收的图片哈希、调用配对及工具提示，断言失败时不输出图片字节。"""
    images, calls, outputs = [], [], {}

    def visit(block):
        if isinstance(block, list):
            for value in block:
                visit(value)
        elif isinstance(block, dict):
            kind = block.get("type")
            if kind == "image":
                encoded = block["source"]["data"]
                images.append(hashlib.sha256(base64.b64decode(encoded)).hexdigest())
            elif kind == "input_image":
                encoded = block["image_url"].split(",", 1)[1]
                images.append(hashlib.sha256(base64.b64decode(encoded)).hexdigest())
            elif kind in {"tool_use", "function_call"}:
                calls.append(block.get("call_id") or block["id"])
            elif kind in {"tool_result", "function_call_output"}:
                identifier = block.get("tool_use_id") or block["call_id"]
                content = block.get("content", block.get("output", ""))
                # Claude 的工具结果可包含图像。只保存文本部分，用来验证原文件路径和哈希。
                outputs[identifier] = content if isinstance(content, str) else " ".join(
                    item.get("text", "") for item in content if isinstance(item, dict))
                visit(content)
            elif "content" in block:
                visit(block["content"])

    visit(payload.get("input", payload.get("messages", [])))
    return images, calls, outputs


class VisualContextCheckpointTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # 复用已有双协议的 HTTP 测试网关与临时工作流存储，沿用正式模型和文件工具。
        self.fixture = checkpoint.ResumeModelCheckpointTests()
        gateway = self.fixture.dispatch_request

        def dispatch(request):
            result = gateway(request)
            if result in (httpx2.WriteTimeout, httpx2.ReadTimeout):
                # 由 HTTP 传输层抛出异常，让 SDK 真正执行重试、包装错误和通知回调。
                raise result("验收模拟传输超时", request=request)
            return result

        with patch.object(self.fixture, "dispatch_request", dispatch):
            await self.fixture.asyncSetUp()
        self.addAsyncCleanup(self.fixture.asyncTearDown)

    async def test_failed_art_run_keeps_assets_and_can_reread_full_image_after_switch(self):
        case = self.fixture
        case.patches.enter_context(patch.object(visual_context, "INLINE_IMAGE_BUDGET", 375_000))
        project = engine.create_project("视觉交接回归", "复用已有图集", None, [],
                                        model_provider="api-key", model_id=checkpoint.CLAUDE)
        source = engine.resolve_workspace(project["workspace"])
        (source / ART_DIR).mkdir(parents=True)
        # 每张 PNG 的字节都可复现。四张合计超过测试预算，最近一次并行读取的两张可以完整保留。
        for seed, name in enumerate([ART_DIR + "/source.png", MIDDLE, *LATEST]):
            with Image.frombytes("RGB", (180, 180), random.Random(seed).randbytes(180 * 180 * 3)) as image:
                image.save(source / name)
        case.replies.extend((
            checkpoint.response(checkpoint.CLAUDE, call=("crop", "process_art_image", {
                "source_path": ART_DIR + "/source.png", "destination": OLD})),
            checkpoint.response(checkpoint.CLAUDE, call=("old", "read_file", {"file_path": "/" + OLD})),
            checkpoint.response(checkpoint.CLAUDE, call=("middle", "read_file", {"file_path": "/" + MIDDLE})),
        ))
        model, first = checkpoint.response(checkpoint.CLAUDE, call=("new-a", "read_file", {"file_path": "/" + LATEST[0]}))
        parallel = first.json()
        parallel["content"].append({"type": "tool_use", "id": "new-b", "name": "read_file",
                                    "input": {"file_path": "/" + LATEST[1]}})
        case.replies.extend(((model, httpx2.Response(200, json=parallel)), (model, httpx2.Response(400, json={
            "type": "error", "error": {"type": "invalid_request_error", "message": "测试网关在此中断"}}))))
        # 保存真实建图参数，以便失败后重开连接，按相同的通道定义还原历史消息。
        with patch.object(engine, "create_deep_agent", wraps=engine.create_deep_agent) as factory:
            run = engine.start_run(project["id"], "art", skill_mode="manual", execution_mode="standalone")
            run_id = run["id"]
            await engine.WORKERS[run_id]
        failed = engine.load("runs", run_id)
        self.assertEqual(failed["status"], "failed", failed["error"])
        workspace = engine.STORE / "inputs" / run_id / "standalone/workspace"
        old_sha = file_sha(workspace / OLD)
        old_art = next(item for item in failed["artifacts"] if item["path"] == OLD)
        self.assertEqual(file_sha(engine.artifact_file(run_id, old_art["id"])), old_sha)
        latest_shas = [file_sha(workspace / name) for name in LATEST]
        previous_checkpoints = case.checkpoint_hashes(run_id)

        # 在发送端确认首轮普通推理和后续跨模型恢复使用同一压缩策略和同一组工具 ID。
        def assert_compacted(payload):
            images, calls, outputs = inspect_wire(payload)
            self.assertCountEqual(calls, ["crop", "old", "middle", "new-a", "new-b"])
            self.assertEqual(Counter(calls), Counter(outputs.keys()))
            self.assertTrue(old_sha in outputs["old"] and OLD in outputs["old"], "旧图应以可核验的文件引用保留")
            self.assertNotIn(old_sha, images)
            self.assertTrue(all(digest in images for digest in latest_shas), "最新批次应同时保留两张原图")

        assert_compacted(case.requests[-1])
        # 增量检查点可能只保存本步变化，完整历史由 LangGraph 按线程重放。
        async with open_checkpointer(engine.STORE, failed) as saver:
            graph = engine.create_deep_agent(**dict(factory.call_args.kwargs, checkpointer=saver))
            state = await graph.aget_state({"configurable": {"thread_id": run_id}})
        # 所有读图回执（包括并行读取）都应保留摘要，本次运行单独冻结每份原图。
        results = {m.tool_call_id: m for m in state.values["messages"] if isinstance(m, ToolMessage)}
        frozen = engine.STORE / "inputs" / run_id / "checkpoint-images"
        expected = {"old": old_sha, "middle": file_sha(workspace / MIDDLE),
                    "new-a": latest_shas[0], "new-b": latest_shas[1]}
        for call_id, digest in expected.items():
            with self.subTest(call_id=call_id):
                content = results[call_id].content
                self.assertTrue(digest in str(content), "读图回执缺少原图摘要")
                self.assertFalse(any(block.get("type") == "image" for block in content))
                self.assertEqual(file_sha(frozen / digest), digest)

        manifest = {"assets": [{"path": OLD, "sha256": old_sha, "usage": "集市图集", "source": "原图裁切"}]}
        case.replies.extend((
            checkpoint.response(checkpoint.GPT, call=("reread", "read_file", {"file_path": "/" + OLD})),
            checkpoint.response(checkpoint.GPT, call=("manifest", "write_file", {
                "file_path": "/workflow/art-manifest.json", "content": json.dumps(manifest, ensure_ascii=False)})),
            checkpoint.response(checkpoint.GPT, call=("report", "write_file", {
                "file_path": "/workflow/art.md", "content": "# 已核验并复用原图集"})),
            checkpoint.response(checkpoint.GPT, text="交付完成"),
        ))
        finished = await case.resume_copy(run_id, checkpoint.GPT)
        self.assertEqual((finished["status"], finished["attempt"]), ("completed", 2), finished["error"])
        gpt_requests = [request for request in case.requests if request["model"] == checkpoint.GPT]
        assert_compacted(gpt_requests[0])
        self.assertIn(old_sha, inspect_wire(gpt_requests[1])[0], "模型显式重读时应重新获得原尺寸 PNG")
        self.assertLess(previous_checkpoints, case.checkpoint_hashes(run_id))
        self.assertEqual(file_sha(engine.artifact_file(run_id, old_art["id"])), old_sha)
        self.assertEqual(sum(event["type"] == "image_processed" for event in finished["events"]), 1)
        self.assertFalse(case.replies)

    async def test_same_model_resume_after_compacted_request_timeout_and_full_resolution_reread(self):
        case = self.fixture
        project = engine.create_project("网关超时恢复", "沿用原图集", None, [],
                                        model_provider="api-key", model_id=checkpoint.GPT)
        source = engine.resolve_workspace(project["workspace"])
        (source / ART_DIR).mkdir(parents=True)
        latest = LATEST[0]
        size = (960, 700)
        # 两张可复现的 PNG 合计超过正式 4 MiB 预算，最近一次单张读取仍可发送原图。
        for seed, name in enumerate((OLD, latest)):
            pixels = random.Random(seed).randbytes(size[0] * size[1] * 3)
            with Image.frombytes("RGB", size, pixels) as image:
                image.save(source / name)
        original_sha = file_sha(source / latest)
        # WebP 不记录编码时的 quality 参数，独立用原尺寸与 Q95 编码后对比线上字节的哈希。
        with Image.open(source / latest) as image, io.BytesIO() as expected:
            image.save(expected, "WEBP", quality=95)
            q95_sha = hashlib.sha256(expected.getvalue()).hexdigest()
        case.replies.extend((
            checkpoint.response(checkpoint.GPT, call=("old", "read_file", {"file_path": "/" + OLD})),
            checkpoint.response(checkpoint.GPT, call=("latest", "read_file", {"file_path": "/" + latest})),
            (checkpoint.GPT, httpx2.WriteTimeout), (checkpoint.GPT, httpx2.ReadTimeout),
        ))
        run_id = engine.start_run(project["id"], "art", skill_mode="manual", execution_mode="standalone")["id"]
        await engine.WORKERS[run_id]
        failed = engine.load("runs", run_id)
        self.assertEqual(failed["status"], "failed", failed["error"])
        compact, started, error, terminal = failed["events"][-4:]
        self.assertEqual([event["type"] for event in (compact, started, error, terminal)],
                         ["visual_context_compacted", "model_started", "model_error", "failed"])
        budget = compact["data"]["budget_bytes"]
        self.assertEqual(budget, 4 * 1024 * 1024)
        self.assertGreater(compact["data"]["before_bytes"], budget)
        self.assertLessEqual(compact["data"]["after_bytes"], budget)
        self.assertEqual(compact["data"]["after_bytes"], started["data"]["inline_image_base64_bytes"])
        self.assertIn("httpx2.ReadTimeout", error["data"]["error_cause_types"])
        self.assertEqual(error["data"]["error_type"], "OpenAITimeoutError")
        step = started["data"]["graph_step"]
        wire_images, calls, outputs = inspect_wire(case.requests[-1])
        self.assertIn(original_sha, wire_images)
        self.assertCountEqual(calls, ["old", "latest"])
        self.assertCountEqual(calls, outputs)
        workspace = engine.STORE / "inputs" / run_id / "standalone/workspace"
        self.assertEqual(file_sha(workspace / latest), original_sha)
        before_resume = len(case.requests)
        original_checkpoints = case.checkpoint_hashes(run_id)

        # 原模型就地恢复。从这一轮模型请求后执行的主动 read_file 必须拿到 PNG 原件。
        manifest = {"assets": [{"path": latest, "sha256": original_sha, "usage": "图集", "source": "原工程素材"}]}
        case.replies.extend((
            checkpoint.response(checkpoint.GPT, call=("reread", "read_file", {"file_path": "/" + latest})),
            checkpoint.response(checkpoint.GPT, call=("manifest", "write_file", {
                "file_path": "/workflow/art-manifest.json", "content": json.dumps(manifest, ensure_ascii=False)})),
            checkpoint.response(checkpoint.GPT, call=("report", "write_file", {
                "file_path": "/workflow/art.md", "content": "# 已重新核验原图集"})),
            checkpoint.response(checkpoint.GPT, text="交付完成"),
        ))
        finished = await case.resume_copy(run_id, checkpoint.GPT)
        self.assertEqual((finished["id"], finished["status"], finished["model"], finished["attempt"]),
                         (run_id, "completed", checkpoint.GPT, 2), finished["error"])
        events = finished["events"]
        retry_indices = [i for i, event in enumerate(events) if event["type"] == "visual_context_compacted"
                         and "retry_graph_step" in event["data"]]
        self.assertEqual(len(retry_indices), 1)
        index = retry_indices[0]
        self.assertEqual(visual_retry_step(events[:index]), step)
        stats = events[index]["data"]
        self.assertEqual((stats["retry_graph_step"], stats["full_resolution_preview_images"]), (step, 1))
        self.assertLess(stats["after_bytes"], compact["data"]["after_bytes"])
        self.assertEqual(events[index + 1]["data"]["inline_image_base64_bytes"], stats["after_bytes"])
        images, calls, outputs = inspect_wire(case.requests[before_resume])
        self.assertIn(q95_sha, images)
        self.assertNotIn(original_sha, images)
        self.assertIn(original_sha, outputs["latest"])
        self.assertCountEqual(calls, ["old", "latest"])
        self.assertCountEqual(calls, outputs)
        images, calls, outputs = inspect_wire(case.requests[before_resume + 1])
        self.assertIn(original_sha, images)
        self.assertCountEqual(calls, ["old", "latest", "reread"])
        self.assertCountEqual(calls, outputs)
        self.assertLess(original_checkpoints, case.checkpoint_hashes(run_id))
        self.assertEqual(file_sha(workspace / latest), original_sha)
        self.assertEqual(file_sha(source / latest), original_sha)
        # 两张约 2 MB 的 PNG 跨多个模型图步并重读其中一张，SQLite 的快照和 pending writes 都须保持轻量。
        blobs = engine.STORE / "inputs" / run_id / "checkpoint-images"
        self.assertEqual({p.name for p in blobs.iterdir()}, {original_sha, file_sha(source / OLD)})
        with closing(sqlite3.connect(checkpoint_path(engine.STORE, finished))) as db:
            for table, column in (("checkpoints", "checkpoint"), ("writes", "value")):
                largest, total = db.execute(f"SELECT max(length({column})), sum(length({column})) "
                                            f"FROM {table} WHERE thread_id = ?", (run_id,)).fetchone()
                self.assertLess(largest, 96 * 1024)
                self.assertLess(total, 768 * 1024)
        self.assertLess((engine.STORE / "runs" / f"{run_id}.json").stat().st_size, 512 * 1024)
        self.assertFalse(case.replies)
