"""提交去重：把请求身份随业务记录保存，避免额外索引与记录不一致。"""

import hashlib
import json
import re
from pathlib import Path

from app.services import documents
from app.services.game_deletion_receipts import pending_run_ids


def describe_submission(request_id: str | None, scope: str, payload: dict) -> dict | None:
    """同一调用方的同一请求只能对应同一组参数；旧调用不传标识时保持原行为。"""
    if request_id is None:
        return None
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id):
        raise ValueError("request_id 须为 1 至 128 位字母、数字或 _ . : -")
    encoded = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return {"request_id": request_id, "scope": scope, "sha256": hashlib.sha256(encoded.encode()).hexdigest()}


def find_request_record(directory: Path, scope: str, request_id: str, *, project_id: str | None = None) -> dict | None:
    """按调用方和请求标识找回持久记录；同一目录中其他运行的完整事件无需反序列化。"""
    if directory.name == "runs":
        from app.services.workflow import run_store

        return run_store.find_identity(directory, scope, request_id, project_id=project_id)
    if directory.name != "projects":
        raise ValueError("提交记录类型无效")
    return documents.find_project_request(directory.parent, scope, request_id)


def find_submission(directory: Path, submission: dict | None) -> dict | None:
    """在引擎锁内核对请求摘要；重启后重试仍返回原记录，不重新调度任务。"""
    if submission is None:
        return None
    record = find_request_record(directory, submission["scope"], submission["request_id"])
    if record is not None and record["submission"].get("sha256") != submission["sha256"]:
        raise ValueError("request_id 已用于不同参数；请为新请求生成新的标识")
    return record


def find_answer_run_id(store: Path, submission: dict | None) -> str | None:
    """按调用方查持久答复记录；跨运行复用同一标识也必须拒绝改参数。"""
    if submission is None:
        return None
    from app.services.workflow import run_store

    deleting = pending_run_ids(store)
    for run_id, receipts in run_store.answer_receipts(store / "runs", submission["request_id"], deleting):
        for previous in receipts:
            if (previous.get("scope"), previous.get("request_id")) != (submission["scope"], submission["request_id"]):
                continue
            if previous.get("sha256") != submission["sha256"]:
                raise ValueError("request_id 已用于不同参数；请为新答复生成新的标识")
            return run_id
    return None
