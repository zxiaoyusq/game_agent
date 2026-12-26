"""工作台按运行续取事件，项目、阶段和计量字段始终读取同一份数据库快照。"""

import json
from collections import OrderedDict
from pathlib import Path
from threading import Lock

from app import database
from app.services import documents
from app.services.workflow import run_codec, run_postgres
from app.services.workflow.activity import RUN_FIELDS
from app.services.workflow.task_metrics import _USAGE_EVENTS, _timestamp, _usage_tokens

# 旧时间区间和跨阶段归属需要调用起点。只保留计量字段，不存正文、凭证或项目状态。
_metric_cache = OrderedDict()
_cache_lock = Lock()


def parse_cursors(value: str) -> dict[str, int]:
    """无效游标回退全量。客户端的键只用于匹配已查出的本项目运行。"""
    if len(value) > 4096:
        return {}
    try:
        cursors = json.loads(value)
    except (ValueError, RecursionError):
        return {}
    if not isinstance(cursors, dict):
        return {}
    return {key: seq for key, seq in cursors.items() if type(seq) is int and 0 <= seq < 2**63}


def _metric_inputs(events: list, cutoff: float | None) -> list:
    """用量按请求发起时间归属。尚无计时区间的旧日志还要保留时间边界。"""
    result = []
    for event in events:
        kind, stamp = event["type"], event.get("time")
        if kind in _USAGE_EVENTS:
            data = event.get("data") or {}
            call_id = data.get("call_id")
            usage = {"total_tokens": _usage_tokens(data.get("usage"))}
            result.append({"type": kind, "time": stamp, "data": {
                "call_id": call_id if isinstance(call_id, str) else None, "usage": usage}})
        elif cutoff is None or (_timestamp(stamp) or 0) < cutoff:
            result.append({"type": kind, "time": stamp})
    return result


def _read_windows(db, runs: dict) -> None:
    """只查游标未追平的运行。即使多阶段同时有新事件，也只查询一次。"""
    after = {key: run["events_after"] for key, run in runs.items() if run["events_after"] < run["event_cursor"]}
    if not after:
        return
    rows = db.execute("""
        SELECT e.run_id, e.entry, e.derived FROM run_events e
        JOIN unnest(%s::text[], %s::bigint[]) AS w(id, cursor_seq)
          ON e.run_id = w.id AND e.seq > w.cursor_seq
        ORDER BY e.run_id, e.seq
    """, (list(after), list(after.values())))
    for run_id, entry, derived in rows:
        runs[run_id]["events"].append(run_codec.page_entry((entry, derived)))


def _metric_runs(db, runs: dict, cutoffs: dict) -> list:
    # 计量缓存丢失不会重置客户端游标。冷启动时只为缺失的运行补读计量投影。
    metrics, cold, keys = {}, {}, {}
    for run_id, run in runs.items():
        if run.get("execution_mode") == "standalone":
            continue
        key = (db.info.dbname, run_postgres.SCHEMA, run["project_id"], run_id, run.get("created_at"))
        keys[run_id] = key
        item = metrics[run_id] = {**run, "events": []}
        with _cache_lock:
            cached = _metric_cache.get(key)
        if cached and cached[0] == run["event_cursor"]:
            item["events"] = cached[1]
        elif not run["events_after"] or (cached and cached[0] == run["events_after"]):
            prior = cached[1] if run["events_after"] else []
            item["events"] = prior + _metric_inputs(run["events"], cutoffs[run_id])
        else:
            cold[run_id] = item
    if cold:
        run_postgres.load_metric_events(db, cold, set(cold), set(cold))
        for run_id, item in cold.items():
            item["events"] = _metric_inputs(item["events"], cutoffs[run_id])
    with _cache_lock:
        for run_id, item in metrics.items():
            if len(item["events"]) <= 2048:
                key = keys[run_id]
                _metric_cache[key] = (item["event_cursor"], item["events"])
                _metric_cache.move_to_end(key)
                if len(_metric_cache) > 128:
                    _metric_cache.popitem(last=False)
    return list(metrics.values())


def _snapshot(db, project_id: str, cursors: dict):
    # 批量读取实时状态和当前操作。预览入口只用于当前会话的文件检查。
    rows = db.execute("""
        SELECT r.id, r.last_seq, r.analytics, json_object_agg(f.name, f.value::json),
               (SELECT c.value FROM run_call_state c WHERE c.run_id = r.id
                AND c.category IN ('activity_model', 'activity_tool', 'activity_validation')
                ORDER BY c.position DESC LIMIT 1)
        FROM run_records r JOIN run_fields f ON f.run_id = r.id
        WHERE r.project_id = %s AND f.name = ANY(%s::text[])
        GROUP BY r.id ORDER BY r.id
    """, (project_id, [*RUN_FIELDS, "prompt", "task_route", "base_version", "delivery_check", "visual_review",
                       "asset_check", "active_spans", "pipeline_id", "source_import"]))
    runs, cutoffs = {}, {}
    for run_id, last, raw, fields, latest in rows:
        analytics = json.loads(raw)
        cutoffs[run_id] = analytics["timing"]["cutoff"]
        after = cursors.get(run_id, 0)
        run = {**fields, "id": run_id, "project_id": project_id, **run_postgres.metric_fields(analytics),
               "events": [], "events_after": after if after <= last else 0, "event_cursor": last}
        if state := analytics.get("activity"):
            run["_activity_state"] = {**state, "latest_op": json.loads(latest) if latest else None}
        runs[run_id] = run
    _read_windows(db, runs)
    metrics = _metric_runs(db, runs, cutoffs)
    return sorted(runs.values(), key=lambda r: r["created_at"], reverse=True), metrics


def read_activity(store: Path, project_id: str, cursors: dict):
    """不在事务内扫描工作区、计算文件版本或生成浏览器票据。"""
    try:
        with database.connection(run_postgres.SCHEMA, snapshot=True) as db:
            project = json.loads(documents.transaction_text(db, documents.project_key(store, project_id)))
            runs, metrics = _snapshot(db, project_id, cursors)
            return project, runs, metrics
    except database.DATABASE_ERRORS as error:
        raise OSError("运行活动暂不可用，请稍后重试") from error
