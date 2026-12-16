"""隔离数据库中验证知识索引、正文边界和并发更新。"""

import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from app import database
from app.services import documents, knowledge
from tests.postgres import isolated_schema, postgres_dsn


class PostgresKnowledgeTests(unittest.TestCase):
    def setUp(self):
        self.data = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": postgres_dsn()}))
        self.enterContext(isolated_schema(documents))
        self.enterContext(patch.object(documents, "DATA_DIR", self.data))
        self.enterContext(patch.object(knowledge, "KNOWLEDGE_DIR", self.data / "knowledge"))
        self.enterContext(patch.object(knowledge, "_sync_cache", {}))
        with database.connection(documents.SCHEMA) as db:
            documents.setup(db)
        # 此文件模拟切换前的快照，旧数据不能覆盖人工编辑，也不能收到新写入。
        self.index = self.data / "knowledge/art/docs/index.json"
        self.index.parent.mkdir(parents=True)
        self.index.write_bytes(b"old snapshot")

    def test_concurrent_uploads_and_rescan_preserve_metadata(self):
        knowledge.create_folder("art", "docs", path="角色", desc="原画参考")

        def upload(number):
            return knowledge.create_item("art", "docs", filename="说明.md", folder="角色",
                                         file_bytes=f"内容{number}".encode(), title=f"标题{number}",
                                         tags=[f"标签{number}"], summary=f"摘要{number}")

        with ThreadPoolExecutor(max_workers=4) as pool:
            created = list(pool.map(upload, range(8)))
        knowledge._sync_cache.clear()
        actual = {i.id: (i.title, i.tags, i.summary) for i in knowledge.list_items("art", "docs")}
        self.assertEqual(actual, {i.id: (i.title, i.tags, i.summary) for i in created})
        self.assertEqual(knowledge.get_folder("art", "docs", "角色").desc, "原画参考")
        for number, item in enumerate(created):
            path = knowledge.get_raw_path("art", "docs", item.id)
            self.assertEqual(path.read_bytes(), f"内容{number}".encode())
        self.assertEqual({item["id"] for item in documents.read(self.index)["items"]}, set(actual))
        self.assertTrue(knowledge.delete_item("art", "docs", created[0].id))
        self.assertEqual(len(documents.read(self.index)["items"]), 7)
        self.assertEqual(self.index.read_bytes(), b"old snapshot")

    def test_database_error_does_not_resurrect_snapshot_or_remove_content(self):
        item = knowledge.create_item("art", "docs", filename="参考.md", file_bytes=b"original")
        content = knowledge.get_raw_path("art", "docs", item.id)
        with patch.object(database, "connection", side_effect=database.Error("模拟数据库连接中断")):
            with self.assertRaisesRegex(OSError, "业务文档数据库暂不可用"):
                knowledge.delete_item("art", "docs", item.id)
        self.assertEqual(content.read_bytes(), b"original")
        self.assertEqual(knowledge.get_item("art", "docs", item.id).id, item.id)
        self.assertEqual(self.index.read_bytes(), b"old snapshot")

    def test_one_scan_and_one_document_commit_per_change(self):
        # 通过业务文档层计数，确保补建多级目录、手工放入文件和删除都不会提交中间状态。
        with (
            patch.object(os, "walk", wraps=os.walk) as walk,
            patch.object(documents, "read_bytes", wraps=documents.read_bytes) as read,
            patch.object(documents, "write_bytes", wraps=documents.write_bytes) as write,
        ):
            item = knowledge.create_item("art", "docs", filename="说明.md", folder="美术/角色",
                                         file_bytes=b"content", title="角色参考")
            self.assertEqual((walk.call_count, read.call_count, write.call_count), (1, 1, 1))
            (self.index.parent / "手工.md").write_bytes(b"external")
            self.assertEqual(len(knowledge.list_items("art", "docs")), 2)
            self.assertEqual((walk.call_count, read.call_count, write.call_count), (2, 2, 2))
            self.assertEqual(knowledge.get_item("art", "docs", item.id).title, "角色参考")
            self.assertEqual((walk.call_count, read.call_count, write.call_count), (3, 3, 2))
            self.assertTrue(knowledge.delete_folder("art", "docs", path="美术"))
            self.assertEqual((walk.call_count, read.call_count, write.call_count), (4, 4, 3))
        self.assertEqual([entry["filename"] for entry in documents.read(self.index)["items"]], ["手工.md"])
        self.assertEqual(self.index.read_bytes(), b"old snapshot")
