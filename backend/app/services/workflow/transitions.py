"""工作流写入的短事务。文件核验放在进入事务前，执行协程在提交后派发。"""

from contextlib import contextmanager, nullcontext
from pathlib import Path

from app import database
from app.services import documents
from app.services.workflow import run_postgres, run_store
from app.services.workflow.artifact_snapshots import merge_art_previews
from app.services.workflow.task_metrics import record_active_span


@contextmanager
def edit_project(store: Path, project_id: str, *, expected: dict | None = None):
    """先锁定项目文档，再允许调用方锁运行，所有变更共用一个事务。"""
    key = documents.project_key(store, project_id)
    transaction = (nullcontext() if database.offline_test_mode()
                   else database.connection(run_postgres.SCHEMA, workflow_write=True))
    try:
        with transaction as db, documents.edit(key, db) as project:
            if project["id"] != project_id:
                raise ValueError("项目记录与标识不一致")
            # 预检依赖的阶段和流程归属必须未变化，其余字段以锁内读取的版本为准。
            if expected is not None and any(project.get(k) != expected.get(k)
                                            for k in ("stages", "pipeline", "workspace")):
                raise ValueError("项目进度已发生变化，请刷新后再操作")
            yield project, db
    except database.DATABASE_ERRORS as error:
        raise OSError("工作流状态提交失败，请刷新后再试") from error


def change_status(db, project: dict, run_key: run_store.RunKey, status: str, stamp: str, *,
                  expected: dict | None = None, event_entry: dict | None = None,
                  ended_at: str | None = None, **fields) -> dict:
    """在已锁定的项目中更新运行、关联阶段和事件。不要在这里派发任务。"""
    keys = ("id", "project_id", "stage", "status", "active_spans", "pipeline_id", "execution_mode", "attempt")
    if status == "completed" and fields.get("delivery_check"):
        keys += ("expected_version",)
    if "artifacts" in fields or status == "completed" and expected is not None:
        keys += ("artifacts",)
    if expected is not None and expected["status"] == "awaiting_input":
        keys += ("interrupts", "answer_submissions")
    run = run_store.fields(run_key, keys, transaction=db)
    if run["id"] != run_store.identifier(run_key) or run["project_id"] != project["id"]:
        raise ValueError("运行归属已变化，请刷新后再操作")
    if expected is not None and any(run.get(key) != expected.get(key) for key in keys):
        raise ValueError("运行轮次、状态或待确认内容已变化，请刷新后再操作")
    if run.get("execution_mode") != "standalone":
        stage = next(item for item in project["stages"] if item["id"] == run["stage"])
        if stage.get("run_id") == run["id"]:
            stage["status"] = status
        elif expected is not None:
            raise ValueError("该阶段已被新运行取代，请刷新后再操作")
    if "artifacts" in fields and "revision_history" not in fields:
        # 收尾扫描不得覆盖本轮已发放的美术预览标识。
        fields["artifacts"] = merge_art_previews(run.get("artifacts", []), fields["artifacts"],
                                                 passed=status in {"awaiting_confirmation", "completed"})
    if status == "completed" and fields.get("delivery_check"):
        from app.services.workflow.game_delivery import save_current
        save_current(project, run, fields)
    record_active_span(run, status, stamp, ended_at=ended_at)
    changes = {**fields, "status": status, "updated_at": stamp}
    if "active_spans" in run:
        changes["active_spans"] = run["active_spans"]
    run_store.update(run_key, changes, event_entry, transaction=db)
    return {**run, **changes}


def change_pipeline(project: dict, stamp: str, *, control_receipt: dict | None = None,
                    ended_at: str | None = None, **fields) -> None:
    """在同一个项目写入中记下全流程活动区间、状态和远程回执。"""
    plan = project["pipeline"]
    if "status" in fields:
        record_active_span(plan, fields["status"], stamp, ended_at=ended_at)
    plan.update(**fields, updated_at=stamp)
    if control_receipt is not None:
        project.setdefault("remote_operations", []).append(control_receipt)
