"""将账号、日报、MCP 和图片作业的 SQLite 表复制到 PostgreSQL。"""

import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

from psycopg import sql

from app.database import connection
from app.services.auth import AUTH_SCHEMA, AUTH_TABLES
from app.services.business_db import setup_postgres
from app.services.game_reports import REPORT_SCHEMA, REPORT_TABLES
from app.services.image_jobs import IMAGE_SCHEMA, IMAGE_TABLES
from app.services.mcp_activity import ACTIVITY_TABLES, MCP_SCHEMA


def _read_tables(path, table_columns):
    """在同一 SQLite 只读快照中取齐一组有关联的业务表。"""
    if path.is_symlink():
        raise ValueError(f"业务库不能是符号链接 {path.name}")
    if not path.exists():
        return {table: [] for table in table_columns}
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=15)) as db:
        db.execute("BEGIN")
        result = {}
        for table, columns in table_columns.items():
            # 列清单由程序静态定义。游戏登记顺序在旧库中就是插入时的 rowid。
            source = ["rowid" if column == "registration_order" else column for column in columns.split(",")]
            result[table] = db.execute(f"SELECT {','.join(source)} FROM {table}").fetchall()
        return result


def _read_postgres(db, table_columns):
    return {
        table: db.execute(
            sql.SQL("SELECT {} FROM {}").format(
                sql.SQL(",").join(map(sql.Identifier, columns.split(","))), sql.Identifier(table),
            )
        ).fetchall()
        for table, columns in table_columns.items()
    }


def _same_rows(left, right):
    # 只比较数据，避免 SQLite 与 PostgreSQL 的排序规则影响校验。
    return all(Counter(left[table]) == Counter(right[table]) for table in left)


def _copy_database(path, schema, statements, columns, identities, replace):
    source = _read_tables(path, columns)
    setup_postgres(schema, statements)
    with connection(schema) as db:
        table_list = sql.SQL(",").join(map(sql.Identifier, columns))
        # 保证幂等检查与重导之间没有业务写入。切换前才允许主动覆盖演练快照。
        db.execute(sql.SQL("LOCK TABLE {} IN ACCESS EXCLUSIVE MODE").format(table_list))
        existing = _read_postgres(db, columns)
        if _same_rows(source, existing):
            return {table: len(rows) for table, rows in source.items()}
        if any(existing.values()):
            if not replace or not path.is_file():
                raise ValueError(f"目标 {schema} 已有业务数据，请核对迁移来源")
            db.execute(sql.SQL("TRUNCATE TABLE {} RESTART IDENTITY").format(table_list))
        with db.cursor() as cursor:
            for table, rows in source.items():
                if not rows:
                    continue
                command = sql.SQL("COPY {} ({}) FROM STDIN").format(
                    sql.Identifier(table), sql.SQL(",").join(map(sql.Identifier, columns[table].split(","))),
                )
                with cursor.copy(command) as copy:
                    for row in rows:
                        copy.write_row(row)
        for table, column in identities.items():
            # COPY 保留了原 ID，需要同步自增序列以便写入下一条记录。
            db.execute(
                sql.SQL("SELECT setval(pg_get_serial_sequence(%s,%s), COALESCE(MAX({}),1), COUNT(*) > 0) FROM {}")
                .format(sql.Identifier(column), sql.Identifier(table)), (table, column),
            )
        if not _same_rows(source, _read_postgres(db, columns)):
            raise RuntimeError(f"{schema} 逐表校验未通过，已回滚")
    return {table: len(rows) for table, rows in source.items()}


def migrate_business(data_dir: Path, *, replace: bool = False) -> dict[str, dict[str, int]]:
    """复制后逐表核对全部字段。正式切换前可用原数据重跑，已上线的库应保持只读校验。"""
    stores = (
        ("auth/users.sqlite", AUTH_SCHEMA, AUTH_TABLES, {
            "users": "username,password_hash,role",
            "sessions": "token_hash,username,expires_at",
            "login_attempts": "source_hash,failures,window_start",
        }, {}),
        ("game-reports/reports.sqlite3", REPORT_SCHEMA, REPORT_TABLES, {
            "games": "game_id,game_name,name_date,registration_order",
            "snapshots": "game_id,period,rows_json,synced_at,checked_at,error",
        }, {"games": "registration_order"}),
        ("mcp/activity.sqlite3", MCP_SCHEMA, ACTIVITY_TABLES, {
            "calls": "id,at,kind,operation,client,status,duration_ms,detail",
        }, {"calls": "id"}),
        ("workflow/image_jobs/jobs.sqlite3", IMAGE_SCHEMA, IMAGE_TABLES, {
            "jobs": "id,owner,request_id,fingerprint,status,project_id,model,size,quality,reference_count,"
                    "created_at,updated_at,width,height,bytes,sha256,error",
        }, {}),
    )
    return {
        schema: _copy_database(data_dir / filename, schema, statements, columns, identities, replace)
        for filename, schema, statements, columns, identities in stores
    }
