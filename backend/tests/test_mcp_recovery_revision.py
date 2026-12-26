"""通过同一 MCP 任务入口从历史源码交付续做，覆盖跨项目隔离、幂等和过期控制。"""

from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
from zipfile import ZipFile

from app.services.workflow import agent_runner, engine, game_delivery
from tests import test_game_sources
from tests.game_task_helpers import submit_and_wait


class RecoveryRevisionTests(IsolatedAsyncioTestCase):
    asyncSetUp = test_game_sources.GameSourceTests.asyncSetUp
    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    url = "https://www.y8.com/games/fixture"
    register = test_game_sources.GameSourceTests.register

    async def test_link_edit_then_resume_from_a_frozen_delivery(self):
        self.register({"demo/index.html": "<main>演示游戏</main>", "demo/game.js": "level = 0"})
        received = []

        async def develop(run, project, *, workspace, tools, **kwargs):
            for path in run["skill_paths"]:
                next(t for t in tools if t.name == "read_skill").invoke({"path": path})
            script = workspace / "game.js"
            received.append(script.read_text())
            script.write_text(f"level = {len(received)}")
            return "完成关卡修改"

        with (patch.object(engine, "start_worker"), patch.object(engine, "_check_runtime", side_effect=lambda run: run),
              patch.object(agent_runner, "run_agent", side_effect=develop)):
            async with self.client() as client:
                task = await submit_and_wait(self, client, source_url=self.url, prompt="加一关，不测试",
                                             request_id="edit", intent={"verification": "none"})
                await self.real_execute(task["run_id"])
                old = await self.call(client, "get_task", task_id=task["task_id"])
                self.assertEqual(old["status"], "completed", old.get("error"))
                preview = await self.call(client, "get_run", run_id=task["run_id"])
                self.assertEqual(preview["delivery"]["verification"], "none")
                self.assertIn(task["run_id"] + "/play", preview["delivery"]["play_url"])
                args = dict(prompt="再加一关", project_id=task["project_id"], base_run_id=task["run_id"],
                            request_id="revision", execution={"verification": "none"})
                revision = await submit_and_wait(self, client, **args)
                retry = await submit_and_wait(self, client, **args)
                self.assertEqual(retry["control_target"], revision["control_target"])
                self.assertNotEqual(revision["run_id"], task["run_id"])
                # 同一请求 ID 不能悄悄改目标，旧任务取消请求也不能影响续作。
                duplicate = await client.call_tool("submit_task", {**args, "prompt": "删除关卡"}, raise_on_error=False)
                self.assertTrue(duplicate.is_error)
                await client.call_tool("cancel_task", {"target": task["control_target"], "request_id": "old-stop"},
                                       raise_on_error=False)
                await self.real_execute(revision["run_id"])
                run = await self.call(client, "get_run", run_id=revision["run_id"])
                self.assertEqual(run["status"], "completed", run.get("error"))
                self.assertEqual(run["base_run_id"], task["run_id"])
                self.assertEqual(received, ["level = 0", "level = 1"])
                project = await self.call(client, "get_project", project_id=task["project_id"])
                self.assertEqual(project["current_version"]["run_id"], revision["run_id"])
                self.assertFalse(project.get("publication"))
                # 上一次已交付的源码包保持不变，即使本次修改了同一个脚本。
                first = engine.load("runs", task["run_id"])
                source = next(item for item in first["artifacts"] if item["path"] == game_delivery.SOURCE_ZIP)
                with ZipFile(engine.artifact_file(first["id"], source["id"])) as archive:
                    self.assertEqual(archive.read("game.js"), b"level = 1")
                blocked = await submit_and_wait(self, client, **{**args, "request_id": "blocked",
                                                                  "project_id": self.project["id"]})
                self.assertEqual(blocked["status"], "failed")
                self.assertFalse(blocked["started"])
                self.assertFalse(engine.project_runs(self.project["id"]))
