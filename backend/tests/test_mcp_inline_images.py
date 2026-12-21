"""通过 MCP 工具响应取回原图，不额外访问文件下载地址。"""

import base64
import hashlib
import unittest
from unittest.mock import AsyncMock, patch

from mcp_types import ImageContent, TextContent

from app.services import art_image
from app.services.workflow import engine, remote
from tests import test_mcp_single_images


class InlineImageTests(unittest.IsolatedAsyncioTestCase):
    # 复用临时作业库、两个权限不同的客户端和真实 PNG，所有图片网关调用均由替身接管。
    asyncSetUp = test_mcp_single_images.SingleImageMCPTests.asyncSetUp
    asyncTearDown = test_mcp_single_images.SingleImageMCPTests.asyncTearDown
    hold_execution = test_mcp_single_images.SingleImageMCPTests.hold_execution
    client = test_mcp_single_images.SingleImageMCPTests.client
    result = test_mcp_single_images.SingleImageMCPTests.result

    def assert_inline_png(self, reply, identifier):
        """直接解码协议图片块，保证客户端拿到的字节和摘要与原图一致。"""
        images = [block for block in reply.content if isinstance(block, ImageContent)]
        self.assertEqual(len(images), 1)
        image = images[0]
        self.assertEqual(image.mime_type, "image/png")
        data = base64.b64decode(image.data, validate=True)
        self.assertEqual(data, self.png)
        self.assertEqual(reply.data["id"], identifier)
        self.assertEqual(reply.data["content_type"], image.mime_type)
        self.assertEqual(reply.data["sha256"], hashlib.sha256(data).hexdigest())
        self.assertNotIn("download_headers", reply.data)
        # 禁止把同一份原图再交给文本上下文，避免大段编码挤占模型输入。
        self.assertNotIn(image.data[:64], str(reply.data))
        for block in reply.content:
            if isinstance(block, TextContent):
                self.assertNotIn(image.data[:64], block.text)

    async def assert_denied(self, client, tool, **arguments):
        reply = await client.call_tool(tool, {"inline_image": True, **arguments}, raise_on_error=False)
        self.assertTrue(reply.is_error)
        self.assertFalse(any(isinstance(block, ImageContent) for block in reply.content))

    async def test_single_image_returns_original_only_to_authorized_owner(self):
        args = {"request_id": "inline-job", "prompt": "选龙界面", "project_id": self.other_project["id"]}
        with patch.object(art_image, "generate", new=AsyncMock(return_value=self.png)) as gateway:
            async with self.client() as client, self.client(self.restricted_token) as other:
                job_id = (await client.call_tool("start_image_job", args)).data["id"]
                self.assertEqual((await self.result(client, job_id))["status"], "completed")
                query = {"job_id": job_id}
                normal = await client.call_tool("get_image_job", query)
                self.assertFalse(any(isinstance(block, ImageContent) for block in normal.content))
                reply = await client.call_tool("get_image_job", {**query, "inline_image": True})
                self.assert_inline_png(reply, job_id)
                self.assertEqual(reply.data["bytes"], len(self.png))
                # 两个客户端均可访问该项目，单图仍然只归提交方。
                await self.assert_denied(other, "get_image_job", **query)
                await self.assert_denied(client, "get_image_job", **query, temporary_download=True)
                with patch.object(remote, "require_project", side_effect=PermissionError("项目授权已撤销")):
                    await self.assert_denied(client, "get_image_job", **query)
                # 降低测试上限以模拟超大文件，不能悄悄压缩或截断原图。
                with patch("app.mcp.downloads.MAX_INLINE_BYTES", len(self.png) - 1):
                    await self.assert_denied(client, "get_image_job", **query)
                path = self.app.state.task_image_jobs.store / f"{job_id}.png"
                path.write_bytes(self.png[:-1] + b"!")
                await self.assert_denied(client, "get_image_job", **query)
            gateway.assert_awaited_once()

    async def test_failed_run_requires_one_authorized_intact_image(self):
        run_id = "failed-preview"
        engine.save("runs", {"id": run_id, "project_id": self.project["id"], "stage": "art", "status": "running",
                             "execution_mode": "standalone", "events": [], "artifacts": [], "attempt": 1})
        engine.publish_generated_preview(run_id, "assets/preview.png", self.png)
        engine.publish_generated_preview(run_id, "report.txt", b"report")
        engine.publish_generated_preview(run_id, "assets/fake.png", b"not a PNG")
        engine.set_status(run_id, "failed")
        preview, report, fake = engine.load("runs", run_id)["artifacts"]
        query = {"run_id": run_id, "artifact_id": preview["id"]}
        # 老协议客户端也应收到原始图片。失败状态不阻止读取已经归档的预览。
        async with self.client(mode="legacy") as client, self.client(self.restricted_token) as other:
            normal = await client.call_tool("query_artifacts", query)
            self.assertFalse(any(isinstance(block, ImageContent) for block in normal.content))
            reply = await client.call_tool("query_artifacts", {**query, "inline_image": True, "generated_images_only": True})
            self.assert_inline_png(reply, preview["id"])
            self.assertEqual(reply.data["size"], len(self.png))
            await self.assert_denied(other, "query_artifacts", **query)
            await self.assert_denied(client, "query_artifacts", run_id=run_id)
            await self.assert_denied(client, "query_artifacts", **query, temporary_download=True)
            # 文本和伪装为 PNG 的文本都不能通过内联取图导出。
            for item in (report, fake):
                await self.assert_denied(client, "query_artifacts", run_id=run_id, artifact_id=item["id"])
            engine.artifact_file(run_id, preview["id"]).write_bytes(self.png[:-1] + b"!")
            await self.assert_denied(client, "query_artifacts", **query)
        self.assertEqual(engine.load("runs", run_id)["status"], "failed")
