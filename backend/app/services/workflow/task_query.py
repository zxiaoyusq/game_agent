"""按现有任务标识读取状态和有界的输出快照。"""

import re
import time
from pathlib import Path
from typing import Collection

from app import database
from app.services import documents
from app.services.image_jobs import ImageJobs
from app.services.workflow import engine, model_runtime, ownership, project_imports, remote
from app.services.workflow.activity import public_text
from app.services.workflow.task_metrics import manual_project_metrics, pipeline_metrics, run_metrics

_RECORD_ID = re.compile(r"[a-z0-9_-]{1,128}")
_WAITING = {"queued", "running", "routing", "acquiring_source", "prepared"}


class TaskIdConflict(ValueError):
    """回执标识对应多个项目时，调用方需要补充项目 ID。"""


def _lookup_file(path: Path) -> dict | None:
    try:
        return documents.read(path)
    except FileNotFoundError:
        # 工作台可同时删除项目，已消失的快照按不存在处理。
        return None


def _project_for_pipeline(task_id: str, allowed: Collection[str]) -> dict | None:
    """项目 ID 可直接定位。计划 ID 在项目状态中，匹配时只读已授权范围内的记录。"""
    path = engine.STORE / "projects"
    if "*" in allowed or task_id in allowed:
        project = _lookup_file(path / f"{task_id}.json")
        if project is not None:
            return project
    return documents.find_pipeline(path, task_id, None if "*" in allowed else set(allowed))


def _text(value) -> str | None:
    """仅返回面向用户的文本，沿用模型模块的凭据脱敏和长度限制。"""
    return model_runtime.safe_error(ValueError(value)) if isinstance(value, str) and value.strip() else None


def _assistant_text(run: dict) -> str | None:
    if "_latest_text" in run:
        return _text(run["_latest_text"])
    for event in reversed(run.get("events") or []):
        data = event.get("data") or {}
        if event["type"] == "graph_update":
            message = data.get("message")
            content = message.get("content") if isinstance(message, dict) and message.get("type") == "ai" else None
        elif event["type"] == "model_completed":
            content = data.get("content")
        else:
            continue
        if text := _text(public_text(content)):
            return text
    return None


def _artifact(run: dict, item: dict, download_base: str | None) -> dict:
    if download_base:
        result = remote.artifact_view(run["id"], item, download_base)
    else:
        result = {key: item[key] for key in ("id", "name", "kind", "size", "sha256", "preview") if key in item}
        result["download_url"] = f"/api/workflow/artifacts/{run['id']}/{item['id']}"
    return {**result, "run_id": run["id"], "stage": run["stage"]}


def _output(runs: list[dict], download_base: str | None, limit: int) -> dict:
    """先看当前阶段，再找较早的正式输出，阶段交接时仍保留已归档产物。"""
    result = {"text": None, "summary": None, "run_id": None, "artifacts": [], "artifact_count": 0,
              "latest_event": None}
    for run in runs:
        if result["run_id"] is None:
            text, summary = _assistant_text(run), _text(run.get("summary"))
            if text or summary:
                result.update(text=text, summary=summary, run_id=run["id"])
        artifacts = run.get("artifacts") or []
        result["artifact_count"] += len(artifacts)
        remaining = limit - len(result["artifacts"])
        if remaining:
            result["artifacts"].extend(_artifact(run, item, download_base) for item in reversed(artifacts[-remaining:]))
    return result


def _event_fields(run: dict | None, after_event: int | None, limit: int,
                  latest: dict | None = None) -> tuple[dict, dict | None]:
    history = (run or {}).get("events") or []
    if run and "_event_cursor" in run:
        cursor = after_event if after_event is not None else (history[0]["seq"] - 1 if history else 0)
        events = remote.event_page(run, cursor, limit)
        events["event_cursor"] = run["_event_cursor"]
        recent = remote.event_page({"events": [latest]}, latest["seq"] - 1, 1)["events"][0] if latest else None
        return events, recent
    last = history[-1]["seq"] if history else 0
    if not history:
        return {"events": [], "event_cursor": last, "next_event_cursor": 0, "has_more_events": False}, None
    if after_event is None:
        after_event = history[-limit - 1]["seq"] if len(history) > limit else 0
    page = remote.event_page(run, after_event, limit)
    recent = page["events"][-1] if page["events"] and page["events"][-1]["seq"] == last else None
    if recent is None:
        recent = remote.event_page(run, last - 1, 1)["events"][0]
    return {**page, "event_cursor": last}, recent


def _run_result(run_id: str, allowed: Collection[str], download_base: str | None, limit: int,
                after_event: int | None) -> dict:
    """先按发现索引鉴权，从同一读事务取状态、窗口和最新事件，轮询不会打开整份历史。"""
    if not _RECORD_ID.fullmatch(run_id):
        raise FileNotFoundError("任务不存在")
    run, latest = remote.require_run_page(run_id, allowed, after_event, limit)
    result = remote.run_view(run, include_details=False, live_activity=True)
    result.pop("id")
    events, latest_event = _event_fields(run, after_event, limit, latest)
    output = _output([run], download_base, limit)
    output["latest_event"] = latest_event
    return {**result, **events, "kind": "run", "run_id": run["id"], "metrics": run_metrics(run, time.time()),
            "output": output}


def _pipeline_result(project: dict, download_base: str | None, limit: int, after_event: int | None) -> dict:
    plan = project.get("pipeline")
    stages = [{key: step.get(key) for key in ("id", "label", "status", "run_id")}
              for step in project.get("stages", [])]
    stage_ids = {step["run_id"] for step in stages if step["run_id"]}
    run_id = ownership.current_run_id(project)
    # 历史手动项目没有计划记录，使用各正式阶段中最新的运行。
    candidates = ({run_id} if run_id else set()) if plan else stage_ids
    latest = None
    if not database.offline_test_mode():
        from app.services.workflow import run_postgres

        try:
            runs, current, latest = run_postgres.task_snapshot(
                project["id"], stage_ids, candidates, planned=bool(plan), after=after_event, limit=limit)
        except database.DATABASE_ERRORS as error:
            raise OSError("运行记录暂不可用，请稍后重试") from error
    else:
        runs = [item for item in engine.project_runs(project["id"]) if item.get("execution_mode") != "standalone"]
        current = next((item for item in runs if item["id"] in candidates), None)
    # 输出归集只取各阶段当前产物。执行统计另保留已失败的重试及其消耗。
    current_id = current["id"] if current else None
    output_runs = [item for item in runs if item["id"] in stage_ids and item["id"] != current_id]
    if current:
        output_runs.insert(0, current)
    active = remote.run_view(current, include_details=False, live_activity=True) if current else {}
    state = plan or active
    status = state.get("status") or "draft"
    if not plan and status == "completed" and any(step["status"] != "completed" for step in stages):
        status = "pending"
    output = _output(output_runs, download_base, limit)
    events, output["latest_event"] = _event_fields(current, after_event, limit, latest)
    if publication := project.get("publication"):
        output["publication_url"] = publication.get("url")
    now = time.time()
    updated = max((stamp for stamp in ((plan or {}).get("updated_at"), active.get("updated_at"),
                                      project.get("created_at")) if stamp), default=None)
    return {**events, "kind": "pipeline", "status": status, "project_id": project["id"],
            "pipeline_id": plan.get("id") if plan else None, "run_id": current["id"] if current else run_id,
            "stage": (plan or {}).get("current_stage") or active.get("stage"), "stages": stages,
            "attempt": state.get("attempt", 1), "activity": active.get("activity"),
            **{key: active[key] for key in ("verification", "baseline_mode", "milestones", "milestone_progress",
                                              "delivery_state", "acceptance") if key in active},
            "progress": 100 if status == "completed" else None,
            "requires_input": status == "awaiting_input", "interrupts": active.get("interrupts", []),
            "poll_after_seconds": 3 if status in _WAITING else None,
            "created_at": (plan or {}).get("approved_at") or project.get("created_at"),
            "updated_at": updated,
            "error": _text(state.get("error")), "output": output,
            "metrics": pipeline_metrics(project, runs, now) if plan else manual_project_metrics(runs, now)}


def _receipt_result(kind: str, record: dict, artifacts: list[dict], limit: int) -> dict:
    """作业和等待接入的提交没有工作流事件，仍使用一致的状态及产物字段。"""
    status = record["status"]
    result = {key: record.get(key) for key in ("project_id", "created_at", "updated_at")}
    result.update(kind=kind, status=status, run_id=None, metrics=None, error=_text(record.get("error")),
                  poll_after_seconds=3 if status in _WAITING else None,
                  output={"text": _text(record.get("message")), "summary": None, "run_id": None, "latest_event": None,
                          "artifacts": artifacts[:limit], "artifact_count": len(artifacts)})
    return result


def _image_result(record: dict, download_base: str, limit: int) -> dict:
    artifacts = []
    if record["status"] == "completed":
        artifacts.append({"id": record["id"], "name": f"{record['id']}.png", "kind": "image", "size": record.get("bytes"),
                          "width": record.get("width"), "height": record.get("height"), "sha256": record.get("sha256"),
                          "download_url": f"{download_base.rstrip('/')}/image-jobs/{record['id']}/image"})
    return _receipt_result("image", record, artifacts, limit)


def _writeback_result(task_id: str, allowed: Collection[str], project_id: str | None,
                      download_base: str | None, limit: int) -> dict | None:
    from app.services.workflow.writeback_store import ARTIFACTS

    base = engine.STORE / "unity-writebacks"
    if project_id:
        projects = [project_id]
    elif "*" in allowed:
        projects = {path.parents[1].name for path in documents.paths(base, "*/*/receipt.json")}
    else:
        projects = allowed
    matches = []
    for item in projects:
        if _RECORD_ID.fullmatch(item) and ("*" in allowed or item in allowed):
            record = _lookup_file(base / item / task_id / "receipt.json")
            if record and record.get("project_id") == item:
                remote.require_project(item, allowed)
                matches.append(record)
    if len(matches) > 1:
        raise TaskIdConflict("同一回执标识对应多个项目，请提供 project_id")
    if not matches:
        return None
    record = matches[0]
    artifacts = []
    if record["status"] == "applied":
        for name in ARTIFACTS:
            if name not in (record.get("artifacts") or []):
                continue
            result = {"id": name, "name": name, "sha256": (record.get("artifact_sha256") or {}).get(name)}
            if download_base:
                result["download_url"] = f"{download_base.rstrip('/')}/unity-writebacks/{record['project_id']}/{task_id}/{name}"
            artifacts.append(result)
    return _receipt_result("writeback", {**record, "updated_at": record.get("applied_at") or record.get("created_at")}, artifacts, limit)


def resolved_h5_task(record: dict, allowed: Collection[str], download_base: str | None,
                     limit: int, after_event: int | None) -> dict:
    """复用正式查询的权限、进度、事件和产物，禁止回执里的旧状态覆盖真实状态。"""
    task_id = record["resolved_task_id"]
    if record["resolved_kind"] == "run":
        result = _run_result(task_id, allowed, download_base, limit, after_event)
    else:
        project = _project_for_pipeline(task_id, allowed)
        if not project:
            raise FileNotFoundError("任务不存在")
        result = _pipeline_result(project, download_base, limit, after_event)
    labels = {"completed": "已完成", "running": "执行中", "queued": "排队中", "failed": "执行失败",
              "awaiting_input": "等待输入", "interrupted": "已中断", "cancelled": "已取消",
              "awaiting_confirmation": "等待确认", "pending": "待执行", "draft": "草稿"}
    return {**result, "source_url": record["source_url"], "status_url": f"/api/tasks/{task_id}",
            "status_label": labels.get(result["status"], result["status"])}


def query_task(task_id: str, *, kind: str | None, allowed: Collection[str], scope: str,
               download_base: str | None, image_jobs: ImageJobs | None, image_owner: str | None, can_create_projects: bool,
               project_id: str | None, limit: int, after_event: int | None) -> dict:
    """使用任务记录、计划、独立作业和提交回执，查询本身不启动或恢复执行。"""
    if kind in {None, "h5"} and re.fullmatch(r"h5_[0-9a-f]{32}", task_id):
        from app.services.workflow.h5_prepare import get_preparation

        record = get_preparation(task_id, scope, allowed)
        if resolved := record.get("resolved_task_id"):
            result = resolved_h5_task(record, allowed, download_base, limit, after_event)
            return {**result, "resolved_task_id": resolved}
        return {**_receipt_result("h5", record, [], limit), **record}
    if kind in {"source", "routing"}:
        from app.services.workflow.submission_status import lookup_submission

        receipt = lookup_submission(task_id, kind, scope)
        project = remote.require_project(receipt["project_id"], allowed) if receipt.get("project_id") else None
        if receipt["status"] == "submitted" and receipt.get("run_id"):
            result = _run_result(receipt["run_id"], allowed, download_base, limit, after_event)
        elif receipt["status"] == "submitted" and project:
            if kind == "source" and not project.get("pipeline"):
                # 仅导入原包的请求完成于项目落盘，没有待运行的流水线。
                result = _receipt_result(kind, {**receipt, "status": "completed", "message": "已取得原游戏工程"}, [], limit)
            else:
                result = _pipeline_result(project, download_base, limit, after_event)
        else:
            result = _receipt_result(kind, receipt, [], limit)
        # 仅按已验证的原申请身份补充源包回执，不能用共享项目权限推导上传权限。
        if kind == "source" and (not download_base or can_create_projects):
            if not project or (project.get("submission") or {}).get("scope") == scope:
                result.update(project_imports.recovery_packages(project or receipt, download_base))
                # 同身份查询等待中的建项任务时，返回与 create_project 一致的来源诊断和补件标识。
                if not project:
                    result.update({key: receipt[key] for key in ("source_check", "source_upload") if key in receipt})
        return {**result, "request_id": task_id}
    if _RECORD_ID.fullmatch(task_id):
        if kind in {None, "run"}:
            try:
                return _run_result(task_id, allowed, download_base, limit, after_event)
            except FileNotFoundError:
                pass
        if kind in {None, "pipeline"} and (project := _project_for_pipeline(task_id, allowed)):
            return _pipeline_result(project, download_base, limit, after_event)
        if kind in {None, "image"} and image_jobs and image_owner and download_base:
            try:
                image = image_jobs.get(task_id, image_owner)
            except FileNotFoundError:
                pass
            else:
                if image["project_id"]:
                    remote.require_project(image["project_id"], allowed)
                elif not can_create_projects:
                    raise PermissionError("无权访问该图片作业")
                return _image_result(image, download_base, limit)
        if kind in {None, "writeback"} and (result := _writeback_result(task_id, allowed, project_id, download_base, limit)):
            return result
    raise FileNotFoundError("任务不存在")
