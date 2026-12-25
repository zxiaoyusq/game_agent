"""创建游戏项目。保留调用方提交身份，分开处理需求准备、原工程取得和项目落盘。"""

import hashlib
import json
import shutil
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import KW_ONLY, asdict, dataclass, replace
from pathlib import Path
from uuid import uuid4

from app.services import documents
from app.services.game_deletion_receipts import ensure_workspace_not_deleting
from app.services.workflow import game_sources, model_runtime, project_imports, workspace
from app.services.workflow.stages import STAGES
from app.services.workflow.submissions import describe_submission, find_request_record, find_submission
from app.services.workflow.auto_source import CaptureBusy, RecoveryRequired
from app.services.workflow.level_assets import LevelAssetError, require_level_assets
from app.services.workflow.recovery_sources import recover_uploaded, resolve_recovery
from app.services.workflow.templates import linked_remake_plan, recovery_plan


@dataclass(frozen=True, slots=True)
class ProjectRequest:
    """保留省略模型、来源和执行计划的语义，归一化时不改动调用方输入。"""

    name: str
    brief: str | dict
    workspace: str | None
    references: list[str]
    genre_id: str | None = None
    framework_id: str | None = None
    knowledge_paths: list[str] | None = None
    _: KW_ONLY
    request_id: str | None = None
    request_scope: str = "rest"
    model_provider: str = "codex-login"
    model_id: str | None = None
    production_plan: dict | None = None
    source_import: dict | None = None
    source_url: str | None = None
    web_source_owner: str | None = None
    auto_capture: bool = False
    link_action: str | None = None
    unity_upload: bool = False


def _prepare_request(request: ProjectRequest, root: Path,
                     validate_plan: Callable[[dict], dict]) -> tuple[ProjectRequest, dict, str | None]:
    """显式提交的链接属于请求摘要。由需求推断的链接已在原文中，不再重复计入。"""
    payload = {
        "name": request.name, "brief": request.brief, "workspace": request.workspace,
        "references": request.references, "genre_id": request.genre_id, "framework_id": request.framework_id,
        "knowledge_paths": request.knowledge_paths or [],
    }
    plan = request.production_plan
    if plan is not None:
        plan = validate_plan(plan)
        payload["production_plan"] = dict(plan)
        # 保留自主模式上线前的摘要，默认关闭与未填写等价。
        if not plan["autonomous"]:
            payload["production_plan"].pop("autonomous")

    scope, request_id = request.request_scope, request.request_id
    url, upload, guidance = request.source_url, request.source_import, None
    if request.unity_upload:
        # 已有开发者构建的客户可直接把页面和上传件绑定，后续轮询不得悄悄换回采集来源。
        if not url or not request.link_action or plan or game_sources.excludes_recovery(request.brief):
            raise ValueError("Unity 上传恢复需明确目标链接和改版要求，且允许重构和测试")
        payload["unity_upload"] = True
    if url is not None:
        if upload is not None or request.workspace:
            raise ValueError("按链接导入时请只提供 source_url，由服务器选择登记包并创建独立工作区")
        url = game_sources.normalize_game_url(url)
        if request.unity_upload and (not (scope or "").startswith("mcp:")
                                     or (game_sources.portal_page(url) or ("",))[0] != "poki"):
            raise ValueError("按链接接收开发者 Unity 构建需要 MCP 提交的 Poki 游戏详情页")
        payload["source_url"] = url
    elif upload is not None:
        if not project_imports.explicit_import_intent(request.brief):
            raise ValueError("导入工程需在需求中明确表达‘基于上传工程来开发’；仅上传附件或用作参考不会进入此模式")
        if request.workspace:
            raise ValueError("导入工程由服务器创建独立工作区，不能指定已有目录")
        upload = project_imports.ProjectImport.model_validate(upload).model_dump()
        if upload["target_engine"] is None:
            upload.pop("target_engine")  # 旧上传回执不包含未指定的目标引擎。
        payload["source_import"] = upload
    elif project_imports.explicit_import_intent(request.brief):
        raise ValueError("需求要求基于上传工程开发，请先上传ZIP并提供source_import；不会自动创建空白工程")
    elif not request.workspace:
        url, guidance = game_sources.infer_brief_source(root, request.brief)
        if url and request.web_source_owner:
            scope = request.web_source_owner

    if request_id is None and (url is not None or guidance):
        request_id = uuid4().hex  # 缺源时返回可续接的标识。
    prepared = replace(request, production_plan=plan, source_import=upload, source_url=url,
                       request_scope=scope, request_id=request_id)
    return prepared, payload, guidance


def _previous_submission(store: Path, request: ProjectRequest) -> tuple[dict | None, documents.DocumentKey | None, dict | None]:
    """在项目锁内查询原项目和待补源请求，网页与 MCP 使用各自的命名空间。"""
    scope, request_id = request.request_scope, request.request_id
    if request_id is None:
        return None, None, None
    pending_key = documents.receipt_key(store, "awaiting_sources", scope, request_id)
    pending = documents.read(pending_key) if documents.exists(pending_key) else None
    previous = find_request_record(store / "projects", scope, request_id)
    if previous is None and request.source_url and request.web_source_owner:
        # 旧网页未解析需求里的链接，创建回执仍在共享 rest 命名空间。
        previous = find_request_record(store / "projects", "rest", request_id)
    return previous, pending_key, pending


def _upload_key(request: ProjectRequest, revision: int = 0) -> str:
    """只接续这一调用方、页面和建项请求指定的补件，不按名称或上传时间猜测。"""
    identity = f"{request.request_scope}\0{request.request_id}\0{request.source_url}"
    if revision:
        identity += f"\0{revision}"
    return "link-source-" + hashlib.sha256(identity.encode()).hexdigest()


def _supplement_id(root: Path, request: ProjectRequest, revision: int = 0) -> str | None:
    """只选本次补件，采集器回执和其他客户端的工程均不能代替上传。"""
    owner = request.request_scope
    key = _upload_key(request, revision)
    receipts = documents.read_all(project_imports.storage(root), "*/record.json",
                                  fields=("request_id", "owner", "user_supplied", "upload_id"))
    matches = [row["upload_id"] for row in receipts.values() if row.get("owner") == owner
               and row.get("request_id") == key and row.get("user_supplied") is True]
    if not matches:
        return None
    if len(matches) != 1:
        raise ValueError("对应补件不唯一，请检查上传回执")
    return matches[0]


def _uploaded_source(root: Path, request: ProjectRequest, canonical: str):
    """用本次等候回执签收上传的运行 ZIP。普通 H5 直接导入，封包工程复用原有恢复分支。"""
    owner = request.request_scope
    upload_id = _supplement_id(root, request)
    if not upload_id:
        return None
    info = project_imports.inspect_project(root, owner, upload_id)
    if info["skipped_count"] or info.get("engine") != "static-web":
        return None, "补件须为单入口、无排除文件的静态 H5 ZIP。其他工程请另用 inspect_project_import 指定根目录。"
    filename, archive = project_imports.original_file(root, owner, upload_id)
    selected, digest, profile = info["project_root"], info["sha256"], info["engine_profile"]
    if profile["source_engine"] == "defold" and profile["package_form"] == "web-export":
        return None, RecoveryRequired(upload_id, digest, "packed_defold", "")
    require_level_assets(archive, project_root=selected)
    origin = game_sources.RegisteredSource(source_url=canonical, archive_sha256=digest, filename=filename,
                                            project_root=selected, package_kind="web-release", version=digest[:16],
                                            title=request.name[:200].strip()).model_dump()
    return ({"upload_id": upload_id, "project_root": selected}, {**origin, "method": "user_upload"}), ""


def _check_poki(root: Path, request: ProjectRequest, check: dict):
    """先找同版登记包。空结果且无阻塞原因时才进入原有采集器。"""
    from app.services.workflow.auto_source import poki_listing

    url = check["canonical_url"]
    listing = poki_listing(root, url)
    check["listing"] = listing["reason_code"]
    if not listing.get("game_id"):
        reason = {"verification_required": "Poki 详情页要求人机验证",
                  "detail_unavailable": "暂时无法读取 Poki 详情页",
                  "unmatched_game": "Poki 详情页没有唯一匹配的游戏"}.get(check["listing"], "Poki 身份回执无效")
        return None, f"{reason}，未尝试下载运行包。可提供工程或登记同版来源。"
    check["game_id"] = listing["game_id"]
    try:
        if alias := game_sources.resolve_poki_alias(root, request.request_scope, url, listing):
            return alias, ""
    except LevelAssetError as error:
        return None, str(error)
    if check["mode"] == "metadata_only":
        message = (f"已识别 Poki 游戏 {check['game_id']}。本次仅允许识别来源，未找到同版登记工程，"
                   "未下载运行包。请登记同版工程后原参重试。")
        if request.production_plan and game_sources.poki_source_mode(request.brief, None) == "capture":
            message += "若限制来自客户端自行添加的计划，请保留用户全部要求，省略 production_plan，用新 request_id 提交。"
        return None, message
    return None, ""


def _resolve_source(root: Path, request: ProjectRequest, pending: dict | None,
                    check: dict) -> tuple[tuple[dict, dict] | None, str | RecoveryRequired, bool]:
    """优先使用已登记的工程。仅在原请求允许采集时自动取得原包，已签收的恢复版本保持冻结。"""
    scope, url = request.request_scope, request.source_url
    page = game_sources.portal_page(url)
    poki = page and page[0] == "poki"
    if poki:
        check.update(platform="poki", canonical_url=page[1], mode="registered_only", capture_attempted=False)
    waiting = (pending or {}).get("recovery")
    if request.unity_upload:
        check.update(mode="user_upload", source_engine="unity", recovery_route="unity-webgl")
        if pending and pending.get("source_check"):
            check.update(pending["source_check"])
        elif game_sources.poki_source_mode(request.brief, None) != "registered_only":
            from app.services.workflow.auto_source import poki_listing
            try:
                listing = poki_listing(root, page[1])
            except CaptureBusy as error:
                return None, str(error), True
            check.update(listing=listing["reason_code"])
            if listing.get("game_id"):
                check["game_id"] = listing["game_id"]
        return _unity_source(root, request, page[1], None, check)
    # 已冻结 Unity 版本时，新登记包不能取代本次指定的版本或改变恢复分支。
    if (waiting and waiting.get("source_engine") == "unity" and request.link_action and not request.production_plan
            and not game_sources.excludes_recovery(request.brief)):
        check.update(pending.get("source_check", {}))
        return _unity_source(root, request, page[1] if page else url, RecoveryRequired(**waiting), check)
    try:
        resolved = game_sources.resolve_registered_source(root, scope, url)
    except LevelAssetError as error:
        return None, str(error), False
    if resolved is not None:
        return resolved, "", False
    if not request.auto_capture:
        return None, "未找到该链接对应的团队工程，请登记可用的游戏 ZIP 后以原参数重试。", False
    if poki:
        check["mode"] = game_sources.poki_source_mode(request.brief, request.production_plan)
        if check["mode"] == "registered_only":
            return None, "本次限制为只查团队登记。未命中，未访问 Poki 或下载运行包。请登记工程后原参重试。", False
    # 仅自动改版请求可以使用本身份已核实的恢复包；失败后补件须匹配首次签收的版本。
    if request.link_action and request.production_plan is None and check.get("mode") != "metadata_only":
        recovered = resolve_recovery(root, scope, url, (waiting or {}).get("runtime_sha256"))
        if recovered:
            return recovered, "", False
    supplement = None
    if not waiting and pending and pending.get("capture_failure"):
        # 只在出现等待回执后查用户补件，避免常规新建项目扫描历史上传。
        if (page and page[0] in {"yandex", "poki"} and scope.startswith("mcp:")
                and check.get("mode") != "metadata_only"):
            try:
                supplement = _uploaded_source(root, request, page[1])
            except LevelAssetError as error:
                return None, str(error), False
        # 发布目录可原地修复，门户来源可补登或更新。旧链接仍保留原有等待策略。
        if not page or page[0] not in {"owned", "yandex", "poki"}:
            return None, pending["capture_failure"], False
    from app.services.workflow.auto_source import acquire_source
    try:
        if poki and waiting:
            # 仅重查恢复状态时继续引用原版签收时的身份，不能与线上新版本混用。
            check.update(pending.get("source_check", {}))
        elif poki and not supplement:
            alias, reason = _check_poki(root, request, check)
            if alias or reason:
                return alias, reason, False
            check["capture_attempted"] = True
        resolved, message = (None, RecoveryRequired(**waiting)) if waiting else (
            supplement or acquire_source(root, scope, url))
        if poki and isinstance(message, RecoveryRequired):
            check.update(capture_attempted=bool(message.evidence_id), runtime_status=message.status)
            if message.source_engine:
                check["source_engine"] = message.source_engine
        if (isinstance(message, RecoveryRequired) and request.link_action and not request.production_plan
                and not game_sources.excludes_recovery(request.brief)):
            if message.source_engine == "unity":
                return _unity_source(root, request, page[1] if page else url, message, check)
            recovered, detail = recover_uploaded(root, scope, url, message)
            if recovered:
                return recovered, "", False
            message = replace(message, detail=detail)
        return resolved, message, False
    except CaptureBusy as error:
        if poki:
            check["capture_attempted"] = False
        return None, str(error), True


def _unity_source(root: Path, request: ProjectRequest, canonical: str, receipt: RecoveryRequired | None, check: dict):
    """只有 Unity 恢复任务才查上传件。失败保留原始回执，允许补正 ZIP 后继续同一申请。"""
    from app.services.workflow.unity_recovery import prepare

    check.update(source_engine="unity", recovery_route="unity-webgl")
    revision = check.get("upload_revision", 0)
    upload_id = _supplement_id(root, request, revision)
    try:
        result = prepare(root, request.request_scope, canonical, request.brief, upload_id, receipt)
    except (ValueError, OSError) as error:
        detail = str(error) if isinstance(error, ValueError) else "Unity 原件无法复核，请检查已上传文件。"
        if upload_id:
            # 上传本身是不可变的，错版补正只轮换补件键，保持建项请求与原版回执不变。
            check["upload_revision"] = revision + 1
            check["upload_error"] = detail
        elif check.get("upload_error"):
            detail = check["upload_error"]
        return None, replace(receipt, detail=detail) if receipt else detail, False
    return result, "", False


def _profile(request: ProjectRequest) -> dict | None:
    """先核验手选知识，执行时才冻结对应正文。旧项目未指定框架时沿用原有行为。"""
    framework = "native-web" if request.source_import else request.framework_id
    if request.genre_id is None and framework is None and not request.knowledge_paths:
        return None
    from app.services.production_library import resolve_profile, snapshot_knowledge
    profile = resolve_profile(request.genre_id or "general", framework or "cocos-web")
    paths = list(dict.fromkeys([*profile.get("knowledge_paths", []), *(request.knowledge_paths or [])]))
    snapshot_knowledge(paths)
    profile["knowledge_paths"] = paths
    _sign_profile(profile)
    return profile


def _sign_profile(profile: dict) -> None:
    # 摘要只覆盖当前配置，不能把上次计算的摘要本身计入。
    profile.pop("sha256", None)
    profile["sha256"] = hashlib.sha256(json.dumps(profile, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def _commit_project(request: ProjectRequest, submission: dict | None, selection: dict, *, root: Path, store: Path,
                    now: Callable[[], str], preview_location: Callable[[dict], tuple[Path, str]],
                    prepared: project_imports.PreparedImport | None = None) -> str:
    """仅在项目锁内建立工作区、冻结导入来源并写入项目文档。"""

    # 链接创建在首次取得原包后才设置阶段或生成自动计划，不把衍生值写回请求摘要。
    linked = request.source_url is not None
    recovery = prepared and prepared.metadata.get("origin", {}).get("recovery")
    unity = prepared and prepared.metadata.get("origin", {}).get("unity_recovery")
    three = prepared and prepared.metadata.get("origin", {}).get("three_recovery")
    link_pipeline = bool(three) or (linked and (request.link_action == "pipeline" or bool(recovery or unity))
                                    and request.production_plan is None)
    plan = request.production_plan
    if link_pipeline:
        if three:
            from app.services.workflow.three_recovery import production_plan
            plan = production_plan()
        elif unity:
            from app.services.workflow.unity_recovery import production_plan
            plan = production_plan(unity["brand"])
        else:
            plan = recovery_plan() if recovery else linked_remake_plan()
    profile = _profile(request)
    identifier = uuid4().hex
    directory = workspace.resolve_workspace(root, request.workspace or f"games/{identifier}")
    ensure_workspace_not_deleting(root, store, directory)
    # 指定已有目录仅限普通项目。导入只接收自己新建的目录，失败时不会清理同名旧工程。
    directory.mkdir(parents=True, exist_ok=prepared is None)
    project = {
        "id": identifier, "name": request.name, "brief": request.brief,
        "workspace": directory.relative_to(root.resolve()).as_posix(), **selection,
        "references": list(dict.fromkeys(workspace.normalize_reference(root, path) for path in request.references)),
        "created_at": now(),
        "stages": [{"id": key, "label": label, "status": "pending", "run_id": None, "confirmed_at": None}
                   for key, label in STAGES],
    }
    if submission:
        project["submission"] = submission
    if linked and not link_pipeline and request.link_action in {"art", "code"}:
        project["link_stage"] = request.link_action
        name, logo = game_sources.brand_changes(request.brief)
        if request.link_action == "code" and (name or logo):
            # 原始范围随项目冻结，后续重试不能被新提示词或变更后的判断规则放宽。
            project["link_brand"] = {"name": name, "logo": logo, "reskin": game_sources.requests_reskin(request.brief)}
    if link_pipeline:
        project["link_pipeline"] = True
    if plan is not None:
        next(stage for stage in project["stages"] if stage["id"] == "test")["label"] = "双端试玩与交付" if unity or three else "构建交付"
        project.update(production_plan=plan, pipeline={"id": uuid4().hex, "status": "draft", "run_id": None})
        if recovery and link_pipeline:
            # 草稿的技能预览与实际启动采用同一路由。历史运行不会经过创建入口。
            project["pipeline"]["validation_policy"] = "incremental-v1"
    if profile is not None:
        project.update(genre_id=profile["genre"]["id"], framework_id=profile["framework"]["id"],
                       knowledge_paths=profile["knowledge_paths"], production_profile=profile)
        preview_location(project)
    project_key = documents.project_key(store, identifier)
    if prepared is None:
        documents.write(project_key, project)
    else:
        # 导入工程沿用包内的构建规范，不能套用新建工程的验证命令和资料清单。
        profile = project["production_profile"]
        project["source_import"] = prepared.metadata
        profile["knowledge_paths"] = []
        project["knowledge_paths"] = []
        profile["framework"]["required_validations"] = ["import:build", "import:test", "import:check"]
        profile["framework"]["preview_entry"] = ".game-agent/build/index.html"
        _sign_profile(profile)
        try:
            project_imports.commit_import(root, request.request_scope, prepared, directory, identifier,
                                          project_document=(project_key, project))
        except Exception:
            # 提交成功但连接丢失时仍有可能收到异常。只有查明确实未提交，才移除本次独占的目录。
            if not documents.exists(project_key):
                shutil.rmtree(directory)
            raise
    return identifier


def create_project(request: ProjectRequest, *, root: Path, store: Path, lock: AbstractContextManager,
                   now: Callable[[], str], get_project: Callable[[str], dict],
                   preview_location: Callable[[dict], tuple[Path, str]], validate_plan: Callable[[dict], dict]) -> dict:
    """锁内核对重放、保留请求。锁外取得原包，再次核对提交身份后才能落盘。"""
    request, payload, guidance = _prepare_request(request, root, validate_plan)
    with lock:
        previous, pending_key, pending = _previous_submission(store, request)
        scope = previous["submission"]["scope"] if previous else request.request_scope
        # 省略型号时优先沿用上次接受的型号，不受默认值升级影响。
        model = request.model_id
        if model is None and previous:
            model = previous.get("model_id", model_runtime.LEGACY_CODEX_MODEL)
        elif model is None and pending is not None:
            model = pending["model_id"]
        model = model or model_runtime.DEFAULT_MODEL
        if (request.model_provider, model) != ("codex-login", model_runtime.LEGACY_CODEX_MODEL):
            payload.update(model_provider=request.model_provider, model_id=model)
        submission = describe_submission(request.request_id, scope, payload)
        if previous:
            if submission != previous["submission"]:
                raise ValueError("request_id 已用于不同参数，请为新请求生成新的标识")
            return get_project(previous["id"])
        if pending is not None and submission != pending["submission"]:
            raise ValueError("request_id 已用于不同参数的待补源请求，请为新请求生成新的标识")
        if guidance:
            from app.services.workflow.submission_status import source_selection
            source_selection({**submission, "scope": request.web_source_owner or scope}, guidance)
            return {"status": "needs_source_selection", "started": False, "name": request.name,
                    "brief": request.brief, "request_id": request.request_id, "message": guidance}
        selection = model_runtime.validate_selection(request.model_provider, model)
        if request.source_url is None and request.source_import is None:
            identifier = _commit_project(request, submission, selection, root=root, store=store,
                                         now=now, preview_location=preview_location)
            return get_project(identifier)
        if request.source_url is not None and pending is None:
            documents.write(pending_key, {"submission": submission, "model_id": model, "request": payload})

    origin = None
    if request.source_url is not None:
        check = {}
        resolved, message, busy = _resolve_source(root, request, pending, check)
        with lock:
            # 等待取包期间，另一个同参调用可能已经完成创建。
            if previous := find_submission(store / "projects", submission):
                return get_project(previous["id"])
            if resolved and (recovery := resolved[1].get("recovery")):
                if game_sources.excludes_recovery(request.brief):
                    return {"status": "awaiting_source", "started": False, "source_url": request.source_url,
                            "name": request.name, "request_id": request.request_id, "recovery": recovery,
                            "message": "该版本需要重构和测试，与本次限制冲突，未自动启动。可另提供可独立运行的工程。"}
                # 同一版本的不同任务可有不同美术要求，不能覆写共用的登记项。
                resolved = resolved[0], {**resolved[1], "recovery": {**recovery, "requested_stage": request.link_action}}
            if resolved is None:
                extra = {}
                if isinstance(message, RecoveryRequired):
                    extra["recovery"] = asdict(message)
                    if game_sources.excludes_recovery(request.brief):
                        message = "已签收原包。当前需求排除重构或测试，请提供可直接修改的工程。"
                    else:
                        message = ("可通过 runtime_package 下载原始运行包。当前包无法直接修改并验收。"
                                   + message.detail + "补齐后使用相同参数重试四阶段，不自动发布。")
                page = game_sources.portal_page(request.source_url)
                if page and page[0] == "yandex":
                    check.update(platform="yandex", app_id=page[1].rsplit("/", 1)[-1], canonical_url=page[1])
                if check:
                    extra["source_check"] = check
                    unity_wait = check.get("recovery_route") == "unity-webgl"
                    if (request.auto_capture and not busy and scope.startswith("mcp:") and
                            (unity_wait or (not extra.get("recovery") and check.get("mode", "capture") == "capture"))):
                        extra["source_upload"] = {"tool": "get_upload_info", "kind": "project",
                                                  "temporary_upload": True,
                                                  "request_id": _upload_key(request, check.get("upload_revision", 0)),
                                                  "instructions": "有可修改的原包时补充 filename、sha256 和 size_bytes，"
                                                                  "上传后按原参数重试 create_project。"}
                if request.auto_capture and not busy:
                    receipt = documents.read(pending_key)
                    updated = {**receipt, **extra, "capture_failure": message}
                    if "source_upload" not in extra:
                        updated.pop("source_upload", None)
                    if updated != receipt:
                        documents.write(pending_key, updated)
                return {"status": "acquiring_source" if busy else "awaiting_source", "started": False,
                        "source_url": request.source_url, "request_id": request.request_id,
                        "name": request.name, "brief": request.brief, "message": message, **extra}
        upload, origin = resolved
        request = replace(request, source_import=upload)

    # 上传和链接都走同一条解压路径。重新取得锁后先核对回执，再安装目录和写入基线。
    with project_imports.stage_import(root, request.request_scope, request.source_import, origin) as prepared:
        # 链接请求未指定改版任务时，本次只导入工程，原包可供后续制作复用。
        # 已指定改版任务的链接与直接导入的工程共用 Three.js 重构判断。
        if request.source_url is None or request.link_action:
            from app.services.workflow.three_recovery import prepare
            prepare(root, request, prepared)
        with lock:
            if previous := find_submission(store / "projects", submission):
                return get_project(previous["id"])
            identifier = _commit_project(request, submission, selection, root=root, store=store, now=now,
                                         preview_location=preview_location, prepared=prepared)
            project = get_project(identifier)
            if request.source_url is not None:
                documents.delete(pending_key, missing_ok=True)
            return project
