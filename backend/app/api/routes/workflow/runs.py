"""运行、检查点、用户答复与版本发布。创建后台任务的操作必须留在事件循环。"""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from app import database
from app.models.workflow import HumanAnswersRequest, PublishRequest, RunModelSelection
from app.services.workflow import answers_service, engine, run_codec, run_store
from app.services.workflow.activity import RUN_FIELDS
from app.services.workflow.activity_snapshot import parse_cursors
from app.services.workflow.run_activity import activity_fields

from .errors import invoke, workflow_errors
from .preview import web_preview

router = APIRouter()
PageLimit = Annotated[int, Query(ge=1, le=1000)]
EventCursor = Annotated[int | None, Query(ge=0, lt=2**63)]


@router.get("/projects/{project_id}/runs")
def project_runs(project_id: str, summary: bool = False):
    """工作台只读取阶段列表和对话提示词，不会为未选中的运行加载日志与输入。"""
    if not summary:
        return invoke(engine.project_runs, project_id)
    invoke(engine.load, "projects", project_id)
    with workflow_errors():
        rows = run_store.project_fields(engine.STORE / "runs", {project_id}, (*RUN_FIELDS, "prompt"))
        return JSONResponse(sorted(rows, key=lambda item: item["created_at"], reverse=True),
                            headers={"Cache-Control": "private, no-store"})


@router.get("/projects/{project_id}/activity")
def project_activity(project_id: str, request: Request):
    """网页同步轻量的活动视图，完整证据仍通过原有运行详情读取。"""
    import time

    from app.services.workflow.activity import activity_run
    from app.services.workflow.task_metrics import manual_project_metrics, pipeline_metrics

    header = request.headers.get("X-Workflow-Cursors")
    if header is not None and not database.offline_test_mode():
        project, runs, metrics_runs = invoke(engine.project_activity_snapshot, project_id, parse_cursors(header))
    else:
        # 原有调用方继续拿到完整活动视图。
        project = invoke(engine.get_project, project_id)
        runs = metrics_runs = invoke(engine.project_runs, project_id)
    # 同批数据使用同一时刻截取活跃耗时，避免运行和全流程各自计时。
    now = time.time()
    if project.get("pipeline"):
        metrics = pipeline_metrics(project, metrics_runs, now)
        project["pipeline"] = {**project["pipeline"], "metrics": metrics}
    else:
        project["metrics"] = manual_project_metrics(metrics_runs, now)
    results = []
    for run in runs:
        item = {**activity_run(run, at=now), **web_preview(run, request)}
        if "events_after" in run:
            # 游标按原始序号推进，包括被公开投影过滤掉的事件。
            item.update(events_after=run["events_after"], event_cursor=run["event_cursor"])
        results.append(item)
    # 活动投影只包含持久 JSON 和标量。同步路由中直接编码，避免在事件循环重复遍历整批事件。
    return JSONResponse({"project": project, "runs": results}, headers={"Cache-Control": "private, no-store"})


@router.post("/projects/{project_id}/publish")
def publish_project(project_id: str, body: PublishRequest):
    """只发布指定的当前已验收版本。"""
    return invoke(engine.publish_project, project_id, body.slug, run_id=body.run_id)


@router.get("/runs/{run_id}")
def run(run_id: str, request: Request, after: EventCursor = None, limit: PageLimit = 100):
    """首次读取最新一页与详情，轮询仅取变更的运行状态和游标后的原始事件。"""
    key = invoke(engine.run_key, run_id)
    record, items, last, _ = invoke(run_store.page, key, after, limit + 1, details=after is None)
    window = items[-limit:] if after is None else items[:limit]
    record["events"] = window
    result = {k: v for k, v in record.items() if k not in run_codec.INTERNAL_FIELDS}
    result.update(activity_fields(record), **web_preview(record, request), event_cursor=last,
                  next_event_cursor=window[-1]["seq"] if window else after or 0,
                  has_more_events=len(items) > limit)
    return JSONResponse(result, headers={"Cache-Control": "private, no-store"})


@router.get("/runs/{run_id}/events")
def events(run_id: str, after: EventCursor = None, before: EventCursor = None, limit: PageLimit = 100):
    """从头或 after 之后正向取页。before 向前查更早记录，两种方向均按发生顺序返回。"""
    if before is not None and after is not None:
        raise HTTPException(422, "before 与 after 只能指定一个")
    key = invoke(engine.run_key, run_id)
    _, items, _, _ = invoke(run_store.page, key, after or 0, limit, before=before)
    return JSONResponse(items, headers={"Cache-Control": "private, no-store"})


@router.post("/runs/{run_id}/cancel")
async def cancel(run_id: str, expected_attempt: int = Query(1, ge=1)):
    with workflow_errors():
        return await engine.cancel_run(run_id, expected_attempt=expected_attempt)


@router.post("/runs/{run_id}/resume", status_code=202)
async def resume(run_id: str, body: RunModelSelection | None = None):
    return await engine.run_control(invoke, engine.resume_run, run_id, **(body.model_dump(exclude_none=True) if body else {}))


@router.post("/runs/{run_id}/answers", status_code=202)
async def answer_run(run_id: str, body: HumanAnswersRequest):
    return await engine.run_control(invoke, answers_service.answer_run, run_id, body.answers)
