"""Behavioral gates for the optional AHA feature planning track."""
import copy
import importlib.util
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "render_workbench.py"
spec = importlib.util.spec_from_file_location("workbench", SCRIPT)
wb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wb)


class FeatureIterationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.state = wb.new_state("AHA candidate", wb.load_catalog(self.root / "no-image-skill"))

    def tearDown(self):
        self.temp.cleanup()

    def submit(self, state, action, values):
        return wb.apply_submission(state, {"project_id": state["project_id"],
            "state_revision": state["revision"], "action": action, "values": values}, self.root)

    def selection(self, **overrides):
        values = {"mode": "functional", "game_type": "puzzle", "goals": ["retention"],
                  "selected": ["daily-challenge", "daily-gift"],
                  "parameters": {"daily-gift": {"reward_pool": "existing local items"}},
                  "constraints": "Keep core playable offline",
                  "platform_facts": "Host service not confirmed"}
        values.update(overrides)
        return values

    def step(self, fid):
        return {"feature_id": fid, "title": fid, "deliverable": "actual build", "qa": "natural interaction",
                "estimate": "existing assets; estimate pending measurement", "dependencies": "local native runtime"}

    def old_locale_state(self, approved=False):
        s = copy.deepcopy(self.state)
        s["feature_catalog"]["sha256"] = "0" * 64
        s["feature_catalog"]["version"] = "1.0.0"
        for f in s["feature_catalog"]["features"]:
            if f["id"] == "settings-help":
                f["routes"].remove("locale")
        s = self.submit(s, "save_iteration", self.selection(selected=["settings-help"], parameters={}))
        if approved:
            s["iteration"]["plan"] = [self.step("settings-help")]
            s = self.submit(s, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(s)})
        return s

    def test_catalog_has_real_specialist_routes_and_no_implicit_selection(self):
        self.assertFalse(self.state["iteration"]["selected"])
        catalog = self.state["feature_catalog"]
        self.assertGreaterEqual(len(catalog["features"]), 20)
        self.assertEqual(len(catalog["sha256"]), 64)
        routes = wb.feature_routes(catalog, ["daily-challenge", "banner-refresh"])
        self.assertTrue(any(p.endswith("aha-feature-integration.md") for p in routes))
        self.assertTrue(any(p.endswith("aha-commercialization-policy.md") for p in routes))
        for path in routes:
            self.assertTrue((wb.MODULE.parents[1] / path).is_file(), path)

    def test_host_language_is_discoverable_for_each_applicable_feature(self):
        catalog = self.state["feature_catalog"]
        for fid in ("host-adapter", "market-localization", "settings-help"):
            with self.subTest(feature=fid):
                routes = wb.feature_routes(catalog, [fid])
                self.assertTrue(any(p.endswith("aha-platform-language.md") for p in routes), routes)
                self.assertTrue(any(p.endswith("h5-ui-feature.md") for p in routes), routes)
                for path in routes:
                    self.assertTrue((wb.MODULE.parents[1] / path).is_file(), path)
        self.assertTrue(any(p.endswith("ad-fallback-and-reward-lifecycle.md")
                            for p in wb.feature_routes(catalog, ["host-adapter"])))

    def test_simulation_wait_and_trial_are_opt_in_with_operational_routes(self):
        self.assertFalse(self.state["iteration"]["selected"])
        ids = ["timed-bonus", "rewarded-trial"]
        params = {"timed-bonus": {"free_path": "free when the existing timer expires"},
                  "rewarded-trial": {"trial_scope": "one non-ranked session"}}
        chosen = self.submit(self.state, "save_iteration", self.selection(
            game_type="simulation", goals=["engagement", "monetization"],
            selected=ids, parameters=params))
        self.assertEqual(chosen["iteration"]["selected"], ids)
        self.assertEqual(chosen["iteration"]["parameters"], params)
        self.assertIsNone(chosen["iteration"]["approval"])
        routes = wb.feature_routes(chosen["feature_catalog"], ids)
        for ref in ("aha-feature-planning.md", "aha-feature-integration.md",
                    "aha-commercialization-policy.md", "ad-fallback-and-reward-lifecycle.md"):
            self.assertTrue(any(p.endswith(ref) for p in routes), routes)

    def test_stale_approved_catalog_render_adds_live_routes_without_changing_approval(self):
        old = self.old_locale_state(approved=True)
        original = copy.deepcopy(old)
        html = wb.render(old, self.root)
        payload = json.loads(re.search(r'<script type="application/json" id="project-data">(.*?)</script>', html, re.S).group(1))
        context = payload["feature_route_context"]
        self.assertEqual(context["status"], "updated")
        self.assertTrue(any(p.endswith("aha-platform-language.md") for p in payload["feature_routes"]))
        self.assertTrue(any(p.endswith("aha-platform-language.md") for p in context["supplemental_routes"]))
        self.assertTrue(context["warnings"])
        self.assertEqual(payload["state"]["iteration"], original["iteration"])
        self.assertEqual(payload["state"]["feature_catalog"], original["feature_catalog"])
        self.assertEqual(payload["iteration_plan_sha256"], wb.iteration_plan_digest(original))
        self.assertEqual(old, original)
        wb.validate_state(old)

    def test_explicit_catalog_refresh_only_updates_unplanned_compatible_draft(self):
        old = self.old_locale_state()
        original = copy.deepcopy(old)
        refreshed = wb.refresh_feature_catalog(old)
        self.assertEqual(refreshed["feature_catalog"]["sha256"], self.state["feature_catalog"]["sha256"])
        self.assertEqual(refreshed["iteration"]["selected"], old["iteration"]["selected"])
        self.assertIsNone(refreshed["iteration"]["approval"])
        self.assertEqual(refreshed["revision"], old["revision"] + 1)
        self.assertEqual(refreshed["history"][-1]["action"], "refresh_feature_catalog")
        self.assertEqual(old, original)
        wb.validate_state(refreshed)
        approved = self.old_locale_state(approved=True)
        with self.assertRaises(ValueError):
            wb.refresh_feature_catalog(approved)
        old["iteration"]["plan"] = [self.step("settings-help")]
        with self.assertRaises(ValueError):
            wb.refresh_feature_catalog(old)

    def test_missing_current_catalog_keeps_pinned_routes_and_blocks_refresh(self):
        old = self.old_locale_state()
        with patch.object(wb, "FEATURE_SOURCE", self.root / "not-installed.json"):
            context = wb.feature_route_context(old)
            self.assertEqual(context["status"], "unavailable")
            self.assertTrue(context["warnings"])
            self.assertEqual(context["routes"], wb.feature_routes(old["feature_catalog"], old["iteration"]["selected"]))
            with self.assertRaises(ValueError):
                wb.refresh_feature_catalog(old)

    def test_ad_strategy_and_runner_parameters_are_real_selection_inputs(self):
        values = self.selection(game_type="runner", goals=["monetization", "onboarding", "performance"],
            selected=["interstitial-policy", "banner-refresh", "idle-assist", "feature-unlock", "runtime-budget"],
            parameters={"interstitial-policy": {"first_display": "first eligible settled run", "score_rules": "active run time", "shared_cooldown": "shared eligible full-screen ads"},
                        "banner-refresh": {"device_policy": "no in-run timer on constrained device", "full_screen_guard": "defer during full-screen ad"},
                        "idle-assist": {"safe_spawn": "ordinary reachable free lane; defer if unsafe"},
                        "feature-unlock": {"awareness": "native nonblocking reminder and result link"},
                        "runtime-budget": {"adoption": "compare same-device click-to-control"}})
        result = self.submit(self.state, "save_iteration", values)
        self.assertEqual(result["iteration"]["parameters"], values["parameters"])
        self.assertIsNone(result["iteration"]["approval"])
        routes = wb.feature_routes(result["feature_catalog"], result["iteration"]["selected"])
        self.assertTrue(any(p.endswith("h5-package-runtime-optimization.md") for p in routes), routes)
        self.assertTrue(any(p.endswith("aha-feature-integration.md") for p in routes), routes)

    def test_function_only_selection_does_not_require_visual_design_or_authorize_code(self):
        s = self.submit(self.state, "save_iteration", self.selection())
        self.assertEqual(s["iteration"]["mode"], "functional")
        self.assertEqual(s["iteration"]["selected"], ["daily-challenge", "daily-gift"])
        self.assertIsNone(s["selected_concept"])
        self.assertFalse(s["iteration"]["approval"])
        self.assertEqual(s["iteration"]["stage"], "selection")
        self.assertEqual(s["phase"], "intake")
        self.assertFalse(self.state["iteration"]["selected"])

    def test_pure_art_has_no_function_scope_and_invalid_selection_is_rejected(self):
        for values in (self.selection(mode="art_only"), self.selection(selected=["unlisted"]),
                       self.selection(parameters={"daily-gift": {"not_a_field": "x"}}),
                       self.selection(parameters={"leaderboard": {"reward_pool": "x"}})):
            with self.assertRaises(ValueError):
                self.submit(self.state, "save_iteration", values)
        a = self.submit(self.state, "save_iteration", self.selection(mode="art_only", selected=[], parameters={}))
        self.assertEqual(a["iteration"]["mode"], "art_only")
        self.assertFalse(a["iteration"]["approval"])

    def test_function_plan_approval_is_bound_to_selected_configuration_and_scope(self):
        s = self.submit(self.state, "save_iteration", self.selection())
        s["iteration"]["plan"] = [self.step("daily-challenge")]
        with self.assertRaises(ValueError):
            self.submit(s, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(s)})
        s["iteration"]["plan"].append(self.step("daily-gift"))
        approved = self.submit(s, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(s)})
        self.assertEqual(approved["iteration"]["stage"], "approved")
        self.assertIsNone(approved["selected_concept"])
        changed = copy.deepcopy(approved)
        changed["iteration"]["parameters"]["daily-gift"]["reward_pool"] = "different"
        with self.assertRaises(ValueError):
            wb.validate_state(changed)
        selected = self.submit(approved, "save_iteration", self.selection(parameters={}))
        self.assertFalse(selected["iteration"]["approval"])
        self.assertFalse(selected["iteration"]["plan"])

    def test_function_progress_needs_evidence_and_old_state_is_renderable(self):
        s = self.submit(self.state, "save_iteration", self.selection(selected=["daily-gift"]))
        s["iteration"]["plan"] = [self.step("daily-gift")]
        s = self.submit(s, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(s)})
        s["iteration"]["progress"] = [{"feature_id": "daily-gift", "implementation": "PASS"}]
        with self.assertRaises(ValueError):
            wb.validate_state(s)
        s["iteration"]["progress"][0]["implementation_evidence"] = ["build receipt"]
        wb.validate_state(s)
        legacy = copy.deepcopy(self.state)
        legacy.pop("feature_catalog")
        legacy.pop("iteration")
        html = wb.render(legacy, self.root)
        self.assertIn("save_iteration", html)
        self.assertIn("daily-challenge", html)
        self.assertNotIn("iteration", legacy)

    def test_approved_plan_requires_cost_and_dependencies(self):
        s = self.submit(self.state, "save_iteration", self.selection(selected=["daily-gift"]))
        for key in ("estimate", "dependencies"):
            step = self.step("daily-gift")
            del step[key]
            s["iteration"]["plan"] = [step]
            with self.assertRaises(ValueError):
                self.submit(s, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(s)})

    def test_delivery_needs_explicit_per_feature_outcomes_without_claiming_host_pass(self):
        s = self.submit(self.state, "save_iteration", self.selection(selected=["daily-gift"]))
        s["iteration"]["plan"] = [self.step("daily-gift")]
        s = self.submit(s, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(s)})
        s["iteration"]["stage"] = "delivery"
        with self.assertRaises(ValueError):
            wb.validate_state(s)
        s["iteration"]["progress"] = [{"feature_id": "daily-gift", "implementation": "PASS",
            "implementation_evidence": ["candidate build"], "qa_local": "PASS", "qa_local_evidence": ["natural claim"]}]
        with self.assertRaises(ValueError):
            wb.validate_state(s)
        s["iteration"]["progress"][0].update({"qa_host": "BLOCKED", "qa_host_evidence": ["No official host available"]})
        wb.validate_state(s)


if __name__ == "__main__":
    unittest.main()
