"""网页项目列表的任务归类与运行摘要。"""

from pathlib import Path

from app.services.workflow import run_store

RUN_CARD_FIELDS = ("id", "stage", "status", "created_at", "updated_at")
IN_PROGRESS = {"queued", "running", "awaiting_input"}


def run_project_id(key: run_store.RunKey) -> str:
    """只读运行归属，不加载事件和产物。"""
    return run_store.identity(key)["project_id"]


def read_run_summary(key: run_store.RunKey) -> dict:
    """启动恢复和删除检查只需当前运行的少量字段。"""
    names = (*RUN_CARD_FIELDS, "project_id", "execution_mode", "pipeline_id", "checkpoint_store")
    run = run_store.fields(key, names)
    return {name: run.get(name) for name in names}


def _run_priority(run: dict) -> tuple[bool, str, str]:
    """优先将仍在执行或等回复的任务交给工作台，其余按创建时间选择。"""
    return (run.get("status") in IN_PROGRESS, run.get("created_at") or "", run["id"] or "")


def _runs_for_projects(directory: Path, project_ids: set[str], *, check_workspace: bool = False):
    """统一按项目批量查询，工作区占用检查只取互斥所需字段。"""
    if not project_ids:
        return
    keys = ("status", "execution_mode") if check_workspace else (
        "stage", "status", "created_at", "updated_at", "execution_mode", "pipeline_id")
    yield from run_store.project_fields(directory, project_ids, keys, check_workspace=check_workspace)


def has_active_run(directory: Path, project_ids: set[str], exclude_run: str | None) -> bool:
    """独立副本不占用正式工作区，已暂停等待用户回复的正式任务仍占用。"""
    return any(run.get("execution_mode") != "standalone" and run["status"] in IN_PROGRESS and run["id"] != exclude_run
               for run in _runs_for_projects(directory, project_ids, check_workspace=True))


def with_task_types(projects: list[dict], run_directory: Path) -> list[dict]:
    """为同一批项目归集运行历史，每个项目只生成一个类型。"""
    ids = {project["id"] for project in projects if not project.get("deletion_pending")}
    latest = {}
    # 同一批轻量查询同时支持老项目和新任务，不逐个读取运行详情。
    for run in _runs_for_projects(run_directory, ids):
        project_id = run["project_id"]
        previous = latest.get(project_id)
        if previous is None or _run_priority(run) > _run_priority(previous):
            latest[project_id] = run

    result = []
    for project in projects:
        project_id = project["id"]
        run = latest.get(project_id)
        card = {key: run.get(key) for key in RUN_CARD_FIELDS} if run else None
        # 取包预检仍可回查历史流水线。新任务续做后按实际运行归属定位，避免返回已结束的旧流程。
        standalone = card if run and run.get("execution_mode") == "standalone" and not run.get("pipeline_id") else None
        result.append({
            **project,
            "latest_run": card,
            "task_type": "standalone" if standalone else "pipeline",
            "standalone_run": standalone,
        })
    return result
