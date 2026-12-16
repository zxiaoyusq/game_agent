"""使用隔离工作区验证运行封面、事件历史及按 ID 轮询的持久化契约。"""

import asyncio
import json
import os
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, closing
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.services.produced_game_deletion import delete_project
from app.services.workflow import engine, run_store, task_query


class RunPersistenceTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.store = self.root / "state"
        stack.enter_context(patch.object(engine, "ROOT", self.root))
        stack.enter_context(patch.object(engine, "STORE", self.store))
        project = {"id": "game", "name": "运行存储验收", "workspace": "games/game",
                   "created_at": engine.now(), "stages": [
                       {"id": stage, "label": label, "run_id": None, "status": "pending"}
                       for stage, label in engine.STAGES]}
        (self.root / project["workspace"]).mkdir(parents=True)
        engine.save("projects", project)

    def record(self, identifier):
        now = engine.now()
        return {"id": identifier, "project_id": "game", "stage": "code", "execution_mode": "standalone",
                "created_at": now, "updated_at": now, "status": "queued", "attempt": 1, "artifacts": [], "events": []}

    def query(self, identifier, *, after=None, limit=2):
        return task_query.query_task(identifier, kind="run", allowed=("game",), scope="web:tester",
                                     download_base=None, image_jobs=None, image_owner=None, can_create_projects=False,
                                     project_id=None, limit=limit, after_event=after)

    def test_event_pages_match_live_state_and_visible_output(self):
        engine.save("runs", self.record("visible"))
        engine.set_status("visible", "running")
        engine.event("visible", "model_started", "开始", {"call_id": "call-1", "model": "demo", "messages": 7})
        engine.event("visible", "model_completed", "已返回", {"call_id": "call-1", "model": "demo",
                      "usage": {"total_tokens": 45}, "content": "草图已完成"})
        engine.event("visible", "graph_update", "公开正文", {"message": {"type": "ai", "content": "关卡已定稿"}})
        engine.event("visible", "graph_update", "工具回执", {"message": {"type": "tool", "content": "内部工具输出"}})
        result = self.query("visible", after=1, limit=1)
        self.assertEqual([event["seq"] for event in result["events"]], [2])
        self.assertEqual(result["next_event_cursor"], 2)
        self.assertTrue(result["has_more_events"])
        self.assertEqual(result["status"], "running")
        self.assertEqual(result["output"]["text"], "关卡已定稿")
        self.assertEqual(result["output"]["latest_event"]["seq"], 4)
        self.assertEqual(result["metrics"]["total_tokens"], 45)
        self.assertNotIn("内部工具输出", json.dumps(result, ensure_ascii=False))
        engine.set_status("visible", "completed", summary="制作完成")
        end = self.query("visible", after=4)
        self.assertEqual(end["events"], [])
        self.assertEqual(end["output"]["summary"], "制作完成")
        self.assertEqual(end["metrics"]["total_tokens"], 45)

    def test_legacy_read_preserves_bytes_and_next_append_preserves_history(self):
        # 直接写入升级前的文件；不能用新版本的 save 制造一个伪旧任务。
        old = self.record("old")
        old["events"].append({"seq": 1, "type": "queued", "time": old["created_at"], "message": "旧事件", "data": {}})
        old["knowledge_snapshot"] = [{"path": "genre/docs/old", "content": "冻结的旧版设计"}]
        path = self.store / "runs/old.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        raw = json.dumps(old, ensure_ascii=False, indent=2).encode()
        path.write_bytes(raw)
        self.assertEqual(engine.load("runs", "old")["events"], old["events"])
        self.assertEqual(self.query("old")["event_cursor"], 1)
        self.assertEqual(path.read_bytes(), raw, "查询旧项目必须只读")
        engine.event("old", "queued", "升级后事件")
        current = engine.load("runs", "old")
        self.assertEqual(current["events"][0], old["events"][0])
        self.assertEqual([(entry["seq"], entry["message"]) for entry in current["events"]],
                         [(1, "旧事件"), (2, "升级后事件")])
        self.assertEqual(current["knowledge_snapshot"], old["knowledge_snapshot"])
        self.assertEqual(self.query("old", after=1)["event_cursor"], 2)

    def test_migrated_model_receipt_keeps_original_and_supports_separate_page(self):
        old = self.record("older")
        old["events"] = [
            {"seq": 1, "time": "2026-01-01T00:00:01+00:00", "type": "model_started", "message": "开始",
             "data": {"call_id": "c1", "messages": 7}},
            {"seq": 2, "time": "2026-01-01T00:00:05+00:00", "type": "model_completed", "message": "结束",
             "data": {"call_id": "c1", "content": "已完成"}},
        ]
        path = self.store / "runs/older.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(old, ensure_ascii=False), encoding="utf8")
        engine.event("older", "queued", "再次排队")
        # 起点在上一页，完成事件仍可提供耗时；导出则保留原始回执。
        _, entries, _, _ = run_store.page(path, 1, 1)
        self.assertEqual((entries[0]["data"]["elapsed_seconds"], entries[0]["data"]["messages"]), (4, 7))
        self.assertEqual(engine.load("runs", "older")["events"][:2], old["events"])
        _, entries, cursor, _ = run_store.page(path, 10**30, 1)
        self.assertEqual((entries, cursor), ([], 3))

    def test_concurrent_append_and_poll_return_ordered_consistent_snapshots(self):
        engine.save("runs", self.record("concurrent"))
        reader_ready = threading.Event()
        writes_began = threading.Event()
        reader_done = threading.Event()

        def emit(batch):
            self.assertTrue(reader_ready.wait(timeout=10))
            engine.event("concurrent", "phase_started", f"批次 {batch} 第 0 项", {"phase": "prepare"})
            writes_began.set()
            try:
                for index in range(1, 10):
                    engine.event("concurrent", "phase_started", f"批次 {batch} 第 {index} 项", {"phase": "prepare"})
            finally:
                reader_done.set()

        def read():
            reader_ready.set()
            self.assertTrue(writes_began.wait(timeout=10))
            for _ in range(6):
                page = self.query("concurrent", limit=3)
                cursor = page["event_cursor"]
                self.assertEqual(page["output"]["latest_event"]["seq"], cursor)
                self.assertEqual([entry["seq"] for entry in page["events"]],
                                 list(range(max(1, cursor - 2), cursor + 1)))
                if reader_done.is_set():
                    break

        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(read)] + [pool.submit(emit, batch) for batch in range(3)]
            for future in futures:
                future.result(timeout=30)
        events = engine.load("runs", "concurrent")["events"]
        self.assertEqual([item["seq"] for item in events], list(range(1, 31)))
        self.assertEqual(len({item["message"] for item in events}), 30)

    def test_index_is_stable_and_large_frozen_inputs_remain_available(self):
        # 冻结资料与产物详情不能被截断，也不应随百字节事件反复重写。
        record = self.record("snapshot")
        frozen = [{"path": "genre/ref.md", "content": "不可变设计要求" * 30_000}]
        record["knowledge_snapshot"] = frozen
        engine.save("runs", record)
        path = self.store / "runs/snapshot.json"
        before = path.stat()
        raw = path.read_bytes()
        self.assertLess(len(raw), 8192)
        self.assertNotIn("不可变设计要求", raw.decode())
        self.assertTrue((self.store / "inputs/snapshot/run.sqlite").is_file())
        engine.event("snapshot", "queued", "等待执行")
        engine.set_status("snapshot", "running")
        self.assertEqual((path.stat().st_ino, path.stat().st_mtime_ns, path.read_bytes()),
                         (before.st_ino, before.st_mtime_ns, raw))
        self.assertEqual(engine.load("runs", "snapshot")["knowledge_snapshot"], frozen)

    @unittest.skipUnless(Path("/proc/self/io").is_file(), "读写字节回归仅适用于 Linux")
    def test_append_and_id_lookup_do_not_read_or_write_megabytes_of_old_events(self):
        record = self.record("large")
        # 测试负载保留普通事件 JSON 形状，不往数据库写二进制或 Base64。
        record["events"] = [
            {"seq": index, "time": record["created_at"], "type": "graph_update", "message": "历史设计输出",
             "data": {"message": {"type": "ai", "content": f"第 {index} 版 " + "a" * 16_000}}}
            for index in range(1, 257)]
        engine.save("runs", record)
        # 先加载正常路径，解释器导入和测试框架本身的 I/O 不算进存储预算。
        self.assertEqual(self.query("large", after=250, limit=1)["event_cursor"], 256)
        def counters():
            return {key: int(value) for key, value in (line.split(":") for line in Path("/proc/self/io").read_text().splitlines())}

        before = counters()
        engine.event("large", "model_started", "开始收尾", {"call_id": "end", "model": "demo", "messages": 7})
        engine.event("large", "model_completed", "收尾完成", {"call_id": "end", "model": "demo",
                     "content": "游戏已就绪", "usage": {"total_tokens": 3}})
        after_append = counters()
        result = self.query("large", after=256, limit=1)
        after_read = counters()
        self.assertEqual((result["event_cursor"], result["output"]["text"]), (258, "游戏已就绪"))
        self.assertEqual(result["next_event_cursor"], 257)
        self.assertTrue(result["has_more_events"])
        # 4 MiB 历史不应在追加或按 ID 读一页时回放。给 SQLite 索引/页缓存和元数据留下余量。
        for name in ("rchar", "wchar"):
            self.assertLess(after_append[name] - before[name], 1024 * 1024, f"追加操作的 {name} 随历史膨胀")
        self.assertLess(after_read["rchar"] - after_append["rchar"], 1024 * 1024, "轮询一页不应扫描整表")

    def test_atomic_resume_does_not_change_status_receipt_or_cursor_when_insert_fails(self):
        record = self.record("resume")
        record.update(status="failed", error="模拟模型服务中断")
        engine.save("runs", record)
        engine.event("resume", "failed", "上次执行失败")
        before = engine.load("runs", "resume")
        database = self.store / "inputs/resume/run.sqlite"
        with closing(sqlite3.connect(database)) as db:
            db.execute("CREATE TRIGGER reject_event BEFORE INSERT ON events "
                       "BEGIN SELECT RAISE(ABORT, '模拟事件提交失败'); END")
        worker = AsyncMock()
        async def exercise():
            with patch.dict(engine.WORKERS, clear=True), patch.object(engine, "execute_run", worker):
                with self.assertRaisesRegex(sqlite3.DatabaseError, "模拟事件提交失败"):
                    engine.resume_run("resume", request_id="resume-once")
                self.assertEqual(engine.load("runs", "resume"), before)
                self.assertNotIn("resume", engine.WORKERS)
                with closing(sqlite3.connect(database)) as db:
                    db.execute("DROP TRIGGER reject_event")
                queued = engine.resume_run("resume", request_id="resume-once")
                await engine.WORKERS["resume"]
                self.assertEqual((queued["attempt"], queued["status"]), (2, "queued"))
                replayed = engine.resume_run("resume", request_id="resume-once")
                self.assertEqual(queued["id"], replayed["id"])
                self.assertEqual(len(replayed["resumptions"]), 1)
                self.assertEqual([event["type"] for event in replayed["events"]], ["failed", "resumed"])
                worker.assert_awaited_once()
        asyncio.run(exercise())

    def test_failed_lazy_migration_preserves_old_copy_and_retry_does_not_duplicate(self):
        old = self.record("legacy-failure")
        old["events"] = [{"seq": 1, "time": old["created_at"], "type": "queued", "message": "尚未执行", "data": {}}]
        path = self.store / "runs/legacy-failure.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        raw = json.dumps(old, ensure_ascii=False).encode()
        path.write_bytes(raw)
        replace = os.replace
        def fail_before_index(source, target, *args, **kwargs):
            if Path(target) == path:
                raise OSError("模拟索引提交失败")
            return replace(source, target, *args, **kwargs)

        with patch.object(os, "replace", side_effect=fail_before_index), self.assertRaisesRegex(OSError, "模拟索引提交失败"):
            engine.event(old["id"], "queued", "新事件")
        self.assertEqual(path.read_bytes(), raw)
        self.assertEqual(engine.load("runs", old["id"]), old)
        engine.event(old["id"], "queued", "新事件")
        self.assertEqual([item["message"] for item in engine.load("runs", old["id"])["events"]], ["尚未执行", "新事件"])
        self.assertTrue((self.store / f"inputs/{old['id']}/run.sqlite").is_file())

    def test_interrupted_project_deletion_can_finish_without_opening_its_removed_database(self):
        record = self.record("delete")
        record["status"] = "completed"
        engine.save("runs", record)
        engine.event("delete", "phase_started", "保留依据", {"phase": "archiving"})
        index = self.store / "runs/delete.json"
        database = self.store / "inputs/delete/run.sqlite"
        self.assertTrue(database.is_file())
        unlink = Path.unlink
        def fail_after_database(path, *args, **kwargs):
            if path == index:
                raise OSError("模拟剩余索引删除失败")
            return unlink(path, *args, **kwargs)

        with patch.object(Path, "unlink", fail_after_database), self.assertRaisesRegex(OSError, "模拟剩余索引删除失败"):
            delete_project("game")
        self.assertFalse(database.exists())
        self.assertTrue(index.is_file())
        # 进程也可能在此时退出，留存的删除收据必须允许服务启动并继续清理。
        engine.recover_interrupted_runs()
        self.assertTrue(delete_project("game")["deleted"])
        self.assertFalse(index.exists())
        self.assertFalse(database.exists())
        self.assertFalse((self.store / "deletions/project-game.json").exists())

    def test_missing_private_database_is_reported_and_never_recreated_by_read(self):
        engine.save("runs", self.record("missing"))
        engine.event("missing", "queued", "已受理")
        path = self.store / "inputs/missing/run.sqlite"
        path.rename(path.with_suffix(".offline"))
        with self.assertRaises((OSError, ValueError, sqlite3.DatabaseError)):
            engine.load("runs", "missing")
        self.assertFalse(path.exists(), "只读访问不能创建没有历史的空数据库")
        self.assertTrue((self.store / "runs/missing.json").is_file())
