"""统一任务模板、活动摘要和版本卡片的离线回归。"""

import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api.routes.workflow import catalog
from app.services.workflow import activity, project_list, templates


class TaskTemplateTests(unittest.TestCase):
    def test_templates_express_options_without_dispatch_authority(self):
        items = templates.list_templates()
        self.assertTrue({"web-game", "ludo-classic", "existing-game-project"} <= {item["id"] for item in items})
        for item in items:
            self.assertEqual(item["schema_version"], 2)
            plan = item["production_plan"]
            self.assertNotIn("stages", plan)
            self.assertNotIn("auto_publish", plan)
            self.assertNotIn("publish_slug", plan)
        for addition in ({"auto_publish": True}, {"api_key": "无效示例"}, {"image_budget": -1}):
            with self.assertRaises(ValidationError):
                templates.ProductionPlan.model_validate(addition)

    def test_validate_route_rejects_bad_paths_without_starting_a_task(self):
        app = FastAPI()
        app.include_router(catalog.router)
        example = {"id": "example", "name": "只换主角", "schema_version": 2, "brief": {"idea": "换成熊猫"},
                   "production_plan": {"image_budget": 0, "skill_paths": ["art/SKILL.md"]}}
        with (TestClient(app) as client,
              patch.object(catalog.engine, "list_skills", return_value=[{"path": "art/SKILL.md"}]),
              patch.object(catalog.engine.model_runtime, "validate_selection"),
              patch("app.services.production_library.resolve_profile")):
            result = client.post("/templates/validate", json=example)
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json()["production_plan"]["image_budget"], 0)
            for path in ("art/SKILL.md", "missing/SKILL.md"):
                example["production_plan"]["excluded_skill_paths"] = [path]
                self.assertEqual(client.post("/templates/validate", json=example).status_code, 409)

    def test_activity_exposes_only_display_fields(self):
        run = {
            "id": "new", "stage": "code", "status": "completed", "events": [], "prompt": "换成熊猫",
            "task_route": {"reason": "保留动画", "private": "内部路由"},
            "base_version": {"run_id": "old", "sha256": "省略"},
            "delivery_check": {"verification": "browser", "data": "较大回执"},
            "visual_review": {"status": "completed", "results": [
                {"goal": "主角", "status": "达成", "reason": "已出现", "raw": "截图"}]},
        }
        public = activity.activity_run(run)
        self.assertEqual(public["prompt"], "换成熊猫")
        self.assertEqual(public["task_message"], "保留动画")
        self.assertNotIn("task_route", public)
        self.assertEqual(public["base_version"], {"run_id": "old"})
        self.assertEqual(public["delivery_check"], {"verification": "browser"})
        self.assertNotIn("raw", public["visual_review"]["results"][0])

    def test_latest_run_includes_mixed_histories_and_prefers_active(self):
        rows = [{"id": "old", "project_id": "demo", "status": "awaiting_input", "created_at": "2026-01-01"},
                {"id": "new", "project_id": "demo", "status": "completed", "created_at": "2026-02-02"}]
        with patch.object(project_list.run_store, "project_fields", return_value=rows):
            result = project_list.with_task_types([{"id": "demo"}], Path("runs"))
        self.assertEqual(result[0]["latest_run"]["id"], "old")
