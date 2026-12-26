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

SERVER_VERSION = "4.0.0"
SERVER_INSTRUCTIONS = (
    "新建、链接、工程 ZIP、已有项目续做和单项或组合需求，均用 submit_task 传 request_id 和原话 prompt。"
    "续做指定 project_id。仅取包或建档设置 prepare_only=true。通常省略 stage 和 Skill，保留用户限制，不追加默认值。"
    "本地 ZIP 或资料先调用 get_upload_info(temporary_upload=true)，按摘要复用或通过临时授权上传，勿索取长期 Token。"
    "用 get_task(task_id) 查询，获得 run_id 后调用 get_run，待答时 answer_questions。不能将排队或免测报告为已验收。"
    "默认使用服务器 API Key，调用人无需提供模型 API Key。单图可用 start_image_job。仅明确授权后才调用 publish_project。进展按 next_event_cursor 续查，下载用 query_artifacts，取消及恢复用 control_target 调 cancel_task 或 resume_task。详细说明见 query_catalog(kind='guide')。"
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
            "stages": [{"id": key, "name": "运行验证" if key == "test" else label} for key, label in STAGES],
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
            "workflow_features": {"project_import": True, "registered_source_url": True, "unified_task": True, "templates": True, "project_versions": True, "reference_inputs": True,
                                  "human_input": True, "autonomous_mode": True, "task_control": True, "resume_model_selection": True,
                                  "visual_context_compaction": True, "automatic_continuation": True,
                                  "scoped_context": True, "progressive_skills": True, "context_estimates": True,
                                  "readonly_code_interpreter": interpreter.available(), "temporary_download": True,
                                  "inline_image": True, "temporary_upload": True,
                                  "milestones": True, "baseline_reuse": True, "verification_scope": True,
                                  "static_h5_package_optimization": True, "h5_ad_placeholders": True, "h5_ads_opt_in": True,
                                  "image_budget": True, "skill_discovery": True,
                                  "natural_language_tasks": True, "live_art_previews": True, "publishing": True},
            "tasks": {"tool": "submit_task", "query": "get_task", "stages": task_routing.stage_catalog(),
                                 "execution": {"max_milestones": MAX_MILESTONES, "milestone_stage": "code",
                                               "verification": ["full", "basic", "none"], "default_code_verification": "basic",
                                               "baseline_mode": ["auto", "reuse"], "auto_publish": False},
                                 "delivery": {"tool": "get_run", "field": "delivery"}},
            "task_control": {"target_field": "control_target", "cancel": "cancel_task", "resume": "resume_task"},
            "single_image": {"submit": "start_image_job", "status": "get_image_job",
                             "configured": art_image.model_catalog()["configured"],
                             "project_required": not client.can_create_projects,
                             "max_references": 4, "sizes": sorted(art_image.ALLOWED_SIZES),
                             "qualities": sorted(art_image.ALLOWED_QUALITIES)},
            "import_runtime": {"three_recovery": {"template": "three-web-recovery", "auto_publish": False,
                                "usage": "Three.js 独立重构支持链接采集包、登记包及上传包。链接传 source_url，已有工程回执传 source_import。"},
                               "static_asset_suffixes": sorted(STATIC_SUFFIXES), "standalone_readonly_playtest": True,
                               "h5_capture": {"entry": "submit_task", "isolated_socket": capture_transport.socket_ready(),
                                              "source_field": "source_url", "brief_field": "prompt",
                                              "poki": "清理旧版来源说明后先查登记，再核对同版多语言来源。仅取包不启动阶段，受限时查看 source_check.mode 和 capture_attempted。",
                                              "yandex_games": "按应用 ID 核对来源，缺件等待补齐",
                                              "capture_only": "已授权发布目录下的单个链接或明确取包需求",
                                              "receipt": "source_import.origin.capture", "package": "captured_package",
                                              "on_missing_source": "awaiting_source"},
                               "unity_asset_export": {"available": unity_assets.available(), "agent_tool": "export_unity_web_assets",
                                                     "entry": "submit_task", "stage": "prototype",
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
            "instructions": SERVER_INSTRUCTIONS,
            "catalog": {"tool": "query_catalog", "template_index": "game://catalog/templates", "skill_index": "game://catalog/skills"},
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
