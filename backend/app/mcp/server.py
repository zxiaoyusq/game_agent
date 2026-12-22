"""装配 MCP 应用，共享工作流所在的事件循环和应用级任务表。"""

import asyncio
from functools import partial

from fastmcp import FastMCP
from fastmcp.server.dependencies import get_access_token

from app.mcp.auth import ClientTokenVerifier, MCPClient, MCPPermissionDenied, MCPSettings
from app.mcp.catalog_tools import SERVER_INSTRUCTIONS, SERVER_VERSION, register_catalog
from app.mcp.downloads import DownloadTickets
from app.mcp.link_pipeline import LinkPipelineRequests
from app.mcp.project_tools import register_project_actions, register_project_tools
from app.mcp.task_tools import register_task_tools
from app.mcp.transport import register_transport
from app.mcp.uploads import UploadTickets
from app.services.image_jobs import ImageJobs
from app.services.workflow import engine, remote, task_routing


def create_mcp_app(settings: MCPSettings, *, image_jobs: ImageJobs | None = None):
    """挂载工作流与独立单图入口；MCP 会话的断线不会取消后台作业。"""
    verifier = ClientTokenVerifier(settings.clients)
    tickets = DownloadTickets()
    uploads = UploadTickets()
    action_lock = asyncio.Lock()
    standalone_tasks = task_routing.StandaloneTasks(public_url=settings.public_url)
    run_view = partial(remote.run_view, public_url=settings.public_url)
    link_requests = LinkPipelineRequests()
    image_jobs = image_jobs or ImageJobs(engine.ROOT, engine.STORE / "image_jobs")
    server = FastMCP(
        "游戏研发工作流", version=SERVER_VERSION, auth=verifier, mask_error_details=True,
        instructions=SERVER_INSTRUCTIONS,
    )

    def current_client() -> MCPClient:
        """身份只取认证上下文，工具参数不能覆盖调用方或授权项目。"""
        token = get_access_token()
        if token is None or token.client_id not in verifier.clients:
            raise MCPPermissionDenied("需要有效的客户端身份")
        return verifier.clients[token.client_id]

    # 固定原有发现顺序。注册函数只绑定依赖，资源的创建和关闭由应用统一负责。
    register_catalog(server, current_client)
    register_project_tools(server, current_client, public_url=settings.public_url, link_requests=link_requests,
                           uploads=uploads)
    register_project_actions(
        server, current_client, public_url=settings.public_url, action_lock=action_lock, run_view=run_view,
    )
    register_task_tools(
        server, current_client, public_url=settings.public_url, run_view=run_view,
        standalone_tasks=standalone_tasks, image_jobs=image_jobs, tickets=tickets,
    )
    register_transport(server, verifier, image_jobs, tickets, uploads)

    # 运行状态已经按 run_id 持久化，无需让 MCP 会话承担业务状态或客户端重连语义。
    app = server.http_app(path="/", stateless_http=True)
    app.state.standalone_tasks = standalone_tasks
    app.state.link_requests = link_requests
    app.state.image_jobs = image_jobs
    app.state.token_verifier = verifier
    return app
