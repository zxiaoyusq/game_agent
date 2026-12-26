"""链接负责定位工程，交付目标由本次任务决定。"""

import unittest

from app.services.workflow import engine, game_sources
from tests import test_game_sources
from tests.game_task_helpers import submit_and_wait


class LinkTaskStageTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_game_sources.GameSourceTests.asyncSetUp
    asyncTearDown = test_game_sources.GameSourceTests.asyncTearDown
    hold_execution = test_game_sources.GameSourceTests.hold_execution
    client = test_game_sources.GameSourceTests.client
    call = test_game_sources.GameSourceTests.call
    register = test_game_sources.GameSourceTests.register
    url = "https://www.crazygames.com/game/2048"

    def test_link_identification_is_independent_from_stage(self):
        for brief in (f"给这个游戏换皮 {self.url}", f"给《测试游戏》换皮 {self.url}",
                      {"idea": f"[原游戏]({self.url})", "scope": "加两个关卡"},
                      f"只换皮，不改玩法 {self.url}", f"不要换皮，只加两关 {self.url}",
                      f"给游戏加关卡，不做测试 {self.url}", f"Reskin this game {self.url}",
                      f"Add two levels {self.url}"):
            with self.subTest(brief=brief):
                self.assertEqual(game_sources.infer_brief_source(self.root, brief), (self.url, None))
        result = game_sources.infer_brief_source(self.root, f"加两关 {self.url} https://poki.com/zh/g/puzzle-demo")
        self.assertIsNone(result[0])
        self.assertIsNotNone(result[1])

    async def test_modification_is_distinct_from_report_and_image(self):
        self.register()
        async with self.client() as client:
            for target, prompt, intent in [
                ("prototype", "先评估换皮成本", {}),
                ("art", "做一张换皮后的海报", {}),
                ("code", "主角换熊猫并加一关，不需要测试", {"verification": "none", "art_request": "主角换熊猫"}),
                ("test", "核对原版能否启动", {"runtime_only": True}),
            ]:
                with self.subTest(target=target):
                    task = await submit_and_wait(self, client, target=target, source_url=self.url, prompt=prompt,
                                                 request_id=f"scope-{target}", intent=intent)
                    self.assertTrue(task["started"], task)
                    run = engine.load("runs", task["run_id"])
                    self.assertEqual(run["stage"], target)
                    self.assertEqual(run["read_only"], target in {"test", "prototype"})
                    self.assertEqual(run["source_import"]["origin"]["source_url"], self.url)
                    self.assertEqual(bool(run.get("runtime_only")), target == "test")
                    if target == "code":
                        self.assertTrue(run["game_delivery"] and run["include_art"])
                        self.assertEqual(run["verification"], "none")
                    else:
                        self.assertFalse(run.get("game_delivery"))
        self.capture.assert_not_called()

    async def test_ambiguous_goal_pauses_before_fetch(self):
        async with self.client() as client:
            task = await submit_and_wait(self, client, source_url=self.url, prompt="这个游戏能换吗",
                                         request_id="clarify", target="needs_clarification")
            self.assertFalse(task["started"])
            self.assertEqual(task["status"], "needs_clarification")
            self.capture.assert_not_called()

    async def test_system_uses_only_the_url_role_and_never_selects_other_games(self):
        """链接用途来自同一次判定。换皮未出现常见关键词也应继承指定工程。"""
        self.register()
        other = "https://www.crazygames.com/game/other"
        async with self.client() as client:
            first = await submit_and_wait(self, client, prompt=f"把主角换成熊猫 {self.url}", request_id="panda",
                                          intent={"source_use": "project", "art_request": "主角换熊猫"})
            self.assertTrue(first["started"], first)
            self.assertEqual(first["source_url"], self.url)
            follow = await submit_and_wait(self, client, project_id=first["project_id"], request_id="reference",
                                          prompt=f"照着这个游戏的风格改一下按钮 {other}",
                                          intent={"source_use": "reference"})
            self.assertTrue(follow["started"], follow)
            self.assertEqual(follow["project_id"], first["project_id"])
            run = engine.load("runs", follow["run_id"])
            self.assertIn(other, run["prompt"])
            self.assertEqual(run["source_import"]["origin"]["source_url"], self.url)
            for key, use, text, args in (
                ("wrong", "project", f"修改这款游戏 {other}", {"project_id": first["project_id"]}),
                ("unknown", "unspecified", f"看看这个 {other}", {}),
                ("multi", "project", f"加两关 {self.url} {other}", {}),
            ):
                waiting = await submit_and_wait(self, client, request_id=key, prompt=text,
                                                 intent={"source_use": use}, **args)
                self.assertEqual(waiting["status"], "needs_clarification", waiting)
                self.assertFalse(waiting["started"])
            self.capture.assert_not_called()
