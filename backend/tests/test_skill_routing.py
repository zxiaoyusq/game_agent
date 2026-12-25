"""Skill 路由回归：配置矩阵、任务意图、人工控制与实际工具边界。"""

import copy
import unittest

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
                        expected = {routing.GENERAL}
                        if stage == "art":
                            expected.update([routing.ART, routing.ART_STYLE])
                        if framework["id"] == "cocos-web":
                            expected.add(routing.COCOS)
                        self.assertEqual(set(result["selected_paths"]), expected)
                        self.assertEqual(result["context"]["genre_id"], genre["id"])
                        self.assertIn(f"genre/docs/{genre['id']}.md", result["context"]["knowledge_paths"])
                        self.assertTrue(all(item["reason"] for item in result["items"]))

    def test_canvas_reskin_is_limited_to_relevant_stages_and_framework(self):
        for stage in routing.STAGES:
            canvas = self.plan(self.project(brief="按已有原包做美术换皮"), stage)
            cocos = self.plan(self.project(framework="cocos-web", brief="按已有原包做美术换皮"), stage)
            self.assertIn(routing.H5_RESKIN, canvas["selected_paths"])
            self.assertNotIn(routing.H5_RESKIN, cocos["selected_paths"])
            self.assertEqual(routing.SKINNING in cocos["selected_paths"], stage != "prototype")

    def test_reskin_direction_is_available_from_prototype_with_stage_specific_resources(self):
        """无效果图的换皮需求在立项即可用，后续阶段读取各自资料而非重复问卷。"""
        for framework in ["canvas-web", "native-web"]:
            project = self.project(framework=framework, brief="给现有游戏换皮，风格方向还没定")
            for stage in routing.STAGES:
                plan = self.plan(project, stage)
                entry = next(item for item in plan["items"] if item["path"] == routing.H5_RESKIN)
                self.assertEqual(entry["usage"], "workflow")
                self.assertTrue(entry["resource_paths"])
                if stage == "prototype":
                    self.assertIn(routing.ART_STYLE, plan["selected_paths"])
                    self.assertTrue(any(path.endswith("intake-and-direction.md") for path in entry["resource_paths"]))
                else:
                    self.assertFalse(any(path.endswith("intake-and-direction.md") for path in entry["resource_paths"]))

    def test_existing_h5_restoration_uses_workflow_without_requesting_harvest(self):
        for prompt in ["对已有 H5 原版还原并持续迭代", "保留原码进行二次开发", "还原现有H5游戏", "restore existing H5"]:
            for stage in routing.STAGES:
                plan = self.plan(stage=stage, prompt=prompt)
                entry = next(item for item in plan["items"] if item["path"] == routing.HARVEST)
                self.assertEqual(entry["usage"], "workflow")
                self.assertFalse(any("harvest-pipeline" in path for path in entry["resource_paths"]))
                self.assertTrue(any("不重复采集" in warning for warning in plan["warnings"]))
        self.assertNotIn(routing.HARVEST, self.plan(prompt="仅参考原版，不需要原版还原")["selected_paths"])

    def test_package_optimization_respects_framework_stage_and_current_negation(self):
        for framework in ["canvas-web", "native-web"]:
            project = self.project(framework=framework, brief="对现有 H5 进行包体优化和加载优化")
            for stage in ["prototype", "code", "test"]:
                plan = self.plan(project, stage)
                item = next(item for item in plan["items"] if item["path"] == routing.HARVEST)
                self.assertEqual(item["usage"], "workflow")
                self.assertTrue(any(path.endswith("h5-package-runtime-optimization.md") for path in item["resource_paths"]))
            self.assertNotIn(routing.HARVEST, self.plan(project, "art")["selected_paths"])
            self.assertNotIn(routing.HARVEST, self.plan(project, "code", "本轮不做包体优化，也不需要加载优化")["selected_paths"])
        self.assertNotIn(routing.HARVEST, self.plan(self.project(framework="cocos-web"), "code", "包体优化")["selected_paths"])

    def test_new_routes_still_respect_manual_choices_and_exclusions(self):
        project = self.project(brief="现有 H5 原版还原、包体优化并换皮")
        plan = self.plan(project, "prototype", exclude_paths=[routing.HARVEST, routing.H5_RESKIN])
        self.assertNotIn(routing.HARVEST, plan["selected_paths"])
        self.assertNotIn(routing.H5_RESKIN, plan["selected_paths"])
        self.assertEqual(self.plan(project, mode="manual")["selected_paths"], [])

    def test_current_request_can_negate_old_brief_intent(self):
        project = self.project(brief="制作 AI 生图方案并完成换皮")
        for prompt in ["无需生图，不需要换皮，仅整理清单", "不要换皮，不用生图", "换皮不需要，生图暂不执行", "不换皮，不生图"]:
            with self.subTest(prompt=prompt):
                result = self.plan(project, "art", prompt)
                self.assertNotIn(routing.H5_RESKIN, result["selected_paths"])
                self.assertNotIn(routing.IMAGE, result["selected_paths"])
        result = self.plan(project, "art", "不要修改玩法，只做美术换皮")
        self.assertIn(routing.H5_RESKIN, result["selected_paths"])

    def test_standalone_code_uses_current_art_scope_for_explicit_and_routed_tasks(self):
        project = self.project(brief="旧任务换皮，使用 AI 生图")
        for suggested in (None, [], [routing.ART, routing.H5_RESKIN, routing.IMAGE]):
            for prompt, expected in [
                ("新增关卡，把所有角色和场景重绘成水墨风格，不用测试", True),
                ("新增关卡并换皮，不用测试", True),
                ("Add a level and redraw all characters in ink wash style.", True),
                ("新增关卡，只改逻辑", False),
                ("只改玩法保留原美术", False),
                ("修复换皮后的闪退", False),
                ("修复重绘画面时的闪退", False),
                ("新增关卡，角色和场景不要重绘", False),
                ("新增关卡，不换皮", False),
                ("Don't reskin. Add two levels.", False),
                ("Change player speed but not textures.", False),
                ("Change gameplay and keep the original characters.", False),
            ]:
                with self.subTest(prompt=prompt, suggested=suggested):
                    plan = self.plan(project, "code", prompt, execution_mode="standalone", task_skill_paths=suggested)
                    self.assertEqual(bool(plan["context"].get("include_art")), expected)
                    self.assertEqual(routing.ART in plan["selected_paths"], expected)
                    self.assertEqual(routing.H5_RESKIN in plan["selected_paths"], expected)
        # 人工选中参考技能不能扩大代码阶段权限，正式生产的改图仍由美术阶段处理。
        manual = self.plan(project, "code", "只调整数值", mode="manual", execution_mode="standalone",
                           include_paths=[routing.ART])
        self.assertEqual(manual["selected_paths"], [routing.ART])
        self.assertNotIn("include_art", manual["context"])
        self.assertNotIn("include_art", self.plan(project, "code", "美术换皮")["context"])

    def test_art_scope_distinguishes_generation_and_existing_assets(self):
        for stage in ["art", "code"]:
            for prompt in [
                "换皮，不要生图", "换皮不用生图", "只使用已有素材换皮", "重绘场景，不用生成新素材",
                "换皮，禁止生图，但要编辑参考图", "换皮，不重新生图", "Reskin using existing assets only",
                "Reskin but don't generate any new images.",
            ]:
                with self.subTest(stage=stage, prompt=prompt):
                    plan = self.plan(stage=stage, prompt=prompt, execution_mode="standalone",
                                     task_skill_paths=[routing.IMAGE])
                    self.assertIs(plan["context"]["image_generation"], False)
                    self.assertNotIn(routing.IMAGE, plan["selected_paths"])
                    self.assertIn(routing.ART, plan["selected_paths"])
        plan = self.plan(stage="code", prompt="换皮并使用 AI 生图", execution_mode="standalone")
        self.assertIn(routing.IMAGE, plan["selected_paths"])
        self.assertTrue(plan["context"]["include_art"])

    def test_generation_requires_art_intent_and_checks_configured_tool(self):
        result = self.plan(stage="art", prompt="为方块游戏生成图片")
        self.assertIn(routing.IMAGE, result["selected_paths"])
        item = next(item for item in result["items"] if item["path"] == routing.IMAGE)
        self.assertEqual(item["usage"], "workflow")
        self.assertTrue(any("generate_art_image" in warning and "未配置" in warning for warning in result["warnings"]))
        self.assertNotIn(routing.IMAGE, self.plan(stage="code", prompt="生成图片")['selected_paths'])

    def test_explicit_transparency_reference_edits_and_locked_reskin_route_image_guidance(self):
        """只识别明确制作任务，不把已有透明素材或被否定的制作需求当生图授权。"""
        for prompt in ["制作透明素材", "生成真透明贴图", "参考图编辑", "编辑参考图", "结构锁定换皮"]:
            with self.subTest(prompt=prompt):
                self.assertIn(routing.IMAGE, self.plan(stage="art", prompt=prompt)["selected_paths"])
                self.assertNotIn(routing.IMAGE, self.plan(stage="code", prompt=prompt)["selected_paths"])
                self.assertNotIn(routing.IMAGE, self.plan(stage="art", prompt="不需要" + prompt)["selected_paths"])
        self.assertNotIn(routing.IMAGE, self.plan(stage="art", prompt="整理已有透明素材")["selected_paths"])

    def test_existing_aha_reference_does_not_request_harvest_or_competitor_research(self):
        ordinary = self.plan()
        self.assertNotIn(routing.HARVEST, ordinary["selected_paths"])
        self.assertNotIn(routing.COMPETITOR, ordinary["selected_paths"])
        research = self.plan(prompt="根据本地资料进行竞品分析，并采集托管小游戏原包")
        self.assertIn(routing.HARVEST, research["selected_paths"])
        self.assertIn(routing.COMPETITOR, research["selected_paths"])
        self.assertTrue(any("没有联网检索工具" in warning for warning in research["warnings"]))
        self.assertTrue(any("不会执行采集" in warning for warning in research["warnings"]))
        self.assertNotIn(routing.HARVEST, self.plan(stage="art", prompt="采集托管小游戏原包")["selected_paths"])
        self.assertNotIn(routing.HARVEST, self.plan(prompt="不用下载小游戏")["selected_paths"])

    def test_standalone_competitor_reports_scope_defaults_but_keep_explicit_skills(self):
        project = self.project(framework="cocos-web", brief="做一款游戏并美术换皮")
        project["production_profile"]["knowledge_paths"].append("genre/docs/custom.md")
        report = "只承担三款 H5 的竞品与性能分析。只交付三份文档，不开发游戏。"
        for prompt in [report, "只做竞品拆解", "将四款游戏拆解成四份报告，不改/解包/发布游戏。",
                       "Prepare a competitor analysis report."]:
            with self.subTest(prompt=prompt):
                plan = self.plan(project, prompt=prompt, execution_mode="standalone",
                                 task_skill_paths=[routing.COMPETITOR, routing.COCOS])
                self.assertEqual(plan["selected_paths"], [routing.COMPETITOR])
                self.assertEqual(plan["context"]["knowledge_paths"], ["genre/docs/general.md", "genre/docs/custom.md"])
        manual = self.plan(project, prompt=report, execution_mode="standalone",
                           mode="manual", include_paths=[routing.COCOS])
        self.assertEqual(manual["selected_paths"], [routing.COCOS])
        self.assertEqual(manual["items"][0]["source"], "manual")
        augmented = self.plan(project, prompt=report, execution_mode="standalone", include_paths=[routing.COCOS])
        self.assertEqual(augmented["selected_paths"], [routing.COMPETITOR, routing.COCOS])

        # 同样的报告若处在正式流水线中，或本次还确实要制作原型，保留技术要求。
        cases = [(report, "workflow"), ("交付竞品分析报告并使用 Cocos 实现原型，不发布游戏", "standalone"),
                 ("先给游戏换皮，再交付竞品分析报告", "standalone"), ("制作可玩的游戏原型", "standalone"),
                 ("Produce a competitor analysis report and build a prototype.", "standalone")]
        for prompt, mode in cases:
            with self.subTest(prompt=prompt):
                plan = self.plan(project, prompt=prompt, execution_mode=mode)
                self.assertIn(routing.GENERAL, plan["selected_paths"])
                self.assertIn(routing.COCOS, plan["selected_paths"])
                self.assertIn("framework/docs/cocos-web.md", plan["context"]["knowledge_paths"])

    def test_imported_reskin_respects_source_engine_even_when_router_suggests_every_pipeline(self):
        suggestions = [routing.SKINNING, routing.H5_RESKIN, routing.H5_RECOVERY, routing.GENERAL,
                       routing.ART, routing.IMAGE, routing.ART_STYLE, "game-reverse-engineering/SKILL.md"]
        for engine, extra in [("defold", []), ("native-web", [routing.H5_RESKIN]),
                              ("cocos", [routing.SKINNING]), ("unity", [routing.SKINNING])]:
            with self.subTest(engine=engine):
                project = self.project()
                project["source_import"] = {"engine_profile": {"source_engine": engine}}
                plan = self.plan(project, "art", "按 A 方案替换局内图片，保留原玩法、Logo 和动画",
                                 execution_mode="standalone", task_skill_paths=suggestions)
                self.assertEqual(set(plan["selected_paths"]),
                                 {routing.ITERATION, routing.ART, routing.ART_STYLE, routing.IMAGE, *extra})
                code = self.plan(project, "code", "修复消除后不能立即点击的问题", execution_mode="standalone",
                                 task_skill_paths=suggestions)
                self.assertEqual(code["selected_paths"], [routing.ITERATION])
                self.assertFalse(code["context"].get("include_art"))

    def test_single_art_store_and_no_generation_have_separate_short_routes(self):
        suggestions = [routing.STORE, routing.H5_RESKIN, routing.ART_STYLE, routing.ART, routing.IMAGE, routing.SDK]
        def choose(prompt):
            return self.plan(stage="art", prompt=prompt, execution_mode="standalone", task_skill_paths=suggestions)

        self.assertEqual(choose("只生成一个道具图标")["selected_paths"], [routing.IMAGE])
        self.assertEqual(choose("只做商店 Banner")["selected_paths"], [routing.STORE, routing.IMAGE])
        self.assertEqual(choose("只校验已有上架物料")["selected_paths"], [routing.STORE])
        for prompt in ("只写生图提示词", "换皮，仅用上传的素材", "只用程序绘制，保留玩法"):
            with self.subTest(prompt=prompt):
                plan = choose(prompt)
                self.assertIs(plan["context"].get("image_generation"), False)
                self.assertNotIn(routing.IMAGE, plan["selected_paths"])

    def test_only_requested_aha_specialties_and_web_confirmation(self):
        plan = self.plan(prompt="巴基斯坦和尼日利亚共用换皮方案，已有选定方向")
        self.assertIn(routing.ART_STYLE, plan["selected_paths"])
        self.assertNotIn("workbench", str(plan))
        self.assertNotIn(routing.HARVEST, plan["selected_paths"])
        plan = self.plan(stage="code", prompt="接入 AHA 并替换广告 SDK，检查激励广告回执")
        self.assertEqual(set(plan["selected_paths"]), {routing.GENERAL, routing.AHA, routing.SDK})
        plan = self.plan(stage="test", prompt="AHA 完整交付验收")
        self.assertEqual(set(plan["selected_paths"]), {routing.GENERAL, routing.AHA, routing.HARVEST})
        self.assertIn("aha-platform-language.md", str(plan["items"]))
        self.assertNotIn("harvest-pipeline-and-gates", str(plan["items"]))

    def test_imported_aha_ads_select_only_requested_sdk_references(self):
        """宿主适配保留一个负责人，SDK 按实际问题提供只读资料。"""
        project = self.project(brief="旧项目做 AHA 完整交付，换皮并优化加载")
        project["source_import"] = {"engine": "static-web", "engine_profile": {"source_engine": "native-web"}}
        policy = "aha-commercialization-policy.md"
        template = "aha-sdk-template.md"
        reward = "ad-fallback-and-reward-lifecycle.md"
        for prompt, names in [
            ("调整 AHA 插屏频控", [policy]),
            ("修改 AHA 平台的插屏广告展示间隔", [policy]),
            ("调整 AHA 平台上的插屏广告冷却", [policy]),
            ("检查 AHA 广告插屏冷却", [policy]),
            ("AHA 广告的展示间隔改为两分钟", [policy]),
            ("调整 AHA 激励与插屏共享冷却", [policy]),
            ("核对 AHA 广告官方 iframe 模板", [template]),
            ("复核 AHA 平台官方 SDK 模板", [template]),
            ("核对 AHA 官方广告父页", [template]),
            ("检查 AHA 激励广告回执", [reward]),
            ("排查 AHA 激励视频看完没到账", [reward]),
            ("核对 AHA 激励到账", [reward]),
            ("核对 AHA 插屏频控，检查 AHA 官方模板和激励回执", [policy, template, reward]),
        ]:
            with self.subTest(prompt=prompt):
                plan = self.plan(project, "code", prompt, execution_mode="standalone")
                self.assertEqual(plan["selected_paths"], [routing.ITERATION, routing.AHA, routing.SDK])
                self.assertEqual(plan["items"], plan["recommended_items"])
                _, host, sdk = plan["items"]
                self.assertEqual(host["usage"], "workflow")
                self.assertEqual(host["resource_paths"], ["aha-game-integration/references/adapter-usage.md"])
                self.assertEqual(sdk["usage"], "reference")
                self.assertEqual(sdk["resource_paths"],
                                 [routing.REVERSE + "sdk-replacement/references/" + name for name in names])
                self.assertFalse(plan["context"].get("include_art"))

    def test_ad_routes_ignore_negated_placeholder_and_other_platform_requests(self):
        project = self.project(brief="调整 AHA 插屏频控，检查 AHA 官方 iframe 模板和激励到账")
        project["source_import"] = {"engine": "static-web", "engine_profile": {"source_engine": "native-web"}}
        suggestions = [routing.AHA, routing.SDK, routing.FACTORY_MCP, "game-factory-mcp/SKILL.md"]
        for prompt in [
            "只换皮，保留原 AHA 广告 SDK", "替换 AHA 游戏的角色图标", "只改玩法，不调整 AHA 插屏频控",
            "无需核对 AHA 广告官方 iframe 模板", "不检查 AHA 官方 SDK 模板，不改动 AHA 激励广告回执",
            "AHA 插屏频控保持不变", "只预留 AHA 广告位", "AHA 广告只做占位，不接入 SDK",
            "把 AHA 的广告接口替换成占位", "AHA 插屏频控不需要", "AHA 广告频控不要修改",
            "去广告，移除 AHA 插屏和激励广告", "非 AHA 平台插屏广告频控", "核对其他平台的广告官方 iframe 模板",
            "调整技能冷却和道具展示间隔", "检查 AHA 游戏内技能冷却", "修改 MyAHA 插屏频控",
            "AHA 游戏换皮，调整其他平台的插屏展示间隔", "修复消除后的点击延迟",
        ]:
            with self.subTest(prompt=prompt):
                result = self.plan(project, "code", prompt, execution_mode="standalone", task_skill_paths=suggestions)
                self.assertFalse(set(result["selected_paths"]) & set(suggestions))
                self.assertFalse(set(result["recommended_paths"]) & set(suggestions))
        self.assertEqual(self.plan(project, "code", "只保留广告占位")["selected_paths"], [routing.ITERATION])

    def test_game_ads_is_opt_in_and_never_inherited_from_previous_work(self):
        project = self.project(brief="旧版本要求删除广告")
        project["source_import"] = {"engine": "static-web"}

        def select(prompt, **kwargs):
            plan = self.plan(project, "code", prompt, execution_mode="standalone",
                             task_skill_paths=[routing.GAME_ADS], **kwargs)
            return plan["selected_paths"]

        for prompt in ("新增排行榜", "只保留广告占位", "保留原有广告接入", "只改玩法，不要移除广告或加广告", "不要清除或者加广告",
                       "不清除或者加广告", "AHA 插屏频控保持不变", "官方广告 SDK 检查不通过，继续改榜单",
                       "Do not add or remove ads", "只改关卡，保留原 AHA 广告 SDK"):
            with self.subTest(prompt=prompt):
                self.assertEqual(select(prompt), [routing.ITERATION])
        for prompt in ("去广告", "移除 AHA 广告", "去除所有广告", "只检查广告 SDK", "预留广告位",
                       "把广告都去掉", "去掉游戏里的广告", "加一个插屏广告",
                       "新增激励广告", "remove all ads", "add rewarded ads"):
            with self.subTest(prompt=prompt):
                self.assertEqual(select(prompt), [routing.ITERATION, routing.GAME_ADS])
        self.assertEqual(set(select("接入 AHA 激励广告")), {routing.ITERATION, routing.AHA, routing.GAME_ADS})
        self.assertEqual(select("去广告", exclude_paths=[routing.GAME_ADS]), [routing.ITERATION])
        self.assertEqual(select("上次要求清除旧广告 SDK", ad_request="只改排行榜"), [routing.ITERATION])

    def test_old_client_suggestion_is_ignored_when_removed_from_catalog(self):
        skills = [item for item in self.skills if item["path"] != routing.FACTORY_MCP]
        plan = routing.plan_skill_selection(self.project(), "code", "只改玩法", skills,
                                            task_skill_paths=[routing.FACTORY_MCP, "custom/SKILL.md"])
        self.assertEqual(plan["selected_paths"], [routing.GENERAL, "custom/SKILL.md"])
        with self.assertRaisesRegex(ValueError, "已从知识库移除"):
            routing.plan_skill_selection(self.project(), "code", "", skills, task_skill_paths=["missing/SKILL.md"])

    def test_ad_guidance_respects_stage_generic_sdk_and_explicit_choices(self):
        prompt = "调整 AHA 插屏频控"
        for stage in ("prototype", "code", "test"):
            plan = self.plan(stage=stage, prompt=prompt, exclude_paths=[routing.SDK])
            self.assertEqual(plan["selected_paths"], [routing.GENERAL, routing.AHA])
            self.assertIn(routing.SDK, plan["recommended_paths"])
        art = self.plan(stage="art", prompt=prompt, task_skill_paths=[routing.AHA, routing.SDK])
        self.assertFalse({routing.AHA, routing.SDK} & set(art["selected_paths"]))
        manual = self.plan(stage="test", prompt=prompt, mode="manual", include_paths=[routing.SDK])
        self.assertEqual(manual["selected_paths"], [routing.SDK])
        self.assertIn("aha-commercialization-policy.md", str(manual["items"]))
        for generic in ["替换第三方广告 SDK", "检查激励广告回执", "排查激励视频奖励未到账"]:
            plan = self.plan(stage="test", prompt=generic)
            self.assertEqual(plan["selected_paths"], [routing.GENERAL, routing.SDK])
            self.assertIn("ad-fallback-and-reward-lifecycle.md", str(plan["items"]))
        migration = self.plan(stage="code", prompt="把旧广告 SDK 替换为 AHA")
        self.assertEqual(migration["selected_paths"], [routing.GENERAL, routing.AHA, routing.SDK])

    def test_ad_guidance_keeps_existing_incremental_recovery_scope(self):
        project = self.project()
        project.update(link_pipeline=True, pipeline={"validation_policy": "incremental-v1"}, source_import={
            "engine": "static-web", "engine_profile": {"source_engine": "native-web"},
            "origin": {"recovery": {"requested_stage": "code"}},
        })
        result = self.plan(project, "code", "调整 AHA 插屏频控", task_skill_paths=[routing.AHA, routing.SDK])
        self.assertEqual(result["selected_paths"], [routing.H5_RECOVERY])

    def test_regression_reference_requires_h5_reskin_and_requested_scope(self):
        reference = routing.REVERSE + "h5-canvas-reskin/references/regression-evidence.md"
        for stage, prompt, expected in [
            ("code", "换皮并优化加载", True), ("test", "换皮，验证性能", True),
            ("test", "换皮后做功能和视觉回归", True), ("test", "换皮", False),
            ("code", "换皮，不需要回归", False), ("art", "换皮并回归", False),
            ("code", "换皮和优化加载，本次不做回归", False),
            ("test", "只做冷启动性能测试", False), ("code", "仅优化包体", False),
        ]:
            with self.subTest(prompt=prompt):
                plan = self.plan(stage=stage, prompt=prompt)
                paths = [item["path"] for item in plan["items"] if reference in item["resource_paths"]]
                self.assertEqual(paths, [routing.H5_RESKIN] if expected else [])

    def test_creator_is_only_selected_for_explicit_review_and_remains_reference(self):
        project = self.project(framework="cocos-web")
        self.assertNotIn(routing.CREATOR, self.plan(project, "code")["selected_paths"])
        self.assertNotIn(routing.CREATOR, self.plan(project, "code", "使用 Cocos Creator")["selected_paths"])
        result = self.plan(project, "code", "审查 Cocos Creator 工程规范")
        self.assertIn(routing.CREATOR, result["selected_paths"])
        self.assertEqual(next(item for item in result["items"] if item["path"] == routing.CREATOR)["usage"], "reference")
        self.assertTrue(any("先体检" in warning and "不能推断使用 CFW" in warning for warning in result["warnings"]))
        self.assertNotIn(routing.CREATOR, self.plan(project, "code", "不用 Creator，只检查现有规范")["selected_paths"])

    def test_creator_intent_accepts_adjacent_chinese_but_not_identifier_suffixes(self):
        """真实 REST 预览发现 Unicode 单词边界会漏掉中文紧邻的 Creator，不能靠给用户输入补空格修复。"""
        for prompt in ["审查Creator工程规范", "Cocos Creator工程体检", "附录审查Creator工程规范，并整理托管小游戏采集流程的输入与验收要求。"]:
            with self.subTest(prompt=prompt):
                self.assertIn(routing.CREATOR, self.plan(stage="prototype", prompt=prompt)["selected_paths"])
        for prompt in ["审查CreatorX工程规范", "审查MyCreator工程规范", "审查Creator_model工程规范"]:
            with self.subTest(prompt=prompt):
                self.assertNotIn(routing.CREATOR, self.plan(stage="prototype", prompt=prompt)["selected_paths"])

    def test_auto_inclusions_exclusions_and_manual_override_are_explicit(self):
        automatic = self.plan(stage="art", include_paths=["custom/SKILL.md", routing.ART], exclude_paths=[routing.ART])
        self.assertIn(routing.ART, automatic["recommended_paths"])
        self.assertNotIn(routing.ART, automatic["selected_paths"])
        self.assertIn("custom/SKILL.md", automatic["selected_paths"])
        self.assertEqual(next(item for item in automatic["items"] if item["path"] == "custom/SKILL.md")["source"], "manual")
        manual = self.plan(stage="art", mode="manual", include_paths=[routing.ART_STYLE, routing.ART_STYLE])
        self.assertEqual(manual["selected_paths"], [routing.ART_STYLE])
        self.assertEqual(manual["items"][0]["source"], "manual")
        self.assertIn(routing.GENERAL, manual["recommended_paths"])
        self.assertEqual(self.plan(mode="manual")["selected_paths"], [])

    def test_deleted_auto_candidates_are_visible_as_warnings_and_not_restored(self):
        skills = [item for item in self.skills if item["path"] != routing.ART_STYLE]
        result = routing.plan_skill_selection(self.project(), "art", "", skills)
        self.assertNotIn(routing.ART_STYLE, result["selected_paths"])
        self.assertTrue(any(routing.ART_STYLE in warning and "已跳过" in warning for warning in result["warnings"]))
        with self.assertRaisesRegex(ValueError, "不存在"):
            routing.plan_skill_selection(self.project(), "art", "", skills, include_paths=[routing.ART_STYLE])

    def test_manual_special_skills_still_show_capability_limits(self):
        result = self.plan(mode="manual", include_paths=[routing.COCOS, routing.CREATOR, "gpt52-vision-router/SKILL.md", routing.HARVEST])
        self.assertTrue(all(item["usage"] == "reference" for item in result["items"]))
        self.assertTrue(any("不会切换模型" in warning for warning in result["warnings"]))
        self.assertTrue(any("当前项目未配置 Cocos" in warning for warning in result["warnings"]))

    def test_invalid_inputs_and_legacy_configuration_do_not_guess_cocos(self):
        for arguments in [{"stage": "unknown"}, {"mode": "other"}, {"include_paths": ["../secret"]}, {"exclude_paths": ["missing/SKILL.md"]}]:
            with self.subTest(arguments=arguments), self.assertRaises(ValueError):
                self.plan(**arguments)
        legacy = {"brief": "旧项目的名字包含 Cocos，但尚无技术配置"}
        result = self.plan(legacy, "code")
        self.assertEqual(result["selected_paths"], [routing.GENERAL])
        self.assertEqual(result["context"]["framework_id"], "")

    def test_planning_is_deterministic_and_does_not_mutate_inputs(self):
        project = self.project("physics", "cocos-web", {"idea": "玩法时机", "scope": ["规范", "换皮"]})
        original_project, original_skills = copy.deepcopy(project), copy.deepcopy(self.skills)
        first = self.plan(project, "test")
        self.assertEqual(first, self.plan(project, "test"))
        self.assertEqual(project, original_project)
        self.assertEqual(self.skills, original_skills)


if __name__ == "__main__":
    unittest.main()
