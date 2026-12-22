"""网站接口的会话检查，使用原生 ASGI 保留流式响应与 MCP 生命周期。"""

import re

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse

from app import database
from app.services.auth import COOKIE_NAME
from app.services.business_db import BusinessStoreError

_TICKETED_PREVIEW_PATH = re.compile(
    r"/api/(?:workflow/runs/[a-z0-9_-]+/preview|(?:workflow/projects|produced-games)/[a-zA-Z0-9_-]+/sandbox)/[^/]+/.+"
)
_TASK_QUERY_PATH = re.compile(r"/api/tasks/[^/]+")


def storage_unavailable() -> JSONResponse:
    """数据库故障不代表登录过期，避免误导用户重新提交凭据。"""
    return JSONResponse({"detail": "业务数据库暂不可用，请稍后重试"}, status_code=503,
                        headers={"Cache-Control": "no-store"})


class LoginRequiredMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        # 持锁会话失效后，网页、MCP 和健康检查必须同时停止接收新工作。
        if database.ownership_lost():
            return await JSONResponse({"detail": "工作流执行权已失效，请等待服务恢复"}, status_code=503,
                                      headers={"Cache-Control": "no-store"})(scope, receive, send)
        request = Request(scope)
        path = request.url.path
        protected = path == "/api" or path.startswith("/api/") or path in {"/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"}
        if not protected or request.method == "OPTIONS" or path == "/api/health":
            return await self.app(scope, receive, send)
        # 不透明沙箱加载模块时不发登录 Cookie。只允许专用资源路由自行验票，原入口仍须登录。
        if request.method in {"GET", "HEAD"} and _TICKETED_PREVIEW_PATH.fullmatch(path):
            return await self.app(scope, receive, send)
        # 只有任务查询和链接预检可用远程令牌。浏览器会话仍须校验写请求头。
        task_request = ((request.method == "GET" and _TASK_QUERY_PATH.fullmatch(path))
                        or (request.method == "POST" and path == "/api/tasks/prepare"))
        if task_request and "authorization" in request.headers:
            verifier = getattr(scope["app"].state, "task_mcp_verifier", None)
            scheme, _, credential = request.headers["authorization"].partition(" ")
            token = await verifier.verify_token(credential) if verifier and scheme.lower() == "bearer" and credential else None
            if token is None:
                return await JSONResponse({"detail": "需要有效的 Bearer 令牌"}, status_code=401,
                                          headers={"Cache-Control": "private, no-store", "WWW-Authenticate": "Bearer"})(scope, receive, send)
            scope.setdefault("state", {})["task_mcp_client"] = verifier.clients[token.client_id]
            return await self.app(scope, receive, send)
        if path != "/api/auth/login":
            # 同步会话查询与普通同步路由共用受限线程池，避免慢查询卡住任务和流式响应。
            try:
                user = await run_in_threadpool(scope["app"].state.auth_store.session_user, request.cookies.get(COOKIE_NAME, ""))
            except BusinessStoreError:
                # 中间件运行在路由异常处理器外层，需要在此处处理会话查询故障。
                return await storage_unavailable()(scope, receive, send)
            if user is None:
                return await JSONResponse({"detail": "请先登录"}, status_code=401,
                                          headers={"Cache-Control": "no-store"})(scope, receive, send)
            scope.setdefault("state", {})["user"] = user
        # 写操作只接受网页主动添加的自定义头，跨站表单无法携带该头。
        if request.method not in {"GET", "HEAD"} and request.headers.get("x-requested-with") != "GameAgent":
            return await JSONResponse({"detail": "请求校验失败，请刷新页面后重试"}, status_code=403)(scope, receive, send)
        return await self.app(scope, receive, send)
