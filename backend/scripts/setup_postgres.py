"""启动本项目的 PostgreSQL，并为生产与迁移演练建立隔离的库和普通账号。"""

import argparse
import os
import re
import secrets
import subprocess
from pathlib import Path

import psycopg

BACKEND = Path(__file__).resolve().parents[1]
PRIVATE = BACKEND / ".postgres"
COMPOSE = ["docker", "compose", "-p", "game-agent-storage", "-f", "compose.postgres.yaml"]


def write_private(path: Path, text: str) -> None:
    """凭据只写入当前用户可读取的文件。"""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        stream.write(text)


def provision(*, rehearsal: bool) -> None:
    PRIVATE.mkdir(mode=0o700, exist_ok=True)
    admin = PRIVATE / "admin-password"
    if not admin.exists():
        write_private(admin, secrets.token_hex(32) + "\n")
    subprocess.run([*COMPOSE, "up", "-d", "--wait", "postgres"], cwd=BACKEND, check=True)
    name = "game_agent_rehearsal" if rehearsal else "game_agent"
    port = int(os.getenv("GAME_POSTGRES_PORT", "55436"))
    credential = PRIVATE / ("rehearsal.env" if rehearsal else "app.env")
    if credential.exists():
        dsn = credential.read_text().strip().removeprefix("GAME_DATABASE_URL=")
    else:
        password = secrets.token_hex(32)
        dsn = f"postgresql://{name}:{password}@127.0.0.1:{port}/{name}"
        write_private(credential, f"GAME_DATABASE_URL={dsn}\n")
    config = psycopg.conninfo.conninfo_to_dict(dsn)
    password = config.get("password", "")
    if config.get("user") != name or not re.fullmatch("[a-f0-9]{64}", password):
        raise ValueError("本机数据库凭据格式无效")
    # 从标准输入送入 SQL，避免口令进入命令行或 shell 历史。
    statements = rf"""
SELECT 'CREATE ROLE {name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ''{password}'''
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='{name}') \gexec
SELECT 'CREATE DATABASE {name} OWNER {name}'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname='{name}') \gexec
REVOKE CONNECT, TEMPORARY ON DATABASE {name} FROM PUBLIC;
"""
    subprocess.run(
        [*COMPOSE, "exec", "-T", "--user", "postgres", "postgres",
         "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"],
        cwd=BACKEND, input=statements, text=True, stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE, check=True,
    )
    with psycopg.connect(dsn, connect_timeout=5) as db:
        db.execute("SELECT 1").fetchone()
    print(f"已验证 PostgreSQL 数据库 {name}，凭据文件 {credential}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rehearsal", action="store_true", help="为迁移演练创建隔离库")
    provision(rehearsal=parser.parse_args().rehearsal)
