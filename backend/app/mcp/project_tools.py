"""游戏工程的创建与导入、整条流程的控制、验收与交付。"""

import asyncio
from typing import Annotated, Literal

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from pydantic import Field

from app.mcp import source_text
from app.mcp.auth import Identifier, MCPClient, MCPPermissionDenied
from app.mcp.control_targets import ControlTarget, RunTarget
from app.mcp.link_pipeline import LinkPipelineRequests
from app.mcp.uploads import UploadKind, UploadTickets, temporary_upload_info
from app.mcp.tool_contracts import (
    READ_ONLY, WRITE, CurrentClient, Limit, ModelId, ModelProvider, Offset, RequestId, RunView, StagePrompt, business_errors,
)
from app.services.workflow import (
    engine, game_sources, project_imports, reference_inputs, remote, remote_actions, task_controls, upload_quota,
)
from app.services.workflow.project_imports import ProjectImport
from app.services.workflow.stages import Stage
from app.services.workflow.templates import ProductionPlan


def _project_view(project: dict, client: MCPClient, public_url: str) -> dict:
    """等待补源时按本次提交身份返回回执，立项后以持久化的提交身份为准。"""
    pending = project.get("status") in {"awaiting_source", "needs_source_selection", "acquiring_source"}
    if pending:
        project = {**project, "image_fallback": False}
    owner = (project.get("submission") or {}).get("scope")
    return project_imports.with_recovery_downloads(
        project if pending else remote.project_view(project),
        authorized=client.can_create_projects and (pending or owner == "mcp:" + client.client_id),
        download_base=public_url,
    )


def register_project_tools(
    server: FastMCP, current_client: CurrentClient, *, public_url: str, link_requests: LinkPipelineRequests,
    uploads: UploadTickets,
) -> None:
    """注册项目列表、上传说明、导入检查和新建入口，链接取包任务由应用统一管理。"""

    def browser_upload_info(kind: str) -> dict:
        """正式工作台和 MCP 同域部署，独立部署的纯 API 实例沿用自己的文件传输入口。"""
        if public_url.rstrip("/") != "https://pagent.ahagamecenter.com/mcp":
            return {}
        return {
            "browser_upload_url": f"https://pagent.ahagamecenter.com/tools/game-upload/index.html?kind={kind}&check=1",
            "browser_instructions": "免填令牌请先带 temporary_upload=true、filename、size_bytes 和 sha256 重新调用本工具，用新返回的临时链接。此处的普通链接只用于旧客户端手动上传。",
        }

    @server.tool(annotations=READ_ONLY)
    def list_projects(offset: Offset = 0, limit: Limit = 20) -> dict:
        """分页列出当前令牌允许访问的项目。"""
        client = current_client()
        projects = [item for item in engine.list_projects(include_preview=False)
                    if "*" in client.project_ids or item["id"] in client.project_ids]
        items = [_project_view(item, client, public_url) for item in projects[offset:offset + limit]]
        return {"items": items, "total": len(projects), "next_offset": offset + len(items),
                "has_more": offset + len(items) < len(projects)}

    @server.tool(annotations=READ_ONLY)
    async def get_upload_info(
        kind: UploadKind,
        sha256: Annotated[str, Field(pattern=r"^[0-9a-fA-F]{64}$", description="本地原文件 SHA-256，工程 ZIP 也可仅按摘要查回执")] | None = None,
        temporary_upload: bool = False,
        filename: Annotated[str, Field(min_length=1, max_length=1024, description="仅文件名，不带本机路径")] | None = None,
        size_bytes: Annotated[int, Field(strict=True, gt=0, description="本地原文件的字节数")] | None = None,
        request_id: RequestId | None = None,
    ) -> dict:
        """上传本机文件优先传 temporary_upload=true 和 filename、sha256、size_bytes，无需用户填写令牌。工程 ZIP 选 project，资料选 reference。命中 matched_upload 直接复用，否则按返回的临时头 POST。失败或浏览器上传后同参重查。"""
        client = current_client()
        if not client.can_create_projects:
            raise MCPPermissionDenied("当前客户端没有上传权限")
        route = "projects" if kind == "project" else "references"
        info = {
            "kind": kind, "url": f"{public_url.rstrip('/')}/{route}/upload",
            "method": "POST", "query_parameters": ["filename", "request_id"],
            "body": "本机文件的原始字节，Content-Type: application/octet-stream",
            "max_client_bytes": upload_quota.MAX_CLIENT_BYTES,
        }
        if kind == "reference":
            info.update(receipt_field="reference_path", allowed_suffixes=sorted(reference_inputs.ALLOWED_UPLOAD_SUFFIXES),
                        max_bytes=reference_inputs.MAX_UPLOAD_BYTES, max_text_bytes=reference_inputs.MAX_TEXT_BYTES,
                        max_image_bytes=reference_inputs.MAX_IMAGE_BYTES,
                        result_usage="reference_path 用于 create_project.references、start_image_job.reference_paths，或最终回写清单。")
        else:
            info.update(receipt_field="upload_id", allowed_suffixes=[".zip"], max_bytes=project_imports.MAX_UPLOAD_BYTES,
                        max_expanded_bytes=project_imports.MAX_EXPANDED_BYTES,
                        instructions="上传后用 inspect_project_import 选择工程根目录。明确基于上传工程开发时将 upload_id 填入 create_project.source_import。")
        if temporary_upload:
            with business_errors():
                authorization = await temporary_upload_info(
                    engine.ROOT, uploads, client, kind, filename, sha256, size_bytes, request_id, public_url)
            return {**info, **authorization}

        # 保留原来的 Bearer 调用及仅凭工程摘要找回回执。绑定参数遗漏开关时不能退回手填凭据。
        if filename is not None or size_bytes is not None or request_id is not None:
            raise ToolError("请同时传 temporary_upload=true、filename、sha256 和 size_bytes")
        info.update(browser_upload_info(route),
                    authentication="推荐加 temporary_upload=true、filename、sha256、size_bytes 获取临时授权。旧客户端仍可携带同一 MCP Bearer。")
        if sha256 is not None:
            if kind != "project":
                raise ToolError("参考资料查回执请传 temporary_upload=true、filename、sha256 和 size_bytes")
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
        brief: Annotated[str | dict[str, str], Field(description="用户原话或模板的结构化需求。链接任务保留全部要求和限制，换皮、改名和 Logo 一并提交。")] = "",
        genre_id: str = "general",
        framework_id: str = "cocos-web",
        knowledge_paths: Annotated[list[str], Field(max_length=100)] | None = None,
        model_provider: ModelProvider = "api-key",
        model_id: ModelId | None = None,
        references: Annotated[list[str], Field(max_length=100)] | None = None,
        production_plan: Annotated[ProductionPlan | None, Field(description="操作新链接时默认省略，不自行添加只查登记等限制。用户指定的完整计划仅保存草稿，不自动执行。")] = None,
        source_import: ProjectImport | None = None,
        unity_upload: Annotated[bool, Field(strict=True, description="仅在指定用开发者上传的 Unity WebGL 构建恢复 Poki 项目时为 true，按 source_upload 续接。普通链接保持默认自动识别。")] = False,
        source_url: Annotated[str, Field(min_length=1, max_length=2048, description="本次操作的新游戏 HTTPS 链接。先查登记包，再按来源能力处理。仅作创作参考的链接放进 brief。与 source_import 互斥。")] | None = None,
    ) -> dict:
        """新游戏链接指向本次操作对象时先用此工具。传 source_url 和原始 brief，省略 production_plan。保留换皮、改名和 Logo 的全部要求，不自行限定只查登记。旧版来源说明会清理，清理后只剩一条游戏链接时仅取包。Poki 指定完整计划时仅导入草稿。仅取包不启动生产，下载 captured_package 后核对 source_import.sha256。普通单项改版或明确免测的换皮加玩法走独立任务，换皮加玩法默认走四阶段。需恢复时先核对 runtime_package。链接自动改版不发布。Three.js 独立重构按需求和工程识别，链接可直接使用采集包或登记包，已有回执传 source_import。仅 three-web-recovery 草稿需用 start_pipeline 启动。acquiring_source 同参重查，awaiting_source 先读 source_check 和 message，不改做单图。"""
        client = current_client()
        with business_errors():
            if not client.can_create_projects:
                raise PermissionError("当前客户端无权创建项目")
            if ((isinstance(brief, str) and len(brief) > 20000)
                    or (isinstance(brief, dict) and (len(brief) > 20 or any(len(value) > 12000 for value in brief.values())))):
                raise ValueError("项目需求过长；正文最多20000字，结构化字段最多20项、每项12000字")
            # 在链接推断、分派和请求摘要之前完成清理，等待补件、独立任务和管线使用同一份需求。
            plan = production_plan.model_dump() if production_plan is not None else None
            brief, source_url, source_only = source_text.clean_project(brief, plan, source_url, has_upload=source_import is not None)
            reference_paths = reference_inputs.validate_references(engine.ROOT, client.client_id, references or [])
            arguments = dict(
                name=name, brief=brief, workspace=None, references=reference_paths, genre_id=genre_id,
                framework_id=framework_id, knowledge_paths=knowledge_paths or [],
                request_id=request_id, request_scope=f"mcp:{client.client_id}",
                model_provider=model_provider, model_id=model_id,
                production_plan=plan,
                source_import=source_import.model_dump() if source_import else None,
                source_url=source_url,
            )
            # 确认存在唯一目标后才创建后台任务。仅取包时即使链接标题含动作词也不分派制作。
            target = None
            if source_import is None:
                target = source_url or game_sources.infer_brief_source(engine.ROOT, brief)[0]
            if unity_upload:
                if not target or source_only or plan or not game_sources.link_work(brief) or source_import:
                    raise ValueError("上传恢复需给出 Poki 目标链接和明确改版要求，不能与草稿或 source_import 混用")
                # 默认请求的摘要须与旧客户端一致。只有明确指定的上传恢复才携带新选项。
                arguments.update(unity_upload=True, source_url=target)
            if target:
                action = None if source_only else game_sources.link_work(brief)
                # 先建立来源。未明确阶段的工程操作只能导入，不由此推断付费执行或发布授权。
                page = game_sources.portal_page(game_sources.normalize_game_url(target))
                capture_only = page and (
                    source_only or game_sources.needs_game_project(brief)
                    or (page[0] == "poki" and game_sources.requests_poki_listing(brief))
                    or (page[0] in {"owned", "yandex", "poki"} and game_sources.requests_capture(brief))
                    or (page[0] == "owned" and game_sources.bare_source(brief, target)))
                # Poki 完整计划也可找工程，计划中的来源限制由取源层核对，绝不自动执行用户的草稿。
                if (action or capture_only) and (production_plan is None or (page and page[0] == "poki")):
                    project = await link_requests.submit(arguments, action if production_plan is None else None)
                    return _project_view(project, client, public_url)
            project = await asyncio.to_thread(engine.create_project, **arguments)
            return _project_view(project, client, public_url)


def register_project_actions(
    server: FastMCP, current_client: CurrentClient, *, public_url: str, action_lock: asyncio.Lock, run_view: RunView,
) -> None:
    """项目操作与运行控制共用一把锁，权限校验在读取幂等回执之前执行。"""

    async def project_action(project_id: str, operation: str, request_id: str, **parameters) -> dict:
        """鉴权与串行边界共用，防止同一 MCP 请求并发重试重复启动、验收或发布。"""
        client = current_client()
        with business_errors():
            await asyncio.to_thread(remote.require_project, project_id, client.project_ids)
            async with action_lock:
                project = await engine.run_control(remote_actions.perform_project_action,
                    project_id, operation, request_id, f"mcp:{client.client_id}", **parameters)
            return _project_view(project, client, public_url)

    async def control_task(action: task_controls.ControlAction, target: ControlTarget, request_id: str, *,
                           model_provider: ModelProvider | None = None, model_id: str | None = None,
                           motion_samples: list[str] | None = None, revision_brief: str | None = None) -> dict:
        """每次先验证调用方权限，再处理收据。作用范围、轮次和当前归属均由服务端核对。"""
        client = current_client()
        frozen = target.model_dump(exclude_none=True)
        with business_errors():
            if isinstance(target, RunTarget):
                await asyncio.to_thread(remote.authorize_run, target.run_id, client.project_ids)
            else:
                await asyncio.to_thread(remote.require_project, target.project_id, client.project_ids)
            async with action_lock:
                record, replayed = await task_controls.perform(action, frozen, request_id, f"mcp:{client.client_id}",
                                                               model_provider=model_provider, model_id=model_id,
                                                               motion_samples=motion_samples, revision_brief=revision_brief)
            view = run_view(record) if isinstance(target, RunTarget) else _project_view(record, client, public_url)
            return {**view, "affected_target": frozen, "replayed": replayed}

    @server.tool(annotations=WRITE)
    async def start_pipeline(
        project_id: Identifier, request_id: RequestId,
        revision_brief: Annotated[str, Field(min_length=1, max_length=12000)] | None = None,
        motion_review: Literal["sample", "full"] | None = None,
        validation_mode: Literal["auto", "full"] | None = None,
    ) -> dict:
        """启动已有项目的已确认计划。操作新游戏链接先用 create_project，已自动启动的管线查 get_project。普通自动交付直接归档，Three.js 和 Unity 恢复会执行断网双端简测。明确返修才传 revision_brief，适用于已完成或验收退回的 Defold、Three.js 恢复项目，仅重跑开发和交付，不发布。重试复用参数和 request_id。"""
        # 省略返修要求的请求沿用原参数摘要，升级前的重试仍可命中原回执。
        with business_errors():
            parameters = {} if revision_brief is None else {"revision_brief": source_text.task_text(revision_brief)}
        if motion_review is not None:
            parameters["motion_review"] = motion_review
        if validation_mode is not None:
            parameters["validation_mode"] = validation_mode
        return await project_action(project_id, "start_pipeline", request_id, **parameters)

    @server.tool(annotations=WRITE)
    async def resume_task(target: ControlTarget, request_id: RequestId,
                          model_provider: ModelProvider | None = None, model_id: ModelId | None = None,
                          motion_samples: Annotated[list[str], Field(min_length=1, max_length=16)] | None = None,
                          revision_brief: Annotated[str, Field(min_length=1, max_length=12000)] | None = None) -> dict:
        """回传最新 control_target。已完成的静态 H5 独立任务需要去广告、优化包体等增量修改时，传 revision_brief 在原任务副本继续编码、构建并保留旧交付，不发布。失败、中断或取消后省略 revision_brief 恢复原检查点。可选模型，省略项沿用原运行。待答问题用 answer_questions。重试复用原参数和 request_id。"""
        with business_errors():
            if revision_brief is not None:
                revision_brief = source_text.task_text(revision_brief)
        return await control_task("resume", target, request_id, model_provider=model_provider, model_id=model_id,
                                  motion_samples=motion_samples, revision_brief=revision_brief)

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def cancel_task(target: ControlTarget, request_id: RequestId) -> dict:
        """原样传入查询返回的 control_target。kind=run 仅停止当次运行，kind=pipeline 停止整条计划。重试用原目标和 request_id。"""
        return await control_task("cancel", target, request_id)

    @server.tool(annotations=WRITE)
    async def confirm_stage(project_id: Identifier, stage: Stage, run_id: Identifier, request_id: RequestId,
                            note: Annotated[str, Field(max_length=2000)] = "") -> dict:
        """仅用于用户确认手动阶段的真实产物；必须绑定当前run_id，完整流程按已确认计划自动衔接。"""
        return await project_action(project_id, "confirm_stage", request_id, stage=stage, run_id=run_id, note=note)

    @server.tool(annotations=WRITE)
    async def publish_project(project_id: Identifier, slug: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")],
                              request_id: RequestId) -> dict:
        """用户授权后将已确认的当前构建发布到独立试玩路径；源码、构建字节和阶段确认仍完整校验。"""
        return await project_action(project_id, "publish_project", request_id, slug=slug)

    @server.tool(annotations=READ_ONLY)
    async def get_project(project_id: Identifier) -> dict:
        """查看各阶段、pipeline.run_id、publication.url 和最新 Unity 换皮回执 unity_writeback。已有 H5 去广告、减包在 standalone_revisions 找原任务，取 control_target 用 resume_task 续做。恢复项目原提交方可按 runtime_package、editable_package 的 download_url 下载原包和可编辑基线。"""
        from app.services.workflow import unity_writeback
        with business_errors():
            client = current_client()
            project = await asyncio.to_thread(remote.require_project, project_id, client.project_ids)
            receipt = await asyncio.to_thread(unity_writeback.latest, project_id)
            return {**_project_view(project, client, public_url),
                    "standalone_revisions": await asyncio.to_thread(task_controls.revision_candidates, project_id),
                    "unity_writeback": remote.writeback_view(project_id, receipt, public_url) if receipt else None}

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
            project = await asyncio.to_thread(remote.require_project, project_id, client.project_ids)
            receipt = await unity_writeback.apply(project=project, client_id=client.client_id, request_id=request_id,
                                                  plan_reference=plan_reference, data_path=data_path)
            return remote.writeback_view(project_id, receipt, public_url)

    @server.tool(annotations=READ_ONLY)
    def preview_skill_selection(
        project_id: Identifier, stage: Stage,
        prompt: StagePrompt = "",
        skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        skill_mode: Literal["auto", "manual"] = "auto",
        excluded_skill_paths: Annotated[list[str], Field(max_length=50)] | None = None,
        execution_mode: Literal["workflow", "standalone"] = "workflow",
    ) -> dict:
        """预览阶段技能及原因。独立任务可传 execution_mode=standalone，按本次交付选择。"""
        with business_errors():
            remote.require_project(project_id, current_client().project_ids)
            return engine.preview_skill_selection(project_id, stage, source_text.strip_notice(prompt), skill_paths,
                                                  skill_mode=skill_mode, excluded_skill_paths=excluded_skill_paths,
                                                  execution_mode=execution_mode)
