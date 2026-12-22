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

from deepagents import create_deep_agent
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from PIL import Image

from app.services.workflow import agent_runner, visual_context
from app.services.workflow.checkpoint_images import CheckpointImageMiddleware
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

    def replay(self, messages, **options):
        """从磁盘重开检查点，用正式模型调用顺序验证最终发送的副本。"""
        directory = self.workspace.parent / "inputs" / "run" / "checkpoint-images"
        writer = CheckpointImageMiddleware(directory)
        frozen = [writer._freeze(m) if isinstance(m, ToolMessage) and isinstance(m.content, list) else m for m in messages]
        reader = CheckpointImageMiddleware(directory)
        visual = visual_context.create_visual_context_adapter(self.workspace, self.emit, snapshots=reader, **options)

        async def send():
            receive = AsyncMock(return_value=ModelResponse(result=[]))
            request = ModelRequest(model=Mock(), messages=frozen)
            await visual.awrap_model_call(request, lambda req: reader.awrap_model_call(req, receive))
            return receive.await_args.args[0].messages

        return frozen, reader, send

    async def test_snapshot_budget_precedes_pixel_load_and_warm_history_skips_reencoding(self):
        messages = [m for i in range(8) for m in batch([self.item(str(i), i)])]
        frozen, reader, send = self.replay(messages + text_batch("list"))
        original = [m.model_dump() for m in frozen]
        with (patch.object(reader, "read", wraps=reader.read) as read,
              patch.object(base64, "b64encode", wraps=base64.b64encode) as encode,
              patch.object(base64, "b64decode", side_effect=AssertionError("快照不能再解码 Base64"))):
            first = await send()
            with patch.object(hashlib, "file_digest", side_effect=AssertionError("未变化的文件无需再次计算摘要")):
                second = await send()
        self.assertEqual([m.model_dump() for m in frozen], original)
        self.assertEqual(first, second)
        self.assertEqual(sum(c.kwargs.get("pixels", True) for c in read.call_args_list), 1)
        self.assertEqual(encode.call_count, 1)
        preview = first[-3].content[1]
        self.assertEqual(preview["mime_type"], "image/webp")
        stats = self.emit.call_args.args[2]
        self.assertEqual(stats["before_bytes"], sum(len(m.content[1]["base64"]) for m in messages[1::2]))
        self.assertEqual(stats["after_bytes"], len(preview["base64"]))
        self.assertEqual((stats["full_images"], stats["preview_images"], stats["referenced_images"]), (0, 1, 7))

    async def test_cached_reference_rechecks_replaced_file_and_missing_or_corrupt_snapshot(self):
        old, latest = self.item("old", 71), self.item("latest", 72)
        _, reader, send = self.replay(batch([old, latest]) + text_batch("list"))
        self.assertIn("/old.png", (await send())[1].content[1]["text"])
        # 同名、同大小、同修改时间。不能用路径或 mtime 判断工作区仍有旧原件。
        path = self.workspace / "old.png"
        data = path.read_bytes()
        stamp = path.stat().st_mtime_ns
        path.write_bytes(data[::-1])
        os.utime(path, ns=(stamp, stamp))
        result = await send()
        self.assertIn("未核对", result[1].content[2]["text"])
        self.assertEqual(result[1].content[1]["mime_type"], "image/webp")
        path.write_bytes(data)
        blob = reader.directory / hashlib.sha256(data).hexdigest()
        blob.write_bytes(data[::-1])
        with self.assertRaisesRegex(ValueError, "摘要不一致"):
            await send()
        blob.write_bytes(data)
        (reader.directory / hashlib.sha256((self.workspace / "latest.png").read_bytes()).hexdigest()).unlink()
        with self.assertRaisesRegex(ValueError, "无法读取"):
            await send()

    async def test_duplicate_snapshots_preserve_review_hint_and_latest_original(self):
        _, path, block = self.item("shared", 32)
        messages = [m for i in range(3) for m in batch([(str(i), path, block)])]
        frozen, reader, send = self.replay(messages, recovery_stage="art", incremental=True)
        with patch.object(reader, "read", wraps=reader.read) as read:
            result = await send()
        self.assertEqual(read.call_count, 1)
        self.assertIn("合并展示", result[1].content[1]["text"])
        self.assertIn("三次", result[-1].content[-1]["text"])
        self.assertEqual(result[-1].content[1], block)
        self.assertEqual(self.emit.call_args.args[2]["referenced_images"], 2)
        # 旧检查点恢复后会同时出现内联回执和新快照，两者仍代表同一张图。
        frozen[1] = messages[1]
        self.assertEqual(await send(), result)

    async def test_recovery_art_repeats_keep_pixels_and_original_messages(self):
        _, path, block = self.item("repeat", 11)
        messages = []
        for n in range(3):
            messages += batch([(str(n), path, block)])
        original = messages[-1]
        adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, recovery_stage="art")
        request = ModelRequest(model=Mock(), messages=messages)
        receive = AsyncMock(return_value=ModelResponse(result=[]))
        await adapter.awrap_model_call(request, receive)
        result = receive.await_args.args[0].messages[-1]
        self.assertEqual(result.tool_call_id, original.tool_call_id)
        self.assertEqual(result.content[1], block)
        self.assertIn("三次", result.content[-1]["text"])
        self.assertEqual(len(original.content), 2)
        self.assertIn("repeated_art_review", [call.args[0] for call in self.emit.call_args_list])
        messages[-2:-2] = [HumanMessage(content="再看一次")]
        self.assertFalse(visual_context._repeated_image_review(messages, visual_context._tool_images(messages)[0]))

    async def test_recovery_code_and_test_mixed_screenshots_only_prompt_review(self):
        _, path, block = self.item("mobile", 2)
        messages = []
        for n in range(3):
            messages += batch([self.item(f"view-{n}", n + 10), (str(n), path, block)])
            if n != 2:
                messages += text_batch(f"check-{n}")
        for stage in ("code", "test"):
            with self.subTest(stage=stage):
                adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, recovery_stage=stage)
                receive = AsyncMock(return_value=ModelResponse(result=[]))
                await adapter.awrap_model_call(ModelRequest(model=Mock(), messages=messages), receive)
                result = receive.await_args.args[0].messages[-1]
                self.assertEqual(result.content[1], block)
                self.assertIn(f"workflow/{stage}.md", result.content[-1]["text"])
                self.assertEqual(len(messages[-1].content), 2)
        self.assertFalse(visual_context._repeated_image_review(messages[3:], visual_context._tool_images(messages[3:])[0]))

    def test_same_screenshot_with_reference_read_in_middle_batch(self):
        """模拟双端对照中同轮查阅原版，真实写入和重新取证仍须重新计数。"""
        _, path, block = self.item("settlement", 4)
        first, middle, last = [batch([(str(n), path, block)]) for n in range(3)]
        for tool, repeated in (("read_reference", True), ("read_skill_resource", True), ("write_todos", True),
                               ("edit_file", False), ("probe_original_motion", False),
                               ("validate_imported_project", False)):
            with self.subTest(tool=tool):
                call = {"name": tool, "args": {}, "id": "extra"}
                mixed = middle[0].model_copy(update={"tool_calls": [*middle[0].tool_calls, call]})
                messages = [*first, mixed, *middle[1:], ToolMessage(content="完成", name=tool, tool_call_id="extra"), *last]
                images, _, _ = visual_context._tool_images(messages)
                self.assertEqual(visual_context._repeated_image_review(messages, images),
                                 {len(messages) - 1} if repeated else set())

    async def test_art_repeated_reads_in_real_graph_keep_one_copy_and_restore_reader(self):
        """真实文件工具和检查点中间件连续读取三轮，模拟网关收到的原图和工具列表。"""
        path = self.workspace / "shop.png"
        original = make_image(5, (16, 16))
        updated = make_image(6, (16, 16))
        self.assertEqual(len(original), len(updated))

        class ArtModel(FakeMessagesListChatModel):
            use_responses_api: bool = True

            def bind_tools(self, tools, **kwargs):
                return self.bind(available=[t.name if not isinstance(t, dict) else t.get("name") for t in tools])

            def _generate(self, messages, *args, **kwargs):
                # OpenAI 适配层会把工具图移动到视觉消息，统计两种协议实际发送的像素。
                pixels = [base64.b64decode(data[0][data[1]:]) for message in messages
                          if isinstance(message.content, list) for block in message.content
                          if (data := inline_image_data(block))]
                requests.append((kwargs["available"], pixels))
                # 模拟同名同尺寸文件在再次读取前已被替换，不能沿用旧图的次数。
                if len(requests) == 5:
                    path.write_bytes(updated)
                return super()._generate(messages, *args, **kwargs)

        def read(key):
            return AIMessage(content="", tool_calls=[{"id": key, "name": "read_file", "args": {"file_path": "/shop.png"}}])

        for mode, transport in (("standalone", "openai"), ("workflow", "anthropic")):
            with self.subTest(mode=mode, transport=transport):
                path.write_bytes(original)
                requests = []
                self.emit.reset_mock()
                model = ArtModel(responses=[read("first"), read("second"), read("third"), text_batch("next")[0],
                                            read("changed"), AIMessage(content="已核对新图")])
                run = {"id": mode, "stage": "art", "execution_mode": mode, "events": []}
                inputs = self.workspace.parent / "inputs" / run["id"]
                backend = agent_runner.create_runtime_backend(inputs, run, self.workspace)
                layers = agent_runner._middleware(run, model, transport, self.workspace, inputs, self.emit, Mock(), False,
                                                  backend=backend)
                graph = create_deep_agent(model=model, backend=backend, middleware=layers, subagents=[])
                await graph.ainvoke({"messages": [HumanMessage(content="核对原图并继续制作")]})
                self.assertEqual(["read_file" in tools for tools, _ in requests], [True, True, True, False, True, True])
                self.assertIn("ls", requests[3][0])
                for _, pixels in requests[1:4]:
                    self.assertEqual(pixels, [original])
                self.assertIn(updated, requests[-1][1])
                self.assertEqual([c.args[0] for c in self.emit.call_args_list].count("repeated_art_review"), 1)

    async def test_art_mixed_batch_only_pauses_reader_returning_identical_bytes(self):
        """不同位置同一图片只计一次，新图和纯文本工具的回执不受影响。"""
        same = image_block(make_image(11, (12, 12)))
        url = {"type": "image_url", "image_url": {"url": "data:image/png;base64," + same["base64"]}}
        first = batch([("a", "/a.png", same), ("b", "/b.png", same)])
        second = batch([("c", "/a.png", url)])
        third = batch([("d", "/a.png", same), ("e", "/e.png", image_block(make_image(12, (12, 12))))])
        third[0].tool_calls[0]["name"] = third[1].name = "read_reference"
        messages = first + second + third
        tools = [{"name": name} for name in ["read_file", "read_reference", "generate_art_image"]]
        request = ModelRequest(model=Mock(), messages=messages, tools=tools)
        receive = AsyncMock(return_value=ModelResponse(result=[]))
        adapter = visual_context.create_visual_context_adapter(self.workspace, self.emit, recovery_stage="art")
        await adapter.awrap_model_call(request.override(messages=first + second), receive)
        self.assertEqual(receive.await_args.args[0].tools, tools)
        await adapter.awrap_model_call(request, receive)
        result = receive.await_args.args[0]
        self.assertEqual(result.tools, [tools[0], tools[2]])
        self.assertEqual(result.messages[-1], third[2])
        self.assertIn("三次", result.messages[-2].content[-1]["text"])
        self.assertEqual(len(third[1].content), 2)
        self.assertEqual(request.tools, tools)
        # 如果暂停后没有可用工具，仍应允许继续查阅。
        await adapter.awrap_model_call(request.override(tools=[tools[1]]), receive)
        self.assertEqual(receive.await_args.args[0].tools, [tools[1]])

    async def test_sample_review_breaks_unchanged_image_loop_only_for_one_call(self):
        _, path, block = self.item("same", 7)
        messages = [message for n in range(3) for message in batch([(str(n), path, block)])]
        tools = [Mock(), {"name": "edit_file"}]
        tools[0].name = "read_file"
        adapter = visual_context.create_visual_context_adapter(self.workspace, recovery_stage="test", sample_review=True)
        receive = AsyncMock(return_value=ModelResponse(result=[]))
        request = ModelRequest(model=Mock(), messages=messages, tools=tools)
        await adapter.awrap_model_call(request, receive)
        projected = receive.await_args.args[0]
        self.assertEqual(projected.tools, [tools[1]])
        self.assertEqual(projected.messages[-1].content[1], block)
        self.assertEqual(len(request.tools), 2)
        await adapter.awrap_model_call(request.override(messages=messages + text_batch("continue")), receive)
        self.assertEqual(receive.await_args.args[0].tools, tools)
        full = visual_context.create_visual_context_adapter(self.workspace, recovery_stage="test")
        await full.awrap_model_call(request, receive)
        self.assertEqual(receive.await_args.args[0].tools, tools)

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

    async def test_new_small_read_does_not_reupload_all_previous_originals(self):
        # 上一次读过桌面大图，下一次只读取手机小图。总量虽低于 4 MiB，旧图仍应按历史预算发送。
        raw = make_image(51, size=(1200, 400))
        (self.workspace / "desktop.png").write_bytes(raw)
        old = ("desktop", "/desktop.png", image_block(raw))
        new = ("mobile", "/mobile.png", image_block(make_image(52, size=(20, 40))))
        messages = [*batch([old]), *text_batch("list"), *batch([new])]
        _, actual = await self.project(messages, visual_context.INLINE_IMAGE_BUDGET)
        self.assertEqual(actual.messages[-1].content[1], new[2])
        self.assertIn("/desktop.png", actual.messages[1].content[-1]["text"])
        self.assertEqual(messages[1].content[1], old[2])
        stats = self.emit.call_args.args[2]
        self.assertLess(stats["before_bytes"], visual_context.INLINE_IMAGE_BUDGET)
        self.assertLessEqual(stats["after_bytes"], visual_context.COMPARISON_IMAGE_BUDGET + len(new[2]["base64"]))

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

    async def test_incremental_sample_batch_preserves_single_reads_and_original_material(self):
        self.adapter = visual_context.create_visual_context_adapter(
            self.workspace, self.emit, recovery_stage="test", incremental=True, sample_review=True)
        (self.workspace / "evidence/motion").mkdir(parents=True)
        frames = [self.item("evidence/motion/" + key, seed) for key, seed in (("a", 24), ("b", 25))]
        source = self.item("original", 26)
        history = batch([*frames, source])
        _, projected = await self.project(history, visual_context.INLINE_IMAGE_BUDGET)
        for i in (1, 2):
            self.assertEqual(projected.messages[i].content[1]["mime_type"], "image/webp")
            self.assertEqual(history[i].content[1], frames[i - 1][2])
        self.assertIs(projected.messages[3], history[3])
        _, detail = await self.project(batch(frames[:1]), visual_context.INLINE_IMAGE_BUDGET)
        self.assertEqual(detail.messages[1].content[1], frames[0][2])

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
