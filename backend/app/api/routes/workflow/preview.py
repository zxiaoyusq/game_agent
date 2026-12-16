"""工作台产物、项目试玩与按独立运行授权的静态资源。"""

import mimetypes
import os
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from starlette.background import BackgroundTask

from app.services.auth import COOKIE_NAME
from app.services.workflow import engine
from app.services.workflow.preview import open_standalone_asset, standalone_preview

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
    path = invoke(engine.artifact_file, run_id, artifact_id)
    # 保留 inline 类型，前端可以直接展示文本、图片和文档。
    return FileResponse(path)


@router.get("/projects/{project_id}/preview/{file_path:path}")
def preview(project_id: str, file_path: str):
    from app.services import unity_web
    from app.services.workflow.preview import preview_file
    project = invoke(engine.load, "projects", project_id)
    base, _ = invoke(engine.preview_location, project)
    path = invoke(preview_file, base, file_path)
    # 开发构建允许随时变化，子资源也必须重新读取，避免只刷新 HTML 却沿用旧贴图。
    return FileResponse(path, headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                                       **unity_web.response_headers(path)})


@router.head("/runs/{run_id}/preview/{ticket}/{file_path:path}", include_in_schema=False)
@router.get("/runs/{run_id}/preview/{ticket}/{file_path:path}")
def run_preview_asset(run_id: str, ticket: str, file_path: str, request: Request):
    """票据只授权当前运行的静态构建，沙箱内的模块和图片无需访问网站登录态。"""
    from app.services import unity_web

    if not request.app.state.auth_store.permits_run_preview(run_id, ticket):
        raise HTTPException(403, "试玩链接已失效，请从工作台重新打开")
    try:
        stream = open_standalone_asset(engine.STORE, run_id, file_path)
    except (OSError, ValueError) as error:
        raise HTTPException(404, "该运行没有此试玩资源") from error
    name = Path(file_path)
    fd = stream.fileno()
    prefix = os.pread(fd, 64, 0) if name.suffix.lower() == ".unityweb" else None
    headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
               "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*",
               "Content-Security-Policy": "sandbox allow-scripts allow-pointer-lock; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
               **unity_web.response_headers(name, prefix=prefix)}
    if name.suffix.lower() in {".html", ".htm"}:
        from app.services.workflow.preview_html import PREVIEW_BOOTSTRAP, preview_html_chunks

        # 只适配试玩页面，其他资源仍按交付字节返回，工程 ZIP 和磁盘 HTML 均保留原件。
        headers["Content-Length"] = str(os.fstat(fd).st_size + len(PREVIEW_BOOTSTRAP))
        if request.method == "HEAD":
            stream.close()
            return Response(media_type="text/html", headers=headers)
        return StreamingResponse(preview_html_chunks(stream), media_type="text/html", headers=headers,
                                 background=BackgroundTask(stream.close))
    # 复用 FileResponse 的范围读取和 HEAD。打开的描述符固定文件身份，防止构建换版时读到别的路径。
    return FileResponse(f"/dev/fd/{fd}", media_type=mimetypes.guess_type(name.name)[0] or "application/octet-stream",
                        stat_result=os.fstat(fd), headers=headers, background=BackgroundTask(stream.close))
