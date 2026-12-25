"""广告盘点和全量占位核对均是只读专项，普通构建不附加广告策略。"""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from app.services.workflow import ad_tools, engine, package_optimizer, package_audit, tools, skill_routing


class AdSlotsTests(TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(engine, "STORE", self.root / "backend/data/workflow"))
        self.game = self.root / "games/demo"
        self.game.mkdir(parents=True)
        self.page = self.game / "index.html"
        self.page.write_text('<script src="./main.js"></script>')
        self.script = self.game / "main.js"
        self.script.write_text("sdk.ad.requestAd('rewarded', handlers)")
        self.manifest = self.game / "ad-slots.json"
        self.slot = {"id": "bonus", "type": "rewarded", "file": "main.js", "trigger": "双倍金币"}
        self.run = {"id": "r", "ad_policy": "placeholders-v1", "package_policy": "h5-v1",
                    "stage": "code", "execution_mode": "standalone",
                    "source_import": {"entry": "index.html", "output_dir": "", "engine": "static-web"},
                    "events": []}
        self.audit = ad_tools.create_ad_audit_tool(self.game, self.emit, lambda: self.run)

    def emit(self, kind, message, data):
        self.run["events"].append({"seq": len(self.run["events"]) + 1, "type": kind, "data": data})

    def inspect(self):
        return json.loads(self.audit.invoke({"action": "inspect"}))

    def verify(self):
        return json.loads(self.audit.invoke({"action": "check_slots"}))

    def test_legacy_policy_and_prior_failure_never_force_cleanup_in_normal_build(self):
        # 重现改榜单的旧任务。SDK 和空位清单都应原样保留，不扫描或重写。
        self.run["prompt"] = "新增排行榜"
        self.run["last_error"] = "发现旧广告 SDK、投放地址或调用，需移除并保留空广告位"
        self.run["events"] = [{"type": "ad_inventory", "data": {"files": ["main.js"]}}]
        with patch.object(package_audit, "ad_inventory", side_effect=AssertionError("不应盘点")), \
                patch.object(package_audit, "check_ad_slots", side_effect=AssertionError("不应启用全量占位检查")):
            self.assertNotIn("ads", package_optimizer.inspect_package(self.game, self.run, []))
            result = package_optimizer.stage_for_run(self.game, self.run)
        self.assertNotIn("ad_slots", result)
        build = self.game / ".game-agent/build"
        self.assertEqual((build / "main.js").read_bytes(), self.script.read_bytes())
        self.assertFalse((build / "ad-slots.json").exists())

    def test_only_selected_skill_exposes_readonly_audit(self):
        for paths, readonly, stage, enabled in [
            ([], False, "code", False), ([skill_routing.GAME_ADS], True, "test", False),
            ([skill_routing.GAME_ADS], False, "art", False), ([skill_routing.GAME_ADS], False, "code", True),
            ([skill_routing.GAME_ADS], False, "test", True),
        ]:
            run = dict(self.run, skill_paths=paths, runtime_only=readonly, stage=stage, context_version=2)
            registered = tools.create_workflow_tools(root=self.root, knowledge_dir=self.root / "knowledge",
                workspace=self.game, run=run, emit=self.emit, load_run=lambda: run)
            self.assertEqual("audit_game_ads" in {item.name for item in registered}, enabled)

    def test_identifies_dynamic_and_inline_providers_without_matching_fonts_or_labels(self):
        self.assertEqual(self.inspect(), {"target": "source", "files": ["main.js"], "types": ["rewarded"], "existing": {}})
        for sample in ('src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js"',
                       'script.src="https://sdk.crazygames.com/crazygames-sdk-v3.js"',
                       'src="//cdn.example.com/adsdk.1.js"', 'PokiSDK.rewardedBreak()',
                       "gdsdk.showAd('rewarded')", "adBreak({type:'reward'})",
                       'SDK.api.banner.requestBanner({})', 'adsbygoogle.push({})',
                       'fetch("https://ads.example.net/banner")'):
            with self.subTest(sample=sample):
                self.script.write_text(sample)
                self.assertEqual(package_audit.ad_inventory(self.game, ["main.js"])["files"], ["main.js"])
        self.script.write_text("""// sdk.ad.requestAd()
const key="ad.watch",path="lib/ads.lua",url="https://fonts.googleapis.com/css2?family=Rubik";""")
        (self.game / "import-check.mjs").write_text("sdk.ad.requestAd('rewarded')")
        self.assertEqual(package_audit.ad_inventory(self.game, ["main.js", "import-check.mjs"])["files"], [])

    def test_missing_or_inert_slot_cannot_replace_real_connection(self):
        self.inspect()
        with self.assertRaisesRegex(ValueError, "广告 SDK"):
            self.verify()
        self.script.write_text("const bonus = 1")
        with self.assertRaisesRegex(ValueError, "ad-slots"):
            self.verify()
        self.manifest.write_text(json.dumps({"slots": [self.slot]}))
        with self.assertRaisesRegex(ValueError, "GameAdProvider"):
            self.verify()
        self.script.write_text("const provider = globalThis.GameAdProvider, id = 'bonus'")
        with self.assertRaisesRegex(ValueError, "GameAdProvider"):
            self.verify()
        self.script.write_text("globalThis.GameAdProvider?.show({id:'bonus',type:'rewarded'})")
        self.assertEqual(self.verify()["slots"], [self.slot])
        package_optimizer.stage_for_run(self.game, self.run)
        self.script.write_text("sdk.ad.requestAd('rewarded', handlers)")
        self.inspect()
        with self.assertRaisesRegex(ValueError, "广告 SDK"):
            self.verify()
        self.assertIn("GameAdProvider", (self.game / ".game-agent/build/main.js").read_text())

    def test_invalid_slot_file_can_be_repaired_but_cannot_be_ignored(self):
        self.manifest.write_text("{")
        names = ["main.js", "ad-slots.json"]
        inventory = package_audit.ad_inventory(self.game, names)
        self.assertIn("ad-slots.json", inventory["files"])
        self.script.write_text("console.log('运行')")
        with self.assertRaises(ValueError):
            package_audit.check_ad_slots(self.game, names, self.run)
        self.manifest.unlink()
        with self.assertRaisesRegex(ValueError, "已识别原广告"):
            package_audit.check_ad_slots(self.game, ["main.js"], {"events": [{"type": "ad_inventory", "data": inventory}]})

    def test_revisions_preserve_slots_and_readonly_has_no_cleanup(self):
        self.manifest.write_text(json.dumps({"slots": [self.slot]}))
        self.script.write_text("globalThis.GameAdProvider?.show({id:'bonus'})")
        inventory = package_audit.ad_inventory(self.game, ["ad-slots.json", "main.js"])
        self.run["events"] = [{"seq": 1, "type": "resumed"}, {"seq": 2, "type": "resumed"}, {"seq": 3, "type": "ad_inventory", "data": inventory}]
        self.run["revision_start_seq"] = 2
        self.manifest.unlink()
        with self.assertRaisesRegex(ValueError, "已有"):
            self.verify()
        self.run.update(milestone_start_seq=3)
        self.assertEqual(package_audit.initial_ads(self.run), {})
        with self.assertRaisesRegex(ValueError, "先用 inspect"):
            self.verify()
        self.inspect()
        self.assertEqual(package_audit.initial_ads(self.run)["existing"], {})
