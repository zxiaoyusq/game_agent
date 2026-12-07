"""将业务操作显式注册为 MCP 工具；保持异步入口，共享工作流所在的事件循环。"""

import asyncio
from contextlib import contextmanager
from typing import Annotated, Literal

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from fastmcp.server.dependencies import get_access_token
from pydantic import Field
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse

from app.mcp.auth import ClientTokenVerifier, Identifier, MCPClient, MCPPermissionDenied, MCPSettings
from app.services import art_image, production_library
from app.services.image_jobs import ImageJobs
from app.services.workflow import engine, model_runtime, pipeline, remote, remote_actions, reference_inputs
from app.services.workflow import project_imports, task_routing, unity_assets, upload_quota, writeback_checks, writeback_store
from app.services.workflow.project_imports import ProjectImport
from app.services.workflow.templates import ProductionPlan, list_templates as workflow_templates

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


def create_mcp_app(settings: MCPSettings):
    """挂载工作流与独立单图入口；MCP 会话的断线不会取消后台作业。"""
    verifier = ClientTokenVerifier(settings.clients)
    action_lock = asyncio.Lock()
    standalone_tasks = task_routing.StandaloneTasks()
    image_jobs = ImageJobs(engine.ROOT, engine.STORE / "image_jobs")
    server = FastMCP(
        "游戏研发工作流", version="1.9.0", auth=verifier, mask_error_details=True,
        instructions=(
            "先查看能力和项目状态，再提交研发阶段。创建、启动、恢复均须提供 request_id；"
            "网络重试复用原标识。手动阶段启动返回run_id；全流程启动返回项目，先get_project取得pipeline.run_id，每3秒查询状态。"
            "完整流程先用get_template读取配置，再create_project传入references与production_plan，确认需求后start_pipeline。"
            "只生成或编辑一张图片，不要求改动游戏时，直接 start_image_job，再用 get_image_job 取下载地址，不要启动研发阶段。"
            "用户要求对工程执行独立工作（如‘这个项目只换皮，保留原玩法和动画’）时，首选 start_standalone_task。"
            "从当前对话取项目ID，必要时用 list_projects 匹配项目，若仍有多个可能才问用户。客户端自行生成 request_id，原样传 prompt，"
            "服务端自动选择策划、美术、编码或测试以及对应 Skill，不让用户填写阶段和模式。"
            "只读试玩静态原包可自动选 runtime_only，运行报告由平台真实浏览器生成，外壳和内层页可分别验证。"
            "routing 表示正在分派，按 poll_after_seconds 用同一参数再次调用该工具。"
            "回执 started=true 时按 id 跟进；美术图片生成后即可 list_artifacts 下载预览，不等 completed，预览不替代验收。"
            "needs_clarification 时转述问题，收到补充后用新标识提交完整需求；"
            "requires_pipeline 时说明完整流程或发布入口，先核对用户意图再启动。"
            "awaiting_input 时把get_run的interrupts展示给用户；问题多时分页get_pending_questions，收到全部回答后answer_questions。"
            "awaiting_confirmation 表示手动阶段等待确认，核对产物后confirm_stage，不能当作 completed；"
            "resume_run只恢复手动阶段，完整流程用resume_pipeline；二者都不能代替人工回答。客户端断开不会取消后台任务。"
            "产物通过 read_artifact 或带相同 Bearer 认证的下载地址读取。"
            f"创建项目默认model_provider=api-key、model_id={model_runtime.DEFAULT_MODEL}；"
            "api-key直接复用服务器backend/.env中已配置的模型凭据，调用方无需提供自己的API Key，也不需要配置本机模型密钥；不要向用户索要模型API Key。"
            "只有显式选择model_provider=codex-login才使用Codex登录；启动阶段省略参数继承项目配置，已有项目及恢复任务保留原模型来源。"
            "已有工程开发必须在brief明确表达基于上传工程开发；工程ZIP走get_project_upload_info上传，inspect_project_import检查后给create_project.source_import传upload_id和project_root，限500MB。仅参考附件不触发导入。"
            "本地文件须先通过get_reference_upload_info提供的认证HTTP地址上传，再使用返回的reference_path；不要把本地绝对路径或密钥写入配置。"
            + DEFAULTS_GUIDANCE
            + UNITY_WRITEBACK_GUIDANCE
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
        """鉴权与串行边界共用，防止同一 MCP 请求并发重试重复恢复或取消。"""
        client = current_client()
        with business_errors():
            remote.require_project(project_id, client.project_ids)
            async with action_lock:
                project = await remote_actions.perform_project_action(
                    project_id, operation, request_id, f"mcp:{client.client_id}", **parameters)
            return remote.project_view(project)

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
            "requires_human_confirmation": True, "automatic_restart_recovery": False,
            "workflow_features": {"project_import": True, "templates": True, "production_plans": True, "reference_inputs": True,
                                  "human_input": True, "autonomous_mode": True, "pipeline_control": True,
                                  "manual_stage_confirmation": True, "standalone_stages": True,
                                  "natural_language_tasks": True, "live_art_previews": True, "publishing": True},
            "standalone_tasks": {"tool": "start_standalone_task", "stages": task_routing.stage_catalog()},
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
            "instructions": "单张图片直接用 start_image_job；需修改游戏工程的单项任务用 start_standalone_task。技能索引通过 list_skills 获取，美术运行中也可用 list_artifacts 查看已生成预览。创建项目默认model_provider=api-key，直接使用服务器已配置的API Key，调用方无需提供或在本机配置模型密钥，不向用户索要API Key。启动阶段继承项目配置，模型检查不改变项目默认，恢复保留原模型来源、技能选择及版本。" + DEFAULTS_GUIDANCE + UNITY_WRITEBACK_GUIDANCE,
        }

    @server.tool(annotations=READ_ONLY)
    async def list_templates(offset: Offset = 0, limit: Limit = 20) -> dict:
        """分页列出可用模板；get_template取得完整四阶段配置后可按需求修改并传给create_project。"""
        current_client()
        with business_errors():
            templates = workflow_templates()
            items = [{key: value[key] for key in ("id", "name", "description", "schema_version", "genre_id", "framework_id", "model_provider", "model_id")}
                     for value in templates[offset:offset + limit]]
            return {"items": items, "total": len(templates), "next_offset": offset + len(items), "has_more": offset + len(items) < len(templates)}

    @server.tool(annotations=READ_ONLY)
    async def get_template(template_id: Annotated[str, Field(min_length=1, max_length=120)]) -> dict:
        """读取完整模板，包含references、美术需求、四阶段提示词及Skill；只读，不启动模型。"""
        current_client()
        with business_errors():
            template = next((item for item in workflow_templates() if item["id"] == template_id), None)
            if template is None:
                raise ValueError("模板不存在，请先调用list_templates")
            return template

    @server.tool(annotations=READ_ONLY)
    async def list_references(query: Annotated[str, Field(max_length=200)] = "", offset: Offset = 0, limit: Limit = 20) -> dict:
        """查询公共参考资料和本客户端上传内容，返回可用于create_project.references的服务端相对路径。"""
        with business_errors():
            return reference_inputs.list_references(engine.ROOT, current_client().client_id, query=query, offset=offset, limit=limit)

    @server.tool(annotations=READ_ONLY)
    async def get_reference_upload_info() -> dict:
        """取得附件上传方法和限制；文件字节走认证HTTP，不需要模型生成base64。"""
        client = current_client()
        if not client.can_create_projects:
            raise MCPPermissionDenied("当前客户端没有上传项目参考资料的权限")
        return {**browser_upload_info("references"), "url": f"{settings.public_url.rstrip('/')}/references/upload", "method": "POST",
                "query_parameters": ["filename", "request_id"], "body": "本机文件的原始字节，Content-Type: application/octet-stream",
                "authentication": "携带与 MCP 相同的 Authorization: Bearer 令牌",
                "max_bytes": reference_inputs.MAX_UPLOAD_BYTES,
                "max_text_bytes": reference_inputs.MAX_TEXT_BYTES,
                "max_image_bytes": reference_inputs.MAX_IMAGE_BYTES,
                "max_client_bytes": upload_quota.MAX_CLIENT_BYTES,
                "allowed_suffixes": sorted(reference_inputs.ALLOWED_UPLOAD_SUFFIXES),
                "result_usage": "返回的reference_path填入create_project.references；单图编辑将上传的图片填入start_image_job.reference_paths。上传重试复用同一request_id和文件"}

    @server.tool(annotations=READ_ONLY)
    async def list_skills(offset: Offset = 0, limit: Limit = 20) -> dict:
        """分页查看可选 Skill 路径、摘要和版本哈希，供 start_stage 的 skill_paths 使用。"""
        current_client()
        skills = engine.list_skills()
        items = [{**item, "description": item["description"][:1000]} for item in skills[offset:offset + limit]]
        return {"items": items, "total": len(skills), "next_offset": offset + len(items),
                "has_more": offset + len(items) < len(skills)}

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
    async def get_project_upload_info(
        sha256: Annotated[str, Field(pattern=r"^[0-9a-fA-F]{64}$", description="可选，本机冻结 ZIP 的 SHA-256，用来找回已有回执")] | None = None,
    ) -> dict:
        """取得工程 ZIP 上传方式。可按本地 ZIP 的 SHA-256 查询本身份的已有回执。脚本 TLS 失败时查看 browser_upload_url。"""
        client = current_client()
        if not client.can_create_projects:
            raise MCPPermissionDenied("当前客户端无权上传工程")
        info = {**browser_upload_info("projects"), "url": settings.public_url.rstrip("/") + "/projects/upload", "method": "POST",
                "query_parameters": ["filename", "request_id"], "allowed_suffixes": [".zip"],
                "max_bytes": project_imports.MAX_UPLOAD_BYTES, "max_expanded_bytes": project_imports.MAX_EXPANDED_BYTES,
                "max_client_bytes": upload_quota.MAX_CLIENT_BYTES,
                "body": "原始ZIP字节，Content-Type: application/octet-stream",
                "authentication": "与MCP相同的Authorization: Bearer令牌",
                "instructions": "先上传取得upload_id，再inspect_project_import选择工程根目录；仅当用户需求明确要求基于上传工程开发，才给create_project传source_import。"}
        if sha256:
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
        model_id: ModelId = model_runtime.DEFAULT_MODEL,
        references: Annotated[list[str], Field(max_length=100)] | None = None,
        production_plan: ProductionPlan | None = None,
        source_import: ProjectImport | None = None,
    ) -> dict:
        """创建独立工作区的游戏项目；默认api-key直接使用服务器已配置的模型凭据，调用方无需提供API Key；Codex登录须显式选择codex-login；重试使用相同request_id和原模型参数。"""
        client = current_client()
        with business_errors():
            if not client.can_create_projects:
                raise PermissionError("当前客户端无权创建项目")
            if ((isinstance(brief, str) and len(brief) > 20000)
                    or (isinstance(brief, dict) and (len(brief) > 20 or any(len(value) > 12000 for value in brief.values())))):
                raise ValueError("项目需求过长；正文最多20000字，结构化字段最多20项、每项12000字")
            reference_paths = reference_inputs.validate_references(engine.ROOT, client.client_id, references or [])
            project = await asyncio.to_thread(engine.create_project,
                name, brief, None, reference_paths, genre_id, framework_id, knowledge_paths or [],
                request_id=request_id, request_scope=f"mcp:{client.client_id}",
                model_provider=model_provider, model_id=model_id,
                production_plan=production_plan.model_dump() if production_plan is not None else None,
                source_import=source_import.model_dump() if source_import else None,
            )
            return remote.project_view(project)

    @server.tool(annotations=WRITE)
    async def start_pipeline(project_id: Identifier, request_id: RequestId) -> dict:
        """用户确认已保存的需求、模型、自主决策和发布选项后开始全流程；重试使用原request_id，不逐阶段索取输入。"""
        return await project_action(project_id, "start_pipeline", request_id)

    @server.tool(annotations=WRITE)
    async def resume_pipeline(project_id: Identifier, request_id: RequestId) -> dict:
        """继续失败、取消或重启中断的全流程；已完成阶段保留，不能用来回答awaiting_input的问题。"""
        return await project_action(project_id, "resume_pipeline", request_id)

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def cancel_pipeline(project_id: Identifier, request_id: RequestId) -> dict:
        """取消全流程及当前实际运行，等待用户补充时也可取消；相同request_id重试不影响之后新恢复的运行。"""
        return await project_action(project_id, "cancel_pipeline", request_id)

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
        """查看各阶段、pipeline.run_id、publication.url 和最新 Unity 隔离换皮回执 unity_writeback。"""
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
        execution_mode: Literal["workflow", "standalone"] = "workflow",
        runtime_only: bool = False,
    ) -> dict:
        """提交并返回运行 id。单环节用 standalone。在已导入的静态游戏上只读试玩并交付报告，选 standalone、test、runtime_only=true。正式流程按阶段顺序推进。模型默认继承项目，重试复用 request_id。"""
        client = current_client()
        with business_errors():
            remote.require_project(project_id, client.project_ids)
            return remote.run_view(engine.start_run(
                project_id, stage, prompt, skill_paths,
                skill_mode=skill_mode, excluded_skill_paths=excluded_skill_paths,
                request_id=request_id, request_scope=f"mcp:{client.client_id}",
                model_provider=model_provider, model_id=model_id, execution_mode=execution_mode, runtime_only=runtime_only,
            ))

    @server.tool(annotations=WRITE)
    async def start_standalone_task(
        project_id: Identifier, prompt: Annotated[str, Field(min_length=1, max_length=20000, description="用户的自然语言任务原文，包含保留项与交付要求，勿把 Skill 的默认值补写成约束")],
        request_id: RequestId, model_provider: ModelProvider | None = None, model_id: ModelId | None = None,
    ) -> dict:
        """在工程副本做策划、美术换皮、功能开发或测试；只要一张图片则用 start_image_job。按原话选阶段与 Skill，routing 时用原参数轮询；started=true 后用 id 查询 get_run。"""
        client = current_client()
        with business_errors():
            project = remote.require_project(project_id, client.project_ids)
            return await standalone_tasks.start(project, prompt, request_id, f"mcp:{client.client_id}",
                                                model_provider=model_provider, model_id=model_id)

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
    async def get_run(run_id: Identifier) -> dict:
        """查询进度、产物及待补充问题；awaiting_input时展示interrupts并调用answer_questions，问题多时get_pending_questions分页取全。"""
        with business_errors():
            return remote.run_view(remote.require_run(run_id, current_client().project_ids))

    @server.tool(annotations=READ_ONLY)
    async def get_pending_questions(run_id: Identifier, offset: Offset = 0, limit: Limit = 20) -> dict:
        """分页读取当前待回答的问题；回答时按问题ID一次提交全部答案，已回答或旧运行的问题不能重复提交。"""
        with business_errors():
            return remote.interrupt_page(remote.require_run(run_id, current_client().project_ids), offset, limit)

    @server.tool(annotations=WRITE)
    async def answer_questions(run_id: Identifier, request_id: RequestId,
                               answers: Annotated[dict[str, Annotated[str, Field(min_length=1, max_length=12000)]], Field(min_length=1, max_length=100)]) -> dict:
        """将用户对全部待补充问题的回答按ID提交，继续原检查点；答案不能伪称用户确认，断线重试复用request_id与原答案。"""
        client = current_client()
        with business_errors():
            remote.require_run(run_id, client.project_ids)
            result = pipeline.answer_run(run_id, answers, request_id=request_id, request_scope=f"mcp:{client.client_id}")
            return remote.run_view(result)

    @server.tool(annotations=READ_ONLY)
    async def get_run_events(run_id: Identifier, after: Offset = 0, limit: Limit = 20) -> dict:
        """增量读取事件摘要，下一次传入 next_cursor；不会返回完整模型上下文。"""
        with business_errors():
            run = remote.require_run(run_id, current_client().project_ids)
            return remote.event_page(run, after, limit)

    @server.tool(annotations=READ_ONLY)
    async def list_artifacts(run_id: Identifier, offset: Offset = 0, limit: Limit = 20) -> dict:
        """分页列出产物及运行中已生成的美术预览；可直接认证下载，预览不代表最终验收。"""
        with business_errors():
            run = remote.require_run(run_id, current_client().project_ids)
            artifacts = run["artifacts"]
            items = [remote.artifact_view(run_id, item, settings.public_url)
                     for item in artifacts[offset:offset + limit]]
            return {"items": items, "total": len(artifacts), "next_offset": offset + len(items),
                    "has_more": offset + len(items) < len(artifacts)}

    @server.tool(annotations=READ_ONLY)
    async def read_artifact(
        run_id: Identifier, artifact_id: Identifier,
        offset: Annotated[int, Field(ge=0, le=10000000)] = 0,
        limit: Annotated[int, Field(ge=1, le=16000)] = 8000,
    ) -> dict:
        """校验并读取产物；文本按字符分页，图片等二进制文件返回受保护的下载地址。"""
        with business_errors():
            artifact, path = remote.artifact_file(run_id, artifact_id, current_client().project_ids)
            result = remote.artifact_view(run_id, artifact, settings.public_url)
            if artifact["kind"] == "text":
                result.update(remote.text_page(path, offset, limit))
            return result

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def cancel_run(run_id: Identifier) -> dict:
        """取消实际后台运行；重复取消返回当前状态，不把已完成任务改成已取消。"""
        with business_errors():
            run = remote.require_run(run_id, current_client().project_ids)
            if run["status"] in engine.ACTIVE | {"awaiting_input"}:
                project = engine.load("projects", run["project_id"])
                if run.get("pipeline_id") and project.get("pipeline", {}).get("status") in pipeline.OWNED:
                    await pipeline.cancel_pipeline(project["id"])
                    run = engine.load("runs", run_id)
                else:
                    run = await engine.cancel_run(run_id)
            return remote.run_view(run)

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

    @server.tool(annotations=WRITE)
    async def resume_run(run_id: Identifier, request_id: RequestId) -> dict:
        """从检查点恢复失败、取消或中断的手动阶段；完整流程用resume_pipeline，待补充问题用answer_questions；重试复用request_id。"""
        client = current_client()
        with business_errors():
            remote.require_run(run_id, client.project_ids)
            run = engine.resume_run(run_id, request_id=request_id, request_scope=f"mcp:{client.client_id}")
            return remote.run_view(run)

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
            artifact, path = remote.artifact_file(
                request.path_params["run_id"], request.path_params["artifact_id"], client.project_ids,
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
    app.state.image_jobs = image_jobs
    return app
