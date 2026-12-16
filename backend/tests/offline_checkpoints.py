"""仅供离线旧格式回归使用，模拟分项目检查点及旧版项目删除。"""

import re
from collections.abc import Callable
from pathlib import Path


def project_database(store: Path, project_id: str) -> Path:
    """只接受内部项目 ID，数据库命名与可改名或可共享的游戏目录无关。"""
    if not isinstance(project_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", project_id):
        raise ValueError("项目检查点标识无效")
    directory = store / "checkpoints"
    if directory.is_symlink():
        raise ValueError("检查点目录不能使用符号链接")
    return directory / f"{project_id}.sqlite"


def checkpoint_path(store: Path, run: dict) -> Path:
    """未标记的旧运行始终回原库；同项目混用新旧任务也不会从空库错误重跑。"""
    from app.services.workflow.checkpoint_migration import database_files

    layout = run.get("checkpoint_store")
    if layout is None:
        database = store / "checkpoints.sqlite"
    elif layout == "project":
        database = project_database(store, run["project_id"])
    else:
        raise ValueError("无法识别运行记录的检查点存储版本")
    database_files(database)
    return database


def open_checkpointer(store: Path, run: dict):
    """只在测试夹具下构建旧检查点，图类型与早期版本相同。"""
    from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

    path = checkpoint_path(store, run)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    return AsyncSqliteSaver.from_conn_string(str(path))


def prepare_deletion(store: Path, projects: set[str], legacy_ids: set[str]) -> Callable[[], None]:
    """离线旧格式测试同时覆盖共享库、项目分库及伴随文件的归属判断。"""
    from app.services.workflow.checkpoint_migration import database_files

    shared = checkpoint_path(store, {}) if legacy_ids else None
    shards = [path for project in sorted(projects) for path in database_files(project_database(store, project))]

    def delete() -> None:
        if shared and shared.exists():
            from langgraph.checkpoint.sqlite import SqliteSaver

            with SqliteSaver.from_conn_string(str(shared)) as saver:
                for run_id in legacy_ids:
                    saver.delete_thread(run_id)
        for path in shards:
            path.unlink(missing_ok=True)

    return delete
