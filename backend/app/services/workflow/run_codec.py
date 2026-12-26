"""运行记录的字段、事件与归属规则。只转换传入的值，不读写数据库或文件。"""

import json
import re
from collections.abc import Iterator

from app.services.workflow.activity import public_text

# 摘要查询跳过冻结知识全文、工作区哈希和事件历史。计算出的字段不能写回正文。
HEADER_FIELDS = ("id", "project_id", "stage", "status", "created_at", "updated_at", "execution_mode",
                 "pipeline_id", "model", "provider", "attempt", "progress", "summary", "error", "last_error",
                 "artifacts", "interrupts", "autonomous", "active_spans", "skill_paths", "runtime_only",
                 "task_route", "checkpoint_store", "submission", "resumptions", "answer_submissions", "started_at", "ended_at",
                 "validation_policy", "validation_mode", "validation_summary", "h5_base", "package_policy",
                 "verification", "baseline_mode", "baseline_receipt", "milestones", "milestone_index",
                 "interpreter_reason", "source_import", "revision_count", "game_delivery", "delivery_check", "base_version",
                 "task_id", "visual_review", "asset_check", "image_budget", "image_attempts")
INTERNAL_FIELDS = frozenset({"run_store_version", "_latest_text", "usage_summary", "_activity_state", "legacy_timing"})
IDENTITY_FIELDS = ("id", "project_id", "submission")


def validate_run_id(run_id: str) -> str:
    """数据库键和离线索引沿用相同的标识规则，拒绝路径、后缀和空值。"""
    if not isinstance(run_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", run_id):
        raise ValueError("运行标识无效")
    return run_id


def encode(value: object) -> str:
    """沿用紧凑 JSON 和原字段顺序，确保迁移指纹、调用键和历史记录保持一致。"""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def encoded_fields(values: dict) -> Iterator[tuple[str, str]]:
    """只序列化持久字段，事件由追加流程单独写入。"""
    for name, value in values.items():
        if name != "events" and name not in INTERNAL_FIELDS:
            yield name, encode(value)


def check_identity_fields(previous: dict, value: dict, *, complete: bool = False) -> None:
    """归属及提交身份不可更改，允许在同一提交下修正摘要。"""
    for key in IDENTITY_FIELDS:
        if not complete and key not in value:
            continue
        old, new = previous.get(key), value.get(key)
        if key == "submission":
            if isinstance(old, dict):
                old = (old.get("scope"), old.get("request_id"))
            if isinstance(new, dict):
                new = (new.get("scope"), new.get("request_id"))
        if new != old:
            raise ValueError("不能更改运行标识、归属或提交身份")


def next_event(entry: dict, last: int) -> dict:
    """保留旧事件序号。为诊断补充单独复制数据，避免改写原始回执。"""
    seq = entry.get("seq", last + 1)
    if type(seq) is not int or seq <= last:
        raise ValueError("追加事件序号必须单调递增")
    return {**entry, "seq": seq, "data": dict(entry.get("data") or {})}


def event_row(entry: dict, item: dict, *, historical: bool) -> tuple[int, str, str | None]:
    """历史回执的原文与补充诊断分列保存，普通新事件直接保存完整数据。"""
    if historical and item["type"] in {"model_completed", "model_error"}:
        original_data = dict(entry.get("data") or {})
        original = {**entry, "seq": item["seq"], "data": original_data}
        extra = {key: value for key, value in item["data"].items() if key not in original_data}
        return item["seq"], encode(original), encode(extra) if extra else None
    return item["seq"], encode(item), None


def page_entry(row: tuple[str, str | None]) -> dict:
    """仅分页展示时合并补充诊断，完整历史回放仍使用原文。"""
    event = json.loads(row[0])
    if row[1]:
        event["data"].update(json.loads(row[1]))
    return event


def event_text(item: dict) -> str | None:
    """最新输出只取模型正文，排除工具输出、推理过程及图像字节。"""
    data = item["data"]
    message = data.get("message")
    if item.get("type") == "model_completed":
        content = data.get("content")
    elif item.get("type") == "graph_update" and isinstance(message, dict) and message.get("type") == "ai":
        content = message.get("content")
    else:
        return None
    latest = public_text(content)
    return latest if latest and latest.strip() else None
