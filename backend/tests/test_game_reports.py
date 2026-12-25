"""游戏数据看板接口回归，只使用临时 SQLite 和本地上游替身。"""

import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from threading import Event
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.auth import LoginRequiredMiddleware
from app.api.routes.auth import router as auth_router
from app.api.routes.game_reports import router
from tests.offline_business import offline_auth, offline_reports
from app.services.game_reports import ReportUpstreamError


REPORTS_PATH = "/api/game-reports"
GAMES_PATH = f"{REPORTS_PATH}/games"
REMOVE_PATH = f"{GAMES_PATH}/remove"
REFRESH_PATH = f"{REPORTS_PATH}/refresh"
WRITE_HEADERS = {"X-Requested-With": "GameAgent"}
GAME_ID = "96777"
OTHER_GAME_ID = "96778"


def report_row(game_id: str, name: str, day: str) -> dict:
    return {"dwDate": day, "gameId": game_id, "gameName": name, "h5PlayUv": 10}


class FakeReportClient:
    """按日期返回已归一化的夹具，记录调用以区分回源和缓存命中。"""

    def __init__(self, *, configured: bool = True):
        self.configured = configured
        self.rows: dict[str, list[dict]] = {}
        self.calls: list[tuple[str, date | None, date | None]] = []
        self.error: str | None = None

    def fetch(self, game_id: str, date_from: date | None, date_to: date | None) -> list[dict]:
        self.calls.append((game_id, date_from, date_to))
        if not self.configured:
            raise AssertionError("未配置时不应请求上游")
        if self.error is not None:
            raise ReportUpstreamError(self.error)
        rows = self.rows.get(game_id, [])
        # 上游客户端在未指定日期时只返回当前游戏的最新一条日报。
        if date_from is None and date_to is None:
            return [max(rows, key=lambda row: row["dwDate"]).copy()] if rows else []
        start = date_from.isoformat() if date_from is not None else None
        end = date_to.isoformat() if date_to is not None else None
        return [
            row.copy()
            for row in rows
            if (start is None or start <= row["dwDate"]) and (end is None or row["dwDate"] <= end)
        ]


class GameReportsTests(unittest.TestCase):
    def setUp(self):
        self.tmp_path = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.upstream = FakeReportClient()
        self.app = self.make_app(self.upstream)
        self.client = TestClient(self.app, base_url="https://testserver")
        self.addCleanup(self.client.close)

    def make_app(self, upstream: FakeReportClient) -> FastAPI:
        """只挂载看板路由，不启动主应用或加载真实上游配置。"""
        app = FastAPI()
        app.state.game_report_store = offline_reports(self.tmp_path / "reports.sqlite3", upstream)
        app.include_router(router, prefix="/api")
        return app

    def enable_auth(self):
        # 复用实际中间件和登录路由，账号仅在临时库中创建。
        self.app.state.auth_store = offline_auth(self.tmp_path / "auth.sqlite3")
        self.app.include_router(auth_router, prefix="/api")
        self.app.add_middleware(LoginRequiredMiddleware)

    def login(self):
        credentials = {"username": "report-tests", "password": "report-tests-only"}
        self.app.state.auth_store.create_user(**credentials)
        response = self.client.post("/api/auth/login", json=credentials, headers=WRITE_HEADERS)
        self.assertEqual(response.status_code, 200, response.text)

    def register(self, game_id: str) -> dict:
        response = self.client.post(GAMES_PATH, json={"game_id": game_id}, headers=WRITE_HEADERS)
        self.assertIn(response.status_code, (200, 201), response.text)
        game = response.json()
        self.assertEqual(game["game_id"], game_id)
        return game

    def get_reports(self, **params) -> dict:
        response = self.client.get(REPORTS_PATH, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["Cache-Control"], "private, no-store")
        return response.json()

    def assert_remove(self, game_id: str, *, removed: bool):
        response = self.client.post(REMOVE_PATH, json={"game_id": game_id}, headers=WRITE_HEADERS)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["Cache-Control"], "private, no-store")
        self.assertEqual(response.json(), {"game_id": game_id, "removed": removed})

    def test_unregistered_games_never_fetch_upstream(self):
        self.upstream.rows[GAME_ID] = [report_row(GAME_ID, "星河消除", "2026-11-02")]
        expected = {
            "configured": True, "total_registered": 0, "last_synced_at": None, "games": [], "rows": [],
        }
        self.assertEqual(self.get_reports(), expected)
        self.assertEqual(self.get_reports(game_id=GAME_ID), expected)
        refreshed = self.client.post(REFRESH_PATH, params={"game_id": GAME_ID})
        self.assertEqual(refreshed.status_code, 200, refreshed.text)
        self.assertEqual(refreshed.json(), expected)
        self.assertEqual(self.upstream.calls, [])

    def test_unconfigured_board_reports_disabled(self):
        self.register(GAME_ID)
        upstream = FakeReportClient(configured=False)
        with TestClient(self.make_app(upstream)) as client:
            for response in (client.get(REPORTS_PATH), client.post(REFRESH_PATH)):
                self.assertEqual(response.status_code, 200, response.text)
                self.assertIs(response.json()["configured"], False)
                self.assertEqual(response.json()["total_registered"], 1)
        self.assertEqual(upstream.calls, [])

    def test_registration_is_idempotent_and_board_shows_each_latest_row(self):
        # 两个游戏的最新日期不同，避免误把全局最新日期当作各游戏的最新日期。
        self.upstream.rows[GAME_ID] = [
            report_row(GAME_ID, "星河消除", "2026-11-01"),
            report_row(GAME_ID, "星河消除", "2026-11-04"),
        ]
        self.upstream.rows[OTHER_GAME_ID] = [
            report_row(OTHER_GAME_ID, "深海拼图", "2026-11-03"),
            report_row(OTHER_GAME_ID, "深海拼图", "2026-11-02"),
        ]
        game = self.register(GAME_ID)
        calls = self.upstream.calls.copy()
        self.assertEqual(self.register(GAME_ID), game)
        self.assertEqual(self.upstream.calls, calls)
        self.register(OTHER_GAME_ID)

        board = self.get_reports()
        self.assertEqual(board["total_registered"], 2)
        self.assertIsInstance(board["last_synced_at"], str)
        self.assertCountEqual(
            [(game["game_id"], game["game_name"], game["status"]) for game in board["games"]],
            [(GAME_ID, "星河消除", "ready"), (OTHER_GAME_ID, "深海拼图", "ready")],
        )
        self.assertCountEqual(
            [(row["gameId"], row["gameName"], row["dwDate"], row["h5PlayUv"]) for row in board["rows"]],
            [(GAME_ID, "星河消除", "2026-11-04", 10), (OTHER_GAME_ID, "深海拼图", "2026-11-03", 10)],
        )
        self.assertCountEqual(self.upstream.calls, [(GAME_ID, None, None), (OTHER_GAME_ID, None, None)])

    def test_registry_keeps_games_without_report_rows(self):
        game = self.register(GAME_ID)
        self.assertEqual(game["status"], "empty")
        self.assertFalse(game["error"])
        # 重新创建存储实例，确认没有报表行的游戏也实际写入了 SQLite。
        upstream = FakeReportClient()
        with TestClient(self.make_app(upstream)) as client:
            response = client.get(REPORTS_PATH)
        self.assertEqual(response.status_code, 200, response.text)
        board = response.json()
        self.assertEqual(board["total_registered"], 1)
        self.assertEqual(board["rows"], [])
        self.assertEqual([(game["game_id"], game["status"]) for game in board["games"]], [(GAME_ID, "empty")])
        self.assertEqual(upstream.calls, [])

    def test_registration_rejects_ids_other_than_ascii_digits(self):
        for game_id in ("", "96777x", "９６７７７"):
            with self.subTest(game_id=game_id):
                response = self.client.post(GAMES_PATH, json={"game_id": game_id})
                self.assertIn(response.status_code, (400, 422), response.text)
        self.assertEqual(self.get_reports()["total_registered"], 0)
        self.assertEqual(self.upstream.calls, [])

    def test_remove_only_exact_id_and_all_its_periods_then_register_again(self):
        self.enable_auth()
        self.login()
        similar_id = "0" + GAME_ID
        day = date(2026, 11, 2)
        self.upstream.rows[GAME_ID] = [report_row(GAME_ID, "原游戏", day.isoformat())]
        self.upstream.rows[similar_id] = [report_row(similar_id, "保留游戏", day.isoformat())]
        self.register(GAME_ID)
        self.register(similar_id)
        self.get_reports(date_from=day)
        self.upstream.calls.clear()

        self.assert_remove(OTHER_GAME_ID, removed=False)
        self.assert_remove(GAME_ID, removed=True)
        self.assert_remove(GAME_ID, removed=False)
        for params in ({}, {"date_from": day}):
            board = self.get_reports(**params)
            self.assertEqual(board["total_registered"], 1)
            self.assertEqual([game["game_id"] for game in board["games"]], [similar_id])
            self.assertEqual(board["rows"], self.upstream.rows[similar_id])
        self.assertEqual(self.upstream.calls, [])

        # 重录后最新和历史区间都必须重新取数，不能复用已删除的快照。
        self.upstream.rows[GAME_ID] = [report_row(GAME_ID, "新游戏", day.isoformat())]
        self.assertEqual(self.register(GAME_ID)["game_name"], "新游戏")
        board = self.get_reports(game_id=GAME_ID, date_from=day)
        self.assertEqual(board["total_registered"], 2)
        self.assertEqual(board["rows"], self.upstream.rows[GAME_ID])
        self.assertEqual(self.upstream.calls, [(GAME_ID, None, None), (GAME_ID, day, day)])

    def test_remove_rejects_invalid_ids_without_changing_board(self):
        self.enable_auth()
        self.login()
        self.register(GAME_ID)
        self.upstream.calls.clear()
        for game_id in ("", "96777x", "９６７７７", "1" * 25, 96777, None):
            with self.subTest(game_id=game_id):
                response = self.client.post(REMOVE_PATH, json={"game_id": game_id}, headers=WRITE_HEADERS)
                self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(self.get_reports()["total_registered"], 1)
        self.assertEqual(self.upstream.calls, [])

    def test_remove_during_registration_discards_failed_fetch(self):
        peer = offline_reports(self.tmp_path / "reports.sqlite3", FakeReportClient())

        def remove_then_fail(*args):
            self.assertTrue(peer.remove(GAME_ID)["removed"])
            raise ReportUpstreamError("模拟登记期间上游超时")

        with patch.object(self.upstream, "fetch", remove_then_fail):
            self.register(GAME_ID)
        self.assertEqual(peer.query()["total_registered"], 0)

    def test_remove_after_batch_read_skips_pending_refresh(self):
        self.register(GAME_ID)
        self.register(OTHER_GAME_ID)
        self.upstream.calls.clear()
        store = self.app.state.game_report_store
        peer = offline_reports(self.tmp_path / "reports.sqlite3", FakeReportClient())
        read = store._board_snapshots

        def read_then_remove(*args):
            batch = read(*args)
            if GAME_ID in batch[1]:
                peer.remove(GAME_ID)
            return batch

        with patch.object(store, "_board_snapshots", read_then_remove):
            board = store.query(refresh=True)
        self.assertEqual(board["total_registered"], 1)
        self.assertEqual([game["game_id"] for game in board["games"]], [OTHER_GAME_ID])
        self.assertEqual(self.upstream.calls, [(OTHER_GAME_ID, None, None)])

    def test_inflight_refresh_cannot_write_to_new_registration(self):
        self.register(GAME_ID)
        # 保留更大的 rowid，模拟 PostgreSQL 登记序列在删除后不会回退。
        self.register(OTHER_GAME_ID)
        store = self.app.state.game_report_store
        upstream = FakeReportClient()
        upstream.rows[GAME_ID] = [report_row(GAME_ID, "新登记", "2026-11-01")]
        peer = offline_reports(self.tmp_path / "reports.sqlite3", upstream)
        started, resume = Event(), Event()
        day = date(2026, 11, 2)

        def delayed_fetch(*args):
            started.set()
            self.assertTrue(resume.wait(timeout=5), "回源期间不应阻塞其他实例删除和重录")
            return [report_row(GAME_ID, "旧登记", day.isoformat())]

        # 新旧登记都没有该日快照，不能只靠快照时间判断是否允许写回。
        with patch.object(self.upstream, "fetch", delayed_fetch), ThreadPoolExecutor(1) as pool:
            future = pool.submit(store.query, game_id=GAME_ID, date_from=day, date_to=day, refresh=True)
            try:
                self.assertTrue(started.wait(timeout=5))
                self.assertTrue(peer.remove(GAME_ID)["removed"])
                peer.register(GAME_ID)
            finally:
                resume.set()
            board = future.result()

        self.assertEqual(board["rows"], [])
        self.assertEqual(board["games"][0]["game_name"], "新登记")
        self.assertEqual(peer.query(game_id=GAME_ID)["rows"], upstream.rows[GAME_ID])
        self.assertEqual(peer.query(game_id=GAME_ID, date_from=day, date_to=day)["rows"], [])
        self.assertEqual(upstream.calls, [(GAME_ID, None, None), (GAME_ID, day, day)])

    def test_date_name_and_id_filters_apply_to_query_and_refresh(self):
        self.upstream.rows[GAME_ID] = [
            report_row(GAME_ID, "星河消除", day) for day in ("2026-11-01", "2026-11-02", "2026-11-05")
        ]
        self.upstream.rows[OTHER_GAME_ID] = [report_row(OTHER_GAME_ID, "深海拼图", "2026-11-03")]
        self.register(GAME_ID)
        self.register(OTHER_GAME_ID)
        dates = {"date_from": "2026-11-02", "date_to": "2026-11-04"}

        # 两种筛选各自都有结果，但名称和 ID 指向不同游戏时应取交集。
        mismatched = {"name": "深海拼图", "game_id": GAME_ID, **dates}
        self.assertEqual(self.get_reports(**mismatched)["rows"], [])
        response = self.client.post(REFRESH_PATH, params=mismatched)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["rows"], [])
        params = {"name": "星河消除", "game_id": GAME_ID, **dates}
        board = self.get_reports(**params)
        self.assertEqual([game["game_id"] for game in board["games"]], [GAME_ID])
        self.assertEqual([(row["gameId"], row["dwDate"]) for row in board["rows"]], [(GAME_ID, "2026-11-02")])

        # 同一范围已经查询过，刷新仍应回源，但不能刷新被筛掉的游戏。
        self.upstream.rows[GAME_ID].append(report_row(GAME_ID, "星河消除", "2026-11-04"))
        self.upstream.calls.clear()
        refreshed = self.client.post(REFRESH_PATH, params=params)
        self.assertEqual(refreshed.status_code, 200, refreshed.text)
        self.assertCountEqual(
            [(row["gameId"], row["dwDate"]) for row in refreshed.json()["rows"]],
            [(GAME_ID, "2026-11-02"), (GAME_ID, "2026-11-04")],
        )
        self.assertEqual(self.upstream.calls, [(GAME_ID, date(2026, 11, 2), date(2026, 11, 4))])

    def test_single_date_bound_queries_that_day_only(self):
        self.upstream.rows[GAME_ID] = [
            report_row(GAME_ID, "星河消除", day) for day in ("2026-11-01", "2026-11-02", "2026-11-03")
        ]
        self.register(GAME_ID)
        day = date(2026, 11, 2)
        for field in ("date_from", "date_to"):
            with self.subTest(field=field):
                params = {field: day.isoformat()}
                self.assertEqual([row["dwDate"] for row in self.get_reports(**params)["rows"]], [day.isoformat()])
                self.upstream.calls.clear()
                refreshed = self.client.post(REFRESH_PATH, params=params)
                self.assertEqual(refreshed.status_code, 200, refreshed.text)
                self.assertEqual([row["dwDate"] for row in refreshed.json()["rows"]], [day.isoformat()])
                self.assertEqual(self.upstream.calls, [(GAME_ID, day, day)])

    def test_date_range_accepts_31_inclusive_days_but_rejects_invalid_ranges(self):
        self.register(GAME_ID)
        invalid_ranges = (
            {"date_from": "2026-01-01", "date_to": "2026-02-01"},
            {"date_from": "2026-01-02", "date_to": "2026-01-01"},
            {"date_from": "2026-02-30"},
        )
        for method, path in (("GET", REPORTS_PATH), ("POST", REFRESH_PATH)):
            with self.subTest(method=method):
                response = self.client.request(method, path, params={"date_from": "2026-01-01", "date_to": "2026-01-31"})
                self.assertEqual(response.status_code, 200, response.text)
            self.upstream.calls.clear()
            for params in invalid_ranges:
                with self.subTest(method=method, params=params):
                    response = self.client.request(method, path, params=params)
                    self.assertIn(response.status_code, (400, 422), response.text)
                    self.assertEqual(self.upstream.calls, [])

    def test_cached_query_survives_reopening_sqlite_without_refetching(self):
        self.upstream.rows[GAME_ID] = [report_row(GAME_ID, "星河消除", "2026-11-02")]
        self.register(GAME_ID)
        params = {"game_id": GAME_ID, "date_from": "2026-11-02", "date_to": "2026-11-03"}
        first = self.get_reports(**params)
        self.assertEqual([row["dwDate"] for row in first["rows"]], ["2026-11-02"])
        self.assertTrue(self.upstream.calls)
        calls = self.upstream.calls.copy()
        self.assertEqual(self.get_reports(**params), first)
        self.assertEqual(self.upstream.calls, calls)

        # 新应用和新上游替身只能从同一个 SQLite 文件读回登记及报表缓存。
        upstream = FakeReportClient()
        with TestClient(self.make_app(upstream)) as client:
            response = client.get(REPORTS_PATH, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), first)
        self.assertEqual(upstream.calls, [])

    def test_cold_query_reports_upstream_failure_without_rows(self):
        self.upstream.error = "模拟上游首次查询失败"
        self.register(GAME_ID)
        board = self.get_reports(game_id=GAME_ID, date_from="2026-11-02")
        self.assertIn((GAME_ID, date(2026, 11, 2), date(2026, 11, 2)), self.upstream.calls)
        self.assertEqual(board["total_registered"], 1)
        self.assertEqual(board["rows"], [])
        self.assertIsNone(board["last_synced_at"])
        game, = board["games"]
        self.assertEqual(game["game_id"], GAME_ID)
        self.assertEqual(game["status"], "error")
        self.assertIn(self.upstream.error, game["error"])

    def test_failed_forced_refresh_returns_stale_cached_rows(self):
        self.upstream.rows[GAME_ID] = [report_row(GAME_ID, "星河消除", "2026-11-02")]
        self.register(GAME_ID)
        params = {"game_id": GAME_ID, "date_from": "2026-11-02", "date_to": "2026-11-03"}
        cached = self.get_reports(**params)
        self.assertEqual([row["dwDate"] for row in cached["rows"]], ["2026-11-02"])
        self.assertEqual(cached["games"][0]["status"], "ready")

        # 刷新失败应保留上次成功的数据与同步时间，并标记为陈旧。
        self.upstream.error = "模拟上游刷新失败"
        self.upstream.calls.clear()
        response = self.client.post(REFRESH_PATH, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        board = response.json()
        self.assertEqual(self.upstream.calls, [(GAME_ID, date(2026, 11, 2), date(2026, 11, 3))])
        self.assertEqual(board["rows"], cached["rows"])
        self.assertEqual(board["last_synced_at"], cached["last_synced_at"])
        game, = board["games"]
        self.assertEqual(game["status"], "stale")
        self.assertEqual(game["synced_at"], cached["games"][0]["synced_at"])
        self.assertIn(self.upstream.error, game["error"])

    def test_reports_require_login_and_browser_write_header(self):
        self.enable_auth()
        payload = {"game_id": GAME_ID}

        self.assertEqual(self.client.get(REPORTS_PATH).status_code, 401)
        self.assertEqual(self.client.post(GAMES_PATH, json=payload, headers=WRITE_HEADERS).status_code, 401)
        self.assertEqual(self.client.post(REMOVE_PATH, json=payload, headers=WRITE_HEADERS).status_code, 401)
        self.assertEqual(self.client.post(REFRESH_PATH, headers=WRITE_HEADERS).status_code, 401)

        self.login()
        self.assertEqual(self.client.post(GAMES_PATH, json=payload).status_code, 403)
        self.assertEqual(self.get_reports()["total_registered"], 0)
        self.assertEqual(self.upstream.calls, [])
        self.register(GAME_ID)
        calls = self.upstream.calls.copy()
        self.assertEqual(self.client.post(REFRESH_PATH).status_code, 403)
        self.assertEqual(self.client.post(REMOVE_PATH, json=payload).status_code, 403)
        # 同一登录会话降为普通用户后，即使带正确写请求头也不能删除。
        with self.app.state.auth_store.database.connect() as db:
            db.execute("UPDATE users SET role = 'viewer' WHERE username = 'report-tests'")
        self.assertEqual(self.client.post(REMOVE_PATH, json=payload, headers=WRITE_HEADERS).status_code, 403)
        self.assertEqual(self.get_reports()["total_registered"], 1)
        self.assertEqual(self.upstream.calls, calls)


if __name__ == "__main__":
    unittest.main()
