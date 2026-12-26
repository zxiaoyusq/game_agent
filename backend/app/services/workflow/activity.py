"""把持久运行日志投影为网页活动记录，不重放模型或复制图片/推理负载。"""

import time

from app.services.workflow.run_activity import activity_fields, diagnostic_fields
from app.services.workflow.task_metrics import run_metrics

RUN_FIELDS = ("id", "stage", "status", "created_at", "updated_at", "summary", "error", "model",
              "provider", "attempt", "interrupts", "artifacts", "skill_paths", "autonomous", "execution_mode",
              "verification", "baseline_mode", "milestones", "milestone_index", "interpreter_reason")
TOOL_ARGUMENT_FIELDS = ("file_path", "path", "member", "destination", "command", "pattern", "query", "directory", "output_path", "todos")
EXECUTION_FIELDS = ("name", "verification", "artifact_id")
EVENT_DATA_FIELDS = ("path", "member", "command", "exit_code", "error", "count", "url", "model",
                     "provider", "call_id", "tool", "arguments", *EXECUTION_FIELDS)


def public_text(content) -> str:
    """仅取面向用户的正文，忽略多模态字节与供应商推理块。"""
    if isinstance(content, str):
        return content[:16000]
    if isinstance(content, list):
        return "\n".join(block.get("text", "") for block in content if isinstance(block, dict)
                         and block.get("type") in {"text", "output_text"} and isinstance(block.get("text"), str))[:16000]
    return ""


def asset_summary(report: dict) -> dict:
    """高频轮询只传逐对象的结论，完整文件清单保留在运行详情里。"""
    return {
        "status": report.get("status"),
        "items": [{key: item[key] for key in ("object", "source", "status", "reason") if key in item}
                  for item in report.get("items", [])],
    }


def activity_run(run: dict, *, at: float | None = None) -> dict:
    """保留工具调用 ID 配对及中断问题；冻结输入、原始大结果仍在详情接口。"""
    result = {key: run[key] for key in RUN_FIELDS if key in run}
    # 活动轮询只展示用户输入与简短理解，不传整个路由对象或冻结上下文。
    result["prompt"] = (run.get("prompt") or "")[:2000]
    result["task_message"] = ((run.get("task_route") or {}).get("reason") or "")[:1000]
    if base := run.get("base_version"):
        result["base_version"] = {"run_id": base.get("run_id")}
    if check := run.get("delivery_check"):
        result["delivery_check"] = {"verification": check.get("verification")}
    if assets := run.get("asset_check"):
        result["asset_check"] = asset_summary(assets)
    if review := run.get("visual_review"):
        # 仅回显逐项目标的独立复核结论，原始截图与模型响应不随轮询传输。
        result["visual_review"] = {
            "status": review.get("status"),
            "message": (review.get("message") or "")[:1000],
            "results": [{key: item.get(key) for key in ("goal", "status", "reason")}
                        for item in review.get("results") or []],
        }
    result.update(activity_fields(run))
    result["metrics"] = run_metrics(run, time.time() if at is None else at)
    result["events"] = []
    history = run.get("events") or []
    for index, event in enumerate(history):
        kind = event["type"]
        data = event.get("data") or {}
        visible = {key: data[key] for key in EVENT_DATA_FIELDS if key in data}
        if kind == "graph_update":
            message = data.get("message", {})
            if not isinstance(message, dict) or message.get("type") not in {"ai", "tool"}:
                continue
            visible = {"message": {key: message[key] for key in ("id", "type", "name", "status", "tool_call_id") if key in message}}
            text = public_text(message.get("content"))
            # 工具正文常含整份源文件，活动台保留摘要，完整结果仍可在详情查看。
            limit = 1800 if message.get("type") == "tool" else 16000
            visible["message"]["content"] = text[:limit] + ("\n…完整结果请在项目详情查看。" if len(text) > limit else "")
            calls = []
            for call in message.get("tool_calls", []):
                arguments = call.get("args") or {}
                calls.append({"id": call.get("id"), "name": call.get("name"), "args": {
                    key: (value[:1000] if isinstance(value, str) else value)
                    for key, value in arguments.items() if key in TOOL_ARGUMENT_FIELDS}})
            visible["message"]["tool_calls"] = calls
        elif kind == "interpreter_completed":
            visible = {key: data[key] for key in ("call_id", "reads", "elapsed_ms", "success") if key in data}
        elif kind == "autonomous_decision":
            # 独立展示 AI 的取舍及依据，不把它渲染成用户补充或阶段通过。
            visible = {key: data[key] for key in ("question", "context", "options", "decision", "reason", "source") if key in data}
        elif kind in {"model_started", "model_completed", "model_error", "visual_context_compacted", "phase_started", "failed",
                      "graph_segment_started", "graph_budget_warning", "graph_budget_stopped"}:
            # 正文由 graph_update 展示一次；这里只给诊断字段及经过脱敏的错误。
            visible = diagnostic_fields(history, index)
            if kind in {"model_error", "failed"} and isinstance(data.get("error"), str):
                visible["error"] = data["error"][:2000]
        elif kind in {"validation_completed", "tool_error"}:
            visible["output"] = public_text(data.get("output") or data.get("stdout") or "")[-4000:]
        result["events"].append({**{key: event[key] for key in ("seq", "time", "type", "message")}, "data": visible})
    return result
