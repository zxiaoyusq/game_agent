"""四阶段项目状态、任务调度、DeepAgents 编排和产物归档。

项目与事件使用小型 JSON 文件原子落盘，LangGraph 检查点使用 SQLite。
只允许 games/ 中明确指定的项目工作区，参考资料与 Skill 通过单独只读工具访问。
"""

import asyncio
import hashlib
import io
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from deepagents import create_deep_agent
from deepagents.profiles import HarnessProfile, GeneralPurposeSubagentProfile, register_harness_profile
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command

from app.config import DATA_DIR, KNOWLEDGE_DIR, LLM_AVAILABLE_MODELS, LLM_MODEL_INDEX
from app.services.workflow import workspace as workspace_files
from app.services.workflow import game_sources, model_runtime
from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.artifact_snapshots import artifact_record, art_snapshot, merge_art_previews
from app.services.workflow.codex_model import CodexChatModel, inspect_runtime
from app.services.workflow.project_list import read_run_summary
from app.services.workflow.prompts import build_run_prompts
from app.services.workflow.runtime_storage import create_runtime_backend
from app.services.workflow.run_activity import diagnostic_fields
from app.services.workflow.skill_routing import plan_skill_selection
from app.services.workflow.skill_inputs import freeze_skill_inputs
from app.services.workflow.submissions import describe_submission, find_request_record, find_submission
from app.services.workflow.task_metrics import record_active_span
from app.services.workflow.tools import create_tool_guard, create_workflow_tools
# 兼容原有路由及调用方；校验与文件实现已迁移到独立模块。
from app.services.workflow.validation import (
    ASSET_SUFFIXES, PROCEDURAL_SUFFIXES, read_frozen_knowledge, required_validations,
    successful_file_result, verify_art_manifest, verify_knowledge_reads, verify_skill_reads,
    verify_code_handoff, verify_validation_evidence, written_file_evidence,
)
from app.services.workflow.workspace import checked_child, snapshot, source_fingerprint

ROOT = Path(__file__).resolve().parents[4]
STORE = DATA_DIR / "workflow"
STAGES = [("prototype", "原型定义"), ("art", "美术资源"), ("code", "代码与集成"), ("test", "测试验收")]
ACTIVE = {"queued", "running"}
LOCK = threading.RLock()
WORKERS: dict[str, asyncio.Task] = {}
# 本工程的阶段流由主图直接执行，不启用隐式子 Agent，便于记录每一步证据。
register_harness_profile("codexchatmodel", HarnessProfile(general_purpose_subagent=GeneralPurposeSubagentProfile(enabled=False)))
# 原生模型按 provider:model 匹配，而不是按 ChatOpenAI 类名匹配。
for model_spec in LLM_AVAILABLE_MODELS:
    register_harness_profile(f"{model_spec['provider']}:{model_spec['id']}",
                             HarnessProfile(general_purpose_subagent=GeneralPurposeSubagentProfile(enabled=False)))


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def run_workspace_io(function, /, *args, **kwargs):
    """将工程扫描或归档移出事件循环；取消时等待线程释放工作目录，才允许下一轮接手。"""
    writer = asyncio.create_task(asyncio.to_thread(function, *args, **kwargs))
    try:
        return await asyncio.shield(writer)
    except asyncio.CancelledError:
        # 用户取消与服务关闭可能同时到达。即便多次取消，也不能遗留仍在写原目录的线程。
        finished = asyncio.gather(writer, return_exceptions=True)
        while not finished.done():
            try:
                await asyncio.shield(finished)
            except asyncio.CancelledError:
                continue
        raise


def load(kind: str, identifier: str) -> dict:
    """所有标识先检查格式，避免文件 API 通过路径穿越读取任意状态。"""
    if not identifier or any(char not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for char in identifier):
        raise ValueError("无效的记录标识")
    path = STORE / kind / f"{identifier}.json"
    if not path.is_file():
        raise FileNotFoundError("记录不存在")
    value = json.loads(path.read_text(encoding="utf-8"))
    if kind == "projects" and value.get("source_import"):
        from app.services.workflow.project_imports import with_engine_profile
        value["source_import"] = with_engine_profile(ROOT, value["source_import"])
    return value


def save(kind: str, value: dict) -> None:
    """同一进程内串行写入并原子替换，接口永远不会读到半份 JSON。"""
    with LOCK:
        path = STORE / kind / f"{value['id']}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(path)


def _event_entry(run: dict, kind: str, message: str, data: dict | None = None) -> dict:
    """事件序号取自锁内的当前记录，也供必须随状态原子保存的恢复事件使用。"""
    return {"seq": len(run["events"]) + 1, "time": now(), "type": kind, "message": message, "data": dict(data or {})}


def event(run_id: str, kind: str, message: str, data: dict | None = None) -> None:
    """模型、工具、验证、状态变更全部写入带序号的持久事件。"""
    with LOCK:
        run = load("runs", run_id)
        entry = _event_entry(run, kind, message, data)
        run["events"].append(entry)
        if kind in {"model_completed", "model_error"}:
            # 与同一调用的起点关联，耗时、输入条数与本条结果一次写盘。
            for key, value in diagnostic_fields(run["events"], len(run["events"]) - 1).items():
                entry["data"].setdefault(key, value)
        run["updated_at"] = entry["time"]
        save("runs", run)


def resolve_workspace(relative: str) -> Path:
    """保留现有入口，显式传递项目根目录给路径校验模块。"""
    return workspace_files.resolve_workspace(ROOT, relative)


def list_projects() -> list[dict]:
    from app.services.produced_game_deletion import pending_projects
    with LOCK:
        projects = {path.stem: get_project(path.stem) for path in (STORE / "projects").glob("*.json")}
        # 待清理项目继续显示重试入口，避免部分删除后失去唯一可见操作路径。
        projects.update(pending_projects(STORE))
        return sorted(projects.values(), key=lambda project: project["created_at"], reverse=True)


def get_project(identifier: str) -> dict:
    from app.services.workflow.preview import describe_preview
    project = load("projects", identifier)
    base, entry = preview_location(project)
    project["preview"] = describe_preview(identifier, base, entry)
    project["preview_url"] = project["preview"]["url"]
    return project


def preview_location(project: dict) -> tuple[Path, str]:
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
            verified = private_preview(project["id"], target)
            if verified:
                return verified
        return target.parent, target.name
    base = workspace / "dist" if (workspace / "dist" / "index.html").is_file() else workspace
    return base, "index.html"


def normalize_reference(path: str) -> str:
    """保留参考路径入口，统一使用工作区模块的目录边界检查。"""
    return workspace_files.normalize_reference(ROOT, path)


def create_project(name: str, brief: str | dict, workspace: str | None, references: list[str],
                   genre_id: str | None = None, framework_id: str | None = None, knowledge_paths: list[str] | None = None,
                   *, request_id: str | None = None, request_scope: str = "rest",
                   model_provider: str = "codex-login", model_id: str | None = None,
                   production_plan: dict | None = None, source_import: dict | None = None,
                   source_url: str | None = None, web_source_owner: str | None = None,
                   auto_capture: bool = False, link_action: str | None = None) -> dict:
    """创建项目并按调用方去重；锁覆盖查重和落盘，重试不会产生第二个工作区。"""
    payload = {
        "name": name, "brief": brief, "workspace": workspace, "references": references,
        "genre_id": genre_id, "framework_id": framework_id, "knowledge_paths": knowledge_paths or [],
    }
    if production_plan is not None:
        from app.services.workflow.pipeline import validate_plan
        production_plan = validate_plan(production_plan)
        payload["production_plan"] = dict(production_plan)
        # 未开启时保持升级前的提交摘要，旧创建请求重试仍能找到同一项目。
        if not production_plan["autonomous"]:
            payload["production_plan"].pop("autonomous")
    from app.services.workflow.project_imports import ProjectImport, explicit_import_intent
    if source_url is not None:
        if source_import is not None or workspace:
            raise ValueError("按链接导入时请只提供 source_url，由服务器选择登记包并创建独立工作区")
        source_url = game_sources.normalize_game_url(source_url)
        payload["source_url"] = source_url
    elif source_import is None and explicit_import_intent(brief):
        raise ValueError("需求要求基于上传工程开发，请先上传ZIP并提供source_import；不会自动创建空白工程")
    if source_import is not None:
        if not explicit_import_intent(brief):
            raise ValueError("导入工程需在需求中明确表达‘基于上传工程来开发’；仅上传附件或用作参考不会进入此模式")
        if workspace:
            raise ValueError("导入工程由服务器创建独立工作区，不能指定已有目录")
        source_import = ProjectImport.model_validate(source_import).model_dump()
        if source_import["target_engine"] is None:
            source_import.pop("target_engine")  # 保留已有 MCP 创建请求的幂等摘要。
        payload["source_import"] = source_import

    source_guidance = None
    if source_url is None and source_import is None and not workspace:
        source_url, source_guidance = game_sources.infer_brief_source(ROOT, brief)
        # 推断出的 URL 已包含在 brief 中，幂等摘要保留历史形状，升级前的同参重试仍能找回原项目。
        if source_url and web_source_owner:
            request_scope = web_source_owner
    if source_url is not None and request_id is None:
        # REST 的标识可省略，缺源回执带出生成的标识供补源后续接。
        request_id = uuid4().hex
    with LOCK:
        # 省略模型的请求重试时沿用首次提交的值，升级默认项也不会破坏去重。
        pending = None
        pending_file = None
        if request_id is not None:
            # 文件名不含调用方标识，MCP 和网页相同 request_id 分别保存。
            key = hashlib.sha256(f"{request_scope}\0{request_id}".encode()).hexdigest()
            pending_file = STORE / "awaiting_sources" / f"{key}.json"
            if pending_file.is_file():
                pending = json.loads(pending_file.read_bytes())
        previous = None
        if request_id is not None:
            previous = find_request_record(STORE / "projects", request_scope, request_id)
            if previous is None and source_url and web_source_owner:
                # 旧网页未解析 brief 中的链接，原提交仍在共享 rest 命名空间。
                previous = find_request_record(STORE / "projects", "rest", request_id)
                if previous is not None:
                    request_scope = "rest"
            if model_id is None and previous is not None:
                model_id = previous.get("model_id", model_runtime.LEGACY_CODEX_MODEL)
            elif model_id is None and pending is not None:
                model_id = pending["model_id"]
        model_id = model_id or model_runtime.DEFAULT_MODEL
        # 旧 Codex 默认组合没有写入摘要，显式重放仍按旧规则计算。
        if (model_provider, model_id) != ("codex-login", model_runtime.LEGACY_CODEX_MODEL):
            payload.update(model_provider=model_provider, model_id=model_id)
        submission = describe_submission(request_id, request_scope, payload)
        if previous:
            if submission != previous["submission"]:
                raise ValueError("request_id 已用于不同参数，请为新请求生成新的标识")
            return get_project(previous["id"])
        if pending is not None and submission != pending["submission"]:
            raise ValueError("request_id 已用于不同参数的待补源请求，请为新请求生成新的标识")
        if source_guidance:
            return {"status": "needs_source_selection", "started": False, "name": name, "brief": brief,
                    "request_id": request_id, "message": source_guidance}
        selection = model_runtime.validate_selection(model_provider, model_id)
        if source_url is None:
            return _create_project(name, brief, workspace, references, genre_id, framework_id, knowledge_paths,
                                   submission, selection, production_plan, source_import, request_scope)

        # 先占用本次请求标识并保存需求。较大的 ZIP 复制与校验在引擎锁外进行，
        # 其他项目的状态查询不被阻塞，已冻结版本的重试也无需重新打开登记包。
        if pending is None:
            pending_file.parent.mkdir(parents=True, exist_ok=True)
            temporary = pending_file.with_suffix(".tmp")
            temporary.write_text(json.dumps({"submission": submission, "model_id": model_id,
                                             "request": payload}, ensure_ascii=False), encoding="utf-8")
            temporary.replace(pending_file)

    resolved = game_sources.resolve_registered_source(ROOT, request_scope, source_url)
    source_message = "未找到该链接对应的团队工程，请登记可用的游戏 ZIP 后以原参数重试。"
    capture_busy = False
    # 仅在调用方已决定执行原游戏改版时启动采集。网络请求与原版验证均在工程锁之外。
    if resolved is None and auto_capture:
        if pending and pending.get("capture_failure"):
            source_message = pending["capture_failure"]
        else:
            from app.services.workflow.auto_source import CaptureBusy, acquire_source
            try:
                resolved, source_message = acquire_source(ROOT, request_scope, source_url)
            except CaptureBusy as error:
                capture_busy, source_message = True, str(error)
    with LOCK:
        # 同一请求可能已由另一个线程完成，只让其中一方建立工作区。
        previous = find_submission(STORE / "projects", submission)
        if previous:
            return get_project(previous["id"])
        if resolved is None:
            if auto_capture and not capture_busy and not (pending or {}).get("capture_failure"):
                receipt = json.loads(pending_file.read_bytes())
                receipt["capture_failure"] = source_message
                temporary = pending_file.with_suffix(".tmp")
                temporary.write_text(json.dumps(receipt, ensure_ascii=False), encoding="utf-8")
                temporary.replace(pending_file)
            return {"status": "acquiring_source" if capture_busy else "awaiting_source", "started": False, "source_url": source_url,
                    "request_id": request_id, "name": name, "brief": brief,
                    "message": source_message}
        source_import, origin = resolved
        link_pipeline = link_action == "pipeline" and production_plan is None
        if link_pipeline:
            # 自动计划在首次获得原包后生成，旧请求的提交摘要及已冻结项目均不受影响。
            from app.services.workflow.templates import linked_remake_plan
            production_plan = linked_remake_plan()
        project = _create_project(name, brief, workspace, references, genre_id, framework_id, knowledge_paths,
                                  submission, selection, production_plan, source_import, request_scope, origin,
                                  link_pipeline=link_pipeline, link_stage=link_action if link_action in {"art", "code"} else None)
        pending_file.unlink(missing_ok=True)
        return project


def _create_project(name: str, brief: str | dict, workspace: str | None, references: list[str],
                    genre_id: str | None, framework_id: str | None, knowledge_paths: list[str] | None,
                    submission: dict | None, model_selection: dict, production_plan: dict | None = None,
                    source_import: dict | None = None, import_owner: str = "rest", origin: dict | None = None,
                    *, link_pipeline: bool = False, link_stage: str | None = None) -> dict:
    """在引擎锁内执行原有项目初始化；旧调用不附加品类和框架门禁。"""
    profile = None
    if source_import:
        # 导入原工程不套用新建 Cocos 项目的结构规范；各阶段由专门 Skill 约束。
        framework_id = "native-web"
    if genre_id is not None or framework_id is not None or knowledge_paths:
        from app.services.production_library import resolve_profile, snapshot_knowledge
        profile = resolve_profile(genre_id or "general", framework_id or "cocos-web")
        paths = list(dict.fromkeys([*profile.get("knowledge_paths", []), *(knowledge_paths or [])]))
        # 创建时先核验手选资料合法性，执行时再冻结届时正文，恢复不重新读取知识库。
        snapshot_knowledge(paths)
        profile["knowledge_paths"] = paths
        profile.pop("sha256", None)
        profile["sha256"] = hashlib.sha256(json.dumps(profile, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    identifier = uuid4().hex
    workspace = workspace or f"games/{identifier}"
    workspace_path = resolve_workspace(workspace)
    from app.services.produced_game_deletion import ensure_workspace_not_deleting
    ensure_workspace_not_deleting(ROOT, STORE, workspace_path)
    workspace_path.mkdir(parents=True, exist_ok=True)
    workspace = workspace_path.relative_to(ROOT.resolve()).as_posix()
    project = {"id": identifier, "name": name, "brief": brief, "workspace": workspace, **model_selection,
               "references": list(dict.fromkeys(normalize_reference(path) for path in references)),
               "created_at": now(), "stages": [{"id": key, "label": label, "status": "pending", "run_id": None,
                                                    "confirmed_at": None} for key, label in STAGES]}
    if submission:
        project["submission"] = submission
    if link_stage:
        project["link_stage"] = link_stage
    if link_pipeline:
        project["link_pipeline"] = True
    if production_plan is not None:
        project["production_plan"] = production_plan
        project["pipeline"] = {"id": uuid4().hex, "status": "draft", "run_id": None}
    if profile is not None:
        project.update(genre_id=profile["genre"]["id"], framework_id=profile["framework"]["id"],
                       knowledge_paths=profile["knowledge_paths"], production_profile=profile)
        preview_location(project)
    if source_import:
        from app.services.workflow.project_imports import materialize
        try:
            project["source_import"] = materialize(ROOT, import_owner, source_import, workspace_path, identifier, origin=origin)
        except Exception:
            import shutil
            shutil.rmtree(workspace_path)
            raise
        profile = project.get("production_profile")
        if profile:
            profile["knowledge_paths"] = []
            profile["framework"]["required_validations"] = ["import:build", "import:test", "import:check"]
            profile["framework"]["preview_entry"] = ".game-agent/build/index.html"
            profile.pop("sha256", None)
            profile["sha256"] = hashlib.sha256(json.dumps(profile, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
            project["knowledge_paths"] = []
    save("projects", project)
    return get_project(project["id"])


def list_skills() -> list[dict]:
    """动态发现知识库中的 Skill 元数据；新增包通过既有导入入口归档。"""
    import yaml
    from app.services.skill_library import SKILL_DESCRIPTIONS, is_ignored_skill_path
    result = []
    base = KNOWLEDGE_DIR / "skill" / "docs"
    for path in sorted(base.rglob("SKILL.md")):
        if is_ignored_skill_path(path.relative_to(base)) or any(
                parent.is_symlink() for parent in (path, *path.parents)):
            continue
        content = path.read_text(encoding="utf-8", errors="replace")
        metadata = {}
        if content.startswith("---"):
            try:
                loaded = yaml.safe_load(content.split("---", 2)[1])
                metadata = loaded if isinstance(loaded, dict) else {}
            except (yaml.YAMLError, IndexError):
                pass
        display = metadata.get("metadata") if isinstance(metadata.get("metadata"), dict) else {}
        # 共用知识库中文名称；描述优先采用当前正文，避免沿用旧版本能力说明。
        known_title = SKILL_DESCRIPTIONS.get(path.parent.name, (None, None))[0]
        result.append({"path": path.relative_to(base).as_posix(), "name": str(display.get("display_name") or known_title or metadata.get("name") or path.parent.name),
                       "description": str(metadata.get("description") or "知识库技能说明"),
                       "version": str(display.get("version") or metadata.get("version") or ""),
                       "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    return result


def project_runs(project_id: str) -> list[dict]:
    load("projects", project_id)
    # 活动轮询复用项目列表的摘要缓存，只解析当前项目的完整事件和用量记录。
    records = []
    for path in (STORE / "runs").glob("*.json"):
        try:
            if read_run_summary(path)["project_id"] == project_id:
                records.append(json.loads(path.read_bytes()))
        except FileNotFoundError:
            # 列目录后该项目仍可能删除历史记录，读取下一条即可。
            continue
    return sorted(records, key=lambda item: item["created_at"], reverse=True)


def set_status(run_id: str, status: str, *, ended_at: str | None = None, **fields) -> dict:
    with LOCK:
        run = load("runs", run_id)
        if "artifacts" in fields:
            # 以锁内最新记录为准，不能让收尾扫描覆盖已经向客户端发放的预览标识。
            fields["artifacts"] = merge_art_previews(run.get("artifacts", []), fields["artifacts"],
                                                     passed=status in {"awaiting_confirmation", "completed"})
        stamp = now()
        record_active_span(run, status, stamp, ended_at=ended_at)
        run.update(status=status, updated_at=stamp, **fields)
        save("runs", run)
        project = load("projects", run["project_id"])
        stage = next(item for item in project["stages"] if item["id"] == run["stage"])
        if stage["run_id"] == run_id:
            stage["status"] = status
            save("projects", project)
        return run


def ensure_workspace_available(project: dict, *, exclude_run: str | None = None, writeback_id: str | None = None) -> None:
    """同一真实目录和父子目录共用互斥边界，不能靠不同路径拼写绕过。"""
    workspace = resolve_workspace(project["workspace"])
    from app.services.produced_game_deletion import ensure_workspace_not_deleting
    from app.services.workflow.unity_writeback import check_pending
    ensure_workspace_not_deleting(ROOT, STORE, workspace)
    for other in list_projects():
        other_workspace = resolve_workspace(other["workspace"])
        overlap = workspace.is_relative_to(other_workspace) or other_workspace.is_relative_to(workspace)
        if overlap:
            check_pending(other["id"], writeback_id if other["id"] == project["id"] else None)
        if overlap and any(run.get("execution_mode") != "standalone"
                           and run["status"] in ACTIVE | {"awaiting_input"} and run["id"] != exclude_run
                           for run in project_runs(other["id"])):
            raise ValueError("该工作区或其父子目录已有运行中的任务，请先等待或取消")
        if overlap and other["id"] != project["id"] and other.get("pipeline", {}).get("status") in {
                "running", "awaiting_input", "interrupted", "failed"}:
            raise ValueError("该工作区已由另一个全流程任务占用，请先完成或取消该任务")


def verify_confirmed_dependencies(project: dict, stage_id: str) -> dict[str, str]:
    """只核验已确认的阶段交接输入，避免锁住无关的工作区观测文件。

    报告、资源清单及明确引用的资源必须仍与归档一致；代码阶段还绑定已执行
    构建和测试的最终源码清单。测试阶段可新增有记录的补测脚本，不能改写上游输入。
    """
    index = [key for key, _ in STAGES].index(stage_id)
    workspace = resolve_workspace(project["workspace"])
    # H5 的入口、样式与脚本既可能列入美术清单，也可能是新增关卡的实现文件。
    # 仅接受基于同一美术原始哈希、由本项目当前开发运行实际落盘的后继版本。
    code_base, code_writes, inherited, verified_revisions = {}, {}, {}, {}
    if project.get("link_pipeline") and stage_id in {"code", "test"}:
        code_id = next(item["run_id"] for item in project["stages"] if item["id"] == "code")
        if code_id:
            code = load("runs", code_id)
            if code.get("link_pipeline") and code["project_id"] == project["id"] and code["stage"] == "code":
                code_base = code.get("initial_game_files", {})
                code_writes = written_file_evidence(code)
                inherited = code.get("inherited_art_revisions", {})
    for stage in project["stages"][:index]:
        if stage["status"] != "completed" or not stage["run_id"]:
            raise ValueError("必须先确认所有前置阶段的真实产物")
        try:
            upstream = load("runs", stage["run_id"])
            if upstream["status"] != "completed":
                raise ValueError("上游运行尚未确认")

            def verify_file(relative: str, *, art_asset: bool = False) -> dict:
                # 旧候选可以和交接资源同名；只有归档的最终版本可以作为下游输入。
                artifact = next((item for item in upstream["artifacts"]
                                 if not item.get("preview") and item["path"] == relative), None)
                if not artifact:
                    raise ValueError(f"交接文件缺少归档快照：{relative}")
                artifact_file(upstream["id"], artifact["id"])
                current = checked_child(workspace, relative)
                digest = hashlib.sha256(current.read_bytes()).hexdigest() if current.is_file() else None
                if digest != artifact["sha256"]:
                    # 自动返工可能新建开发运行。只继承上次经过本函数比对的版本，所有后续修改重新查证。
                    allowed_base = inherited.get(relative, artifact["sha256"])
                    allowed_current = code_writes.get(relative, inherited.get(relative))
                    if (not art_asset or not digest or current.suffix.lower() not in {".html", ".htm", ".css", ".js", ".mjs", ".ts"}
                            or code_base.get(relative) != allowed_base or digest != allowed_current):
                        raise ValueError(f"交接文件已修改或丢失：{relative}")
                    verified_revisions[relative] = digest
                return artifact

            verify_file(f"workflow/{stage['id']}.md")
            if stage["id"] == "art":
                manifest_artifact = verify_file("workflow/art-manifest.json")
                # 从已确认快照读取清单，不能信任外部替换后的资源列表。
                manifest = json.loads(artifact_file(upstream["id"], manifest_artifact["id"]).read_text(encoding="utf-8"))
                for asset in manifest["assets"]:
                    resource = verify_file(asset["path"], art_asset=True)
                    if resource["sha256"] != asset["sha256"]:
                        raise ValueError(f"资源快照与已确认清单不一致：{asset['path']}")
            if stage["id"] == "code":
                test_stage = next(item for item in project["stages"] if item["id"] == "test")
                test_run = load("runs", test_stage["run_id"]) if test_stage.get("run_id") else None
                verify_code_handoff(upstream, workspace, test_run,
                                    manifest_dir=STORE / "inputs" / upstream["id"] / "validation-sources")
        except (ValueError, FileNotFoundError, KeyError, TypeError, OSError) as error:
            raise ValueError(f"前置阶段「{stage['label']}」的已确认输入已变化或证据缺失，请重跑并确认该阶段：{error}") from error
    return verified_revisions


def preview_skill_selection(project_id: str, stage_id: str, prompt: str = "", skill_paths: list[str] | None = None,
                            *, skill_mode: str = "auto", excluded_skill_paths: list[str] | None = None) -> dict:
    """页面和远程工具共用只读路由，不能通过预览修改运行或阶段状态。"""
    return plan_skill_selection(load("projects", project_id), stage_id, prompt, list_skills(),
                                mode=skill_mode, include_paths=skill_paths, exclude_paths=excluded_skill_paths)


def start_run(project_id: str, stage_id: str, prompt: str = "", skill_paths: list[str] | None = None,
              *, skill_mode: str = "auto", excluded_skill_paths: list[str] | None = None,
              request_id: str | None = None, request_scope: str = "rest",
              model_provider: str | None = None, model_id: str | None = None,
              pipeline_id: str | None = None, execution_mode: str = "workflow", task_route: dict | None = None,
              runtime_only: bool = False) -> dict:
    """提交阶段并立即返回；请求标识随运行落盘，客户端重试只取回原运行。"""
    payload = {
        "project_id": project_id, "stage": stage_id, "prompt": prompt, "skill_paths": skill_paths or [],
        "skill_mode": skill_mode, "excluded_skill_paths": excluded_skill_paths or [],
    }
    if execution_mode not in {"workflow", "standalone"}:
        raise ValueError("执行方式须为 workflow 或 standalone")
    standalone = execution_mode == "standalone"
    if runtime_only:
        if not standalone or stage_id != "test":
            raise ValueError("原包只读试玩仅适用于独立测试阶段")
        payload["runtime_only"] = True
    if standalone:
        if pipeline_id:
            raise ValueError("独立任务不能作为全流程步骤")
        payload["execution_mode"] = execution_mode
    if task_route is not None:
        if not standalone or task_route["target"] != stage_id:
            raise ValueError("自然语言分派结果只能用于对应的独立阶段")
        payload["task_route"] = task_route
    # 省略模型参数表示继承项目，保留升级前同一请求的幂等摘要。
    if model_provider is not None or model_id is not None:
        payload.update(model_provider=model_provider, model_id=model_id)
    submission = describe_submission(request_id, request_scope, payload)
    with LOCK:
        project = load("projects", project_id)
        if runtime_only and (project.get("source_import") or {}).get("engine") != "static-web":
            raise ValueError("原包只读试玩需要已导入的静态游戏工程")
        previous = find_submission(STORE / "runs", submission)
        if previous:
            return previous
        from app.services.workflow.pipeline import require_owner
        if standalone:
            from app.services.produced_game_deletion import ensure_workspace_not_deleting
            ensure_workspace_not_deleting(ROOT, STORE, resolve_workspace(project["workspace"]))
        else:
            require_owner(project, pipeline_id)
        if stage_id not in dict(STAGES):
            raise ValueError("未知研发阶段")
        from app.services.workflow.project_engines import restrict_stage
        restrict_stage(project.get("source_import"), stage_id, standalone=standalone)
        model_selection = model_runtime.validate_selection(model_provider or project.get("model_provider", "codex-login"),
                                                            model_id or project.get("model_id", model_runtime.LEGACY_CODEX_MODEL))
        index = [key for key, _ in STAGES].index(stage_id)
        inherited_art = {}
        if not standalone:
            ensure_workspace_available(project)
            inherited_art = verify_confirmed_dependencies(project, stage_id)
        # 运行时重新选择并冻结，不能信任浏览器缓存的建议或把历史选择套给新阶段。
        available_skills = list_skills()
        selection = plan_skill_selection(project, stage_id, prompt, available_skills,
                                         mode=skill_mode, include_paths=skill_paths, exclude_paths=excluded_skill_paths,
                                         task_skill_paths=task_route["skill_paths"] if task_route is not None else None)
        run = {"id": uuid4().hex, "project_id": project_id, "stage": stage_id, "status": "queued", "progress": 0,
               "execution_mode": execution_mode,
               "autonomous": project.get("production_plan", {}).get("autonomous") is True,
               "prompt": prompt, "skill_paths": selection["selected_paths"], "skill_selection": selection,
               "model": model_selection["model_id"], "provider": model_selection["model_provider"],
               "created_at": now(), "updated_at": now(), "summary": "", "error": None, "events": [], "artifacts": [], "attempt": 1}
        if project.get("source_import"):
            run["source_import"] = project["source_import"]
        if task_route is not None:
            run["task_route"] = task_route
        if runtime_only:
            run["runtime_only"] = True
        if submission:
            run["submission"] = submission
        if pipeline_id:
            run["pipeline_id"] = pipeline_id
            if project.get("link_pipeline"):
                run["link_pipeline"] = True
                if stage_id == "code" and inherited_art:
                    run["inherited_art_revisions"] = inherited_art
            # 独立阶段使用当次请求。仅正式流程继承用户在制作计划中明确选择的图片模型。
            if stage_id == "art" and (image_model := project.get("production_plan", {}).get("image_model")):
                run["image_model"] = image_model
        # 只交接当前已确认上游的 AI 决策，旧的失效运行不参与下游上下文。
        run["upstream_decisions"] = [
            {"stage": stage["id"], **item["data"]}
            for stage in project["stages"][:index] if not standalone and stage.get("run_id")
            for item in load("runs", stage["run_id"])["events"]
            if item["type"] == "autonomous_decision"
        ]
        if project.get("production_profile"):
            from app.services.production_library import snapshot_knowledge
            # 运行记录独立保存配置与资料全文；目录更新、资料编辑不会改变恢复输入。
            run["production_profile"] = json.loads(json.dumps(project["production_profile"], ensure_ascii=False))
            run["knowledge_snapshot"] = snapshot_knowledge(run["production_profile"].get("knowledge_paths", []))
        # 技能与配套文本归档到输入目录，模型按需读取；不把整个技能库注入上下文。
        run.update(freeze_skill_inputs(run["skill_paths"], available_skills, KNOWLEDGE_DIR,
                                       STORE / "inputs" / run["id"] / "skills"))
        save("runs", run)
        if standalone:
            event(run["id"], "queued", "独立任务已入队，将在当前工程副本中执行")
        else:
            # 正式阶段重跑才使下游确认失效，独立任务只写自己的运行记录。
            for stage in project["stages"][index:]:
                stage.update(status="pending", run_id=None, confirmed_at=None)
            project["stages"][index].update(status="queued", run_id=run["id"])
            save("projects", project)
            event(run["id"], "queued", "阶段任务已入队，所有下游确认已失效")
        event(run["id"], "skills_selected", "已按品类、技术框架与当前阶段确定 Skill 并冻结版本",
              {"selection": selection, "snapshot": run["skill_snapshot"]})
        WORKERS[run["id"]] = asyncio.create_task(execute_run(run["id"]))
        return load("runs", run["id"])


async def cancel_run(run_id: str, *, expected_attempt: int | None = None) -> dict:
    """按执行次数取消；远程重试允许读取终态，过期请求不能跟随检查点恢复。"""
    run = load("runs", run_id)
    attempt = run.get("attempt", 1)
    if expected_attempt is not None and expected_attempt != attempt:
        raise ValueError(f"取消请求指定第 {expected_attempt} 次执行，当前为第 {attempt} 次。"
                         "请刷新运行状态，确认要取消当前执行后再传入对应的 expected_attempt")
    if run["status"] not in ACTIVE | {"awaiting_input"}:
        if expected_attempt is not None:
            return run
        raise ValueError("只有排队或运行中的任务可以取消")
    if run.get("execution_mode") != "standalone":
        from app.services.workflow import pipeline
        owner = load("projects", run["project_id"]).get("pipeline", {})
        if owner.get("status") in pipeline.OWNED and (run.get("pipeline_id") or owner.get("run_id") == run_id):
            await pipeline.cancel_pipeline(run["project_id"], target_run=run)
            return load("runs", run_id)
    return await stop_run_attempt(run)


async def stop_run_attempt(run: dict) -> dict:
    """只终止快照指向的 worker；等待其清理期间，其他入口可能已经恢复同一 run_id。"""
    run_id, attempt = run["id"], run.get("attempt", 1)
    with LOCK:
        current = load("runs", run_id)
        if current.get("attempt", 1) != attempt or current["status"] not in ACTIVE | {"awaiting_input"}:
            return current
        task = WORKERS.get(run_id)
        # 并发取消共用第一次信号，让正在释放的模型连接或临时文件完成清理。
        if not task or not task.cancelling():
            event(run_id, "cancelled", "用户已请求取消本次执行", {"attempt": attempt})
            if task:
                task.cancel()
    if task:
        try:
            await task
        except asyncio.CancelledError:
            pass
    with LOCK:
        current = load("runs", run_id)
        # 已退出的真实 worker 会写下自己的终态。即便同轮答复的新 worker 也已退出，也不要代写。
        if (current.get("attempt", 1) != attempt or WORKERS.get(run_id) is not task
                or current["status"] not in ACTIVE | {"awaiting_input", "cancelled"}):
            return current
        return set_status(run_id, "cancelled", error="用户取消")


def resume_run(run_id: str, *, request_id: str | None = None, request_scope: str = "rest",
               pipeline_id: str | None = None, control_receipt: dict | None = None,
               model_provider: str | None = None, model_id: str | None = None) -> dict:
    """在原线程和工作区开启下一轮，可以显式选择模型；省略的字段沿用上一轮。"""
    # 只用请求中给出的选择计算摘要，确保旧请求和换模后的网络重试均可重放。
    overrides = {key: value for key, value in (("model_provider", model_provider), ("model_id", model_id))
                 if value is not None}
    submission = control_receipt or describe_submission(request_id, request_scope, {"run_id": run_id, **overrides})
    with LOCK:
        run = load("runs", run_id)
        if submission:
            for previous in run.get("resumptions", []):
                if (previous["scope"], previous["request_id"]) == (submission["scope"], submission["request_id"]):
                    if previous["sha256"] != submission["sha256"]:
                        raise ValueError("request_id 已用于不同参数，请为新请求生成新的标识")
                    return run
        if run["status"] not in {"failed", "cancelled", "interrupted"}:
            raise ValueError("仅失败、取消或中断任务可以恢复")
        previous_provider = run.get("provider", "codex-login")
        previous_model = run.get("model", model_runtime.LEGACY_CODEX_MODEL)
        provider = overrides.get("model_provider", previous_provider)
        model = overrides.get("model_id", previous_model)
        if overrides:
            model_runtime.validate_selection(provider, model)
        project = load("projects", run["project_id"])
        from app.services.workflow.pipeline import require_owner
        if run.get("execution_mode") != "standalone":
            require_owner(project, pipeline_id)
            index = [key for key, _ in STAGES].index(run["stage"])
            if project["stages"][index]["run_id"] != run_id:
                raise ValueError("该任务已被新运行取代，不能恢复过期检查点")
            verify_confirmed_dependencies(project, run["stage"])
            ensure_workspace_available(project)
        resumptions = run.get("resumptions", []) + ([submission] if submission else [])
        attempt = run.get("attempt", 1) + 1
        changed = (provider, model) != (previous_provider, previous_model)
        entry = _event_entry(run, "resumed", "从原检查点恢复，沿用工作区及此前产物", {
            "attempt": attempt, "previous_model_provider": previous_provider, "previous_model_id": previous_model,
            "model_provider": provider, "model_id": model, "model_changed": changed,
        })
        # 在启动 worker 前一次保存轮次、实际身份、切换记录及去重收据，供进程重启后追溯。
        set_status(run_id, "queued", progress=0, error=None, last_error=run.get("error"),
                   attempt=attempt, provider=provider, model=model, events=[*run["events"], entry],
                   resumptions=resumptions, pipeline_id=pipeline_id)
        WORKERS[run_id] = asyncio.create_task(execute_run(run_id, resume=True))
        return load("runs", run_id)


def confirm_stage(project_id: str, stage_id: str, note: str = "", *, pipeline_id: str | None = None) -> dict:
    with LOCK:
        project = load("projects", project_id)
        from app.services.workflow.pipeline import require_owner
        require_owner(project, pipeline_id)
        stage = next((item for item in project["stages"] if item["id"] == stage_id), None)
        if not stage or stage["status"] != "awaiting_confirmation":
            raise ValueError("该阶段尚无可确认的真实运行结果")
        run = load("runs", stage["run_id"])
        final_artifacts = [item for item in run["artifacts"] if not item.get("preview")]
        if not final_artifacts or run["status"] != "awaiting_confirmation":
            raise ValueError("阶段产物不完整，不能确认")
        verify_knowledge_reads(run)
        # 旧运行没有技能快照时保持原确认契约，新运行必须实际读完冻结版本。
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
        for artifact in final_artifacts:
            artifact_file(run["id"], artifact["id"])
        event(run["id"], "confirmed", "按用户确认的全流程计划通过阶段校验" if pipeline_id else "用户确认了阶段产物",
              {"note": note, "confirmed_by": "pipeline" if pipeline_id else "user"})
        set_status(run["id"], "completed", progress=100, **confirmed_inputs)
        project = load("projects", project_id)
        stage = next(item for item in project["stages"] if item["id"] == stage_id)
        stage["confirmed_at"] = now()
        stage["confirmed_by"] = "pipeline" if pipeline_id else "user"
        save("projects", project)
        return get_project(project_id)


def _artifact_directory(run_id: str) -> Path:
    """快照根必须在私有存储内，不能把某个运行的目录链接到其他运行或在线工作区。"""
    root = STORE / "artifacts"
    if root.is_symlink() or (root / run_id).is_symlink():
        raise ValueError("产物归档目录不能使用符号链接")
    return checked_child(root, run_id)


def verified_artifact(run: dict, artifact_id: str) -> tuple[dict, Path]:
    """以同一份运行记录定位元数据和快照；远程调用传入刚通过项目鉴权的记录。"""
    from app.services.workflow.artifact_privacy import RetiredArtifacts
    artifact = next((item for item in run["artifacts"] if item["id"] == artifact_id), None)
    if not artifact or RetiredArtifacts.load(STORE).matches(artifact["path"], artifact["sha256"]):
        raise FileNotFoundError("产物不存在")
    # 快照位于当前运行目录，返回时再次校验边界与哈希，避免链接替换。
    path = checked_child(_artifact_directory(run["id"]), artifact["stored_path"])
    if not path.is_file():
        raise ValueError("产物已丢失或哈希不匹配")
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != artifact["sha256"]:
            raise ValueError("产物已丢失或哈希不匹配")
    return artifact, path


def artifact_file(run_id: str, artifact_id: str) -> Path:
    return verified_artifact(load("runs", run_id), artifact_id)[1]


def publish_generated_preview(run_id: str, name: str, content: bytes) -> None:
    """仅由生图工具在独占写入成功后调用，不接收工作区文件或从事件反推图片。"""
    with LOCK:
        try:
            run = load("runs", run_id)
        except FileNotFoundError:
            # 单独装配生产工具时可以没有持久运行；不得凭工具参数创建伪运行。
            return
        if run["stage"] != "art" or run["status"] not in ACTIVE:
            raise ValueError("仅能给正在执行的美术运行发布生成图预览")
        digest = hashlib.sha256(content).hexdigest()
        record = art_snapshot(_artifact_directory(run_id), run_id, name, digest, io.BytesIO(content), "generated_asset")
        if any(item["id"] == record["id"] and item.get("preview") for item in run["artifacts"]):
            return
        # 同一版本在恢复时也只有一个入口；生成记录和真实字节从不交给模型自行声明。
        run["artifacts"] = [item for item in run["artifacts"] if item["id"] != record["id"]]
        run["artifacts"].append({**record, "preview": True})
        run["updated_at"] = now()
        save("runs", run)


def publish_project(project_id: str, slug: str) -> dict:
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
        for artifact in run.get("artifacts", []):
            artifact_file(run["id"], artifact["id"])
        publication = publish_game(ROOT, resolve_workspace(project["workspace"]), project, run, slug,
                                   verify_dependencies=verify_confirmed_dependencies,
                                   manifest_dir=STORE / "inputs" / run["id"] / "validation-sources")
        project["publication"] = publication
        save("projects", project)
        event(run["id"], "game_published", "已发布通过验收的网页构建", publication)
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
        save("runs", run)
        event(run_id, "metadata_reconciled", "依据真实历史工具日志补齐产物来源；状态、正文和哈希保持不变", {
            "provenance": {kind: sum(item["provenance"] == kind for item in run["artifacts"]) for kind in {item["provenance"] for item in run["artifacts"]}}})
        return load("runs", run_id)


def collect_artifacts(run_id: str, workspace: Path, before: dict, *, include_source_archive: bool = True) -> list[dict]:
    """把本次生成和改动文件复制为不可变运行快照，历史阶段不受后续覆盖影响。"""
    import shutil
    after = snapshot(workspace)
    paths = [name for name, digest in after.items() if before.get(name) != digest]
    if not include_source_archive:
        # 未完成本轮交付时只归档诊断现场，不能捡起共享目录里旧运行留下的 ZIP。
        paths = [name for name in paths if name != "releases/modified-project.zip"]
    current = load("runs", run_id)
    if current.get("runtime_only"):
        # 只读试玩只向调用方交付报告。探查截图留在隔离副本，原游戏素材与源码不作为产物归档。
        paths = [name for name in paths if Path(name).parts[0] in {"workflow", "docs", "evidence"}
                 and Path(name).suffix.lower() in {".md", ".json"}]
    from app.services.workflow.import_tools import delivers_source_archive
    if include_source_archive and delivers_source_archive(current):
        # 完整工程交付不受普通日志/文本快照的 5 MB 单文件限制。
        name = "releases/modified-project.zip"
        archive = workspace / name
        if archive.is_file() and not archive.is_symlink():
            with archive.open("rb") as stream:
                after[name] = hashlib.file_digest(stream, "sha256").hexdigest()
            if name not in paths:
                paths.append(name)
    report = f"workflow/{current['stage']}.md"
    write_hashes = written_file_evidence(current)
    written_paths = set(write_hashes)
    validation_paths = set()
    reference_paths = set()
    generated_hashes = {}
    processed_hashes = {}
    for item in current["events"]:
        if item["type"] == "validation_completed":
            validation_paths.update(item["data"].get("changed_paths", []))
        if item["type"] == "image_generated":
            generated_hashes[item["data"]["path"]] = item["data"]["sha256"]
        if item["type"] == "image_processed":
            processed_hashes[item["data"]["path"]] = item["data"]["sha256"]
        if item["type"] == "reference_asset_copied":
            reference_paths.add(item["data"]["path"])
        if item["type"] == "unity_assets_exported":
            # 导出的归档通常超过普通快照上限。只接收工具实际生成且仍与原哈希一致的字节。
            data = item["data"]
            name = f"releases/unity-assets-{data['sha256']}.zip"
            if data["path"] != name or name in reference_paths:
                continue
            archive = workspace_files.checked_child(workspace, name)
            if archive.is_file() and not archive.is_symlink():
                with archive.open("rb") as stream:
                    digest = hashlib.file_digest(stream, "sha256").hexdigest()
                if digest == data["sha256"]:
                    after[name] = digest
                    reference_paths.add(name)
                    if name not in paths:
                        paths.append(name)
    # 相同正文的合法重写仍需真实工具成功证据，单纯读取旧报告不能通过门禁。
    rewritten = report in written_paths
    if report in after and report not in paths and rewritten:
        paths.append(report)
    # 已有授权资源也属于美术交接产物；依据实际清单快照，供前端直接预览。
    if current["stage"] == "art":
        manifest = workspace / "workflow" / "art-manifest.json"
        if manifest.is_file():
            if "workflow/art-manifest.json" in after and "workflow/art-manifest.json" not in paths:
                paths.append("workflow/art-manifest.json")
            try:
                for asset in json.loads(manifest.read_text(encoding="utf-8")).get("assets", []):
                    name = asset.get("path")
                    # 明确交接的资源即使超过普通快照大小上限，也必须有完整证据快照。
                    if isinstance(name, str) and name not in after:
                        resource = checked_child(workspace, name)
                        if resource.is_file() and not resource.is_symlink():
                            after[name] = hashlib.sha256(resource.read_bytes()).hexdigest()
                    if name in after and name not in paths:
                        paths.append(name)
                    if name in after:
                        reference_paths.add(name)
            except (ValueError, TypeError, AttributeError):
                pass
    base = _artifact_directory(run_id)
    # 全部候选（包括恢复时保留的 ZIP 和美术清单补入项）共用已证实的私有字节索引。
    retired = RetiredArtifacts.load(STORE)
    result = []
    for name in paths:
        if retired.matches(name, after[name]):
            continue
        source = checked_child(workspace, name)
        provenance = "workspace_observation"
        if name in reference_paths:
            provenance = "reference_asset"
        if name in validation_paths:
            provenance = "validation_output"
        if name in written_paths and write_hashes[name] == after[name]:
            provenance = "agent_edit"
        if generated_hashes.get(name) == after[name]:
            provenance = "generated_asset"
        # 只标记仍与实际处理结果相同的版本，后续外部改动不能沿用旧来源。
        if processed_hashes.get(name) == after[name]:
            provenance = "processed_asset"
        if current["stage"] == "art":
            # 美术最终版本与预览共用不可覆盖的存储；即使工作区刻意使用快照同名路径也不会相撞。
            with source.open("rb") as stream:
                result.append(art_snapshot(base, run_id, name, after[name], stream, provenance))
        else:
            target = checked_child(base, name)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
            result.append(artifact_record(run_id, name, name, target.stat().st_size, after[name], provenance))
    return result


async def execute_run(run_id: str, resume: bool = False) -> None:
    """实际主链：官方建图→指定身份模型推理→工具执行→产物证据→等待确认。"""
    worker = WORKERS.get(run_id)
    if worker is not None and worker is not asyncio.current_task():
        return
    run = load("runs", run_id)
    project = load("projects", run["project_id"])
    workspace = resolve_workspace(project["workspace"])
    before = run.get("initial_snapshot")
    artifacts = None
    source_archive_ready = False
    standalone = run.get("execution_mode") == "standalone"
    emit = lambda kind, message, data=None: event(run_id, kind, message, data)
    try:
        # 运行中无法预测剩余图步。只记录真实操作，不再逐次更新估算百分比和项目状态。
        set_status(run_id, "running", progress=None, error=None)
        emit("phase_started", "正在准备本次运行环境", {"phase": "preparing"})
        if standalone:
            from app.services.workflow.standalone import prepare_copy
            directory = STORE / "inputs" / run_id / "standalone"
            if before is not None and not (directory / "workspace").is_dir():
                raise ValueError("独立工作副本已丢失，请新建一次独立任务")
            workspace = await run_workspace_io(prepare_copy, workspace, directory, project)
        # 空工程的合法快照就是 {}；恢复沿用最初输入，不能把生成物重新当作原始文件。
        if before is None:
            before = await run_workspace_io(snapshot, workspace)
            game_files = None
            if run.get("link_pipeline") and run["stage"] in {"art", "code"}:
                game_files = await run_workspace_io(workspace_files.source_snapshot, workspace)
            with LOCK:
                run = load("runs", run_id)
                run["initial_snapshot"] = before
                if game_files is not None:
                    run["initial_game_files"] = game_files
                save("runs", run)
        api_mode = run.get("provider") == "api-key"
        runtime = await model_runtime.inspect_runtime("api-key", run["model"]) if api_mode else await inspect_runtime(run["model"])
        emit("runtime_checked", "已检查本次模型身份与配置，真实调用以model_completed为准", runtime)
        if not runtime["available"]:
            raise RuntimeError(runtime.get("error") or "指定身份下的模型不可用，不能替换模型或身份")
        with LOCK:
            run = load("runs", run_id)
            run["capabilities"] = runtime.get("capabilities", model_runtime.capabilities())
            save("runs", run)

        tools = create_workflow_tools(
            root=ROOT, knowledge_dir=KNOWLEDGE_DIR, workspace=workspace, run=run,
            emit=emit, load_run=lambda: load("runs", run_id),
            skill_input_dir=STORE / "inputs" / run_id / "skills",
        )

        model = (model_runtime.create_api_model(run["model"], emit) if api_mode
                 else CodexChatModel(model_name=run["model"], event_callback=emit))
        instructions, prompt = build_run_prompts(run, project, resume)
        middleware = [create_tool_guard(workspace, emit, link_stage=run["stage"] if run.get("link_pipeline") else None)]
        transport = LLM_MODEL_INDEX[run["model"]]["provider"] if api_mode else "codex-login"
        if transport in {"anthropic", "openai"}:
            from app.services.workflow.visual_context import create_visual_context_adapter
            from app.services.workflow.visual_retry import has_repeated_visual_recovery, visual_retry_step
            # 在框架摘要之后、供应商格式转换之前缩减历史读图。当前工程和检查点保存原图。
            # 如上一次精简后仍发生传输错误，只对正要恢复的失败图步启用高画质传输副本。
            retry_step = visual_retry_step(run["events"]) if resume else None
            # 同一模型在两个不同图步证实降载有效后，后面的批量读图可以提前用同尺寸传输副本。
            # 单独主动读图继续保留原始像素。
            reduced_batches = resume and has_repeated_visual_recovery(run["events"], run["model"])
            def check_recovered_uploads():
                # 只在一次降载模型调用成功后读取日志，识别本 worker 刚完成的第二个恢复图步。
                return has_repeated_visual_recovery(load("runs", run_id)["events"], run["model"])

            middleware.append(create_visual_context_adapter(workspace, emit, retry_graph_step=retry_step,
                                                            reduced_batch_uploads=reduced_batches,
                                                            on_retry_success=check_recovered_uploads))
        if any(item["type"] == "resumed" and item.get("data", {}).get("model_changed") for item in run["events"]):
            from app.services.workflow.model_messages import create_model_handoff_adapter
            # 换模后的每次调用（含再次恢复和人工补充之后）都可能读到混合历史。
            middleware.append(create_model_handoff_adapter(run["provider"], run["model"],
                                                         text_only_tool_images=transport in {"codex-login", "deepseek"}))
        if transport == "openai":
            from app.services.workflow.model_messages import create_api_message_adapter
            # 与模型实例使用相同协议，兼容模型不能套用 GPT 的 Responses 历史处理。
            middleware.append(create_api_message_adapter(stateless_responses=bool(model.use_responses_api),
                                                        preview_evidence=bool(run.get("link_pipeline"))))
        STORE.mkdir(parents=True, exist_ok=True)
        async with AsyncSqliteSaver.from_conn_string(str(STORE / "checkpoints.sqlite")) as checkpointer:
            backend = create_runtime_backend(STORE, run, workspace)
            agent = create_deep_agent(model=model, backend=backend, tools=tools,
                                      system_prompt=instructions, middleware=middleware, checkpointer=checkpointer, name="game_workflow")
            # 上限按图节点步数计算；模型、消息适配与工具都会占步，完整游戏生产需留出调试空间。
            config = {"configurable": {"thread_id": run_id}, "recursion_limit": 300}
            state = await agent.aget_state(config) if resume else None
            # 有未完成节点时续跑检查点，不插入Human打断待完成工具消息；当前attempt
            # 与重验要求已写进新建图的system_prompt，恢复后的下一次推理仍能看到。
            inputs = None if state and state.next else {"messages": [{"role": "user", "content": prompt}]}
            from app.services.workflow.human_input import pending_interrupts
            pending = pending_interrupts(state) if state else []
            if pending:
                answers = run.get("pending_answers", {})
                if set(answers) == {item["id"] for item in pending}:
                    inputs = Command(resume=answers)
                else:
                    set_status(run_id, "awaiting_input", interrupts=pending)
                    return
            async for update in agent.astream(inputs, config, stream_mode="updates"):
                for node, values in update.items():
                    if not isinstance(values, dict):
                        continue
                    for message in values.get("messages", []):
                        data = message.model_dump(mode="json") if hasattr(message, "model_dump") else message
                        emit("graph_update", "DeepAgents 节点执行完成", {"node": node, "message": data})
            state = await agent.aget_state(config)
            pending = pending_interrupts(state)
            if pending:
                emit("human_input_requested", "Agent 需要补充或确认，已保存检查点并暂停", {"interrupts": pending})
                set_status(run_id, "awaiting_input", interrupts=pending, pending_answers={})
                return
            messages = state.values.get("messages", [])
            summary = next((str(message.text) for message in reversed(messages) if message.type == "ai" and not getattr(message, "tool_calls", [])), "")
        emit("phase_started", "正在核验最终交付", {"phase": "final_verification"})
        manifest_dir = STORE / "inputs" / run_id / "validation-sources"
        current = load("runs", run_id)
        verify_skill_reads(current, STORE / "inputs" / run_id / "skills")
        verify_knowledge_reads(current)
        if run["stage"] == "art":
            manifest = json.loads((workspace / "workflow" / "art-manifest.json").read_text(encoding="utf-8"))
            verify_art_manifest(workspace, manifest)
        if run["stage"] == "test" and not standalone:
            verify_confirmed_dependencies(project, "test")
        if run.get("source_import"):
            from app.services.workflow.import_tools import (
                complete_import_validations, delivers_source_archive, verify_import_result, write_import_archive,
            )
            await complete_import_validations(tools, current, workspace, manifest_dir=manifest_dir)
            current = load("runs", run_id)
            changes = await run_workspace_io(verify_import_result, ROOT, workspace, current)
        verified_sources = None
        if run["stage"] in {"code", "test"}:
            if run.get("source_import") and not run.get("runtime_only"):
                # 归档直接复用门禁正在核对的逐文件清单，避免验收和实际复制间混入新版本。
                verified_sources = await run_workspace_io(workspace_files.source_snapshot, workspace)
            await run_workspace_io(verify_validation_evidence, current, workspace, inputs=verified_sources,
                                   manifest_dir=manifest_dir)
        emit("phase_started", "正在归档交付文件", {"phase": "archiving"})
        if run.get("source_import") and delivers_source_archive(current):
            await run_workspace_io(write_import_archive, workspace, changes, store=STORE,
                                   settings=run["source_import"], verified_sources=verified_sources)
            source_archive_ready = True
        artifacts = await run_workspace_io(collect_artifacts, run_id, workspace, before)
        if not any(item["path"] == f"workflow/{run['stage']}.md" for item in artifacts):
            raise RuntimeError("模型未产出当前阶段的真实报告，不能进入确认")
        event(run_id, "artifacts_collected", "已归档真实产物快照、来源类别与哈希", {"count": len(artifacts),
              "provenance": {kind: sum(item["provenance"] == kind for item in artifacts) for kind in {item["provenance"] for item in artifacts}}})
        set_status(run_id, "completed" if standalone else "awaiting_confirmation", progress=100, summary=summary, artifacts=artifacts,
                   interrupts=[], pending_answers={})
    except asyncio.CancelledError:
        # 用户答复或恢复检查点后可能已有新的 worker；旧协程只能回写自己的退出状态。
        with LOCK:
            if WORKERS.get(run_id) is worker:
                set_status(run_id, "cancelled", error="执行已取消")
        raise
    except Exception as error:
        # 清理模型连接或检查点时也可能抛普通异常，不能让旧异常覆盖已接手运行的状态及产物。
        if WORKERS.get(run_id) is not worker:
            return
        if worker is not None and worker.cancelling():
            set_status(run_id, "cancelled", error="执行已取消")
            return
        message = model_runtime.safe_error(error) or type(error).__name__
        event(run_id, "failed", "阶段执行失败", {"error": message, "error_type": type(error).__name__})
        # 副本初始化失败时尚无运行产物，不能归档原工程中的文件。
        if artifacts is None and before is not None and (
                not standalone or workspace == STORE / "inputs" / run_id / "standalone/workspace"):
            try:
                artifacts = await run_workspace_io(collect_artifacts, run_id, workspace, before,
                                                   include_source_archive=source_archive_ready)
            except Exception as archive_error:
                emit("artifact_collection_failed", "未能归档失败现场，保留已交付快照",
                     {"error": model_runtime.safe_error(archive_error)})
        # 收集失败或副本丢失时保留上一轮的归档索引；已成功收集的空现场则按实际结果更新。
        if artifacts is None:
            set_status(run_id, "failed", error=message)
        else:
            set_status(run_id, "failed", error=message, artifacts=artifacts)
    finally:
        with LOCK:
            if worker is not None and WORKERS.get(run_id) is worker:
                WORKERS.pop(run_id)


def recover_interrupted_runs() -> None:
    """服务启动后识别此前未结束任务；保留检查点，等待用户明确恢复。"""
    for path in (STORE / "runs").glob("*.json"):
        run = json.loads(path.read_text(encoding="utf-8"))
        if run["status"] in ACTIVE:
            # 异常退出后仅能确定上一次已经落盘的活动时间，停机时段不累计。
            event(run["id"], "interrupted", "服务重启导致运行中断，可从检查点恢复")
            set_status(run["id"], "interrupted", ended_at=run.get("updated_at"), error="服务重启，等待恢复")
    from app.services.workflow.pipeline import recover_pipelines
    recover_pipelines()


async def shutdown_workers() -> None:
    """优雅关闭先取消并等待进程退出，再标记中断供下次恢复。"""
    from app.services.workflow.pipeline import shutdown_pipelines
    await shutdown_pipelines()
    active = list(WORKERS.items())
    for _, task in active:
        task.cancel()
    await asyncio.gather(*(task for _, task in active), return_exceptions=True)
    for run_id, _ in active:
        set_status(run_id, "interrupted", error="服务关闭，等待恢复")
