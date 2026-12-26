"""独立 H5 副本走真实上传、MCP 分派和静态暂存；模型与外部命令不出测试进程。"""

import io
import json
import unittest
import zipfile
from unittest.mock import AsyncMock, patch

from app.services.workflow import agent_runner, engine, import_runtime, project_imports, standalone, tools
from app.services.workflow.execution_budget import GraphStalled
from app.services.workflow.prompts import build_run_prompts
from tests import test_mcp, test_mcp_project_import
from tests.game_task_helpers import submit_and_wait


def export_zip(*, npm=False):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        archive.writestr("site/index.html", '<iframe src="game/index.html"></iframe>')
        archive.writestr("site/game/index.html", '<meta charset="GBK"><!--中文-->'.encode("gbk"))
        archive.writestr("site/game/main.6bf6b.js", "// 入口")
        archive.writestr("site/game/cocos2d-js-min.ae15e.js", "// 引擎")
        archive.writestr("site/game/splash.png", b"\xff\x00\xfe")
        archive.writestr("site/game/game-assets.1a2bc3.zip", b"assets")
        archive.writestr("site/game/atlas.plist", b"atlas")
        archive.writestr("site/game/private.zip", b"other")
        if npm:
            archive.writestr("site/package.json", '{"scripts":{"build":"exit 1"}}')
    return data.getvalue()


class StandaloneH5Tests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    upload = test_mcp_project_import.MCPProjectImportTests.upload

    async def test_export_copy_static_build_and_stall_resume(self):
        skill = engine.KNOWLEDGE_DIR / "skill/docs/existing-game-iteration/SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("核对原包并保留游戏功能。")
        content = export_zip()
        receipt = (await self.upload(url="/mcp/references/upload", content=content)).json()
        reference = receipt["reference_path"]
        args = dict(project_id=self.project["id"], stage="code", prompt="在原版基础上修改游戏",
                    request_id="h5-copy", h5_export={"reference_path": reference, "project_root": "site/",
                                                    "html_encoding": "gb18030"})
        # 阻止调度真实 worker，随后在当前测试中显式跑同一个 execute_run。
        with patch.object(engine, "start_worker"), patch.object(engine, "_check_runtime", side_effect=lambda run: run):
            async with self.client() as client:
                started = await submit_and_wait(self, client, **args)
                run_id = started["run_id"]
                self.assertEqual((await submit_and_wait(self, client, **args))["run_id"], run_id)
                run = engine.load("runs", run_id)
                self.assertEqual(run["source_import"]["engine_profile"]["source_engine"], "cocos")
                self.assertEqual(run["source_import"]["engine_profile"]["package_form"], "web-export")
                self.assertNotIn("source_import", engine.load("projects", self.project["id"]))
                instructions, _ = build_run_prompts(run, self.project)
                self.assertIn("静态 H5", instructions)
                self.assertIn("工厂自动构建", instructions)
                self.assertNotIn("npm run build", instructions)
                self.assertNotIn("prepare_import_browser", instructions)
                directory = engine.STORE / "inputs" / run_id / "standalone"
                workspace = directory / "workspace"
                observed = {}

                async def agent(*args, tools, emit, **kwargs):
                    available = {t.name: t for t in tools}
                    observed["tools"] = set(available)
                    result = await available["validate_imported_project"].ainvoke({"action": "build"})
                    observed["result"] = json.loads(result)
                    emit("graph_budget_stopped", "重复读图，已暂停", {"idle_seconds": 1200})
                    raise GraphStalled("重复读图，已暂停")

                with patch.object(agent_runner, "run_agent", side_effect=agent), patch.object(import_runtime, "execute") as command:
                    await self.real_execute(run_id)
                    command.assert_not_called()
                current = await self.call(client, "get_run", run_id=run_id)
                self.assertEqual(current["status"], "interrupted", current.get("error"))
                self.assertIn("重复读图", current["error"])
                self.assertNotIn("prepare_import_browser", observed["tools"])
                self.assertNotIn("run_validation", observed["tools"])
                self.assertEqual(observed["result"]["exit_code"], 0)
                self.assertEqual((workspace / ".game-agent/build/game/index.html").read_text(),
                                 '<meta charset="utf-8"><!--中文-->')
                self.assertEqual((workspace / "game/splash.png").read_bytes(), b"\xff\x00\xfe")
                built = import_runtime.build_directory(workspace) / "game"
                self.assertEqual((built / "game-assets.1a2bc3.zip").read_bytes(), b"assets")
                self.assertTrue((built / "atlas.plist").is_file())
                self.assertFalse((built / "private.zip").exists())
                (workspace / "game/atlas.plist").write_bytes(b"changed")
                with self.assertRaisesRegex(ValueError, "只接受原包"):
                    import_runtime.stage_build(workspace, run["source_import"])
                self.assertFalse((workspace / "package.json").exists())
                self.assertEqual((self.root / "ref" / reference).read_bytes(), content)
                self.assertFalse((self.root / self.project["workspace"] / "index.html").exists())
                # 续跑保留已完成修改，不从上传文件覆盖原副本。
                (workspace / "index.html").write_text("已修改")
                await self.call(client, "resume_task", target=current["control_target"], request_id="resume-h5")
                resumed = engine.load("runs", run_id)
                self.assertEqual(resumed["attempt"], 2)
                copy = standalone.prepare_h5_copy(self.root, self.root / self.project["workspace"], directory, resumed)
                self.assertEqual((copy / "index.html").read_text(), "已修改")

    async def test_explicit_authorization_and_safety(self):
        receipt = (await self.upload(url="/mcp/references/upload", content=export_zip())).json()
        reference = receipt["reference_path"]
        export = {"project_root": "site", "reference_path": reference}
        async with self.client() as client:
            args = dict(project_id=self.project["id"], request_id="invalid", h5_export=export)
            for extra in ({}, {"prompt": "测试工程", "stage": "test"}):
                denied = await client.call_tool("submit_task", {**args, **extra}, raise_on_error=False)
                self.assertTrue(denied.is_error)
            # 先建档再准备工程。路径越界在准备阶段失败，不能启动任何工作区。
            failed = await submit_and_wait(
                self, client, request_id="invalid-path", project_id=self.project["id"],
                prompt="修改工程", stage="code", h5_export={**export, "project_root": "../site"},
            )
            self.assertEqual(failed["status"], "failed")
        with self.assertRaises(PermissionError):
            project_imports.standalone_h5_source(self.root, "limited", project_imports.H5Export(**export))
        receipt = (await self.upload(content=export_zip(npm=True))).json()
        selected = project_imports.H5Export(upload_id=receipt["upload_id"], project_root="site")
        with self.assertRaisesRegex(ValueError, "静态 H5"):
            project_imports.standalone_h5_source(self.root, "admin", selected)
        self.assertFalse(engine.project_runs(self.project["id"]))

    async def test_no_implicit_encoding_guess_or_npm_on_empty_workspace(self):
        (self.root / "index.html").write_bytes("中文".encode("gbk"))
        with self.assertRaisesRegex(ValueError, "编码"):
            standalone._normalize_html(self.root, {"index.html": ""}, "utf-8")
        validator = tools._validation_tool(self.root, {"execution_mode": "standalone", "stage": "code"},
                                           lambda *args: None, lambda: {}, None)
        with patch.object(tools, "execute_web_command", new_callable=AsyncMock) as command:
            with self.assertRaisesRegex(ValueError, "h5_export"):
                await validator.ainvoke({"command": "npm run build"})
            command.assert_not_called()
