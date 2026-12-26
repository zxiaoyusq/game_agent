"""离线验证 MCP 工具与文件传输共享应用依赖，不串用其他应用的身份或任务。"""

import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, call

import httpx
import httpx2
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from fastmcp.utilities.asgi_transport import StreamingASGITransport, run_asgi_lifespan
from starlette.applications import Starlette
from starlette.routing import Mount

from app.mcp.auth import MCPClient, MCPSettings
from app.mcp.server import create_mcp_app
from app.services.image_jobs import ImageJobs

PUBLIC_URL = "https://testserver/mcp"


def make_app(token: str, jobs: ImageJobs):
    """两个应用使用同名客户端，只有各自的令牌和单图存储不同。"""
    client = MCPClient(client_id="owner", token_sha256=hashlib.sha256(token.encode()).hexdigest(),
                       project_ids=["*"], can_create_projects=True)
    return create_mcp_app(MCPSettings(clients=[client], public_url=PUBLIC_URL), image_jobs=jobs)


class MCPRegistrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_tool_and_download_share_only_own_app_state(self):
        # 后创建的实例不能覆盖先前实例的认证器、链接请求或独立任务表。
        jobs = Mock(spec=ImageJobs)
        first = make_app("first-token", jobs)
        other = make_app("other-token", Mock(spec=ImageJobs))
        self.assertIs(first.state.image_jobs, jobs)
        self.assertIs(first.state.fastmcp_server.auth, first.state.token_verifier)
        self.assertIsNot(first.state.token_verifier, other.state.token_verifier)
        self.assertIsNot(first.state.task_intake, other.state.task_intake)
        self.assertIsNot(first.state.task_intake.pending, other.state.task_intake.pending)

        # 只替换持久化层，工具查询及下载都通过第一套应用的真实 HTTP 入口。
        image = Path(self.enterContext(tempfile.TemporaryDirectory())) / "sample.png"
        image.write_bytes(b"first-image")
        jobs.get.return_value = {"id": "sample", "status": "completed", "project_id": None}
        jobs.file.return_value = (jobs.get.return_value, image)
        app = Starlette(routes=[Mount("/mcp", first)], lifespan=first.lifespan)
        headers = {"Authorization": "Bearer first-token"}
        transport = StreamableHttpTransport(
            PUBLIC_URL + "/", headers=headers,
            httpx_client_factory=lambda **kwargs: httpx2.AsyncClient(transport=StreamingASGITransport(app), **kwargs),
        )
        async with run_asgi_lifespan(app), Client(transport) as mcp, \
                httpx.AsyncClient(transport=httpx.ASGITransport(app)) as web:
            job = (await mcp.call_tool("get_image_job", {"job_id": "sample"})).data
            url = job["download_url"]
            self.assertEqual(url, PUBLIC_URL + "/image-jobs/sample/image")
            denied = await web.get(url, headers={"Authorization": "Bearer other-token"})
            self.assertEqual(denied.status_code, 401)
            downloaded = await web.get(url, headers=headers)
            self.assertEqual(downloaded.status_code, 200)
            self.assertEqual(downloaded.content, b"first-image")
        self.assertEqual(jobs.get.call_args_list, [call("sample", "owner"), call("sample", "owner")])
        jobs.file.assert_called_once_with("sample", "owner")
