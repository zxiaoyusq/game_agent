"""旧运行快照的格式与转换，仅用于离线迁移和测试样本生成。

已存在的 SQLite 文件只读打开。合并式 JSON 在内存库中按原规则生成一次
可以校验的快照，统一走逐表复制和指纹对比，避免修改源目录。
"""

import json
import sqlite3
from pathlib import Path

from app.services.workflow import event_activity, event_metrics, run_codec


def database_path(path: Path) -> Path:
    """从已校验的文件名定位私有库，索引中的任何用户字段都不能指定磁盘路径。"""
    run_codec.validate_run_id(path.stem)
    inputs = path.parent.parent / "inputs"
    folder = inputs / path.stem
    result = folder / "run.sqlite"
    siblings = [result.with_name(result.name + suffix) for suffix in ("-wal", "-shm", "-journal")]
    if any(part.is_symlink() for part in (inputs, folder, result, *siblings)):
        raise ValueError("运行日志路径不能使用符号链接")
    return result


def open_source(path: Path) -> sqlite3.Connection:
    """只打开已有源文件。读取 WAL 时也不忽略尚未合并的提交。"""
    location = database_path(path).resolve().as_uri()
    return sqlite3.connect(location + "?mode=ro", uri=True, timeout=10)


def read_fields(db, keys=None):
    if keys is None:
        rows = db.execute("SELECT name, value FROM fields")
    else:
        rows = db.execute("SELECT name, value FROM fields WHERE name IN (" + ",".join("?" for _ in keys) + ")", keys)
    return {name: json.loads(value) for name, value in rows}


def write_fields(db, values):
    db.executemany("INSERT INTO fields(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value "
                   "WHERE value != excluded.value",
                   run_codec.encoded_fields(values))


def _schema(db):
    db.execute("CREATE TABLE fields(name TEXT PRIMARY KEY, value TEXT NOT NULL)")
    db.execute("CREATE TABLE events(seq INTEGER PRIMARY KEY, entry TEXT NOT NULL, derived TEXT)")
    db.execute("CREATE TABLE cursor(last_seq INTEGER NOT NULL, event_count INTEGER NOT NULL, latest_text TEXT)")
    db.execute("INSERT INTO cursor VALUES(0,0,NULL)")
    event_metrics.setup(db)
    event_activity.setup(db)


def append_event(db, entry, *, historical=False):
    # 游标、事件、诊断配对、用量及最新输出一起提交，不读取旧事件正文。
    last = db.execute("SELECT last_seq FROM cursor").fetchone()[0]
    item = run_codec.next_event(entry, last)
    event_metrics.record_event(db, item)
    event_activity.record_event(db, item, read_fields(db, ("created_at",)).get("created_at"))
    db.execute("INSERT INTO events(seq,entry,derived) VALUES(?,?,?)",
               run_codec.event_row(entry, item, historical=historical))
    db.execute("UPDATE cursor SET last_seq=?,event_count=event_count+1,latest_text=COALESCE(?,latest_text)",
               (item["seq"], run_codec.event_text(item)))


def create_snapshot(db: sqlite3.Connection, record: dict) -> None:
    """只接收新建的临时库，按原顺序生成用量、诊断和当前操作摘要。"""
    _schema(db)
    write_fields(db, record)
    event_metrics.seed_timing(db, record)
    for entry in record.get("events", []):
        append_event(db, entry, historical=True)
