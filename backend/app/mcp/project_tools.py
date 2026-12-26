"""工程列表、上传与检查、任务控制、显式发布和 Unity 回写。"""

import asyncio
from typing import Annotated

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from pydantic import Field

from app.mcp.auth import Identifier, MCPClient, MCPPermissionDenied
from app.mcp.control_targets import ControlTarget, RunTarget, SubmissionTarget
from app.services.workflow.task_intake import cancel_submission
from app.mcp.uploads import UploadKind, UploadTickets, temporary_upload_info
from app.mcp.tool_contracts import (
    READ_ONLY, WRITE, CurrentClient, Limit, ModelId, ModelProvider, Offset, RequestId, RunView, business_errors,
)
from app.services.workflow import (
    engine, project_imports, reference_inputs, remote, remote_actions, task_controls, upload_quota,
)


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
    server: FastMCP, current_client: CurrentClient, *, public_url: str,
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
                        result_usage="reference_path 用于 submit_task.references、start_image_job.reference_paths，或最终回写清单。")
        else:
            info.update(receipt_field="upload_id", allowed_suffixes=[".zip"], max_bytes=project_imports.MAX_UPLOAD_BYTES,
                        max_expanded_bytes=project_imports.MAX_EXPANDED_BYTES,
                        instructions="上传后用 inspect_project_import 选择工程根目录。明确基于上传工程开发时将 upload_id 填入 submit_task.source_import。")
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
                           model_provider: ModelProvider | None = None, model_id: str | None = None) -> dict:
        """每次先验证调用方权限，再处理收据。作用范围、轮次和当前归属均由服务端核对。"""
        client = current_client()
        frozen = target.model_dump(exclude_none=True)
        with business_errors():
            if isinstance(target, SubmissionTarget):
                return await asyncio.to_thread(cancel_submission, target.task_id, "mcp:" + client.client_id, client.project_ids)
            if isinstance(target, RunTarget):
                await asyncio.to_thread(remote.authorize_run, target.run_id, client.project_ids)
            else:
                await asyncio.to_thread(remote.require_project, target.project_id, client.project_ids)
            async with action_lock:
                record, replayed = await task_controls.perform(action, frozen, request_id, f"mcp:{client.client_id}",
                                                               model_provider=model_provider, model_id=model_id)
            view = run_view(record) if isinstance(target, RunTarget) else _project_view(record, client, public_url)
            return {**view, "affected_target": frozen, "replayed": replayed}

    @server.tool(annotations=WRITE)
    async def resume_task(target: RunTarget, request_id: RequestId,
                          model_provider: ModelProvider | None = None, model_id: ModelId | None = None) -> dict:
        """用最新 control_target 从失败、中断或取消的原检查点继续，可换模型。待答问题用 answer_questions。已完成任务追加需求用 submit_task + project_id。"""
        return await control_task("resume", target, request_id, model_provider=model_provider, model_id=model_id)

    @server.tool(annotations={**WRITE, "destructiveHint": True})
    async def cancel_task(target: ControlTarget, request_id: RequestId) -> dict:
        """原样传入查询返回的 control_target。kind=task 停止派发，kind=run 仅停止当次运行。重试用原目标和 request_id。"""
        return await control_task("cancel", target, request_id)

    @server.tool(annotations=WRITE)
    async def publish_project(project_id: Identifier, run_id: Identifier, slug: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")],
                              request_id: RequestId) -> dict:
        """仅用户明确授权后发布当前已验收版本，须提供对应的 run_id。"""
        return await project_action(project_id, "publish_project", request_id, slug=slug, run_id=run_id)

    @server.tool(annotations=READ_ONLY)
    async def get_project(project_id: Identifier) -> dict:
        """查看当前版本、来源、发布地址和 Unity 换皮回执。续做传 project_id 给 submit_task。恢复项目原提交方可按 runtime_package、editable_package 的 download_url 下载原包和可编辑基线。"""
        from app.services.workflow import unity_writeback
        with business_errors():
            client = current_client()
            project = await asyncio.to_thread(remote.require_project, project_id, client.project_ids)
            receipt = await asyncio.to_thread(unity_writeback.latest, project_id)
            return {**_project_view(project, client, public_url),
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
