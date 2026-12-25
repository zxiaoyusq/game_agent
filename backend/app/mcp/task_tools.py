"""运行、单图、用户答复和产物读取工具。"""

import asyncio
from typing import Annotated, Literal

from fastmcp import FastMCP
from fastmcp.tools import ToolResult
from pydantic import Field

from app.mcp import source_text
from app.mcp.auth import Identifier, MCPClient
from app.mcp.downloads import DownloadTickets, inline_image_result
from app.mcp.tool_contracts import (
    READ_ONLY, WRITE, CurrentClient, Limit, ModelId, ModelProvider, Offset, RequestId, RunView, StagePrompt, business_errors,
)
from app.services import art_image
from app.services.image_jobs import ImageJobs
from app.services.workflow import engine, game_sources, pipeline, project_imports, remote, task_routing
from app.services.workflow.execution_plan import ExecutionOptions
from app.services.workflow.project_imports import H5Export
from app.services.workflow.stages import Stage


def require_linked_project(prompt: str, project: dict | None = None) -> None:
    """在启动作业前阻止把新链接交给单图工具或无关项目；同一工程的后续操作仍可继续。"""
    if not game_sources.BRIEF_LINK.search(prompt):
        return
    if not (game_sources.link_work(prompt) or game_sources.needs_game_project(prompt) or game_sources.requests_capture(prompt)):
        return
    target, guidance = game_sources.infer_brief_source(engine.ROOT, prompt)
    if not target and not guidance:
        return
    origin = ((project or {}).get("source_import") or {}).get("origin") or {}
    if target and (existing := origin.get("source_url")):
        # 规范化页面别名时，两个未适配的页面不能因同时返回 None 就认作相同。
        page = game_sources.portal_page(target)
        if target == existing or (page and page == game_sources.portal_page(existing)):
            return
    raise ValueError("这是对新游戏链接的操作，请先调用 create_project，source_url 传游戏链接，brief 保留完整原话。"
                     "等待工程时不要改做单图或在无关项目上启动任务。")


def authorize_image_project(client: MCPClient, project_id: str | None) -> None:
    """无项目作业限可创建项目的身份；绑定项目的作业每次读取时重查授权。"""
    if project_id is not None:
        remote.require_project(project_id, client.project_ids)
    elif not client.can_create_projects:
        raise PermissionError("此客户端需要指定有权访问的 project_id 才能使用单图作业")


def image_job_record(image_jobs: ImageJobs, client: MCPClient, job_id: str) -> dict:
    """查询和 HTTP 下载都要核对作业归属，并按当前权限重新检查关联项目。"""
    record = image_jobs.get(job_id, client.client_id)
    authorize_image_project(client, record["project_id"])
    return record


def register_task_tools(
    server: FastMCP, current_client: CurrentClient, *, public_url: str, run_view: RunView,
    standalone_tasks: task_routing.StandaloneTasks, image_jobs: ImageJobs, tickets: DownloadTickets,
) -> None:
    """绑定当前应用的后台任务表，客户端断开连接时仍由应用托管。"""

    def image_job_view(record: dict) -> dict:
        record = {**record, "game_project_changed": False}
        if record["status"] == "completed":
            return {**record, "download_url": f"{public_url.rstrip('/')}/image-jobs/{record['id']}/image",
                    "authentication": "HTTP 下载使用提交作业的 MCP Bearer。直接取图或遇到 TLS 重置时，用 get_image_job 传 inline_image=true，无需另发 GET。",
                    "mcp_image": {"tool": "get_image_job", "arguments": {"job_id": record["id"], "inline_image": True}}}
        if record["status"] in {"queued", "running"}:
            return {**record, "poll_after_seconds": 3}
        return record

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
        """在正式工程中启动指定手动阶段，按顺序推进。编码默认只构建，单开 test 可执行测试。重做会使下游确认失效。独立试做或只读试玩用 start_standalone_task。"""
        client = current_client()
        scope = f"mcp:{client.client_id}"
        with business_errors():
            project = await asyncio.to_thread(remote.require_project, project_id, client.project_ids)
            prompt = source_text.task_text(prompt)
            await asyncio.to_thread(require_linked_project, prompt, project)
            await asyncio.to_thread(standalone_tasks.require_explicit_request, scope, request_id)
            return run_view(await engine.run_control(engine.start_run,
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
        execution: ExecutionOptions | None = None, h5_export: H5Export | None = None,
    ) -> dict:
        """已有项目的独立策划、换皮、编码或测试。操作新游戏链接先用 create_project 传 source_url 和原始 brief，已有 standalone_run 时查 get_run。静态 H5 去广告或减包优先用 resume_task 传 revision_brief。省略 stage 时可识别并续做唯一的增量维护任务，显式 stage 开新副本。routing 时原参重查。改玩法并换皮可一次交付。分版开发传 execution.milestones。编码默认只构建可运行版本，旧客户端传 full 也按 basic 执行。明确免构建时可传 execution.verification=none，副本不发布。原包只读试玩用 stage=test、runtime_only=true。空项目基于本人 H5 导出 ZIP 开发时用 stage=code 和 h5_export 指定上传回执及根目录。started=true 后用 id 查询 get_run，completed 时用 delivery.items 认证下载。"""
        client = current_client()
        scope = f"mcp:{client.client_id}"
        with business_errors():
            project = await asyncio.to_thread(remote.require_project, project_id, client.project_ids)
            prompt = source_text.task_text(prompt)
            await asyncio.to_thread(require_linked_project, prompt, project)
            options = execution.model_dump(exclude_none=True) if execution else None
            source_text.clean_execution(options)
            if h5_export and (stage != "code" or runtime_only or project.get("source_import")):
                raise ValueError("h5_export 仅用于尚未导入工程的独立编码任务，请显式指定 stage=code")
            if stage is None:
                if skill_paths or excluded_skill_paths or skill_mode != "auto" or runtime_only:
                    raise ValueError("指定 Skill 选项或 runtime_only 时请同时提供独立阶段 stage")
                return await standalone_tasks.start(project, prompt, request_id, scope,
                                                    model_provider=model_provider, model_id=model_id, execution=options)
            await asyncio.to_thread(standalone_tasks.require_explicit_request, scope, request_id)
            # ZIP 检查和登记可能涉及较大文件，不能阻塞其他客户端的进度查询。
            source = (await asyncio.to_thread(project_imports.standalone_h5_source, engine.ROOT, client.client_id, h5_export)
                      if h5_export else None)
            # 复用原显式副本请求的参数和提交摘要，迁移后的重试仍能找回历史运行。
            run = await engine.run_control(engine.start_run, project_id, stage, prompt, skill_paths, skill_mode=skill_mode,
                                   excluded_skill_paths=excluded_skill_paths, execution_mode="standalone",
                                   runtime_only=runtime_only, model_provider=model_provider, model_id=model_id, execution=options,
                                   request_id=request_id, request_scope=scope, standalone_source=source)
            return {"started": True, "request_id": request_id, **run_view(run)}

    @server.tool(annotations=WRITE)
    async def start_image_job(
        request_id: RequestId, prompt: Annotated[str, Field(min_length=1, max_length=20000)],
        size: art_image.ImageSize = "1024x1024", quality: art_image.ImageQuality = "medium",
        model: ModelId | None = None, project_id: Identifier | None = None,
        reference_paths: Annotated[list[Annotated[str, Field(min_length=1, max_length=1024)]], Field(max_length=4)] | None = None,
    ) -> dict:
        """仅供单独生成或编辑一张图，直接用服务器图片 API，不调用文本模型、不改游戏。操作新游戏链接先用 create_project。换皮含改名或 Logo 时不得拆成单图，缺工程时等待补件。省略 model 用服务器默认图片型号，回执的 model 可核对本次选择。编辑参考图先上传，再传本客户端的 reference_path。按返回的 id 轮询 get_image_job。同参重试复用 request_id 获取原作业及其型号。"""
        client = current_client()
        with business_errors():
            await asyncio.to_thread(authorize_image_project, client, project_id)
            prompt = source_text.task_text(prompt)
            await asyncio.to_thread(require_linked_project, prompt)
            record = await image_jobs.start(client_id=client.client_id, project_id=project_id,
                request_id=request_id, prompt=prompt, size=size, quality=quality, model=model,
                reference_paths=reference_paths or [])
            return image_job_view(record)

    @server.tool(annotations=READ_ONLY, output_schema={"type": "object", "additionalProperties": True})
    async def get_image_job(job_id: Identifier, temporary_download: bool = False,
                            inline_image: bool = False) -> dict | ToolResult:
        """查单图作业。下载或审图时传 inline_image=true，完成后直接在 MCP 响应中取回 PNG 原图，无需终端令牌或 GET。普通轮询不带图。单独走 HTTP 时可传 temporary_download=true 领取临时头，两个选项互斥。"""
        client = current_client()
        with business_errors():
            if inline_image and temporary_download:
                raise ValueError("请在 MCP 直接取图和临时 HTTP 下载中选一种")
            record = await asyncio.to_thread(image_job_record, image_jobs, client, job_id)
            if inline_image and record["status"] == "completed":
                # 复用原下载校验。调用方身份来自本次 MCP 会话，不能从参数指定。
                verified, path = await asyncio.to_thread(image_jobs.file, job_id, client.client_id)
                return await asyncio.to_thread(inline_image_result, verified, path)
            item = image_job_view(record)
            if temporary_download and item["status"] == "completed":
                return tickets.attach(item, client, ("image", job_id))
            return item

    @server.tool(annotations=READ_ONLY)
    def get_run(
        run_id: Identifier, after_event: Offset | None = None, event_limit: Limit = 20,
        question_offset: Offset = 0, question_limit: Limit = 20, include_details: bool = False,
    ) -> dict:
        """查询状态和待答问题。work_progress 返回本轮最近可核实的工作 last_work、时间 last_work_at、当前操作 current_action、阻塞原因 blocked_reason 和停滞标记 stalled。事件追平仍返回当前进展，执行中不估算百分比。activity 保留 phase、elapsed_seconds、last_activity_at 和失败时的 error_kind。有 artifact_access 仍可取件，独立任务完成后用 delivery.items 下载。after_event=0 开始读事件，后续传 next_event_cursor。问题按 next_question_offset 翻页，答全后提交 answer_questions。include_details=true 读取 Skill、已读版本和导入证据。"""
        # 只有明确请求读取证据时才回放全部事件。普通查询直接使用事务封面及游标页。
        with business_errors():
            allowed = current_client().project_ids
            if include_details:
                run = remote.require_run(run_id, allowed)
            else:
                run, _ = remote.require_run_page(run_id, allowed, after_event, event_limit if after_event is not None else 1)
            return run_view(run, after_event=after_event, event_limit=event_limit,
                            question_offset=question_offset, question_limit=question_limit,
                            include_details=include_details, live_activity=True)

    @server.tool(annotations=WRITE)
    async def answer_questions(run_id: Identifier, request_id: RequestId,
                               answers: Annotated[dict[str, Annotated[str, Field(min_length=1, max_length=12000)]], Field(min_length=1, max_length=100)]) -> dict:
        """将用户对全部待补充问题的回答按ID提交，继续原检查点；答案不能伪称用户确认，断线重试复用request_id与原答案。"""
        client = current_client()
        with business_errors():
            await asyncio.to_thread(remote.authorize_run, run_id, client.project_ids)
            result = await engine.run_control(pipeline.answer_run, run_id, answers, request_id=request_id,
                                              request_scope=f"mcp:{client.client_id}")
            return run_view(result)

    @server.tool(annotations=READ_ONLY, output_schema={"type": "object", "additionalProperties": True})
    def query_artifacts(
        run_id: Identifier, artifact_id: Identifier | None = None, offset: Offset = 0, limit: Limit = 20,
        text_offset: Annotated[int, Field(ge=0, le=10000000)] = 0,
        text_limit: Annotated[int, Field(ge=1, le=16000)] = 8000,
        generated_images_only: bool = False, temporary_download: bool = False, inline_image: bool = False,
    ) -> dict | ToolResult:
        """按 offset、limit 列产物，失败任务仍可取件。generated_images_only=true 排除参考图。指定 artifact_id 和 inline_image=true 直接通过 MCP 取回一张原图，无需 GET。单独走 HTTP 时可传 temporary_download=true。文本用 text_offset、text_limit 续读。"""
        client = current_client()

        def view(artifact: dict) -> dict:
            item = remote.artifact_view(run_id, artifact, public_url)
            if temporary_download:
                return tickets.attach(item, client, ("artifact", run_id, item["id"]))
            return item

        with business_errors():
            if inline_image and (temporary_download or artifact_id is None):
                raise ValueError("直接取图须指定一个 artifact_id，且不能同时请求临时下载头")
            allowed = client.project_ids
            if artifact_id is None:
                artifacts = remote.artifact_index(run_id, allowed)["artifacts"]
                # 先过滤再分页，next_offset 始终指向同一筛选下的下一页。
                if generated_images_only:
                    artifacts = [item for item in artifacts if remote.is_generated_image(item)]
                start = min(offset, len(artifacts))
                items = [view(item) for item in artifacts[start:start + limit]]
                end = start + len(items)
                return {"items": items, "total": len(artifacts), "offset": start, "next_offset": end,
                        "has_more": end < len(artifacts)}
            # 正文读取和认证下载共用同一个项目权限和快照哈希检查。
            artifact, path = remote.artifact_file(run_id, artifact_id, allowed)
            if generated_images_only and not remote.is_generated_image(artifact):
                raise ValueError("指定产物不是生成图")
            result = view(artifact)
            if inline_image:
                if artifact["kind"] != "image":
                    raise ValueError("指定产物不是图片")
                return inline_image_result(result, path)
            if artifact["kind"] == "text":
                result.update(remote.text_page(path, text_offset, text_limit))
            return result
