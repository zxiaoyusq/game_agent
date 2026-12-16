"""恢复工程不能冒充可运行原包，交接与正式运行都受同版校验约束。"""

import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, skipUnless
from unittest.mock import patch

from app.services.workflow import import_runtime, import_tools, project_imports, templates, pipeline
from app.services.workflow.prompts import build_run_prompts
from app.services.workflow.recovery_validation import RecoveryRepairRequired
from tests.test_project_imports import archive_bytes, chunks


class RecoveryValidationTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.workspace = self.root / "games" / ("c" * 32)
        self.workspace.mkdir(parents=True)
        files = {"index.html": "<p>待接入</p>", "game-data/lua.json": "{}", "defold/icon.png": b"icon"}
        upload = await project_imports.upload_project(self.root, "alice", "source.zip", "p", chunks(archive_bytes(files)))
        receipt = {"runtime_sha256": "c" * 64, "package_sha256": upload["sha256"], "requested_stage": "art"}
        settings = project_imports.materialize(self.root, "alice", {"upload_id": upload["upload_id"], "project_root": "",
                                              "preserve_paths": ["game-data/lua.json"]}, self.workspace,
                                              self.workspace.name, origin={"recovery": receipt})
        self.run = {"stage": "prototype", "source_import": settings, "link_pipeline": True,
                    "project_id": self.workspace.name, "prompt": "给游戏换皮", "skill_paths": [], "events": []}
        (self.workspace / "workflow").mkdir()

    def emit(self, kind, message, data):
        self.run["events"].append({"type": kind, "message": message, "data": data})

    def tools(self):
        return {t.name: t for t in import_tools.create_import_tools(self.root, self.workspace, self.run, self.emit)}

    def verify(self):
        import_tools.verify_import_result(self.root, self.workspace, self.run)

    def write_review(self, content):
        path = "workflow/test.md"
        (self.workspace / path).write_text(content)
        call = {"id": "review", "name": "write_file", "args": {"file_path": path, "content": content}}
        self.emit("model_completed", "请求写入", {"tool_calls": [call]})
        self.emit("graph_update", "写入成功", {"message": {"type": "tool", "tool_call_id": "review",
                  "status": "success", "content": "Updated file " + path}})

    async def test_repair_decision_blocks_delivery_and_returns_to_code_once(self):
        self.run.update(stage="test", id="test-run")
        self.stage()
        self.write_review("缺少局内反馈\n验收结论=REPAIR\n")
        with self.assertRaises(RecoveryRepairRequired):
            self.verify()
        project = {"id": self.workspace.name, "production_plan": templates.recovery_plan(), "pipeline": {}}
        self.emit("failed", "发现真实缺陷", {"error_type": RecoveryRepairRequired.__name__})
        with (patch.object(pipeline.engine, "load", return_value=project),
              patch.object(pipeline, "update_pipeline") as update, patch.object(pipeline, "_start_stage") as start,
              patch.object(pipeline.engine, "resume_run") as retry):
            self.assertTrue(pipeline._retry_or_repair(project, "test", self.run))
            update.assert_called_once_with(self.workspace.name, repair_cycles=1)
            self.assertEqual(start.call_args.args[1], "code")
            project["pipeline"]["repair_cycles"] = 1
            self.assertFalse(pipeline._retry_or_repair(project, "test", self.run))
            retry.assert_not_called()
            start.assert_called_once()
        self.write_review("验收结论=PASS\n验收结论=REPAIR")
        with self.assertRaisesRegex(ValueError, "重复"):
            self.verify()
        (self.workspace / "workflow/test.md").write_text("验收结论=PASS")
        with self.assertRaisesRegex(ValueError, "实际写入"):
            self.verify()

    def add_art(self, name="board.svg"):
        path = self.workspace / name
        if not path.exists():
            path.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="9"/></svg>')
        row = {"usage": "游戏局内", "source": "测试", "path": name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        (self.workspace / "workflow/art-manifest.json").write_text(json.dumps({"assets": [row]}))

    async def test_static_baseline_and_plan(self):
        plan = templates.recovery_plan()
        self.assertFalse(plan["auto_publish"])
        self.assertTrue(plan["autonomous"])
        self.assertEqual(set(plan["stages"]), {"prototype", "art", "code", "test"})
        self.assertNotIn("新增关卡", json.dumps(plan, ensure_ascii=False))
        system, _ = build_run_prompts(self.run, {})
        self.assertIn("get_project_changes", system)
        self.assertNotIn("prepare_project_environment", system)
        self.assertNotIn("probe_import_gameplay", self.tools())
        with self.assertRaisesRegex(ValueError, "get_project_changes"):
            self.verify()
        await self.tools()["get_project_changes"].ainvoke({})
        self.verify()
        (self.workspace / "index.html").write_text("修改")
        with self.assertRaisesRegex(ValueError, "恢复原文件"):
            self.verify()
        self.run["source_import"]["origin"]["recovery"]["runtime_sha256"] = "d" * 64
        with self.assertRaisesRegex(ValueError, "交接记录"):
            self.verify()

    async def test_art_rejects_only_loading_or_old_art_unless_only_code(self):
        self.run["stage"] = "art"
        self.add_art("loading.svg")
        with self.assertRaisesRegex(ValueError, "局内图片"):
            self.verify()
        self.add_art("defold/icon.png")
        with self.assertRaisesRegex(ValueError, "局内图片"):
            self.verify()
        self.add_art()
        self.verify()
        # 单独改玩法可以原样交付真实图片。使用冻结的请求范围，而不是让模型自行降级换皮。
        self.add_art("defold/icon.png")
        record = import_runtime.import_record(self.workspace)
        self.run["source_import"]["origin"]["recovery"]["requested_stage"] = "code"
        record["source_import"] = self.run["source_import"]
        with patch.object(import_runtime, "import_record", return_value=record):
            self.verify()

    def stage(self):
        self.add_art()
        (self.workspace / "index.html").write_text("<h1>操作测试</h1>")
        import_runtime.stage_build(self.workspace, self.run["source_import"])
        self.emit("validation_completed", "浏览器已验收", {"attempt": 1, "command": "import:check",
                  "build_sha256": import_tools.build_manifest(self.workspace)["sha256"], "exit_code": 0})

    async def test_requires_same_attempt_build_and_visible_gameplay_assets(self):
        self.run["stage"] = "code"
        with self.assertRaisesRegex(ValueError, "占位"):
            self.verify()
        self.stage()
        received = ["board.svg", "defold/icon.png", "game-data/lua.json"]
        drawn = []

        async def execute(workspace, args, **kwargs):
            plan = json.loads(args[-1])
            self.assertTrue(plan["recovery"])
            directory = workspace / plan["directory"]
            directory.mkdir(parents=True)
            for i in (1, 2):
                (directory / f"step-{i}.png").write_text(str(i))
            report = {**plan, "views": [{"received": received, "drawn": drawn}]}
            (directory / "report.json").write_text(json.dumps(report))
            return {"exit_code": 0}

        probe = self.tools()["probe_import_gameplay"]
        steps = [{"action": "observe"}, {"action": "tap"}]
        with patch.object(import_runtime, "execute", execute):
            await probe.ainvoke({"actions": steps})
            with self.assertRaisesRegex(ValueError, "desktop"):
                self.verify()
            drawn.append("board.svg")
            await probe.ainvoke({"actions": steps})
            self.verify()
            self.run["stage"] = "test"
            self.write_review("限时关未实测\n验收结论=PASS\n")
            with self.assertRaisesRegex(ValueError, "mobile"):
                self.verify()
            await probe.ainvoke({"viewport": "mobile", "actions": steps})
            self.verify()
            self.run["attempt"] = 2
            with self.assertRaisesRegex(ValueError, "desktop"):
                self.verify()
            self.run["attempt"] = 1
            self.run["events"][0]["data"]["build_sha256"] = "a" * 64
            with self.assertRaisesRegex(ValueError, "desktop"):
                self.verify()

    @skipUnless(os.getenv("GAME_TEST_RECOVERY_BROWSER"), "需要本地沙箱 Chromium 和 npm 安装环境")
    async def test_isolated_chromium_tracks_rendered_images(self):
        self.run["stage"] = "code"
        self.add_art()
        # 用极简按钮和画布夹具，确认图片仅预热不能满足门禁，实操绘制后方可继续。
        (self.workspace / "index.html").write_text("""
          <canvas width="250" height="180"></canvas><script>
          const image = new Image()
          image.src = 'board.svg'
          fetch('game-data/lua.json')
          fetch('defold/icon.png')
          window.addEventListener('click', () => {
            document.querySelector('canvas').getContext('2d').drawImage(image, 20, 20)
          })
          </script>
        """)
        import_runtime.stage_build(self.workspace, self.run["source_import"])
        self.emit("validation_completed", "验收", {"attempt": 1, "command": "import:check", "exit_code": 0,
                  "build_sha256": import_tools.build_manifest(self.workspace)["sha256"]})
        browser = await import_runtime.prepare_browser(self.workspace)
        self.assertEqual(browser["exit_code"], 0, browser)
        probe = self.tools()["probe_import_gameplay"]
        preview = json.loads(await probe.ainvoke({"actions": [{"action": "observe"}]}))
        self.assertEqual(preview["exit_code"], 0, preview)
        self.assertFalse(preview["recovery_evidence"]["gameplay_images"])
        result = json.loads(await probe.ainvoke({"actions": [{"action": "observe"}, {"action": "tap"}]}))
        self.assertEqual(result["exit_code"], 0, result)
        self.assertFalse(result["recovery_evidence"]["missing"], result)
        self.verify()
