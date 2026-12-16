"""用临时知识库验证并发提交、损坏隔离与写入中断。"""

import multiprocessing
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.datastructures import UploadFile

from app.api.routes import knowledge as knowledge_routes
from app.api.routes.knowledge import router
from app.services import knowledge, knowledge_index, production_library
from app.services.skill_library import import_skill_library


def _upload_in_process(root, waiting, finished):
    """独立进程和网页线程走相同的分类锁。"""
    knowledge.KNOWLEDGE_DIR = root
    waiting.set()
    knowledge.create_item("art", "docs", filename="第二份.md", title="另一个进程的标题", file_bytes=b"b")
    finished.set()


class KnowledgeIndexTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "knowledge"
        self.enterContext(patch.object(knowledge, "KNOWLEDGE_DIR", self.root))
        knowledge._sync_cache.clear()
        self.addCleanup(knowledge._sync_cache.clear)

    def test_concurrent_uploads_keep_custom_metadata_and_folder_description(self):
        knowledge.create_folder("art", "docs", path="资料", desc="人工目录说明")

        def upload(number):
            return knowledge.create_item("art", "docs", folder="资料", filename="同名.md", file_bytes=b"text",
                                         title=f"标题{number}", tags=[f"标签{number}"], summary=f"摘要{number}")

        with ThreadPoolExecutor(max_workers=8) as pool:
            created = list(pool.map(upload, range(20)))
        actual = {item.id: (item.title, item.tags, item.summary) for item in knowledge.list_items("art", "docs")}
        self.assertEqual(actual, {item.id: (item.title, item.tags, item.summary) for item in created})
        self.assertEqual(knowledge.get_folder("art", "docs", "资料").desc, "人工目录说明")

    def test_independent_writer_waits_for_full_transaction(self):
        context = multiprocessing.get_context("spawn")
        waiting, finished = context.Event(), context.Event()
        child = context.Process(target=_upload_in_process, args=(self.root, waiting, finished))
        with knowledge.category_transaction("art", "docs"):
            child.start()
            try:
                self.assertTrue(waiting.wait(20))
                self.assertFalse(finished.wait(0.15))
                knowledge.create_item("art", "docs", filename="第一份.md", title="原进程的标题", file_bytes=b"a")
            except BaseException:
                child.terminate()
                child.join(5)
                raise
        child.join(20)
        if child.is_alive():
            child.terminate()
            child.join(5)
            self.fail("独立写者未能在锁释放后完成")
        self.assertEqual(child.exitcode, 0)
        self.assertEqual({item.title for item in knowledge.list_items("art", "docs")}, {"原进程的标题", "另一个进程的标题"})

    def test_damaged_index_fails_closed_even_with_warm_cache(self):
        item = knowledge.create_item("art", "docs", filename="资料.md", file_bytes=b"original", title="自定义")
        self.assertEqual(knowledge.get_item("art", "docs", item.id).title, "自定义")
        directory = self.root / "art/docs"
        index = directory / "index.json"
        app = FastAPI()
        app.include_router(router)
        with TestClient(app) as client:
            for broken in (b"{", b'{"items":[]}', b'{"items":[{}],"folders":[]}', b"\xff"):
                with self.subTest(broken=broken):
                    index.write_bytes(broken)
                    response = client.get("/knowledge/art/docs/items")
                    self.assertEqual(response.status_code, 503)
                    self.assertIn("修复", response.json()["detail"])
                    with self.assertRaises(knowledge.KnowledgeIndexError):
                        knowledge.delete_item("art", "docs", item.id)
                    self.assertEqual(index.read_bytes(), broken)
                    self.assertEqual((directory / item.stored_name).read_bytes(), b"original")

    def test_manual_files_merge_once_and_warm_reads_skip_writes(self):
        knowledge.create_folder("art", "docs", path="参考", desc="手工说明")
        original = knowledge.create_item("art", "docs", filename="初版.md", file_bytes=b"one", folder="参考",
                                         title="自定义", tags=["界面"], summary="保存摘要")
        base = self.root / "art/docs/参考"
        knowledge.sync_category("art", "docs")
        (base / original.stored_name).write_bytes(b"updated")
        (base / "手动加入.md").write_bytes(b"two")
        with (
            patch.object(os, "walk", wraps=os.walk) as walk,
            patch.object(knowledge, "_merge_index", wraps=knowledge._merge_index) as merge,
            patch.object(knowledge_index, "write_payload", wraps=knowledge_index.write_payload) as write,
        ):
            current = knowledge.sync_category("art", "docs")
            self.assertEqual((walk.call_count, merge.call_count, write.call_count), (1, 1, 1))
            self.assertEqual(knowledge.sync_category("art", "docs"), current)
            self.assertEqual((walk.call_count, merge.call_count, write.call_count), (2, 1, 1))

        items = {item.filename: item for item in current.items}
        self.assertEqual(set(items), {"初版.md", "手动加入.md"})
        changed = items["初版.md"]
        self.assertEqual((changed.id, changed.title, changed.tags, changed.summary, changed.size),
                         (original.id, "自定义", ["界面"], "保存摘要", len(b"updated")))
        self.assertEqual(current.folders[0].desc, "手工说明")
        (base / "手动加入.md").unlink()
        self.assertEqual([i.id for i in knowledge.list_items("art", "docs")], [original.id])

    def test_scan_or_enrichment_failure_does_not_publish_partial_index(self):
        original = knowledge.create_item("art", "docs", filename="原文.md", file_bytes=b"text", title="人工标题")
        index = self.root / "art/docs/index.json"
        before = index.read_bytes()
        added = index.parent / "新文件.md"
        added.write_bytes(b"new")
        stat = Path.stat

        def inaccessible(path, *args, **kwargs):
            if path == added:
                raise PermissionError("模拟正文暂时不可读")
            return stat(path, *args, **kwargs)

        with patch.object(Path, "stat", inaccessible), self.assertRaises(PermissionError):
            knowledge.sync_category("art", "docs")
        self.assertEqual(index.read_bytes(), before)

        def fail_after_merge(current):
            current.items.clear()
            raise ValueError("模拟资料文案生成失败")

        with self.assertRaisesRegex(ValueError, "文案生成失败"):
            knowledge.sync_category("art", "docs", update_metadata=fail_after_merge)
        self.assertEqual(index.read_bytes(), before)
        recovered = knowledge.sync_category("art", "docs")
        self.assertEqual(len(recovered.items), 2)
        self.assertEqual(next(item.title for item in recovered.items if item.id == original.id), "人工标题")

    def test_upload_reads_at_most_limit_plus_one_and_download_scans_once(self):
        app = FastAPI()
        app.include_router(router)
        sizes = []
        read = UploadFile.read

        async def record_read(file, size=-1):
            sizes.append(size)
            return await read(file, size)

        url = "/knowledge/art/docs/items"
        with (
            TestClient(app) as client,
            patch.object(knowledge_routes, "KB_MAX_UPLOAD_BYTES", 4),
            patch.object(UploadFile, "read", record_read),
        ):
            self.assertEqual(client.post(url, files={"file": ("空.txt", b"")}).status_code, 400)
            self.assertEqual(client.post(url, files={"file": ("超限.txt", b"x" * 256)}).status_code, 400)
            self.assertFalse((self.root / "art/docs").exists())
            created = client.post(url, files={"file": ("合规.txt", b"data")})
            self.assertEqual(created.status_code, 201)
            self.assertEqual(sizes, [5, 5, 5])
            with patch.object(os, "walk", wraps=os.walk) as walk:
                response = client.get(f"{url}/{created.json()['data']['id']}/raw")
                self.assertEqual(response.content, b"data")
                self.assertEqual(walk.call_count, 1)

    def test_atomic_replace_failure_keeps_previous_complete_index(self):
        knowledge.create_item("art", "docs", filename="原文.md", file_bytes=b"a", title="人工标题")
        index = self.root / "art/docs/index.json"
        before = index.read_bytes()
        with patch.object(knowledge_index.os, "replace", side_effect=OSError("模拟磁盘写入故障")):
            with self.assertRaises(OSError):
                knowledge._write_index("art", "docs", [], [])
        self.assertEqual(index.read_bytes(), before)
        self.assertEqual(list(index.parent.glob(".*.tmp")), [])

    def test_importers_preserve_broken_indices_and_healthy_categories(self):
        # 技能导入不向损坏分类复制文件；正常种子分类在跳过损坏分类后继续导入。
        src = Path(self.temp.name) / "source"
        package = src / "skills/sample"
        package.mkdir(parents=True)
        (package / "SKILL.md").write_text("技能", encoding="utf-8")
        for module in ("skill", "genre"):
            index = knowledge.category_directory(module, "docs") / "index.json"
            index.write_bytes(b"broken")
        with self.assertRaises(knowledge.KnowledgeIndexError):
            import_skill_library(src)
        self.assertFalse((self.root / "skill/docs/sample").exists())
        for module in ("genre", "framework"):
            (src / module).mkdir()
            (src / module / "guide.md").write_text("# 指南", encoding="utf-8")
        with self.assertLogs(production_library.logger, level="ERROR"):
            self.assertEqual(production_library.import_production_library(src, skip_damaged=True)["copied_files"], 1)
        for module in ("skill", "genre"):
            self.assertEqual((self.root / module / "docs/index.json").read_bytes(), b"broken")
        self.assertEqual(knowledge.list_items("framework", "docs")[0].title, "指南")
