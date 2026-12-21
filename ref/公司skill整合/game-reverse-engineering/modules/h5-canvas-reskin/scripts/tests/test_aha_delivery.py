"""Synthetic fixtures only. No host, network, ads or real-device calls."""
import copy
import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "render_workbench.py"
spec = importlib.util.spec_from_file_location("wb", SCRIPT)
wb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wb)
gate = wb.delivery


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.state = {"project_id": "test", "revision": 1, "iteration": {"selected": []}}
        self.zip = self.dir / "game.zip"
        with zipfile.ZipFile(self.zip, "w") as z:
            z.writestr("index.html", "synthetic fixture")
        self.info = gate.archive_info(self.zip)
        self.data = gate.template(self.state, self.info)
        (self.dir / "fixture.txt").write_text("simulated example", encoding="utf8")

    def assess(self):
        return gate.assess(self.state, self.info, self.data, self.dir)

    def fill(self):
        for group in ("checks", "languages", "devices"):
            for row in self.data[group].values():
                row.update(status="PASS", evidence=["fixture.txt"])
        for row in self.data["devices"].values():
            row.update(model="synthetic", physical=True, aha_host=True, offline=True, cold_ms=[5000, 7000],
                       p95_frame_ms=30, peak_pss_mb=200)

    def test_exact_bytes(self):
        for size, status in [(9999999, "PASS"), (10000000, "OPTIMIZE"),
                             (19999999, "OPTIMIZE"), (20000000, "FAIL"), (20000001, "FAIL")]:
            self.assertEqual(gate.budget(size), status)
        self.fill()
        self.info.update(budget=gate.budget(10000000))
        self.assertEqual(self.assess()["status"], "PASS")
        self.info.update(budget=gate.budget(20000000))
        self.assertEqual(self.assess()["status"], "FAIL")

    def test_archive_identity_invalid_and_empty_zip(self):
        self.assertEqual(self.info["bytes"], self.zip.stat().st_size)
        self.data["zip_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.assess()
        self.zip.write_bytes(b"broken")
        with self.assertRaises(ValueError):
            gate.archive_info(self.zip)
        with zipfile.ZipFile(self.zip, "w"):
            pass
        with self.assertRaises(ValueError):
            gate.archive_info(self.zip)

    def test_thirteen_languages_and_rtl(self):
        self.assertEqual(set(self.data["languages"]), set("en zh es pt fr ur hi ru ar id th tr bn".split()))
        self.assertEqual({k for k, v in self.data["languages"].items() if v["direction"] == "rtl"}, {"ar", "ur"})
        self.fill()
        self.assertEqual(self.assess()["status"], "PASS")
        self.data["languages"]["ur"]["direction"] = "ltr"
        self.assertEqual(self.assess()["status"], "PENDING")
        self.data["languages"].pop("ur")
        self.assertEqual(self.assess()["status"], "PENDING")

    def test_both_physical_devices_and_cold_limit(self):
        self.fill()
        row = self.data["devices"]["2"]
        row["cold_ms"].append(7001)
        self.assertEqual(self.assess()["status"], "FAIL")
        row["cold_ms"] = [7000]
        self.assertEqual(self.assess()["status"], "PASS")
        for key in ("offline", "physical", "aha_host"):
            row[key] = False
            self.assertEqual(self.assess()["status"], "PENDING")
            row[key] = True
        row["physical_ram_gb"] = 1
        self.assertEqual(self.assess()["status"], "PENDING")
        del self.data["devices"]["2"]
        self.assertEqual(self.assess()["status"], "PENDING")

    def test_selected_rewards_cannot_skip_and_probes_always_required(self):
        self.fill()
        for key, fid in [("online_gift", "online-gift"), ("online_time", "online-time"), ("rewarded", "rewarded-trial")]:
            row = self.data["checks"][key]
            row.update(status="NA", present=False, reason="absent in this test build")
            self.assertEqual(self.assess()["status"], "PASS")
            self.state["iteration"]["selected"] = [fid]
            self.assertEqual(self.assess()["status"], "PENDING")
            self.state["iteration"]["selected"] = []
        self.data["checks"]["network"].update(status="NA", present=False, reason="missing")
        self.assertEqual(self.assess()["status"], "PENDING")

    def test_missing_evidence_and_new_revisions(self):
        self.assertEqual(self.assess()["status"], "PENDING")
        self.fill()
        self.data["checks"]["host_language"]["evidence"] = ["absent.txt"]
        self.assertEqual(self.assess()["status"], "PENDING")
        self.state["aha_audit"] = dict(self.assess(), revision=1)
        baseline = copy.deepcopy(self.state)
        self.assertTrue(gate.panel(self.state)["report"])
        self.assertEqual(baseline, self.state)
        self.state["revision"] = 2
        self.assertTrue(gate.panel(self.state)["stale"])
        self.assertIsNone(gate.panel(self.state)["report"])
        self.state["delivery_target"] = "h5"
        self.assertIsNone(gate.panel(self.state))


if __name__ == "__main__":
    unittest.main()
