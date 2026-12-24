"""验收 SQLite 图中断、子图、历史、迁移重试与 PostgreSQL 续跑。"""

import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from typing import Annotated, TypedDict
from unittest.mock import patch

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.graph import START, StateGraph, add_messages
from langgraph.types import Command, interrupt

from tests.postgres import isolated_schema, postgres_dsn
from app import database
from app.services.workflow import checkpoint_store, run_postgres
from app.services.workflow.checkpoint_migration import migrate_checkpoints


class _State(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]


def _graph(checkpointer):
    def question(state):
        answer = interrupt({"question": "选择名字"})
        return {"messages": [AIMessage(content=f"已选 {answer}")]}

    nested = StateGraph(_State).add_node("question", question).add_edge(START, "question").compile(checkpointer=True)
    return StateGraph(_State).add_node("nested", nested).add_edge(START, "nested").compile(checkpointer=checkpointer)


class PostgresCheckpointTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.dsn = postgres_dsn()
        self.enterContext(isolated_schema(checkpoint_store, "CHECKPOINT_SCHEMA"))
        self.store = Path(self.enterContext(tempfile.TemporaryDirectory()))

    async def _checkpoint_tuples(self, saver, *, thread):
        # 不指定 namespace，可以同时核对根图和仍等待输入的子图。
        config = {"configurable": {"thread_id": thread}}
        return {(row.config["configurable"]["checkpoint_ns"], row.config["configurable"]["checkpoint_id"]): row
                async for row in saver.alist(config)}

    async def test_delete_only_requested_revision_threads(self):
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": self.dsn}))
        checkpoint_store.setup_postgres_checkpoints()
        async with AsyncPostgresSaver.from_conn_string(checkpoint_store.checkpoint_dsn(self.dsn)) as saver:
            for thread in ("a:revision:13", "aa:revision:13"):
                await _graph(saver).ainvoke({"messages": [HumanMessage(content="作业")]},
                                            {"configurable": {"thread_id": thread}})
            await asyncio.to_thread(checkpoint_store.delete_postgres_checkpoints, ("a",), self.dsn)
            self.assertFalse(await self._checkpoint_tuples(saver, thread="a:revision:13"))
            self.assertTrue(await self._checkpoint_tuples(saver, thread="aa:revision:13"))

    async def test_pool_fences_old_saver_including_pending_writes(self):
        """模拟业务连接尚存但执行权已被接管，旧检查点不能继续写回。"""
        self.enterContext(patch.dict(os.environ, {"GAME_DATABASE_URL": self.dsn}))
        schema = self.enterContext(isolated_schema(run_postgres))
        owner = self.enterContext(database.own_postgres_store(schema=schema))
        checkpoint_store.setup_postgres_checkpoints()
        config = {"configurable": {"thread_id": "fenced", "checkpoint_ns": ""}}
        async with checkpoint_store.checkpoint_pool(owner), \
                checkpoint_store.open_checkpointer(self.store, {}) as saver, \
                checkpoint_store.open_checkpointer(self.store, {}) as second:
            self.assertIs(saver.conn, second.conn)
            await _graph(saver).ainvoke({"messages": [HumanMessage(content="等待回答")]}, config)
            before = await self._checkpoint_tuples(second, thread="fenced")
            last = await saver.aget_tuple(config)
            self.assertTrue(before)
            with database.connection(schema) as db:
                db.execute("UPDATE workflow_owner SET token=gen_random_uuid()")
            with self.assertRaises(database.OwnershipLost):
                await saver.aput_writes(last.config, [("messages", "旧回复")], "stale")
            self.assertTrue(owner.lost)
            with self.assertRaises(database.OwnershipLost):
                await second.aput(last.config, last.checkpoint, last.metadata, {})
        async with AsyncPostgresSaver.from_conn_string(checkpoint_store.checkpoint_dsn(self.dsn)) as observer:
            self.assertEqual(await self._checkpoint_tuples(observer, thread="fenced"), before)

    async def test_history_pending_interrupt_child_namespace_and_resume(self):
        config = {"configurable": {"thread_id": "project-new", "checkpoint_ns": ""}}
        folder = self.store / "checkpoints"
        folder.mkdir()
        async with AsyncSqliteSaver.from_conn_string(str(folder / "project.sqlite")) as saver:
            before_graph = _graph(saver)
            stopped = await before_graph.ainvoke({"messages": [HumanMessage(content="制作游戏")]}, config)
            self.assertTrue(stopped["__interrupt__"])
            before = await self._checkpoint_tuples(saver, thread="project-new")
        self.assertTrue(any(ns for ns, _ in before), "测试需要至少一个子图检查点")
        self.assertTrue(any(row.pending_writes for row in before.values()))
        self.assertTrue(any(row.parent_config for row in before.values()))
        self.assertTrue(all(row.metadata for row in before.values()))

        summary = await asyncio.to_thread(migrate_checkpoints, self.store, self.dsn)
        self.assertEqual(summary["checkpoints"], len(before))
        self.assertEqual(summary["copied_threads"], 1)
        repeated = await asyncio.to_thread(migrate_checkpoints, self.store, self.dsn)
        self.assertEqual(repeated["copied_threads"], 0)

        # 从正常入口读取迁移状态并回答人工问题，源 SQLite 不参与读取或写入。
        with patch.dict(os.environ, {"GAME_DATABASE_URL": self.dsn}):
            async with checkpoint_store.open_checkpointer(self.store, {}) as saver:
                self.assertIsInstance(saver, AsyncPostgresSaver)
                self.assertEqual(await self._checkpoint_tuples(saver, thread="project-new"), before)
                after_graph = _graph(saver)
                paused = await after_graph.aget_state(config, subgraphs=True)
                self.assertEqual(paused.tasks[0].interrupts[0].value, {"question": "选择名字"})
                completed = await after_graph.ainvoke(Command(resume="彩球花园"), config)
                self.assertEqual(completed["messages"][-1].content, "已选 彩球花园")

        # 任务删除只清理该线程的官方三张表。
        await asyncio.to_thread(checkpoint_store.delete_postgres_checkpoints, ("project-new",), self.dsn)
        async with AsyncPostgresSaver.from_conn_string(checkpoint_store.checkpoint_dsn(self.dsn)) as saver:
            self.assertFalse(await self._checkpoint_tuples(saver, thread="project-new"))

    async def test_source_changes_and_source_deleted_before_cutover(self):
        database = self.store / "checkpoints.sqlite"
        config = {"configurable": {"thread_id": "legacy", "checkpoint_ns": ""}}
        async with AsyncSqliteSaver.from_conn_string(str(database)) as saver:
            graph = _graph(saver)
            await graph.ainvoke({"messages": [HumanMessage(content="制作游戏")]}, config)
        first = await asyncio.to_thread(migrate_checkpoints, self.store, self.dsn)
        self.assertEqual(first["copied_threads"], 1)

        async with AsyncSqliteSaver.from_conn_string(str(database)) as saver:
            graph = _graph(saver)
            await graph.ainvoke(Command(resume="彩球花园"), config)
            after = await self._checkpoint_tuples(saver, thread="legacy")
        second = await asyncio.to_thread(migrate_checkpoints, self.store, self.dsn)
        self.assertGreater(second["checkpoints"], first["checkpoints"])
        self.assertEqual(second["copied_threads"], 1)
        async with AsyncPostgresSaver.from_conn_string(checkpoint_store.checkpoint_dsn(self.dsn)) as saver:
            self.assertEqual(await self._checkpoint_tuples(saver, thread="legacy"), after)

        database.unlink()
        removed = await asyncio.to_thread(migrate_checkpoints, self.store, self.dsn)
        self.assertEqual(removed["threads"], 0)
        async with AsyncPostgresSaver.from_conn_string(checkpoint_store.checkpoint_dsn(self.dsn)) as saver:
            self.assertFalse(await self._checkpoint_tuples(saver, thread="legacy"))
