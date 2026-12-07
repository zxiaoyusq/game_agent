"""从真实的 MCP 分派、HTTP 响应和工具注册表采集监控数据。"""

import asyncio
import inspect
import secrets
import time

import httpx
from fastmcp import Client
from fastmcp.server.dependencies import get_access_token
from fastmcp.server.middleware import Middleware
from mcp_types.version import MODERN_PROTOCOL_VERSIONS
from starlette.datastructures import Headers
from starlette.routing import Match, Route, get_route_path

from app.mcp.auth import MCPPermissionDenied, MCPSettings
from app.services.mcp_activity import MCPActivity

# 未知方法或工具名可能是任意客户端文本，记录统一名称即可定位这类错误。
PROTOCOL_METHODS = {"initialize", "server/discover", "ping", "tools/list", "resources/list",
                    "resources/templates/list", "resources/read", "prompts/list", "prompts/get",
                    "completion/complete", "logging/setLevel"}


class MCPMonitor(Middleware):
    def __init__(self, app, settings: MCPSettings, activity: MCPActivity):
        self.server = app.state.fastmcp_server
        self.settings = settings
        self.activity = activity
        # 只纳入本服务实际挂载的业务路由，保留模板路径，避免记录文件或项目标识。
        self.http_routes = [route for route in app.routes if isinstance(route, Route) and route.path != app.state.path]
        self.interfaces = []
        self.tool_names = set()
        self.last_probe = None
        self._probe_lock = asyncio.Lock()
        self.probe_marker = None
        self.server.add_middleware(self)
        app.add_middleware(HTTPActivityMiddleware, monitor=self)

    async def load_catalog(self):
        """目录与用于脱敏的工具名来自同一注册表，目录读取不会生成调用记录。"""
        tools = await self.server.list_tools(run_middleware=False)
        self.tool_names = {tool.name for tool in tools}
        self.interfaces = [
            {"kind": "tool", "name": tool.name, "description": tool.description or "",
             "readonly": tool.annotations.read_only_hint if tool.annotations else None,
             "parameters": [{"name": name, "required": name in tool.parameters.get("required", [])}
                            for name in tool.parameters.get("properties", {})]}
            for tool in sorted(tools, key=lambda tool: tool.name)
        ]
        for route in self.http_routes:
            for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
                self.interfaces.append({
                    "kind": "http", "name": f"{method} /mcp{route.path}",
                    "description": inspect.getdoc(route.endpoint) or "", "readonly": method == "GET",
                    "parameters": [{"name": key, "required": True} for key in route.param_convertors],
                })

    async def on_request(self, context, call_next):
        """按协议结果而非 HTTP 200 判断成败，内部自检没有外部客户端身份。"""
        token = get_access_token()
        if token is None:
            return await call_next(context)
        # 新版 HTTP 协议在执行工具前会内部调用 tools/list 校验参数。
        # 其线上方法头已经过 SDK 校验，只有客户端真正发起的列表请求才计一次。
        wire = context.fastmcp_context.request_context if context.fastmcp_context else None
        if (context.method == "tools/list" and wire and wire.protocol_version in MODERN_PROTOCOL_VERSIONS
                and wire.request is not None and wire.request.headers.get("mcp-method") == "tools/call"):
            return await call_next(context)
        kind = "protocol"
        operation = context.method if context.method in PROTOCOL_METHODS else "未知协议方法"
        if context.method == "tools/call":
            kind = "tool"
            message = context.message
            name = message.get("name") if isinstance(message, dict) else getattr(message, "name", None)
            operation = name if isinstance(name, str) and name in self.tool_names else "未知工具"
        started = time.perf_counter()
        status, detail = "error", "协议请求失败"
        try:
            result = await call_next(context)
            failed = result.get("isError", False) if isinstance(result, dict) else getattr(result, "is_error", False)
            status = "error" if failed else "ok"
            detail = "工具执行失败" if failed else ""
            return result
        except asyncio.CancelledError:
            detail = "请求已取消"
            raise
        except MCPPermissionDenied:
            status, detail = "denied", "客户端权限不足"
            raise
        except Exception:
            if kind == "tool":
                detail = "工具未注册" if operation == "未知工具" else "工具执行失败"
            raise
        finally:
            await self.activity.record(kind, operation, token.client_id, status, started, detail)

    async def _check_entrypoint(self, marker: str) -> dict:
        """从服务器访问配置的对外地址，真实检查网络和 Bearer 挑战，不传网站会话或客户端密钥。"""
        try:
            async with asyncio.timeout(6), httpx.AsyncClient(timeout=5, trust_env=False, follow_redirects=False) as client:
                # 入口诊断只需响应头，错误代理返回的大文件或长连接无需下载。
                async with client.stream("POST", self.settings.public_url.rstrip("/") + "/",
                        headers={"Accept": "application/json, text/event-stream", "X-MCP-Probe": marker},
                        json={"jsonrpc": "2.0", "id": 1, "method": "ping"}) as response:
                    challenge = response.headers.get("www-authenticate", "").split()
                    ok = response.status_code == 401 and bool(challenge) and challenge[0].lower() == "bearer"
                    detail = "入口可达，已返回 Bearer 鉴权挑战" if ok else "入口未返回预期的 Bearer 鉴权挑战"
                    return {"ok": ok, "detail": f"HTTP {response.status_code} · {detail}"}
        except (TimeoutError, httpx.TimeoutException):
            return {"ok": False, "detail": "连接超时，请检查域名和反向代理"}
        except httpx.RequestError:
            return {"ok": False, "detail": "连接失败，请检查域名、网络和 TLS 证书"}

    async def _check_protocol(self) -> dict:
        """使用与调用方相同的协议协商与工具发现流程，不执行业务工具。"""
        try:
            async with asyncio.timeout(5), Client(self.server) as client:
                tools = await client.list_tools()
                return {"ok": True, "detail": f"协议 {client.protocol_version}，发现 {len(tools)} 个工具"}
        except TimeoutError:
            return {"ok": False, "detail": "本机协议握手或工具发现超时"}
        except Exception:
            return {"ok": False, "detail": "本机协议握手或工具发现失败"}

    async def check(self):
        # 合并同时发起的诊断；短期随机标记仅用于排除本机自己的匿名探测记录。
        async with self._probe_lock:
            if self.last_probe and time.time() - self.last_probe["at"] < 5:
                return self.last_probe
            self.probe_marker = secrets.token_urlsafe(24)
            try:
                entry, protocol = await asyncio.gather(self._check_entrypoint(self.probe_marker),
                                                      self._check_protocol())
            finally:
                self.probe_marker = None
            self.last_probe = {"at": time.time(), "entry": entry, "protocol": protocol}
            return self.last_probe


class HTTPActivityMiddleware:
    def __init__(self, app, monitor: MCPMonitor):
        self.app = app
        self.monitor = monitor

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        route = next((route for route in self.monitor.http_routes
                      if route.matches(scope)[0] is not Match.NONE), None)
        entry = get_route_path(scope) in {"", "/"}
        if not route and not entry:
            return await self.app(scope, receive, send)
        started = time.perf_counter()
        code = 500

        async def observe(message):
            nonlocal code
            if message["type"] == "http.response.start":
                code = message["status"]
            await send(message)

        # 在请求到达时识别本机发起的自检，即使响应稍后才结束也不影响统计。
        own_probe = entry and self.monitor.probe_marker and Headers(scope=scope).get("x-mcp-probe") == self.monitor.probe_marker
        try:
            await self.app(scope, receive, observe)
        except BaseException:
            code = 500
            raise
        finally:
            # 协议入口成功响应已由 on_request 统计。文件传输只观察状态，不读取流内容。
            if route or (code >= 400 and not own_probe):
                method = scope["method"] if scope["method"] in {"GET", "POST", "HEAD", "DELETE", "OPTIONS", "PUT", "PATCH"} else "HTTP"
                operation = f"{method} /mcp{route.path if route else '/'}"
                client = scope.get("state", {}).get("mcp_client")
                # 无状态入口不提供独立的 GET 事件流；保留真实 405，但不把它算作调用失败。
                if entry and route is None and method == "GET" and code == 405:
                    status = "probe"
                else:
                    status = "denied" if code in (401, 403) else "error" if code >= 400 else "ok"
                await self.monitor.activity.record("http", operation, client, status, started, f"HTTP {code}")
