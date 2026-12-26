"""Skill 路由回归：配置矩阵、任务意图、人工控制与实际工具边界。"""

import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from langchain_core.messages import AIMessage

from app.services.workflow import production_tools, skill_catalog, task_routing

from app.services import production_library
from app.services.workflow import skill_routing as routing


class SkillRoutingTests(unittest.TestCase):
    def setUp(self):
        paths = [routing.GENERAL, routing.COCOS, routing.ART, routing.ART_STYLE, routing.IMAGE,
                 routing.COMPETITOR, routing.H5_RESKIN, routing.SKINNING, routing.CREATOR, routing.HARVEST,
                 routing.ITERATION, routing.H5_RECOVERY, routing.STORE, routing.AHA, routing.SDK, routing.GAME_ADS,
                 routing.FACTORY_MCP, "game-factory-mcp/SKILL.md",
                 "game-reverse-engineering/SKILL.md", "gpt52-vision-router/SKILL.md", "custom/SKILL.md"]
        self.skills = [{"path": path, "name": path.split("/")[-2], "sha256": "fixture"} for path in paths]

    def project(self, genre="general", framework="canvas-web", brief="制作新的休闲游戏"):
        return {"production_profile": production_library.resolve_profile(genre, framework), "brief": brief,
                "references": ["公司skill整合/AHAgames/82251_Just_Ludo/gameInfo.json"]}

    def plan(self, project=None, stage="prototype", prompt="", **kwargs):
        return routing.plan_skill_selection(project or self.project(), stage, prompt, self.skills, **kwargs)

    def test_all_genres_frameworks_four_stages_use_actual_profile(self):
        """逐品类知识决定玩法差异，不把排序或 Creator 工程要求强加给所有游戏。"""
        for genre in production_library.GENRES:
            for framework in production_library.FRAMEWORKS:
                for stage in routing.STAGES:
                    with self.subTest(genre=genre["id"], framework=framework["id"], stage=stage):
                        project = self.project(genre["id"], framework["id"])
                        result = self.plan(project, stage)
                        self.assertEqual(result["selected_paths"], [])
                        self.assertLessEqual(len(result["recommended_paths"]), 3)
                        self.assertEqual(result["context"]["genre_id"], genre["id"])
                        self.assertIn(f"genre/docs/{genre['id']}.md", result["context"]["knowledge_paths"])

    def test_draft_tags_are_validated_without_changing_existing_skills(self):
        from app.services.skill_library import _validate_skill
        for attrs in ("categories: [art, testing]", "engines: unity,cocos", "engines: []"):
            content = f"---\nname: extra\ndescription: 新增技能\nmetadata:\n  {attrs}\n---\n" + "规范" * 25
            _validate_skill(content, draft=True)
        for attrs in ("category: unknown", "categories: [art, 123]", "engines: 12", "summary: " + "文" * 121):
            content = f"---\nname: extra\ndescription: 新增技能\nmetadata:\n  {attrs}\n---\n" + "规范" * 25
            _validate_skill(content)
            with self.assertRaises(ValueError):
                _validate_skill(content, draft=True)

    def test_engine_changes_recommendations_but_not_art_permissions(self):
        for framework, offered, hidden in [
            ("canvas-web", routing.H5_RESKIN, routing.SKINNING),
            ("cocos-web", routing.SKINNING, routing.H5_RESKIN),
        ]:
            project = self.project(framework=framework)
            plan = self.plan(project, "code", "把主角换成熊猫", task_route={"categories":["art"]})
            self.assertIn(offered, plan["recommended_paths"])
            self.assertNotIn(hidden, plan["recommended_paths"])
            self.assertEqual(plan["selected_paths"], [])
            self.assertTrue(production_tools.has_art_work({"stage":"code", "task_route":{"target":"code"}}))

    def test_new_skill_metadata_requires_no_intent_mapping(self):
        path = "localize/SKILL.md"
        attrs = skill_catalog.tags(path, {"category":"integration", "engines":["unity"],
                                         "summary":"英语 西班牙语 本地化翻译" * 10}, "")
        self.assertEqual(attrs["categories"], ["integration"])
        self.assertEqual(attrs["engines"], ["unity"])
        self.assertLessEqual(len(attrs["summary"]), 60)
        skills = [*self.skills, {"path":path, **attrs}]
        found = skill_catalog.ranked(skills, categories=["integration"], query="本地化", engines=["unity"])
        self.assertEqual(found[0]["path"], path)
        # 迁移参考可以按需查找，默认推荐不混入其他引擎专用手册。
        other = dict(categories=["integration"], query="本地化", engines=["cocos"])
        self.assertIn(path, [i["path"] for i in skill_catalog.ranked(skills, **other)])
        self.assertNotIn(path, [i["path"] for i in skill_catalog.ranked(skills, recommend=True, **other)])

    def test_explicit_paths_exclusions_and_required_iteration(self):
        imported = {"source_import":{"engine":"static-web", "engine_profile":{"source_engine":"unity"}}}
        plan = self.plan(imported, "code", "画图", include_paths=[routing.IMAGE], exclude_paths=[routing.ART],
                         task_route={"categories":["art"]})
        self.assertEqual(plan["selected_paths"], [routing.ITERATION, routing.IMAGE])
        self.assertNotIn(routing.ART, plan["recommended_paths"])
        self.assertNotIn(routing.IMAGE, plan["recommended_paths"])
        self.assertEqual([item["source"] for item in plan["items"]], ["required", "manual"])
        self.assertEqual(self.plan(imported, mode="manual")["recommended_paths"], [])
        with self.assertRaisesRegex(ValueError, "规范不能排除"):
            self.plan(imported, exclude_paths=[routing.ITERATION])
        for options in [dict(include_paths=[routing.ART], exclude_paths=[routing.ART]),
                        dict(include_paths=["不存在"]), dict(include_paths=[routing.FACTORY_MCP]),
                        dict(mode="unknown")]:
            with self.assertRaises(ValueError):
                self.plan(**options)

    def test_manual_special_skills_still_show_capability_limits(self):
        plan = self.plan(include_paths=[routing.COCOS, routing.CREATOR, routing.GAME_ADS], mode="manual")
        self.assertTrue(all(item["usage"] == "reference" for item in plan["items"]))
        self.assertTrue(any("Creator" in warning for warning in plan["warnings"]))

    def test_natural_skill_name_requires_a_literal_match(self):
        intent = task_routing.TaskIntent(target="code", reason="按要求换皮",
                                         required_skills=["h5-canvas-reskin", "game-ads"])
        route = task_routing._route(intent, {}, "指定 h5-canvas-reskin 技能，换成海洋", self.skills)
        self.assertEqual(route["required_skills"], [routing.H5_RESKIN])
        self.assertEqual(self.plan(stage="code", task_route=route)["selected_paths"], [routing.H5_RESKIN])

    def test_reports_and_runtime_cannot_write_or_generate(self):
        for stage in ["prototype", "test", "prepare_only", "needs_clarification"]:
            context = task_routing.TaskIntent(target=stage, reason="只读", publish_requested=True, runtime_only=True)
            route = task_routing._route(context, {"source_import":{"engine":"static-web"}}, "只读", self.skills)
            self.assertTrue(route["read_only"])
            self.assertFalse(route["publish_requested"])
            self.assertFalse(route["image_generation"])
            self.assertEqual(route["runtime_only"], stage=="test")

    def test_mixed_rules_do_not_disable_the_hero_or_enable_others(self):
        rules = [{"source":"upload", "object":"背景"}, {"source":"preserve", "object":"UI"}]
        for assets, expect in [(rules, False), ([*rules, {"source":"generate", "object":"熊猫"}], True)]:
            intent = task_routing.TaskIntent(target="code", reason="按对象替换", assets=assets, art_request="熊猫")
            route = task_routing._route(intent, {}, "主角换成熊猫，背景用上传的，UI 不动", self.skills)
            self.assertEqual(route["assets"], assets)
            self.assertEqual(route["image_generation"], expect)
            self.assertIn("art", route["categories"])

    def test_normal_code_has_art_tools_without_an_art_keyword(self):
        with tempfile.TemporaryDirectory() as tmp:
            for fields, generate, process in [
                ({"target":"code"}, True, True), ({"target":"code","image_generation":False}, False, True),
                ({"target":"test","read_only":True}, False, False),
                ({"target":"art", "image_generation":False}, False, True),
                ({"target":"code", "read_only":True}, False, False),
            ]:
                stage = fields["target"]
                run = {"stage":stage, "task_route":fields, "context_version":2,
                       "read_only":fields.get("read_only", False),
                       "skill_selection":self.plan(stage=stage, prompt="把主角换成熊猫", task_route=fields)}
                tools = {tool.name for tool in production_tools.create_production_tools(Path(tmp), run, Mock())}
                self.assertEqual("generate_art_image" in tools, generate)
                self.assertEqual("process_art_image" in tools, process)

    def test_planning_is_deterministic_and_does_not_mutate_inputs(self):
        project = self.project()
        frozen = copy.deepcopy((project, self.skills))
        request = {"categories":["art", "integration", "testing"], "image_generation":False}
        first = self.plan(project, "code", "只用提供的图片，无需生图", task_route=request)
        self.assertEqual(first, self.plan(project, "code", "只用提供的图片，无需生图", task_route=request))
        self.assertEqual((project, self.skills), frozen)
        self.assertFalse(first["context"]["image_generation"])
        self.assertNotIn(routing.FACTORY_MCP, first["recommended_paths"])


class IntentTests(unittest.IsolatedAsyncioTestCase):
    async def test_classifier_has_only_categories_and_does_not_call_a_second_model(self):
        message = AIMessage(content="", tool_calls=[{"id":"route", "name":"TaskIntent", "args":{
            "target":"code", "reason":"更换主角并加一关，保留动画，不执行测试",
            "categories":["art", "development"], "art_request":"主角换成熊猫", "verification":"none",
            "goals":["更换主角", "加一关"], "constraints":["保留动画"]}}])
        model = Mock()
        invoke = model.bind_tools.return_value.ainvoke = AsyncMock(return_value=message)
        prompt = "把主角换成熊猫，再加一关，动画不要动，不用测试"
        items = [{"path":f"game-{i}/SKILL.md", "categories":["art"], "summary":"不进入系统提示的长说明"} for i in range(150)]
        with patch.object(task_routing.model_runtime, "create_api_model", return_value=model), \
             patch.object(task_routing.engine, "list_skills", return_value=items):
            route = await task_routing.classify_task({}, prompt, {"model_id":"offline", "model_provider":"api-key"})
        self.assertEqual(invoke.await_count, 1)
        system, context = invoke.call_args.args[0]
        self.assertNotIn("不进入系统提示", str([system, context]))
        self.assertNotIn("SKILL.md", context[1])
        self.assertIn(prompt, context[1])
        self.assertEqual(route["target"], "code")
        self.assertEqual(route["verification"], "none")
        self.assertEqual(route["constraints"], ["保留动画"])
        self.assertEqual(len(route["goals"]), 2)
        self.assertEqual(len(route["skill_paths"]), 3)
