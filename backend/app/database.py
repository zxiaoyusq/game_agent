"""本项目的 PostgreSQL 连接及事务边界。迁移和独立测试也使用相同配置。"""

import atexit
import os
from contextlib import contextmanager
from dataclasses import dataclass
from threading import Lock
from uuid import UUID, uuid4

from psycopg import Connection, Error, connect, sql
from psycopg.rows import tuple_row
from psycopg_pool import ConnectionPool, PoolTimeout

DATABASE_ERRORS = (Error, PoolTimeout)
_pool_lock = Lock()
_pools: dict[str, ConnectionPool] = {}

# 仅由测试包在导入应用前显式启用，不暴露切换线上后端的环境变量。
_offline_tests = False


class OwnershipLost(OSError):
    """持锁会话失效后，旧实例必须停止派发和回写工作流。"""


@dataclass
class WorkflowOwner:
    session: Connection
    schema: str
    token: UUID
    lost: bool = False

    def ping(self) -> bool:
        """专用会话不会自动重连。故障后只能由完整的启动流程重新取得所有权。"""
        if not self.lost:
            try:
                self.session.execute("SELECT 1")
            except Error:
                self.lost = True
        return not self.lost

    def guard_sql(self) -> sql.Composed:
        """业务与检查点共用同一个代次。共享行锁持续至事务结束，接管方必须等旧事务结束。"""
        self.verify()
        return sql.SQL(
            "SELECT 1 FROM {}.workflow_owner WHERE token = %s FOR SHARE"
        ).format(sql.Identifier(self.schema))

    def verify(self, matched: bool = True) -> None:
        if self.lost or self.session.closed or not matched:
            self.lost = True
            raise OwnershipLost("数据库工作流执行权已失效，请等待服务恢复")

    def guard(self, db: Connection) -> None:
        self.verify(db.execute(self.guard_sql(), (self.token,)).fetchone() is not None)


# 与启动阶段取得的独占目录锁同寿命，线程池写入也必须核对同一实例。
_owner: WorkflowOwner | None = None


def current_owner() -> WorkflowOwner | None:
    """检查点连接池在创建时固定这一代，不能跟随全局变量切换到下一代。"""
    return _owner


def ownership_lost() -> bool:
    return _owner is not None and (_owner.lost or _owner.session.closed)


def postgres_dsn() -> str | None:
    """读取连接配置。缺失配置不能成为选择其他存储的依据。"""
    return os.getenv("GAME_DATABASE_URL", "").strip() or None


def offline_test_mode() -> bool:
    """临时文件夹中的历史格式测试不连库。显式指定测试连接后仍走生产实现。"""
    return _offline_tests and not postgres_dsn()


def require_postgres_dsn() -> str:
    """启动或执行持久化操作前检查配置，异常信息不回显连接内容。"""
    dsn = postgres_dsn()
    if not dsn:
        raise RuntimeError("未配置 GAME_DATABASE_URL，无法连接 PostgreSQL，已拒绝使用旧数据快照")
    return dsn


def _pool(dsn: str) -> ConnectionPool:
    with _pool_lock:
        if dsn not in _pools:
            _pools[dsn] = ConnectionPool(
                dsn, kwargs={"connect_timeout": 5, "application_name": "game-agent"},
                min_size=0, max_size=12, timeout=10, open=True,
            )
        return _pools[dsn]


@contextmanager
def connection(schema: str, *, row_factory=tuple_row, snapshot: bool = False, workflow_write: bool = False):
    """连接借用期即事务范围，隔离级别和 schema 均在归还时恢复。"""
    dsn = require_postgres_dsn()
    with _pool(dsn).connection() as db:
        # PostgreSQL 读提交的多条查询可能看到不同版本，分页和统计显式使用同一快照。
        if snapshot:
            db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        db.execute(sql.SQL("SET LOCAL search_path TO {}, pg_catalog").format(sql.Identifier(schema)))
        if workflow_write:
            db.execute("SET LOCAL lock_timeout = '5s'")
            if _owner is not None:
                _owner.guard(db)
        db.row_factory = row_factory
        try:
            yield db
        finally:
            db.row_factory = tuple_row


def create_schema(db, name: str) -> None:
    """只由模块初始化及迁移调用，常规读路径不建表。"""
    # 并发首次启动时，等待初始化锁的连接可能缓存了不存在的命名空间。
    # 拿到锁后从系统表重新确认，避免重复插入同一个 schema。
    if not db.execute("SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname=%s", (name,)).fetchone():
        db.execute(sql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(sql.Identifier(name)))


@contextmanager
def own_postgres_store(*, schema: str | None = None):
    """独立会话持锁，其他目录启动的实例也不能误恢复本数据库的活动任务。"""
    global _owner
    dsn = require_postgres_dsn()
    with connect(dsn, autocommit=True, connect_timeout=5, application_name="game-agent-ownership",
                 tcp_user_timeout=10000) as db:
        if not db.execute("SELECT pg_try_advisory_lock(hashtext(%s))", ("game-agent.workflow-owner",)).fetchone()[0]:
            raise RuntimeError("PostgreSQL 工作流已由另一个后端或迁移工具使用")
        if schema is None:
            # 离线导入只借用互斥锁。目标库资格尚未检查，不能先写入正式实例标识。
            yield
            return
        owner = WorkflowOwner(db, schema, uuid4())
        # 只在启动时更换代次。会话锁断开但业务连接仍在时，上一代不能覆盖新实例的结果。
        with db.transaction():
            create_schema(db, schema)
            db.execute("SET LOCAL lock_timeout = '10s'")
            db.execute(sql.SQL("CREATE TABLE IF NOT EXISTS {}.workflow_owner ("
                               "singleton BOOLEAN PRIMARY KEY CHECK (singleton), token UUID NOT NULL)"
                               ).format(sql.Identifier(schema)))
            db.execute(sql.SQL("INSERT INTO {}.workflow_owner VALUES (true, %s) "
                               "ON CONFLICT (singleton) DO UPDATE SET token=excluded.token"
                               ).format(sql.Identifier(schema)), (owner.token,))
        _owner = owner
        try:
            yield owner
        finally:
            if _owner is owner:
                _owner = None


@atexit.register
def close_pools() -> None:
    """迁移命令和进程退出时关闭连接池的后台线程。"""
    with _pool_lock:
        pools = list(_pools.values())
        _pools.clear()
    for pool in pools:
        pool.close()
