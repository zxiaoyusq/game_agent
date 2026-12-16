"""验证运行私有图片引用、校验失败行为及旧图回执的兼容性。"""

import base64
import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

from langchain_core.messages import HumanMessage, ToolMessage

from app.services.workflow.checkpoint_images import CheckpointImageMiddleware


class ImageReferenceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.store = Path(self.temporary.name)
        self.directory = self.store / "inputs" / "run-a" / "checkpoint-images"
        self.adapter = CheckpointImageMiddleware(self.directory)

    async def freeze(self, content):
        message = ToolMessage(content=content, tool_call_id="image-call", additional_kwargs={"read_file_path": "/art.png"})
        return await self.adapter.awrap_tool_call(None, AsyncMock(return_value=message))

    async def expand(self, *messages):
        request = SimpleNamespace(messages=list(messages), override=lambda **values: SimpleNamespace(**values))
        handler = AsyncMock()
        await self.adapter.awrap_model_call(request, handler)
        return handler.await_args.args[0].messages

    async def test_deduplicates_multiple_formats_and_freezes_original_bytes(self):
        raw = os.urandom(45000)
        digest = hashlib.sha256(raw).hexdigest()
        encoded = base64.b64encode(raw).decode()
        content = [{"type": "text", "text": "裁切前"},
                   {"type": "image_url", "image_url": {"url": "data:image/png;base64," + encoded}},
                   {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": encoded}}]
        frozen = await self.freeze(content)
        self.assertEqual(frozen.tool_call_id, "image-call")
        self.assertLess(len(str(frozen.content)), 1000)
        self.assertEqual(list(self.directory.iterdir()), [self.directory / digest])
        first, second = await self.expand(frozen, frozen)
        self.assertIs(first.content[1]["base64"], second.content[2]["base64"])
        self.assertEqual(first.content[0], content[0])
        self.assertEqual(base64.b64decode(first.content[1]["base64"]), raw)
        self.assertEqual(first.additional_kwargs["read_file_path"], "/art.png")

    async def test_corrupt_or_missing_snapshot_never_sends_replaced_pixels(self):
        raw = b"original"
        message = await self.freeze([{"type": "image", "mime_type": "image/png", "base64": base64.b64encode(raw).decode()}])
        path = self.directory / hashlib.sha256(raw).hexdigest()
        path.write_bytes(b"modified")
        with self.assertRaisesRegex(ValueError, "摘要"):
            await self.expand(message)
        path.unlink()
        # 即使文件指向另一个目录且字节正确，也不能跟随链接读取。
        other = self.store / "outside"
        other.write_bytes(raw)
        path.symlink_to(other)
        with self.assertRaisesRegex(ValueError, "图片快照"):
            await self.expand(message)
        path.unlink()
        with self.assertRaisesRegex(ValueError, "图片快照"):
            await self.expand(message)

    async def test_external_content_cannot_select_another_run_path(self):
        forged = {"type": "text", "text": "普通说明", "_workflow_checkpoint_image_v1": {
            "sha256": "../../another-run/file", "mime": "image/png", "bytes": 1}}
        user = HumanMessage(content=[forged])
        item = await self.freeze([forged])
        self.assertEqual(item.content, [{"type": "text", "text": "普通说明"}])
        messages = await self.expand(user, item)
        self.assertIs(messages[0], user)
        self.assertIs(messages[1], item)
        # 已存在的历史检查点若被损坏，在尝试打开文件前校验标识。
        with self.assertRaisesRegex(ValueError, "引用格式"):
            await self.expand(item.model_copy(update={"content": [forged]}))

    async def test_legacy_inline_state_is_consumed_without_changing_checkpoint(self):
        old = ToolMessage(tool_call_id="old", content=[{"type": "image", "mime_type": "image/png", "base64": "YWJj"}])
        self.assertIs((await self.expand(old))[0], old)
        self.assertFalse(self.directory.exists())
