"""按本次任务选择模型可见的工具；旧检查点和真实执行边界分别验证。"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.services import art_image
from app.services.workflow import unity_assets
from app.services.workflow.tools import create_workflow_tools


class ToolScopeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.workspace = self.root / "game"
        self.workspace.mkdir()
        self.run = {"context_version": 2, "id": "trial", "stage": "prototype", "execution_mode": "workflow"}
        self.events = []

    def tools(self, **fields):
        run = {**self.run, **fields}
        tools = create_workflow_tools(root=self.root, knowledge_dir=self.root / "knowledge",
                                      workspace=self.workspace, run=run, load_run=lambda: run,
                                      emit=lambda *args: self.events.append(args),
                                      skill_input_dir=self.root / "inputs/trial/skills")
        result = {item.name: item for item in tools}
        self.assertEqual(len(tools), len(result))
        return result

    def test_legacy_checkpoint_retains_tools_new_prototype_needs_only_selected_inputs(self):
        old = self.tools(context_version=None)
        self.assertTrue({"read_reference", "read_skill", "read_skill_resource", "read_game_knowledge",
                         "generate_art_image", "run_validation", "prepare_web_runtime",
                         "list_reference_archive", "process_art_image"} <= old.keys())
        self.assertEqual(set(self.tools()), {"request_user_input", "inspect_assets"})
        entry = {"path": "design/SKILL.md"}
        self.run.update(skill_paths=[entry["path"]], skill_snapshot=[entry], skill_resources=[entry],
                        knowledge_snapshot=[{"path": "genre/docs/brief.md"}])
        self.assertEqual(set(self.tools()), {"request_user_input", "inspect_assets", "save_skill",
                                             "read_skill", "read_game_knowledge"})
        # 精简入口即使没有额外文件，也需要能按原路径取回完整正文。
        self.assertIn("read_skill_resource", self.tools(skill_snapshot=[{**entry, "source_sha256": "a" * 64}]))
        self.assertIn("read_skill_resource", self.tools(skill_resources=[entry, {"path": "design/guide.md"}]))

    def test_files_archives_and_directories_use_corresponding_readers(self):
        folder = self.root / "ref" / "mixed"
        folder.mkdir(parents=True)
        (folder / "guide.md").write_text("原始资料", encoding="utf-8")
        plain = self.tools(references=["ref/mixed/guide.md"])
        self.assertEqual(plain["read_reference"].invoke({"path": "mixed/guide.md"}), "原始资料")
        archive = {"list_reference_archive", "read_reference_archive", "extract_reference_asset"}
        self.assertTrue(archive.isdisjoint(plain))
        only_zip = self.tools(references=["mixed/Foo.ZIP"])
        self.assertTrue(archive <= only_zip.keys())
        self.assertNotIn("read_reference", only_zip)
        for refs in (["mixed"], ["mixed/guide.md", "mixed/Foo.ZIP"]):
            self.assertTrue(archive | {"read_reference"} <= self.tools(references=refs).keys())

    async def test_image_access_depends_on_stage_user_intent_and_configured_service(self):
        art = {"generate_art_image", "process_art_image"}
        for stage in ("prototype", "code", "test"):
            self.assertTrue(art.isdisjoint(self.tools(stage=stage)))
        self.run.update(stage="art", capabilities={"image_generation": True})
        self.assertTrue(art <= self.tools().keys())
        self.assertNotIn("run_validation", self.tools())
        self.assertNotIn("prepare_web_runtime", self.tools())
        offline = self.tools(capabilities={"image_generation": False})
        self.assertIn("process_art_image", offline)
        self.assertNotIn("generate_art_image", offline)
        self.run.update(stage="code", execution_mode="standalone", include_art=True)
        self.assertTrue(art <= self.tools().keys())
        # 即使已保留工具引用，调用前仍检查禁止生图的约束，不能产生费用。
        context = {"image_generation": True}
        self.run.update(skill_selection={"context": context})
        issued = self.tools()["generate_art_image"]
        context["image_generation"] = False
        self.assertNotIn("generate_art_image", self.tools())
        self.assertIn("process_art_image", self.tools())
        with patch.object(art_image, "generate", new_callable=AsyncMock) as upstream:
            with self.assertRaisesRegex(ValueError, "不使用生图"):
                await issued.ainvoke({"prompt": "背景图", "destination": "assets/bg.png"})
            upstream.assert_not_awaited()

    def test_imported_and_new_projects_keep_the_correct_validation_path(self):
        self.run.update(execution_mode="standalone")
        imported = {"engine": "static-web"}
        validation = {"run_validation", "validate_imported_project", "prepare_web_runtime",
                      "prepare_import_browser", "preview_imported_art", "probe_import_gameplay"}
        for stage in ("art", "code"):
            for source, build in ((None, "run_validation"), (imported, "validate_imported_project")):
                with self.subTest(stage=stage, source=source):
                    self.run.update(stage=stage, source_import=source)
                    self.assertTrue(validation.isdisjoint(self.tools(verification="none")))
                    self.assertEqual(validation.intersection(self.tools(verification="basic")), {build})
        for stage in ("code", "test"):
            local = self.tools(stage=stage, source_import=None)
            self.assertTrue({"run_validation", "prepare_web_runtime"} <= local.keys())
            bound = self.tools(stage=stage)
            self.assertTrue({"validate_imported_project", "prepare_import_browser"} <= bound.keys())
            self.assertFalse({"run_validation", "prepare_web_runtime"}.intersection(bound))
        preview = self.tools(stage="test", runtime_only=True, interpreter_reason="reskin")
        self.assertEqual(validation.intersection(preview), {"prepare_import_browser", "probe_import_gameplay"})
        self.assertIn("inspect_import_runtime", preview)
        self.assertTrue({"generate_art_image", "process_art_image", "replace_imported_texture", "apply_asset_mapping",
                         "batch_inspect_assets", "batch_update_game_config"}.isdisjoint(preview))

    def test_recovered_code_only_keeps_original_art_even_during_art_review(self):
        receipt = {"requested_stage": "art"}
        imported = {"engine": "static-web", "origin": {"recovery": receipt}}
        self.run.update(stage="art", source_import=imported, link_pipeline=True, interpreter_reason="reskin")
        art = self.tools()
        self.assertIn("replace_imported_texture", art)
        self.assertNotIn("apply_asset_mapping", art)
        # 只改代码时本阶段仅核对原图，不允许绕过阶段入口直接执行贴图替换。
        receipt["requested_stage"] = "code"
        review = self.tools()
        self.assertIn("inspect_assets", review)
        self.assertTrue({"generate_art_image", "process_art_image", "replace_imported_texture",
                         "apply_asset_mapping"}.isdisjoint(review))
        with self.assertRaisesRegex(ValueError, "仅允许在美术"):
            art["replace_imported_texture"].invoke({"candidate": "a.png", "destination": "b.png",
                                                    "expected_sha256": "0" * 64})

    def test_unity_export_and_batch_mapping_respect_import_scope(self):
        profile = {"source_engine": "unity", "unity_data_paths": ["Build/data.unityweb"]}
        self.run.update(source_import={"engine": "static-web", "engine_profile": profile}, execution_mode="standalone")
        with patch.object(unity_assets, "available", return_value=True):
            self.assertIn("export_unity_web_assets", self.tools())
            self.assertNotIn("export_unity_web_assets", self.tools(stage="test"))
            self.assertIn("export_unity_web_assets", self.tools(stage="code", skill_paths=[unity_assets.SKILL]))
            self.assertNotIn("export_unity_web_assets", self.tools(source_import={"engine": "static-web"}))
        with patch.object(unity_assets, "available", return_value=False):
            self.assertNotIn("export_unity_web_assets", self.tools(stage="art"))
        self.run.update(stage="code", interpreter_reason="reskin", verification="none")
        mapping = {"replace_imported_texture", "apply_asset_mapping"}
        self.assertTrue(mapping.isdisjoint(self.tools()))
        self.assertTrue(mapping | {"batch_inspect_assets", "batch_update_game_config"} <= self.tools(include_art=True).keys())

    def test_large_inventory_returns_summary_but_keeps_hashes_for_audit_and_targeted_reads(self):
        for i in range(41):
            (self.workspace / f"{i}.json").write_text("{}", encoding="utf-8")
        inspect = self.tools(stage="art")["inspect_assets"]
        overview = json.loads(inspect.invoke({}))
        self.assertEqual(overview["count"], 41)
        self.assertLess(len(overview["examples"]), 41)
        recorded = self.events[-1][2]["assets"]
        self.assertEqual(len(recorded), 41)
        target = recorded[-1]
        self.assertEqual(json.loads(inspect.invoke({"paths": [target["path"]]})), [target])
