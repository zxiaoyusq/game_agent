"""业务表共用 PostgreSQL 事务、初始化和并发锁。"""

from contextlib import contextmanager
from threading import Lock

from psycopg import connect
from psycopg.rows import dict_row

from app.database import DATABASE_ERRORS, connection, create_schema, require_postgres_dsn


class BusinessStoreError(OSError):
    """短事务无法建立或完成，调用方可沿用存储故障的响应。"""


def setup_postgres(schema: str, statements: tuple[str, ...]) -> None:
    """在事务中建表，并避免两个初次连接同时初始化同一组表。"""
    try:
        with connection(schema) as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (f"schema:{schema}",))
            create_schema(db, schema)
            for statement in statements:
                db.execute(statement)
    except DATABASE_ERRORS as error:
        raise BusinessStoreError("业务库初始化失败") from error


class BusinessDatabase:
    """每个业务库只初始化一次，应用启动和独立调用共用同一入口。"""

    def __init__(self, schema: str, statements: tuple[str, ...]):
        self.schema = schema
        self.statements = statements
        self._ready = False
        self._init_lock = Lock()

    def setup(self) -> None:
        if not self._ready:
            with self._init_lock:
                if not self._ready:
                    setup_postgres(self.schema, self.statements)
                    self._ready = True

    @contextmanager
    def connect(self, *, snapshot: bool = False, write_key: str | None = None):
        """读快照固定一致性视图，有限额或幂等约束的写入以同一个事务锁串行处理。"""
        self.setup()
        try:
            with connection(self.schema, row_factory=dict_row, snapshot=snapshot) as db:
                if write_key:
                    db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (write_key,))
                yield db
        except DATABASE_ERRORS as error:
            raise BusinessStoreError("业务数据库当前不可用") from error

    @contextmanager
    def try_session_lock(self, key: str):
        """生成图片时使用独立会话持锁，不跨模型请求占用连接池或打开长事务。"""
        dsn = require_postgres_dsn()
        try:
            with connect(dsn, autocommit=True, connect_timeout=5, application_name="game-agent-image-lock") as db:
                locked = db.execute("SELECT pg_try_advisory_lock(hashtextextended(%s,0))", (key,)).fetchone()
                yield locked[0]
        except DATABASE_ERRORS as error:
            raise BusinessStoreError("业务数据库持锁失败") from error
