"""独立任务使用自己的游戏构建，沙箱只能读取该运行授权的静态资源。"""

import gzip
import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urljoin

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.auth import LoginRequiredMiddleware
from app.api.routes import auth, workflow
from app.services.auth import COOKIE_NAME
from tests.offline_business import offline_auth
from app.services.workflow import engine
from app.services.workflow.preview import open_standalone_asset


class StandaloneGamePreviewTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.store = root / "workflow"
        self.enterContext(patch.object(engine, "ROOT", root))
        self.enterContext(patch.object(engine, "STORE", self.store))
        self.project = engine.create_project("独立试玩", {}, "games/sample", [])
        self.write(root / "games/sample/dist/index.html", "串行项目入口")
        app = FastAPI()
        self.auth = offline_auth(root / "auth/users.sqlite")
        app.state.auth_store = self.auth
        app.add_middleware(LoginRequiredMiddleware)
        app.include_router(auth.router, prefix="/api")
        app.include_router(workflow.router, prefix="/api")
        self.client = self.enterContext(TestClient(app))
        self.frame = self.enterContext(TestClient(app))
        self.auth.create_user("viewer", "test-only")
        self.client.post("/api/auth/login", json={"username": "viewer", "password": "test-only"},
                         headers={"X-Requested-With": "GameAgent"}).raise_for_status()
        self.activity = f"/api/workflow/projects/{self.project['id']}/activity"

    @staticmethod
    def write(file: Path, content: str):
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content, encoding="utf-8")
        stamp = time.time() - 3
        os.utime(file, (stamp, stamp))

    def run_copy(self, run_id: str, *, imported=False, entry="index.html", status="completed") -> Path:
        # 导入清单位于后台维护的私有目录；游戏源码根目录和正式暂存目录分开。
        run = {"id": run_id, "project_id": self.project["id"], "stage": "art", "execution_mode": "standalone",
               "status": status, "created_at": engine.now(), "events": []}
        root = self.store / "inputs" / run_id / "standalone"
        if imported:
            run["source_import"] = {"entry": entry}
            self.write(root / "import.json", "{}")
        engine.save("runs", run)
        return root / "workspace" / (".game-agent/build" if imported else "dist")

    def previews(self):
        response = self.client.get(self.activity)
        response.raise_for_status()
        return {run["id"]: run["preview"] for run in response.json()["runs"]}

    def test_stable_play_link_requires_login_and_completed_build(self):
        base = self.run_copy("brand", imported=True)
        self.write(base / "index.html", "<title>Demo</title>")
        link = "/api/workflow/runs/brand/play"
        self.assertEqual(self.frame.get(link).status_code, 401)
        redirect = self.client.get(link, follow_redirects=False)
        self.assertEqual(redirect.status_code, 307)
        self.assertIn("no-store", redirect.headers["cache-control"])
        self.assertEqual(redirect.headers["location"], self.previews()["brand"]["url"])
        self.assertIn("<title>Demo</title>", self.client.get(link).text)
        self.write(self.run_copy("unfinished", status="running") / "index.html", "开发中")
        self.assertEqual(self.client.get("/api/workflow/runs/unfinished/play").status_code, 404)
        (base / "index.html").unlink()
        self.assertEqual(self.client.get(link).status_code, 404)

    def test_each_run_loads_its_own_entry_modules_and_range_resources(self):
        imported = self.run_copy("reskin", imported=True, entry="web/play.html")
        self.write(imported / "web/play.html", '<script type="module" src="../src/game.js"></script>')
        self.write(imported / "src/game.js", "export const title = '换皮';")
        self.write(imported / "model.wasm.unityweb", "WebAssembly")
        second = self.run_copy("generated")
        self.write(second / "index.html", "另一份游戏")
        self.assertEqual(self.frame.get(self.activity).status_code, 401)
        previews = self.previews()
        first = previews["reskin"]
        self.assertEqual(first, self.client.get("/api/workflow/runs/reskin").json()["preview"])
        self.assertEqual(first, self.previews()["reskin"])
        self.assertNotIn(self.client.cookies.get(COOKIE_NAME), first["url"])
        self.assertEqual(first["status"], "ready")
        self.assertTrue(first["url"].endswith("/web/play.html"))
        # iframe 无站点 Cookie；模块和 WebGL 资源仍能从受限 URL 加载。
        with patch.object(engine, "load", side_effect=AssertionError("单个资源请求不应重新解析运行日志")):
            html = self.frame.get(first["url"])
            html.raise_for_status()
            self.assertEqual(html.headers["referrer-policy"], "no-referrer")
            self.assertIn("sandbox", html.headers["content-security-policy"])
            self.assertNotIn("allow-same-origin", html.headers["content-security-policy"])
            js = self.frame.get(urljoin(first["url"], "../src/game.js"), headers={"Origin": "null"})
            self.assertIn("换皮", js.text)
            self.assertIn("javascript", js.headers["content-type"])
            self.assertEqual(js.headers["access-control-allow-origin"], "*")
            asset = urljoin(first["url"], "../model.wasm.unityweb")
            part = self.frame.get(asset, headers={"Range": "bytes=0-2"})
            self.assertEqual((part.status_code, part.content), (206, b"Web"))
            self.assertEqual(self.frame.head(asset).headers["content-type"], "application/wasm")
            self.assertTrue(self.frame.get(previews["generated"]["url"]).text.endswith("另一份游戏"))

    def test_uploaded_unity_assets_keep_encoding_in_ticketed_preview(self):
        base = self.run_copy("unity", imported=True)
        self.write(base / "index.html", '<script src="Build/demo.loader.js"></script>')
        self.write(base / "Build/demo.loader.js", "window.ready = true")
        url = self.previews()["unity"]["url"]
        (base / "Build/demo.framework.js.gz").write_bytes(gzip.compress(b"window.loaded = true"))
        (base / "Build/demo.wasm.br").write_bytes(bytes.fromhex("0b0280617373657403"))
        (base / "Build/other.js.gz").write_bytes(gzip.compress(b"private"))
        script = self.frame.get(urljoin(url, "Build/demo.framework.js.gz"))
        self.assertEqual(script.content, b"window.loaded = true")
        self.assertEqual(script.headers["content-encoding"], "gzip")
        self.assertEqual(script.headers["content-type"], "application/javascript")
        wasm = self.frame.head(urljoin(url, "Build/demo.wasm.br"))
        self.assertEqual(wasm.headers["content-encoding"], "br")
        self.assertEqual(wasm.headers["content-type"], "application/wasm")
        self.assertEqual(self.frame.get(urljoin(url, "Build/other.js.gz")).status_code, 404)

    def test_html_bootstrap_precedes_game_scripts_and_preserves_file(self):
        base = self.run_copy("html")
        before = "\ufeff<!doctype html>\n<!-- 原游戏 -->\n<html lang='en'><head>"
        after = "<script>window.gameStarted=true</script></head><body>" + ("a" * 150000) + "</body>"
        self.write(base / "index.html", before + after)
        url = self.previews()["html"]["url"]
        response = self.frame.get(url)
        response.raise_for_status()
        self.assertTrue(response.text.startswith(before + "<script data-game-agent-preview>"))
        self.assertTrue(response.text.endswith(after))
        self.assertEqual((base / "index.html").read_text(), before + after)
        head = self.frame.head(url)
        self.assertEqual(int(head.headers["content-length"]), len(response.content))
        self.assertFalse(head.content)

    def test_missing_run_output_does_not_expose_original_or_other_build(self):
        imported = self.run_copy("report", imported=True)
        self.write(imported.parent.parent / "index.html", "只有原件")
        self.write(imported.parent.parent / "dist/index.html", "旧基线")
        self.run_copy("working", status="running")
        previews = self.previews()
        self.assertEqual(previews["report"]["status"], "unavailable")
        self.assertIn("任务产物", previews["report"]["reason"])
        self.assertIsNone(previews["report"]["url"])
        self.assertEqual(previews["working"]["status"], "waiting")
        self.assertIsNone(previews["working"]["url"])

    def test_ticket_rejects_cross_run_forgery_expiry_and_logout(self):
        for name in ("first", "second"):
            self.write(self.run_copy(name) / "index.html", name)
        url = self.previews()["first"]["url"]
        self.assertEqual(self.client.get(url.replace("/first/", "/second/")).status_code, 403)
        ticket = url.rsplit("/", 2)[1]
        forged = ("0" if ticket[0] != "0" else "1") + ticket[1:]
        self.assertEqual(self.frame.get(url.replace(ticket, forged)).status_code, 403)
        self.assertEqual(self.frame.get(url.replace(ticket + "/", "")).status_code, 401)
        self.client.post("/api/auth/logout", headers={"X-Requested-With": "GameAgent"}).raise_for_status()
        self.assertEqual(self.frame.get(url).status_code, 403)
        self.client.post("/api/auth/login", json={"username": "viewer", "password": "test-only"},
                         headers={"X-Requested-With": "GameAgent"}).raise_for_status()
        fresh_url = self.previews()["first"]["url"]
        with closing(sqlite3.connect(self.auth.database.path)) as db, db:
            db.execute("UPDATE sessions SET expires_at = 0")
        self.assertEqual(self.frame.get(fresh_url).status_code, 403)

    def test_hidden_private_symlink_and_replaced_paths_cannot_be_served(self):
        base = self.run_copy("isolated")
        self.write(base / "index.html", "当前游戏")
        url = self.previews()["isolated"]["url"]
        self.write(base / "auth.json", "私有资料")
        self.write(base / ".env", "私有凭据")
        self.write(base / "workflow/internal.json", "运行记录")
        self.write(base.parent / "private.txt", "工程副本里的私有文件")
        (base / "link.txt").symlink_to(base.parent / "private.txt")
        for name in ("auth.json", ".env", "workflow/internal.json", "link.txt"):
            with self.subTest(name=name):
                self.assertEqual(self.frame.get(urljoin(url, name)).status_code, 404)
        # 确认响应保持打开时，换版和符号链接替换不能改变正在传输的字节。
        with open_standalone_asset(self.store, "isolated", "index.html") as original:
            (base / "index.html").unlink()
            (base / "index.html").symlink_to(base.parent / "private.txt")
            self.assertEqual(original.read().decode(), "当前游戏")
        self.assertEqual(self.frame.get(url).status_code, 404)
        base.rename(base.with_name("old-build"))
        base.symlink_to(base.parent, target_is_directory=True)
        self.assertEqual(self.frame.get(urljoin(url, "private.txt")).status_code, 404)
