"""单图入口走真实 MCP 握手、工具分派及认证下载，只有计费图片网关使用替身。"""

import asyncio
import base64
import hashlib
import io
import json
import unittest
from unittest.mock import AsyncMock, patch
from urllib.parse import urlsplit

import httpx
from PIL import Image
from pydantic import ValidationError

from app.services import art_image
from app.services.workflow import engine
from app.services.workflow.production_tools import create_production_tools
from tests import test_mcp


class SingleImageMCPTests(unittest.IsolatedAsyncioTestCase):
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client

    async def asyncSetUp(self):
        await test_mcp.MCPTests.asyncSetUp(self)
        self.stack.enter_context(patch.multiple(art_image, IMAGE_PROVIDER="openai",
            IMAGE_API_BASE_URL="https://image.invalid/v1", IMAGE_API_KEY="image-fixture",
            IMAGE_MODEL="gpt-image-2.6-flare", IMAGE_AVAILABLE_MODELS=("gpt-image-2.5-flare", "gpt-image-2")))
        self.web = await self.stack.enter_async_context(httpx.AsyncClient(
            transport=httpx.ASGITransport(self.app), base_url="https://testserver"))
        self.headers = {"Authorization": f"Bearer {self.token}"}
        self.limited = {"Authorization": f"Bearer {self.restricted_token}"}
        buffer = io.BytesIO()
        Image.new("RGB", (1024, 1024), "teal").save(buffer, format="PNG")
        self.png = buffer.getvalue()

    async def result(self, client, job_id):
        """在有限时间内查询同一个作业，绝不重新提交图片请求。"""
        async with asyncio.timeout(5):
            while True:
                item = (await client.call_tool("get_image_job", {"job_id": job_id})).data
                if item["status"] not in {"queued", "running"}:
                    return item
                await asyncio.sleep(0.01)

    async def test_async_idempotent_tool_and_owner_only_download(self):
        entered, release = asyncio.Event(), asyncio.Event()
        async def generate(**options):
            entered.set()
            await release.wait()
            return self.png
        upstream = self.stack.enter_context(patch.object(art_image, "generate", side_effect=generate))
        text_model = self.stack.enter_context(patch("app.services.workflow.model_runtime.create_api_model",
                                                    side_effect=AssertionError("单图不应启动文本模型")))
        args = {"request_id": "single-1", "prompt": "生成一枚宝石", "model": "gpt-image-2.5-flare",
                "project_id": self.other_project["id"]}
        async with self.client() as client:
            tools = {t.name: t for t in await client.list_tools()}
            schema = tools["start_image_job"].input_schema["properties"]
            self.assertEqual(set(schema["size"]["enum"]), art_image.ALLOWED_SIZES)
            self.assertEqual(set(schema["quality"]["enum"]), art_image.ALLOWED_QUALITIES)
            self.assertTrue(tools["get_image_job"].annotations.read_only_hint)
            first = (await client.call_tool("start_image_job", args)).data
            job_id = first["id"]
            self.assertIn(first["status"], {"queued", "running"})
            self.assertNotIn("download_url", first)
            await asyncio.wait_for(entered.wait(), 3)
        # 断开上一个 MCP 会话，跨连接重复提交不再计费。
        async with self.client() as client, self.client(self.restricted_token) as other:
            self.assertEqual((await client.call_tool("start_image_job", args)).data["id"], job_id)
            self.assertTrue((await client.call_tool("start_image_job", {**args, "prompt": "不同需求"},
                                                   raise_on_error=False)).is_error)
            path = f"/mcp/image-jobs/{job_id}/image"
            self.assertEqual((await self.web.get(path)).status_code, 401)
            # 两个身份都被授权访问此项目，但不能互相读取对方的单图作业。
            self.assertTrue((await other.call_tool("get_image_job", {"job_id": job_id}, raise_on_error=False)).is_error)
            self.assertIn((await self.web.get(path, headers=self.limited)).status_code, (403, 404))
            self.assertNotEqual((await self.web.get(path, headers=self.headers)).status_code, 200)
            release.set()
            completed = await self.result(client, job_id)
            self.assertEqual(completed["status"], "completed", completed)
            self.assertEqual(urlsplit(completed["download_url"]).path, path)
            response = await self.web.get(path, headers=self.headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["content-type"], "image/png")
            self.assertEqual(response.headers["cache-control"], "no-store")
            self.assertEqual(hashlib.sha256(response.content).hexdigest(), completed["sha256"])
            self.assertNotIn("download_headers", completed)
            ticket = (await client.call_tool("get_image_job", {"job_id": job_id, "temporary_download": True})).data
            self.assertEqual((await self.web.get(path, headers=ticket["download_headers"])).content, self.png)
            self.assertTrue((await other.call_tool("get_image_job", {"job_id": job_id, "temporary_download": True},
                                                   raise_on_error=False)).is_error)
            with Image.open(io.BytesIO(response.content)) as image:
                image.load()
                self.assertEqual((image.format, image.size), ("PNG", (1024, 1024)))
            with patch("app.services.workflow.remote.require_project", side_effect=PermissionError("授权已撤销")):
                self.assertEqual((await self.web.get(path, headers=ticket["download_headers"])).status_code, 403)
                self.assertTrue((await client.call_tool("get_image_job", {"job_id": job_id}, raise_on_error=False)).is_error)
                self.assertEqual((await self.web.get(path, headers=self.headers)).status_code, 403)
        upstream.assert_awaited_once()
        self.assertEqual(upstream.await_args.kwargs["model"], args["model"])
        text_model.assert_not_called()
        self.assertEqual(engine.project_runs(self.other_project["id"]), [])

    async def test_upload_references_and_validate_before_dispatch(self):
        edit = self.stack.enter_context(patch.object(art_image, "edit", new=AsyncMock(return_value=self.png)))
        generate = self.stack.enter_context(patch.object(art_image, "generate", new=AsyncMock(return_value=self.png)))
        uploaded = await self.web.post("/mcp/references/upload", params={"filename": "gem.png", "request_id": "ref-1"},
                                       content=self.png, headers=self.headers)
        self.assertEqual(uploaded.status_code, 200, uploaded.text)
        args = {"request_id": "edit-1", "prompt": "换成蓝色", "reference_paths": [uploaded.json()["reference_path"]]}
        async with self.client() as client, self.client(self.restricted_token) as other:
            self.assertTrue((await client.call_tool("start_image_job", {**args, "size": "1536x768"},
                                                   raise_on_error=False)).is_error)
            self.assertTrue((await other.call_tool("start_image_job", args, raise_on_error=False)).is_error)
            self.assertTrue((await other.call_tool("start_image_job", {**args, "project_id": self.project["id"]},
                                                  raise_on_error=False)).is_error)
            edit.assert_not_awaited()
            # 有建项目权限时不要求先建项目，参考图按上传回执直接用于编辑。
            created = (await client.call_tool("start_image_job", args)).data
            result = await self.result(client, created["id"])
            self.assertEqual(result["status"], "completed", result)
            self.assertEqual(result["model"], "gpt-image-2.6-flare")
        generate.assert_not_awaited()
        edit.assert_awaited_once()
        self.assertEqual(edit.await_args.kwargs["model"], result["model"])
        self.assertEqual(edit.await_args.kwargs["references"][0].data, self.png)

    async def test_workflow_tool_rejects_bad_size_before_recording_an_image_attempt(self):
        events = []
        tools = create_production_tools(self.root, {"stage": "art"}, lambda *item: events.append(item))
        image_tool = next(tool for tool in tools if tool.name == "generate_art_image")
        schema = image_tool.get_input_schema().model_json_schema()["properties"]
        self.assertEqual(set(schema["size"]["enum"]), art_image.ALLOWED_SIZES)
        self.assertEqual(set(schema["quality"]["enum"]), art_image.ALLOWED_QUALITIES)
        with patch.object(art_image, "generate", new=AsyncMock()) as gateway, self.assertRaises(ValidationError):
            await image_tool.ainvoke({"prompt": "测试", "destination": "public/assets/icon.png", "size": "1536x768"})
        gateway.assert_not_awaited()
        self.assertEqual(events, [])

    async def test_standard_image_gateway_response_reaches_authenticated_download(self):
        """仅替换上游网络传输，经过正式图片客户端的建参、响应解码、作业发布和 MCP 下载。"""
        requests = []
        real_client = httpx.AsyncClient
        def gateway(request):
            self.assertEqual((request.method, request.url.host, request.url.path),
                             ("POST", "image.invalid", "/v1/images/generations"))
            requests.append(request)
            return httpx.Response(200, json={"data": [{"b64_json": base64.b64encode(self.png).decode("ascii")}]})
        def fixture_client(**options):
            return real_client(transport=httpx.MockTransport(gateway), **options)
        async with self.client() as client:
            args = {"request_id": "png-wire", "prompt": "正方形方块"}
            with patch.object(art_image.httpx, "AsyncClient", side_effect=fixture_client):
                receipt = (await client.call_tool("start_image_job", args)).data
                completed = await self.result(client, receipt["id"])
                # 网关切换默认值后，原请求重试仍返回首次受理的作业，避免重复计费。
                with patch.object(art_image, "IMAGE_MODEL", "gpt-image-2"):
                    replay = (await client.call_tool("start_image_job", args)).data
            self.assertEqual(receipt["model"], "gpt-image-2.6-flare")
            self.assertEqual(completed["model"], receipt["model"])
            self.assertEqual((replay["id"], replay["model"]), (receipt["id"], receipt["model"]))
            self.assertEqual(completed["status"], "completed", completed)
            downloaded = await self.web.get(urlsplit(completed["download_url"]).path, headers=self.headers)
            self.assertEqual(downloaded.content, self.png)
        self.assertEqual(len(requests), 1)
        self.assertEqual(json.loads(requests[0].content)["model"], receipt["model"])
