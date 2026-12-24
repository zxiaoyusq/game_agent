"""静态 H5 工具跨阶段复用、失败回滚、交付验证和只读边界。"""

import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from app.services.workflow import (
    artifact_snapshots, engine, import_runtime, import_tools, package_optimizer, project_imports, publishing, remote,
)
from app.services.workflow.package_report import write_package_report
from app.services.workflow.workspace import source_snapshot


class PackageIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = project_imports.storage(self.root).parent
        self.enterContext(patch.object(engine, "STORE", self.store))
        self.game = self.root / "games" / ("1" * 32)
        self.game.mkdir(parents=True)
        self.cover = "public/assets/ui/cover.png"
        self.draft = "public/assets/draft.png"
        self.protected = "public/assets/keep.png"
        data = io.BytesIO()
        Image.new("RGBA", (128, 128), (48, 82, 124, 170)).save(data, format="PNG", compress_level=0)
        self.raw = data.getvalue()
        archive = self.root / "source.zip"
        with zipfile.ZipFile(archive, "w") as original:
            original.writestr("index.html", f'<img src="{self.cover}"><script src="assets.js"></script>')
            original.writestr("assets.js", "const source = 'public/assets/maps/' + name + '.png'")
            for path in (self.cover, self.draft, self.protected, "public/assets/maps/hidden.png"):
                original.writestr(path, self.raw)

        async def upload():
            yield archive.read_bytes()

        uploaded = await project_imports.upload_project(self.root, "mcp:alice", "input.zip", "test", upload())
        self.settings = project_imports.materialize(self.root, "mcp:alice", {
            "upload_id": uploaded["upload_id"], "project_root": "", "preserve_paths": [self.protected],
        }, self.game, self.game.name)
        self.run = {"stage": "code", "id": "source", "project_id": self.game.name, "source_import": self.settings,
                    "package_policy": "h5-v1", "execution_mode": "standalone", "events": [], "auto_publish": False}
        self.build = import_runtime.build_directory(self.game)

    def tools(self, run):
        def emit(kind, message, data):
            run["events"].append({"type": kind, "data": data})

        return {t.name: t for t in import_tools.create_import_tools(self.root, self.game, run, emit)}

    def select(self):
        result = self.tools(self.run)["optimize_game_assets"].invoke({
            "runtime_images": ["public/assets/ui/*.png"], "prune": True, "compress": [self.cover],
        })
        return json.loads(result)["plan"]

    async def build_for(self, run):
        return json.loads(await self.tools(run)["validate_imported_project"].ainvoke({"action": "build"}))

    async def test_only_package_playthrough_gets_longer_default_timeout(self):
        # 未暂存构建时只执行项目脚本，便于独立断言两种任务传给构建服务的命令时限。
        pipeline = dict(self.run, execution_mode="workflow", stage="test")
        for run, args, expected in [
            (self.run, {"action": "check"}, 600),
            (pipeline, {"action": "check"}, 600),
            (self.run, {"action": "check", "timeout_seconds": 45}, 45),
            (pipeline, {"action": "check", "timeout_seconds": 900}, 600),
            (self.run, {"action": "test"}, 300),
            (dict(self.run, package_policy=None), {"action": "check"}, 300),
        ]:
            with self.subTest(mode=run["execution_mode"], args=args, expected=expected):
                with patch.object(import_runtime, "execute", return_value={"exit_code": 1, "output": "模拟结束"}) as execute:
                    await self.tools(run)["validate_imported_project"].ainvoke(args)
                execute.assert_awaited_once()
                self.assertEqual(execute.await_args.kwargs["timeout"], expected)

    async def test_both_routes_rebuild_and_deliver_identical_validated_files(self):
        original = source_snapshot(self.game)
        plan = self.select()
        self.assertEqual(plan["prune_count"], 1)
        standalone = await self.build_for(self.run)
        self.assertEqual(standalone["exit_code"], 0, standalone)
        self.assertEqual(standalone["staging"]["package"]["compressed_count"], 1)
        self.assertFalse((self.build / self.draft).exists())
        self.assertEqual((self.build / self.protected).read_bytes(), self.raw)
        self.assertTrue((self.build / "public/assets/maps/hidden.png").exists())
        self.assertLess((self.build / self.cover).stat().st_size, len(self.raw))
        self.assertEqual({p: sha for p, sha in source_snapshot(self.game).items() if p in original}, original)
        # 正式测试只继承已确认的方案指纹，不能自行选择其他压缩范围。
        test = dict(self.run, id="accept", stage="test", execution_mode="workflow", events=[],
                    package_plan_sha256=package_optimizer.plan_digest(self.run))
        final = await self.build_for(test)
        self.assertEqual(final["build_sha256"], standalone["build_sha256"])
        import_tools.write_import_archive(self.game, {}, store=self.store, settings=self.settings,
                                          verified_sources=source_snapshot(self.game))
        with self.assertRaisesRegex(ValueError, "双端"):
            import_tools.write_runtime_archive(self.game, test)
        test["events"].append({"type": "validation_completed", "data": {
            "attempt": 1, "command": "import:check", "exit_code": 0, "build_sha256": final["build_sha256"]}})
        receipt = import_tools.write_runtime_archive(self.game, test)
        report = write_package_report(self.game, test, receipt, store=self.store)
        self.assertLess(report["runtime_bytes"], report["project_bytes"])
        self.assertEqual(report["source_bytes"], (self.root / "source.zip").stat().st_size)
        self.assertEqual(report["optimization"]["pruned_count"], 1)
        with zipfile.ZipFile(self.game / "releases/modified-project.zip") as full:
            self.assertEqual(full.read(self.draft), self.raw)
            self.assertIn(package_optimizer.PLAN, full.namelist())
        with zipfile.ZipFile(self.game / "releases/game-h5.zip") as runtime:
            self.assertNotIn(self.draft, runtime.namelist())
            self.assertNotIn(package_optimizer.PLAN, runtime.namelist())
            self.assertEqual(runtime.read(self.cover), (self.build / self.cover).read_bytes())
        # 双端通过后仍要防止交付前临时替换构建。
        (self.build / self.cover).write_bytes(self.raw)
        with self.assertRaisesRegex(ValueError, "双端"):
            import_tools.write_runtime_archive(self.game, test)

    async def test_stale_plan_rollback_and_new_dependency_recheck(self):
        self.select()
        self.assertEqual((await self.build_for(self.run))["exit_code"], 0)
        code = self.game / "assets.js"
        code.write_text(f"const draft = '{self.draft}'")
        result = await self.build_for(self.run)
        self.assertEqual(result["staging"]["package"]["pruned_count"], 0)
        self.assertTrue((self.build / self.draft).is_file())
        valid = publishing.build_manifest(self.game)
        (self.game / self.cover).write_bytes(b"changed")
        self.assertEqual((await self.build_for(self.run))["exit_code"], 1)
        self.assertEqual(publishing.build_manifest(self.game), valid)
        (self.game / package_optimizer.PLAN).write_text("{}")
        self.assertEqual((await self.build_for(self.run))["exit_code"], 1)
        with self.assertRaisesRegex(ValueError, "不能覆盖"):
            self.select()

    async def test_no_implicit_authorization_or_cross_stage_mutation(self):
        initial = source_snapshot(self.game)
        audit = json.loads(self.tools(self.run)["analyze_package_size"].invoke({}))
        self.assertEqual(audit["candidates_count"], 0)
        self.assertEqual(source_snapshot(self.game), initial)
        for stage in ("prototype", "art", "code", "test"):
            tools = self.tools(dict(self.run, stage=stage))
            self.assertIn("analyze_package_size", tools)
            self.assertEqual("optimize_game_assets" in tools, stage in {"code", "art"})
            self.assertEqual("bake_game_assets" in tools, stage == "code")
        for flags in ({"runtime_only": True}, {"package_policy": None}, {"verification": "none"},
                      {"verification": "basic"}):
            tools = self.tools(dict(self.run, **flags))
            self.assertNotIn("optimize_game_assets", tools)
            self.assertNotIn("bake_game_assets", tools)
        for name in ("../cover.png", "/cover.png", self.protected, "public/*/*.png"):
            with self.assertRaises(ValueError):
                self.tools(self.run)["optimize_game_assets"].invoke({"runtime_images": [name], "compress": [name]})
        self.select()
        # 只上传同名有效清单不能授权删除；该任务需显式重新登记。
        result = await self.build_for(dict(self.run, events=[]))
        self.assertEqual(result["staging"]["package"]["pruned_count"], 0)
        self.assertTrue((self.build / self.draft).is_file())
        self.assertEqual((self.build / self.cover).read_bytes(), self.raw)

    async def test_workflow_handoff_keeps_original_test_manifest_as_a_separate_download(self):
        name = "workflow/art-manifest.json"
        path = self.game / name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(b'{"assets":[]}')
        original = hashlib.sha256(path.read_bytes()).hexdigest()
        self.run.update(stage="test", execution_mode="workflow", initial_snapshot={name: original},
                        events=[{"type": "package_verified", "data": {}}])

        def records():
            return artifact_snapshots.collect_artifacts(self.store, self.run["id"], self.run, self.game,
                paths=[], after={name: hashlib.sha256(path.read_bytes()).hexdigest()}, deliver_source_archive=True)

        self.assertEqual([a["path"] for a in records()], [name])
        self.run["execution_mode"] = "standalone"
        self.assertEqual(records(), [])
        self.run["execution_mode"] = "workflow"
        path.write_bytes(b'{}')
        self.assertEqual(records(), [])

    async def test_missing_map_in_preview_does_not_replace_last_valid_zip(self):
        self.run.update(stage="art")
        import_tools.write_import_archive(self.game, {}, store=self.store, settings=self.settings)
        import_tools.write_runtime_archive(self.game, self.run)
        target = self.game / "releases/game-h5.zip"
        previous = target.read_bytes()
        (self.game / "assets.js").write_text("const map = 'maps/missing.glb'")
        with self.assertRaisesRegex(ValueError, "maps/missing.glb"):
            import_tools.write_runtime_archive(self.game, self.run)
        self.assertEqual(target.read_bytes(), previous)

    async def test_art_preview_is_labelled_and_failed_archives_are_hidden(self):
        self.run.update(stage="art")
        self.select()
        import_tools.write_import_archive(self.game, {}, store=self.store, settings=self.settings)
        receipt = import_tools.write_runtime_archive(self.game, self.run)
        report = write_package_report(self.game, self.run, receipt, store=self.store)
        self.assertEqual(report["verification"], "art-preview")
        self.assertEqual(report["optimization"]["compressed_count"], 1)
        self.run["events"].append({"type": "package_verified", "data": {}})
        paths = ["releases/" + p.name for p in (self.game / "releases").iterdir()]
        hashes = {p: hashlib.sha256((self.game / p).read_bytes()).hexdigest() for p in paths}
        artifacts = artifact_snapshots.collect_artifacts(self.store, self.run["id"], self.run, self.game,
            paths=paths.copy(), after=hashes, deliver_source_archive=True)
        delivery = remote._standalone_delivery(dict(self.run, artifacts=artifacts), "http://localhost/mcp")
        self.assertEqual(delivery["items"][0]["path"], "releases/game-h5.zip")
        self.assertEqual(delivery["verification"], "art-preview")
        self.assertEqual(artifact_snapshots.collect_artifacts(self.store, "failed", self.run, self.game,
            paths=paths.copy(), after=hashes, deliver_source_archive=False), [])

    def test_import_intent_requires_execution(self):
        self.assertTrue(project_imports.explicit_import_intent("帮我把上传的 H5 工程做包体优化"))
        self.assertFalse(project_imports.explicit_import_intent("如何对上传的 H5 工程做包体优化？"))
        self.assertFalse(project_imports.explicit_import_intent("上传的 H5 工程只分析包体优化方案"))
        self.assertFalse(project_imports.explicit_import_intent("不要给上传的工程做包体优化"))
