"""原游戏链接的单项授权与链接选择回归。"""

import tempfile
import unittest
from pathlib import Path

from app.services.workflow import game_sources


class LinkTaskStageTests(unittest.TestCase):
    def test_direct_single_actions_use_the_game_url(self):
        url = "https://www.crazygames.com/game/2048"
        with tempfile.TemporaryDirectory() as directory:
            for brief, expected in [
                (f"给这个游戏换皮 {url}", "art"),
                (f"给《测试游戏》换皮 {url}", "art"),
                ({"idea": f"[原游戏]({url})", "scope": "加两个关卡"}, "code"),
                (f"只换皮，不改玩法 {url}", "art"),
                (f"不要换皮，只加两关 {url}", "code"),
                (f"给游戏加关卡，不做测试 {url}", "code"),
                (f"Reskin this game {url}", "art"),
                (f"Add two levels {url}", "code"),
            ]:
                with self.subTest(brief=brief):
                    self.assertEqual(game_sources.link_task_stage(brief), expected)
                    self.assertFalse(game_sources.requests_link_pipeline(brief))
                    self.assertEqual(game_sources.infer_brief_source(Path(directory), brief), (url, None))

    def test_ambiguous_or_extra_work_does_not_start_one_stage(self):
        for brief in ("参考这个游戏做一款新游戏并换皮", "给这个游戏换皮要多少钱？", "加两关，先只写方案",
                      "加关卡，等我确认", "只查能否加两个关卡", "先别换皮", "给游戏换皮并测试",
                      "给游戏换皮和加关卡", "不要给这个游戏换皮", "请勿加两个关卡", "不要新增关卡", "不需要加两个关卡", "换皮任务先只获取工程", "给这个游戏换皮吗", "https://poki.com/zh/g/reskin"):
            with self.subTest(brief=brief):
                self.assertIsNone(game_sources.link_task_stage(brief))
        self.assertTrue(game_sources.requests_link_pipeline("给游戏换皮和加关卡"))
        with tempfile.TemporaryDirectory() as directory:
            result = game_sources.infer_brief_source(Path(directory),
                "加两关 https://www.crazygames.com/game/2048 https://poki.com/zh/g/monster-duo")
            self.assertIsNone(result[0])
            self.assertIsNotNone(result[1])
