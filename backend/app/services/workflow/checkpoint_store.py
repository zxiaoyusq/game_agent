"""使用 LangGraph 官方检查点存储，统一保留运行 ID 和恢复链。"""

from collections.abc import Callable, Iterable
from contextlib import asynccontextmanager
from functools import partial
from pathlib import Path
from time import monotonic, sleep

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app import database

CHECKPOINT_SCHEMA = "game_checkpoints"


class _CheckpointPool(AsyncConnectionPool):
    """每次官方 saver 借连接时校验代次，不在模型推理期间占用连接或持锁。"""

    def __init__(self, dsn: str, owner: database.WorkflowOwner):
        self.owner = owner
        super().__init__(checkpoint_dsn(dsn), min_size=0, max_size=8, timeout=10, open=False,
                         kwargs={"autocommit": True, "row_factory": dict_row, "prepare_threshold": 0,
                                 "connect_timeout": 5, "application_name": "game-agent-checkpoints"})

    @asynccontextmanager
    async def connection(self, timeout=None):
        # 包住完整操作，避免在查完代次到写入主表、通道及待处理结果之间被接管。
        async with super().connection(timeout=timeout) as db, db.transaction():
            await db.execute("SET LOCAL lock_timeout = '5s'")
            cursor = await db.execute(self.owner.guard_sql(), (self.owner.token,))
            self.owner.verify(await cursor.fetchone() is not None)
            yield db


_pool: _CheckpointPool | None = None


@asynccontextmanager
async def checkpoint_pool(owner: database.WorkflowOwner):
    """只在正式服务完成建表后创建，等待所有运行停稳后再关闭。"""
    global _pool
    async with _CheckpointPool(database.require_postgres_dsn(), owner) as pool:
        _pool = pool
        try:
            yield
        finally:
            _pool = None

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


@asynccontextmanager
async def _owned_saver(dsn: str, owner: database.WorkflowOwner):
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

    if _pool is not None and _pool.owner is owner:
        yield AsyncPostgresSaver(_pool)
    else:
        # 脱离 Web 生命周期运行的独立维护命令也必须校验其持有的代次。
        async with _CheckpointPool(dsn, owner) as pool:
            yield AsyncPostgresSaver(pool)


def open_checkpointer(store: Path, run: dict):
    """已迁移任务沿用原线程 ID，历史布局字段不再参与线上存储选择。"""
    if _offline is not None and database.offline_test_mode():
        return _offline.open_checkpointer(store, run)
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

    dsn = database.require_postgres_dsn()
    if owner := database.current_owner():
        return _owned_saver(dsn, owner)
    # 离线迁移验证没有运行实例，仍可直接读取指定的测试库。
    return AsyncPostgresSaver.from_conn_string(checkpoint_dsn(dsn))


def prepare_deletion(store: Path, project_ids: set[str], run_ids: set[str], legacy_ids: set[str]) -> Callable[[], None]:
    """删除前确认目标库并冻结线程范围，保留项目清理原有的文件和数据库处理次序。"""
    if _offline is not None and database.offline_test_mode():
        return _offline.prepare_deletion(store, project_ids, legacy_ids)
    database.require_postgres_dsn()
    return partial(delete_postgres_checkpoints, tuple(run_ids))


def delete_postgres_checkpoints(run_ids: Iterable[str], dsn: str | None = None) -> None:
    """只清理明确归属的线程，所有状态、通道值和待处理写入同一事务删除。"""
    from app.services.workflow.execution_plan import MAX_MILESTONES, version_thread

    originals = sorted(set(run_ids))
    ids = sorted({version_thread(run_id, index) for run_id in originals for index in range(MAX_MILESTONES)})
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
            # 续做次数独立于里程碑数量。严格匹配完整运行 ID，避免前缀相似的其他任务被误删。
            for table in ("checkpoint_writes", "checkpoint_blobs", "checkpoints"):
                db.execute(f"""DELETE FROM {table} WHERE thread_id = ANY(%s)
                    OR (split_part(thread_id, ':', 1) = ANY(%s) AND thread_id ~ '^[^:]+:revision:[1-9][0-9]*$')""",
                           (ids, originals))
    except database.DATABASE_ERRORS as error:
        raise OSError("无法清理运行检查点，请稍后重试") from error
