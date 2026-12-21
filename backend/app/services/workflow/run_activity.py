"""从持久事件还原当前操作与耗时，网页和 MCP 使用同一口径。"""

import re
from datetime import datetime, timezone


IMAGE_REQUEST_METRICS = ("inline_image_count", "inline_image_base64_bytes")
BUDGET_FIELDS = ("segment", "max_segments", "step_limit", "segment_start_step", "remaining_steps")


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
    if error_type == "graphstalled":
        return "graph_stalled"
    if error_type in {"graphrecursionerror", "graphbudgetexceeded"} or "recursion limit" in message:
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
    if kind in {"graph_segment_started", "graph_budget_warning", "graph_budget_stopped"}:
        keys = (*BUDGET_FIELDS, "idle_seconds", "known_tokens")
        return {key: data[key] for key in keys if type(data.get(key)) is int and data[key] >= 0}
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


class MemoryCalls:
    """旧运行读取整份 JSON 时，保留原有的内存调用配对与并发顺序。"""

    def __init__(self):
        self.pending = {}
        self.finished = set()

    def clear(self):
        self.pending.clear()

    def put(self, kind, key, operation):
        if kind == "tool":
            if key not in self.finished:
                self.pending.setdefault((kind, key), operation)
        else:
            self.pending[kind, key] = operation

    def pop(self, kind, key):
        return self.pending.pop((kind, key), None)

    def finish_tool(self, key):
        self.pop("tool", key)
        self.finished.add(key)

    def latest(self):
        return next(reversed(self.pending.values()), None)


def initial_activity(start):
    """摘要只包含当前尝试的操作，工具 ID 另由按键索引保存。"""
    return {"start": start, "last": start, "base": {"phase": "preparing", "started_at": start},
            "graph_messages": 0, "graph_step": None}


def apply_activity(state, calls, event, fields):
    """新旧存储共用逐事件转换；已失败的尝试保持终止现场至下一次恢复。"""
    kind, stamp, data = event["type"], event.get("time"), event.get("data") or {}
    if state.get("failure") or kind in {"game_published", "metadata_reconciled", "skill_published"}:
        return
    base = state["base"]
    state["last"] = stamp or state["last"]
    if kind == "phase_started":
        phase = data.get("phase")
        if phase in {"preparing", "final_verification", "archiving"}:
            calls.clear()
            state["model_failure"] = None
            state["base"] = {"phase": phase, "started_at": stamp}
    elif kind in {"queued", "resumed", "human_input_answered", "human_input_requested"}:
        calls.clear()
        state["base"] = {"phase": "awaiting_input" if kind == "human_input_requested" else "queued", "started_at": stamp}
    elif kind == "runtime_checked" and base["phase"] == "queued":
        state["base"] = {"phase": "preparing", "started_at": stamp}
    elif kind == "graph_segment_started":
        # 新里程碑会创建独立线程；自动续段则从同一线程的检查点继续计数。
        budget = {key: data[key] for key in BUDGET_FIELDS if type(data.get(key)) is int}
        state["budget"] = budget
        # 人工回答后同段继续，剩余额度已扣除提问前实际走过的图步。
        limit = budget.get("step_limit", 0)
        used = max(0, limit - budget.get("remaining_steps", limit))
        state["graph_step"] = (budget.get("segment_start_step", 0) + used) or None
        state["base"] = {"phase": "agent", "started_at": stamp}
    elif kind in {"graph_budget_warning", "graph_budget_stopped"} and state.get("budget"):
        if type(data.get("remaining_steps")) is int:
            state["budget"]["remaining_steps"] = data["remaining_steps"]
    elif kind == "model_started":
        state["model_failure"] = None
        state["base"] = {"phase": "agent", "started_at": stamp}
        op = {"phase": "model_inference", "started_at": stamp, **fields}
        if "graph_step" in op:
            # 旧任务偶尔含通用子 Agent 的局部图步，不能用子图的第 2 步覆盖主图第 254 步。
            state["graph_step"] = max(state["graph_step"] or 0, op["graph_step"])
            budget = state.get("budget") or {}
            if "segment_start_step" in budget and "step_limit" in budget:
                used = max(0, state["graph_step"] - budget["segment_start_step"])
                budget["remaining_steps"] = max(0, budget["step_limit"] - used)
        calls.put("model", data.get("call_id"), op)
    elif kind in {"model_completed", "model_error"}:
        op = calls.pop("model", data.get("call_id")) or {"phase": "model_inference", "started_at": None}
        if kind == "model_error":
            state["model_failure"] = {**op, **fields}
            if "elapsed_seconds" not in state["model_failure"]:
                state["model_failure"]["elapsed_seconds"] = _elapsed(op.get("started_at"), stamp)
        else:
            state["model_failure"] = None
            state["base"] = {"phase": "agent", "started_at": stamp}
    elif kind == "graph_update":
        state["graph_messages"] += 1
        if base["phase"] in {"queued", "preparing"}:
            state["base"] = {"phase": "agent", "started_at": stamp}
        message = data.get("message") or {}
        if not isinstance(message, dict):
            message = {}
        if message.get("type") == "ai":
            for call in message.get("tool_calls") or []:
                if (isinstance(call, dict) and isinstance(call.get("id"), str)
                        and isinstance(call.get("name"), str)):
                    calls.put("tool", call["id"], {"phase": "tool", "started_at": stamp,
                                       "call_id": call["id"][:160], "tool": call["name"][:160]})
        elif message.get("type") == "tool":
            call_id = message.get("tool_call_id")
            if isinstance(call_id, str):
                calls.finish_tool(call_id)
    elif kind == "tool_error":
        calls.pop("tool", data.get("call_id"))
    elif kind == "tool_started":
        # 图更新会一次登记整批待执行工具。以拿锁时间替换队列中的同一项，保留其余调用的配对。
        call_id, tool = data.get("call_id"), data.get("tool")
        if isinstance(call_id, str) and isinstance(tool, str):
            calls.pop("tool", call_id)
            calls.put("tool", call_id, {"phase": "tool", "started_at": stamp,
                                        "call_id": call_id[:160], "tool": tool[:160]})
    elif kind == "validation_started":
        calls.put("validation", data.get("command"), {"phase": "validation", "started_at": stamp, **fields})
    elif kind == "validation_completed":
        calls.pop("validation", data.get("command"))
    elif kind == "failed":
        # 工具错误可能被模型修正；只用造成此次终止的模型异常或当时正在执行的操作。
        op = state.get("model_failure") or (calls.latest() or base)
        reason = op.get("error_kind") or _failure_kind(op["phase"], data)
        if reason in {"graph_limit", "graph_stalled"}:
            # 到达上限时模型可能刚发出工具请求，不能把整轮图步耗尽归咎于该工具。
            op = {"phase": "agent", "started_at": state["start"]}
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
        state["failure"] = failure


def run_activity(run: dict, *, now: str | None = None) -> dict:
    """新封面直接计算耗时，历史全量读取使用相同的事件转换和终态规则。"""
    status = run.get("status")
    if (state := run.get("_activity_state")) is None:
        events = run.get("events") or []
        start = next((i for i in range(len(events) - 1, -1, -1) if events[i]["type"] == "resumed"), 0)
        attempt = events[start].get("time") if events and events[start]["type"] == "resumed" else run.get("created_at")
        state = initial_activity(attempt)
        calls = MemoryCalls()
        for i in range(start, len(events)):
            event = events[i]
            fields = diagnostic_fields(events, i) if event["type"] in {"model_started", "model_error", "validation_started"} else {}
            apply_activity(state, calls, event, fields)
            if state.get("failure"):
                break
        pending_op = calls.latest()
    else:
        pending_op = state.get("latest_op")
    failure, last_activity = state.get("failure"), state["last"]
    graph_messages, graph_step = state["graph_messages"], state["graph_step"]
    op = failure or pending_op or state["base"]
    if status in {"queued", "awaiting_input", "awaiting_confirmation", "completed", "cancelled", "interrupted"}:
        op = {"phase": status, "started_at": op["started_at"] if op["phase"] == status else last_activity}
    if status == "failed" and not failure:
        op = {**op, "error_kind": _failure_kind(op["phase"], {"error": run.get("error")})}
    active = status in {"running", "queued"}
    end = (now or datetime.now(timezone.utc).isoformat()) if active else last_activity
    return {**op, **state.get("budget", {}), "active": active, "last_activity_at": last_activity,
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
