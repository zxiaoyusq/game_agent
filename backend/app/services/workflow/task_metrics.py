"""用任务状态与上游用量回执累计实际执行时间和 Token。"""

from datetime import datetime, timezone


_LEGACY_START = {"runtime_checked", "phase_started", "model_started", "graph_update",
                 "validation_started", "image_generation_started"}
_LEGACY_STOP = {"human_input_requested", "artifacts_collected", "failed", "cancelled"}
_LEGACY_BOUNDARY = {"queued", "resumed", "human_input_answered", "interrupted", "confirmed"}
_USAGE_START = {"model_started", "image_generation_started"}
_USAGE_EVENTS = _USAGE_START | {"model_completed", "model_error", "image_usage_reported", "image_model_unavailable"}


def record_active_span(record: dict, status: str, stamp: str, *, ended_at: str | None = None) -> None:
    """在原有状态原子写入中保存活跃区间。恢复会追加区间，不覆盖前一轮。"""
    previous = record.get("status")
    if status == "running" and previous != "running":
        record.setdefault("active_spans", []).append({"start": stamp, "pipeline_id": record.get("pipeline_id")})
    elif previous == "running" and status != "running" and (spans := record.get("active_spans")):
        if spans[-1].get("end") is None:
            spans[-1]["end"] = ended_at or stamp
            if ended_at is not None:
                spans[-1]["estimated_end"] = True


def _timestamp(value: str | None) -> float | None:
    """历史记录缺失或包含无效时间时不补成当前时间。"""
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return (parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)).timestamp()


def _legacy_spans(run: dict, at: float, cutoff: float | None) -> list[tuple[float, float, bool]]:
    """旧记录只累计可验证的区间。缺终止事件时在最后一条实际活动处停止计时。"""
    spans = []
    start = last = None
    for event in run.get("events", []):
        kind = event.get("type")
        stamp = _timestamp(event.get("time"))
        if stamp is None or (cutoff is not None and stamp >= cutoff):
            continue
        if kind in _LEGACY_STOP or kind in _LEGACY_BOUNDARY:
            end = stamp if kind in _LEGACY_STOP else last
            if start is not None and end is not None and end >= start:
                spans.append((start, end, False))
            start = last = None
        elif kind not in {"game_published", "metadata_reconciled", "skill_published"}:
            if kind in _LEGACY_START and start is None:
                start = stamp
            if start is not None:
                last = stamp
    if start is not None:
        running = cutoff is None and run.get("status") == "running"
        end = at if running else last
        if end is not None and end >= start:
            spans.append((start, end, running))
    return spans


def _stored_spans(record: dict, at: float) -> list[tuple[float, float, bool]]:
    spans = []
    for entry in record.get("active_spans", []):
        start = _timestamp(entry.get("start"))
        end = _timestamp(entry.get("end"))
        running = end is None and record.get("status") == "running"
        if running:
            end = at
        if start is not None and end is not None and end >= start:
            spans.append((start, end, running))
    return spans


def _run_spans(run: dict, at: float) -> tuple[list[tuple[float, float, bool]], bool]:
    stored = _stored_spans(run, at)
    cutoff = stored[0][0] if stored else None
    early = run.get("legacy_timing")
    if early is not None and not early["intervals"]:
        # 未闭合的单一区间有精确起止时间，仍可与其他运行取并集。
        historical = _early_spans(early, run, at, stored)
    else:
        historical = _legacy_spans(run, at, cutoff)
    # 新记录的全部活跃时间有明确边界，旧日志仅可还原已观察到的区间。
    complete = bool(stored) and not historical and not any(span.get("estimated_end") for span in run.get("active_spans", []))
    return historical + stored, complete


def _usage_tokens(usage) -> int | None:
    """不同协议优先读总量，其次合计输入和输出。缓存和推理细项不重复相加。"""
    if isinstance(usage, list):
        totals = [_usage_tokens(item.get("usage")) for item in usage
                  if isinstance(item, dict) and item.get("type") == "turn.completed"]
        return sum(totals) if totals and all(total is not None for total in totals) else None
    if not isinstance(usage, dict):
        return None
    total = usage.get("total_tokens")
    if type(total) is int and total >= 0:
        return total
    for input_key, output_key in (("input_tokens", "output_tokens"), ("prompt_tokens", "completion_tokens")):
        inputs, outputs = usage.get(input_key), usage.get(output_key)
        if type(inputs) is int and type(outputs) is int and inputs >= 0 and outputs >= 0:
            return inputs + outputs
    return None


def _token_usage(run: dict, windows: list[tuple[float, float]] | None = None) -> tuple[int | None, bool]:
    # 单一运行与手工项目可直接复用事件事务统计；流程按请求开始时间归属，仍需核对窗口。
    if windows is None and (summary := run.get("usage_summary")) is not None:
        return summary["total_tokens"], summary["usage_complete"]
    totals = {}
    excluded = set()
    anonymous_pending = 0
    for i, event in enumerate(run.get("events", [])):
        kind = event.get("type")
        if kind not in _USAGE_EVENTS:
            continue
        data = event.get("data") or {}
        call_id = data.get("call_id")
        identified = isinstance(call_id, str) and bool(call_id)
        service = "image" if kind.startswith("image_") else "text"
        key = (service, call_id if identified else i)
        if windows is not None and key not in totals:
            stamp = _timestamp(event.get("time"))
            # 按请求起点分配归属，停止后才到达的回执仍计入发起它的流程。
            if key in excluded or stamp is None or not any(start <= stamp <= end for start, end in windows):
                if kind in _USAGE_START and identified:
                    excluded.add(key)
                continue
        if kind in _USAGE_START:
            if service == "text" and not identified:
                # 旧 Codex 事件没有调用标识，按已完成回执逐一消减等待数。
                anonymous_pending += 1
            else:
                totals.setdefault(key, None)
            continue
        if kind == "image_model_unavailable":
            # 明确拒绝型号的请求不属于执行推理的回执。
            totals.pop(key, None)
            continue
        if service == "text" and not identified and anonymous_pending:
            anonymous_pending -= 1
        reported = _usage_tokens(data.get("usage"))
        known = totals.get(key)
        # 某些 SDK 为同一响应的多个候选发出完成回调，按调用累计一次。
        if reported is not None:
            totals[key] = max(known, reported) if known is not None else reported
        else:
            totals.setdefault(key, None)
    observed = [total for total in totals.values() if total is not None]
    return (sum(observed) if observed else None,
            bool(observed) and len(observed) == len(totals) and anonymous_pending == 0)


def _summary(spans, elapsed_complete: bool, tokens: int | None, usage_complete: bool) -> dict:
    elapsed = sum(end - start for start, end, _ in spans)
    return {"elapsed_seconds": round(elapsed, 2) if spans else None,
            "running": any(running for _, _, running in spans),
            "elapsed_complete": elapsed_complete,
            "total_tokens": tokens, "usage_complete": usage_complete}


def _early_spans(early, run, at, stored):
    """恢复旧日志末尾仍未关闭的活动区间。"""
    start = early["start"]
    live = not stored and run.get("status") == "running"
    end = at if live else early["last"]
    return [(start, end, live)] if start is not None and end is not None and end >= start else []


def run_metrics(run: dict, at: float) -> dict:
    """单次任务保留同一个运行标识下各轮时间与已知用量。"""
    if (early := run.get("legacy_timing")) is not None and early["intervals"]:
        # 只有单次运行可以直接使用历史累计时长，跨运行必须按真实时间取并集。
        stored = _stored_spans(run, at)
        spans = [(0.0, early["elapsed"], False)] + _early_spans(early, run, at, stored) + stored
        complete = False
    else:
        spans, complete = _run_spans(run, at)
    return _summary(spans, complete, *_token_usage(run))


def _merge_spans(spans: list[tuple[float, float, bool]]) -> list[tuple[float, float, bool]]:
    """用活跃区间的并集表示整个流程，交叠时间只算一遍。"""
    merged = []
    for start, end, running in sorted(spans):
        if merged and start <= merged[-1][1]:
            earlier, previous_end, previous_running = merged.pop()
            merged.append((earlier, max(end, previous_end), running or previous_running))
        else:
            merged.append((start, end, running))
    return merged


def _combine_usage(usage: list[tuple[int | None, bool]]) -> tuple[int | None, bool]:
    totals = [value for value, _ in usage if value is not None]
    return (sum(totals) if totals else None, bool(usage) and all(complete for _, complete in usage))


def manual_project_metrics(runs: list[dict], at: float) -> dict:
    """手动工作流累计同项目的正式阶段及其重跑记录。"""
    workflow_runs = [run for run in runs if run.get("execution_mode") != "standalone"]
    timing = [_run_spans(run, at) for run in workflow_runs]
    spans = _merge_spans([span for spans, _ in timing for span in spans])
    return _summary(spans, bool(timing) and all(complete for _, complete in timing),
                    *_combine_usage([_token_usage(run) for run in workflow_runs]))


def pipeline_metrics(project: dict, runs: list[dict], at: float) -> dict:
    """只归集本计划拥有的阶段和接管后的区间，保留失败与重试的消耗。"""
    plan = project["pipeline"]
    plan_id = plan.get("id")
    if plan.get("status") == "draft":
        return _summary([], False, None, False)
    approved = _timestamp(plan.get("approved_at"))
    ended = _timestamp(plan.get("completed_at") or plan.get("updated_at")) if plan.get("status") != "running" else None
    stored = _stored_spans(plan, at)
    legacy_end = stored[0][0] if stored else ended
    windows = [(start, end) for start, end, _ in stored]
    if approved is not None and (legacy_end is None or legacy_end > approved):
        windows.append((approved, legacy_end if legacy_end is not None else at))
    elif not stored:
        windows.append((0, ended if ended is not None else at))
    adopted = {plan.get("run_id"), *(stage.get("run_id") for stage in project.get("stages", [])
                                      if stage.get("confirmed_by") == "pipeline")}
    historical, usage = [], []
    for run in runs:
        if run.get("execution_mode") == "standalone":
            continue
        owner = run.get("pipeline_id")
        spans = run.get("active_spans", [])
        directly_owned = plan_id and (owner == plan_id or any(span.get("pipeline_id") == plan_id for span in spans))
        if not directly_owned and (run.get("id") not in adopted or owner and plan_id):
            continue
        usage.append(_token_usage(run, windows))
        run_spans, _ = _run_spans(run, at)
        for start, end, running in run_spans:
            start = max(start, approved) if approved is not None else start
            end = min(end, legacy_end) if legacy_end is not None else end
            if end > start:
                historical.append((start, end, running and legacy_end is None))
    complete = bool(stored) and not historical and not any(span.get("estimated_end") for span in plan.get("active_spans", []))
    return _summary(_merge_spans(historical + stored), complete, *_combine_usage(usage))
