"""只允许连接显式指定的测试库，每个用例单独创建和清理 schema。"""

import os
import re
import unittest
from contextlib import contextmanager
from unittest.mock import patch
from uuid import uuid4

from psycopg import Error, connect, sql
from psycopg.conninfo import conninfo_to_dict


def postgres_dsn() -> str:
    """先在本地检查连接信息，错误提示不包含地址、用户名和口令。"""
    dsn = os.getenv("GAME_TEST_POSTGRES_URL", "").strip()
    if not dsn:
        raise unittest.SkipTest("需要隔离的 PostgreSQL 测试库")
    try:
        name = conninfo_to_dict(dsn).get("dbname", "")
    except Error:
        raise ValueError("GAME_TEST_POSTGRES_URL 连接配置无效") from None
    if not re.search(r"(?:^|[_-])(?:test|rehearsal)(?:$|[_-])", name):
        raise ValueError("拒绝连接。请在 GAME_TEST_POSTGRES_URL 显式指定名称中带 test 或 rehearsal 的独立测试库")
    return dsn


@contextmanager
def isolated_schema(module, attribute: str = "SCHEMA"):
    """应用按原路径建表，结束时仅回收本次分配的随机命名空间。"""
    dsn = postgres_dsn()
    schema = "game_test_" + uuid4().hex
    with patch.object(module, attribute, schema):
        try:
            yield schema
        finally:
            with connect(dsn) as db:
                db.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema)))
