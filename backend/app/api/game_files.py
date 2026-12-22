"""工作台各类试玩共用的沙箱入口、资源响应和静态附件下载。"""

import mimetypes
import os
import re
from pathlib import Path
from typing import BinaryIO
from urllib.parse import quote

from fastapi import HTTPException, Request, Response
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from starlette.background import BackgroundTask

from app.services import unity_web
from app.services.auth import COOKIE_NAME, preview_ticket
from app.services.workflow.preview import open_preview_asset
from app.services.workflow.preview_html import PREVIEW_BOOTSTRAP, preview_html_chunks

_PRIVATE_HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
                    "X-Content-Type-Options": "nosniff"}
_GAME_CSP = "sandbox allow-scripts allow-pointer-lock; object-src 'none'; base-uri '{base}'; frame-ancestors 'self'"
_LOCAL_BASE = re.compile(rb"""<base\s+href\s*=\s*["']?(?:\./)?(?:[\w-]+/)+["'\s>]""", re.I)
_HTML = {".html", ".htm"}
_INLINE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/bmp",
                 "video/webm", "video/mp4", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav",
                 "text/plain", "text/markdown", "application/json"}


def attachment_response(path: Path, *, filename: str | None = None, download: bool = False) -> FileResponse:
    """只内联可安全查看的类型。文件名和上传方声明均不能让浏览器在网站来源执行脚本。"""
    name = filename or path.name
    media_type = mimetypes.guess_type(name)[0]
    inline = not download and media_type in _INLINE_TYPES
    # SVG 下载时保留图片类型，允许 <img> 显示；直接打开必须下载，额外禁止脚本及外部资源。
    if media_type not in _INLINE_TYPES and media_type != "image/svg+xml":
        media_type = "application/octet-stream"
    return FileResponse(path, filename=name, media_type=media_type,
                        content_disposition_type="inline" if inline else "attachment",
                        headers={**_PRIVATE_HEADERS, "Content-Security-Policy": "sandbox; default-src 'none'; base-uri 'none'"})


def require_preview_ticket(request: Request, scope: str, identifier: str, ticket: str) -> None:
    """先验票再定位静态资源，不用登录 Cookie 兜底失效票据。"""
    if not request.app.state.auth_store.permits_preview(scope, identifier, ticket):
        raise HTTPException(403, "试玩链接已失效，请从工作台重新打开")


def game_file_response(request: Request, root: Path, path: Path, *, scope: str, identifier: str,
                       relative: str, ticketed: bool) -> Response:
    """旧入口通过登录验证及文件检查后跳至带票据的 HTML，相对资源地址自动携带相同票据。"""
    session = request.cookies.get(COOKIE_NAME)
    if not ticketed and path.suffix.lower() in _HTML and session and getattr(request.state, "user", None):
        ticket = preview_ticket(session, scope, identifier)
        prefix = "/api/workflow/projects" if scope == "project" else "/api/produced-games"
        url = f"{prefix}/{quote(identifier, safe='')}/sandbox/{ticket}/{quote(relative)}"
        if request.url.query:
            url += "?" + request.url.query
        return RedirectResponse(url, headers=_PRIVATE_HEADERS)
    try:
        stream = open_preview_asset(root, path)
    except (OSError, ValueError) as error:
        raise HTTPException(404, "该游戏没有此试玩资源") from error
    return preview_response(request, stream, path, ticketed=ticketed,
                            archive_entry=scope == "game" and relative == "game/index.html")


def preview_response(request: Request, stream: BinaryIO, name: Path, *, ticketed: bool,
                     archive_entry: bool = False) -> Response:
    """只给已验票的静态资源开放跨域读取，保留 Unity 压缩头和大文件的分段请求。"""
    fd = stream.fileno()
    prefix = os.pread(fd, 64, 0) if name.suffix.lower() == ".unityweb" else None
    # 部分归档游戏通过 <base href="版本号/"> 加载包内的资源，仅允许原页面声明的相对目录使用本站基址。
    html = name.suffix.lower() in _HTML
    local_base = ticketed and archive_entry and _LOCAL_BASE.search(os.pread(fd, 4096, 0))
    headers = {**_PRIVATE_HEADERS, "Content-Security-Policy": _GAME_CSP.format(base="self" if local_base else "none"),
               **unity_web.response_headers(name, prefix=prefix)}
    if ticketed:
        headers["Access-Control-Allow-Origin"] = "*"
    if html:
        # 只适配试玩页面，工程 ZIP 和磁盘 HTML 均保留原件。
        headers["Content-Length"] = str(os.fstat(fd).st_size + len(PREVIEW_BOOTSTRAP))
        if request.method == "HEAD":
            stream.close()
            return Response(media_type="text/html", headers=headers)
        return StreamingResponse(preview_html_chunks(stream), media_type="text/html", headers=headers,
                                 background=BackgroundTask(stream.close))
    # 复用 FileResponse 的范围读取和 HEAD。文件描述符固定身份，换版时不会打开另一个路径。
    return FileResponse(f"/dev/fd/{fd}", media_type=mimetypes.guess_type(name.name)[0] or "application/octet-stream",
                        stat_result=os.fstat(fd), headers=headers, background=BackgroundTask(stream.close))
