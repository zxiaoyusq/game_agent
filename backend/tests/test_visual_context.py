"""图片上下文预算的确定性回归。测试素材由本地生成，不需要网关或实际游戏文件。"""

import base64
import hashlib
import io
import os
import random
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from PIL import Image

from app.services.workflow import visual_context
from app.services.workflow.codex_model import CodexChatModel
from app.services.workflow.model_messages import inline_image_data


def make_image(seed, size=(840, 128)):
    """可重复的纹理让编码差异和等比预览可以验证。"""
    pixels = random.Random(seed).randbytes(3 * size[0] * size[1])
    with Image.frombytes("RGB", size, pixels) as source:
        buf = io.BytesIO()
        source.save(buf, "PNG")
    return buf.getvalue()


def image_block(data):
    return {"type": "image", "mime_type": "image/png", "base64": base64.b64encode(data).decode()}


def batch(items):
    # 使用真实的 AI/Tool 消息协议，保留工具的调用 ID 和额外文字。
    calls = [{"id": key, "name": "read_file", "args": {"file_path": path}} for key, path, _ in items]
    return [AIMessage(content="", tool_calls=calls), *[
        ToolMessage(content=[{"type": "text", "text": "工具文字"}, block], name="read_file", tool_call_id=key,
                    id="result-" + key, additional_kwargs={"read_file_path": path})
        for key, path, block in items
    ]]


def text_batch(key):
    """构造一次完成的纯文字工具调用，用于模拟读图之后的开发轮次。"""
    return [
        AIMessage(content="", tool_calls=[{"id": key, "name": "ls", "args": {"path": "/"}}]),
        ToolMessage(content="目录读取完成", name="ls", tool_call_id=key),
    ]


class VisualContextTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.workspace = Path(self.tmp.name) / "game"
        self.workspace.mkdir()
        self.emit = Mock()
        self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit)

    def item(self, key, seed):
        raw = make_image(seed)
        (self.workspace / (key + ".png")).write_bytes(raw)
        return key, "/" + key + ".png", image_block(raw)

    async def project(self, messages, budget):
        request = ModelRequest(model=CodexChatModel(), messages=messages)
        handler = AsyncMock(return_value=ModelResponse(result=[AIMessage(content="收到")]))
        with patch.object(visual_context, "INLINE_IMAGE_BUDGET", budget):
            await self.adapter.awrap_model_call(request, handler)
        return request, handler.await_args.args[0]

    async def test_cheap_path_preserves_user_images_urls_and_request(self):
        # 工具的小结果和用户的大图都不需要在本地解码或查询磁盘。
        human = HumanMessage(content=[image_block(b"x" * 1200)])
        messages = [human, *batch([("small", "/small.png", image_block(b"x")),
                                    ("url", "/ref", {"type": "image_url", "image_url": {"url": "https://example.invalid/pic"}})])]
        with patch.object(visual_context.asyncio, "to_thread", side_effect=AssertionError("无需触发工作线程")):
            original, actual = await self.project(messages, 10)
        self.assertIs(actual, original)
        self.emit.assert_not_called()

    async def test_recent_batch_pairs_preview_and_verified_path_survive_with_original_bytes(self):
        old, recent, first, second = [self.item(k, i) for i, k in enumerate(["old", "compare", "first", "second"])]
        human = HumanMessage(content=[image_block(b"user-picture")])
        messages = [human, *batch([old]), *batch([recent]), *batch([first, second])]
        before = [m.model_dump() for m in messages]
        budget = len(first[2]["base64"]) * 2 + 110_000
        _, actual = await self.project(messages, budget)
        out = actual.messages
        self.assertIs(out[0], human)
        self.assertEqual([m.model_dump() for m in messages], before)
        outputs = [m for m in out if isinstance(m, ToolMessage)]
        self.assertEqual([m.tool_call_id for m in outputs], ["old", "compare", "first", "second"])
        self.assertEqual(outputs[0].content[0]["text"], "工具文字")
        self.assertIn("/old.png", outputs[0].content[1]["text"])
        digest = hashlib.sha256((self.workspace / "old.png").read_bytes()).hexdigest()
        self.assertIn(digest, outputs[0].content[1]["text"])
        self.assertNotIn("read_file", outputs[0].content[1]["text"])
        preview = outputs[1].content[1]
        self.assertEqual(preview["mime_type"], "image/webp")
        with Image.open(io.BytesIO(base64.b64decode(preview["base64"]))) as im:
            self.assertEqual(im.width, visual_context.PREVIEW_EDGE)
            self.assertAlmostEqual(im.width / im.height, 840 / 128, delta=.04)
        self.assertEqual([m.content[1] for m in outputs[2:]], [first[2], second[2]])
        stats = self.emit.call_args.args[2]
        self.assertEqual((stats["full_images"], stats["preview_images"], stats["referenced_images"]), (2, 1, 1))
        self.assertLess(stats["after_bytes"], stats["before_bytes"])
        self.assertTrue(all(type(value) is int for value in stats.values()))

    async def test_changed_missing_or_external_paths_never_turn_into_plain_references(self):
        original = make_image(6)
        (Path(self.tmp.name) / "outer.png").write_bytes(original)
        (self.workspace / "changed.png").write_bytes(b"another version")
        os.symlink(Path(self.tmp.name) / "outer.png", self.workspace / "link.png")
        os.symlink(Path(self.tmp.name), self.workspace / "dir")
        os.mkfifo(self.workspace / "fifo")
        paths = ["/changed.png", "/missing.png", "/link.png", "/dir/outer.png", "../outer.png", "/fifo"]
        stale = [(f"r{i}", name, image_block(original)) for i, name in enumerate(paths)]
        _, req = await self.project([*batch(stale), *batch([self.item("new", 7)])], 1)
        for m in req.messages[1:1 + len(stale)]:
            self.assertEqual(m.content[1]["mime_type"], "image/webp")
            self.assertIn("未核对", m.content[2]["text"])
        self.assertEqual(self.emit.call_args.args[2]["referenced_images"], 0)

    async def test_oversized_current_batch_can_reopen_a_single_original_at_full_resolution(self):
        first, second = self.item("first", 11), self.item("second", 12)
        _, many = await self.project(batch([first, second]), 100)
        self.assertEqual(many.messages[1].content[1]["mime_type"], "image/webp")
        self.assertIn("/first.png", many.messages[1].content[2]["text"])
        self.assertNotIn("read_file", many.messages[1].content[2]["text"])
        self.assertEqual(many.messages[2].content[1], second[2])
        # 重新单独读图永远可取原始字节，哪怕这单张图已经超过常规预算。
        _, one = await self.project([*batch([first, second]), *batch([("again", first[1], first[2])])], 100)
        self.assertEqual(one.messages[-1].content[1], first[2])

    async def test_text_rounds_send_only_one_historical_preview_and_an_explicit_reread_restores_original(self):
        first, second = self.item("first", 31), self.item("second", 32)
        history = batch([first, second])
        for key in ("list-files", "list-assets"):
            history.extend(text_batch(key))
            _, actual = await self.project(history, visual_context.INLINE_IMAGE_BUDGET)
            first_out, second_out = actual.messages[1:3]
            self.assertIn("/first.png", first_out.content[1]["text"])
            source = (self.workspace / "first.png").read_bytes()
            self.assertIn(hashlib.sha256(source).hexdigest(), first_out.content[1]["text"])
            self.assertEqual(second_out.content[1]["mime_type"], "image/webp")
            with Image.open(io.BytesIO(base64.b64decode(second_out.content[1]["base64"]))) as preview:
                self.assertLessEqual(max(preview.size), visual_context.PREVIEW_EDGE)
            self.assertIn("/second.png", second_out.content[2]["text"])
            self.assertIs(actual.messages[-1], history[-1])
            stats = self.emit.call_args.args[2]
            self.assertEqual((stats["full_images"], stats["preview_images"], stats["referenced_images"]), (0, 1, 1))
            self.assertEqual(stats["budget_bytes"], visual_context.HISTORY_IMAGE_BUDGET)

        # 真实检查点仍保留原始工具结果；重读或在同批并行调用文字工具都能取得原始图。
        reread = batch([("inspect-second", second[1], second[2])])
        other_call, other_result = text_batch("list-again")
        reread[0] = reread[0].model_copy(update={"tool_calls": [*reread[0].tool_calls, *other_call.tool_calls]})
        _, reread_result = await self.project([*history, *reread, other_result], 100)
        self.assertEqual(reread_result.messages[-2].tool_call_id, "inspect-second")
        self.assertEqual(reread_result.messages[-2].content[1], second[2])
        self.assertIs(reread_result.messages[-1], other_result)
        self.assertEqual(history[1].content[1], first[2])
        self.assertEqual(history[2].content[1], second[2])
        self.assertEqual((self.workspace / "second.png").read_bytes(), base64.b64decode(second[2]["base64"]))

    async def test_text_rounds_keep_small_images_and_nonrecoverable_visual_evidence(self):
        small = ("tiny", "/tiny.png", image_block(make_image(9, size=(9, 9))))
        with patch.object(visual_context.asyncio, "to_thread", side_effect=AssertionError("小图无需压缩")):
            original, actual = await self.project([*batch([small]), *text_batch("list")], visual_context.INLINE_IMAGE_BUDGET)
        self.assertIs(actual, original)
        self.emit.assert_not_called()

        stale, fresh = self.item("stale", 40), self.item("fresh", 41)
        (self.workspace / "stale.png").unlink()
        _, actual = await self.project([*batch([stale, fresh]), *text_batch("list")], visual_context.INLINE_IMAGE_BUDGET)
        stale_result = actual.messages[1]
        self.assertEqual(stale_result.content[1]["mime_type"], "image/webp")
        self.assertIn("未核对", stale_result.content[2]["text"])
        self.assertEqual(self.emit.call_args.args[2]["referenced_images"], 0)

    async def test_transport_retry_sends_same_dimensions_only_on_the_selected_graph_step(self):
        self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, retry_graph_step=119)
        historical, current = self.item("historical", 19), self.item("current", 20)
        messages = [*batch([historical]), *batch([current])]
        with patch.object(visual_context, "get_config", return_value={"metadata": {"langgraph_step": 119}}):
            _, actual = await self.project(messages, visual_context.INLINE_IMAGE_BUDGET)
        self.assertIs(actual.messages[1], messages[1])
        result = actual.messages[-1]
        self.assertEqual(result.tool_call_id, "current")
        self.assertEqual(result.content[1]["mime_type"], "image/webp")
        with Image.open(io.BytesIO(base64.b64decode(result.content[1]["base64"]))) as image:
            self.assertEqual(image.size, (840, 128))
        self.assertIn("相同分辨率", result.content[2]["text"])
        self.assertIn("有损", result.content[2]["text"])
        raw = (self.workspace / "current.png").read_bytes()
        self.assertIn(hashlib.sha256(raw).hexdigest(), result.content[2]["text"])
        self.assertEqual(raw, base64.b64decode(messages[-1].content[1]["base64"]))
        stats = self.emit.call_args.args[2]
        self.assertEqual((stats["retry_graph_step"], stats["full_resolution_preview_images"], stats["preview_images"]), (119, 1, 1))
        self.assertLess(stats["after_bytes"], stats["before_bytes"])

        # 无图步上下文、步号不符或后续再次主动读取同一张图，都继续使用原件。
        self.emit.reset_mock()
        again = [*messages, *batch([("reread-current", current[1], current[2])])]
        for config in ({}, {"metadata": {"langgraph_step": 120}}):
            with self.subTest(config=config), patch.object(visual_context, "get_config", return_value=config):
                request, actual = await self.project(again, visual_context.INLINE_IMAGE_BUDGET)
                self.assertIs(actual, request)
                self.assertEqual(actual.messages[-1].content[1], current[2])
        self.emit.assert_not_called()

    async def test_transport_retry_keeps_unverified_originals_and_skips_small_images(self):
        self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, retry_graph_step=119)
        current = self.item("changed", 21)
        (self.workspace / "changed.png").write_bytes(b"other version")
        with patch.object(visual_context, "get_config", return_value={"metadata": {"langgraph_step": 119}}):
            request, actual = await self.project(batch([current]), visual_context.INLINE_IMAGE_BUDGET)
            self.assertIs(actual, request)
            with patch.object(visual_context.asyncio, "to_thread", side_effect=AssertionError("小图无需转码")):
                small = ("small", "/small.png", image_block(make_image(5, size=(5, 5))))
                request, actual = await self.project(batch([small]), visual_context.INLINE_IMAGE_BUDGET)
                self.assertIs(actual, request)
        self.emit.assert_not_called()

    async def test_weak_network_reduces_current_parallel_call_but_single_reread_gets_original(self):
        # 常见的开发调用同时读取图片和文件列表。整包低于常规预算，也能按实际工具批优化。
        asset = self.item("atlas", 24)
        user_image = HumanMessage(content=[asset[2]])
        read_call, read_result = batch([asset])
        list_call, list_result = text_batch("list")
        combined = read_call.model_copy(update={"tool_calls": [*read_call.tool_calls, *list_call.tool_calls]})
        history = [user_image, combined, read_result, list_result]
        request, ordinary = await self.project(history, visual_context.INLINE_IMAGE_BUDGET)
        self.assertIs(ordinary, request)
        self.emit.assert_not_called()

        self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, reduced_batch_uploads=True)
        _, reduced = await self.project(history, visual_context.INLINE_IMAGE_BUDGET)
        self.assertIs(reduced.messages[0], user_image)
        self.assertIs(reduced.messages[1], combined)
        self.assertIs(reduced.messages[3], list_result)
        self.assertEqual(reduced.messages[2].tool_call_id, "atlas")
        preview = reduced.messages[2].content[1]
        self.assertEqual(preview["mime_type"], "image/webp")
        self.assertLess(len(preview["base64"]), len(asset[2]["base64"]))
        with Image.open(io.BytesIO(base64.b64decode(preview["base64"]))) as decoded:
            self.assertEqual(decoded.size, (840, 128))
        stats = self.emit.call_args.args[2]
        self.assertEqual((stats["reduced_batch_uploads"], stats["full_resolution_preview_images"]), (1, 1))
        self.assertNotIn("retry_graph_step", stats)
        self.assertLess(stats["after_bytes"], stats["before_bytes"])
        self.assertEqual((self.workspace / "atlas.png").read_bytes(), base64.b64decode(asset[2]["base64"]))

        self.emit.reset_mock()
        again = [*history, *batch([("inspect-detail", asset[1], asset[2])])]
        request, actual = await self.project(again, visual_context.INLINE_IMAGE_BUDGET)
        self.assertIs(actual, request)
        self.assertEqual(actual.messages[-1].content[1], asset[2])
        self.emit.assert_not_called()

    async def test_weak_network_batch_keeps_unverified_original_and_text_round_has_no_batch_marker(self):
        changed, verified = self.item("changed", 25), self.item("verified", 26)
        (self.workspace / "changed.png").write_bytes(b"changed")
        history = batch([changed, verified])
        self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, reduced_batch_uploads=True)
        _, result = await self.project(history, visual_context.INLINE_IMAGE_BUDGET)
        self.assertIs(result.messages[1], history[1])
        self.assertEqual(result.messages[2].content[1]["mime_type"], "image/webp")
        self.assertEqual(self.emit.call_args.args[2]["full_resolution_preview_images"], 1)
        _, later = await self.project([*history, *text_batch("list")], visual_context.INLINE_IMAGE_BUDGET)
        self.assertEqual(later.messages[-1].tool_call_id, "list")
        stats = self.emit.call_args.args[2]
        self.assertNotIn("reduced_batch_uploads", stats)
        self.assertNotIn("retry_graph_step", stats)

    async def test_successful_retry_checks_once_before_reducing_later_batches_in_same_worker(self):
        asset = self.item("current", 42)
        retry = ModelRequest(model=CodexChatModel(), messages=batch([asset]))
        parallel = batch([asset, ("another", asset[1], asset[2])])
        for outcome in (True, False, OSError("诊断读取失败")):
            with self.subTest(outcome=type(outcome).__name__, enabled=outcome is True):
                order = []
                response = ModelResponse(result=[AIMessage(content="已取得模型结果")])

                async def succeed(_request):
                    order.append("模型成功")
                    return response

                def check():
                    order.append("复查诊断")
                    if isinstance(outcome, Exception):
                        raise outcome
                    return outcome

                self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, retry_graph_step=119,
                                                                            on_retry_success=check)
                with patch.object(visual_context, "get_config", return_value={"metadata": {"langgraph_step": 119}}):
                    self.assertIs(await self.adapter.awrap_model_call(retry, succeed), response)
                    self.assertIs(await self.adapter.awrap_model_call(retry, succeed), response)
                self.assertEqual(order, ["模型成功", "复查诊断", "模型成功"])

                with patch.object(visual_context, "get_config", return_value={"metadata": {"langgraph_step": 120}}):
                    request, actual = await self.project(parallel, visual_context.INLINE_IMAGE_BUDGET)
                    if outcome is True:
                        self.assertEqual(actual.messages[1].content[1]["mime_type"], "image/webp")
                        self.assertEqual(self.emit.call_args.args[2]["reduced_batch_uploads"], 1)
                    else:
                        self.assertIs(actual, request)
                    # 获得弱网凭据后，后续的新步骤单独读图仍取得原始像素。
                    _, actual = await self.project(batch([asset]), visual_context.INLINE_IMAGE_BUDGET)
                    self.assertEqual(actual.messages[1].content[1], asset[2])

    async def test_failed_model_call_or_unverified_original_never_triggers_retry_success_check(self):
        asset = self.item("recoverable", 43)
        check = Mock(return_value=True)
        self.adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, retry_graph_step=119,
                                                                    on_retry_success=check)
        request = ModelRequest(model=CodexChatModel(), messages=batch([asset]))
        with patch.object(visual_context, "get_config", return_value={"metadata": {"langgraph_step": 119}}):
            with self.assertRaisesRegex(OSError, "模型调用中断"):
                await self.adapter.awrap_model_call(request, AsyncMock(side_effect=OSError("模型调用中断")))
            (self.workspace / "recoverable.png").unlink()
            original, actual = await self.project(batch([asset]), visual_context.INLINE_IMAGE_BUDGET)
            self.assertIs(actual, original)
        check.assert_not_called()

    async def test_no_safe_local_directory_handle_still_preserves_visual_evidence(self):
        old, new = self.item("old", 4), self.item("new", 5)
        with patch.object(os, "supports_dir_fd", set()):
            _, req = await self.project([*batch([old]), *batch([new])], 1)
        self.assertEqual(req.messages[1].content[1]["mime_type"], "image/webp")
        self.assertIn("未核对", req.messages[1].content[2]["text"])

    def test_supported_encodings_are_counted_without_copying_data_urls(self):
        data = "eA=="
        url = "data:image/png;base64," + data
        for block in [
            {"type": "image", "base64": data}, {"type": "image", "source": {"type": "base64", "data": data}},
            {"type": "image", "source_type": "base64", "data": data}, {"type": "image", "url": url},
            {"type": "image_url", "image_url": {"url": url}}, {"type": "input_image", "image_url": url},
        ]:
            with self.subTest(kind=block["type"]):
                encoded, offset = inline_image_data(block)
                self.assertEqual(encoded[offset:], data)
                self.assertIs(encoded, data if not offset else url)
        self.assertIsNone(inline_image_data({"type": "input_image", "image_url": "https://example.invalid/pic.png"}))
        self.assertIsNone(inline_image_data({"type": "file", "base64": data}))
