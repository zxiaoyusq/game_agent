"""从持久事件还原当前操作与耗时，网页和 MCP 使用同一口径。"""

import hashlib
import re
from datetime import datetime, timezone

from app.services.workflow.context_metrics import CONTEXT_METRICS

IMAGE_REQUEST_METRICS = ("inline_image_count", "inline_image_base64_bytes")
BUDGET_FIELDS = ("segment", "max_segments", "step_limit", "segment_start_step", "remaining_steps")

FILE_WORK = {"file_written": "已写入文件", "image_generated": "已生成图片", "image_processed": "已处理图片",
             "reference_asset_copied": "已取材并保存", "unity_assets_exported": "已导出 Unity 资源"}
READ_WORK = {"reference_archive_read": "已读取参考包内文本", "reference_archive_listed": "已核对参考包目录",
             "reference_read": "已核对参考资料", "knowledge_read": "已读取项目知识", "skill_read": "已读取技能规范",
             "skill_resource_read": "已读取技能资料", "asset_batch_read": "已批量核对资源",
             "original_motion_inspected": "已核对原版动效", "original_motion_planned": "已核对动效方案",
             "art_preview_checked": "已验证美术预览"}
_WORK_LABELS = {**FILE_WORK, **READ_WORK, "validation_completed": "验证通过", "recovery_review_saved": "已保存验收报告",
                "milestone_submitted": "已提交版本交付证据", "skill_updated": "已更新技能规范"}
# 旧库只回看与进展有关的回执和边界，不加载模型、图节点或工具输出。
WORK_EVENTS = frozenset(_WORK_LABELS) | {"resumed", "human_input_answered", "milestone_started", "tool_error",
                                         "graph_budget_stopped", "interrupted", "failed"}
_VALIDATIONS = {"npm run build", "npm run test", "npm run check", "npm test", "node --test",
                "import:build", "import:test", "import:check", "import:focus", "import:runtime"}
_ACTIONS = {"queued": "排队中", "preparing": "正在准备运行环境", "agent": "正在执行任务",
            "model_inference": "正在进行模型推理", "validation": "正在验证", "final_verification": "正在核验交付",
            "archiving": "正在归档产物", "awaiting_input": "等待用户补充信息", "awaiting_confirmation": "等待验收",
            "interrupted": "已中断，等待恢复", "failed": "执行失败", "cancelled": "已取消", "completed": "已完成"}
_TOOL_ACTIONS = {"task": "执行子任务", "write_file": "写入文件", "edit_file": "编辑文件", "read_file": "读取文件",
                 "inspect_bundle": "定位压缩代码", "grep": "搜索工程文本",
                 "extract_reference_asset": "提取参考素材", "list_reference_archive": "查找参考素材",
                 "read_reference_archive": "读取参考文件", "read_reference": "读取参考资料",
                 "export_unity_web_assets": "导出 Unity 资源", "generate_art_image": "生成图片",
                 "process_art_image": "处理图片", "run_validation": "验证项目", "validate_imported_project": "验证原工程"}


def work_path(value) -> str | None:
    """只显示工程内普通相对路径，不截取私有目录的文件名，也不解码外部地址。"""
    if not isinstance(value, str) or not re.fullmatch(r"[\w./ ()+-]{1,240}", value):
        return None
    if any(not part or part.startswith(".") or part.lower() in {"mcp-inputs", "auth.json", "credentials.json"}
           for part in value.split("/")):
        return None
    return value


def validation_command(value) -> str | None:
    """自定义脚本可能带环境参数，不能把整条命令返回给远程调用者。"""
    if isinstance(value, str) and value in _VALIDATIONS:
        return value
    if isinstance(value, str) and re.fullmatch(r"node scripts/[\w./-]+\.[cm]?js", value) and work_path(value[5:]):
        return value
    return None


def graph_stalled(data: dict, message="") -> bool:
    """旧停止事件只有固定文案；不能仅凭耗时或游标没有变化断言空转。"""
    if data.get("error_type") == "GraphStalled" or data.get("error_kind") == "graph_stalled":
        return True
    text = data.get("error") or message
    return isinstance(text, str) and (text.startswith(("GraphStalled", "长时间无有效进展")) or "停止空转" in text
                                      or "重复操作且没有新增" in text or "没有新产出或有效验证" in text
                                      or "没有新产出、有效验证或首次读取的新证据" in text)


def tool_problem(data: dict) -> str:
    """错误原文可能回显完整路径、参数和模型输出，仅归类实际失败的操作。"""
    tool = data.get("tool") if isinstance(data.get("tool"), str) else ""
    error = str(data.get("error", "")).lower()
    if tool in {"extract_reference_asset", "list_reference_archive", "read_reference_archive", "read_reference"}:
        if "utf-8" in error or "utf8" in error:
            return "取材失败：参考文件不是有效的 UTF-8 文本"
        for marker, reason in (("不存在", "未找到参考文件"), ("是目录", "指定条目是目录"),
                               ("后缀", "来源与目标格式不匹配"), ("已存在", "目标文件冲突"),
                               ("超过", "超出取材限制")):
            if marker in error:
                return "取材失败：" + reason
        return "取材失败，请核对参考文件及目标路径"
    if "package.json" in error and any(marker in error for marker in ("缺少", "不存在", "enoent", "no such file")):
        return "验证失败：工作副本缺少 package.json"
    if tool in {"run_validation", "validate_imported_project", "validate_incremental", "validate_final", "inspect_import_runtime"}:
        return "验证执行失败"
    return _TOOL_ACTIONS.get(tool, "工具调用") + ("超时" if _failure_kind("tool", data) == "tool_timeout" else "失败")


def _observe_work(work: dict, event: dict) -> None:
    """只用服务端落盘或验证回执推进工作时间，错误和当前操作独立更新。"""
    kind, data = event["type"], event.get("data") or {}
    if kind in {"graph_budget_stopped", "interrupted", "failed"}:
        if graph_stalled(data, event.get("message")):
            work["stalled"] = True
            if "重复" in str(data.get("error") or event.get("message")):
                work["repeated"] = True
        elif kind == "graph_budget_stopped" or data.get("error_type") in {"GraphBudgetExceeded", "GraphRecursionError"}:
            work["reason"] = "已达到本轮执行预算或图步上限"
    elif kind == "tool_error":
        work["reason"] = tool_problem(data)
    elif kind == "model_error":
        work["reason"] = "模型调用超时" if _failure_kind("model_inference", data) == "model_timeout" else "模型调用失败"
    elif kind in {"human_input_answered", "milestone_started"}:
        work.pop("reason", None)
    elif kind == "model_completed" and work.get("reason", "").startswith("模型调用"):
        work.pop("reason", None)
    elif kind == "validation_completed" and type(data.get("exit_code")) is int and data["exit_code"] != 0:
        command = validation_command(data.get("command"))
        work["reason"] = f"验证失败：{command or '验证命令'}退出码 {data['exit_code']}"
    elif kind in _WORK_LABELS:
        # 与自动续跑判据共用回执身份；复用上次尝试及执行期间源码改变都不算新验证。
        from app.services.workflow.execution_budget import _read_evidence, _receipt

        if data.get("reused") or data.get("reused_from_attempt") is not None:
            return
        target = None
        if kind == "validation_completed":
            if type(data.get("exit_code")) is not int:
                return
            if data.get("source_before") and data.get("source_after") != data["source_before"]:
                work["reason"] = "验证期间源码发生变化，需要重新验证"
                return
            target = validation_command(data.get("command"))
        elif kind in FILE_WORK:
            target = work_path(data.get("path"))
        receipt = _read_evidence(kind, data) if kind in READ_WORK else _receipt(kind, data)
        if not receipt:
            return
        if kind not in READ_WORK or (kind == "reference_archive_read" and work.get("reason", "").startswith("取材失败")):
            work.pop("reason", None)
        # 只保存近期回执的短指纹，去掉交替重复的工作，不把原始路径、参数或报告存进封面。
        key = hashlib.sha256(repr(receipt).encode()).hexdigest()[:24]
        recent = work.setdefault("recent", [])
        if key not in recent:
            action = _WORK_LABELS[kind]
            work["recent"] = [*recent[-15:], key]
            work["last"] = {"last_work": f"{action}：{target}" if target else action,
                            "last_work_type": kind, "last_work_at": event.get("time"), "last_work_seq": event.get("seq")}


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
        keys = (*BUDGET_FIELDS, "idle_seconds", "known_tokens", "searches", "greps", "shared_searches", "stale_searches")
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
    for key in (*IMAGE_REQUEST_METRICS, *CONTEXT_METRICS):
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
            "graph_messages": 0, "graph_step": None, "work": {}}


def apply_activity(state, calls, event, fields):
    """新旧存储共用逐事件转换；已失败的尝试保持终止现场至下一次恢复。"""
    kind, stamp, data = event["type"], event.get("time"), event.get("data") or {}
    if state.get("failure") or kind in {"game_published", "metadata_reconciled", "skill_published"}:
        return
    _observe_work(state.setdefault("work", {}), event)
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


def activity_state(run: dict) -> dict:
    """封面直接使用增量状态；已有完整旧历史时只回放当前尝试一次。"""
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
        state["latest_op"] = calls.latest()
    return state


def run_activity(run: dict, *, now: str | None = None) -> dict:
    """新封面直接计算耗时，历史全量读取使用相同的事件转换和终态规则。"""
    status = run.get("status")
    state = activity_state(run)
    failure, last_activity = state.get("failure"), state["last"]
    graph_messages, graph_step = state["graph_messages"], state["graph_step"]
    op = failure or state.get("latest_op") or state["base"]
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


def work_progress(run: dict, activity: dict, reviewer: str | None) -> dict:
    """远程只公开中文工作摘要，不把内部指纹、错误原文或调用参数带到网页。"""
    status = run.get("status")
    work = run["_activity_state"].get("work", {})
    phase = activity.get("phase") if status == "running" else status
    action = _ACTIONS.get(phase, "正在执行任务")
    if phase == "tool":
        action = "正在" + _TOOL_ACTIONS.get(activity.get("tool"), "调用工具")
    elif phase == "validation" and (command := validation_command(activity.get("command"))):
        action += "：" + command

    stalled = bool(work.get("stalled"))
    reason = work.get("reason")
    if status in {"failed", "interrupted"}:
        error_kind = activity.get("error_kind", "")
        stalled |= error_kind == "graph_stalled" or graph_stalled(run)
        if not reason:
            if error_kind == "graph_limit":
                reason = "已达到本轮执行预算或图步上限"
            elif error_kind.startswith("validation_"):
                reason = "最终验证失败"
            elif error_kind.endswith("_timeout"):
                reason = "执行超时"
            else:
                reason = action
    elif status != "running":
        stalled = False
        reason = {"awaiting_input": action, "awaiting_confirmation": "等待用户验收" if reviewer == "user" else action}.get(status)
    if stalled:
        repeated = work.get("repeated") or "重复" in str(run.get("error"))
        reason = "执行停滞：" + ("重复操作且无新增产出或有效验证" if repeated else "长时间无新增产出、有效验证或新证据")
    last = work.get("last", {})
    return {"last_work": last.get("last_work"), "last_work_at": last.get("last_work_at"),
            "last_work_type": last.get("last_work_type"), "last_work_seq": last.get("last_work_seq"),
            "current_action": action, "blocked_reason": reason, "stalled": stalled}
