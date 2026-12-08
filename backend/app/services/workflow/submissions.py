"""提交去重：把请求身份随业务记录保存，避免额外索引与记录不一致。"""

import hashlib
import json
import re
from pathlib import Path


def describe_submission(request_id: str | None, scope: str, payload: dict) -> dict | None:
    """同一调用方的同一请求只能对应同一组参数；旧调用不传标识时保持原行为。"""
    if request_id is None:
        return None
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id):
        raise ValueError("request_id 须为 1 至 128 位字母、数字或 _ . : -")
    encoded = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return {"request_id": request_id, "scope": scope, "sha256": hashlib.sha256(encoded.encode()).hexdigest()}


def find_request_record(directory: Path, scope: str, request_id: str) -> dict | None:
    """按调用方和请求标识找回持久记录；同一目录中其他运行的完整事件无需反序列化。"""
    # 引擎保存的是 JSON；请求标识限定为 ASCII 字母、数字及少量标点。
    encoded_id = json.dumps(request_id).encode("ascii")
    for path in directory.glob("*.json"):
        try:
            raw = path.read_bytes()
        except FileNotFoundError:
            # 自然语言预查可与用户正常删除其他项目并发，已移除的记录跳过。
            continue
        if encoded_id not in raw:
            continue
        record = json.loads(raw)
        previous = record.get("submission") or {}
        if (previous.get("scope"), previous.get("request_id")) == (scope, request_id):
            return record
    return None


def find_submission(directory: Path, submission: dict | None) -> dict | None:
    """在引擎锁内核对请求摘要；重启后重试仍返回原记录，不重新调度任务。"""
    if submission is None:
        return None
    record = find_request_record(directory, submission["scope"], submission["request_id"])
    if record is not None and record["submission"].get("sha256") != submission["sha256"]:
        raise ValueError("request_id 已用于不同参数；请为新请求生成新的标识")
    return record
