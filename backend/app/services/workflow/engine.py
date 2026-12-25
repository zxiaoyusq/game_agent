"""工作流业务入口，协调项目、单次运行、交接验收及发布。

项目和运行状态在 PostgreSQL 中一同提交，LangGraph 检查点独立保存。
只允许 games/ 中明确指定的项目工作区，参考资料与 Skill 通过单独只读工具访问。
"""

import asyncio
import hashlib
import io
import json
import shutil
from collections import Counter
from functools import partial
from pathlib import Path

from deepagents import create_deep_agent

from app.config import DATA_DIR, KNOWLEDGE_DIR
from app.database import OwnershipLost, offline_test_mode
from app.services import documents
from app.services.game_deletion_receipts import ensure_workspace_not_deleting, pending_projects, pending_run_ids
from app.services.workflow import workspace as workspace_files
from app.services.workflow import (
    agent_runner, artifact_snapshots, execution_plan, handoff, milestones, model_runtime, projects, run_store, runs,
    skill_inputs, validation, verification_reuse,
)
from app.services.workflow.artifact_privacy import RetiredArtifacts
# 保留原有产物构造入口，旧调用方仍可经引擎访问。
from app.services.workflow.artifact_snapshots import artifact_record, art_snapshot
from app.services.workflow.codex_model import CodexChatModel, inspect_runtime
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.ownership import ACTIVE, OWNED, require_owner
from app.services.workflow.project_list import read_run_summary
from app.services.workflow.prompts import build_run_prompts
from app.services.workflow.execution_budget import GraphStalled
from app.services.workflow.run_requests import RunRequest, prepare_run
from app.services.workflow.runs import ACTIVE_ATTEMPTS as _ACTIVE_ATTEMPTS, LOCK, WORKERS, now, run_control
from app.services.workflow.skill_routing import plan_skill_selection
from app.services.workflow.skill_inputs import freeze_skill_inputs
from app.services.workflow.stages import STAGE_IDS, STAGES
from app.services.workflow.submissions import describe_submission, find_submission
from app.services.workflow.templates import ProductionPlan
from app.services.workflow.transitions import change_pipeline, change_status, edit_project
from app.services.workflow.tools import create_tool_guard, create_workflow_tools
from app.services.workflow import runnable
from app.services.workflow.verification_policy import attempt_validations, delivery_fields, run_only, simple_delivery, recovery_smoke
# 兼容原有路由及调用方；校验与文件实现已迁移到独立模块。
from app.services.workflow.validation import (
    ASSET_SUFFIXES, PROCEDURAL_SUFFIXES, read_frozen_knowledge, required_validations,
    verify_art_manifest, verify_knowledge_reads, verify_skill_reads,
    verify_code_handoff, verify_validation_evidence, written_file_evidence,
)
from app.services.workflow.workspace import checked_child, run_workspace_io, snapshot, source_fingerprint

ROOT = Path(__file__).resolve().parents[4]
STORE = DATA_DIR / "workflow"

agent_runner.register_profiles()


def _validate_identifier(identifier: str) -> None:
    """所有标识先检查格式，避免文件 API 通过路径穿越读取任意状态。"""
    if not identifier or any(char not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for char in identifier):
        raise ValueError("无效的记录标识")


def _with_source_profile(project: dict) -> dict:
    """项目列表和单项详情沿用相同的导入工程补充规则。"""
    if project.get("source_import"):
        from app.services.workflow.project_imports import with_engine_profile
        project["source_import"] = with_engine_profile(ROOT, project["source_import"])
    return project


def load(kind: str, identifier: str, *, execution: bool = False) -> dict:
    _validate_identifier(identifier)
    if kind == "runs":
        if execution:
            return run_store.execution_run(run_key(identifier))
        return run_store.load(run_key(identifier))
    if kind == "projects":
        return _with_source_profile(documents.read(documents.project_key(STORE, identifier)))
    return documents.read(STORE / kind / f"{identifier}.json")


def save(kind: str, value: dict) -> None:
    """串行保存完整业务记录，运行和项目由各自的存储模块处理。"""
    with LOCK:
        identifier = value["id"]
        if kind == "runs":
            run_store.save(run_key(identifier), value)
        elif kind == "projects":
            documents.write(documents.project_key(STORE, identifier), value)
        else:
            documents.write(STORE / kind / f"{identifier}.json", value)


def event_entry(kind: str, message: str, data: dict | None = None) -> dict:
    """序号由数据库在提交时分配，时间和展示用载荷在入口冻结。"""
    return {"time": now(), "type": kind, "message": message, "data": compact_event(kind, data or {})}


def run_key(run_id: str) -> run_store.RunKey:
    return runs.run_key(STORE, run_id)


# 兼容调用方使用的旧事件构造入口。
_event_entry = event_entry


def event(run_id: str, kind: str, message: str, data: dict | None = None) -> None:
    """只追加本次事件，同时更新最新活动时间与查询摘要。"""
    with LOCK:
        entry = event_entry(kind, message, data)
        fields = {"updated_at": entry["time"]}
        if kind == "package_plan_saved" and data:
            # 增量续做隔离历史事件，只沿用工具已登记的摘要，构建时仍核对清单全文及资源哈希。
            fields["package_plan_sha256"] = data["sha256"]
        if kind == "recovery_review_saved" and data:
            # 轻量轮询也能取到最近一轮范围，无需加载整段历史和图片。
            fields["validation_summary"] = {"attempt": data["attempt"], **data["summary"]}
        run_store.update(run_key(run_id), fields, entry)


def resolve_workspace(relative: str) -> Path:
    """保留现有入口，显式传递项目根目录给路径校验模块。"""
    return workspace_files.resolve_workspace(ROOT, relative)


def list_projects(*, include_preview: bool = True) -> list[dict]:
    """网页保持预览字段，MCP 和启动恢复只取所需元数据，跳过游戏目录扫描。"""
    with LOCK:
        records = documents.read_projects(STORE)
        receipts = None
        if include_preview and not offline_test_mode():
            from app.services.workflow.unity_writeback import preview_receipts
            receipts = preview_receipts({p["id"] for p in records.values()
                                         if (p.get("source_import") or {}).get("engine") == "static-web"})
        projects = {}
        for project_id, project in records.items():
            _validate_identifier(project_id)
            project = _with_source_profile(project)
            projects[project_id] = _with_preview(project_id, project, receipts) if include_preview else project
        # 待清理项目继续显示重试入口，避免部分删除后失去唯一可见操作路径。
        projects.update(pending_projects(STORE))
        return sorted(projects.values(), key=lambda project: project["created_at"], reverse=True)


def get_project(identifier: str) -> dict:
    return _with_preview(identifier, load("projects", identifier))


def project_activity_snapshot(identifier: str, cursors: dict):
    """项目阶段和运行进度取自同一快照，离开事务后再访问游戏文件。"""
    from app.services.workflow.activity_snapshot import read_activity
    _validate_identifier(identifier)
    project, runs, metrics = read_activity(STORE, identifier, cursors)
    return _with_preview(identifier, _with_source_profile(project)), runs, metrics


def _with_preview(identifier: str, project: dict, receipts: dict[str, dict] | None = None) -> dict:
    from app.services.workflow.preview import describe_preview
    base, entry = preview_location(project, receipts=receipts)
    project["preview"] = describe_preview(identifier, base, entry)
    project["preview_url"] = project["preview"]["url"]
    return project


def preview_location(project: dict, *, receipts: dict[str, dict] | None = None) -> tuple[Path, str]:
    """新项目按冻结的框架入口定位 Web 构建；旧项目维持原有目录回退。"""
    workspace = resolve_workspace(project["workspace"])
    profile = project.get("production_profile")
    if profile:
        relative = profile["framework"]["preview_entry"]
        raw = Path(relative)
        if raw.is_absolute() or ".." in raw.parts or not raw.name:
            raise ValueError("框架预览入口必须是工作区内的相对文件路径")
        target = checked_child(workspace, relative)
        if (project.get("source_import") or {}).get("engine") == "static-web":
            from app.services.workflow.unity_writeback import private_preview
            verified = private_preview(project["id"], target, receipts=receipts)
            if verified:
                return verified
        return target.parent, target.name
    base = workspace / "dist" if (workspace / "dist" / "index.html").is_file() else workspace
    return base, "index.html"


def normalize_reference(path: str) -> str:
    """保留参考路径入口，统一使用工作区模块的目录边界检查。"""
    return workspace_files.normalize_reference(ROOT, path)


def validate_plan(value: dict) -> dict:
    """提交时发现失效 Skill，避免执行到美术阶段才发现配置无法使用。"""
    # 省略自动选型的字段，保留旧模板及相同 request_id 的原始提交摘要。
    plan = ProductionPlan.model_validate(value).model_dump(exclude_none=True)
    available = {item["path"] for item in list_skills()}
    for stage in plan["stages"].values():
        missing = set(stage["skill_paths"]) - available
        if missing:
            raise ValueError("模板中的 Skill 不存在：" + "、".join(sorted(missing)))
    return plan


def create_project(name: str, brief: str | dict, workspace: str | None, references: list[str],
                   genre_id: str | None = None, framework_id: str | None = None, knowledge_paths: list[str] | None = None,
                   *, request_id: str | None = None, request_scope: str = "rest",
                   model_provider: str = "codex-login", model_id: str | None = None,
                   production_plan: dict | None = None, source_import: dict | None = None,
                   source_url: str | None = None, web_source_owner: str | None = None,
                   auto_capture: bool = False, link_action: str | None = None, unity_upload: bool = False) -> dict:
    """网页与 MCP 共用项目提交、补源与重放流程。"""
    request = projects.ProjectRequest(name, brief, workspace, references, genre_id, framework_id, knowledge_paths,
                                      request_id=request_id, request_scope=request_scope, model_provider=model_provider,
                                      model_id=model_id, production_plan=production_plan, source_import=source_import,
                                      source_url=source_url, web_source_owner=web_source_owner, auto_capture=auto_capture,
                                      link_action=link_action, unity_upload=unity_upload)
    return projects.create_project(request, root=ROOT, store=STORE, lock=LOCK, now=now, get_project=get_project,
                                   preview_location=preview_location, validate_plan=validate_plan)


def list_skills() -> list[dict]:
    return skill_inputs.list_skills(KNOWLEDGE_DIR)


def project_runs(project_id: str) -> list[dict]:
    load("projects", project_id)
    # 只回放当前项目的完整事件和用量记录。
    records = []
    for key in run_store.keys(STORE / "runs", project_id=project_id):
        try:
            records.append(run_store.load(key))
        except FileNotFoundError:
            # 查出 ID 后该项目仍可能删除历史记录，读取下一条即可。
            continue
    return sorted(records, key=lambda item: item["created_at"], reverse=True)


def set_status(run_id: str, status: str, *, ended_at: str | None = None, event_entry: dict | None = None, **fields) -> dict:
    with LOCK:
        key = run_key(run_id)
        # 运行归属不可变，只用它确定锁定顺序。状态与产物在事务内重新读取。
        project_id = run_store.identity(key)["project_id"]
        with edit_project(STORE, project_id) as (project, db):
            # 同一状态变更只取一个时间，避免把准备事件计入首个活跃区间之前的旧日志。
            stamp = now()
            if event_entry is not None:
                event_entry = {**event_entry, "time": stamp}
            return change_status(db, project, key, status, stamp, ended_at=ended_at,
                                 event_entry=event_entry, **fields)


def ensure_workspace_available(project: dict, *, exclude_run: str | None = None, writeback_id: str | None = None) -> None:
    """同一真实目录和父子目录共用互斥边界，不能靠不同路径拼写绕过。"""
    workspace = resolve_workspace(project["workspace"])
    from app.services.workflow.project_list import has_active_run
    from app.services.workflow.unity_writeback import check_pending
    ensure_workspace_not_deleting(ROOT, STORE, workspace)
    # 重叠项目共用一次运行状态查询，互斥检查不生成预览也不回放历史。
    overlapping = set()
    records = documents.read_projects(STORE, fields=("id", "workspace", "pipeline"))
    for other in records.values():
        other_workspace = resolve_workspace(other["workspace"])
        if not (workspace.is_relative_to(other_workspace) or other_workspace.is_relative_to(workspace)):
            continue
        other_id = other["id"]
        _validate_identifier(other_id)
        check_pending(other_id, writeback_id if other_id == project["id"] else None)
        if other_id != project["id"] and other.get("pipeline", {}).get("status") in OWNED:
            raise ValueError("该工作区已由另一个全流程任务占用，请先完成或取消该任务")
        overlapping.add(other_id)
    if has_active_run(STORE / "runs", overlapping, exclude_run):
        raise ValueError("该工作区或其父子目录已有运行中的任务，请先等待或取消")


def verify_confirmed_dependencies(project: dict, stage_id: str) -> dict[str, str]:
    """确认、发布和启动下游运行时都重新读取证据。"""
    return handoff.verify_dependencies(project, stage_id, workspace=resolve_workspace(project["workspace"]),
                                       store=STORE, load_run=partial(load, "runs"), verify_snapshot=_verify_snapshot)


def preview_skill_selection(project_id: str, stage_id: str, prompt: str = "", skill_paths: list[str] | None = None,
                            *, skill_mode: str = "auto", excluded_skill_paths: list[str] | None = None,
                            execution_mode: str = "workflow") -> dict:
    """页面和远程工具共用只读路由，不能通过预览修改运行或阶段状态。"""
    return plan_skill_selection(load("projects", project_id), stage_id, prompt, list_skills(),
                                mode=skill_mode, include_paths=skill_paths, exclude_paths=excluded_skill_paths,
                                execution_mode=execution_mode)


def start_run(project_id: str, stage_id: str, prompt: str = "", skill_paths: list[str] | None = None,
              *, skill_mode: str = "auto", excluded_skill_paths: list[str] | None = None,
              request_id: str | None = None, request_scope: str = "rest",
              model_provider: str | None = None, model_id: str | None = None,
              pipeline_id: str | None = None, execution_mode: str = "workflow", task_route: dict | None = None,
              runtime_only: bool = False, execution: dict | None = None, standalone_source: dict | None = None) -> dict:
    """提交阶段并立即返回；请求标识随运行落盘，客户端重试只取回原运行。"""
    request = RunRequest(
        project_id=project_id, stage_id=stage_id, prompt=prompt, skill_paths=skill_paths, skill_mode=skill_mode,
        excluded_skill_paths=excluded_skill_paths, request_id=request_id, request_scope=request_scope,
        model_provider=model_provider, model_id=model_id, pipeline_id=pipeline_id, execution_mode=execution_mode,
        task_route=task_route, runtime_only=runtime_only, execution=execution, standalone_source=standalone_source,
    )
    submission = request.submission()
    standalone = request.standalone
    with LOCK:
        project = load("projects", project_id)
        if runtime_only and (project.get("source_import") or {}).get("engine") != "static-web":
            raise ValueError("原包只读试玩需要已导入的静态游戏工程")
        previous = find_submission(STORE / "runs", submission)
        if previous:
            return load("runs", previous["id"])
        if standalone:
            ensure_workspace_not_deleting(ROOT, STORE, resolve_workspace(project["workspace"]))
        else:
            require_owner(project, pipeline_id)
        if stage_id not in STAGE_IDS:
            raise ValueError("未知研发阶段")
        from app.services.workflow.project_engines import restrict_stage
        restrict_stage(project.get("source_import"), stage_id, standalone=standalone)
        model_selection = model_runtime.validate_selection(model_provider or project.get("model_provider", "codex-login"),
                                                            model_id or project.get("model_id", model_runtime.LEGACY_CODEX_MODEL))
        index = STAGE_IDS.index(stage_id)
        inherited_art = {}
        if not standalone:
            ensure_workspace_available(project)
            inherited_art = verify_confirmed_dependencies(project, stage_id)
        # 运行时重新选择并冻结，不能信任浏览器缓存的建议或把历史选择套给新阶段。
        available_skills = list_skills()
        run = prepare_run(request, project, model=model_selection, skills=available_skills, submission=submission,
                          inherited_art=inherited_art, load_run=partial(load, "runs"))
        # 只在创建运行时启用新上下文。已有检查点继续保留当时的工具和冻结输入。
        references = project.get("references", [])
        if run.get("three_recovery") and stage_id == "code":
            # 已验签并交接到工程的图片可直接按短路径读取，不再重复枚举远端参考目录。
            copied = {item["reference"] for item in run["three_recovery"]["assets"]}
            references = [path for path in references if path not in copied]
        run.update(context_version=2, references=list(references))
        # 技能与配套文本归档到输入目录，模型按需读取；不把整个技能库注入上下文。
        run.update(freeze_skill_inputs(run["skill_paths"], available_skills, KNOWLEDGE_DIR,
                                       STORE / "inputs" / run["id"] / "skills",
                                       progressive=True, full_paths=skill_paths or ()))
        # 初始事件与运行、正式阶段一并提交，事务失败不留下无法继续的排队任务。
        message = "独立任务已入队，将在当前工程副本中执行" if standalone else "阶段任务已入队，所有下游确认已失效"
        run["events"] = [
            event_entry("queued", message),
            event_entry("skills_selected", "已按品类、技术框架与当前阶段确定 Skill 并冻结版本",
                         {"selection": run["skill_selection"], "snapshot": run["skill_snapshot"]}),
        ]
        run["updated_at"] = run["events"][-1]["time"]
        with edit_project(STORE, project_id, expected=project) as (current, db):
            if not standalone:
                for stage in current["stages"][index:]:
                    stage.update(status="pending", run_id=None, confirmed_at=None)
                current["stages"][index].update(status="queued", run_id=run["id"])
                if stage_id == "test":
                    current["stages"][index]["label"] = ("双端试玩与交付" if recovery_smoke(run) else
                                                        "构建交付" if run_only(run) else dict(STAGES)["test"])
                if pipeline_id:
                    # 计划与阶段同时指向新运行，取消和派发失败时都不会再指向上一阶段。
                    change_pipeline(current, now(), current_stage=stage_id, run_id=run["id"])
            run_store.save(run_key(run["id"]), run, transaction=db)
        runs.dispatch_worker(STORE, run["id"], 1, partial(start_worker, run["id"]))
        return load("runs", run["id"])


def start_worker(run_id: str, *, resume: bool = False, attempt: int = 1) -> None:
    runs.start_worker(STORE, run_id, execute=execute_run, resume=resume, attempt=attempt)


def _skill_directory(run: dict) -> Path:
    """旧任务的冻结输入保持原样，续做与该版本的断点恢复共用一套独立技能快照。"""
    folder = f"skills-revision-{run['revision_count']}" if run.get("revision_count") else "skills"
    return STORE / "inputs" / run["id"] / folder


def revise_standalone(run: dict, project: dict, last: int, submission: dict, *, revision_brief: str,
                      model_provider: str | None = None, model_id: str | None = None,
                      routed_receipt: dict | None = None, execution: dict | None = None) -> dict:
    """在控制锁内将签收的 H5 副本交给同一运行的下一轮编码，保留旧交付及原提交身份。"""
    from app.services.workflow import ownership, runtime_storage, standalone
    from app.services.workflow.project_engines import restrict_stage

    archive = ownership.revision_source(run)
    if not archive or not revision_brief.strip():
        raise ValueError("仅已完成且有工程交付的静态 H5 独立任务可提交增量需求")
    run_id = run["id"]
    source = run["source_import"]
    restrict_stage(source, "code", standalone=True)
    ensure_workspace_not_deleting(ROOT, STORE, resolve_workspace(project["workspace"]))
    verified_artifact(run, archive["id"])
    workspace = standalone.revision_workspace(runtime_storage.run_storage(STORE, run_id), source)
    provider = model_provider or run.get("provider", "codex-login")
    model = model_id or run.get("model", model_runtime.LEGACY_CODEX_MODEL)
    model_runtime.validate_selection(provider, model)
    skills = list_skills()
    selection = plan_skill_selection({**project, "source_import": source, "link_pipeline": False},
                                     "code", revision_brief, skills, execution_mode="standalone")
    history = list(run.get("revision_history", []))
    history.append({k: run.get(k) for k in ("stage", "prompt", "summary", "model", "provider", "updated_at",
                                           "artifacts", "skill_paths", "skill_snapshot", "initial_snapshot")}
                   | {"attempt": run.get("attempt", 1)})
    attempt, version = run.get("attempt", 1) + 1, len(history)
    # 仅本轮调用新线程，旧检查点和会话记录不变。失败后的普通恢复继续使用这个线程。
    fields = dict(stage="code", attempt=attempt, revision_count=version, revision_history=history,
                  revision_start_seq=last, checkpoint_thread_id=f"{run_id}:revision:{version}",
                  provider=provider, model=model, prompt=revision_brief, revision_brief=revision_brief,
                  package_policy="h5-v1", auto_publish=False,
                  execution_mode="standalone", source_import=source,
                  initial_snapshot=snapshot(workspace), context_version=2,
                  skill_paths=selection["selected_paths"], skill_selection=selection,
                  task_route=None, include_art=bool(selection["context"].get("include_art")),
                  interpreter_reason=None, baseline_path=None, baseline_receipt=None, link_brand=None,
                  last_error=None, milestone_snapshot=None,
                  milestones=[], milestone_index=0, milestone_start_seq=last,
                  progress=0, summary="", error=None, artifacts=[], interrupts=[], pending_answers={},
                  resumptions=[*run.get("resumptions", []), submission])
    # 增量续做复用旧记录。旧工厂自动写入的广告占位策略不属于本轮用户需求。
    if "ad_policy" in run:
        fields["ad_policy"] = None
    # 续做使用本轮需求的验证范围，签收及工具清单仍与原任务关联。
    execution_plan.configure(fields, project, execution)
    entry = event_entry("resumed", "在原独立任务上继续开发，保留上版交付", {
        "attempt": attempt, "revision_count": version, "previous_stage": run["stage"],
        "source_archive_sha256": archive["sha256"], "model_provider": provider, "model_id": model})
    directory = _skill_directory({**fields, "id": run_id})
    fields.update(freeze_skill_inputs(fields["skill_paths"], skills, KNOWLEDGE_DIR, directory, progressive=True))
    try:
        with edit_project(STORE, project["id"], expected=project) as (current, db):
            change_status(db, current, run_key(run_id), "queued", entry["time"], expected=run,
                          event_entry=entry, **fields)
            current.setdefault("remote_operations", []).append(routed_receipt or {**submission, "operation": "resume_task"})
    except Exception:
        shutil.rmtree(directory, ignore_errors=True)
        raise
    runs.dispatch_worker(STORE, run_id, attempt, partial(start_worker, run_id, attempt=attempt))
    return run_store.execution_run(run_key(run_id))


async def cancel_pipeline(project_id: str, *, target_run: dict | None = None, expected_target: dict | None = None,
                          control_receipt: dict | None = None) -> dict:
    """网页、MCP 和运行入口使用相同的计划停止逻辑，停止后返回最新项目。"""
    stop = partial(runs.stop_run_attempt, STORE, event=event, set_status=set_status)
    await runs.cancel_pipeline(STORE, project_id, load=load, stop_run=stop,
                               target_run=target_run, expected_target=expected_target, control_receipt=control_receipt)
    return await asyncio.to_thread(get_project, project_id)


async def cancel_run(run_id: str, *, expected_attempt: int | None = None) -> dict:
    """按执行次数取消；远程重试允许读取终态，过期请求不能跟随检查点恢复。"""
    run = run_store.fields(run_key(run_id), runs.CONTROL_FIELDS)
    attempt = run.get("attempt", 1)
    if expected_attempt is not None and expected_attempt != attempt:
        raise ValueError(f"取消请求指定第 {expected_attempt} 次执行，当前为第 {attempt} 次。"
                         "请刷新运行状态，确认要取消当前执行后再传入对应的 expected_attempt")
    if run["status"] not in ACTIVE | {"awaiting_input"}:
        if expected_attempt is not None:
            return await asyncio.to_thread(load, "runs", run_id)
        raise ValueError("只有排队或运行中的任务可以取消")
    if run.get("execution_mode") != "standalone":
        owner = load("projects", run["project_id"]).get("pipeline", {})
        if owner.get("status") in OWNED and (run.get("pipeline_id") or owner.get("run_id") == run_id):
            await cancel_pipeline(run["project_id"], target_run=run)
            return await asyncio.to_thread(load, "runs", run_id)
    return await stop_run_attempt(run)


async def stop_run_attempt(run: dict) -> dict:
    await runs.stop_run_attempt(STORE, run, event=event, set_status=set_status)
    # 仅单运行返回需要完整响应，等待任务清理和全量读取皆在锁外。
    return await asyncio.to_thread(load, "runs", run["id"])


def resume_run(run_id: str, *, request_id: str | None = None, request_scope: str = "rest",
               pipeline_id: str | None = None, control_receipt: dict | None = None,
               resume_plan: bool = False, model_provider: str | None = None, model_id: str | None = None,
               motion_samples: list[str] | None = None) -> dict:
    """在原线程和工作区开启下一轮，可以显式选择模型；省略的字段沿用上一轮。"""
    # 只用请求中给出的选择计算摘要，确保旧请求和换模后的网络重试均可重放。
    overrides = {key: value for key, value in (("model_provider", model_provider), ("model_id", model_id))
                 if value is not None}
    # 全流程控制回执属于计划，不能误当成单运行的恢复请求。
    submission = None if resume_plan else (
        control_receipt or describe_submission(request_id, request_scope, {"run_id": run_id, **overrides}))
    with LOCK:
        # 恢复预检只取身份、轮次和收据，返回结果时才回放一次历史。
        run = run_store.fields(run_key(run_id), (*runs.CONTROL_FIELDS, "active_spans", "resumptions",
                                                 "provider", "model", "error", "verification", "milestones", "runtime_only"))
        if submission:
            for previous in run.get("resumptions", []):
                if (previous["scope"], previous["request_id"]) == (submission["scope"], submission["request_id"]):
                    if previous["sha256"] != submission["sha256"]:
                        raise ValueError("request_id 已用于不同参数，请为新请求生成新的标识")
                    return load("runs", run_id)
        if run["status"] not in {"failed", "cancelled", "interrupted"}:
            raise ValueError("仅失败、取消或中断任务可以恢复")
        previous_provider = run.get("provider", "codex-login")
        previous_model = run.get("model", model_runtime.LEGACY_CODEX_MODEL)
        provider = overrides.get("model_provider", previous_provider)
        model = overrides.get("model_id", previous_model)
        if overrides:
            model_runtime.validate_selection(provider, model)
        project = load("projects", run["project_id"])
        if resume_plan:
            plan = project.get("pipeline") or {}
            if (not pipeline_id or plan.get("id") != pipeline_id or run.get("execution_mode") == "standalone"
                    or plan.get("status") not in {"cancelled", "failed", "interrupted"}):
                raise ValueError("全流程已变化，不能恢复旧阶段")
        if run.get("execution_mode") != "standalone":
            if not resume_plan:
                require_owner(project, pipeline_id)
            index = STAGE_IDS.index(run["stage"])
            if project["stages"][index]["run_id"] != run_id:
                raise ValueError("该任务已被新运行取代，不能恢复过期检查点")
            verify_confirmed_dependencies(project, run["stage"])
            ensure_workspace_available(project)
        resumptions = run.get("resumptions", []) + ([submission] if submission else [])
        attempt = run.get("attempt", 1) + 1
        changed = (provider, model) != (previous_provider, previous_model)
        motion = {"motion_samples": motion_samples, "inherited_samples": False} if motion_samples and resume_plan else {}
        entry = event_entry("resumed", "从原检查点恢复，沿用工作区及此前产物", {
            "attempt": attempt, "previous_model_provider": previous_provider, "previous_model_id": previous_model,
            "model_provider": provider, "model_id": model, "model_changed": changed, **motion,
        })
        # 在启动 worker 前一次保存轮次、实际身份、切换记录及去重收据，供进程重启后追溯。
        with edit_project(STORE, project["id"], expected=project) as (current, db):
            change_status(db, current, run_key(run_id), "queued", now(), expected=run, progress=0,
                          error=None, last_error=run.get("error"), attempt=attempt, provider=provider,
                          model=model, event_entry=entry, resumptions=resumptions, pipeline_id=pipeline_id,
                          **motion, **delivery_fields(run))
            if resume_plan:
                change_pipeline(current, now(), status="running", attempt=current["pipeline"].get("attempt", 1) + 1,
                                current_stage=run["stage"], run_id=run_id,
                                error=None, control_receipt=control_receipt, **({"motion_review": "sample", **motion} if motion else {}))
            elif control_receipt is not None:
                current.setdefault("remote_operations", []).append({**control_receipt, "operation": "resume_task"})
        runs.dispatch_worker(STORE, run_id, attempt, partial(start_worker, run_id, resume=True, attempt=attempt))
        return load("runs", run_id)


def confirm_stage(project_id: str, stage_id: str, note: str = "", *, pipeline_id: str | None = None,
                  control_receipt: dict | None = None) -> dict:
    with LOCK:
        project = load("projects", project_id)
        require_owner(project, pipeline_id)
        stage = next((item for item in project["stages"] if item["id"] == stage_id), None)
        if not stage or stage["status"] != "awaiting_confirmation":
            raise ValueError("该阶段尚无可确认的真实运行结果")
        run = load("runs", stage["run_id"])
        final_artifacts = [item for item in run["artifacts"] if not item.get("preview")]
        if not final_artifacts or run["status"] != "awaiting_confirmation":
            raise ValueError("阶段产物不完整，不能确认")
        if not simple_delivery(run):
            verify_knowledge_reads(run)
            if "skill_snapshot" in run:
                verify_skill_reads(run, STORE / "inputs" / run["id"] / "skills")
        if run["stage"] == "test":
            verify_confirmed_dependencies(project, "test")
        confirmed_inputs = {}
        if run["stage"] in {"code", "test"}:
            workspace = resolve_workspace(project["workspace"])
            inputs = workspace_files.source_snapshot(workspace)
            verify_validation_evidence(run, workspace, inputs=inputs,
                                       manifest_dir=STORE / "inputs" / run["id"] / "validation-sources")
            if run["stage"] == "code":
                # 保存通过实际验证的完整输入，后续不把补测脚本混入上游确认范围。
                confirmed_inputs["confirmed_source_snapshot"] = inputs
        retired = RetiredArtifacts.load(STORE)
        for artifact in final_artifacts:
            _verify_snapshot(run["id"], artifact, retired)
        reviewer = "pipeline" if pipeline_id else "user"
        entry = event_entry("confirmed", "按用户确认的全流程计划通过阶段校验" if pipeline_id else "用户确认了阶段产物",
                             {"note": note, "confirmed_by": reviewer})
        with edit_project(STORE, project_id, expected=project) as (current, db):
            stamp = now()
            change_status(db, current, run_key(run["id"]), "completed", stamp, expected=run,
                          event_entry=entry, progress=100, **confirmed_inputs)
            stage = next(item for item in current["stages"] if item["id"] == stage_id)
            stage.update(confirmed_at=stamp, confirmed_by=reviewer)
            if control_receipt is not None:
                current.setdefault("remote_operations", []).append(control_receipt)
        return get_project(project_id)


def _artifact_directory(run_id: str) -> Path:
    """使用当前工作流数据目录定位运行快照。"""
    return artifact_snapshots.artifact_directory(STORE, run_id)


def verified_artifact(run: dict, artifact_id: str) -> tuple[dict, Path]:
    """以同一份运行记录定位元数据和快照；远程调用传入刚通过项目鉴权的记录。"""
    artifact = next((item for item in run["artifacts"] if item["id"] == artifact_id), None)
    if not artifact:
        # 历史链接仍指向当时的原始字节，查找时不把旧包混入本次交付列表。
        artifact = next((item for old in reversed(run.get("revision_history", []))
                         for item in old["artifacts"] if item["id"] == artifact_id), None)
    if not artifact:
        raise FileNotFoundError("产物不存在")
    return artifact, _verify_snapshot(run["id"], artifact, RetiredArtifacts.load(STORE))


def _verify_snapshot(run_id: str, artifact: dict, retired: RetiredArtifacts) -> Path:
    """批量验收复用元数据和退役清单，每次操作仍逐个核对文件本身。"""
    if retired.matches(artifact["path"], artifact["sha256"]):
        raise FileNotFoundError("产物不存在")
    return artifact_snapshots.verify_snapshot(_artifact_directory(run_id), artifact)


def artifact_file(run_id: str, artifact_id: str) -> Path:
    return verified_artifact(load("runs", run_id), artifact_id)[1]


def publish_generated_preview(run_id: str, name: str, content: bytes) -> None:
    """仅由生图工具在独占写入成功后调用，不接收工作区文件或从事件反推图片。"""
    with LOCK:
        try:
            run = run_store.fields(run_key(run_id), ("stage", "status", "artifacts", "include_art"))
        except FileNotFoundError:
            # 单独装配生产工具时可以没有持久运行；不得凭工具参数创建伪运行。
            return
        if (run["stage"] != "art" and not run.get("include_art")) or run["status"] not in ACTIVE:
            raise ValueError("仅能给正在执行的美术运行发布生成图预览")
        digest = hashlib.sha256(content).hexdigest()
        record = art_snapshot(_artifact_directory(run_id), run_id, name, digest, io.BytesIO(content), "generated_asset")
        if any(item["id"] == record["id"] and item.get("preview") for item in run["artifacts"]):
            return
        # 同一版本在恢复时也只有一个入口；生成记录和真实字节从不交给模型自行声明。
        run["artifacts"] = [item for item in run["artifacts"] if item["id"] != record["id"]]
        run["artifacts"].append({**record, "preview": True})
        run_store.update(run_key(run_id), {"artifacts": run["artifacts"], "updated_at": now()})


def publish_project(project_id: str, slug: str, *, control_receipt: dict | None = None) -> dict:
    """发布已确认的测试构建，发布与同工作区任务启动共用一把锁。"""
    from app.services.workflow.publishing import publish_game

    with LOCK:
        project = load("projects", project_id)
        ensure_workspace_available(project)
        stage = next(item for item in project["stages"] if item["id"] == "test")
        if not stage.get("run_id"):
            raise ValueError("请先完成并确认测试阶段，再发布游戏")
        run = load("runs", stage["run_id"])
        # 同时检查归档副本，不能仅依赖工作区内可修改的报告。
        retired = RetiredArtifacts.load(STORE)
        for artifact in run.get("artifacts", []):
            _verify_snapshot(run["id"], artifact, retired)
        publication = publish_game(ROOT, resolve_workspace(project["workspace"]), project, run, slug,
                                   verify_dependencies=verify_confirmed_dependencies,
                                   manifest_dir=STORE / "inputs" / run["id"] / "validation-sources")
        # 文件发布由 publish_game 自行核对。成功后一次登记发布信息、事件及远程操作回执。
        entry = event_entry("game_published", "已发布通过验收的网页构建", publication)
        with edit_project(STORE, project_id, expected=project) as (current, db):
            current["publication"] = publication
            if control_receipt is not None:
                current.setdefault("remote_operations", []).append(control_receipt)
            run_store.update(run_key(run["id"]), {"updated_at": entry["time"]}, entry, transaction=db)
        return publication


def reconcile_artifact_provenance(run_id: str) -> dict:
    """为旧版运行补来源元数据；保持状态、产物内容和原哈希完全不变。"""
    with LOCK:
        run = load("runs", run_id)
        written = written_file_evidence(run)
        for artifact in run["artifacts"]:
            if "preview" in artifact:
                continue  # 生图工具直接归档的字节已有可信来源，不用旧版文本写入记录反推。
            artifact["provenance"] = "agent_edit" if written.get(artifact["path"]) == artifact["sha256"] else "workspace_observation"
        entry = event_entry("metadata_reconciled", "依据真实历史工具日志补齐产物来源；状态、正文和哈希保持不变", {
            "provenance": dict(Counter(item["provenance"] for item in run["artifacts"]))})
        run_store.update(run_key(run_id), {"artifacts": run["artifacts"], "updated_at": entry["time"]}, entry)
        return load("runs", run_id)


def collect_artifacts(run_id: str, workspace: Path, before: dict, *, include_source_archive: bool = True) -> list[dict]:
    """扫描结束后再读取运行证据，归档模块无需反向依赖引擎或访问运行数据库。"""
    after = snapshot(workspace)
    paths = [name for name, digest in after.items() if before.get(name) != digest]
    if not include_source_archive:
        # 未完成本轮交付时只归档诊断现场，不能捡起共享目录里旧运行留下的 ZIP。
        paths = [name for name in paths if name != "releases/modified-project.zip"]
    run = load("runs", run_id, execution=True)
    from app.services.workflow.import_tools import delivers_source_archive
    # 版本包由工厂单独归档。失败现场与最终汇总均保留已分发的下载 ID。
    versions = [item for item in run.get("artifacts", []) if item.get("provenance") == "milestone"]
    paths = [p for p in paths if not p.startswith((".versions/", "releases/versions/"))]
    results = artifact_snapshots.collect_artifacts(
        STORE, run_id, run, workspace, paths=paths, after=after,
        deliver_source_archive=include_source_archive and delivers_source_archive(run),
    )
    return results + versions


async def _save_initial_snapshot(run: dict, workspace: Path, before: dict) -> dict:
    """只在首次准备时保存初始清单，恢复时空工程的空字典同样有效。"""
    fields = {"initial_snapshot": before}
    if run.get("link_pipeline") and run["stage"] in {"art", "code"}:
        fields["initial_game_files"] = await run_workspace_io(workspace_files.source_snapshot, workspace)
    # 仅更新本次生成的字段。身份检查后会读取最新运行，此处不再回放历史。
    await run_workspace_io(run_store.update, run_key(run["id"]), fields)
    return {**run, **fields}


def _pause_for_answers(run_id: str, pending: list[dict], *, new: bool) -> None:
    # 旧问题恢复时只显示原问题，不重复记事件或清空已经提交的答复。
    if not new:
        set_status(run_id, "awaiting_input", interrupts=pending)
        return
    question = event_entry("human_input_requested", "Agent 需要补充或确认，已保存检查点并暂停",
                            {"interrupts": pending})
    set_status(run_id, "awaiting_input", interrupts=pending, pending_answers={}, event_entry=question)


async def _check_runtime(run: dict) -> dict:
    """检查真实执行身份，返回已经记录最新运行能力及准备事件的运行快照。"""
    run_id = run["id"]
    if run.get("provider") == "api-key":
        runtime = await model_runtime.inspect_runtime("api-key", run["model"])
    else:
        runtime = await inspect_runtime(run["model"])
    # 能力与检查事件同一次写入，完整运行只在工作线程读取一次。
    fields = {"capabilities": runtime.get("capabilities", model_runtime.capabilities())} if runtime["available"] else {}
    run = await run_workspace_io(_record_execution, run_id, fields, "runtime_checked",
                                 "已检查本次模型身份与配置，真实调用以model_completed为准", runtime)
    if not runtime["available"]:
        raise RuntimeError(runtime.get("error") or "指定身份下的模型不可用，不能替换模型或身份")
    return run


def _execution_tools(run: dict, workspace: Path):
    """自动交接和模型开发共用同一组受限构建工具。"""
    run_id = run["id"]
    emit = agent_runner.ExecutionBudget(run, partial(event, run_id))
    load_run = partial(run_store.execution_run, run_key(run_id))
    tools = create_workflow_tools(
        root=ROOT, knowledge_dir=KNOWLEDGE_DIR, workspace=workspace, run=run,
        emit=emit, load_run=load_run,
        skill_input_dir=_skill_directory(run),
    )
    return tools, emit, load_run


async def _execute_graph(run: dict, project: dict, workspace: Path, resume: bool) -> tuple[str | None, list]:
    """工具绑定当前工作区与运行，导入工程交付还需复用同一组工具。"""
    run_id = run["id"]
    tools, emit, load_run = _execution_tools(run, workspace)

    if run.get("milestones"):
        tools.append(milestones.submission_tool(workspace, load_run, emit))
        run = {**run, "prompt": milestones.current_request(run)}
    summary = await agent_runner.run_agent(
        run, project, store=STORE, workspace=workspace, tools=tools, resume=resume,
        emit=emit, load_run=load_run, pause=partial(_pause_for_answers, run_id),
        codex_model=CodexChatModel, create_agent=create_deep_agent,
    )
    return summary, tools


def _verify_inputs(run_id: str, project: dict, workspace: Path) -> dict:
    """同一线程读取验收记录并核验证据，避免在主循环回放事件和扫描磁盘。"""
    current = run_store.execution_run(run_key(run_id))
    event(run_id, "phase_started", "正在核对构建与双端试玩" if recovery_smoke(current) else
          "正在准备运行目录" if run_only(current) else "正在核验最终交付",
          {"phase": "final_verification"})
    if not simple_delivery(current):
        verify_skill_reads(current, _skill_directory(current))
        verify_knowledge_reads(current)
        if current.get("baseline_path"):
            execution_plan.verify_baseline(workspace, current)
    if current["stage"] == "art":
        manifest = json.loads((workspace / "workflow" / "art-manifest.json").read_text(encoding="utf-8"))
        verify_art_manifest(workspace, manifest)
    if current["stage"] == "test" and current.get("execution_mode") != "standalone":
        verify_confirmed_dependencies(project, "test")
    return current


async def _verify_delivery(run: dict, project: dict, workspace: Path, tools: list) -> bool:
    """验证最终交付，仅在源码包确已成功归档后允许失败现场引用它。"""
    run_id = run["id"]
    manifest_dir = STORE / "inputs" / run_id / "validation-sources"
    current = await run_workspace_io(_verify_inputs, run_id, project, workspace)
    if run.get("source_import"):
        from app.services.workflow.import_tools import (
            complete_import_validations, delivers_source_archive, verify_import_result, write_import_archive,
        )
        if (not run_only(current) and current.get("validation_policy") == "incremental-v1"
                and current["stage"] in {"code", "test"}):
            from app.services.workflow.recovery_reports import verify_review
            from app.services.workflow.recovery_scope import last_event
            from app.services.workflow.recovery_validation import verify_repair_report, RecoveryRepairRequired
            # 本轮退回报告优先于补验，避免已定位问题后再跑浏览器。通过报告必须已有有效回执。
            if current["stage"] == "test" and last_event(current, "recovery_review_saved").get("verdict") == "REPAIR":
                await run_workspace_io(verify_repair_report, workspace, current)
                raise RecoveryRepairRequired("独立验收已签收退回意见，请按 workflow/test.md 定向修复")
            await run_workspace_io(verify_review, workspace, current)
        else:
            await complete_import_validations(tools, current, workspace, manifest_dir=manifest_dir)
        current = await run_workspace_io(run_store.execution_run, run_key(run_id))
        changes = await run_workspace_io(verify_import_result, ROOT, workspace, current)
    elif run_only(current):
        await runnable.prepare_web(current, workspace, tools, partial(event, run_id))
        current = await run_workspace_io(run_store.execution_run, run_key(run_id))
    verified_sources = None
    if run["stage"] in {"code", "test"} or validation.relaxed_verification(current):
        if run.get("source_import") and not run.get("runtime_only"):
            # 归档直接复用门禁正在核对的逐文件清单，避免验收和实际复制间混入新版本。
            verified_sources = await run_workspace_io(workspace_files.source_snapshot, workspace)
        if not simple_delivery(current):
            await run_workspace_io(validation.verify_effective_changes, current, workspace, inputs=verified_sources)
        await run_workspace_io(verify_validation_evidence, current, workspace, inputs=verified_sources,
                               manifest_dir=manifest_dir)
    await run_workspace_io(event, run_id, "phase_started", "正在归档交付文件", {"phase": "archiving"})
    # 中间版另有只读源码快照，避免每版重复压缩并覆盖最终交付包。
    last_version = not run.get("milestones") or run["milestone_index"] == len(run["milestones"]) - 1
    if last_version and run.get("source_import") and delivers_source_archive(current):
        await run_workspace_io(write_import_archive, workspace, changes, store=STORE,
                               settings=run["source_import"], verified_sources=verified_sources)
        package = current.get("package_policy") == "h5-v1" and (run_only(current) or not validation.relaxed_verification(current))
        if run_only(current) or current.get("validation_policy") == "incremental-v1" or package:
            from app.services.workflow.import_tools import write_runtime_archive
            receipt = await run_workspace_io(write_runtime_archive, workspace, current)
            if package:
                from app.services.workflow.package_report import write_package_report
                from app.services.workflow.project_imports import storage
                report = await run_workspace_io(write_package_report, workspace, current, receipt, store=storage(ROOT).parent)
                await run_workspace_io(event, run_id, "package_verified", "已核对工程包与运行包",
                                       {key: report[key] for key in ("project_bytes", "runtime_bytes", "saved_bytes",
                                                                     "source_bytes", "warnings", "verification")})
        return True
    return False


def _record_execution(run_id: str, fields: dict, kind: str, message: str, data: dict) -> dict:
    """在相同事务提交新版本或清单与它的可见事件，避免断电后重复接单。"""
    with LOCK:
        entry = event_entry(kind, message, data)
        run_store.update(run_key(run_id), {**fields, "updated_at": entry["time"]}, entry)
    return run_store.execution_run(run_key(run_id))


async def _run_versions(run: dict, project: dict, workspace: Path, resume: bool):
    """未设置里程碑时执行一次。多版本任务在服务端顺序交接，用户暂停或验证失败立即停止。"""
    run_id = run["id"]
    if run.get("baseline_path") and not run_only(run):
        receipt = await run_workspace_io(execution_plan.verify_baseline, workspace, run, resolve_workspace(project["workspace"]))
        if not run.get("baseline_receipt"):
            run = await run_workspace_io(_record_execution, run_id, {"baseline_receipt": receipt},
                                         "baseline_reused", "已核对并接受用户提供的基线清单", receipt)
    if (not simple_delivery(run) and not run.get("milestones") and validation.relaxed_verification(run)
            and run.get("milestone_snapshot") is None):
        inputs = await run_workspace_io(workspace_files.source_snapshot, workspace)
        await run_workspace_io(run_store.update, run_key(run_id), {"milestone_snapshot": inputs})
        run["milestone_snapshot"] = inputs
    runtime_checked = False
    while True:
        if run.get("milestones"):
            fields = await run_workspace_io(milestones.start_fields, run, workspace)
            if fields:
                current = fields["milestones"][run["milestone_index"]]
                run = await run_workspace_io(_record_execution, run_id, fields, "milestone_started",
                                             f"开始开发 {current['name']}",
                                             {"name": current["name"], "verification": current["verification"]})
                resume = False
        if resume and await run_workspace_io(verification_reuse.reuse_previous_validations,
                                             run, workspace, partial(event, run_id)):
            run = await run_workspace_io(run_store.execution_run, run_key(run_id))
        # 脚本交接沿用模型阶段相同的归档及验收，双端操作仅在最终构建执行。
        three = run.get("three_recovery")
        if three and (run["stage"] == "prototype" or (run["stage"] == "art" and three["assets"])):
            from app.services.workflow.three_recovery import run_script
            tools, emit, _ = _execution_tools(run, workspace)
            summary = await run_script(ROOT, workspace, run, tools, emit)
        elif run_only(run) and run["stage"] == "test":
            code_id = next(stage["run_id"] for stage in project["stages"] if stage["id"] == "code")
            code = await run_workspace_io(load, "runs", code_id)
            await run_workspace_io(runnable.inherit_build, code, run, workspace, partial(event, run_id))
            tools, _, _ = _execution_tools(run, workspace)
            summary = ("已完成桌面和手机视口的断网试玩与改动核验。" if recovery_smoke(run)
                       else "已交接代码阶段的工程。")
        elif resume and await run_workspace_io(runnable.resume_delivery, run, workspace, ROOT):
            tools, _, _ = _execution_tools(run, workspace)
            summary = "沿用已完成的导入工程改动，继续准备交付。"
        else:
            if not runtime_checked:
                run = await _check_runtime(run)
                runtime_checked = True
            if three and run["stage"] == "code":
                from app.services.workflow.three_recovery import prepare_code
                receipt = await run_workspace_io(prepare_code, workspace, run)
                await run_workspace_io(event, run_id, "three_runtime_ready", "已隔离旧入口并核对本地 Three.js", receipt)
            summary, tools = await _execute_graph(run, project, workspace, resume)
        if summary is None:
            return None
        ready = await _verify_delivery(run, project, workspace, tools)
        if not run.get("milestones"):
            return summary, ready, {}
        run = await run_workspace_io(run_store.execution_run, run_key(run_id))
        receipt = await run_workspace_io(milestones.verify_submission, run, workspace)
        artifact = await run_workspace_io(milestones.archive_version, STORE, run, workspace, receipt)
        fields = milestones.completed_fields(run, receipt, artifact)
        # 最后一版与整个阶段一起确认。归档失败时仍可从当前版本重试。
        if fields["milestone_index"] == len(fields["milestones"]):
            return summary, ready, fields
        run = await run_workspace_io(_record_execution, run_id, fields, "milestone_completed",
                                     f"已交付 {receipt['name']}，继续下一版",
                                     {"name": receipt["name"], "verification": run["verification"], "artifact_id": artifact["id"]})


async def execute_run(run_id: str, resume: bool = False) -> None:
    """准备本轮工作区，执行或恢复图，验收并归档。所有失败和取消都在此收尾。"""
    worker = WORKERS.get(run_id)
    if worker is not None and worker is not asyncio.current_task():
        return
    workspace = None
    standalone = False
    before = None
    artifacts = None
    source_archive_ready = False
    try:
        # 工程可能在排队后被移动。工作区校验和初始化失败也必须进入统一失败路径。
        run = await run_workspace_io(run_store.execution_run, run_key(run_id))
        if worker is not None and (run["status"] != "queued" or run.get("attempt", 1) != _ACTIVE_ATTEMPTS.get(worker)):
            return
        project = await run_workspace_io(load, "projects", run["project_id"])
        workspace = resolve_workspace(project["workspace"])
        standalone = run.get("execution_mode") == "standalone"
        before = run.get("initial_snapshot")
        # 运行中无法预测剩余图步。只记录真实操作，不再逐次更新估算百分比和项目状态。
        preparing = event_entry("phase_started", "正在准备本次运行环境", {"phase": "preparing"})
        # 旧工单也可能经人工答复或服务重启继续执行，仍从原检查点接力。
        policy = delivery_fields(run) if not run.get("run_only") else {}
        # 早期 npm 工单没有冻结发布标记。只在继续执行时从原计划补齐，已交付的历史记录不改。
        if run.get("source_import") and "auto_publish" not in run and run.get("pipeline_id"):
            policy["auto_publish"] = bool(project.get("production_plan", {}).get("auto_publish", True))
        run.update(policy)
        set_status(run_id, "running", progress=None, error=None, event_entry=preparing, **policy)
        if standalone:
            from app.services.workflow.standalone import prepare_copy
            directory = STORE / "inputs" / run_id / "standalone"
            if before is not None and not (directory / "workspace").is_dir():
                raise ValueError("独立工作副本已丢失，请新建一次独立任务")
            if (run.get("source_import") or {}).get("standalone_export"):
                from app.services.workflow.standalone import prepare_h5_copy
                workspace = await run_workspace_io(prepare_h5_copy, ROOT, workspace, directory, run)
            else:
                workspace = await run_workspace_io(prepare_copy, workspace, directory, project)
        # 空工程的合法快照就是 {}；恢复沿用最初输入，不能把生成物重新当作原始文件。
        if before is None:
            before = await run_workspace_io(snapshot, workspace)
            run = await _save_initial_snapshot(run, workspace, before)
        if (run.get("validation_policy") == "incremental-v1" and run["stage"] == "code"
                and not run.get("revision_brief") and not run.get("repair") and not run["h5_base"].get("sha256")):
            # 模板与导入包的哈希分开保存。首次安装后即使图中断，也不会覆盖已编辑的游戏文件。
            from app.services.workflow.h5_base import install_base
            receipt = await run_workspace_io(install_base, workspace, run["h5_base"]["renderer"])
            with LOCK:
                run_store.update(run_key(run_id), {"h5_base": receipt},
                                 event_entry("h5_base_installed", "已初始化 H5 工程基线", receipt))
            run["h5_base"] = receipt
        result = await _run_versions(run, project, workspace, resume)
        if result is None:
            return
        summary, source_archive_ready, versions = result
        if simple_delivery(run):
            # 以实际最后版本和本轮构建为准，提示原包本就缺失的按需加载模块。
            run = await run_workspace_io(run_store.execution_run, run_key(run_id))
            if missing := attempt_validations(run).get("import:build", {}).get("missing_optional_resources"):
                summary = "缺少可选图标或按需加载的模块，相关功能可能不可用：" + "、".join(missing[:5]) + "\n" + summary
            await run_workspace_io(runnable.save_handoff, run, workspace, before)
        artifacts = await run_workspace_io(collect_artifacts, run_id, workspace, before)
        if not any(item["path"] == f"workflow/{run['stage']}.md" for item in artifacts):
            raise RuntimeError("模型未产出当前阶段的真实报告，不能进入确认")
        if versions:
            artifacts.append(versions.pop("artifacts")[-1])
            summary = f"已交付全部 {len(versions['milestones'])} 个版本。\n{summary}"
        if run_only(run) and not recovery_smoke(run):
            summary = "网页入口已就绪，未执行额外测试。\n" + summary
        elif not run_only(run) and validation.relaxed_verification(run):
            scope = "仅构建，未完成测试验收" if run["verification"] == "basic" else "未执行验证测试"
            summary = f"独立副本，{scope}，未发布。\n{summary}"
        collected = event_entry("artifacts_collected", "已归档真实产物快照、来源类别与哈希", {
            "count": len(artifacts), "provenance": dict(Counter(item["provenance"] for item in artifacts))})
        set_status(run_id, "completed" if standalone else "awaiting_confirmation", progress=100, summary=summary,
                   artifacts=artifacts, interrupts=[], pending_answers={}, event_entry=collected, **versions)
    except OwnershipLost:
        # 新实例可能已接管。旧协程不能再扫描归档目录或尝试把运行改成失败。
        return
    except asyncio.CancelledError:
        # 外部直接取消执行协程时保留旧行为。正常启停已取走轮次，由调用方统一回写。
        with LOCK:
            if WORKERS.get(run_id) is worker and (worker is None or worker in _ACTIVE_ATTEMPTS):
                set_status(run_id, "cancelled", error="执行已取消")
        raise
    except Exception as error:
        # 关闭检查点时可能抛普通异常。停止发起方负责区分用户取消和服务中断。
        if WORKERS.get(run_id) is not worker or (worker is not None and worker.cancelling()):
            return
        message = model_runtime.safe_error(error) or type(error).__name__
        # 空转保护不是上游故障。保留副本和图检查点，让流水线也停在原阶段，等待明确恢复。
        stalled = isinstance(error, GraphStalled)
        status = "interrupted" if stalled else "failed"
        failure = event_entry(status, "长时间无有效进展，已暂停：" + message if stalled else "阶段执行失败",
                              {"error": message, "error_type": type(error).__name__})
        # 副本初始化失败时尚无运行产物，不能归档原工程中的文件。
        if artifacts is None and workspace is not None and before is not None and (
                not standalone or workspace == STORE / "inputs" / run_id / "standalone/workspace"):
            try:
                artifacts = await run_workspace_io(collect_artifacts, run_id, workspace, before,
                                                   include_source_archive=source_archive_ready)
            except Exception as archive_error:
                event(run_id, "artifact_collection_failed", "未能归档失败现场，保留已交付快照",
                      {"error": model_runtime.safe_error(archive_error)})
        # 收集失败或副本丢失时保留上一轮的归档索引；已成功收集的空现场则按实际结果更新。
        with LOCK:
            if WORKERS.get(run_id) is worker and (worker is None or not worker.cancelling()):
                updates = {"artifacts": artifacts} if artifacts is not None else {}
                set_status(run_id, status, error=message, event_entry=failure, **updates)


def recover_interrupted_runs() -> None:
    """服务启动后识别此前未结束任务；保留检查点，等待用户明确恢复。"""
    deleting = pending_run_ids(STORE)
    for key in run_store.keys(STORE / "runs"):
        # 已登记删除的任务可能仅剩发现索引，必须留给删除重试，不参与运行恢复。
        if run_store.identifier(key) in deleting:
            continue
        run = read_run_summary(key)
        if run["status"] in ACTIVE:
            # 异常退出后仅能确定上一次已经落盘的活动时间，停机时段不累计。
            set_status(run["id"], "interrupted", ended_at=run.get("updated_at"), error="服务重启，等待恢复",
                       event_entry=event_entry("interrupted", "服务重启导致运行中断，可从检查点恢复"))
    recover_pipelines()


def recover_pipelines() -> None:
    runs.recover_pipelines(STORE, list_projects(include_preview=False))


async def shutdown_workers(*, persist: bool = True) -> None:
    await runs.shutdown_workers(STORE, set_status=set_status, persist=persist)
