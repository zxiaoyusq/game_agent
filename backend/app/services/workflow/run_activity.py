"""从持久事件还原当前操作与耗时，网页和 MCP 使用同一口径。"""

import re
from datetime import datetime, timezone


IMAGE_REQUEST_METRICS = ("inline_image_count", "inline_image_base64_bytes")


def valid_upstream_request_id(value) -> bool:
    """只接受可转给网关排查的短标识，拒绝响应头中的自由文本。"""
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9_.:-]{1,128}", value) is not None


def _elapsed(start: str | None, end: str | None) -> float | None:
    """历史记录可能缺时间；仅返回能由两个时间戳证明的耗时。"""
    if not start or not end:
        return None
    try:
        seconds = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds()
    except (TypeError, ValueError):
        return None
    return round(max(0.0, seconds), 2)


def _failure_kind(phase: str, data: dict) -> str:
    """按错误发生处分类；旧运行缺异常类型时使用当时记录的错误描述。"""
    error_type = str(data.get("error_type", "")).lower()
    message = str(data.get("error", "")).lower()
    if error_type == "graphrecursionerror" or "recursion limit" in message:
        return "graph_limit"
    causes = data.get("error_cause_types")
    cause_timeout = isinstance(causes, list) and any(isinstance(name, str) and "timeout" in name.lower() for name in causes)
    timeout = "timeout" in error_type or cause_timeout or "timed out" in message or "超时" in message
    category = {"model_inference": "model", "tool": "tool", "validation": "validation",
                "final_verification": "validation", "archiving": "archive"}.get(phase, "execution")
    return f"{category}_timeout" if timeout else f"{category}_error"


def diagnostic_fields(events: list, index: int) -> dict:
    """只投影诊断字段；旧模型事件按同一轮次、调用 ID 与起止时间补出耗时。"""
    event = events[index]
    kind, data = event["type"], event.get("data") or {}
    if kind == "visual_context_compacted":
        # 只向调用者展示请求投影的数字，原图、路径、工作区和检查点内容保持私有。
        keys = ("before_bytes", "after_bytes", "full_images", "preview_images", "referenced_images",
                "budget_bytes", "retry_graph_step", "full_resolution_preview_images", "reduced_batch_uploads")
        return {key: data[key] for key in keys if type(data.get(key)) is int and data[key] >= 0}
    fields = {}
    for key in ("model", "provider", "call_id", "tool", "command", "error_type", "phase"):
        if isinstance(data.get(key), str):
            fields[key] = data[key][:160]
    for key in ("messages", "graph_step", "exit_code", "elapsed_seconds"):
        if type(data.get(key)) in (int, float):
            fields[key] = data[key]
    for key in IMAGE_REQUEST_METRICS:
        if type(data.get(key)) is int and data[key] >= 0:
            fields[key] = data[key]
    pair_fields = ("messages", *IMAGE_REQUEST_METRICS)
    if kind in {"model_completed", "model_error"} and any(key not in fields for key in ("elapsed_seconds", *pair_fields)):
        for previous_index in range(index - 1, -1, -1):
            previous = events[previous_index]
            if previous["type"] in {"resumed", "human_input_answered"}:
                break
            prior = previous.get("data") or {}
            if prior.get("call_id") != data.get("call_id"):
                continue
            if previous["type"] in {"model_completed", "model_error"}:
                break
            if previous["type"] == "model_started":
                seconds = _elapsed(previous.get("time"), event.get("time"))
                if seconds is not None:
                    fields.setdefault("elapsed_seconds", seconds)
                for key in ("graph_step", *pair_fields):
                    if type(prior.get(key)) is int and prior[key] >= 0:
                        fields.setdefault(key, prior[key])
                break
    if kind == "model_error":
        fields["error_kind"] = _failure_kind("model_inference", data)
        if type(data.get("http_status")) is int and 100 <= data["http_status"] <= 599:
            fields["http_status"] = data["http_status"]
        if valid_upstream_request_id(data.get("upstream_request_id")):
            fields["upstream_request_id"] = data["upstream_request_id"]
        if isinstance(data.get("error_cause_types"), list):
            fields["error_cause_types"] = [name for name in data["error_cause_types"][:8]
                                           if isinstance(name, str) and len(name) <= 160
                                           and all(part.isidentifier() for part in name.split("."))]
    elif kind == "tool_error":
        fields["error_kind"] = _failure_kind("tool", data)
    elif kind == "validation_completed" and type(data.get("exit_code")) is int and data["exit_code"] != 0:
        fields["error_kind"] = "validation_error"
    return fields


def run_activity(run: dict, *, now: str | None = None) -> dict:
    """在查询时计算耗时。并发工具按真实调用 ID 配对，恢复后只展示本次尝试。"""
    status = run.get("status")
    events = run.get("events") or []
    # 历史事件不一定带 attempt，恢复事件是新尝试的持久分界线。
    start = next((i for i in range(len(events) - 1, -1, -1) if events[i]["type"] == "resumed"), 0)
    attempt_start = events[start].get("time") if events and events[start]["type"] == "resumed" else run.get("created_at")
    base = {"phase": "preparing", "started_at": attempt_start}
    pending = {}
    finished_tools = set()
    failure = None
    model_failure = None
    graph_messages = 0
    graph_step = None
    last_activity = attempt_start

    for i in range(start, len(events)):
        event = events[i]
        kind, stamp, data = event["type"], event.get("time"), event.get("data") or {}
        if kind in {"game_published", "metadata_reconciled", "skill_published"}:
            continue
        last_activity = stamp or last_activity
        if kind == "phase_started":
            phase = data.get("phase")
            if phase in {"preparing", "final_verification", "archiving"}:
                pending.clear()
                model_failure = None
                base = {"phase": phase, "started_at": stamp}
        elif kind in {"queued", "resumed", "human_input_answered", "human_input_requested"}:
            pending.clear()
            base = {"phase": "awaiting_input" if kind == "human_input_requested" else "queued", "started_at": stamp}
        elif kind == "runtime_checked" and base["phase"] == "queued":
            base = {"phase": "preparing", "started_at": stamp}
        elif kind == "model_started":
            model_failure = None
            base = {"phase": "agent", "started_at": stamp}
            op = {"phase": "model_inference", "started_at": stamp, **diagnostic_fields(events, i)}
            if "graph_step" in op:
                graph_step = op["graph_step"]
            pending[("model", data.get("call_id"))] = op
        elif kind in {"model_completed", "model_error"}:
            op = pending.pop(("model", data.get("call_id")), {"phase": "model_inference", "started_at": None})
            if kind == "model_error":
                model_failure = {**op, **diagnostic_fields(events, i)}
            else:
                model_failure = None
                base = {"phase": "agent", "started_at": stamp}
        elif kind == "graph_update":
            graph_messages += 1
            if base["phase"] in {"queued", "preparing"}:
                base = {"phase": "agent", "started_at": stamp}
            message = data.get("message") or {}
            if not isinstance(message, dict):
                continue
            if message.get("type") == "ai":
                for call in message.get("tool_calls") or []:
                    if (isinstance(call, dict) and isinstance(call.get("id"), str)
                            and isinstance(call.get("name"), str) and call["id"] not in finished_tools):
                        pending.setdefault(("tool", call["id"]), {"phase": "tool", "started_at": stamp,
                                           "call_id": call["id"][:160], "tool": call["name"][:160]})
            elif message.get("type") == "tool":
                call_id = message.get("tool_call_id")
                if isinstance(call_id, str):
                    pending.pop(("tool", call_id), None)
                    finished_tools.add(call_id)
        elif kind == "tool_error":
            pending.pop(("tool", data.get("call_id")), None)
        elif kind == "validation_started":
            pending[("validation", data.get("command"))] = {"phase": "validation", "started_at": stamp,
                                                           **diagnostic_fields(events, i)}
        elif kind == "validation_completed":
            pending.pop(("validation", data.get("command")), None)
        elif kind == "failed":
            # 工具错误可能被模型修正；只用造成此次终止的模型异常或当时正在执行的操作。
            op = model_failure or next(reversed(pending.values()), base)
            reason = op.get("error_kind") or _failure_kind(op["phase"], data)
            if reason == "graph_limit":
                # 到达上限时模型可能刚发出工具请求，不能把整轮图步耗尽归咎于该工具。
                op = {"phase": "agent", "started_at": attempt_start}
            elif str(data.get("error", "")).startswith(("构建或测试后源码/资源已变更", "当前恢复尝试必须重新完成真实构建和测试",
                                                        "本次原包试玩缺少成功的桌面和手机浏览器检查")):
                # 旧门禁没有起始事件，可识别验收失败，但不能用上一模型调用的起点拼出验收耗时。
                if op["phase"] not in {"validation", "final_verification"}:
                    op = {"phase": "final_verification", "started_at": None}
                reason = "validation_error"
            failure = {**op, "error_kind": reason}
            if isinstance(data.get("error_type"), str):
                failure.setdefault("error_type", data["error_type"][:160])
            if "elapsed_seconds" not in failure:
                failure["elapsed_seconds"] = _elapsed(op["started_at"], stamp)
            break

    op = failure or next(reversed(pending.values()), base)
    if status in {"queued", "awaiting_input", "awaiting_confirmation", "completed", "cancelled", "interrupted"}:
        op = {"phase": status, "started_at": op["started_at"] if op["phase"] == status else last_activity}
    if status == "failed" and not failure:
        op = {**op, "error_kind": _failure_kind(op["phase"], {"error": run.get("error")})}
    active = status in {"running", "queued"}
    end = (now or datetime.now(timezone.utc).isoformat()) if active else last_activity
    return {**op, "active": active, "last_activity_at": last_activity,
            "elapsed_seconds": op.get("elapsed_seconds", _elapsed(op["started_at"], end)),
            "attempt": run.get("attempt", 1), "graph_messages": graph_messages, "graph_step": graph_step}


def activity_fields(run: dict, *, live: bool = True) -> dict:
    """轮询显示当前耗时；写操作的回执按快照时刻计算，重放同一快照仍返回相同结果。"""
    progress = {"queued": 0, "completed": 100, "awaiting_confirmation": 100}.get(run.get("status"))
    stamp = None
    if not live:
        events = run.get("events") or []
        stamp = run.get("updated_at") or (events[-1].get("time") if events else None) or run.get("created_at")
    return {"progress": progress, "activity": run_activity(run, now=stamp)}
