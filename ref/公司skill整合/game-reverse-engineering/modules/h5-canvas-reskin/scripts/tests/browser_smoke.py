"""Exercise the actual download/import loop in an isolated local project."""
import argparse
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SCRIPT = Path(__file__).resolve().parents[1] / "render_workbench.py"
spec = importlib.util.spec_from_file_location("workbench", SCRIPT)
wb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wb)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--work", required=True)
    args = parser.parse_args()
    dest = Path(args.work).resolve()
    dest.mkdir(parents=True, exist_ok=True)
    project = dest / "loop-project"
    state_path = wb.initialize(project, "HTML interaction verification", wb.load_catalog())
    page_path = project / "index.html"
    report = {"browser_errors": [], "steps": []}

    def adopt(page, action):
        with page.expect_download() as info:
            page.locator("#download").click()
        submission = dest / (action + ".json")
        info.value.save_as(submission)
        request = wb.read_json(submission)
        assert request["action"] == action
        proc = subprocess.run([sys.executable, "-B", str(SCRIPT), "import", "--state", str(state_path),
                               "--submission", str(submission)], capture_output=True, text=True, encoding="utf8")
        assert proc.returncode == 0, proc.stderr
        page.goto(page_path.as_uri())
        page.wait_for_load_state("networkidle")
        report["steps"].append({"action": action, "result": json.loads(proc.stdout)})
        return submission

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1200, "height": 1000}, accept_downloads=True)
        page.set_default_timeout(8000)
        page.on("pageerror", lambda err: report["browser_errors"].append(str(err)))
        page.goto(page_path.as_uri())
        page.wait_for_load_state("networkidle")
        assert "100%" not in page.locator("#coverage").inner_text()
        assert not page.locator("#market").input_value()
        page.locator("#market").select_option(index=4)
        page.locator("#audience").select_option(index=1)
        page.locator("#position").select_option(index=2)
        page.locator("#brief-form button").click()
        first = adopt(page, "save_brief")
        assert wb.read_json(state_path)["phase"] == "direction"
        assert page.locator("#style-grid input").count() == len(wb.read_json(state_path)["catalog"]["styles"])
        page.locator("input[name=style][value=T04]").check()
        page.locator("#palette").select_option("CUSTOM")
        page.locator("#palette-note").fill("Custom palette for the selected market")
        page.locator("#theme").fill("Coastal everyday life")
        for width in (1200, 736, 360, 320):
            page.set_viewport_size({"width": width, "height": 1000})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.set_viewport_size({"width": 1200, "height": 1000})
        page.evaluate("document.querySelectorAll('img').forEach(i=>i.loading='eager')")
        page.wait_for_function("Array.from(document.images).every(i=>i.complete && i.naturalWidth>0)")
        page.screenshot(path=str(dest / "direction-screen.png"), full_page=True)
        page.locator("#direction-form button").click()
        adopt(page, "choose_direction")
        current = wb.read_json(state_path)
        assert current["revision"] == 3 and current["phase"] == "concept"
        assert not current["approvals"]
        before = state_path.read_bytes()
        stale = subprocess.run([sys.executable, "-B", str(SCRIPT), "import", "--state", str(state_path),
                                "--submission", str(first)], capture_output=True)
        assert stale.returncode != 0 and before == state_path.read_bytes()
        report["steps"].append({"action": "reject_stale_submission", "ok": True})
        page.locator("#pause").click()
        adopt(page, "pause")
        assert wb.read_json(state_path)["paused"] and page.locator("#paused").is_visible()
        page.locator("#resume").click()
        adopt(page, "resume")
        assert not wb.read_json(state_path)["paused"]
        # Functional-only track: exercise real checkboxes, parameter entry, download/import,
        # and approval without a concept or any changes to a target game.
        state_path = wb.initialize(dest / "feature-project", "功能迭代验证", wb.load_catalog())
        page_path = state_path.parent / "index.html"
        page.goto(page_path.as_uri())
        page.locator("#feature-mode").select_option("functional")
        page.locator("#feature-game-type").select_option("puzzle")
        page.locator("input[name=feature-goal][value=retention]").check()
        page.locator("input[name=feature-choice][value=daily-gift]").check()
        page.locator("input[name=feature-choice][value=daily-challenge]").check()
        page.locator('textarea[data-feature="daily-gift"][data-parameter="reward_pool"]').fill("Use existing virtual items")
        page.locator("#feature-platform").fill("Actual service capability not verified")
        page.locator("#feature-form button[type=submit]").click()
        adopt(page, "save_iteration")
        current = wb.read_json(state_path)
        assert set(current["iteration"]["selected"]) == {"daily-gift", "daily-challenge"}
        assert current["iteration"]["parameters"]["daily-gift"]["reward_pool"] == "Use existing virtual items"
        assert not current["iteration"]["approval"] and current["selected_concept"] is None
        current["iteration"]["plan"] = [
            {"feature_id": "daily-gift", "title": "Gift", "deliverable": "claim once", "qa": "restart", "estimate": "reuse local assets", "dependencies": "local wallet"},
            {"feature_id": "daily-challenge", "title": "Challenge", "deliverable": "native run", "qa": "main save unchanged", "estimate": "native mode adapter", "dependencies": "current level configuration"}]
        current["iteration"]["stage"] = "plan"
        current["revision"] += 1
        wb.save_state(state_path, current)
        wb.atomic_write(page_path, wb.render(current, state_path.parent))
        page.goto(page_path.as_uri())
        page.locator('textarea[data-feature="daily-gift"][data-parameter="reward_pool"]').fill("Changed draft")
        page.locator("#approve-feature-plan").click()
        assert "未回传" in page.locator("#error").inner_text()
        page.reload()
        page.locator("#approve-feature-plan").click()
        adopt(page, "approve_iteration_plan")
        assert wb.read_json(state_path)["iteration"]["stage"] == "approved"
        assert page.locator("#feature-progress table tr").count() == 3
        assert "已选功能" in page.locator("#counts").inner_text() and "素材范围" not in page.locator("#counts").inner_text()
        for width in (1200, 736, 360, 320):
            page.set_viewport_size({"width": width, "height": 1000})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.set_viewport_size({"width": 1200, "height": 1000})
        page.screenshot(path=str(dest / "feature-workbench.png"), full_page=True)
        assert page.locator("#approve-feature-plan").is_disabled()
        page.locator('textarea[data-feature="daily-gift"][data-parameter="reward_pool"]').fill("Changed draft")
        page.locator("#feature-form button[type=submit]").click()
        adopt(page, "save_iteration")
        assert not wb.read_json(state_path)["iteration"]["approval"]
        assert page.locator("#approve-feature-plan").is_disabled()
        page.locator("#feature-mode").select_option("art_only")
        assert page.locator("#feature-options").is_hidden()
        page.locator("#feature-form button[type=submit]").click()
        adopt(page, "save_iteration")
        assert not wb.read_json(state_path)["iteration"]["selected"]
        assert page.locator("#feature-implementation").is_hidden()
        # Resume an older approved feature snapshot: the live reference is visible,
        # while the already approved selection, parameters and plan hash stay pinned.
        state_path = wb.initialize(dest / "old-feature-project", "历史功能目录续接", wb.load_catalog())
        page_path = state_path.parent / "index.html"
        current = wb.read_json(state_path)
        current["feature_catalog"]["version"] = "1.0.0"
        current["feature_catalog"]["sha256"] = "0" * 64
        for feature in current["feature_catalog"]["features"]:
            if feature["id"] == "settings-help":
                feature["routes"].remove("locale")
        current = wb.apply_submission(current, {"project_id": current["project_id"],
            "state_revision": current["revision"], "action": "save_iteration", "values": {
                "mode": "functional", "game_type": "puzzle", "selected": ["settings-help"]}}, state_path.parent)
        current["iteration"]["plan"] = [{"feature_id": "settings-help", "title": "Settings",
            "deliverable": "existing language choice", "qa": "actual settings", "estimate": "existing UI",
            "dependencies": "host contract if confirmed"}]
        current = wb.apply_submission(current, {"project_id": current["project_id"],
            "state_revision": current["revision"], "action": "approve_iteration_plan", "values": {
                "plan_sha256": wb.iteration_plan_digest(current)}}, state_path.parent)
        wb.save_state(state_path, current)
        before = state_path.read_bytes()
        cmd = [sys.executable, "-B", str(SCRIPT), "render", "--state", str(state_path)]
        assert subprocess.run(cmd, capture_output=True).returncode == 0
        page.goto(page_path.as_uri())
        assert "功能目录已更新" in page.locator("#feature-warnings").inner_text()
        page.locator("#feature-implementation details summary").click()
        assert "aha-platform-language.md（现行目录补充参考）" in page.locator("#feature-routes").inner_text()
        blocked = subprocess.run(cmd + ["--refresh-feature-catalog"], capture_output=True)
        assert blocked.returncode != 0 and state_path.read_bytes() == before
        assert wb.read_json(state_path)["iteration"]["approval"]["plan_sha256"] == wb.iteration_plan_digest(current)
        report["steps"].append({"action": "resume_pinned_catalog_with_live_routes", "ok": True})
        assert not report["browser_errors"]
        browser.close()
    report["ok"] = True
    (dest / "browser-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8")
    print(json.dumps({"ok": True, "steps": len(report["steps"]), "report": str(dest / "browser-report.json")}))


if __name__ == "__main__":
    main()
