"""服务发现、能力说明、生产资料目录及只读 MCP 资源。"""

import asyncio
from typing import Annotated, Literal

from fastmcp import FastMCP
from fastmcp.exceptions import ResourceError
from pydantic import Field

from app.mcp import catalog
from app.mcp.tool_contracts import READ_ONLY, CurrentClient, Limit, ModelId, ModelProvider, Offset, business_errors
from app.services import art_image, production_library
from app.services.workflow import (
    model_runtime, reference_inputs, remote, task_routing, unity_assets, upload_quota, writeback_checks, writeback_store,
)
from app.services.workflow.stages import STAGES
from app.services.workflow.execution_plan import MAX_MILESTONES

SERVER_VERSION = "3.4.0"
GUIDE_DISCOVERY = (
    '已接入客户端重新连接后刷新工具列表。先调用 query_catalog({"kind":"guide"}) 阅读当前接入指南、迁移和用法，'
    f'也可读取 MCP 资源 {catalog.CLIENT_GUIDE_URI}。'
)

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
    "已有工程同时改玩法和换皮也可用独立任务，保留免测、只用现有素材等限制。"
    "已明确独立阶段时给同一工具传 stage。start_stage 专用于用户要求在正式工作区手动推进当前阶段。"
    "只给单个自有 H5 链接或只取包时用 create_project，保留原话且省略 production_plan。授权目录内自动采集和断网选关，不启动生产。"
    "从 source_import.origin.capture 查看覆盖和补件，原提交方用 MCP Bearer 下载 captured_package.download_url。"
    "用户给游戏链接并要求修改原游戏时，创建项目请将链接填入 create_project.source_url，保留原始 brief。"
    "原游戏链接只要求换皮或只要求加关卡也用 create_project，普通工程只跑对应独立阶段。返回 standalone_run.id 后用 get_run 跟踪。"
    "若检测到宿主依赖会返回 runtime_package。用户已提供相同 ZIP 时按 get_upload_info 的上传地址提交原字节，保留原请求重试。支持的 Defold v5 自动恢复，改版走四阶段且不自动发布。缺件或恢复失败时等待同版可编辑工程。"
    "原提交方用同一 MCP Bearer 下载 runtime_package 和 editable_package 的 download_url。可编辑基线与最终交付的改版 ZIP 分开。"
    "链接同时要求换皮和改玩法时，直接调用 create_project，保留原话并省略 production_plan。普通工程明确免测时只做独立编码，"
    "未要求免测时运行四阶段并交付 ZIP，关闭自动发布。acquiring_source 时按 poll_after_seconds 用原参数重查，拿到项目 ID 后查询 get_project。"
    "作为创作参考的链接只放 brief。单个明确的原游戏修改或取包需求也支持直接传原话。"
    "needs_source_selection 时指明原游戏或澄清用途。awaiting_source 时登记工程，或修复自有站点缺件并等待一分钟，再用原 request_id 和参数重试。"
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
    "需要完整清单、预览或文本分页时用 query_artifacts。工单失败仍可取已保存文件，只取生成图加 generated_images_only=true。"
    "下载或审图优先用 get_image_job(job_id, inline_image=true)，工单用 query_artifacts(run_id, artifact_id, inline_image=true)。"
    "每次从 MCP 工具响应直接取一张原图，不另发 GET。终端遇到 TLS 重置或 000 时也用此方式。"
    "保存时由客户端解码图片块并核对字节数和 sha256，不要让模型转抄编码。"
    "另走 HTTP 时，若终端没有 MCP 令牌，query_artifacts 或 get_image_job 加 temporary_download=true，"
    "仅对每项 download_url 用本项 download_headers 发 GET，禁止重定向或回显凭据。核验大小和 sha256，不要为下载重跑。"
    "取消或恢复时，将查询结果的 control_target 原样传给 cancel_task 或 resume_task，并提供 request_id。"
    "H5 改版遇到旧广告须自动清理，保留空广告位及 ad-slots.json。原包只读试玩不改工程。"
    "已交付的静态 H5 去广告、优化包体优先续做。用 get_project.standalone_revisions 找到原任务或用 get_run 查询，传 control_target 和 revision_brief 调用 resume_task。多个候选按原任务 ID 选择，保留项目和任务 ID。"
    "kind=run 影响该运行，kind=pipeline 影响整条已授权计划。resume_task 可按用户要求传 model_id 或 model_provider 给当前阶段换模，省略项沿用该运行的选择。"
    "同一次请求重试保留原 target、模型参数和 request_id。"
)

UPLOAD_GUIDANCE = (
    "用户要求上传本机文件时，工程 ZIP 选 project，附件选 reference。在文件所在设备读取文件名、字节数和 SHA-256，"
    "调用 get_upload_info(kind,temporary_upload=true,filename,size_bytes,sha256)。命中 matched_upload 直接复用。"
    "否则按返回的 filename、request_id 查询参数和 upload_headers 向 url POST 文件原始字节，核对回执。"
    "禁跟随重定向，不要求用户提供令牌。直连失败就用本机浏览器打开本次 browser_upload_url 选文件，不得向第三方转发。"
    "断线、过期或浏览器提交后用原参数重查，勿泄露临时凭据。"
)

# 握手比能力查询多一段项目操作指引，保留两处各自的返回内容。
SERVER_INSTRUCTIONS = (
    GUIDE_DISCOVERY + ENTRY_GUIDANCE + UNITY_WRITEBACK_GUIDANCE
    + UPLOAD_GUIDANCE + "从对话取项目 ID，必要时用 list_projects 匹配。"
    "明确要求基于上传工程开发时，用 inspect_project_import 检查 upload_id，再给 create_project 传 source_import；附件使用 reference_path。"
    "创建、启动、恢复时由客户端生成 request_id，同参重试复用。routing 按 poll_after_seconds 原样重查，"
    "needs_clarification 时询问并用新标识提交补全的需求，requires_pipeline 时核对完整流程或发布意图。"
    "已启动运行用 get_run 查询，全流程用 get_project 取得 pipeline.run_id。"
    "按版本推进用 start_standalone_task 的 execution.milestones，同一运行自动接力。仅用户明确免测或只构建时降低验证范围，副本不发布。"
    + FOLLOW_UP_GUIDANCE + MODEL_GUIDANCE + CONFIRMATION_GUIDANCE + DEFAULTS_GUIDANCE
)


def register_catalog(server: FastMCP, current_client: CurrentClient) -> None:
    """工具查询和资源读取使用相同的客户端身份及目录实现。"""

    @server.tool(annotations=READ_ONLY)
    async def get_capabilities(
        model_provider: ModelProvider = "api-key", model_id: ModelId = model_runtime.DEFAULT_MODEL,
    ) -> dict:
        """查看阶段、框架、权限与指定模型来源的配置状态；默认只检查API配置，不发起计费推理或更改任务默认值。"""
        from app.services.workflow.publishing import STATIC_SUFFIXES
        from app.services.workflow import capture_transport, interpreter
        client = current_client()
        with business_errors():
            runtime = await remote.runtime_view(model_provider, model_id)
        return {
            "server_version": SERVER_VERSION,
            "client_guide": {"tool": "query_catalog", "arguments": {"kind": "guide"}, "resource": catalog.CLIENT_GUIDE_URI},
            "stages": [{"id": key, "name": label} for key, label in STAGES],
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
                                  "visual_context_compaction": True, "automatic_continuation": True,
                                  "scoped_context": True, "progressive_skills": True, "context_estimates": True,
                                  "readonly_code_interpreter": interpreter.available(), "temporary_download": True,
                                  "inline_image": True, "temporary_upload": True,
                                  "milestones": True, "baseline_reuse": True, "verification_scope": True,
                                  "static_h5_package_optimization": True, "h5_ad_placeholders": True,
                                  "manual_stage_confirmation": True, "standalone_stages": True, "standalone_h5_revision": True,
                                  "natural_language_tasks": True, "live_art_previews": True, "publishing": True},
            "standalone_tasks": {"tool": "start_standalone_task", "stages": task_routing.stage_catalog(),
                                 "execution": {"max_milestones": MAX_MILESTONES, "milestone_stage": "code",
                                               "verification": ["full", "basic", "none"],
                                               "baseline_mode": ["auto", "reuse"], "auto_publish": False},
                                 "delivery": {"tool": "get_run", "field": "delivery"}},
            "task_control": {"target_field": "control_target", "cancel": "cancel_task", "resume": "resume_task"},
            "single_image": {"submit": "start_image_job", "status": "get_image_job",
                             "configured": art_image.model_catalog()["configured"],
                             "project_required": not client.can_create_projects,
                             "max_references": 4, "sizes": sorted(art_image.ALLOWED_SIZES),
                             "qualities": sorted(art_image.ALLOWED_QUALITIES)},
            "import_runtime": {"static_asset_suffixes": sorted(STATIC_SUFFIXES), "standalone_readonly_playtest": True,
                               "h5_capture": {"entry": "create_project", "isolated_socket": capture_transport.socket_ready(),
                                              "capture_only": "已授权发布目录下的单个链接或明确取包需求",
                                              "receipt": "source_import.origin.capture", "package": "captured_package",
                                              "on_missing_source": "awaiting_source"},
                               "defold_recovery": {"entry": "create_project", "execution": "pipeline",
                                                   "validation": {"default": "incremental-v1", "validation_mode": ["auto", "full"],
                                                                  "renderers": ["canvas", "cocos"]},
                                                   "auto_publish": False, "packages": ["runtime_package", "editable_package"],
                                                   "scope": "已核验的同版恢复工程，或用户提交且与采集回执相符的 Defold v5 运行包，需文本脚本及支持的图集。",
                                                   "revision": {"tool": "start_pipeline", "parameter": "revision_brief",
                                                                "stages": ["code", "test"]},
                                                   "motion_review": ["workflow/original-motion.json", "tests/motion-plan.json",
                                                                     "workflow/motion-review.json", "evidence/motion/"],
                                                   "on_missing_source": "awaiting_source"},
                               "unity_asset_export": {"available": unity_assets.available(), "agent_tool": "export_unity_web_assets",
                                                     "entry": "start_standalone_task", "stage": "prototype",
                                                     "outputs": ["PNG", "OBJ", "Unity JSON", "manifest.json", "Three.js example"]},
                               "unity_writeback": {"available": writeback_checks.available(),
                                                   "tool": "apply_unity_web_replacements", "status_tool": "get_project",
                                                   "scope": "交接清单指定的已导入隔离项目，逐项核对原生 Texture2D 候选和网页层文件",
                                                   "artifacts": list(writeback_store.ARTIFACTS)},
                               "engine_inspection": {"tool": "inspect_project_import", "field": "engine_profile",
                                                     "engines": ["unity", "cocos", "defold", "native-web", "unknown"],
                                                     "editor_source_stages_without_builder": ["prototype", "art"]},
                               "static_art_preview": "preview_imported_art",
                               "readonly_test_tools": ["prepare_import_browser", "inspect_import_runtime", "probe_import_gameplay", "get_project_changes"],
                               "prototype_tools": ["prepare_project_environment", "probe_import_gameplay", "get_project_changes"]},
            "editor_integrations": {"cocos_creator_editor": False, "creator_web_mobile_builder": False, "unity_editor": False},
            "reference_upload": {"allowed": client.can_create_projects, "max_bytes": reference_inputs.MAX_UPLOAD_BYTES,
                                 "max_client_bytes": upload_quota.MAX_CLIENT_BYTES},
            "catalog": {"tool": "query_catalog", "template_index": "game://catalog/templates", "skill_index": "game://catalog/skills"},
            "instructions": (GUIDE_DISCOVERY + ENTRY_GUIDANCE + UNITY_WRITEBACK_GUIDANCE + UPLOAD_GUIDANCE + FOLLOW_UP_GUIDANCE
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
