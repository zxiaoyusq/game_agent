"""用门户元数据、实际响应和离线回执的小样本验证链接转工程；测试期间不访问外网。"""

from argparse import Namespace
from contextlib import redirect_stdout
import hashlib
import io
import json
import runpy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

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
        for change in ({"originalArgs": {"slug": "second-game"}}, {"status": "pending"},
                       {"data": {**game, "pokifordevs_game_id": "74970c44-c95a-4b62-a27a-c3714faecaef"}}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                discover("poki", page, page_html({**query, **change}))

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
        self.assertFalse(result["eligible_for_registration"])
        self.assertFalse(list(output.glob("*.zip")))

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
