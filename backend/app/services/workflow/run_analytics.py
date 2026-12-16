"""运行计量的增量计算和摘要投影，生产写入与旧数据回放共用，不依赖数据库驱动。"""

from app.services.workflow.run_activity import IMAGE_REQUEST_METRICS, diagnostic_fields
from app.services.workflow.task_metrics import (
    _LEGACY_BOUNDARY, _LEGACY_START, _LEGACY_STOP, _USAGE_EVENTS, _USAGE_START, _timestamp, _usage_tokens,
)


# 缺失调用 ID、已有未结算调用和已知零用量的含义各不相同。
ABSENT = object()


def new_analytics() -> dict:
    return {"usage": {"tokens": 0, "known": 0, "missing": 0, "anonymous_pending": 0},
            "timing": {"cutoff": None, "elapsed": 0.0, "intervals": 0, "start": None, "last": None},
            "activity": None}


def metric_fields(analytics: dict) -> dict:
    usage = analytics["usage"]
    return {
        "usage_summary": {"total_tokens": usage["tokens"] if usage["known"] else None,
                          "usage_complete": bool(usage["known"]) and not usage["missing"] and not usage["anonymous_pending"]},
        "legacy_timing": {k: v for k, v in analytics["timing"].items() if k != "cutoff"},
    }


def seed_timing(analytics, value):
    timing = analytics["timing"]
    spans = value.get("active_spans") or []
    if timing["cutoff"] is None and spans:
        timing["cutoff"] = _timestamp(spans[0].get("start"))


def advance_timing(state: dict, event: dict) -> bool:
    """按旧运行的边界累计已关闭区间。实时写入与历史导入共用计时规则。"""
    kind = event["type"]
    if kind in {"game_published", "metadata_reconciled", "skill_published"}:
        return False
    stamp = _timestamp(event.get("time"))
    cutoff = state["cutoff"]
    if stamp is None or (cutoff is not None and stamp >= cutoff):
        return False
    start, last = state["start"], state["last"]
    if kind in _LEGACY_STOP or kind in _LEGACY_BOUNDARY:
        if start is not None:
            end = stamp if kind in _LEGACY_STOP else last
            if end is not None and end >= start:
                state["elapsed"] += end - start
                state["intervals"] += 1
            state.update(start=None, last=None)
            return True
    elif start is not None or kind in _LEGACY_START:
        state.update(start=stamp if start is None else start, last=stamp)
        return True
    return False


def model_start_context(event: dict) -> dict:
    """保留计算一次请求耗时与图像诊断所需的少量输入字段。"""
    data = event.get("data") or {}
    context = {k: data[k] for k in ("messages", "graph_step", *IMAGE_REQUEST_METRICS) if type(data.get(k)) is int}
    return {"time": event.get("time"), "data": context}


def enrich_model_response(event: dict, prior: dict | None) -> None:
    """补齐回执诊断时只读取一次已匹配的起点。"""
    history = []
    if prior is not None:
        history.append({"type": "model_started", "time": prior["time"],
                        "data": {**prior["data"], "call_id": (event.get("data") or {}).get("call_id")}})
    history.append(event)
    fields = diagnostic_fields(history, len(history) - 1)
    if fields:
        target = event.setdefault("data", {})
        for name, value in fields.items():
            target.setdefault(name, value)


def observe_usage(totals: dict, calls, event: dict) -> bool:
    """维护已知回执总量与未知数。用调用 ID 去重，重复回执只补差额。"""
    kind = event["type"]
    if kind not in _USAGE_EVENTS:
        return False
    data = event.get("data") or {}
    call_id = data.get("call_id")
    service = "image" if kind.startswith("image_") else "text"
    started = kind in _USAGE_START
    reported = None if started else _usage_tokens(data.get("usage"))
    if not isinstance(call_id, str) or not call_id:
        # 无 ID 的旧回执按到达顺序抵消等待数。
        if service == "text" and started:
            totals["anonymous_pending"] += 1
        elif kind == "image_model_unavailable":
            return False
        else:
            totals["tokens"] += reported or 0
            totals["known"] += int(reported is not None)
            totals["missing"] += int(reported is None)
            totals["anonymous_pending"] = max(0, totals["anonymous_pending"] - int(service == "text"))
        return True
    previous = calls.get(service, call_id)
    if kind == "image_model_unavailable":
        current = ABSENT
    elif reported is not None:
        current = max(previous, reported) if isinstance(previous, int) else reported
    else:
        current = None if previous is ABSENT else previous
    if current == previous:
        return False
    calls.set(service, call_id, current)
    was_known, now_known = isinstance(previous, int), isinstance(current, int)
    totals["tokens"] += (current if now_known else 0) - (previous if was_known else 0)
    totals["known"] += int(now_known) - int(was_known)
    totals["missing"] += int(current is None) - int(previous is None)
    return True
