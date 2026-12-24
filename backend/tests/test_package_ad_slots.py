"""在现有静态工程的盘点、构建和交付路径验证广告位约束。"""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from app.services.workflow import engine, package_optimizer, package_audit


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
        self.before = package_optimizer.inspect_package(self.game, self.run, [])["ads"]
        self.run["events"].append({"type": "ad_inventory", "data": self.before})

    def test_identifies_dynamic_and_inline_providers_without_matching_fonts_or_labels(self):
        self.assertEqual(self.before, {"files": ["main.js"], "types": ["rewarded"], "existing": {}})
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
        with self.assertRaisesRegex(ValueError, "旧广告"):
            package_optimizer.stage_for_run(self.game, self.run)
        self.script.write_text("const bonus = 1")
        with self.assertRaisesRegex(ValueError, "ad-slots"):
            package_optimizer.stage_for_run(self.game, self.run)
        self.manifest.write_text(json.dumps({"slots": [self.slot]}))
        with self.assertRaisesRegex(ValueError, "GameAdProvider"):
            package_optimizer.stage_for_run(self.game, self.run)
        self.script.write_text("const provider = globalThis.GameAdProvider, id = 'bonus'")
        with self.assertRaisesRegex(ValueError, "GameAdProvider"):
            package_optimizer.stage_for_run(self.game, self.run)
        self.script.write_text("globalThis.GameAdProvider?.show({id:'bonus',type:'rewarded'})")
        result = package_optimizer.stage_for_run(self.game, self.run)
        self.assertEqual(result["ad_slots"], [self.slot])
        self.script.write_text("sdk.ad.requestAd('rewarded', handlers)")
        with self.assertRaisesRegex(ValueError, "旧广告"):
            package_optimizer.stage_for_run(self.game, self.run)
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
        self.run["events"] += [{"seq": 3, "type": "ad_inventory", "data": inventory}]
        self.run["revision_start_seq"] = 2
        self.manifest.unlink()
        with self.assertRaisesRegex(ValueError, "已有"):
            package_optimizer.stage_for_run(self.game, self.run)
        for stage, mode, enabled in (("art", "workflow", False), ("art", "standalone", True),
                                     ("code", "workflow", True), ("test", "workflow", True), ("prototype", "workflow", False)):
            current = {**self.run, "stage": stage, "execution_mode": mode}
            self.assertEqual(package_audit.requires_ad_cleanup(current), enabled)
            self.assertFalse(package_audit.requires_ad_cleanup({**current, "runtime_only": True}))
        self.assertFalse(package_audit.requires_ad_cleanup({"stage": "code"}))
