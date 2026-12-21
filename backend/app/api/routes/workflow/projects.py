"""工程上传、导入检查、项目创建与管理。"""

import asyncio
import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

from app.models.workflow import ProjectRequest
from app.services.workflow import engine, pipeline, project_imports
from app.services.workflow.execution_plan import brief_text
from app.services.workflow.project_list import with_task_types

from .errors import invoke

router = APIRouter()
logger = logging.getLogger(__name__)


def _web_view(project: dict, request: Request) -> dict:
    """下载地址只签发给相同网页身份，不将 MCP 上传转成网页授权。"""
    owner = (project.get("submission") or {}).get("scope")
    user = getattr(request.state, "user", None)
    authorized = bool(user and (project.get("status") == "awaiting_source" or owner == "web:" + str(user["username"])))
    return project_imports.with_recovery_downloads(project, authorized=authorized)


@router.post("/project-imports/upload")
async def upload_project(request: Request, filename: str, request_id: str):
    """网页登录身份与MCP身份使用不同命名空间，不能跨身份引用上传。"""
    try:
        if int(request.headers.get("content-length", "0")) > project_imports.MAX_UPLOAD_BYTES:
            raise HTTPException(413, "工程ZIP超过500MB限制")
        return await project_imports.upload_project(engine.ROOT, "web:" + str(request.state.user["username"]),
                                                    filename, request_id, request.stream())
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.get("/project-imports/{upload_id}")
async def inspect_project_import(upload_id: str, request: Request, project_root: str | None = None):
    try:
        return await asyncio.to_thread(project_imports.inspect_project, engine.ROOT,
                                       "web:" + str(request.state.user["username"]), upload_id, project_root)
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    except (ValueError, FileNotFoundError) as error:
        raise HTTPException(409, str(error)) from error


@router.get("/project-imports/{upload_id}/source.zip")
def download_project_import(upload_id: str, request: Request):
    """在工作线程复核原 ZIP 归属和内容，始终以附件形式下载。"""
    try:
        filename, path = project_imports.original_file(engine.ROOT, "web:" + str(request.state.user["username"]), upload_id)
    except PermissionError as error:
        raise HTTPException(403, "无权访问该工程 ZIP") from error
    except FileNotFoundError as error:
        raise HTTPException(404, "工程 ZIP 不存在") from error
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    return FileResponse(path, filename=filename, media_type="application/zip",
                        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@router.post("/project-imports/intent")
async def project_import_intent(body: dict):
    """网页只显示服务端判定，创建时再校验同一条需求。"""
    return {"explicit": project_imports.explicit_import_intent(body.get("brief", ""))}


@router.get("/projects")
def projects(request: Request):
    """一次返回任务归类和当前独立运行摘要，供项目库按实际任务类型展示。"""
    # 与活动接口相同，在查询线程完成已规范化的项目卡片编码。
    cards = with_task_types(engine.list_projects(), engine.STORE / "runs")
    return JSONResponse([_web_view(card, request) for card in cards])


@router.post("/projects", status_code=201)
async def create_project(body: ProjectRequest, request: Request):
    payload = body.model_dump(exclude={"start_immediately"})
    # 保留模型字段是否省略，让同一个请求跨默认模型升级后也能重试。
    if "model_id" not in body.model_fields_set:
        payload.pop("model_id")
    if body.start_immediately and body.production_plan is None:
        raise HTTPException(409, "立即执行需要完整的全流程计划")
    if body.source_import or body.source_url is not None:
        payload["request_scope"] = "web:" + str(request.state.user["username"])
    elif user := getattr(request.state, "user", None):
        # 老网页普通创建使用 rest 命名空间；只有从原话推断出原工程时才按真实网页登录身份签收。
        payload["web_source_owner"] = "web:" + str(user["username"])
    try:
        project = await asyncio.to_thread(invoke, engine.create_project, **payload)
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    if project.get("status") in {"awaiting_source", "needs_source_selection"}:
        return JSONResponse(_web_view(project, request), status_code=202)
    # 同一请求内完成保存与启动，用户提交后关闭页面不会留下尚未启动的半步操作。
    if body.start_immediately and body.production_plan.standalone_code:
        plan = project["production_plan"]
        code = plan["stages"]["code"]
        # 只将用户确认的编码与美术要求带入副本，不启动生产流程或发布。
        prompt = "\n".join(filter(None, (brief_text(project["brief"]), plan["art_requirements"], code["prompt"])))
        run = invoke(engine.start_run, project["id"], "code", prompt, code["skill_paths"],
                     skill_mode=code["skill_mode"], execution_mode="standalone", execution=plan.get("execution"),
                     request_scope="web-standalone", request_id=project["id"])
        project = {**project, "task_type": "standalone", "standalone_run": {
            key: run[key] for key in ("id", "stage", "status", "updated_at")}}
    elif body.start_immediately:
        project = invoke(pipeline.start_pipeline, project["id"])
    return _web_view(project, request)


@router.get("/projects/{project_id}")
def project(project_id: str, request: Request):
    return _web_view(invoke(engine.get_project, project_id), request)


@router.delete("/projects/{project_id}")
def delete_project(project_id: str):
    """永久清理对应项目；实际执行任务未结束时返回明确冲突，供用户先停止。"""
    from app.services import produced_game_deletion
    try:
        return produced_game_deletion.delete_project(project_id)
    except produced_game_deletion.GameDeletionConflict as error:
        raise HTTPException(409, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except OSError as error:
        logger.exception("项目及产出清理失败，项目标识为 %s", project_id)
        raise HTTPException(503, "删除未完成，请重试删除。") from error
