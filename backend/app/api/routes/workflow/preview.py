"""工作流的产物下载、项目试玩与独立任务试玩。"""

from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse

from app.api.game_files import attachment_response, game_file_response, preview_response, require_preview_ticket
from app.services.auth import COOKIE_NAME
from app.services.workflow import engine, run_store
from app.services.workflow.preview import open_standalone_asset, preview_file, standalone_preview

from .errors import invoke

router = APIRouter()


def web_preview(run: dict, request: Request) -> dict:
    """只给已登录的工作台派生运行级票据，公开发布和 MCP 工件下载各用原有入口。"""
    if run.get("execution_mode") != "standalone":
        return {}
    session = request.cookies.get(COOKIE_NAME)
    if not session or not getattr(request.state, "user", None):
        return {}
    return {"preview": standalone_preview(engine.STORE, run, session)}


@router.get("/artifacts/{run_id}/{artifact_id}")
def artifact(run_id: str, artifact_id: str):
    return attachment_response(invoke(engine.artifact_file, run_id, artifact_id))


@router.head("/projects/{project_id}/preview/{file_path:path}", include_in_schema=False)
@router.get("/projects/{project_id}/preview/{file_path:path}")
@router.head("/projects/{project_id}/sandbox/{ticket}/{file_path:path}", include_in_schema=False)
@router.get("/projects/{project_id}/sandbox/{ticket}/{file_path:path}", include_in_schema=False)
def preview(project_id: str, file_path: str, request: Request):
    """项目网页入口沿用登录授权，沙箱静态文件逐个验证项目票据。"""
    ticket = request.path_params.get("ticket")
    if ticket is not None:
        require_preview_ticket(request, "project", project_id, ticket)
    project = invoke(engine.load, "projects", project_id)
    base, _ = invoke(engine.preview_location, project)
    invoke(preview_file, base, file_path)
    # 已验收的 Unity 回写产物在私有存储内，其余项目使用工程目录。按原路径打开以拒绝链接替换。
    root = engine.STORE if base.is_relative_to(engine.STORE) else engine.ROOT
    return game_file_response(request, root, base / file_path, scope="project", identifier=project_id,
                              relative=file_path, ticketed=ticket is not None)


@router.get("/runs/{run_id}/play")
def play_completed_run(run_id: str, request: Request):
    """稳定入口只接受工作台登录。每次点击都重新检查当前构建，票据随会话派生，禁止缓存跳转。"""
    key = invoke(engine.run_key, run_id)
    record, *_ = invoke(run_store.page, key, None, 1, details=False)
    if record.get("execution_mode") != "standalone" or record.get("status") != "completed":
        raise HTTPException(404, "该任务尚未交付独立游戏")
    preview = web_preview(record, request).get("preview") or {}
    if preview.get("status") != "ready" or not preview.get("url"):
        raise HTTPException(404, "当前没有可独立试玩的构建")
    return RedirectResponse(preview["url"], headers={"Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer"})


@router.head("/runs/{run_id}/preview/{ticket}/{file_path:path}", include_in_schema=False)
@router.get("/runs/{run_id}/preview/{ticket}/{file_path:path}")
def run_preview_asset(run_id: str, ticket: str, file_path: str, request: Request):
    """票据只授权当前运行的静态构建，沙箱内的模块和图片无需访问网站登录态。"""
    require_preview_ticket(request, "run", run_id, ticket)
    try:
        stream = open_standalone_asset(engine.STORE, run_id, file_path)
    except (OSError, ValueError) as error:
        raise HTTPException(404, "该运行没有此试玩资源") from error
    return preview_response(request, stream, Path(file_path), ticketed=True)
