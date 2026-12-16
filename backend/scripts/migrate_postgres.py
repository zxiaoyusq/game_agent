"""将旧 SQLite 和业务文档导入尚未启用的 PostgreSQL，保留原件供回查。"""

import argparse
import json
import logging
from contextlib import ExitStack
from pathlib import Path

from app import database
from app.config import DATA_DIR
from app.lifespan import own_workflow_store
from app.services import documents
from app.services.business_migration import migrate_business
from app.services.workflow import run_store
from app.services.workflow.checkpoint_migration import migrate_checkpoints
from app.services.workflow.checkpoint_store import CHECKPOINT_SCHEMA


def verify_references(store: Path) -> dict:
    """核对迁移后运行、项目与图线程的主键归属。"""
    projects = {path.stem for path in documents.paths(store / "projects")}
    runs = {record["id"]: record.get("project_id") for record in run_store.identities(store / "runs")}
    with database.connection(CHECKPOINT_SCHEMA, snapshot=True) as db:
        threads = {thread for thread, in db.execute("SELECT DISTINCT thread_id FROM checkpoints")}
        writes = {thread for thread, in db.execute("SELECT DISTINCT thread_id FROM checkpoint_writes")}
    all_threads = threads | writes
    if not all_threads <= runs.keys():
        raise ValueError("迁移后检查点包含未知运行")
    if set(runs.values()) - projects:
        raise ValueError("迁移后存在没有项目归属的运行")
    return {"projects": len(projects), "runs": len(runs), "checkpoint_threads": len(all_threads)}


def migrate(source: Path, *, final: bool) -> None:
    dsn = database.postgres_dsn()
    if dsn is None:
        raise ValueError("请先配置目标 GAME_DATABASE_URL")
    store = source / "workflow"
    if source.resolve() != DATA_DIR or not (store / "runs").is_dir():
        raise ValueError("迁移源须为当前 GAME_DATA_DIR 下的工作流目录")
    with ExitStack() as stack:
        if final:
            # SQLite 正式后端使用同一目录锁。最终导入不能在旧服务仍接收写入时执行。
            stack.enter_context(own_workflow_store(store))
        stack.enter_context(database.own_postgres_store())
        documents.require_import_target()
        checkpoints = migrate_checkpoints(store, dsn)
        runs = run_store.migrate_to_postgres(store, prune_missing=final)
        summary = {"checkpoints": checkpoints, "runs": runs}
        if final:
            summary.update(documents.migrate(source))
            summary["business"] = migrate_business(source, replace=True)
            summary["references"] = verify_references(store)
        print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--final", action="store_true", help="旧服务停写后同步全量并核对引用")
    parser.add_argument("--source", type=Path, default=DATA_DIR)
    logging.basicConfig(level=logging.INFO)
    args = parser.parse_args()
    try:
        migrate(args.source.resolve(), final=args.final)
    finally:
        database.close_pools()
