"""把已交付的源码快照作为后续任务输入，运行包则绑定独立的试玩版本。"""

import re
from pathlib import Path

from app.services.workflow import run_store
from app.services.workflow.import_runtime import plain_path
from app.services.workflow.run_codec import validate_run_id

SOURCE_ZIP = "releases/modified-project.zip"
RUNTIME_ZIP = "releases/game-h5.zip"


def _artifact(run: dict, path: str) -> dict | None:
    return next((item for item in run.get("artifacts", []) if item["path"] == path and not item.get("preview")), None)


def _version(run: dict, source: dict) -> dict:
    """项目只保存索引。交付 ZIP 仍由原运行管理，读取时再验证内容。"""
    version = {"run_id": run["id"], "artifact_id": source["id"], "sha256": source["sha256"]}
    if runtime := _artifact(run, RUNTIME_ZIP):
        version["runtime_artifact_id"] = runtime["id"]
    if check := run.get("delivery_check"):
        version.update({key: check[key] for key in ("build_sha256", "verification", "entry")})
    return version


def select_version(store: Path, project: dict, requested_id: str | None) -> dict | None:
    """显式选版必须属于本工程。历史工程仅在可核对原件且版本唯一时自动接续。"""
    if not requested_id and (current := project.get("current_version")):
        return current
    directory = store / "runs"
    keys = ("id", "project_id", "status", "stage", "execution_mode", "artifacts", "delivery_check")
    if requested_id:
        run = run_store.fields(run_store.key(directory, requested_id), keys)
        if (run.get("project_id") != project["id"] or run.get("status") != "completed"
                or not (source := _artifact(run, SOURCE_ZIP))):
            raise ValueError("只能选择同一项目已完成且有工程 ZIP 的任务作为起点")
        return _version(run, source)
    if not project.get("source_import"):
        return None
    previous = None
    for run in run_store.project_fields(directory, {project["id"]}, keys):
        if (run.get("status") != "completed" or run.get("execution_mode") != "standalone"
                or run.get("stage") not in {"code", "art"} or not (source := _artifact(run, SOURCE_ZIP))):
            continue
        if previous is not None:
            raise ValueError("该项目有多个历史工程包，请用 base_run_id 指明续做的任务")
        previous = dict(_version(run, source), check_original=True)
    return previous


def version_build(store: Path, version: dict) -> Path:
    """目录由运行和构建摘要确定。不可变副本位于工作目录外，新的开发和断点恢复无法覆盖它。"""
    run_id = validate_run_id(version["run_id"])
    digest = version["build_sha256"]
    if not re.fullmatch(r"[a-f0-9]{64}", digest):
        raise ValueError("工程版本缺少有效的构建摘要")
    return plain_path(store, f"inputs/{run_id}/{digest}/.game-agent/build")


def save_current(project: dict, run: dict, fields: dict) -> None:
    """与任务完成使用同一个项目写事务。先完成的版本保留，晚到的分支可按任务 ID 取回。"""
    if run.get("expected_version") != (project.get("current_version") or {}).get("artifact_id"):
        raise ValueError("开发期间已有新版本交付，未覆盖当前项目。本轮产物仍可下载，请基于最新版本合并。")
    completed = {**run, **fields}
    source = _artifact(completed, SOURCE_ZIP)
    if not source or not _artifact(completed, RUNTIME_ZIP) or not completed.get("delivery_check"):
        raise ValueError("源码包、运行包或本次交付核验缺失")
    project["current_version"] = _version(completed, source)
