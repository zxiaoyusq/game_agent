"""网页项目列表的任务归类与运行摘要。"""

import json
import logging
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger(__name__)

RUN_CARD_FIELDS = ("id", "stage", "status", "created_at", "updated_at")
IN_PROGRESS = {"queued", "running", "awaiting_input"}


def _has_formal_work(project: dict) -> bool:
    """已启动的流水线与已进入正式阶段的历史项目都归全流程。"""
    pipeline = project.get("pipeline") or {}
    return (
        pipeline.get("status") not in {None, "draft"}
        or bool(pipeline.get("approved_at") or pipeline.get("run_id"))
        or any(
            stage.get("run_id") or stage.get("confirmed_at") or stage.get("status") == "completed"
            for stage in project.get("stages", [])
        )
    )


@lru_cache(maxsize=2048)
def _run_summary(path: Path, modified_ns: int, inode: int) -> dict:
    """按文件版本缓存少量字段，刷新时仅解析新增或已更新的运行记录。"""
    run = json.loads(path.read_bytes())
    if not isinstance(run, dict) or not isinstance(run.get("project_id"), str):
        raise ValueError("运行记录格式无效")
    return {
        key: run.get(key)
        for key in (*RUN_CARD_FIELDS, "project_id", "execution_mode", "pipeline_id")
    }


def read_run_summary(path: Path) -> dict:
    """从共享的文件版本缓存中读取运行归属与状态。"""
    state = path.stat()
    return _run_summary(path, state.st_mtime_ns, state.st_ino)


def _standalone_priority(run: dict) -> tuple[bool, str, str]:
    """优先将仍在执行或等回复的任务交给工作台，其余按创建时间选择。"""
    return (run["status"] in IN_PROGRESS, run["created_at"] or "", run["id"] or "")


def with_task_types(projects: list[dict], run_directory: Path) -> list[dict]:
    """为同一批项目归集运行历史，每个项目只生成一个类型。"""
    candidates = {project["id"] for project in projects if not _has_formal_work(project)}
    latest_standalone = {}
    # 草稿流水线在创建时就存在。只有实际运行过且历史全为独立任务的项目进独立列表。
    if candidates:
        for path in run_directory.glob("*.json"):
            try:
                run = read_run_summary(path)
            except FileNotFoundError:
                continue
            except (OSError, ValueError):
                logger.warning("无法读取项目列表中的运行记录 %s", path.name)
                continue
            project_id = run["project_id"]
            if project_id not in candidates:
                continue
            if run["execution_mode"] != "standalone" or run["pipeline_id"]:
                # 旧运行没有执行方式字段，按原来的正式阶段处理。
                candidates.remove(project_id)
                continue
            previous = latest_standalone.get(project_id)
            if previous is None or _standalone_priority(run) > _standalone_priority(previous):
                latest_standalone[project_id] = run

    result = []
    for project in projects:
        project_id = project["id"]
        run = latest_standalone.get(project_id) if project_id in candidates else None
        result.append({
            **project,
            "task_type": "standalone" if run else "pipeline",
            "standalone_run": {key: run[key] for key in RUN_CARD_FIELDS} if run else None,
        })
    return result
