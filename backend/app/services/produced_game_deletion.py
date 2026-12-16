"""按工程归属删除游戏及其产出，路径校验与游戏目录共用同一边界。"""

import os
import re
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from app import database
from app.services import documents, produced_games
from app.services.game_deletion_receipts import (
    DeletionScope, GameDeletionConflict, pending_receipt, read_records, save_receipt, workspace_path,
)
from app.services.workflow import checkpoint_store, run_store


def _remove_inputs(directory: Path) -> None:
    """旧运行的迁移源快照与输入材料位于同一目录，删除项目不能一并清掉源快照。"""
    snapshots = {"run.sqlite", "run.sqlite-wal", "run.sqlite-shm", "run.sqlite-journal"}
    # 固定已核对的输入目录，逐项清理时不跟随意外替换的符号链接。
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        with os.scandir(fd) as entries:
            for item in entries:
                if item.name in snapshots:
                    continue
                if item.is_dir(follow_symlinks=False):
                    shutil.rmtree(item.name, dir_fd=fd)
                else:
                    os.unlink(item.name, dir_fd=fd)
        if not os.listdir(fd):
            directory.rmdir()
    finally:
        os.close(fd)


@dataclass(frozen=True, slots=True)
class _DeletionPlan:
    """只包含预检通过的目标。执行中途出错时不再按剩余文件重新推断归属。"""

    directories: list[Path]
    inputs: list[Path]
    run_keys: list[run_store.RunKey]
    records: list[documents.DocumentKey]
    delete_checkpoints: Callable[[], None]


def _shared_workspace(root: Path, workspace: Path, projects: dict, owners: set[str]) -> bool:
    """其他项目使用同一目录、父目录或任一子目录时，工作区不能随项目移除。"""
    for key, project in projects.items():
        if key in owners:
            continue
        try:
            other = workspace_path(root, project.get("workspace"))
        except ValueError:
            continue
        if workspace.is_relative_to(other) or other.is_relative_to(workspace):
            return True
    return False


def _ownership(root: Path, store: Path, identifier: str, project_id: str | None,
               projects: dict, publications: dict, pending: dict) -> DeletionScope | None:
    """核对工作区和发布版本的归属。按游戏删除需要独占工作区，按项目删除可保留共享目录。"""
    owner_file = produced_games._child(store, f"publications/{identifier}.json")
    if not project_id and documents.exists(owner_file) and identifier not in publications:
        raise GameDeletionConflict("发布归属记录损坏，暂时无法确认删除范围。")

    owner = projects.get(project_id) if project_id else None
    if project_id and not owner and not pending:
        # 重复删除不再按同名游戏目录推断归属，避免清理随后创建的其他内容。
        return None
    relative = pending.get("workspace") or (owner.get("workspace") if owner else f"games/{identifier}")
    workspace = workspace_path(root, relative)
    if not project_id and identifier in publications and not pending:
        owner = projects.get(publications[identifier].get("project_id"))
        if owner is None:
            raise GameDeletionConflict("发布版本缺少对应项目记录，暂时无法确认工程归属。")
        source = workspace_path(root, owner.get("workspace"))
        if source != workspace and workspace.exists():
            raise GameDeletionConflict("发布路径与另一个游戏工程重名，暂时无法安全删除。")
        workspace = source

    relative = workspace.relative_to(root).as_posix()
    owners = {project_id} if project_id else {
        key for key, project in projects.items() if project.get("workspace") == relative
    }
    if pending and not owners.issubset(pending.get("project_ids", [])):
        raise GameDeletionConflict("该目录已出现新的项目归属，暂时无法继续删除。")
    owners.update(pending.get("project_ids", []))
    shared = _shared_workspace(root, workspace, projects, owners)
    if shared and not project_id:
        raise GameDeletionConflict("该工程与其他项目共用父子目录，请先拆分工程目录。")
    # 重试时即使其他项目已不存在，也不能扩大原回执允许清理的范围。
    preserve_workspace = shared or bool(pending.get("preserve_workspace"))

    run_ids, legacy_run_ids = _check_activity(store, projects, owners, pending)
    # 同一工程的工作区入口和全部发布别名一起移除，避免删除后出现残留条目。
    aliases = set() if project_id else {identifier}
    aliases.update(pending.get("aliases", []))
    parts = Path(relative).parts
    if len(parts) == 2 and not preserve_workspace:
        aliases.add(parts[1])
    publication_ids = {key for key, value in publications.items() if value.get("project_id") in owners}
    publication_ids.update(pending.get("publication_ids", []))
    aliases.update(publication_ids)
    if project_id:
        # 同名公开入口若明确属于另一个项目，只清理当前项目自己的发布版本。
        aliases = {alias for alias in aliases
                   if alias not in publications or publications[alias].get("project_id") in owners}
    return DeletionScope(workspace, owners, preserve_workspace, aliases, publication_ids, run_ids, legacy_run_ids)


def _check_activity(store: Path, projects: dict, owners: set[str], pending: dict) -> tuple[set[str], set[str]]:
    """校验持久状态和内存中的执行任务，合并已通过上次预检的运行范围。"""
    from app.services.workflow import engine, pipeline

    # 按项目批量读取活动状态。重试时沿用已持锁核对的归属，允许部分记录已经清理。
    frozen_ids = set(pending.get("run_ids", ()))
    records = run_store.project_fields(produced_games._child(store, "runs"), owners,
                                       ("status", "checkpoint_store"), check_workspace=True,
                                       exclude_run_ids=frozen_ids)
    runs = {record["id"]: record for record in records}
    for key, run in runs.items():
        worker = engine.WORKERS.get(key)
        if run.get("status") in engine.ACTIVE or (worker is not None and not worker.done()):
            raise GameDeletionConflict("该游戏还有生成任务在执行，请先取消任务或等待完成。")
    for key in owners:
        worker = pipeline.PIPELINES.get(key)
        running = projects.get(key, {}).get("pipeline", {}).get("status") == "running"
        if running or (worker is not None and not worker.done()):
            raise GameDeletionConflict("该游戏的全流程任务仍在执行，请先取消任务或等待完成。")

    run_ids = set(runs) | frozen_ids
    # 兼容旧删除收据中的历史线程范围。正式业务只按 PG 中已确认归属的运行 ID 清理。
    legacy_run_ids = {key for key, run in runs.items() if run.get("checkpoint_store") is None}
    legacy_run_ids.update(pending.get("legacy_run_ids", frozen_ids))
    return run_ids, legacy_run_ids


def _preflight(root: Path, store: Path, scope: DeletionScope) -> _DeletionPlan:
    """收集全部文件和数据库目标，任一项不安全都不能开始清理。"""
    directories = [] if scope.preserve_workspace else [scope.workspace]
    for alias in sorted(scope.aliases):
        other_workspace = workspace_path(root, f"games/{alias}")
        if other_workspace != scope.workspace and other_workspace.exists():
            raise GameDeletionConflict("关联发布名称与其他工程重名，暂时无法安全删除。")
        directories.append(produced_games._child(root, f"frontend/public/games/{alias}"))
    for alias in scope.publication_ids:
        backups = produced_games._child(store, "publications/backups")
        for path in backups.glob(f"{alias}-*"):
            if re.fullmatch(r"[0-9a-f]{32}", path.name[len(alias) + 1:]):
                directories.append(produced_games._child(store, f"publications/backups/{path.name}"))
    directories.extend(produced_games._child(store, f"artifacts/{key}") for key in scope.run_ids)
    inputs = [produced_games._child(store, f"inputs/{key}") for key in scope.run_ids]
    run_keys = [run_store.key(store / "runs", run_id) for run_id in scope.run_ids]
    publication_files = [produced_games._child(store, f"publications/{key}.json") for key in scope.publication_ids]
    project_keys = [documents.project_key(store, key) for key in scope.owners]
    if not scope.legacy_run_ids <= scope.run_ids:
        raise ValueError("历史检查点归属记录异常")
    delete_checkpoints = checkpoint_store.prepare_deletion(store, scope.owners, scope.run_ids, scope.legacy_run_ids)
    # 先校验完整删除计划，任一路径异常都不能导致其他目录先被清理。
    for path in [*directories, *inputs]:
        if path.exists() and not path.is_dir():
            raise ValueError("游戏产出目录类型异常，无法删除")
    if database.offline_test_mode():
        for path in [*run_keys, *publication_files, *project_keys]:
            if path.is_symlink() or (path.exists() and not path.is_file()):
                raise ValueError("游戏生成记录类型异常，无法删除")
    return _DeletionPlan(directories, inputs, run_keys, [*publication_files, *project_keys], delete_checkpoints)


def _execute(plan: _DeletionPlan, pending_file: Path) -> None:
    """回执必须最后删除。任意一步失败均向上抛出，重试可跳过已经清理的目标。"""
    # 先清理文件与检查点，再按运行、发布、项目的顺序移除归属记录。
    for path in dict.fromkeys(plan.directories):
        if path.exists():
            shutil.rmtree(path)
    for path in plan.inputs:
        if path.exists():
            _remove_inputs(path)
    plan.delete_checkpoints()
    for key in plan.run_keys:
        run_store.delete(key)
    for key in plan.records:
        documents.delete(key, missing_ok=True)
    documents.delete(pending_file)


def _delete(identifier: str, root: Path, store: Path, *, project_id: str | None = None) -> dict:
    """从读取归属到移除回执都与创建、恢复及发布共用同一把锁。"""
    from app.services.workflow import engine

    if not produced_games.IDENTIFIER.fullmatch(identifier):
        raise ValueError("游戏标识无效")
    with engine.LOCK:
        projects = read_records(store, "projects")
        publications = read_records(store, "publications")
        pending_file, pending = pending_receipt(store, identifier, project_id)
        scope = _ownership(root, store, identifier, project_id, projects, publications, pending)
        if scope is None:
            return {"id": identifier, "deleted": True, "deleted_ids": [], "deleted_project_ids": []}

        plan = _preflight(root, store, scope)
        save_receipt(root, pending_file, pending, identifier, project_id, projects, scope)
        _execute(plan, pending_file)
        return {"id": identifier, "deleted": True, "deleted_ids": sorted(scope.aliases),
                "deleted_project_ids": sorted(scope.owners), "workspace_preserved": scope.preserve_workspace}


def delete_game(identifier: str) -> dict:
    """删除游戏入口及其工程、发布版本和全部关联项目。"""
    return _delete(identifier, produced_games.ROOT, produced_games.PROJECTS_DIR.parent)


def delete_project(identifier: str) -> dict:
    """按项目 ID 定位工程，兼容自定义工作区及还没有构建的项目。"""
    from app.services.workflow import engine
    return _delete(identifier, engine.ROOT, engine.STORE, project_id=identifier)
