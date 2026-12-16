"""删除归属与持久回执。项目列表、创建、恢复和删除共用，不依赖运行调度器。"""

from dataclasses import dataclass
from pathlib import Path

from app import database
from app.services import documents, produced_games


class GameDeletionConflict(ValueError):
    """工程正在执行或归属冲突时，保留所有文件供用户处理。"""


def read_records(store: Path, kind: str) -> dict[str, dict]:
    """数据库读取失败直接终止，避免根据不完整的项目归属清理工作区。"""
    directory = produced_games._child(store, kind)
    if not database.offline_test_mode():
        if kind == "projects":
            records = documents.read_projects(store)
        else:
            if not documents.manages(directory / "*.json"):
                raise ValueError("游戏归属目录不属于当前工作流")
            records = {path.stem: value for path, value in documents.read_all(directory).items()}
        return {key: value for key, value in records.items()
                if produced_games.IDENTIFIER.fullmatch(key) and isinstance(value, dict)}

    # 离线测试仍需验证损坏的旧文件和符号链接不参与工程归属判断。
    records = {}
    for path in documents.paths(directory):
        if path.is_symlink() or not produced_games.IDENTIFIER.fullmatch(path.stem):
            continue
        try:
            value = documents.read(path)
            if isinstance(value, dict):
                records[path.stem] = value
        except (OSError, ValueError):
            continue
    return records


def workspace_path(root: Path, relative: str) -> Path:
    """归属记录只能指向 games 内的独立工作区，不能授权删除其他目录。"""
    if not isinstance(relative, str) or not relative.startswith("games/"):
        raise ValueError("游戏工程归属路径无效")
    return produced_games._child(root, relative)


def ensure_workspace_not_deleting(root: Path, store: Path, workspace: Path) -> None:
    """清理中断后继续保留工作区门禁，防止新任务写入尚未清理完的目录。"""
    for record in read_records(store, "deletions").values():
        pending = workspace_path(root, record.get("workspace"))
        if workspace.is_relative_to(pending) or pending.is_relative_to(workspace):
            raise GameDeletionConflict("该工程的删除尚未完成，请先在产出游戏中重试删除。")


@dataclass(frozen=True, slots=True)
class DeletionScope:
    """持锁确认的业务归属。共享工程可以清理项目记录，但必须保留工作区。"""

    workspace: Path
    owners: set[str]
    preserve_workspace: bool
    aliases: set[str]
    publication_ids: set[str]
    run_ids: set[str]
    legacy_run_ids: set[str]


def pending_receipt(store: Path, identifier: str, project_id: str | None) -> tuple[Path, dict]:
    """项目、原游戏和发布别名都能找到同一份未完成回执。损坏时禁止推断新范围。"""
    deletions = read_records(store, "deletions")
    if project_id:
        pending_id = next((key for key, value in deletions.items()
                           if project_id in value.get("project_ids", [])), f"project-{project_id}")
    else:
        pending_id = next((key for key, value in deletions.items()
                           if key == identifier or isinstance(value.get("aliases"), list)
                           and identifier in value["aliases"]), identifier)
    pending_file = produced_games._child(store, f"deletions/{pending_id}.json")
    pending = deletions.get(pending_id, {})
    if documents.exists(pending_file) and not pending:
        raise GameDeletionConflict("删除记录损坏，暂时无法继续清理。")
    for field in ("project_ids", "run_ids", "legacy_run_ids", "aliases", "publication_ids"):
        values = pending.get(field, [])
        if not isinstance(values, list) or any(
            not isinstance(value, str) or not produced_games.IDENTIFIER.fullmatch(value) for value in values
        ):
            raise ValueError("删除记录中的标识无效")
    return pending_file, pending


def save_receipt(root: Path, path: Path, pending: dict, identifier: str, project_id: str | None,
                 projects: dict, scope: DeletionScope) -> None:
    """先持久化重试所需的完整范围，包括项目记录删除后仍需展示的项目卡片。"""
    owners = sorted(scope.owners)
    name = pending.get("name") or next(
        (projects[key]["name"] for key in owners if projects.get(key, {}).get("name")), None
    )
    record = {
        "id": path.stem, "workspace": scope.workspace.relative_to(root).as_posix(),
        "name": name or produced_games._import_metadata(identifier).get("name") or identifier,
        "project_ids": owners, "run_ids": sorted(scope.run_ids), "legacy_run_ids": sorted(scope.legacy_run_ids),
        "aliases": sorted(scope.aliases), "publication_ids": sorted(scope.publication_ids),
    }
    if project_id or pending.get("kind") == "project":
        snapshots = {key: projects.get(key) or pending.get("projects", {}).get(key) for key in owners}
        record.update(kind="project", preserve_workspace=scope.preserve_workspace,
                      projects={key: project for key, project in snapshots.items() if project})
    documents.write(path, record)


def pending_run_ids(store: Path) -> set[str]:
    """清理中断后数据库可能已经删除；启动恢复跳过有持久删除归属的运行。"""
    return {run_id for receipt in read_records(store, "deletions").values()
            if isinstance(receipt.get("run_ids"), list) for run_id in receipt["run_ids"] if isinstance(run_id, str)}


def pending_projects(store: Path) -> dict[str, dict]:
    """清理失败时保留项目卡片，记录已被移除的项目也能再次点击删除。"""
    result = {}
    for record in read_records(store, "deletions").values():
        if record.get("kind") != "project":
            continue
        for key, project in record.get("projects", {}).items():
            result[key] = {**project, "deletion_pending": True}
    return result
