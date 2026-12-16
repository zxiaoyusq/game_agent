"""流式迁移 LangGraph SQLite 检查点，保留图的状态、父链与待提交写入。"""

import hashlib
import json
import logging
import math
import sqlite3
from contextlib import closing
from pathlib import Path

from app.services.workflow.checkpoint_store import checkpoint_dsn, setup_postgres_checkpoints

logger = logging.getLogger(__name__)

_TABLES = ("checkpoints", "checkpoint_writes", "checkpoint_blobs")
_COPY_BLOBS = """COPY checkpoint_blobs(thread_id,checkpoint_ns,channel,version,type,blob)
FROM STDIN (FORMAT BINARY)"""
_COPY_CHECKPOINTS = """COPY checkpoints(thread_id,checkpoint_ns,checkpoint_id,parent_checkpoint_id,checkpoint,metadata)
FROM STDIN (FORMAT BINARY)"""
_COPY_WRITES = """COPY checkpoint_writes(thread_id,checkpoint_ns,checkpoint_id,task_id,task_path,idx,channel,type,blob)
FROM STDIN (FORMAT BINARY)"""


def database_files(database: Path) -> tuple[Path, ...]:
    """只读导入前同时核对源库和伴随文件，不能沿链接访问外部数据。"""
    paths = tuple(database.with_name(database.name + suffix) for suffix in ("", "-wal", "-shm", "-journal"))
    for path in paths:
        if path.is_symlink() or (path.exists() and not path.is_file()):
            raise ValueError("检查点数据库路径必须是普通文件")
    return paths


def _sources(store: Path) -> list[Path]:
    directory = store / "checkpoints"
    if directory.is_symlink():
        raise ValueError("项目检查点目录不能使用符号链接")
    paths = [store / "checkpoints.sqlite", *sorted(directory.glob("*.sqlite"))]
    for path in paths:
        database_files(path)
    return [path for path in paths if path.is_file()]


def _stamp(source: Path) -> str:
    """只读扫描源库与 WAL 指纹。空 WAL 随连接出现或关闭，不改变已提交的快照。"""
    main = source.stat()
    wal = source.with_name(source.name + "-wal")
    try:
        journal = wal.stat()
    except FileNotFoundError:
        journal = None
    return json.dumps((main.st_ino, main.st_size, main.st_mtime_ns,
                       (journal.st_size, journal.st_mtime_ns) if journal and journal.st_size else None))


def _inline(value) -> bool:
    """与官方 Saver 一样内联标量；JSONB 不能保真的标量使用相同的类型序列化。"""
    return (value is None or isinstance(value, (int, bool))
            or isinstance(value, float) and math.isfinite(value)
            or isinstance(value, str) and "\0" not in value)


def _checkpoint_rows(source, thread: str, serde, blobs):
    """按官方 3.x 表结构拆开检查点，避免同一通道版本的值重复写入 PG。"""
    from langgraph.checkpoint.serde.types import _DeltaSnapshot
    from psycopg.types.json import Jsonb

    small_rows = []
    seen = {}
    copied_blobs = 0
    rows = source.execute("""SELECT checkpoint_ns,checkpoint_id,parent_checkpoint_id,type,checkpoint,metadata
        FROM checkpoints WHERE thread_id=? ORDER BY checkpoint_ns,checkpoint_id""", (thread,))
    for ns, identifier, parent, fmt, raw, meta in rows:
        # 用 LangGraph 的序列化恢复原类型，包含 Message、Send、Interrupt 与 DeltaSnapshot。
        state = serde.loads_typed((fmt, raw))
        channels = state.pop("channel_values")
        versions = state["channel_versions"]
        inline = {}
        for channel, value in channels.items():
            if _inline(value):
                inline[channel] = value
                continue
            if channel not in versions:
                raise ValueError(f"检查点 {identifier} 包含没有版本的结构化通道")
            if isinstance(value, _DeltaSnapshot):
                # 官方 PG DeltaChannel 以 JSON 标记记录这里有一个完整快照。
                inline[channel] = True
            version = str(versions[channel])
            kind, payload = serde.dumps_typed(value)
            key = (ns, channel, version)
            digest = (kind, hashlib.sha256(payload).digest())
            if key in seen:
                if seen[key] != digest:
                    raise ValueError(f"检查点 {identifier} 的同一通道版本对应不同内容")
                continue
            blobs.write_row((thread, ns, channel, version, kind, payload))
            copied_blobs += 1
            seen[key] = digest
        state["channel_values"] = inline
        small_rows.append((thread, ns, identifier, parent, Jsonb(state), Jsonb(json.loads(meta) if meta else {})))
    return small_rows, copied_blobs


def _copy_thread(source, db, thread: str, serde, has_task_path: bool) -> tuple[int, int, int]:
    with db.cursor() as cursor:
        with cursor.copy(_COPY_BLOBS) as copy:
            copy.set_types(["text", "text", "text", "text", "text", "bytea"])
            checkpoints, copied_blobs = _checkpoint_rows(source, thread, serde, copy)
        with cursor.copy(_COPY_CHECKPOINTS) as copy:
            copy.set_types(["text", "text", "text", "text", "jsonb", "jsonb"])
            for checkpoint in checkpoints:
                copy.write_row(checkpoint)
        copied_writes = 0
        with cursor.copy(_COPY_WRITES) as copy:
            copy.set_types(["text", "text", "text", "text", "text", "int4", "text", "text", "bytea"])
            task_path = "task_path" if has_task_path else "''"
            # 待处理写入与官方 PG 的字节格式一致。保留原始字节、排序键和特殊负索引。
            for row in source.execute(f"""SELECT thread_id,checkpoint_ns,checkpoint_id,task_id,{task_path},idx,channel,type,value
                    FROM writes WHERE thread_id=? ORDER BY checkpoint_ns,checkpoint_id,task_id,idx""", (thread,)):
                copy.write_row(row)
                copied_writes += 1
        return len(checkpoints), copied_writes, copied_blobs


def _counts(db, thread: str) -> tuple[int, int, int]:
    return tuple(db.execute(f"SELECT count(*) FROM {table} WHERE thread_id=%s", (thread,)).fetchone()[0] for table in _TABLES)


def _clear_thread(db, thread: str) -> None:
    for table in _TABLES:
        db.execute(f"DELETE FROM {table} WHERE thread_id=%s", (thread,))


def migrate_checkpoints(store: Path, dsn: str, *, only_threads: set[str] | None = None) -> dict:
    """向切换前的 PG 导入检查点；按线程提交，源文件未变化的记录可跳过重跑。"""
    from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
    from psycopg import connect

    setup_postgres_checkpoints(dsn)
    serde = JsonPlusSerializer()
    totals = {"threads": 0, "checkpoints": 0, "writes": 0, "blobs": 0, "copied_threads": 0}
    discovered = set()
    with connect(checkpoint_dsn(dsn), autocommit=True) as pg:
        # 迁移在目标服务启动前运行；重复执行或意外并发只允许一个导入器提交。
        pg.execute("SELECT pg_advisory_lock(hashtext(%s))", ("game_checkpoints.sqlite_import",))
        pg.execute("""CREATE TABLE IF NOT EXISTS sqlite_import (
            thread_id TEXT PRIMARY KEY, source TEXT NOT NULL, stamp TEXT NOT NULL,
            checkpoints BIGINT NOT NULL, writes BIGINT NOT NULL, blobs BIGINT NOT NULL)""")
        for path in _sources(store):
            before = _stamp(path)
            source_name = path.relative_to(store).as_posix()
            with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=30)) as sqlite:
                sqlite.execute("BEGIN")
                has_task_path = any(column[1] == "task_path" for column in sqlite.execute("PRAGMA table_info(writes)"))
                threads = [row[0] for row in sqlite.execute("SELECT thread_id FROM checkpoints UNION SELECT thread_id FROM writes")]
                for thread in threads:
                    if only_threads is not None and thread not in only_threads:
                        continue
                    if thread in discovered:
                        raise ValueError(f"多个 SQLite 库包含同一线程 {thread}")
                    discovered.add(thread)
                    previous = pg.execute("""SELECT source,stamp,checkpoints,writes,blobs
                        FROM sqlite_import WHERE thread_id=%s""", (thread,)).fetchone()
                    counts = _counts(pg, thread)
                    if previous and counts != previous[2:] or not previous and any(counts):
                        raise ValueError(f"PG 线程 {thread} 已有变更，停止以保护目标数据")
                    if previous and previous[:2] == (source_name, before):
                        imported = previous[2:]
                    else:
                        with pg.transaction():
                            if previous:
                                _clear_thread(pg, thread)
                            imported = _copy_thread(sqlite, pg, thread, serde, has_task_path)
                            if _counts(pg, thread) != imported:
                                raise RuntimeError(f"检查点线程 {thread} 写入数量校验失败")
                            pg.execute("""INSERT INTO sqlite_import VALUES (%s,%s,%s,%s,%s,%s)
                                ON CONFLICT(thread_id) DO UPDATE SET source=EXCLUDED.source,stamp=EXCLUDED.stamp,
                                checkpoints=EXCLUDED.checkpoints,writes=EXCLUDED.writes,blobs=EXCLUDED.blobs""",
                                (thread, source_name, before, *imported))
                        totals["copied_threads"] += 1
                    totals["threads"] += 1
                    for key, count in zip(("checkpoints", "writes", "blobs"), imported, strict=True):
                        totals[key] += count
                    if totals["threads"] % 20 == 0:
                        logger.info("已核对 %s 个检查点线程，已导入 %s 个", totals["threads"], totals["copied_threads"])
            if _stamp(path) != before:
                raise RuntimeError(f"源检查点 {source_name} 在扫描期间发生变化，请再次运行迁移")
        if only_threads is None:
            # 预导入之后、停机之前，删除操作可能移除了整个 SQLite 线程。
            for thread, *expected in pg.execute("SELECT thread_id,checkpoints,writes,blobs FROM sqlite_import").fetchall():
                if thread in discovered:
                    continue
                with pg.transaction():
                    if _counts(pg, thread) != tuple(expected):
                        raise ValueError(f"待清理的导入线程 {thread} 已有变更，停止以保护目标数据")
                    _clear_thread(pg, thread)
                    pg.execute("DELETE FROM sqlite_import WHERE thread_id=%s", (thread,))
    return totals
