"""用门户元数据、实际响应和离线回执的小样本验证链接转工程；测试期间不访问外网。"""

from argparse import Namespace
from contextlib import redirect_stdout
import hashlib
import io
import json
import runpy
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from app.services.workflow import game_sources


TOOLS = Path(__file__).resolve().parents[2] / "scripts/game-import"
SLUG = "dummy-smash-arena"
PAGE = "https://www.crazygames.com/game/" + SLUG
RELEASE = f"https://{SLUG}.game-files.crazygames.com/{SLUG}/19/"
ENTRY = RELEASE + "index.html"
SOURCE = {"platform": "crazygames", "source_url": PAGE, "launcher": ENTRY}
GAME = {
    "id": "164358", "name": "Dummy Smash Arena", "slug": SLUG, "developer": "RickGames",
    "technology": "iframe", "status": "PUBLISHED", "buildId": "83f6323e-fe7c-49ab-8349-4c41aed56fab",
    "desktopUrl": f"https://games.crazygames.com/en_US/{SLUG}/index.html", "loaderConfig": {"url": ENTRY},
}


def crazy_page(game):
    """保留详情页中标识主游戏的数据位置，推荐游戏与页面标题可能与它重名。"""
    data = json.dumps({"props": {"pageProps": {"game": game, "relatedGames": [GAME]}}})
    return f'<html><head><title>Dummy Smash Arena</title></head><body><script id="__NEXT_DATA__" type="application/json">{data}</script></body></html>'


class PortalCaptureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # 工具以独立脚本调用，按工厂 CLI 的导入顺序载入同目录模块。
        with patch.object(sys, "path", [str(TOOLS), *sys.path]):
            cls.tool = runpy.run_path(str(TOOLS / "portal_release.py"))

    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.files = self.root / "files"
        self.files.mkdir()

    def asset(self, name, raw):
        dest = self.files / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(raw)
        return {"path": name, "url": RELEASE + name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}

    def observation(self):
        # 两个文件均有真实字节，单凭入口的文件名和可以显示的画布都不足以证明有玩法。
        assets = [
            self.asset("index.html", b'<!doctype html><title>Game</title><canvas></canvas><script src="game.js"></script>'),
            self.asset("game.js", b"document.body.append('Ready')"),
        ]
        return {"entry": ENTRY, "loaded": True, "files": assets, "surface": {"kind": "canvas", "visible": True},
                "page_status": 200, "actions": [], "failures": [], "stop_reason": "idle_after_surface"}

    def test_owned_repair_and_recheck(self):
        """断网切关才发现的具体文件也要补取，其他构建的响应不能混入 ZIP。"""
        link = "https://team.example/releases/demo/index.html"
        base = link.removesuffix("index.html")
        replays = []

        def browser(script, *args):
            if script == "replay-portal.mjs":
                folder, output, _ = args
                replays.append((folder / "maps/new.json").exists())
                output.write_text(json.dumps({"entry_status": 200, "surface": {"kind": "canvas"},
                                             "local_failures": [] if replays[-1] else ["maps/new.json"]}))
                return
            self.assertEqual(script, "observe-owned.mjs")
            url, folder, *requested = args
            self.assertEqual(url, link)
            self.files = folder / "files"
            files = [self.asset("index.html", b"<html><body><canvas></canvas></body></html>")]
            if requested:
                self.assertEqual(json.loads(requested[0]), ["maps/new.json"])
                if changed:
                    files[0] = self.asset("index.html", b"<html><body>other</body></html>")
                files.append(self.asset("maps/new.json", b'{"id": 1}'))
            else:
                files.append(self.asset("game.js", b"document.body.append('Ready')"))
            for row in files:
                row["url"] = base + row["path"]
            (folder / "observation.json").write_text(json.dumps({
                "entry_status": 200, "loaded": not requested, "entry": link, "repair_only": bool(requested),
                "files": files, "actions": [], "failures": []}))

        capture = self.tool["capture_portal"]
        args = Namespace(url=link, output=self.root / "ok", compare_build=None, actions=None,
                         require_files=None, sessions=1)
        with patch.dict("os.environ", {"GAME_IMPORT_OWNED_ROOTS": "https://team.example/releases/"}), \
                patch.dict(capture.__globals__, browser=browser), redirect_stdout(io.StringIO()):
            changed = False
            capture(args)
            receipt = json.loads((args.output / "capture.json").read_bytes())
            self.assertEqual(receipt["repaired_files"], ["maps/new.json"])
            self.assertEqual(replays, [False, True])
            self.assertEqual(receipt["status"], "observed_runtime")
            changed = True
            args.output = self.root / "changed"
            with self.assertRaisesRegex(ValueError, "同一文件不一致"):
                capture(args)
            self.assertFalse(args.output.exists())

    def test_official_pages_and_factory_intent(self):
        poki = "https://poki.com/zh/g/puzzle-demo"
        for raw, expected in [(PAGE, ("crazygames", PAGE)), (PAGE + "/?utm_medium=test", ("crazygames", PAGE)),
                              (poki, ("poki", poki))]:
            with self.subTest(raw=raw):
                self.assertEqual(game_sources.portal_page(raw), expected)
        for raw in (PAGE + "?build=18", PAGE.replace("www.crazygames.com", "www.crazygames.com.example"),
                    "https://play.crazygames.com/game/" + SLUG, "https://poki.com.example/zh/g/puzzle-demo"):
            with self.subTest(raw=raw):
                self.assertIsNone(game_sources.portal_page(raw))
        for page in (PAGE, poki):
            self.assertEqual(game_sources.infer_brief_source(self.root, "帮我取得这个游戏的工程 " + page), (page, None))
            self.assertEqual(game_sources.infer_brief_source(self.root, "参考这个游戏制作新游戏 " + page), (None, None))
        url, reason = game_sources.infer_brief_source(self.root, f"把这两款游戏的工程导入 {PAGE} {poki}")
        self.assertIsNone(url)
        self.assertTrue(reason)

    def test_crazygames_release_identity(self):
        discover = self.tool["discover_portal"]
        result = discover("crazygames", PAGE, crazy_page(GAME))
        self.assertEqual((result["title"], result["developer"], result["game_id"], result["launcher"]),
                         (GAME["name"], GAME["developer"], GAME["id"], ENTRY))
        self.assertTrue(result["version"])
        # 部分实际门户条目省略作者结构化字段，依然须保留可核验的游戏身份和发布目录。
        for value in (None, ""):
            with self.subTest(developer=value):
                self.assertEqual(discover("crazygames", PAGE, crazy_page({**GAME, "developer": value}))["launcher"], ENTRY)
        with self.assertRaises(ValueError):
            discover("crazygames", PAGE, crazy_page({**GAME, "id": None}))
        # 另一条同名详情、不同游戏的 CDN、平台 API 和宿主壳均不能交付为本游戏的发布入口。
        for changes in ({"slug": "other-game"}, {"loaderConfig": {"url": ENTRY.replace(SLUG, "other-game")}},
                        {"loaderConfig": {"url": GAME["desktopUrl"]}}, {"loaderConfig": {"url": ENTRY.replace("https:", "http:")}}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                discover("crazygames", PAGE, crazy_page({**GAME, **changes}))

    def test_poki_launcher_uses_current_game_query_and_uuid(self):
        page = "https://poki.com/zh/g/puzzle-demo"
        game_uuid = "00000001-0002-4003-8004-000000000005"
        launcher = f"https://games.poki.com/123456/{game_uuid}"
        game = {"id": 12345, "slug": "puzzle-demo", "developer": "Demo Studio", "title": "Puzzle Demo",
                "file": {"content": launcher}, "pokifordevs_game_id": game_uuid, "version_last_updated": "2026-08-01"}
        query = {"endpointName": "getGame", "status": "fulfilled", "originalArgs": {"slug": "puzzle-demo"}, "data": game}

        def page_html(current):
            # 首页也可能包含同名推荐，只有页面自身的 getGame 查询给出了版本和作者。
            state = {"api": {"queries": {"recommendation": {**query, "endpointName": "getHomepage"}, "current": current}}}
            return "<script>window.INITIAL_STATE = JSON.parse(" + json.dumps(json.dumps(state)) + ");</script>"

        discover = self.tool["discover_portal"]
        got = discover("poki", page, page_html(query))
        self.assertEqual((got["title"], got["developer"], got["game_id"], got["launcher"]),
                         ("Puzzle Demo", "Demo Studio", "12345", launcher))
        # 仅查来源时不启动浏览器，页面只允许声明同一产品在 Poki 的其他语言入口。
        alias = page.replace("/zh/", "/en/")
        alternatives = [alias, alias, alias.replace("poki.com", "poki.com.example"), alias + "?v=2", alias + "-2"]
        current = {**query, "data": {**game, "alternates": [{"href": url} for url in alternatives]}}
        capture = self.tool["capture_portal"]
        args = Namespace(url=page, output=self.root / "identity", metadata_only=True,
                         compare_build=None, sessions=1, require_files=None, actions=None)
        with patch.dict(capture.__globals__, read_page=lambda url: page_html(current), run_sessions=None), redirect_stdout(io.StringIO()):
            self.assertEqual(capture(args), 0)
        receipt = json.loads((args.output / "capture.json").read_bytes())
        self.assertEqual(receipt["registration_version"], f"poki:12345:123456:{game_uuid}:2026-08-01")
        self.assertEqual(receipt["aliases"], [alias])
        self.assertEqual(receipt["game_id"], "12345")
        self.assertEqual(receipt["files"], [])
        self.assertFalse(receipt["eligible_for_registration"])
        self.assertNotIn("launcher", receipt)
        for change in ({"originalArgs": {"slug": "second-game"}}, {"status": "pending"},
                       {"data": {**game, "pokifordevs_game_id": "74970c44-c95a-4b62-a27a-c3714faecaef"}}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                discover("poki", page, page_html({**query, **change}))

    def test_poki_redirects_only_follow_same_game_language(self):
        read_page = self.tool["read_page"]
        url = "https://poki.com/en/g/rope-man"
        real_client = httpx.Client
        seen = []

        def response(request):
            seen.append(str(request.url))
            if len(seen) == 1:
                return httpx.Response(302, headers={"location": redirect})
            return httpx.Response(200, text="同一游戏")

        def client(**options):
            return real_client(transport=httpx.MockTransport(response), **options)

        with patch.object(httpx, "Client", client):
            redirect = "/zh/g/rope-man"
            self.assertEqual(read_page(url), "同一游戏")
            self.assertEqual(seen, [url, "https://poki.com/zh/g/rope-man"])
            for redirect in ("/zh", "/zh/g/other", "/zh/g/rope-man?build=3", "//evil.example/zh/g/rope-man",
                             "http://poki.com/zh/g/rope-man", "/showcaptcha", url):
                seen.clear()
                with self.subTest(redirect=redirect), self.assertRaises(ValueError):
                    read_page(url)
                self.assertEqual(seen, [url])

    def test_gate_response_is_not_a_game_index(self):
        obs = self.observation()
        # 网关错误页经常也返回 HTTP 200，字节与其自身的摘要仍然一致。
        gate = self.asset("index.html", b"<!doctype html><title>Attention Required! | Cloudflare</title>"
                          b"<h1>Sorry, you have been blocked</h1>")
        with self.assertRaises(ValueError):
            self.tool["validate_observation"](SOURCE, {**obs, "files": [gate, obs["files"][1]]}, self.files)
        with self.assertRaises(ValueError):
            self.tool["validate_observation"](SOURCE, {**obs, "files": [obs["files"][1]]}, self.files)

    def test_observation_keeps_only_files_with_matching_content(self):
        obs = self.observation()
        rows = self.tool["validate_observation"](SOURCE, obs, self.files)
        self.assertEqual(set(rows), {"game.js", "index.html"})
        self.assertEqual(rows["game.js"], obs["files"][1])
        # 同长度替换也要触发哈希错误。
        original = (self.files / "game.js").read_bytes()
        (self.files / "game.js").write_bytes(b"X" * len(original))
        with self.assertRaises(ValueError):
            self.tool["validate_observation"](SOURCE, obs, self.files)

    def test_observation_rejects_paths_and_root_substitution(self):
        obs = self.observation()
        script = obs["files"][1]
        substitutions = [{"url": RELEASE.replace("/19/", "/18/") + "game.js"}, {"url": "https://example.com/game.js"},
                         {"path": "../outside.js"}, {"url": RELEASE + "other.js"}, {"bytes": script["bytes"] + 1}]
        for patch_row in substitutions:
            with self.subTest(change=patch_row), self.assertRaises(ValueError):
                self.tool["validate_observation"](SOURCE, {**obs, "files": [obs["files"][0], {**script, **patch_row}]}, self.files)
        # 观察目录是工作进程的输出，文件的父目录也可能已被改为链接。
        external = self.root / "external"
        external.mkdir()
        (external / "main.js").write_bytes((self.files / "game.js").read_bytes())
        (self.files / "code").symlink_to(external, target_is_directory=True)
        linked_row = {**script, "path": "code/main.js", "url": RELEASE + "code/main.js"}
        with self.assertRaises(ValueError):
            self.tool["validate_observation"](SOURCE, {**obs, "files": [obs["files"][0], linked_row]}, self.files)

    def test_observation_rejects_conflicting_variants(self):
        obs = self.observation()
        row = obs["files"][1]
        # 查询参数已去掉的多个响应竞争同一归档路径；后一条不能掩盖先前的内容。
        conflict = {**row, "sha256": hashlib.sha256(b"other variant").hexdigest()}
        with self.assertRaises(ValueError):
            self.tool["validate_observation"](SOURCE, {**obs, "files": [*obs["files"], conflict]}, self.files)
        # 显式带查询或片段的清单也不能直接变成相对文件名。
        for url in (row["url"] + "?variant=2", row["url"] + "#v"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.tool["validate_observation"](SOURCE, {**obs, "files": [obs["files"][0], {**row, "url": url}]}, self.files)

    def test_repeated_runs_merge_only_identical_files(self):
        obs = self.observation()
        collection = self.root / "merged"
        collection.mkdir()
        merged = {}
        merge = self.tool["merge_capture"]
        merge(SOURCE, obs, self.files, collection, merged)
        merge(SOURCE, obs, self.files, collection, merged)
        first = self.root / "first.zip"
        second = self.root / "second.zip"
        self.assertEqual(self.tool["archive_runtime"](first, collection, merged),
                         self.tool["archive_runtime"](second, collection, dict(reversed(merged.items()))))
        self.assertEqual(first.read_bytes(), second.read_bytes())
        # 两轮试玩的各自摘要都有效，也必须防止后来的一份换掉原版本的同名资源。
        incoming = self.root / "incoming"
        incoming.mkdir()
        for name in ("game.js", "index.html"):
            (incoming / name).write_bytes((self.files / name).read_bytes())
        raw = b"document.body.append('Variant')"
        (incoming / "game.js").write_bytes(raw)
        other = {**obs["files"][1], "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
        with self.assertRaises(ValueError):
            merge(SOURCE, {**obs, "files": [obs["files"][0], other]}, incoming, collection, merged)
        self.assertEqual((collection / "game.js").read_bytes(), (self.files / "game.js").read_bytes())

    def test_capture_only_portal_shell_writes_waiting_receipt(self):
        capture = self.tool["capture_portal"]
        output = self.root / "result"
        args = Namespace(url=PAGE, output=output, compare_build=None, actions=None, require_files=None, sessions=1)
        calls = []

        def shell_only(script, *params):
            # 浏览器只有外层门户回执，必须在执行本地回放之前停止并交付等待原因。
            calls.append(script)
            session = Path(params[3])
            session.mkdir()
            shell = {"entry": None, "loaded": False, "files": [], "surface": None,
                     "stop_reason": "no_game_document", "page_status": 200}
            (session / "observation.json").write_text(json.dumps(shell))

        with patch.dict(capture.__globals__, read_page=lambda _: crazy_page(GAME), browser=shell_only):
            with redirect_stdout(io.StringIO()):
                self.assertEqual(capture(args), 2)
        result = json.loads((output / "capture.json").read_bytes())
        self.assertEqual(calls, ["observe-portal.mjs"])
        self.assertEqual(result["status"], "awaiting_source")
        self.assertEqual(result["reason"], "详情页未进入匹配的游戏文档")
        self.assertFalse(result["eligible_for_registration"])
        self.assertFalse(list(output.glob("*.zip")))

    def test_canvas_timeout_is_distinct_from_an_empty_surface(self):
        """日志只能包含已知原因与计数，不能转录网页内容或把访问提示报成超时。"""
        describe = self.tool["observation_failure"]
        failure = {"stop_reason": "blank_surface", "screenshot_timeouts": 22, "failures": ["页面原文"]}
        self.assertEqual(describe(failure), "未确认游戏画面，观察期间画布截图超时 22 次")
        self.assertNotIn("超时", describe({"stop_reason": "blank_surface"}))
        self.assertNotIn("超时", describe({**failure, "stop_reason": "access_or_error_page"}))
        self.assertNotIn("页面原文", describe({"stop_reason": "页面原文"}))

    def test_tutorial_and_manual_requirements_cannot_hide_missing_maps(self):
        # 模拟动作验证成功、三首音频都在，但玩家从未点到后面四张地图。
        obs = self.observation()
        maps = [f"assets/maps/{n}.glb" for n in range(6)]
        music = [f"sound/{n}.mp3" for n in range(3)]
        obs["files"][1] = self.asset("game.js", ("const levels = " + json.dumps(maps)).encode())
        from tests.test_level_assets import model
        obs["files"].extend(self.asset(name, model()) for name in maps[:2])
        obs["files"].extend(self.asset(name, b"audio") for name in music)
        checks = [{"action": "expect", "passed": True}, {"action": "press", "passed": True},
                  {"action": "expect", "passed": True, "state_changed": True}]
        obs["actions"] = checks
        ready, collection = self.root / "ready", self.root / "collection"
        ready.mkdir()
        collection.mkdir()

        def browser(script, *params):
            if script == "observe-portal.mjs":
                folder = Path(params[3])
                shutil.copytree(self.files, folder / "files")
                (folder / "observation.json").write_text(json.dumps(obs))
            else:
                Path(params[1]).write_text(json.dumps({"entry_status": 200, "surface": {"kind": "canvas"},
                    "local_loaded": [maps[0]], "checks": checks, "gameplay_verified": True}))

        run, receipt = self.tool["run_sessions"], {}
        with patch.dict(run.__globals__, browser=browser):
            run(SOURCE, checks, 10, music, self.root, ready, collection, receipt)
        self.assertFalse(receipt["eligible_for_registration"])
        self.assertEqual(receipt["status"], "incomplete_runtime")
        self.assertEqual(receipt["missing_required"], maps[2:])
        self.assertEqual(receipt["level_assets"]["unobserved"], [maps[1]])
        self.assertEqual(receipt["level_assets"]["loaded"], maps[:1])
        self.assertEqual([r["path"] for r in receipt["failures"]], maps[2:])
        self.assertIn("缺失 4 项", receipt["reason"])

    def test_offline_status_requires_real_game_and_ordered_checks(self):
        obs = self.observation()
        checks = [{"action": "expect", "passed": True}, {"action": "press", "passed": True},
                  {"action": "expect", "passed": True, "state_changed": True}]
        obs["actions"] = checks
        replay = {"entry_status": 200, "surface": {"kind": "canvas", "width": 640, "height": 480},
                  "visible_text": "Game ready", "local_failures": [], "external_origins": [],
                  "external_navigation_origins": [], "host_redirect": None, "page_errors": [],
                  "checks": checks, "gameplay_verified": True}
        status = self.tool["runtime_status"]
        self.assertEqual(status(obs, replay)[0], "verified_runtime")
        for change in ({"stage_probes_truncated": True}, {"stage_probes": [{"status": "uncovered"}]},
                       {"local_loaded_truncated": True}):
            with self.subTest(change=change):
                self.assertEqual(status(obs, {**replay, **change})[0], "observed_runtime")
        with self.subTest(case="点击前后都是同一张画布"):
            unchanged = [*checks[:2], {"action": "expect", "passed": True}]
            self.assertEqual(status(obs, {**replay, "checks": unchanged})[0], "observed_runtime")
        with self.subTest(case="门户壳中的按钮"):
            self.assertEqual(status({**obs, "entry": None, "loaded": False, "files": [], "surface": None}, replay)[0], "awaiting_source")
        with self.subTest(case="宿主跳转"):
            self.assertEqual(status(obs, {**replay, "host_redirect": "https://poki.com/sitelock",
                                         "external_navigation_origins": ["https://poki.com"]})[0], "host_bound")
        for change in ({"local_failures": ["assets/level2.json"]}, {"page_errors": ["缺少地图数据"]}):
            with self.subTest(change=change):
                self.assertEqual(status(obs, {**replay, **change})[0], "incomplete_runtime")
        with self.subTest(case="捕获时同路径不同字节"):
            self.assertEqual(status({**obs, "failures": [{"path": "skins.png", "reason": "同一发布路径对应不同字节"}]}, replay)[0], "incomplete_runtime")
        with self.subTest(case="只看到可见画布"):
            self.assertEqual(status({**obs, "actions": []}, {**replay, "checks": [], "gameplay_verified": False})[0], "observed_runtime")
        # 即使布尔汇总为真，也须对照实际操作，而不是错误接纳空回执、失败步骤和单独的文本检查。
        for incomplete in ([], [checks[0]], checks[:2], [*checks[:2], {"action": "expect", "passed": False}]):
            with self.subTest(checks=incomplete):
                self.assertEqual(status(obs, {**replay, "checks": incomplete})[0], "observed_runtime")
        with self.subTest(case="最后一次断言失败"):
            self.assertEqual(status(obs, {**replay, "checks": [*checks[:2], {"action": "expect", "passed": False}],
                                        "gameplay_verified": False})[0], "observed_runtime")

    def test_register_checks_captured_release_and_source(self):
        from argparse import Namespace

        obs = self.observation()
        rows = self.tool["validate_observation"](SOURCE, obs, self.files)
        archive = self.root / "demo-web.zip"
        digest = self.tool["archive_runtime"](archive, self.files, rows)
        args = Namespace(url=PAGE, archive=archive, title="测试游戏", version="19",
                         project_root=None, kind="web-release", replace=False)
        good = {"platform": "crazygames", "source_url": PAGE, "filename": archive.name, "archive_sha256": digest,
                "status": "verified_runtime", "eligible_for_registration": True}
        capture = self.root / "capture.json"
        with patch.object(sys, "path", [str(TOOLS), *sys.path]):
            register = runpy.run_path(str(TOOLS / "game-source.py"))["register"]
        with patch.dict(register.__globals__, ROOT=self.root):
            # 即使补齐了 ZIP 的全部字节，依赖宿主、来源错配或回执摘要错配都不能绑定正式链接。
            for change in ({"status": "host_bound", "eligible_for_registration": False}, {"source_url": PAGE + "-other"},
                           {"archive_sha256": "0" * 64}, {"filename": "other.zip"}):
                capture.write_text(json.dumps({**good, **change}))
                with self.subTest(change=change), self.assertRaises(ValueError):
                    register(args)
            capture.write_text(json.dumps(good))
            register(args)
        records = list((self.root / "resources/game-sources/records").glob("*.json"))
        self.assertEqual(len(records), 1)
        self.assertEqual(json.loads(records[0].read_bytes())["archive_sha256"], digest)

    def test_register_recomputes_coverage_for_old_verified_capture(self):
        obs = self.observation()
        obs["files"][1] = self.asset("game.js", b"load('maps/later.glb')")
        rows = self.tool["validate_observation"](SOURCE, obs, self.files)
        archive = self.root / "demo.zip"
        digest = self.tool["archive_runtime"](archive, self.files, rows)
        (self.root / "capture.json").write_text(json.dumps({
            "platform": "crazygames", "source_url": PAGE, "filename": archive.name, "archive_sha256": digest,
            "status": "verified_runtime", "eligible_for_registration": True}))
        args = Namespace(url=PAGE, archive=archive, title="测试游戏", version="19",
                         project_root=None, kind="web-release", replace=False)
        with patch.object(sys, "path", [str(TOOLS), *sys.path]):
            register = runpy.run_path(str(TOOLS / "game-source.py"))["register"]
        with patch.dict(register.__globals__, ROOT=self.root), self.assertRaisesRegex(ValueError, "maps/later.glb"):
            register(args)
        self.assertFalse(list((self.root / "resources/game-sources/records").glob("*.json")))
