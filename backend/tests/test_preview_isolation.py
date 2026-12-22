"""验证工作台的登录入口、无 Cookie 沙箱、分段读取与附件下载。"""

import gzip
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urljoin

from fastapi.testclient import TestClient

from app.services import knowledge, produced_games
from app.services.auth import COOKIE_NAME
from app.services.workflow import engine
from tests import application
from tests.offline_business import offline_auth

PROJECT = "/api/workflow/projects/sample/preview/"
GAME = "/api/produced-games/sample/play/"


class PreviewIsolationTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(engine, "ROOT", root))
        self.enterContext(patch.object(engine, "STORE", root / "workflow"))
        self.enterContext(patch.object(produced_games, "ROOT", root))
        self.enterContext(patch.object(knowledge, "KNOWLEDGE_DIR", root / "knowledge"))
        # 项目、作品使用同一个标识和工作区，用来验证跨资源类型的票据互换。
        engine.save("projects", {"id": "sample", "workspace": "games/sample"})
        self.build = root / "games/sample/dist"
        self.build.mkdir(parents=True)
        (self.build / "index.html").write_text('<!doctype html><script type="module" src="./main.mjs"></script>')
        (self.build / "main.mjs").write_text("export const ready = true")
        (self.build / "data.cconb").write_bytes(b"0123456789")
        (self.build / "compressed.wasm.unityweb").write_bytes(gzip.compress(b"Unity"))
        store = offline_auth(root / "auth.sqlite")
        store.create_user("viewer", "test-only")
        app = application.create_app(auth_store=store)
        self.client = TestClient(app)
        self.frame = TestClient(app)
        self.client.post("/api/auth/login", json={"username": "viewer", "password": "test-only"},
                         headers={"X-Requested-With": "GameAgent"}).raise_for_status()

    def test_legacy_entry_issues_scoped_address_and_modules_load_without_cookies(self):
        for prefix in (PROJECT, GAME):
            with self.subTest(prefix=prefix):
                url = prefix + "index.html?v=10&ticket=game-options"
                self.assertEqual(self.frame.get(url).status_code, 401)
                head = self.client.head(url)
                head.raise_for_status()
                self.assertEqual(head.history[0].status_code, 307)
                self.assertIn("no-store", head.history[0].headers["cache-control"])
                self.assertNotIn(self.client.cookies[COOKIE_NAME], str(head.url))
                self.assertIn("/sandbox/", head.url.path)
                self.assertEqual(head.url.query, b"v=10&ticket=game-options")
                html = self.frame.get(head.url)
                html.raise_for_status()
                self.assertIn("<script data-game-agent-preview>", html.text)
                self.assertEqual(int(head.headers["content-length"]), len(html.content))
                self.assertIn("sandbox allow-scripts", html.headers["content-security-policy"])
                self.assertNotIn("allow-same-origin", html.headers["content-security-policy"])
                self.assertEqual(html.headers["referrer-policy"], "no-referrer")
                self.assertEqual(html.headers["x-content-type-options"], "nosniff")
                # 仅允许验过票的静态资源供不透明来源读取。
                entry = str(head.url)
                module = self.frame.get(urljoin(entry, "main.mjs"), headers={"Origin": "null"})
                self.assertIn("javascript", module.headers["content-type"])
                self.assertEqual(module.headers["access-control-allow-origin"], "*")
                direct = self.client.get(prefix + "main.mjs", headers={"Origin": "null"})
                self.assertNotIn("access-control-allow-origin", direct.headers)
                data = self.frame.get(urljoin(entry, "data.cconb"), headers={"Range": "bytes=2-4"})
                self.assertEqual((data.status_code, data.content), (206, b"234"))
                unity = self.frame.get(urljoin(entry, "compressed.wasm.unityweb"))
                self.assertEqual(unity.headers["content-type"], "application/wasm")
                self.assertEqual(unity.headers["content-encoding"], "gzip")
                self.assertEqual(unity.content, b"Unity")

    def test_tickets_cannot_cross_scopes_escape_or_survive_logout(self):
        (self.build / "credentials.json").write_text("不能提供")
        (self.build / "alias.js").symlink_to(self.build / "credentials.json")
        project, game = [self.client.get(prefix + "index.html").url.path for prefix in (PROJECT, GAME)]
        project_ticket, game_ticket = [url.split("/")[-2] for url in (project, game)]
        for url in (game.replace(game_ticket, project_ticket), project.replace(project_ticket, game_ticket),
                    project.replace("/sample/", "/other/"), game.replace("/sample/", "/other/"),
                    f"/api/workflow/runs/sample/preview/{project_ticket}/index.html"):
            self.assertEqual(self.client.get(url).status_code, 403)
        for url in (project, game):
            self.assertEqual(self.frame.post(url).status_code, 401)
            for name in ("alias.js", "credentials.json", ".env"):
                self.assertIn(self.frame.get(urljoin(url, name)).status_code, {400, 404, 409})
        self.client.post("/api/auth/logout", headers={"X-Requested-With": "GameAgent"}).raise_for_status()
        for url in (project, game):
            self.assertEqual(self.frame.get(url).status_code, 403)

    def test_archived_game_uses_its_inner_entry_without_trusting_an_opaque_parent(self):
        # 旧导入器在根入口用 iframe 包装游戏。普通工程即使有同名目录也不能重定向。
        (self.build / "game").mkdir()
        inner = self.build / "game/index.html"
        inner.write_text('<base href=12/ target=_blank/><canvas></canvas>')
        (self.build / "browser-host.js").write_text("/* 归档外壳 */")
        self.assertFalse(self.client.get(GAME + "index.html").url.path.endswith("/game/index.html"))
        (self.build.parent / "import-manifest.json").write_text("{}")
        open_game = self.client.get(GAME + "index.html")
        self.assertTrue(open_game.url.path.endswith("/game/index.html"))
        csp = open_game.headers["content-security-policy"]
        self.assertIn("base-uri 'self'", csp)
        self.assertIn("frame-ancestors 'self'", csp)
        self.assertNotIn("allow-same-origin", csp)
        inner.write_text('<base href="https://outside.test/">')
        self.assertIn("base-uri 'none'", self.frame.get(open_game.url).headers["content-security-policy"])

    def test_attachments_do_not_execute_supplied_html_scripts_or_svg(self):
        for name, expected in (("报告.html", "attachment"), ("画面.svg", "attachment"), ("运行.js", "attachment"),
                               ("界面.png", "inline"), ("配置.json", "inline"), ("文档.md", "inline")):
            with self.subTest(name=name):
                content = b"<script>window.test = true</script>"
                # 上传者的 MIME 声明不能覆盖服务器的实际投递类型。
                item = knowledge.create_item("art", "docs", filename=name, file_bytes=content, content_type="text/html")
                raw = f"/api/knowledge/art/docs/items/{item.id}/raw"
                file = self.build / name
                file.write_bytes(content)
                with patch.object(engine, "artifact_file", return_value=file):
                    for url in (raw, "/api/workflow/artifacts/sample/snapshot"):
                        response = self.client.get(url)
                        self.assertEqual(response.content, content)
                        self.assertEqual(response.headers["content-disposition"].split(";")[0], expected)
                        self.assertNotIn("text/html", response.headers["content-type"])
                        self.assertIn("sandbox;", response.headers["content-security-policy"])
                        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
                self.assertTrue(self.client.get(raw + "?download=1").headers["content-disposition"].startswith("attachment"))
