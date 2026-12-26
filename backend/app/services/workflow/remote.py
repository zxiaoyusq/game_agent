"""面向远程调用的授权检查和有限结果视图，不依赖 MCP 协议或 HTTP 路由。"""

import re
from bisect import bisect_right
from operator import itemgetter
from pathlib import Path
from typing import Collection

from app.services.workflow import engine, model_runtime, ownership, run_store, task_controls, writeback_store
from app.services.workflow.project_list import run_project_id
from app.services.workflow.stages import STAGE_IDS
from app.services.workflow.run_activity import (
    FILE_WORK, READ_WORK, activity_fields, activity_state, diagnostic_fields, graph_stalled, tool_problem,
    validation_command, work_path, work_progress,
)
from app.services.workflow.activity import EXECUTION_FIELDS, asset_summary
from app.services.workflow.milestones import public_progress


def _text(value, limit: int) -> str:
    """只投影预期的文本，不把意外嵌套对象、模型上下文或字节串转成可见正文。"""
    return value[:limit] if isinstance(value, str) else ""


def _text_list(value, count: int = 100, limit: int = 1024) -> list[str]:
    return [_text(item, limit) for item in value[:count] if isinstance(item, str)] if isinstance(value, list) else []


def _notice(value, limit: int, fallback: str) -> str:
    """旧版标题、异常可能混入请求、响应或本机路径；可疑正文整体替换，不截取片段。"""
    if not isinstance(value, str):
        return fallback
    text = model_runtime.safe_error(ValueError(value))
    if re.search(r"(?i)prompt|authorization|bearer\s|api[_ -]?key[:=]|token[:=_-]|sk-[a-z0-9]+|"
                 r"response[:=_ ]|提示词|原始响应|[{}\r\n\\]|(?:^|[^\w.])/(?!\s)|\.\./|mcp-inputs/", text):
        return fallback
    return text[:limit]


def require_project(project_id: str, allowed_projects: Collection[str]) -> dict:
    """每次操作重新检查项目权限，不能凭已知 run_id 绕过白名单。"""
    if "*" not in allowed_projects and project_id not in allowed_projects:
        raise PermissionError("无权访问该项目")
    return engine.load("projects", project_id)


def authorize_run(run_id: str, allowed_projects: Collection[str]) -> str:
    """授权预检只需要索引中的项目归属，不读取多模态历史。"""
    project_id = run_project_id(engine.run_key(run_id))
    require_project(project_id, allowed_projects)
    return project_id


def require_run(run_id: str, allowed_projects: Collection[str]) -> dict:
    """从持久运行记录解析所属项目，调用方不能自行声明归属。"""
    run = engine.load("runs", run_id)
    require_project(run["project_id"], allowed_projects)
    return run


def artifact_index(run_id: str, allowed_projects: Collection[str]) -> dict:
    """清单与下载只取归属和产物记录，避免每下载一张图都回放整份多模态历史。"""
    run = run_store.fields(engine.run_key(run_id), ("id", "project_id", "artifacts", "revision_history"))
    require_project(run["project_id"], allowed_projects)
    if run["id"] != run_id:
        raise ValueError("产物所属运行与请求不一致")
    return run


def is_generated_image(artifact: dict) -> bool:
    """按归档来源区分生成图与参考图，保留尚未通过阶段验收的预览版本。"""
    return artifact.get("kind") == "image" and artifact.get("provenance") == "generated_asset"


def require_run_page(run_id: str, allowed_projects: Collection[str], after: int | None, limit: int):
    """先按索引检查读取权限，再在一个事务中取封面和事件页。旧格式保留完整诊断历史。"""
    key = engine.run_key(run_id)
    project_id = authorize_run(run_id, allowed_projects)
    header, records, last, latest = run_store.page(key, after, limit)
    if header["project_id"] != project_id:
        raise ValueError("运行归属与索引不一致")
    if "events" in header:
        return header, latest
    return {**header, "events": records, "_event_cursor": last}, latest


def project_view(project: dict) -> dict:
    """只返回协调工作需要的字段，不展开冻结资料、服务端路径和内部提交元数据。"""
    result = {key: project.get(key) for key in (
        "id", "name", "created_at", "genre_id", "framework_id",
    )}
    if project.get("standalone_run"):
        result["standalone_run"] = project["standalone_run"]
    result["source_import"] = project.get("source_import")
    if project.get("link_brand"):
        result["link_brand"] = project["link_brand"]
    result["current_version"] = project.get("current_version")
    result["stages"] = [{key: stage.get(key) for key in (
        "id", "label", "status", "run_id", "confirmed_at", "confirmed_by")}
        for stage in project.get("stages", []) if isinstance(stage, dict)]
    # 未记录模型来源的历史项目沿用原 Codex 登录契约，查询不能改写历史记录。
    result.update(model_provider=project.get("model_provider", "codex-login"),
                  model_id=project.get("model_id", model_runtime.LEGACY_CODEX_MODEL))
    result.update(references=_text_list(project.get("references")),
                  knowledge_paths=_text_list(project.get("knowledge_paths")))
    plan = project.get("production_plan")
    result["production_plan"] = None
    if isinstance(plan, dict):
        # 配置摘要足够协调方识别执行方式，不返回各阶段的大段提示词及冻结输入。
        result["production_plan"] = {
            "template_id": _text(plan.get("template_id"), 120),
            "art_requirements": _text(plan.get("art_requirements"), 2000),
            "autonomous": plan.get("autonomous") is True,
            "auto_publish": plan.get("auto_publish") is True,
            "publish_slug": _text(plan.get("publish_slug"), 64),
            "stages": {stage: {"skill_mode": _text(settings.get("skill_mode"), 20),
                               "skill_paths": _text_list(settings.get("skill_paths"), count=50)}
                       for stage, settings in (plan.get("stages") or {}).items()
                       if stage in STAGE_IDS and isinstance(settings, dict)},
        }
        if plan.get("image_model"):
            result["production_plan"]["image_model"] = _text(plan["image_model"], 120)
    pipeline = project.get("pipeline")
    result["pipeline"] = None
    if isinstance(pipeline, dict):
        result["pipeline"] = {key: _text(pipeline.get(key), 128) for key in (
            "id", "status", "run_id", "current_stage", "approved_at", "updated_at", "completed_at")}
        result["pipeline"]["attempt"] = pipeline.get("attempt", 1)
        result["pipeline"]["error"] = model_runtime.safe_error(ValueError(pipeline["error"])) if pipeline.get("error") else None
        if "motion_review" in pipeline:
            result["pipeline"]["motion_review"] = pipeline["motion_review"]
        if pipeline.get("validation_policy"):
            result["pipeline"].update(validation_policy=pipeline["validation_policy"],
                                      validation_mode=pipeline.get("validation_mode", "auto"))
        if pipeline.get("motion_samples"):
            result["pipeline"]["motion_samples"] = pipeline["motion_samples"]
        if pipeline.get("previous_pipeline_id"):
            # 仅投影上次交付的运行标识，沿用 get_run 和原工件下载权限，避免展开历史提示词。
            result["pipeline"]["previous_pipeline_id"] = pipeline["previous_pipeline_id"]
            previous = next((item for item in reversed(project["pipeline_history"])
                             if item["pipeline"]["status"] == "completed"), None)
            if previous:
                result["previous_delivery"] = {stage["id"]: stage["run_id"] for stage in previous["stages"]}
    publication = project.get("publication")
    result["publication"] = None
    if isinstance(publication, dict):
        result["publication"] = {key: _text(publication.get(key), 2048) for key in (
            "project_id", "run_id", "slug", "url", "published_at", "sha256")}
        result["publication"].update({key: publication[key] for key in ("bytes", "file_count")
                                      if type(publication.get(key)) is int})
    return result


def writeback_view(project_id: str, receipt: dict, public_url: str) -> dict:
    """项目授权通过后展示同一个验收回执，只投影对调用方有意义的字段和受保护下载链接。"""
    result = {key: receipt[key] for key in (
        "id", "project_id", "status", "plan_reference", "replaced_count", "adjusted_crunch_count", "preserved_object_count",
        "web_file_count", "source_sha256", "output_sha256", "tree_before", "tree_after", "created_at", "applied_at",
    ) if key in receipt}
    if receipt.get("error"):
        result["error"] = model_runtime.safe_error(ValueError(receipt["error"]))
    result["changed_files"] = _text_list(receipt.get("changed_files"), count=5000)
    artifacts = [name for name in writeback_store.ARTIFACTS if name in (receipt.get("artifacts") or [])]
    result["artifacts"] = artifacts
    base = f"{public_url.rstrip('/')}/unity-writebacks/{project_id}/{receipt['id']}"
    result["download_urls"] = {name: f"{base}/{name}" for name in artifacts}
    hashes = receipt.get("artifact_sha256") or {}
    result["artifact_sha256"] = {name: hashes[name] for name in artifacts if name in hashes}
    return result


def interrupt_page(run: dict, offset: int = 0, limit: int = 20) -> dict:
    """按页返回当前真正待回答的问题；已恢复运行中的历史中断不会再次当作待办。"""
    if offset < 0 or not 1 <= limit <= 50:
        raise ValueError("问题分页 offset 不能为负数，limit 须在 1 至 50 之间")
    pending = run.get("interrupts", []) if run.get("status") == "awaiting_input" else []
    start = min(offset, len(pending))
    selected = pending[start:start + limit]
    questions = []
    for item in selected:
        value = item.get("value") or {}
        questions.append({"id": _text(item.get("id"), 200), "value": {
            "kind": _text(value.get("kind"), 80), "question": _text(value.get("question"), 2000),
            "context": _text(value.get("context"), 4000), "options": _text_list(value.get("options"), count=8, limit=500),
        }})
    end = start + len(selected)
    return {"interrupts": questions, "interrupt_count": len(pending), "question_offset": start,
            "next_question_offset": end, "has_more_interrupts": end < len(pending)}


async def runtime_view(provider: str, model_id: str) -> dict:
    """远程只展示模型配置状态与能力；用字段白名单避免服务地址、凭据进入 MCP。"""
    runtime = await model_runtime.inspect_runtime(provider, model_id)
    result = {key: runtime.get(key) for key in (
        "provider", "model", "upstream_model", "framework", "configured", "available", "connection_checked", "transport",
    )}
    result["capabilities"] = {key: bool(runtime.get("capabilities", {}).get(key)) for key in (
        "reference_archives", "web_validation", "publishing", "image_generation",
    )}
    image_service = runtime.get("capabilities", {}).get("image_service")
    if image_service:
        result["capabilities"]["image_service"] = {key: image_service[key] for key in (
            "gateway", "configured", "default_model", "models",
        )}
    result["models"] = [{key: model.get(key) for key in ("id", "name")}
                        for model in runtime.get("models", [])]
    if runtime.get("error"):
        result["error"] = model_runtime.safe_error(ValueError(str(runtime["error"])))
    return result


def _run_ownership(run: dict) -> tuple[dict | None, str | None]:
    """用同一份项目快照确定控制对象和验收人，避免调度切换时给出相互矛盾的指引。"""
    if run.get("execution_mode") == "standalone" or run["status"] == "completed":
        return task_controls.run_target(run), None
    try:
        project = engine.load("projects", run["project_id"])
    except FileNotFoundError:
        # 项目清理后不能继续控制或验收旧运行。
        return None, None
    target = task_controls.run_target(run, project)
    if run["status"] != "awaiting_confirmation":
        return target, None
    stage = next((item for item in project["stages"] if item["id"] == run["stage"]), None)
    if not stage or stage.get("run_id") != run["id"] or stage["status"] != "awaiting_confirmation":
        return target, None
    pipeline_status = (project.get("pipeline") or {}).get("status")
    if pipeline_status == "running":
        return target, "pipeline"
    # 暂停或失败的流水线须先处理项目状态，不能把它的阶段转成客户端的人工待办。
    if pipeline_status in ownership.OWNED or run.get("pipeline_id"):
        return target, None
    return target, "user"


def run_view(run: dict, *, public_url: str | None = None, after_event: int | None = None, event_limit: int = 20,
             question_offset: int = 0, question_limit: int = 20, include_details: bool = True,
             live_activity: bool = False) -> dict:
    """同一份快照生成实际活动、问题与增量事件，仅在请求明细时整理 Skill 证据。"""
    control_target, reviewer = _run_ownership(run)
    result = {key: run.get(key) for key in (
        "id", "project_id", "stage", "status", "created_at", "updated_at",
    )}
    # 进展取整次运行的当前封面，不受请求的是首屏、旧页还是追平后的空页影响。
    run = {**run, "_activity_state": activity_state(run)}
    result.update(activity_fields(run, live=live_activity))
    result["activity"] = _public_diagnostics(result["activity"])
    result["work_progress"] = work_progress(run, result["activity"], reviewer)
    if result["work_progress"]["stalled"]:
        result["activity"]["error_kind"] = "graph_stalled"
    result.update(public_progress(run))
    for key in ("visual_review", "image_budget", "image_attempts", "task_id"):
        if run.get(key) is not None:
            result[key] = run[key]
    if assets := run.get("asset_check"):
        result["asset_check"] = assets if include_details else asset_summary(assets)
    if run.get("delivery_check"):
        result["delivery_check"] = run["delivery_check"]
    if run.get("base_version"):
        result["base_run_id"] = run["base_version"]["run_id"]
    if run.get("interpreter_reason"):
        result["interpreter_reason"] = run["interpreter_reason"]
    result.update(
        attempt=run.get("attempt", 1), control_target=control_target,
        execution_mode=run.get("execution_mode", "workflow"),
        runtime_only=run.get("runtime_only", False),
        summary=_text(run.get("summary"), 4000),
        error=_notice(run["error"], 2000, result["work_progress"]["blocked_reason"] or "执行异常") if run.get("error") else None,
        event_cursor=run.get("_event_cursor", run["events"][-1]["seq"] if run["events"] else 0),
        artifact_count=len(run["artifacts"]),
        requires_confirmation=reviewer == "user",
        poll_after_seconds=3 if run["status"] in engine.ACTIVE or reviewer == "pipeline" else None,
        skill_paths=run.get("skill_paths", []),
        model_provider=run.get("provider", "codex-login"),
        model_id=run.get("model", model_runtime.LEGACY_CODEX_MODEL),
        autonomous=run.get("autonomous") is True,
        pipeline_id=run.get("pipeline_id"),
        requires_input=run["status"] == "awaiting_input",
    )
    result.update(interrupt_page(run, question_offset, question_limit))
    if run.get("context_version"):
        result["context_version"] = run["context_version"]
    if run.get("revision_count"):
        result["revision_count"] = run["revision_count"]
        if include_details and public_url:
            # 旧版包只进历史。当前交付与本轮状态均不能使用往期包冒充。
            result["revision_history"] = [
                {"attempt": old["attempt"], "stage": old["stage"],
                 "items": [artifact_view(run["id"], item, public_url) for item in old["artifacts"]
                           if item["path"] in {"releases/modified-project.zip", "releases/game-h5.zip"}]}
                for old in run.get("revision_history", [])
            ]
    if run.get("validation_policy"):
        result.update(validation_policy=run["validation_policy"], validation_mode=run.get("validation_mode", "auto"))
        if run.get("h5_base"):
            result["h5_base"] = run["h5_base"]
        summary = run.get("validation_summary", {})
        if summary.get("attempt") == run.get("attempt", 1):
            result["validation_summary"] = {key: value for key, value in summary.items() if key != "attempt"}
        elif include_details:
            from app.services.workflow.recovery_scope import last_event
            if review := last_event(run, "recovery_review_saved"):
                result["validation_summary"] = review["summary"]
    if after_event is not None:
        result.update(event_page(run, after_event, event_limit))
    if run.get("task_route"):
        result["routing_reason"] = _text(run["task_route"].get("reason"), 1000)
    package = run.get("package_policy") == "h5-v1" and run["stage"] == "test"
    if public_url and run["status"] == "completed" and (result["execution_mode"] == "standalone" or package):
        result["delivery"] = _standalone_delivery(run, public_url)
    if public_url and run["status"] in {"failed", "cancelled", "interrupted"} and run["artifacts"]:
        # 失败与交付是两件事。不给未验收的文件打交付标记，也不要求调用方为了取件恢复运行。
        result["artifact_access"] = {
            "generated_image_count": sum(is_generated_image(item) for item in run["artifacts"]),
            "tool": "query_artifacts", "arguments": {"run_id": run["id"]},
            "guidance": "可直接领取已保存的文件，无需恢复或重新生图。只取生成图加 generated_images_only=true；终端没有 MCP 令牌时加 temporary_download=true。",
        }
    if not include_details:
        return result
    # 历史事件仍可完整翻页，但本次明细只能引用本轮实际读取的技能和导入证据。
    if start := run.get("revision_start_seq"):
        run = {**run, "events": [event for event in run["events"] if event["seq"] > start]}
    if run.get("baseline_receipt"):
        result["baseline_receipt"] = run["baseline_receipt"]
    if run.get("milestones"):
        # 重新提交以最后一次验收通过的版本为准，不返回已作废的证据。
        latest = {e["data"]["index"]: e["data"] for e in run["events"] if e["type"] == "milestone_submitted"}
        result["milestone_receipts"] = [latest[i] for i in range(run["milestone_index"]) if i in latest]
    result.update(skill_selection=run.get("skill_selection"), skill_snapshot=run.get("skill_snapshot", []))
    # 远程协调者也能核对实际读取版本；不返回工具正文或配套资源的完整输入清单。
    reads = {(event["data"].get("path"), event["data"].get("sha256")): event["data"]
             for event in run["events"] if event["type"] == "skill_read"}
    result["skill_reads"] = [{key: value.get(key) for key in ("path", "sha256", "version", "frozen")}
                             for value in reads.values() if work_path(value.get("path"))]
    baseline = next((event["data"] for event in reversed(run["events"])
                     if event["type"] == "import_baseline_checked"), None)
    if baseline is not None:
        result["import_baseline"] = {
            "ready": baseline.get("ready") is True,
            "development_ready": baseline.get("development_ready", baseline.get("ready")) is True,
            "browser_report": _text(baseline.get("browser_report"), 200),
            "has_ad_sdk_warnings": any(item.get("kind") == "external_ad_sdk" for item in baseline.get("warnings", [])),
        }
    return result


def _public_diagnostics(fields: dict) -> dict:
    """诊断中的名称和调用标识不能夹带参数；网页沿用原有活动投影。"""
    result = dict(fields)
    for key in ("tool", "call_id", "provider", "model", "gateway", "phase", "error_type", "upstream_request_id"):
        if key in result and not re.fullmatch(r"[a-zA-Z0-9_.:-]{1,160}", _text(result[key], 161)):
            del result[key]
    if "command" in result and not validation_command(result["command"]):
        del result["command"]
    if "path" in result and not work_path(result["path"]):
        del result["path"]
    if "sha256" in result and not re.fullmatch(r"[a-fA-F0-9]{64}", _text(result["sha256"], 65)):
        del result["sha256"]
    return result


def event_page(run: dict, after: int, limit: int) -> dict:
    """从首个大于游标的持久序号开始，仅读取当前页，不复制整份剩余历史。"""
    history = run["events"]
    start = bisect_right(history, after, key=itemgetter("seq"))
    events = []
    for index in range(start, min(start + limit, len(history))):
        item = history[index]
        kind, data = item["type"], item.get("data") or {}
        record = {"seq": item["seq"], "time": item.get("time"), "type": kind,
                  "message": _notice(item.get("message"), 1000, "运行事件")}
        if kind in FILE_WORK or kind in {"image_generation_started", "image_model_unavailable"}:
            # 取材只显示工作区目标，不返回来源 ZIP、包内路径、工具参数或图片响应。
            keys = ("path", "sha256", "tool", "call_id")
            if kind.startswith("image_"):
                keys += ("gateway", "model")
            fields = _public_diagnostics({key: data[key] for key in keys if key in data})
            if type(data.get("reused")) is bool:
                fields["reused"] = data["reused"]
            record["data"] = fields
        elif kind in {"interpreter_read", "interpreter_completed", "interpreter_unavailable"}:
            keys = ("tool", "call_id", "success", "elapsed_ms", "bytes", "reads")
            record["data"] = _public_diagnostics({key: data[key] for key in keys if key in data})
        elif kind in {"milestone_started", "milestone_completed", "milestone_submitted"}:
            record["data"] = {key: data[key] for key in EXECUTION_FIELDS if key in data}
        elif kind in {"original_motion_inspected", "original_motion_planned", "original_motion_probed"}:
            # 远程只返回范围、版本和数量，完整截图与报告按项目授权领取。
            plan = data.get("plan", data)
            record["data"] = {k: data[k] for k in ("counts", "attempt", "exit_code", "build_sha256") if k in data}
            if work_path(data.get("directory")):
                record["data"]["directory"] = data["directory"]
            if "total" in plan:
                record["data"]["total"] = plan["total"]
            if "keys" in plan:
                record["data"].update(scenes=len(plan["keys"]), excluded=len(plan["outside"]),
                                      unsampled=len(plan.get("unsampled", ())))
            if "files" in data:
                record["data"]["frames"] = len(data["files"]) - 1
        elif kind in READ_WORK:
            # 只公开实际读取范围和数量，隐藏来源、查询条件和返回内容。
            fields = {k: data[k] for k in ("offset", "end", "matched_entries", "returned")
                      if type(data.get(k)) is int and data[k] >= 0}
            if type(data.get("reused")) is bool:
                fields["reused"] = data["reused"]
            if fields:
                record["data"] = fields
        elif kind == "resumed" and data:
            # 模型与来源可按轮次核对，只公开恢复信息，保留旧事件的原有形状。
            keys = ("attempt", "previous_model_provider", "previous_model_id", "model_provider", "model_id", "model_changed")
            record["data"] = {key: item["data"][key] for key in keys if key in item["data"]}
        elif kind in {"phase_started", "visual_context_compacted", "model_started", "model_completed", "model_error",
                      "failed", "interrupted", "tool_started", "tool_error", "validation_started", "validation_completed",
                      "validation_reused", "graph_segment_started", "graph_budget_warning", "graph_budget_stopped"}:
            fields = _public_diagnostics(diagnostic_fields(history, index))
            if kind in {"failed", "interrupted", "graph_budget_stopped"} and graph_stalled(data, record["message"]):
                fields["error_kind"] = "graph_stalled"
            elif kind == "tool_error":
                fields["reason"] = tool_problem(data)
            elif kind in {"validation_completed", "validation_reused"}:
                if kind == "validation_reused" or data.get("reused") or data.get("reused_from_attempt") is not None:
                    fields["reused"] = True
            if fields:
                record["data"] = fields
        events.append(record)
    cursor = events[-1]["seq"] if events else after
    return {"events": events, "next_event_cursor": cursor,
            "has_more_events": (cursor < run["_event_cursor"] if "_event_cursor" in run
                                else start + len(events) < len(history))}


def artifact_view(run_id: str, artifact: dict, public_url: str) -> dict:
    """文件通过专用认证入口交付；不返回无鉴权的旧 REST 链接或服务端绝对路径。"""
    result = {key: artifact.get(key) for key in ("id", "name", "path", "kind", "size", "sha256", "provenance")}
    if "preview" in artifact:
        result["preview"] = artifact["preview"]
    if "replaces_artifact_id" in artifact:
        result.update(replaces_artifact_id=artifact["replaces_artifact_id"], replaces_sha256=artifact["replaces_sha256"])
    result["download_url"] = f"{public_url.rstrip('/')}/artifacts/{run_id}/{artifact['id']}"
    result["authentication"] = "下载时携带与 MCP 相同的 Authorization: Bearer 令牌"
    return result


def _standalone_delivery(run: dict, public_url: str) -> dict:
    """直接交付当前运行的主包和报告，完整清单仍可按原顺序查询。"""
    report = f"workflow/{run['stage']}.md"

    def priority(artifact: dict) -> int:
        path = artifact["path"]
        if run.get("game_delivery") or run.get("package_policy") == "h5-v1":
            if path == "releases/game-h5.zip":
                return -1
            if path in {"releases/package-report.json", "releases/delivery.json"}:
                return 1
        if path == "releases/modified-project.zip":
            return 0
        if path.startswith("releases/") and path.endswith(".zip"):
            return 1
        if path in {report, "workflow/art-manifest.json"}:
            return 2
        return 4 if path.startswith("evidence/") else 3

    # 正式快照才进入快捷取件，且回执不展开调试对话或大量辅助文件。
    artifacts = run["artifacts"]
    deliverables = (item for item in artifacts if not item.get("preview"))
    items = sorted(deliverables, key=priority)[:8]
    result = {"method": "GET", "items": [artifact_view(run["id"], item, public_url) for item in items],
              "has_more": len(artifacts) > len(items)}
    if ((run.get("game_delivery") or run.get("package_policy") == "h5-v1")
            and any(item["path"] == "releases/game-h5.zip" for item in items)):
        # 摘要不含执行器私有字段。按签收的来源和阶段还原归档方式，后续独立任务不继承。
        origin = (run.get("source_import") or {}).get("origin", {})
        browser_test = (run["stage"] == "test" and run.get("pipeline_id")
                        and (origin.get("unity_recovery") or origin.get("three_recovery")))
        if check := run.get("delivery_check"):
            result["verification"] = check["verification"]
            result["build_sha256"] = check["build_sha256"]
        elif run["stage"] == "art":
            result["verification"] = "art-preview"
        elif run.get("verification") == "basic" and not browser_test:
            result["verification"] = "build_only"
        else:
            result["verification"] = "import:check"
        if run.get("execution_mode") == "standalone" and public_url.rstrip("/").endswith("/mcp"):
            # 只给稳定的网页登录入口，MCP 响应里不包含会话、短期预览票据或令牌。
            site = public_url.rstrip("/").removesuffix("/mcp")
            result["play_url"] = f"{site}/api/workflow/runs/{run['id']}/play"
            result["play_authentication"] = "在已登录 Game Agent 的浏览器中打开，未公开发布"
        elif browser_test and public_url.rstrip("/").endswith("/mcp"):
            # 流水线项目走工作台现有的登录预览，不能复用仅供独立任务使用的运行入口。
            site = public_url.rstrip("/").removesuffix("/mcp")
            result["play_url"] = f"{site}/api/workflow/projects/{run['project_id']}/preview/index.html"
            result["play_authentication"] = "在已登录 Game Agent 的浏览器中预览当前项目，未公开发布"
    return result


def artifact_file(run_id: str, artifact_id: str, allowed_projects: Collection[str]) -> tuple[dict, Path]:
    """授权后复用引擎的路径与快照哈希检查，读取和下载共用同一入口。"""
    run = artifact_index(run_id, allowed_projects)
    return engine.verified_artifact(run, artifact_id)


def text_page(path: Path, offset: int, limit: int) -> dict:
    """按字符分页读取 UTF-8 文本；分块跳过前缀，避免整份大文件进入内存。"""
    with path.open(encoding="utf-8", errors="replace") as source:
        remaining = offset
        while remaining:
            skipped = source.read(min(remaining, 8192))
            if not skipped:
                break
            remaining -= len(skipped)
        content = source.read(limit + 1)
    start = offset - remaining
    return {"text": content[:limit], "text_offset": start, "next_text_offset": start + len(content[:limit]),
            "has_more_text": len(content) > limit}
