"""将业务操作显式注册为 MCP 工具；保持异步入口，共享工作流所在的事件循环。"""

import asyncio
from contextlib import contextmanager
from functools import partial
from typing import Annotated, Literal

from fastmcp import FastMCP
from fastmcp.exceptions import ResourceError, ToolError
from fastmcp.server.dependencies import get_access_token
from pydantic import Field
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse

from app.mcp import catalog
from app.mcp.auth import ClientTokenVerifier, Identifier, MCPClient, MCPPermissionDenied, MCPSettings
from app.mcp.control_targets import ControlTarget, RunTarget
from app.mcp.link_pipeline import LinkPipelineRequests
from app.services import art_image, production_library
from app.services.image_jobs import ImageJobs
from app.services.workflow import engine, model_runtime, pipeline, remote, remote_actions, reference_inputs
from app.services.workflow import game_sources, task_controls
from app.services.workflow import project_imports, task_routing, unity_assets, upload_quota, writeback_checks, writeback_store
from app.services.workflow.project_imports import ProjectImport
from app.services.workflow.templates import ProductionPlan

RequestId = Annotated[str, Field(
    pattern=r"^[A-Za-z0-9_.:-]{1,128}$",
    description="本次操作的唯一标识；重试须复用，新操作须换新标识",
)]
Stage = Literal["prototype", "art", "code", "test"]
StagePrompt = Annotated[str, Field(max_length=20000, description="用户本阶段的原始需求，保留明确约束，勿追加 Skill 或模板的默认选项")]
ModelProvider = Literal["api-key", "codex-login"]
ModelId = Annotated[str, Field(min_length=1, max_length=200)]
Limit = Annotated[int, Field(ge=1, le=50)]
Offset = Annotated[int, Field(ge=0)]
READ_ONLY = {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True}
WRITE = {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True}
SERVER_VERSION = "3.1.4"
GUIDE_DISCOVERY = (
    '已接入客户端重新连接后刷新工具列表。先调用 query_catalog({"kind":"guide"}) 阅读当前接入指南、迁移和用法，'
    f'也可读取 MCP 资源 {catalog.CLIENT_GUIDE_URI}。'
)


@contextmanager
def business_errors():
    """预期业务失败作为 MCP 工具错误返回；未知异常由框架屏蔽细节。"""
    try:
        yield
    except PermissionError as error:
        raise MCPPermissionDenied(model_runtime.safe_error(error)) from None
    except (FileNotFoundError, ValueError) as error:
        raise ToolError(model_runtime.safe_error(error)) from None


DEFAULTS_GUIDANCE = (
    "任务提示词保留用户原话。Skill、示例和模板的默认值是建议，不得追加为用户的强制要求。"
    "用户要求拆出已导入工程的美术并分析 JS 复用时保留导出要求，交给独立任务。"
    "图片网关和可选型号见 get_capabilities 的 model_runtime.capabilities.image_service。"
    "用户只指定换皮、Skill 或供应商时，保留该要求并让工厂自动选图片型号。保留用户偏好的原意，仅在用户明确限定时锁定型号。"
)

UNITY_WRITEBACK_GUIDANCE = (
    "已准备 Unity WebGL 原生贴图候选与换皮交接 ZIP 时，先用 get_project 查看 unity_writeback；"
    "需在清单指定隔离项目应用时调用 apply_unity_web_replacements，使用已上传的最终清单 reference_path。"
    "applied 表示已回写并通过移动和桌面视口的启动检查，业务操作与存档以实际验收记录为准。"
)

ENTRY_GUIDANCE = (
    "仅生成或编辑一张图用 start_image_job，随后用 get_image_job 下载。"
    "已有项目单做策划、换皮、编码或测试用 start_standalone_task，原样传需求，工厂在副本中选择阶段与 Skill。"
    "已明确独立阶段时给同一工具传 stage。start_stage 专用于用户要求在正式工作区手动推进当前阶段。"
    "用户给游戏链接并要求修改原游戏时，创建项目请将链接填入 create_project.source_url，保留原始 brief。"
    "原游戏链接只要求换皮或只要求加关卡也用 create_project，取包后只跑对应独立阶段。返回 standalone_run.id 后用 get_run 跟踪。"
    "一句话同时要求换皮和实现或丰富关卡玩法时（测试可省略），直接调用 create_project，保留原话并省略 production_plan；"
    "工厂将自动补源、运行四阶段并交付 ZIP，关闭自动发布。acquiring_source 时按 poll_after_seconds 用原参数重查，拿到项目 ID 后查询 get_project。"
    "作为创作参考的链接只放 brief。单个明确的原游戏修改或取包需求也支持直接传原话。"
    "needs_source_selection 时指明原游戏或澄清用途。awaiting_source 时登记工程后用原 request_id 和参数重试。"
    "端到端制作先用 query_catalog 的 templates 目录选模板，再按 id 读取完整配置，创建项目后用 start_pipeline。"
)

MODEL_GUIDANCE = (
    "连接工厂使用 MCP Bearer Token。model_provider=api-key 使用服务器配置的模型 API Key，调用方无需提供模型 API Key，也不要向用户索取。"
    f"新项目默认使用 api-key 和 {model_runtime.DEFAULT_MODEL}，已有项目继承自己的模型配置。"
    "需要使用服务器的 Codex 登录时可选择 codex-login。"
)

CONFIRMATION_GUIDANCE = (
    "全流程由用户确认计划并启动一次，各阶段自动验收，通过 get_project 查看进度。"
    "手动阶段仅在 get_run.requires_confirmation 为 true 时请用户核对产物，再用 confirm_stage。"
    "独立任务在工程副本完成后，直接按 get_run.delivery.items 返回的 download_url 认证下载，取件不需要发布或重跑。"
    "任一模式出现 requires_input 时，按 interrupts 向用户提问，"
    "问题有下一页时给 get_run 传 question_offset=next_question_offset，取全后用 answer_questions 提交。"
)

FOLLOW_UP_GUIDANCE = (
    "get_run 默认返回状态、activity 和待答问题。用 activity.phase、elapsed_seconds 和 last_activity_at 说明正在做什么，执行中 progress=null。带 after_event=0 可从头取日志，续读用 next_event_cursor。"
    "已完成的独立任务优先用 delivery.items 的链接，以同一 MCP Bearer 发起 HTTP GET。"
    "需要完整清单、运行中预览或文本分页时用 query_artifacts。下载地址以回执为准。"
    "取消或恢复时，将查询结果的 control_target 原样传给 cancel_task 或 resume_task，并提供 request_id。"
    "kind=run 影响该运行，kind=pipeline 影响整条已授权计划。resume_task 可按用户要求传 model_id 或 model_provider 给当前阶段换模，省略项沿用该运行的选择。"
    "同一次请求重试保留原 target、模型参数和 request_id。"
)


def create_mcp_app(settings: MCPSettings):
    """挂载工作流与独立单图入口；MCP 会话的断线不会取消后台作业。"""
    verifier = ClientTokenVerifier(settings.clients)
    action_lock = asyncio.Lock()
    standalone_tasks = task_routing.StandaloneTasks(public_url=settings.public_url)
    run_view = partial(remote.run_view, public_url=settings.public_url)
    link_requests = LinkPipelineRequests()
    image_jobs = ImageJobs(engine.ROOT, engine.STORE / "image_jobs")
    server = FastMCP(
        "游戏研发工作流", version=SERVER_VERSION, auth=verifier, mask_error_details=True,
        instructions=(
            GUIDE_DISCOVERY + ENTRY_GUIDANCE + UNITY_WRITEBACK_GUIDANCE
            + "从对话取项目 ID，必要时用 list_projects 匹配。上传用 get_upload_info：project 走工程 ZIP，reference 走附件。"
            "明确要求基于上传工程开发时，用 inspect_project_import 检查 upload_id，再给 create_project 传 source_import；附件使用 reference_path。"
            "创建、启动、恢复时由客户端生成 request_id，同参重试复用。routing 按 poll_after_seconds 原样重查，"
            "needs_clarification 时询问并用新标识提交补全的需求，requires_pipeline 时核对完整流程或发布意图。"
            "已启动运行用 get_run 查询，全流程用 get_project 取得 pipeline.run_id。"
            + FOLLOW_UP_GUIDANCE + MODEL_GUIDANCE + CONFIRMATION_GUIDANCE + DEFAULTS_GUIDANCE
        ),
    )

    def current_client() -> MCPClient:
        """身份只取认证上下文，工具参数不能覆盖调用方或授权项目。"""
        token = get_access_token()
        if token is None or token.client_id not in verifier.clients:
            raise MCPPermissionDenied("需要有效的客户端身份")
        return verifier.clients[token.client_id]

    def browser_upload_info(kind: str) -> dict:
        """正式工作台和 MCP 同域部署，独立部署的纯 API 实例沿用自己的文件传输入口。"""
        if settings.public_url.rstrip("/") != "https://pagent.ahagamecenter.com/mcp":
            return {}
        return {
            "browser_upload_url": f"https://pagent.ahagamecenter.com/tools/game-upload/index.html?kind={kind}&check=1",
            "browser_instructions": "若脚本 TLS 握手重置，请在能打开工厂的系统浏览器打开此链接。页面会用空请求检查上传接口。显示连接成功后，选择文件，使用同一 MCP Token 上传，重试沿用原 request_id。",
        }

    async def http_token(request: Request):
        """文件接口与调用记录共用一次身份校验，只将已验证的客户端标识交给监控。"""
        scheme, _, credential = request.headers.get("authorization", "").partition(" ")
        token = await verifier.verify_token(credential) if scheme.lower() == "bearer" and credential else None
        if token:
            request.state.mcp_client = token.client_id
        return token

    def authorize_image_project(client: MCPClient, project_id: str | None):
        """无项目作业限可创建项目的身份；绑定项目的作业每次读取时重查授权。"""
        if project_id is not None:
            remote.require_project(project_id, client.project_ids)
        elif not client.can_create_projects:
            raise PermissionError("此客户端需要指定有权访问的 project_id 才能使用单图作业")

    def image_job_record(client: MCPClient, job_id: str) -> dict:
        record = image_jobs.get(job_id, client.client_id)
        authorize_image_project(client, record["project_id"])
        return record

    def image_job_view(record: dict) -> dict:
        if record["status"] == "completed":
            return {**record, "download_url": f"{settings.public_url.rstrip('/')}/image-jobs/{record['id']}/image",
                    "authentication": "下载时携带提交作业的 MCP Bearer 令牌"}
        if record["status"] in {"queued", "running"}:
            return {**record, "poll_after_seconds": 3}
        return record

    async def project_action(project_id: str, operation: str, request_id: str, **parameters) -> dict:
        """鉴权与串行边界共用，防止同一 MCP 请求并发重试重复启动、验收或发布。"""
        client = current_client()
        with business_errors():
            remote.require_project(project_id, client.project_ids)
            async with action_lock:
                project = remote_actions.perform_project_action(
                    project_id, operation, request_id, f"mcp:{client.client_id}", **parameters)
            return remote.project_view(project)

    async def control_task(action: task_controls.ControlAction, target: ControlTarget, request_id: str, *,
                           model_provider: ModelProvider | None = None, model_id: str | None = None) -> dict:
        """每次先验证调用方权限，再处理收据。作用范围、轮次和当前归属均由服务端核对。"""
        client = current_client()
        frozen = target.model_dump(exclude_none=True)
        with business_errors():
            if isinstance(target, RunTarget):
                remote.require_run(target.run_id, client.project_ids)
            else:
                remote.require_project(target.project_id, client.project_ids)
            async with action_lock:
                record, replayed = await task_controls.perform(action, frozen, request_id, f"mcp:{client.client_id}",
                                                               model_provider=model_provider, model_id=model_id)
            view = run_view(record) if isinstance(target, RunTarget) else remote.project_view(record)
            return {**view, "affected_target": frozen, "replayed": replayed}

    @server.tool(annotations=READ_ONLY)
    async def get_capabilities(
        model_provider: ModelProvider = "api-key", model_id: ModelId = model_runtime.DEFAULT_MODEL,
    ) -> dict:
        """查看阶段、框架、权限与指定模型来源的配置状态；默认只检查API配置，不发起计费推理或更改任务默认值。"""
        from app.services.workflow.publishing import STATIC_SUFFIXES
        client = current_client()
        with business_errors():
            runtime = await remote.runtime_view(model_provider, model_id)
        return {
            "server_version": SERVER_VERSION,
            "client_guide": {"tool": "query_catalog", "arguments": {"kind": "guide"}, "resource": catalog.CLIENT_GUIDE_URI},
            "stages": [{"id": key, "name": label} for key, label in engine.STAGES],
            "genres": [
                {key: item.get(key) for key in ("id", "label", "description", "knowledge_paths")}
                for item in production_library.GENRES
            ],
            "frameworks": [
                {key: item.get(key) for key in ("id", "label", "status", "knowledge_paths")}
                for item in production_library.FRAMEWORKS
            ],
            "project_ids": client.project_ids, "can_create_projects": client.can_create_projects,
            "model_runtime": runtime,
            "model_providers": [{"id": "api-key", "label": "服务器 API Key"},
                                {"id": "codex-login", "label": "服务器 Codex 登录"}],
            "default_model_selection": {"model_provider": "api-key", "model_id": model_runtime.DEFAULT_MODEL},
            "requires_human_confirmation": False, "automatic_restart_recovery": False,
            "stage_confirmation": {"manual_workflow": "confirm_stage", "pipeline": "automatic", "standalone": "none"},
            "workflow_features": {"project_import": True, "registered_source_url": True, "link_remake_pipeline": True, "templates": True, "production_plans": True, "reference_inputs": True,
                                  "human_input": True, "autonomous_mode": True, "pipeline_control": True, "resume_model_selection": True,
                                  "visual_context_compaction": True,
                                  "manual_stage_confirmation": True, "standalone_stages": True,
                                  "natural_language_tasks": True, "live_art_previews": True, "publishing": True},
            "standalone_tasks": {"tool": "start_standalone_task", "stages": task_routing.stage_catalog(),
                                 "delivery": {"tool": "get_run", "field": "delivery"}},
            "task_control": {"target_field": "control_target", "cancel": "cancel_task", "resume": "resume_task"},
            "single_image": {"submit": "start_image_job", "status": "get_image_job",
                             "configured": art_image.model_catalog()["configured"],
                             "project_required": not client.can_create_projects,
                             "max_references": 4, "sizes": sorted(art_image.ALLOWED_SIZES),
                             "qualities": sorted(art_image.ALLOWED_QUALITIES)},
            "import_runtime": {"static_asset_suffixes": sorted(STATIC_SUFFIXES), "standalone_readonly_playtest": True,
                               "unity_asset_export": {"available": unity_assets.available(), "agent_tool": "export_unity_web_assets",
                                                     "entry": "start_standalone_task", "stage": "prototype",
                                                     "outputs": ["PNG", "OBJ", "Unity JSON", "manifest.json", "Three.js example"]},
                               "unity_writeback": {"available": writeback_checks.available(),
                                                   "tool": "apply_unity_web_replacements", "status_tool": "get_project",
                                                   "scope": "交接清单指定的已导入隔离项目，逐项核对原生 Texture2D 候选和网页层文件",
                                                   "artifacts": list(writeback_store.ARTIFACTS)},
                               "engine_inspection": {"tool": "inspect_project_import", "field": "engine_profile",
                                                     "engines": ["unity", "cocos", "native-web", "unknown"],
                                                     "editor_source_stages_without_builder": ["prototype", "art"]},
                               "static_art_preview": "preview_imported_art",
                               "readonly_test_tools": ["prepare_import_browser", "inspect_import_runtime", "probe_import_gameplay", "get_project_changes"],
                               "prototype_tools": ["prepare_project_environment", "probe_import_gameplay", "get_project_changes"]},
            "editor_integrations": {"cocos_creator_editor": False, "creator_web_mobile_builder": False, "unity_editor": False},
            "reference_upload": {"allowed": client.can_create_projects, "max_bytes": reference_inputs.MAX_UPLOAD_BYTES,
                                 "max_client_bytes": upload_quota.MAX_CLIENT_BYTES},
            "catalog": {"tool": "query_catalog", "template_index": "game://catalog/templates", "skill_index": "game://catalog/skills"},
            "instructions": (GUIDE_DISCOVERY + ENTRY_GUIDANCE + UNITY_WRITEBACK_GUIDANCE + FOLLOW_UP_GUIDANCE
                             + MODEL_GUIDANCE + CONFIRMATION_GUIDANCE + DEFAULTS_GUIDANCE),
        }

    @server.tool(annotations=READ_ONLY)
    async def query_catalog(
        kind: Literal["guide", "templates", "skills", "references"],
        id: Annotated[str, Field(min_length=1, max_length=120, description="仅读取完整模板时提供其 id")] | None = None,
        query: Annotated[str, Field(max_length=200)] = "", offset: Offset = 0, limit: Limit = catalog.PAGE_SIZE,
    ) -> dict:
        """guide 读取当前接入、接口迁移和用法示例。其他类型可按关键词分页；templates 加 id 读完整模板。"""
        client = current_client()
        with business_errors():
            if id is not None:
                if kind != "templates" or query.strip():
                    raise ValueError("id 仅用于 templates 详情，不能同时指定搜索关键词")
                return await asyncio.to_thread(catalog.template_detail, id)
            if kind == "guide":
                if query.strip():
                    raise ValueError("接入指南请省略搜索关键词，返回的是整篇 Markdown")
                content = await asyncio.to_thread(catalog.client_guide)
                return {"server_version": SERVER_VERSION, "uri": catalog.CLIENT_GUIDE_URI,
                        "mime_type": "text/markdown", "content": content}
            return await asyncio.to_thread(catalog.catalog_page, kind, client.client_id, query, offset, limit)

    # 可用 Resources 的宿主能直接读取指南和公共目录；仅支持 Tools 的客户端也能查询。
    @server.resource(catalog.CLIENT_GUIDE_URI, mime_type="text/markdown")
    async def client_guide() -> str:
        """当前 MCP 接入说明、接口迁移与调用示例。"""
        current_client()
        return await asyncio.to_thread(catalog.client_guide)

    @server.resource("game://catalog/templates", mime_type="application/json")
    async def template_index() -> dict:
        """生产模板目录首页，可通过 query_catalog 继续分页。"""
        return await asyncio.to_thread(catalog.catalog_page, "templates", current_client().client_id)

    @server.resource("game://catalog/skills", mime_type="application/json")
    async def skill_index() -> dict:
        """Skill 路径、摘要与版本哈希首页，可通过 query_catalog 继续分页。"""
        return await asyncio.to_thread(catalog.catalog_page, "skills", current_client().client_id)

    @server.resource("game://catalog/templates/{template_id}", mime_type="application/json")
    async def template_resource(template_id: str) -> dict:
        """取得指定生产模板的完整配置。"""
        current_client()
        try:
            return await asyncio.to_thread(catalog.template_detail, template_id)
        except ValueError as error:
            raise ResourceError(model_runtime.safe_error(error)) from None

    @server.tool(annotations=READ_ONLY)
    async def list_projects(offset: Offset = 0, limit: Limit = 20) -> dict:
        """分页列出当前令牌允许访问的项目。"""
        client = current_client()
        projects = [item for item in engine.list_projects()
                    if "*" in client.project_ids or item["id"] in client.project_ids]
        items = [remote.project_view(item) for item in projects[offset:offset + limit]]
        return {"items": items, "total": len(projects), "next_offset": offset + len(items),
                "has_more": offset + len(items) < len(projects)}

    @server.tool(annotations=READ_ONLY)
    async def get_upload_info(
        kind: Literal["project", "reference"],
        sha256: Annotated[str, Field(pattern=r"^[0-9a-fA-F]{64}$", description="仅工程 ZIP 可按 SHA-256 找回已有回执")] | None = None,
    ) -> dict:
        """查认证 HTTP 上传方法。工程 ZIP 选 project 得 upload_id；图片、文档或交接包选 reference 得 reference_path。"""
        client = current_client()
        if not client.can_create_projects:
            raise MCPPermissionDenied("当前客户端没有上传权限")
        route = "projects" if kind == "project" else "references"
        info = {
            **browser_upload_info(route), "kind": kind, "url": f"{settings.public_url.rstrip('/')}/{route}/upload",
            "method": "POST", "query_parameters": ["filename", "request_id"],
            "body": "本机文件的原始字节，Content-Type: application/octet-stream",
            "authentication": "携带与 MCP 相同的 Authorization: Bearer 令牌",
            "max_client_bytes": upload_quota.MAX_CLIENT_BYTES,
        }
        if kind == "reference":
            if sha256 is not None:
                raise ToolError("sha256 仅支持 kind=project 的工程 ZIP")
            return {
                **info, "receipt_field": "reference_path", "allowed_suffixes": sorted(reference_inputs.ALLOWED_UPLOAD_SUFFIXES),
                "max_bytes": reference_inputs.MAX_UPLOAD_BYTES, "max_text_bytes": reference_inputs.MAX_TEXT_BYTES,
                "max_image_bytes": reference_inputs.MAX_IMAGE_BYTES,
                "result_usage": "reference_path 用于 create_project.references、start_image_job.reference_paths，或最终回写清单。重试复用同一 request_id 和文件。",
            }

        # 只有工程上传产生可按内容指纹找回的 upload_id，查找时沿用上传身份。
        info.update(receipt_field="upload_id", allowed_suffixes=[".zip"], max_bytes=project_imports.MAX_UPLOAD_BYTES,
                    max_expanded_bytes=project_imports.MAX_EXPANDED_BYTES,
                    instructions="上传后用 inspect_project_import 选择工程根目录。明确基于上传工程开发时将 upload_id 填入 create_project.source_import。")
        if sha256 is not None:
            with business_errors():
                info["matched_upload"] = await asyncio.to_thread(
                    project_imports.find_upload_by_digest, engine.ROOT, "mcp:" + client.client_id, sha256
                )
        return info

    @server.tool(annotations=READ_ONLY)
    async def inspect_project_import(upload_id: Identifier, project_root: str | None = None) -> dict:
        """只读检查本客户端上传的 ZIP。选择根目录后返回启动方式 engine、引擎与源码/导出形态 engine_profile、证据和可编辑范围。编辑器源码可单独做分析和美术，已有项目也可通过 get_project 读取。"""
        with business_errors():
            return await asyncio.to_thread(project_imports.inspect_project, engine.ROOT,
                                           "mcp:" + current_client().client_id, upload_id, project_root)

    @server.tool(annotations=WRITE)
    async def create_project(
        request_id: RequestId,
        name: Annotated[str, Field(min_length=1, max_length=120)],
        brief: Annotated[str | dict[str, str], Field(description="游戏需求正文，或模板的结构化brief对象")] = "",
        genre_id: str = "general",
        framework_id: str = "cocos-web",
        knowledge_paths: Annotated[list[str], Field(max_length=100)] | None = None,
        model_provider: ModelProvider = "api-key",
        model_id: ModelId | None = None,
        references: Annotated[list[str], Field(max_length=100)] | None = None,
        production_plan: ProductionPlan | None = None,
        source_import: ProjectImport | None = None,
        source_url: Annotated[str, Field(min_length=1, max_length=2048, description="原游戏 HTTPS 链接。换皮与玩法实现任务会对支持的未登记页面自动取包。与 source_import 互斥。")] | None = None,
    ) -> dict:
        """创建游戏项目。省略 production_plan 时，单项换皮或加关卡会自动取包并启动对应独立任务，同时要求两项则执行四阶段，关闭自动发布；acquiring_source 时同参重查。"""
        client = current_client()
        with business_errors():
            if not client.can_create_projects:
                raise PermissionError("当前客户端无权创建项目")
            if ((isinstance(brief, str) and len(brief) > 20000)
                    or (isinstance(brief, dict) and (len(brief) > 20 or any(len(value) > 12000 for value in brief.values())))):
                raise ValueError("项目需求过长；正文最多20000字，结构化字段最多20项、每项12000字")
            reference_paths = reference_inputs.validate_references(engine.ROOT, client.client_id, references or [])
            arguments = dict(
                name=name, brief=brief, workspace=None, references=reference_paths, genre_id=genre_id,
                framework_id=framework_id, knowledge_paths=knowledge_paths or [],
                request_id=request_id, request_scope=f"mcp:{client.client_id}",
                model_provider=model_provider, model_id=model_id,
                production_plan=production_plan.model_dump() if production_plan is not None else None,
                source_import=source_import.model_dump() if source_import else None,
                source_url=source_url,
            )
            # 确认存在唯一目标后才创建后台任务。保留原调用参数，让升级前相同请求仍命中原项目。
            action = None
            if source_import is None and production_plan is None and (source_url or game_sources.infer_brief_source(engine.ROOT, brief)[0]):
                action = game_sources.link_work(brief)
            project = await link_requests.submit(arguments, action) if action else await asyncio.to_thread(engine.create_project, **arguments)
            if project.get("status") in {"awaiting_source", "needs_source_selection", "acquiring_source"}:
                return project
            return remote.project_view(project)

    @server.tool(annotations=WRITE)
    async def start_pipeline(project_id: Identifier, request_id: RequestId) -> dict:
        """用户确认已保存的需求、模型、自主决策和发布选项后开始全流程；重试使用原request_id，不逐阶段索取输入。"""
        return await project_action(project_id, "start_pipeline", request_id)

    @server.tool(annotations=WRITE)
    async def resume_task(target: ControlTarget, request_id: RequestId,
                          model_provider: ModelProvider | None = None, model_id: ModelId | None = None) -> dict:
        """回传最新 control_target，从原检查点与工程副本恢复。可用 model_id 选模型，省略的模型或来源沿用该运行。流水线换模只作用于当前恢复的阶段。待答问题用 answer_questions。重试复用原目标、模型参数和 request_id。"""
        return await control_task("resume", target, request_id, model_provider=model_provider, model_id=model_id)

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def cancel_task(target: ControlTarget, request_id: RequestId) -> dict:
        """原样传入查询返回的 control_target。kind=run 仅停止当次运行，kind=pipeline 停止整条计划。重试用原目标和 request_id。"""
        return await control_task("cancel", target, request_id)

    @server.tool(annotations=WRITE)
    async def confirm_stage(project_id: Identifier, stage: Stage, run_id: Identifier, request_id: RequestId,
                            note: Annotated[str, Field(max_length=2000)] = "") -> dict:
        """仅用于用户确认手动阶段的真实产物；必须绑定当前run_id，完整流程按已确认计划自动验收。"""
        return await project_action(project_id, "confirm_stage", request_id, stage=stage, run_id=run_id, note=note)

    @server.tool(annotations=WRITE)
    async def publish_project(project_id: Identifier, slug: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")],
                              request_id: RequestId) -> dict:
        """用户授权后将通过验收的当前构建发布到独立试玩路径；源码、构建字节和阶段确认仍完整校验。"""
        return await project_action(project_id, "publish_project", request_id, slug=slug)

    @server.tool(annotations=READ_ONLY)
    async def get_project(project_id: Identifier) -> dict:
        """查看各阶段、pipeline.run_id、publication.url 和最新 Unity 换皮回执 unity_writeback。全流程按 pipeline.status 跟进，阶段交接由调度器验收。"""
        from app.services.workflow import unity_writeback
        with business_errors():
            project = remote.require_project(project_id, current_client().project_ids)
            receipt = await asyncio.to_thread(unity_writeback.latest, project_id)
            return {**remote.project_view(project),
                    "unity_writeback": remote.writeback_view(project_id, receipt, settings.public_url) if receipt else None}

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def apply_unity_web_replacements(
        project_id: Identifier, request_id: RequestId,
        plan_reference: Annotated[str, Field(min_length=1, max_length=1024, description="当前客户端上传最终换皮交接 ZIP 后取得的 reference_path")],
        data_path: Annotated[str, Field(max_length=1024, description="存在多个 Unity 数据入口时填写从导入检查取得的工程内相对路径")] = "",
    ) -> dict:
        """将已核验的原生 Texture2D 候选及网页层文件写回指定 Unity WebGL 隔离项目。使用同一 request_id 重试，get_project 查回执和回滚包。applied 涵盖回写与双视口启动。"""
        from app.services.workflow import unity_writeback
        client = current_client()
        with business_errors():
            project = remote.require_project(project_id, client.project_ids)
            receipt = await unity_writeback.apply(project=project, client_id=client.client_id, request_id=request_id,
                                                  plan_reference=plan_reference, data_path=data_path)
            return remote.writeback_view(project_id, receipt, settings.public_url)

    @server.tool(annotations=READ_ONLY)
    async def preview_skill_selection(
        project_id: Identifier, stage: Stage,
        prompt: StagePrompt = "",
        skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        skill_mode: Literal["auto", "manual"] = "auto",
        excluded_skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
    ) -> dict:
        """只读预览本项目当前阶段的技能选择与原因，不创建运行或改写确认状态。"""
        with business_errors():
            remote.require_project(project_id, current_client().project_ids)
            return engine.preview_skill_selection(project_id, stage, prompt, skill_paths,
                                                  skill_mode=skill_mode, excluded_skill_paths=excluded_skill_paths)

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def start_stage(
        project_id: Identifier, stage: Stage, request_id: RequestId,
        prompt: StagePrompt = "",
        skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        skill_mode: Literal["auto", "manual"] = "auto",
        excluded_skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        model_provider: ModelProvider | None = None,
        model_id: ModelId | None = None,
    ) -> dict:
        """在正式工程中启动指定手动阶段，按顺序验收。重做会使下游确认失效。独立试做或只读试玩用 start_standalone_task。"""
        client = current_client()
        scope = f"mcp:{client.client_id}"
        with business_errors():
            remote.require_project(project_id, client.project_ids)
            standalone_tasks.require_explicit_request(scope, request_id)
            return run_view(engine.start_run(
                project_id, stage, prompt, skill_paths,
                skill_mode=skill_mode, excluded_skill_paths=excluded_skill_paths,
                request_id=request_id, request_scope=scope, model_provider=model_provider, model_id=model_id,
            ))

    @server.tool(annotations=WRITE)
    async def start_standalone_task(
        project_id: Identifier, request_id: RequestId, prompt: StagePrompt = "", stage: Stage | None = None,
        skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        skill_mode: Literal["auto", "manual"] = "auto",
        excluded_skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        runtime_only: bool = False, model_provider: ModelProvider | None = None, model_id: ModelId | None = None,
    ) -> dict:
        """在工程副本独立做策划、换皮、编码或测试。省略 stage 时用用户原话自动选阶段与 Skill，routing 时用原参数重查。已导入的静态原包只读试玩用 stage=test、runtime_only=true。started=true 后用 id 查询 get_run，completed 时用 delivery.items 认证下载。同参找回已完成运行也返回 delivery。"""
        client = current_client()
        scope = f"mcp:{client.client_id}"
        with business_errors():
            project = remote.require_project(project_id, client.project_ids)
            if stage is None:
                if skill_paths or excluded_skill_paths or skill_mode != "auto" or runtime_only:
                    raise ValueError("指定 Skill 选项或 runtime_only 时请同时提供独立阶段 stage")
                return await standalone_tasks.start(project, prompt, request_id, scope,
                                                    model_provider=model_provider, model_id=model_id)
            standalone_tasks.require_explicit_request(scope, request_id)
            # 复用原显式副本请求的参数和提交摘要，迁移后的重试仍能找回历史运行。
            run = engine.start_run(project_id, stage, prompt, skill_paths, skill_mode=skill_mode,
                                   excluded_skill_paths=excluded_skill_paths, execution_mode="standalone",
                                   runtime_only=runtime_only, model_provider=model_provider, model_id=model_id,
                                   request_id=request_id, request_scope=scope)
            return {"started": True, "request_id": request_id, **run_view(run)}

    @server.tool(annotations=WRITE)
    async def start_image_job(
        request_id: RequestId, prompt: Annotated[str, Field(min_length=1, max_length=20000)],
        size: art_image.ImageSize = "1024x1024", quality: art_image.ImageQuality = "medium",
        model: ModelId | None = None, project_id: Identifier | None = None,
        reference_paths: Annotated[list[Annotated[str, Field(min_length=1, max_length=1024)]], Field(max_length=4)] | None = None,
    ) -> dict:
        """只生成一张图，直接用服务器图片 API，不调用文本模型、不改游戏。编辑参考图先上传，再传本客户端的 reference_path。返回作业 id；同参重试复用 request_id，之后轮询 get_image_job。"""
        client = current_client()
        with business_errors():
            authorize_image_project(client, project_id)
            record = await image_jobs.start(client_id=client.client_id, project_id=project_id,
                request_id=request_id, prompt=prompt, size=size, quality=quality, model=model,
                reference_paths=reference_paths or [])
            return image_job_view(record)

    @server.tool(annotations=READ_ONLY)
    async def get_image_job(job_id: Identifier) -> dict:
        """查看已提交单图的状态；completed 后直接用相同 Bearer 下载 PNG，不再次生图。"""
        client = current_client()
        with business_errors():
            return image_job_view(await asyncio.to_thread(image_job_record, client, job_id))

    @server.tool(annotations=READ_ONLY)
    def get_run(
        run_id: Identifier, after_event: Offset | None = None, event_limit: Limit = 20,
        question_offset: Offset = 0, question_limit: Limit = 20, include_details: bool = False,
    ) -> dict:
        """查询状态、实际操作 activity 和待答问题。用 phase、elapsed_seconds、last_activity_at 追踪运行，失败时看 error_kind。独立任务 completed 后，delivery.items 给出主产物下载地址和鉴权，使用原 MCP Bearer 发起 GET。after_event=0 开始读事件，后续传 next_event_cursor。问题按 next_question_offset 翻页，答全后提交 answer_questions。include_details=true 读取 Skill、已读版本和导入证据。"""
        # FastMCP 将同步只读工具放在线程池中，较大的运行 JSON 不占用工作流事件循环。
        with business_errors():
            run = remote.require_run(run_id, current_client().project_ids)
            return run_view(run, after_event=after_event, event_limit=event_limit,
                            question_offset=question_offset, question_limit=question_limit,
                            include_details=include_details, live_activity=True)

    @server.tool(annotations=WRITE)
    async def answer_questions(run_id: Identifier, request_id: RequestId,
                               answers: Annotated[dict[str, Annotated[str, Field(min_length=1, max_length=12000)]], Field(min_length=1, max_length=100)]) -> dict:
        """将用户对全部待补充问题的回答按ID提交，继续原检查点；答案不能伪称用户确认，断线重试复用request_id与原答案。"""
        client = current_client()
        with business_errors():
            remote.require_run(run_id, client.project_ids)
            result = pipeline.answer_run(run_id, answers, request_id=request_id, request_scope=f"mcp:{client.client_id}")
            return run_view(result)

    @server.tool(annotations=READ_ONLY)
    def query_artifacts(
        run_id: Identifier, artifact_id: Identifier | None = None, offset: Offset = 0, limit: Limit = 20,
        text_offset: Annotated[int, Field(ge=0, le=10000000)] = 0,
        text_limit: Annotated[int, Field(ge=1, le=16000)] = 8000,
    ) -> dict:
        """按 offset、limit 列产物及美术预览。传 artifact_id 校验文件，文本可用 text_offset、text_limit 按字符读取；二进制返回认证下载地址。"""
        with business_errors():
            allowed = current_client().project_ids
            if artifact_id is None:
                artifacts = remote.require_run(run_id, allowed)["artifacts"]
                start = min(offset, len(artifacts))
                items = [remote.artifact_view(run_id, item, settings.public_url) for item in artifacts[start:start + limit]]
                end = start + len(items)
                return {"items": items, "total": len(artifacts), "offset": start, "next_offset": end,
                        "has_more": end < len(artifacts)}
            # 正文读取和认证下载共用同一个项目权限和快照哈希检查。
            artifact, path = remote.artifact_file(run_id, artifact_id, allowed)
            result = remote.artifact_view(run_id, artifact, settings.public_url)
            if artifact["kind"] == "text":
                result.update(remote.text_page(path, text_offset, text_limit))
            return result

    @server.custom_route("/projects/upload", methods=["POST"])
    async def upload_project(request: Request):
        """上传已有游戏工程 ZIP，供后续检查和导入。"""
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的Bearer令牌"}, status_code=401)
        client = verifier.clients[token.client_id]
        if not client.can_create_projects:
            return JSONResponse({"error": "当前客户端无权上传工程"}, status_code=403)
        try:
            if int(request.headers.get("content-length", "0")) > project_imports.MAX_UPLOAD_BYTES:
                return JSONResponse({"error": "工程ZIP超过500MB限制"}, status_code=413)
            result = await project_imports.upload_project(engine.ROOT, "mcp:" + client.client_id,
                request.query_params.get("filename", ""), request.query_params.get("request_id", ""), request.stream())
            return JSONResponse(result, headers={"Cache-Control": "no-store"})
        except (ValueError, FileNotFoundError) as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409)

    @server.custom_route("/references/upload", methods=["POST"])
    async def upload_reference(request: Request):
        """上传项目参考资料，取得可在 MCP 工具中使用的引用路径。"""
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的 Bearer 令牌"}, status_code=401,
                                headers={"WWW-Authenticate": "Bearer", "Cache-Control": "no-store"})
        client = verifier.clients[token.client_id]
        if not client.can_create_projects:
            return JSONResponse({"error": "当前客户端没有上传项目参考资料的权限"}, status_code=403)
        try:
            content_length = request.headers.get("content-length")
            if content_length is not None and int(content_length) > reference_inputs.MAX_UPLOAD_BYTES:
                return JSONResponse({"error": "参考文件超过64MB限制"}, status_code=413)
            result = await reference_inputs.upload_reference(
                engine.ROOT, client.client_id, request.query_params.get("filename", ""),
                request.query_params.get("request_id", ""), request.stream())
            return JSONResponse(result, headers={"Cache-Control": "no-store"})
        except PermissionError as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=403)
        except (ValueError, FileNotFoundError) as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409)

    @server.custom_route("/image-jobs/{job_id}/image", methods=["GET"])
    async def download_job_image(request: Request):
        """只交付同一调用方已完成的 PNG，重新检查项目授权，不公开任何工作区路径。"""
        headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的 Bearer 令牌"}, status_code=401,
                                headers={**headers, "WWW-Authenticate": "Bearer"})
        client = verifier.clients[token.client_id]
        job_id = request.path_params["job_id"]
        try:
            await asyncio.to_thread(image_job_record, client, job_id)
            _, path = await asyncio.to_thread(image_jobs.file, job_id, client.client_id)
            return FileResponse(path, filename=f"{job_id}.png", media_type="image/png", headers=headers)
        except PermissionError:
            return JSONResponse({"error": "无权访问该图片"}, status_code=403, headers=headers)
        except FileNotFoundError:
            return JSONResponse({"error": "图片不存在"}, status_code=404, headers=headers)
        except ValueError as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409, headers=headers)

    @server.custom_route("/unity-writebacks/{project_id}/{receipt_id}/{filename}", methods=["GET"])
    async def download_unity_writeback(request: Request):
        """逐次重查项目授权，只交付该隔离项目回执登记的固定种类附件。"""
        from app.services.workflow import unity_writeback
        headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的 Bearer 令牌"}, status_code=401,
                                headers={**headers, "WWW-Authenticate": "Bearer"})
        project_id = request.path_params["project_id"]
        filename = request.path_params["filename"]
        try:
            remote.require_project(project_id, verifier.clients[token.client_id].project_ids)
            if filename not in writeback_store.ARTIFACTS:
                raise FileNotFoundError
            path = await asyncio.to_thread(unity_writeback.artifact, project_id, request.path_params["receipt_id"], filename)
            media_type = "application/json" if filename.endswith(".json") else "application/zip"
            return FileResponse(path, filename=filename, media_type=media_type, headers=headers)
        except PermissionError:
            return JSONResponse({"error": "无权访问该项目"}, status_code=403, headers=headers)
        except FileNotFoundError:
            return JSONResponse({"error": "换皮回执或产物不存在"}, status_code=404, headers=headers)
        except ValueError as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409, headers=headers)

    @server.custom_route("/artifacts/{run_id}/{artifact_id}", methods=["GET"])
    async def download_artifact(request: Request):
        """按运行和产物标识下载当前客户端有权读取的文件。"""
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的 Bearer 令牌"}, status_code=401,
                                headers={"WWW-Authenticate": "Bearer", "Cache-Control": "no-store"})
        try:
            client = verifier.clients[token.client_id]
            # 大型 ZIP 下载前的完整性校验放在线程中，其他客户端仍可查看任务进度。
            artifact, path = await asyncio.to_thread(
                remote.artifact_file, request.path_params["run_id"], request.path_params["artifact_id"], client.project_ids,
            )
            # 下载始终作为附件；HTML、SVG 等产物不在服务自身源下执行。
            return FileResponse(path, filename=artifact["name"], media_type="application/octet-stream",
                                headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})
        except PermissionError:
            return JSONResponse({"error": "无权访问该项目"}, status_code=403)
        except FileNotFoundError:
            return JSONResponse({"error": "产物不存在"}, status_code=404)
        except ValueError as error:
            return JSONResponse({"error": str(error)}, status_code=409)

    # 运行状态已经按 run_id 持久化，无需让 MCP 会话承担业务状态或客户端重连语义。
    app = server.http_app(path="/", stateless_http=True)
    app.state.standalone_tasks = standalone_tasks
    app.state.link_requests = link_requests
    app.state.image_jobs = image_jobs
    return app
