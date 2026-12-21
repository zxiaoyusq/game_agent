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

    def observed(self, state, signals, facts=()):
        return {"project_id": state["project_id"], "revision": state["revision"],
                "signals": {key: "observed in build A" for key in signals},
                "facts": {key: {"verified": True, "evidence": "checked in build A"} for key in facts}}

    def test_playtest_rules_require_all_evidence_and_resolve_real_modules(self):
        catalog = self.state["feature_catalog"]
        by_id = {item["id"]: item for item in catalog["features"]}
        for rule in catalog["playtest_rules"]:
            with self.subTest(signal=rule["signal"]):
                types = by_id[rule["feature"]]["game_types"]
                game_type = "puzzle" if "all" in types or "puzzle" in types else types[0]
                state = self.submit(self.state, "save_iteration",
                                    self.selection(game_type=game_type, selected=[], parameters={}))
                obs = self.observed(state, [rule["signal"]], rule["needs"])
                before = copy.deepcopy(state)
                result = wb.diagnose_playtest(state, obs)
                self.assertEqual(before, state)
                self.assertEqual([r["id"] for r in result["recommendations"]], [rule["feature"]])
                self.assertTrue(result["routes"])
                self.assertTrue(all((SCRIPT.parents[3] / path).is_file() for path in result["routes"]))
                for missing in rule["needs"]:
                    partial = copy.deepcopy(obs)
                    del partial["facts"][missing]
                    blocked = wb.diagnose_playtest(state, partial)
                    self.assertFalse(blocked["recommendations"])
                    self.assertIn(catalog["playtest_facts"][missing], blocked["missing"])

    def test_playtest_defers_ads_and_rejects_unverified_conditions(self):
        state = self.submit(self.state, "save_iteration", self.selection())
        obs = self.observed(state, ["empty_stock", "idle"], ["ads", "usable", "free_run"])
        result = wb.diagnose_playtest(state, obs)
        self.assertEqual(result["signal"], "idle")
        self.assertEqual(result["deferred"], ["empty_stock"])
        self.assertFalse(result["recommendations"])
        del obs["signals"]["idle"]
        for unconfirmed in ["not allowed", {"verified": False, "evidence": "disallowed"},
                            {"verified": "true", "evidence": "unclear"}, {"verified": True, "evidence": " "}]:
            obs["facts"]["ads"] = unconfirmed
            self.assertFalse(wb.diagnose_playtest(state, obs)["recommendations"])
        obs["signals"] = {}
        self.assertFalse(wb.diagnose_playtest(state, obs)["recommendations"])

    def test_one_catalog_routes_each_activity_and_guards_explicit_features(self):
        catalog = self.state["feature_catalog"]
        automatic = {rule["feature"] for rule in catalog["playtest_rules"]}
        self.assertTrue({"analytics", "interstitial-policy", "banner-refresh", "release-cycle"}
                        <= set(catalog["explicit_only"]))
        self.assertTrue(automatic.isdisjoint(catalog["explicit_only"]))
        self.assertEqual(automatic | set(catalog["explicit_only"]), {f["id"] for f in catalog["features"]})
        for item in catalog["features"]:
            if item["group"] == "回访与运营":
                self.assertIn(item["id"], automatic)
                self.assertEqual(item["routes"][:2], ["ops", "activity"])
        routes = wb.feature_routes(catalog, ["weekly-race", "daily-gift", "daily-challenge"])
        self.assertEqual(routes[0], catalog["routes"]["ops"])
        self.assertIn(catalog["routes"]["leaderboard"], routes)
        self.assertEqual(len(routes), len(set(routes)))
        damaged = copy.deepcopy(catalog)
        damaged["playtest_rules"][0]["feature"] = "analytics"
        with self.assertRaises(ValueError):
            wb.validate_feature_catalog(damaged)

    def test_activity_keeps_core_problem_first_and_missing_preconditions_block_ads(self):
        state = self.submit(self.state, "save_iteration", self.selection(selected=[], parameters={}))
        facts = ["free_run", "event", "clock", "reward", "usable", "ads"]
        obs = self.observed(state, ["empty_stock", "competition_gap", "lost_after_result"], facts)
        result = wb.diagnose_playtest(state, obs)
        self.assertEqual(result["signal"], "lost_after_result")
        self.assertEqual(result["deferred"], ["competition_gap", "empty_stock"])
        self.assertFalse(result["recommendations"])
        del obs["signals"]["lost_after_result"]
        self.assertTrue(wb.diagnose_playtest(state, obs)["missing"])
        obs["facts"]["rank"] = {"verified": True, "evidence": "offline weekly score from real result"}
        result = wb.diagnose_playtest(state, obs)
        self.assertEqual([r["id"] for r in result["recommendations"]], ["weekly-race"])
        self.assertIn(state["feature_catalog"]["routes"]["leaderboard"], result["routes"])

    def test_existing_or_selected_activity_uses_one_plan_and_deferred_review(self):
        state = self.submit(self.state, "save_iteration", self.selection())
        obs = self.observed(state, ["continuity_gap"], ["free_run", "reward", "clock"])
        result = wb.diagnose_playtest(state, obs)
        self.assertFalse(result["recommendations"])
        self.assertEqual(result["review"][0]["overlap"], ["每日礼物"])
        self.assertIn(state["feature_catalog"]["routes"]["activity"], result["routes"])
        direct = wb.diagnose_playtest(state, self.observed(state, []))
        self.assertFalse(direct["recommendations"])
        self.assertEqual(direct["routes"], wb.feature_routes(state["feature_catalog"], state["iteration"]["selected"]))
        obs = self.observed(state, ["milestone_gap"], ["free_run", "event", "reward"])
        obs["existing"] = {"level-chest": "existing in-game chest follows the same event"}
        duplicate = wb.diagnose_playtest(state, obs)
        self.assertTrue(duplicate["review"][0]["overlap"])
        self.assertFalse(duplicate["recommendations"])
        obs["existing"]["not-real"] = "invalid id"
        with self.assertRaises(ValueError):
            wb.diagnose_playtest(state, obs)

    def test_review_is_display_only_and_discarded_when_selection_changes(self):
        path = self.root / "reskin-state.json"
        state = self.submit(self.state, "save_iteration", self.selection(mode="combined", selected=[], parameters={}))
        wb.save_state(path, state)
        obs = self.observed(state, ["milestone_gap", "empty_stock"], ["free_run", "event", "reward"])
        digest = wb.iteration_plan_digest(state)
        wb.save_playtest_recommendation(state, wb.diagnose_playtest(state, obs), path)
        self.assertEqual(wb.iteration_plan_digest(state), digest)
        self.assertEqual(len(state["iteration"]["playtest_review"]), 2)
        self.assertFalse(state["iteration"]["selected"])
        self.assertIsNone(state["iteration"]["approval"])
        draft = self.submit(state, "save_iteration", self.selection(mode="combined", selected=["achievements"], parameters={}))
        self.assertNotIn("playtest_review", draft["iteration"])
        self.assertFalse(draft["iteration"]["recommendations"])
        self.assertEqual(draft["iteration"]["selected"], ["achievements"])

    def test_playtest_skips_incompatible_scope_type_and_snapshot(self):
        state = self.submit(self.state, "save_iteration", self.selection(game_type="board"))
        obs = self.observed(state, ["repeat_power"], ["ads", "usable", "free_run", "tried", "ability"])
        self.assertTrue(wb.diagnose_playtest(state, obs)["missing"])
        for change in ({"revision": 0}, {"project_id": "other"}, {"signals": {"typo": "observed"}}):
            with self.assertRaises(ValueError):
                wb.diagnose_playtest(state, {**obs, **change})
        for mode, paused in [("art_only", False), ("", False), ("combined", True)]:
            invalid = copy.deepcopy(state)
            invalid["iteration"]["mode"] = mode
            invalid["paused"] = paused
            with self.assertRaises(ValueError):
                wb.diagnose_playtest(invalid, obs)
        old = state["feature_catalog"]
        for key in ("playtest_rules", "playtest_facts", "playtest_overlap", "explicit_only"):
            old.pop(key)
        old["features"] = [f for f in old["features"] if f["id"] != "next-action"]
        wb.validate_feature_catalog(old)
        result = wb.diagnose_playtest(state, self.observed(state, ["lost_after_result"], ["next"]))
        self.assertTrue(result["missing"])
        self.assertFalse(result["recommendations"])

    def test_playtest_save_preserves_manual_selection_and_rejects_stale_state(self):
        path = self.root / "reskin-state.json"
        state = self.submit(self.state, "save_iteration", self.selection())
        i = state["iteration"]
        manual = {"id": "daily-gift", "reason": "manual suggestion"}
        i["recommendations"] = [manual]
        wb.save_state(path, state)
        result = wb.diagnose_playtest(state, self.observed(state, ["lost_after_result"], ["next"]))
        stale = copy.deepcopy(state)
        wb.save_playtest_recommendation(state, result, path)
        updated = wb.read_json(path)
        self.assertEqual(updated["iteration"]["selected"], stale["iteration"]["selected"])
        self.assertEqual(updated["iteration"]["recommendations"], [manual, *result["recommendations"]])
        self.assertEqual(updated["revision"], stale["revision"] + 1)
        self.assertIn("observed in build A", (self.root / "index.html").read_text(encoding="utf-8"))
        with self.assertRaises(ValueError):
            wb.save_playtest_recommendation(stale, result, path)
        self.assertEqual(wb.read_json(path), updated)
        for stage in ("plan", "approved", "implementation", "qa", "delivery"):
            i["stage"] = stage
            with self.assertRaises(ValueError):
                wb.save_playtest_recommendation(state, result, path)

    def test_playtest_old_draft_without_recommendations_and_manual_duplicate(self):
        path = self.root / "reskin-state.json"
        state = self.submit(self.state, "save_iteration", self.selection())
        del state["iteration"]["recommendations"]
        wb.save_state(path, state)
        result = wb.diagnose_playtest(state, self.observed(state, ["startup"]))
        wb.save_playtest_recommendation(state, result, path)
        state["iteration"].pop("playtest_review", None)
        state["iteration"]["recommendations"] = [{"id": "runtime-budget", "reason": "manual"}]
        wb.save_state(path, state)
        before = copy.deepcopy(state)
        wb.save_playtest_recommendation(state, result, path)
        self.assertEqual(state, before)

    def test_reordered_goals_or_reapproval_do_not_erase_qa(self):
        values = self.selection(goals=["retention", "engagement"])
        s = self.submit(self.state, "save_iteration", values)
        s["iteration"]["plan"] = [self.step(fid) for fid in values["selected"]]
        approved = {"plan_sha256": wb.iteration_plan_digest(s)}
        s = self.submit(s, "approve_iteration_plan", approved)
        s["iteration"]["stage"] = "qa"
        s["iteration"]["progress"] = [{"feature_id": "daily-gift", "implementation": "PASS",
                                        "implementation_evidence": ["implementation receipt"]}]
        values["selected"].reverse()
        values["goals"].reverse()
        self.assertEqual(self.submit(s, "save_iteration", values), s)
        self.assertEqual(self.submit(s, "approve_iteration_plan", approved), s)

    def test_refresh_keeps_manual_recommendations_and_blocks_unknown_ids(self):
        s = self.old_locale_state()
        manual = {"id": "daily-gift", "reason": "confirmed project request"}
        s["iteration"]["recommendations"] = [manual, {"id": "win-streak", "source": "playtest"}]
        self.assertEqual(wb.refresh_feature_catalog(s)["iteration"]["recommendations"], [manual])
        manual["id"] = "retired-id"
        with self.assertRaises(ValueError):
            wb.refresh_feature_catalog(s)

    def test_guidance_routes_and_legacy_plan(self):
        route = "modules/h5-canvas-reskin/references/player-guidance.md"
        selected = ["guided-onboarding", "onboarding-missions", "feature-unlock",
                    "idle-assist", "next-action", "level-progression"]
        catalog = self.state["feature_catalog"]
        for fid in selected:
            self.assertIn(route, wb.feature_routes(catalog, [fid]), fid)
        self.assertEqual(wb.feature_routes(catalog, selected).count(route), 1)
        self.assertNotIn(route, wb.feature_routes(catalog, ["banner-refresh", "settings-help"]))
        legacy = copy.deepcopy(self.state)
        old = legacy["feature_catalog"]
        old["version"], old["sha256"] = "1.6.0", "6" * 64
        old["routes"].pop("guidance")
        for item in old["features"]:
            item["routes"] = [key for key in item["routes"] if key != "guidance"]
        fid = "guided-onboarding"
        legacy = self.submit(legacy, "save_iteration", self.selection(selected=[fid], parameters={}))
        legacy["iteration"]["plan"] = [self.step(fid)]
        legacy = self.submit(legacy, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(legacy)})
        before = copy.deepcopy(legacy)
        self.assertIn(route, wb.feature_route_context(legacy)["supplemental_routes"])
        self.assertEqual(legacy, before)

    def test_network_duration_routes_preserve_approved_plan(self):
        route = "modules/hosted-minigame-harvest/references/aha-cross-genre-benchmark.md"
        catalog = self.state["feature_catalog"]
        for fid in ("next-action", "online-time", "first-touch-timer", "runtime-budget", "rewarded-trial"):
            routes = wb.feature_routes(catalog, [fid])
            self.assertIn(route, routes)
        self.assertNotIn(route, wb.feature_routes(catalog, ["settings-help"]))
        legacy = copy.deepcopy(self.state)
        old = legacy["feature_catalog"]
        old["version"] = "1.5.0"
        old["sha256"] = "1" * 64
        old["routes"].pop("benchmark")
        for item in old["features"]:
            item["routes"] = [key for key in item["routes"] if key != "benchmark"]
        legacy = self.submit(legacy, "save_iteration", self.selection(selected=["next-action"], parameters={}))
        legacy["iteration"]["plan"] = [self.step("next-action")]
        legacy = self.submit(legacy, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(legacy)})
        before = copy.deepcopy(legacy)
        context = wb.feature_route_context(legacy)
        self.assertIn(route, context["supplemental_routes"])
        self.assertEqual(legacy, before)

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

    def test_approved_weekly_race_gets_new_guides_without_changing_approved_plan(self):
        old = copy.deepcopy(self.state)
        catalog = old["feature_catalog"]
        catalog["version"] = "1.2.1"
        for key in ("playtest_rules", "playtest_facts", "playtest_overlap", "explicit_only"):
            catalog.pop(key)
        catalog["sha256"] = "0" * 64
        for route in ("activity", "leaderboard"):
            del catalog["routes"][route]
        for feature in catalog["features"]:
            feature["routes"] = [route for route in feature["routes"]
                                 if route not in ("activity", "leaderboard") and not (feature["id"] == "weekly-race" and route == "ops")]
        params = {"weekly-race": {"score": "best score from a settled run"}}
        old = self.submit(old, "save_iteration", self.selection(
            game_type="runner", goals=["retention"], selected=["weekly-race"], parameters=params))
        old["iteration"]["plan"] = [self.step("weekly-race")]
        old = self.submit(old, "approve_iteration_plan", {"plan_sha256": wb.iteration_plan_digest(old)})
        prior = copy.deepcopy(old)

        html = wb.render(old, self.root)
        payload = json.loads(re.search(
            r'<script type="application/json" id="project-data">(.*?)</script>', html, re.S).group(1))
        routes = payload["feature_route_context"]["supplemental_routes"]
        self.assertEqual({Path(path).name for path in routes},
                         {"aha-feature-planning.md", "aha-activity-reference-and-delivery.md", "aha-leaderboard-design-and-qa.md"})
        self.assertEqual(payload["state"]["iteration"], prior["iteration"])
        self.assertEqual(payload["state"]["feature_catalog"], prior["feature_catalog"])
        self.assertEqual(payload["iteration_plan_sha256"], wb.iteration_plan_digest(prior))
        self.assertEqual(old, prior)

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
