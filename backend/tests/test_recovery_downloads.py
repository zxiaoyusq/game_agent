"""真实 HTTP 下载恢复基线。只在临时目录构建回执，禁用生产模型和原始游戏。"""

import asyncio
import hashlib
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI

from app.api.routes.workflow import router
from app.services.workflow import engine, project_imports, task_intake
from tests import test_mcp
from tests.game_task_helpers import submit_and_wait
from tests.test_project_imports import archive_bytes, chunks


class RecoveryDownloadTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def packages(self, owner):
        runtime = archive_bytes({"index.html": "依赖平台的运行包"})
        editable = archive_bytes({"index.html": "待接入", "game.lua": "return {}"})
        raw = await project_imports.upload_project(self.root, owner, "runtime.zip", "raw", chunks(runtime))
        source = await project_imports.upload_project(self.root, owner, "editable.zip", "edit", chunks(editable))
        recovery = {"runtime_upload_id": raw["upload_id"], "runtime_sha256": raw["sha256"]}
        pending = {"status": "awaiting_source", "started": False, "recovery": recovery, "message": "正在等待工程"}
        # 白名单客户端也能读取该项目详情，验证其无法代领提交者的两个归档。
        project = self.other_project
        project["submission"] = {"scope": owner, "request_id": "recover", "sha256": "0" * 64}
        project["source_import"] = {
            "upload_id": source["upload_id"], "sha256": source["sha256"],
            "engine": "static-web", "engine_profile": {"source_engine": "native-web"},
            "origin": {"recovery": {**recovery, "package_sha256": source["sha256"]}},
        }
        engine.save("projects", project)
        return pending, project, {"runtime_package": runtime, "editable_package": editable}

    def verify_attachment(self, response, data, package):
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, data)
        self.assertEqual(hashlib.sha256(response.content).hexdigest(), package["sha256"])
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        self.assertTrue(response.headers["content-disposition"].startswith("attachment"))

    async def test_mcp_pending_then_project_downloads_and_restricted_reader(self):
        pending, project, expected = await self.packages("mcp:admin")
        args = dict(name="测试项目", prompt="取包待确认", request_id="recover", prepare_only=True,
                    source_url="https://poki.com/zh/g/test")
        headers = {"Authorization": "Bearer " + self.token}
        async with self.client() as client:
            with patch.object(engine, "create_project", side_effect=[pending, project]):
                first = await submit_and_wait(self, client, **args)
                polled = await self.call(client, "get_task", task_id=first["task_id"])
                self.assertEqual(polled["runtime_package"], first["runtime_package"])
                created = await submit_and_wait(self, client, **args)
                self.assertEqual(created["task_id"], first["task_id"])
                self.assertEqual(created["project_id"], project["id"])
            current = await self.call(client, "get_project", project_id=project["id"])
            self.assertEqual(first["runtime_package"], current["runtime_package"])
            self.assertNotIn("editable_package", first)
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool("get_task", {"task_id": first["task_id"]}, raise_on_error=False)
            self.assertTrue(denied.is_error)
            restricted = await self.call(client, "get_project", project_id=project["id"])
            self.assertNotIn("runtime_package", restricted)
            self.assertNotIn("editable_package", restricted)
            self.assertNotIn("upload_id", restricted["source_import"])
            self.assertNotIn("runtime_upload_id", restricted["source_import"]["origin"]["recovery"])

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)) as http:
            # 即使原工作区已过滤掉私密配置，原始归档仍含这些字节，不能完整下载。
            skipped = await project_imports.upload_project(
                self.root, "mcp:admin", "private.zip", "private",
                chunks(archive_bytes({"index.html": "测试", ".env": "敏感配置"})))
            url = current["runtime_package"]["download_url"].replace(
                current["runtime_package"]["upload_id"], skipped["upload_id"])
            self.assertEqual((await http.get(url, headers=headers)).status_code, 403)
            for key, data in expected.items():
                package = current[key]
                url = package["download_url"]
                self.verify_attachment(await http.get(url, headers=headers), data, package)
                self.assertEqual((await http.get(url)).status_code, 401)
                denied = await http.get(url, headers={"Authorization": "Bearer " + self.restricted_token})
                self.assertEqual(denied.status_code, 403)
                # 另一个拥有项目创建权的身份，也不能根据已知标识下载其他人的 ZIP。
                foreign = await project_imports.upload_project(self.root, "mcp:other", "other.zip", key, chunks(data))
                foreign_url = url.replace(package["upload_id"], foreign["upload_id"])
                self.assertEqual((await http.get(foreign_url, headers=headers)).status_code, 403)

                path = project_imports.storage(self.root) / package["upload_id"] / "source.zip"
                path.write_bytes(b"tampered")
                self.assertEqual((await http.get(url, headers=headers)).status_code, 409)
                path.unlink()
                self.assertEqual((await http.get(url, headers=headers)).status_code, 404)

    async def test_web_downloads_use_only_the_web_identity(self):
        pending, project, expected = await self.packages("web:alice")
        app = FastAPI()
        app.include_router(router, prefix="/api")
        app.state.task_intake = task_intake.TaskIntake()
        self.addAsyncCleanup(app.state.task_intake.shutdown)

        @app.middleware("http")
        async def identify(request, next_handler):
            request.state.user = {"username": request.headers.get("x-test-user", "alice")}
            return await next_handler(request)

        base = "/api/workflow/projects"
        other = {"x-test-user": "bob"}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
            with patch.object(engine, "create_project", return_value=pending):
                first = await http.post("/api/workflow/tasks", json=dict(request_id="source-web", prompt="仅取包",
                                        prepare_only=True, source_url="https://poki.com/g/test"))
                self.assertEqual(first.status_code, 202)
                task = first.json()
                async with asyncio.timeout(8):
                    while task["status"] in {"queued", "running"}:
                        await asyncio.sleep(.02)
                        task = (await http.get("/api/workflow/tasks/" + task["task_id"])).json()
            view = (await http.get(base + "/" + project["id"])).json()
            self.assertEqual(task["runtime_package"], view["runtime_package"])
            restricted = (await http.get(base + "/" + project["id"], headers=other)).json()
            for key, data in expected.items():
                self.assertNotIn(key, restricted)
                package = view[key]
                url = package["download_url"]
                self.verify_attachment(await http.get(url), data, package)
                self.assertEqual((await http.get(url, headers=other)).status_code, 403)
                mcp = await project_imports.upload_project(self.root, "mcp:alice", "other.zip", key, chunks(data))
                forbidden = url.replace(package["upload_id"], mcp["upload_id"])
                self.assertEqual((await http.get(forbidden)).status_code, 403)
