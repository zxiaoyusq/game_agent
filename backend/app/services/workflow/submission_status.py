"""保存分派或取包期间的查询状态，并在正式任务落盘后定位其 ID。"""

import asyncio
import logging
import re
from threading import Lock
from uuid import uuid4

from app.services import documents
from app.services.workflow import engine, model_runtime
from app.services.workflow.stages import STAGE_IDS
from app.services.workflow.submissions import find_request_record

logger = logging.getLogger(__name__)
_WORKER = uuid4().hex
_LOCK = Lock()
_ACTIVE_STATUS = {"routing": "routing", "source": "acquiring_source"}
_RESOLVED_STATUS = {"submitted", "needs_clarification", "requires_pipeline", "routing_failed"}
_PUBLIC_FIELDS = ("status", "project_id", "run_id", "message", "error", "created_at", "updated_at", "recovery",
                  "source_upload", "source_check")


def _read(key: documents.DocumentKey) -> dict | None:
    try:
        return documents.read(key)
    except FileNotFoundError:
        return None


def _save(kind: str, submission: dict, status: str, **fields) -> None:
    receipt = documents.receipt_key(engine.STORE, kind, submission["scope"], submission["request_id"])
    try:
        with _LOCK:
            previous = _read(receipt) or {}
            # 补源选择尚未占用请求；已删除项目也不能继续占用同一身份的查询回执。
            if previous.get("status") == "needs_source_selection" or (
                    (project_id := previous.get("project_id")) and
                    not documents.exists(documents.project_key(engine.STORE, project_id))):
                previous = {}
            if previous and previous["submission"]["sha256"] != submission["sha256"]:
                return
            # 幂等重放保留当前已经挂接的任务，查询不回退到重新分派的假象。
            if previous.get("status") in _RESOLVED_STATUS:
                return
            stamp = engine.now()
            record = {"submission": submission, "worker": _WORKER, "status": status,
                      "created_at": previous.get("created_at", stamp), "updated_at": stamp,
                      **{key: value for key, value in fields.items() if value is not None}}
            documents.write(receipt, record)
    except (OSError, ValueError):
        # 状态回执写入失败仍由已有的项目或运行收据保障执行、幂等和找回能力。
        logger.warning("无法保存%s提交的查询状态", "工程取得" if kind == "source" else "任务分派")


def start_submission(kind: str, submission: dict, project_id: str | None = None) -> None:
    """先保存受理状态，同步请求断开后仍可查询。"""
    _save(kind, submission, _ACTIVE_STATUS[kind], project_id=project_id)


def source_selection(submission: dict, message: str) -> None:
    """记录缺少明确来源的回执，允许用户补齐需求后继续使用该标识。"""
    _save("source", submission, "needs_source_selection", message=message)


def finish_submission(kind: str, submission: dict, task: asyncio.Task, project_id: str | None = None) -> None:
    """跟踪已有后台任务完成回调，不重复调度或保留一份完整回包。"""
    if task.cancelled():
        _save(kind, submission, "interrupted", project_id=project_id, message="提交处理已中断")
        return
    if error := task.exception():
        message = model_runtime.safe_error(error) if isinstance(error, (PermissionError, ValueError)) else "提交处理失败"
        _save(kind, submission, "failed", project_id=project_id, error=message)
        return
    result = task.result()
    if kind == "source" and result.get("id"):
        _save(kind, submission, "submitted", project_id=result["id"],
              run_id=(result.get("standalone_run") or {}).get("id"))
    elif kind == "routing" and result.get("started") and result.get("id"):
        _save(kind, submission, "submitted", project_id=project_id, run_id=result["id"])
    else:
        status = result["status"]
        # 关闭时后台取得循环可能仍返回排队状态，服务不会继续为这一请求重试。
        if status == _ACTIVE_STATUS[kind]:
            status = "interrupted"
        # 客户端可能在取包期间断开，等待补源时保留原包回执供同身份查询。
        waiting = kind == "source" and status == "awaiting_source"
        extra = {key: result.get(key) for key in ("recovery", "source_upload", "source_check")} if waiting else {}
        _save(kind, submission, status, project_id=project_id, message=result.get("message"), **extra)


def _run_for_request(project_id: str, scope: str, request_id: str) -> str | None:
    # 提交身份与项目归属已在发现索引中，无需读取本项目每次运行的所有工具日志。
    run = find_request_record(engine.STORE / "runs", scope, request_id, project_id=project_id)
    return run["id"] if run else None


def _legacy_source(scope: str, request_id: str) -> dict | None:
    project = find_request_record(engine.STORE / "projects", scope, request_id)
    if project:
        result = {"status": "submitted", "project_id": project["id"], "created_at": project.get("created_at")}
        if project.get("link_stage"):
            if run_id := _run_for_request(project["id"], "link-standalone", project["id"]):
                result["run_id"] = run_id
            else:
                result.update(status="interrupted", message="工程已取得，独立运行尚未启动")
        elif project.get("link_pipeline") and (project.get("pipeline") or {}).get("status") == "draft":
            result.update(status="interrupted", message="工程已取得，全流程尚未启动")
        return result
    pending = _read(documents.receipt_key(engine.STORE, "awaiting_sources", scope, request_id)) or {}
    submission = pending.get("submission") or {}
    if (submission.get("scope"), submission.get("request_id")) == (scope, request_id):
        result = {"status": "awaiting_source", "message": pending.get("capture_failure") or "等待可用的原游戏工程"}
        for key in ("recovery", "source_check", "source_upload"):
            if pending.get(key):
                result[key] = pending[key]
        return result
    return None


def _legacy_routing(scope: str, request_id: str) -> dict | None:
    # 旧任务没有独立回执，复用项目请求索引定位候选。
    for _, project in documents.request_candidates(engine.STORE / "projects", request_id):
        for operation in project.get("remote_operations", []):
            if (operation.get("scope"), operation.get("request_id"), operation.get("operation")) != (
                    scope, request_id, "start_standalone_task"):
                continue
            project_id = project["id"]
            if target := operation.get("revision_target"):
                # 增量提交沿用原运行的首次提交身份，按同一事务登记的续做目标定位。
                return {"status": "submitted", "project_id": project_id, "run_id": target["run_id"]}
            if run_id := _run_for_request(project_id, scope, request_id):
                return {"status": "submitted", "project_id": project_id, "run_id": run_id}
            route = operation["route"]
            if route["target"] in STAGE_IDS:
                return {"status": "interrupted", "project_id": project_id, "message": "已完成分派，运行尚未启动"}
            return {"status": route["target"], "project_id": project_id, "message": route.get("reason")}
    return None


def lookup_submission(request_id: str, kind: str, scope: str) -> dict:
    """已挂接的提交返回 submitted 和任务归属，其余返回提交自身的实时状态。"""
    if kind not in _ACTIVE_STATUS or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id):
        raise FileNotFoundError("任务不存在")
    record = _read(documents.receipt_key(engine.STORE, kind, scope, request_id))
    if record:
        submission = record.get("submission") or {}
        if (submission.get("scope"), submission.get("request_id")) != (scope, request_id):
            raise FileNotFoundError("任务不存在")
        if project_id := record.get("project_id"):
            engine.load("projects", project_id)
        status = record["status"]
        if kind == "source" and status == "needs_source_selection":
            # 网页补充链接后通过正常创建入口落盘，不依赖原回执再次写入。
            if resolved := _legacy_source(scope, request_id):
                return resolved
        if status == _ACTIVE_STATUS[kind]:
            # 提交已落盘、协程完成回调尚未执行时，连当前实例也应能返回正式任务。
            recovered = _legacy_source(scope, request_id) if kind == "source" else _legacy_routing(scope, request_id)
            if recovered and recovered["status"] in _RESOLVED_STATUS:
                return recovered
            # 同一进程还可能正在取得工程或等待派发，不能把中间状态提前判为中断。
            if record["worker"] != _WORKER:
                if recovered and recovered["status"] == "interrupted":
                    return recovered
                record.update(status="interrupted", message="服务重启，提交处理已中断")
        return {key: record[key] for key in _PUBLIC_FIELDS if key in record}
    legacy = _legacy_source(scope, request_id) if kind == "source" else _legacy_routing(scope, request_id)
    if legacy is None:
        raise FileNotFoundError("任务不存在")
    return legacy
