"""只构建交付的实际工作区和历史 MCP 续跑回归。"""

import tempfile
import unittest

from tests.game_task_helpers import submit_and_wait
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from app.services.workflow import agent_runner, engine, preview, runnable, run_store, validation, visual_review
from app.services.workflow.verification_policy import attempt_validations, delivery_fields, required_validations
from tests.game_task_helpers import submit_and_wait
from tests import test_game_delivery, test_mcp, test_mcp_project_import, test_standalone_h5


class RunnableDeliveryTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call
    upload = test_mcp_project_import.MCPProjectImportTests.upload

    async def test_export_resume_after_wrong_npm_requirement(self):
        """模拟旧实例在原包暂存成功后误要 npm 记录。续跑应跳过第一版模型，并从第二版正常接力。"""
        skill = engine.KNOWLEDGE_DIR / "skill/docs/existing-game-iteration/SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("沿用现有工程。")
        uploaded = (await self.upload(url="/mcp/references/upload", content=test_standalone_h5.export_zip())).json()
        versions = [{"name": "榜单", "request": "增加榜单"}, {"name": "周奖励", "request": "添加奖励"}]
        calls = []
        test_game_delivery.GameDeliveryTests.fake_browser(self)

        async def develop(run, project, *, workspace, tools, **kwargs):
            for path in run["skill_paths"]:
                next(t for t in tools if t.name == "read_skill").invoke({"path": path})
            index = run["milestone_index"]
            calls.append(index)
            (workspace / f"feature{index}.js").write_text(f"window.feature{index}=true;")
            return "完成本版开发"

        with patch.object(engine, "start_worker"), patch.object(engine, "_check_runtime", side_effect=lambda run: run), \
                patch.object(agent_runner, "run_agent", side_effect=develop), \
                patch.object(visual_review, "review", return_value={"status": "reviewed"}):
            async with self.client() as client:
                started = await submit_and_wait(self, client, project_id=self.project["id"], stage="code",
                                          prompt="按顺序开发", request_id="legacy-export", model_provider="codex-login",
                                          execution={"milestones": versions, "verification": "basic"},
                                          h5_export={"reference_path": uploaded["reference_path"],
                                                     "project_root": "site/", "html_encoding": "gb18030"})
                rid = started["run_id"]
                with patch.object(engine, "verify_validation_evidence", side_effect=ValueError("首次运行缺少 npm run build 的执行记录")):
                    await self.real_execute(rid)
                old = engine.load("runs", rid)
                self.assertEqual(old["status"], "failed")
                self.assertEqual(list(attempt_validations(old)), ["import:build"], old.get("error"))
                # 模拟升级前的全验收设置。仍需重新暂存，但不能重复调模型修改第一版。
                run_store.update(engine.run_key(rid), {
                    "run_only": None, "verification": "full", "reuse_validation": False,
                    "milestones": [{**v, "verification": "full"} for v in old["milestones"]],
                })
                failed = await self.call(client, "get_run", run_id=rid)
                await self.call(client, "resume_task", target=failed["control_target"], request_id="legacy-resume")
                await self.real_execute(rid, resume=True)
                current = engine.load("runs", rid)
                self.assertEqual(current["status"], "completed", current.get("error"))
                self.assertEqual(calls, [0, 1])
                self.assertEqual(current["attempt"], 2)
                self.assertEqual([v["status"] for v in current["milestones"]], ["completed", "completed"])
                self.assertEqual([v["evidence_count"] for v in current["milestones"]], [0, 0])
                self.assertEqual(required_validations(current), ["import:build"])
                self.assertFalse(any(e["type"] == "milestone_submitted" for e in current["events"]))
                files = {item["path"]: item["id"] for item in current["artifacts"]}
                for name in ("game-h5.zip", "modified-project.zip"):
                    with ZipFile(engine.artifact_file(rid, files["releases/" + name])) as archive:
                        self.assertTrue({"index.html", "feature0.js", "feature1.js"} <= set(archive.namelist()))
                self.assertIn("workflow/code.md", files)
                revision = current["delivery_check"]["build_sha256"]
                for path, content in (("game/game-assets.1a2bc3.zip", b"assets"), ("game/atlas.plist", b"atlas")):
                    with preview.open_standalone_asset(engine.STORE, rid, f"{revision}/{path}") as file:
                        self.assertEqual(file.read(), content)
                with self.assertRaises(ValueError):
                    preview.open_standalone_asset(engine.STORE, rid, revision + "/game/private.zip")
                self.assertFalse((self.root / self.project["workspace"] / "feature0.js").exists())

    async def test_static_dist_is_packaged_even_without_tests(self):
        """未运行浏览器的版本仍交付实际构建记录。无交付合同的旧免测任务保持原语义。"""
        async def develop(run, project, *, workspace, **kwargs):
            (workspace / "dist").mkdir()
            (workspace / "dist/index.html").write_text("<main>可运行</main>")
            return "开发结束"

        with (patch.object(engine, "start_worker"), patch.object(engine, "_check_runtime", side_effect=lambda run: run),
              patch.object(agent_runner, "run_agent", side_effect=develop)):
            run = engine.start_run(self.project["id"], "code", "增加排行榜", [], execution_mode="standalone",
                                   task_route={"target": "code"}, execution={"verification": "none"})
            await self.real_execute(run["id"])
            finished = engine.load("runs", run["id"])
            self.assertEqual(finished["status"], "completed", finished["error"])
            self.assertEqual(list(attempt_validations(finished)), ["web:entry"])
            self.assertEqual(required_validations(finished), ["web:entry"])
            self.assertEqual(required_validations({"stage": "code", "execution_mode": "standalone",
                                                   "verification": "none", "run_only": False}), [])

    async def test_entry_and_source_must_match_and_manual_test_stays_independent(self):
        """没有入口、无效入口、构建被替换都不能交付；显式测试另走原路径。"""
        run = {"stage": "code", "attempt": 1, "events": [], "execution_mode": "standalone"}
        run.update(delivery_fields(run))

        def emit(kind, message, data):
            run["events"].append({"type": kind, "data": data})

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "dist").mkdir()
            entry = root / "dist/index.html"
            for content in (None, "", '<script src="missing.js"></script>'):
                if content is not None:
                    entry.write_text(content)
                with self.assertRaises(ValueError):
                    await runnable.prepare_web(run, root, [], emit)
            entry.write_text("<main>就绪</main>")
            await runnable.prepare_web(run, root, [], emit)
            validation.verify_validation_evidence(run, root)
            entry.write_text("<main>已替换</main>")
            with self.assertRaises(ValueError):
                validation.verify_validation_evidence(run, root)
            (root / "game.js").write_text("window.ready=true;")
            with self.assertRaisesRegex(ValueError, "已变更"):
                validation.verify_validation_evidence(run, root)
        self.assertEqual(delivery_fields({"stage": "test"}), {})
        self.assertEqual(delivery_fields({"stage": "test", "runtime_only": True}), {})
        self.assertEqual(required_validations({"runtime_only": True}), ["import:runtime"])
