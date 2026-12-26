"""通过真实 HTTP MCP 协议验证授权、任务交接和产物；模型执行仅在测试中隔离。"""

import asyncio
import hashlib
import json
import os
import shlex
import socket
import tempfile
import unittest
from contextlib import AsyncExitStack
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import httpx2
import uvicorn
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from fastmcp.utilities.asgi_transport import StreamingASGITransport, run_asgi_lifespan
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from tests import application
from tests.game_task_helpers import submit_and_wait, wait_for_dispatch
from app import lifespan
from app.mcp.auth import MCPSettings, load_settings
from app.mcp.configure import add_client
from app.services import knowledge, production_library
from app.services.workflow import engine
from app.services.workflow.codex_model import CodexChatModel


class MCPTests(unittest.IsolatedAsyncioTestCase):
    """客户端经主应用路由和认证调用工具，不绕过 HTTP 中间件直接调用 Python 函数。"""

    async def asyncSetUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.stack = AsyncExitStack()
        await self.stack.__aenter__()
        for target, name, value in (
            (engine, "ROOT", self.root), (engine, "STORE", self.root / "state"),
            (engine, "KNOWLEDGE_DIR", self.root / "knowledge"),
            (knowledge, "KNOWLEDGE_DIR", self.root / "knowledge"),
        ):
            self.stack.enter_context(patch.object(target, name, value))
        self.stack.enter_context(patch.object(lifespan, "import_skill_library", return_value={}))
        self.stack.enter_context(patch.object(lifespan, "import_production_library", return_value={}))
        # 真实导入小型品类和框架资料；不会导入公司的大型 Skill 附件。
        production_library.import_production_library()
        self.project = engine.create_project("授权项目", "", "games/demo", [])
        self.other_project = engine.create_project("其他项目", "", "games/other", [])
        self.token = "mcp-test-token-only-01234567890123456789"
        self.restricted_token = "restricted-test-token-01234567890123456789"
        self.config = self.root / "clients.json"
        self.config.write_text(json.dumps({
            "public_url": "http://127.0.0.1:8003/mcp",
            "clients": [
                {"client_id": "admin", "token_sha256": hashlib.sha256(self.token.encode()).hexdigest(),
                 "project_ids": ["*"], "can_create_projects": True},
                {"client_id": "limited", "token_sha256": hashlib.sha256(self.restricted_token.encode()).hexdigest(),
                 "project_ids": [self.other_project["id"]]},
            ],
        }), encoding="utf-8")
        self.stack.enter_context(patch.dict(os.environ, {"GAME_MCP_CONFIG": str(self.config)}))
        # 运维记录独立于被比较的游戏工作区，测试结束后一并清理。
        monitor_dir = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.app = application.create_app(mcp_activity_path=monitor_dir / "activity.sqlite3")
        await self.stack.enter_async_context(run_asgi_lifespan(self.app))
        self.real_execute = engine.execute_run
        self.stack.enter_context(patch.object(engine, "execute_run", self.hold_execution))

    async def asyncTearDown(self):
        # 生命周期先关闭会话和后台任务，再撤销路径替换，避免误触真实工程状态。
        await self.stack.aclose()
        engine.WORKERS.clear()
        self.temporary.cleanup()

    async def hold_execution(self, *args, **kwargs):
        """隔离付费模型调用；任务创建、状态、取消和产物操作均走真实服务代码。"""
        await asyncio.Event().wait()

    def client(self, token=None, *, mode="auto"):
        """使用 FastMCP 提供的流式 ASGI 传输执行完整握手和 HTTP 工具请求。"""
        def http_client_factory(**kwargs):
            return httpx2.AsyncClient(transport=StreamingASGITransport(self.app), **kwargs)

        return Client(StreamableHttpTransport(
            "http://testserver/mcp/", headers={"Authorization": f"Bearer {token or self.token}"},
            httpx_client_factory=http_client_factory,
        ), mode=mode)

    async def call(self, client, tool_name, **arguments):
        result = await client.call_tool(tool_name, arguments)
        return result.data

    async def start(self, client, request_id="run-1"):
        result = await submit_and_wait(self, client, project_id=self.project["id"], target="prototype",
                                       prompt="只提供一份简短策划报告", request_id=request_id,
                                       model_provider="codex-login")
        self.assertIn("run_id", result, result)
        return await self.call(client, "get_run", run_id=result["run_id"])

    def skill_fixture(self):
        """只创建两个小型入口，验证真实目录发现与冻结，不依赖公司资料或模型。"""
        paths = ["casual-game-production/SKILL.md", "cocos-game-production/SKILL.md"]
        for path in paths:
            target = self.root / "knowledge" / "skill" / "docs" / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(
                f"---\nname: {target.parent.name}\ndescription: 测试阶段所需的真实技能正文\n"
                'metadata:\n  version: "1.0.0"\n---\n\n# 阶段规范\n\n实际读取本次冻结输入，并记录产物与验证结果。',
                encoding="utf-8",
            )
        return paths

    def routing_project(self, workspace="games/routing", framework="cocos-web"):
        return engine.create_project("技能路由项目", "按选定框架制作分类整理游戏", workspace, [],
                                     genre_id="sorting", framework_id=framework)

    async def test_tool_discovery_submission_retry_and_reconnection(self):
        async with self.client() as client:
            tools = {item.name: item for item in await client.list_tools()}
            self.assertEqual(set(tools), {
                "get_capabilities", "query_catalog", "submit_task", "get_task", "get_project", "list_projects",
                "get_run", "get_upload_info", "inspect_project_import", "get_image_job", "start_image_job",
                "apply_unity_web_replacements", "resume_task", "cancel_task", "publish_project",
                "query_artifacts", "answer_questions",
            })
            self.assertSetEqual(set(tools["submit_task"].input_schema["required"]), {"prompt", "request_id"})
            self.assertTrue(tools["get_task"].annotations.read_only_hint)
            self.assertNotIn("execution_mode", tools["submit_task"].input_schema["properties"])
            first = await self.start(client)
        async with self.client() as client:
            self.assertEqual(first["id"], (await self.start(client))["id"])
            conflict = await client.call_tool("submit_task", {"prompt": "改换任务", "request_id": "run-1"},
                                              raise_on_error=False)
            self.assertTrue(conflict.is_error)

    async def test_project_creation_is_idempotent_and_requires_permission(self):
        arguments = dict(request_id="project-1", name="远程项目", prepare_only=True, prompt="")
        classify = self.enterContext(patch("app.services.workflow.task_routing.classify_task"))
        async with self.client() as client:
            first = await wait_for_dispatch(self, client, await self.call(client, "submit_task", **arguments))
            self.assertFalse(first["started"])
            self.assertEqual(first["phase"], "prepared")
            again = await self.call(client, "submit_task", **arguments)
            self.assertEqual(first["project_id"], again["project_id"])
            classify.assert_not_called()
        async with self.client(self.restricted_token) as client:
            for tool, params in [("submit_task", arguments), ("get_task", {"task_id": first["task_id"]})]:
                result = await client.call_tool(tool, params, raise_on_error=False)
                self.assertTrue(result.is_error)

    async def test_cancel_during_route_rejects_late_dispatch(self):
        """理解请求前就已有任务编号，取消后即使收到模型回复也不能启动运行。"""
        started, release = asyncio.Event(), asyncio.Event()

        async def slow(*args):
            started.set()
            await release.wait()
            return {"target": "code", "reason": "制作游戏"}

        with patch("app.services.workflow.task_routing.classify_task", side_effect=slow):
            async with self.client() as client:
                task = await self.call(client, "submit_task", project_id=self.project["id"],
                                       request_id="slow", prompt="制作游戏")
                await asyncio.wait_for(started.wait(), 5)
                result = await self.call(client, "cancel_task", target=task["control_target"], request_id="stop")
                release.set()
                self.assertEqual(result["status"], "cancelled")
                await asyncio.gather(*self.app.state.task_intake.pending.values(), return_exceptions=True)
                self.assertFalse(engine.project_runs(self.project["id"]))

    async def test_route_and_declared_constraints_cross_the_same_boundary(self):
        """只用上传图的换皮和关卡组合保留原话，未授权发布与生图。"""
        async with self.client() as client:
            prompt = "改主角，加关卡。只用现有素材，不生图，不测试。"
            item = await submit_and_wait(self, client, request_id="compound", project_id=self.project["id"],
                                         prompt=prompt, intent={"goals": ["改主角", "加关卡"],
                                                               "image_generation": False, "verification": "none"})
            run = engine.load("runs", item["run_id"])
            self.assertEqual((run["prompt"], run["stage"], run["verification"]), (prompt, "code", "none"))
            self.assertFalse(run["task_route"]["image_generation"])
            self.assertFalse(run["auto_publish"])
            self.assertEqual(item["goals"], ["改主角", "加关卡"])
            self.assertEqual(run["provider"], "api-key")
            self.assertEqual(run["image_budget"], 20)

    async def test_catalog_search_pagination_and_kind_specific_arguments(self):
        """统一入口先筛选再分页，特殊参数只对相应的目录和上传类别生效。"""
        paths = self.skill_fixture()
        async with self.client() as client:
            templates = await self.call(client, "query_catalog", kind="templates", query="LUDO")
            self.assertIn("ludo-classic", [item["id"] for item in templates["items"]])
            self.assertNotEqual(templates["total"], (await self.call(client, "query_catalog", kind="templates"))["total"])
            arguments = {"kind": "skills", "query": "GAME-PRODUCTION", "limit": 1}
            first = await self.call(client, "query_catalog", **arguments)
            self.assertEqual(first["total"], 2)
            self.assertTrue(first["has_more"])
            second = await self.call(client, "query_catalog", **arguments, offset=first["next_offset"])
            self.assertFalse(second["has_more"])
            skills = first["items"] + second["items"]
            self.assertCountEqual([item["path"] for item in skills], paths)
            for item in skills:
                self.assertRegex(item["sha256"], "^[0-9a-f]{64}$")
            detail = await self.call(client, "query_catalog", kind="templates", id="web-game")
            for paging in ({"offset": 1}, {"limit": 1}, {"query": "  ", "offset": 300, "limit": 50}):
                with self.subTest(paging=paging):
                    self.assertEqual(await self.call(client, "query_catalog", kind="templates", id="web-game", **paging), detail)
            for args in (
                {"kind": "skills", "id": "web-game"}, {"kind": "references", "id": "web-game"},
                {"kind": "templates", "id": "web-game", "query": "棋盘"},
                {"kind": "templates", "id": "web-game", "offset": -1},
                {"kind": "templates", "id": "web-game", "limit": 51},
            ):
                rejected = await client.call_tool("query_catalog", args, raise_on_error=False)
                self.assertTrue(rejected.is_error, args)
            rejected = await client.call_tool("get_upload_info", {"kind": "reference", "sha256": "0" * 64},
                                              raise_on_error=False)
            self.assertTrue(rejected.is_error)

    async def test_public_catalog_resources_match_tool_results_for_restricted_client(self):
        """仅有单个项目读取权的调用方也可从资源或工具取得相同的公共目录。"""
        self.skill_fixture()
        async with self.client(self.restricted_token) as client:
            resources = await client.list_resources()
            self.assertEqual({str(item.uri) for item in resources},
                             {"game://guide/client", "game://catalog/templates", "game://catalog/skills"})
            resource_templates = await client.list_resource_templates()
            self.assertIn("game://catalog/templates/{template_id}", [item.uri_template for item in resource_templates])
            for kind in ("templates", "skills"):
                content, = await client.read_resource(f"game://catalog/{kind}")
                page = await self.call(client, "query_catalog", kind=kind)
                self.assertEqual(json.loads(content.text), page)
            detail, = await client.read_resource("game://catalog/templates/web-game")
            template = await self.call(client, "query_catalog", kind="templates", id="web-game")
            self.assertEqual(json.loads(detail.text), template)

    async def test_client_guide_is_discoverable_and_readable_with_restricted_token(self):
        async with self.client(self.restricted_token) as client:
            result = await self.call(client, "query_catalog", kind="guide")
            self.assertIn("submit_task", str(result))
            self.assertIn("get_task", str(result))

    async def test_authenticated_reference_upload_and_client_scoping(self):
        """二进制上传走同一 Bearer 和项目创建权限；超过普通 MCP 消息大小的文件也能提交。"""
        async with self.client() as client:
            info = await self.call(client, "get_upload_info", kind="reference")
        url = info["url"]
        self.assertEqual(url, "http://127.0.0.1:8003/mcp/references/upload")
        self.assertEqual(info["receipt_field"], "reference_path")
        self.assertEqual(info["max_client_bytes"], 10 * 1024**3)
        self.assertIn(".png", info["allowed_suffixes"])
        parameters = {"filename": "美术需求.md", "request_id": "reference-1"}
        content = ("真实设计输入\n" * 30000).encode()
        headers = {"Authorization": f"Bearer {self.token}", "Content-Type": "application/octet-stream"}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://testserver") as http:
            self.assertEqual((await http.post(url, params=parameters, content=content)).status_code, 401)
            limited = await http.post(url, params=parameters, content=content,
                                      headers={"Authorization": f"Bearer {self.restricted_token}"})
            self.assertEqual(limited.status_code, 403)
            first = await http.post(url, params=parameters, content=content, headers=headers)
            self.assertEqual(first.status_code, 200, first.text)
            repeated = await http.post(url, params=parameters, content=content, headers=headers)
            self.assertEqual(repeated.json(), first.json())
            conflict = await http.post(url, params=parameters, content=b"changed", headers=headers)
            self.assertEqual(conflict.status_code, 409)
            oversized = await http.post(url, params=parameters, content=b"test",
                                        headers={**headers, "Content-Length": str(65 * 1024 * 1024)})
            self.assertEqual(oversized.status_code, 413)
        uploaded = first.json()
        async with self.client() as client:
            references = await self.call(client, "query_catalog", kind="references", query="美术需求")
            self.assertEqual(references["items"][0]["reference_path"], uploaded["reference_path"])
            created = await submit_and_wait(self, client, request_id="uploaded-project", prompt="", prepare_only=True,
                                      references=[uploaded["reference_path"]], framework_id="canvas-web")
            created = await self.call(client, "get_project", project_id=created["project_id"])
            self.assertEqual(created["references"], [uploaded["reference_path"]])
        async with self.client(self.restricted_token) as client:
            references = await self.call(client, "query_catalog", kind="references", query="美术需求")
            self.assertEqual(references["items"], [])
            denied = await client.call_tool("get_upload_info", {"kind": "reference"}, raise_on_error=False)
            self.assertTrue(denied.is_error)

    async def test_capabilities_report_server_credentials_without_leaks(self):
        async with self.client() as client:
            caps = await self.call(client, "get_capabilities")
            self.assertEqual(caps["tasks"]["tool"], "submit_task")
            self.assertEqual(caps["tasks"]["query"], "get_task")
            self.assertFalse(caps["tasks"]["execution"]["auto_publish"])
            self.assertEqual(caps["default_model_selection"]["model_provider"], "api-key")
            self.assertNotIn(self.token, str(caps))
            self.assertTrue(caps["workflow_features"]["temporary_upload"])
            self.assertTrue(caps["workflow_features"]["temporary_download"])

    async def test_project_permissions_cover_every_run_and_artifact_operation(self):
        async with self.client() as client:
            run = await self.start(client)
        async with self.client(self.restricted_token) as client:
            operations = [
                ("get_project", {"project_id": self.project["id"]}),
                ("submit_task", {"project_id": self.project["id"], "prompt": "设计", "request_id": "unauthorized"}),
                ("get_run", {"run_id": run["id"]}),
                ("get_run", {"run_id": run["id"], "after_event": 0}),
                ("cancel_task", {"target": run["control_target"], "request_id": "unauthorized"}),
                ("resume_task", {"target": run["control_target"], "request_id": "unauthorized"}),
                ("query_artifacts", {"run_id": run["id"]}),
                ("query_artifacts", {"run_id": run["id"], "artifact_id": "unknown"}),
            ]
            for name, arguments in operations:
                with self.subTest(tool=name):
                    result = await client.call_tool(name, arguments, raise_on_error=False)
                    self.assertTrue(result.is_error)
                    self.assertIn("无权", result.content[0].text)
        self.assertEqual(engine.load("runs", run["id"])["status"], "queued")

    async def test_cancellation_resume_retry_and_durable_submission(self):
        async with self.client() as client:
            run = await self.start(client)
            cancel = {"target": run["control_target"], "request_id": "cancel-1"}
            cancelled = await self.call(client, "cancel_task", **cancel)
            self.assertEqual(cancelled["status"], "cancelled")
            again = await self.call(client, "cancel_task", **cancel)
            self.assertFalse(cancelled["replayed"])
            self.assertEqual(again, {**cancelled, "replayed": True})
            resume = {"target": cancelled["control_target"], "request_id": "resume-1"}
            resumed = await self.call(client, "resume_task", **resume)
            duplicate = await self.call(client, "resume_task", **resume)
            self.assertEqual(resumed["attempt"], 2)
            self.assertFalse(resumed["replayed"])
            self.assertEqual(duplicate, {**resumed, "replayed": True})
            await engine.shutdown_workers()
            engine.WORKERS.clear()
            engine.recover_interrupted_runs()
            replay = await self.start(client)
            self.assertEqual(replay["id"], run["id"])
            self.assertEqual(replay["status"], "interrupted")
            self.assertEqual(engine.WORKERS, {})
            # 原恢复请求只返回已中断状态；真正恢复需要新的操作标识。
            same_resume = await self.call(client, "resume_task", **resume)
            self.assertEqual(same_resume["status"], "interrupted")
            next_resume = await self.call(client, "resume_task", target=same_resume["control_target"], request_id="resume-2")
            self.assertEqual(next_resume["attempt"], 3)

    async def test_bounded_events_and_input_validation(self):
        async with self.client() as client:
            run = await self.start(client)
            for index in range(3):
                engine.event(run["id"], "test", "进度" * 1000, {"private_context": "不应返回完整上下文"})
            cursor, events = 0, []
            while True:
                page = await self.call(client, "get_run", run_id=run["id"], after_event=cursor, event_limit=2)
                self.assertLessEqual(len(page["events"]), 2)
                self.assertGreater(page["next_event_cursor"], cursor)
                cursor = page["next_event_cursor"]
                events.extend(page["events"])
                if not page["has_more_events"]:
                    break
            expected = engine.load("runs", run["id"])["events"]
            self.assertEqual([item["seq"] for item in events], [item["seq"] for item in expected])
            self.assertTrue(all(len(item["message"]) <= 1000 and "data" not in item for item in events))
            for arguments in ({"run_id": run["id"], "after_event": 0, "event_limit": 51}, {"run_id": "../../private"}):
                result = await client.call_tool("get_run", arguments, raise_on_error=False)
                self.assertTrue(result.is_error)

    async def test_manual_and_excluded_skills_persist_at_submission(self):
        async with self.client() as client:
            task = await submit_and_wait(self, client, target="prototype", project_id=self.project["id"],
                                         request_id="manual", prompt="只写需求", skill_mode="manual", skill_paths=[])
            self.assertEqual(engine.load("runs", task["run_id"])["skill_paths"], [])

    async def test_artifact_read_download_auth_and_integrity(self):
        async with self.client() as client:
            run = await self.start(client)
            await self.call(client, "cancel_task", target=run["control_target"], request_id="stop-archive-fixture")
            workspace = engine.resolve_workspace(self.project["workspace"])
            report = workspace / "workflow" / "prototype.md"
            report.parent.mkdir(parents=True)
            report.write_text("# 测试报告\n\n" + "中文产物" * 20, encoding="utf-8")
            artifacts = engine.collect_artifacts(run["id"], workspace, {})
            engine.set_status(run["id"], "awaiting_confirmation", artifacts=artifacts)
            artifact = artifacts[0]
            result = await self.call(client, "query_artifacts", run_id=run["id"], artifact_id=artifact["id"], text_limit=9)
            following = await self.call(client, "query_artifacts", run_id=run["id"], artifact_id=artifact["id"],
                                        text_offset=result["next_text_offset"])
            self.assertEqual(result["text"] + following["text"], report.read_text(encoding="utf-8"))
            self.assertNotIn("/api/", result["download_url"])
            self.assertFalse((await self.call(client, "get_run", run_id=run["id"]))["requires_confirmation"])
            url = f"/mcp/artifacts/{run['id']}/{artifact['id']}"
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://testserver") as http:
                self.assertEqual((await http.get(url)).status_code, 401)
                self.assertEqual((await http.get(url, headers={"Authorization": f"Bearer {self.restricted_token}"})).status_code, 403)
                download = await http.get(url, headers={"Authorization": f"Bearer {self.token}"})
                self.assertEqual(download.status_code, 200)
                self.assertEqual(download.content, report.read_bytes())
                self.assertTrue(download.headers["content-disposition"].startswith("attachment"))
                engine.artifact_file(run["id"], artifact["id"]).write_text("篡改", encoding="utf-8")
                self.assertEqual((await http.get(url, headers={"Authorization": f"Bearer {self.token}"})).status_code, 409)
            invalid = await client.call_tool("query_artifacts", {"run_id": run["id"], "artifact_id": artifact["id"]}, raise_on_error=False)
            self.assertTrue(invalid.is_error)

    async def test_missing_invalid_tokens_and_disabled_configuration(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://testserver") as http:
            for headers in ({}, {"Authorization": "Bearer invalid"}):
                for method, params in (
                    ("tools/list", {}),
                    ("tools/call", {"name": "query_catalog", "arguments": {"kind": "guide"}}),
                    ("resources/read", {"uri": "game://guide/client"}),
                ):
                    payload = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
                    response = await http.post("/mcp/", headers=headers, json=payload)
                    self.assertEqual(response.status_code, 401)
        with patch.dict(os.environ, {"GAME_MCP_CONFIG": ""}):
            disabled = application.create_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=disabled), base_url="http://testserver") as http:
            self.assertEqual((await http.post("/mcp/")).status_code, 404)
            self.assertEqual((await http.get("/api/health")).status_code, 200)
        self.config.write_text('{"clients": []}', encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "MCP 配置"):
            load_settings(self.config)

    async def test_real_deepagent_writes_report_through_mcp_submission(self):
        """真实建图、文件工具、SQLite 和归档闭环；仅模型答复与登录检查使用测试替身。"""
        async def scripted_inference(model, messages, **kwargs):
            if any(isinstance(message, ToolMessage) and message.name == "write_file" for message in messages):
                response = AIMessage(content="已写入本测试的原型报告，等待人工确认。")
            else:
                response = AIMessage(content="", tool_calls=[{
                    "name": "write_file", "id": "test-report", "args": {
                        "file_path": "/workflow/prototype.md", "content": "# MCP 链路测试\n\n由测试模型驱动真实文件工具写入。",
                    },
                }])
            # 保留正式模型适配器的事件契约，让归档能关联请求、工具结果与文件哈希。
            model.event_callback("model_completed", "测试模型返回结构化结果", {"tool_calls": response.tool_calls})
            return ChatResult(generations=[ChatGeneration(message=response)])

        with patch.object(engine, "execute_run", self.real_execute), \
             patch.object(engine, "inspect_runtime", AsyncMock(return_value={"available": True})), \
             patch.object(CodexChatModel, "_agenerate", scripted_inference):
            async with self.client() as client:
                run = await self.start(client)
                worker = engine.WORKERS.get(run["id"])
                if worker:
                    await asyncio.wait_for(worker, 15)
                result = await self.call(client, "get_run", run_id=run["id"])
                self.assertEqual(result["status"], "completed", result.get("error"))
                artifacts = await self.call(client, "query_artifacts", run_id=run["id"])
                report = next(item for item in artifacts["items"] if item["path"] == "workflow/prototype.md")
                self.assertEqual(report["provenance"], "agent_edit")
                content = await self.call(client, "query_artifacts", run_id=run["id"], artifact_id=report["id"])
                self.assertIn("MCP 链路测试", content["text"])
                self.assertTrue((engine.STORE / "checkpoints" / (self.project["id"] + ".sqlite")).is_file())

    async def test_real_tcp_transport(self):
        """再通过本机 TCP 验证一次真实 HTTP 传输，避免测试仅适用于内存 ASGI。"""
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(self.app, lifespan="off", log_level="error", ws="none"))
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    if task.done():
                        await task
                    await asyncio.sleep(0.01)
                async with Client(StreamableHttpTransport(
                    f"http://127.0.0.1:{port}/mcp/", headers={"Authorization": f"Bearer {self.token}"},
                    httpx_client_factory=lambda **kwargs: httpx2.AsyncClient(trust_env=False, **kwargs),
                )) as client:
                    result = await self.call(client, "get_capabilities")
                    self.assertEqual(result["project_ids"], ["*"])
                    self.assertEqual(result["frameworks"][0]["label"], "Cocos · Web / H5")
                    guide = await self.call(client, "query_catalog", kind="guide")
                    self.assertEqual(guide["server_version"], result["server_version"])
                    resource, = await client.read_resource(guide["uri"])
                    self.assertEqual(guide["content"], resource.text)
        finally:
            server.should_exit = True
            await asyncio.wait_for(task, 10)
            listener.close()


class MCPConfigurationTests(unittest.TestCase):
    """启动时拒绝可疑配置，避免拼错字段后意外放宽访问范围。"""

    def test_rejects_duplicate_credentials_insecure_url_and_invalid_project_scope(self):
        client = {"client_id": "test", "token_sha256": "a" * 64, "project_ids": ["*"]}
        for settings in (
            {"clients": [client, client]},
            {"clients": [client], "public_url": "http://remote.example/mcp"},
            {"clients": [{**client, "project_ids": ["../private"]}]},
            {"clients": [{**client, "project_ids": ["project"], "can_create_projects": True}]},
            {"clients": [{**client, "can_create_projects": "false"}]},
        ):
            with self.subTest(settings=settings), self.assertRaises(ValueError):
                MCPSettings.model_validate(settings)

    def test_configuration_command_preserves_clients_and_protects_credentials(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            config, credential = add_client(directory, "first", ["*"], True, "http://127.0.0.1:8003/mcp")
            self.assertEqual(config.stat().st_mode & 0o777, 0o600)
            self.assertEqual(credential.stat().st_mode & 0o777, 0o600)
            token = shlex.split(credential.read_text())[0].partition("=")[2]
            self.assertNotIn(token, config.read_text())
            self.assertEqual(load_settings(config).clients[0].token_sha256, hashlib.sha256(token.encode()).hexdigest())
            add_client(directory, "second", ["project"], False, "http://127.0.0.1:8003/mcp")
            original = config.read_text()
            with self.assertRaises(ValueError):
                add_client(directory, "first", ["*"], True, "http://127.0.0.1:8003/mcp")
            self.assertEqual(config.read_text(), original)
            self.assertEqual(len(load_settings(config).clients), 2)
