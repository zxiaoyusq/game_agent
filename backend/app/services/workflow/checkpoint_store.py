"""使用 LangGraph 官方检查点存储，统一保留运行 ID 和恢复链。"""

from collections.abc import Callable, Iterable
from functools import partial
from pathlib import Path
from time import monotonic, sleep

from app import database

CHECKPOINT_SCHEMA = "game_checkpoints"

# 仅在测试入口显式挂载旧格式夹具，生产进程没有本地后备存储。
_offline = None


def checkpoint_dsn(dsn: str) -> str:
    """限制官方 saver 的未限定表名只解析到本应用的检查点 schema。"""
    from psycopg.conninfo import conninfo_to_dict, make_conninfo

    options = conninfo_to_dict(dsn).get("options", "")
    return make_conninfo(dsn, options=f"{options} -csearch_path={CHECKPOINT_SCHEMA},pg_catalog".strip())


def setup_postgres_checkpoints(dsn: str | None = None) -> None:
    """设置官方表结构。索引迁移需要 autocommit，多个初始化进程按数据库锁串行。"""
    dsn = dsn or database.require_postgres_dsn()
    from langgraph.checkpoint.postgres import PostgresSaver

    with PostgresSaver.from_conn_string(checkpoint_dsn(dsn)) as saver:
        # 阻塞式取锁会保留等待方的旧快照，和建索引时的 CREATE INDEX CONCURRENTLY 互相等待。
        # 在自动提交的短查询之间休眠，失败或超时后关闭连接，已获取的会话锁也会自动释放。
        deadline = monotonic() + 60
        statement = "SELECT pg_try_advisory_lock(hashtext(%s)) AS acquired"
        while not saver.conn.execute(statement, ("game_checkpoints.setup",)).fetchone()["acquired"]:
            if monotonic() >= deadline:
                raise TimeoutError("等待检查点初始化超时，请确认其他实例的迁移进度")
            sleep(0.1)
        database.create_schema(saver.conn, CHECKPOINT_SCHEMA)
        saver.setup()


def open_checkpointer(store: Path, run: dict):
    """已迁移任务沿用原线程 ID，历史布局字段不再参与线上存储选择。"""
    if _offline is not None and database.offline_test_mode():
        return _offline.open_checkpointer(store, run)
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

    return AsyncPostgresSaver.from_conn_string(checkpoint_dsn(database.require_postgres_dsn()))


def prepare_deletion(store: Path, project_ids: set[str], run_ids: set[str], legacy_ids: set[str]) -> Callable[[], None]:
    """删除前确认目标库并冻结线程范围，保留项目清理原有的文件和数据库处理次序。"""
    if _offline is not None and database.offline_test_mode():
        return _offline.prepare_deletion(store, project_ids, legacy_ids)
    database.require_postgres_dsn()
    return partial(delete_postgres_checkpoints, tuple(run_ids))


def delete_postgres_checkpoints(run_ids: Iterable[str], dsn: str | None = None) -> None:
    """只清理明确归属的线程，所有状态、通道值和待处理写入同一事务删除。"""
    from app.services.workflow.execution_plan import MAX_MILESTONES, version_thread

    ids = sorted({version_thread(run_id, index) for run_id in run_ids for index in range(MAX_MILESTONES)})
    if not ids:
        return
    # 仅离线迁移校验会显式指定独立连接。正式清理与运行写入共用连接池和执行权检查。
    if dsn:
        from psycopg import connect

        transaction = connect(checkpoint_dsn(dsn))
    else:
        transaction = database.connection(CHECKPOINT_SCHEMA, workflow_write=True)
    try:
        with transaction as db:
            db.execute("DELETE FROM checkpoint_writes WHERE thread_id = ANY(%s)", (ids,))
            db.execute("DELETE FROM checkpoint_blobs WHERE thread_id = ANY(%s)", (ids,))
            db.execute("DELETE FROM checkpoints WHERE thread_id = ANY(%s)", (ids,))
    except database.DATABASE_ERRORS as error:
        raise OSError("无法清理运行检查点，请稍后重试") from error
