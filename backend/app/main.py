"""FastAPI 应用入口。

启动方式（在 backend/ 目录下，conda activate base 后）：
    uvicorn app.main:app --reload --port 8003
"""

import logging
import os
from functools import partial
from pathlib import Path

from dotenv import load_dotenv

# 仅加载后端自己的配置。系统环境变量优先，初始化数据库留给获得执行权后的生命周期。
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import BASE_DIR, CORS_ALLOW_ORIGINS
from app.api.routes import auth, game_reports, health, knowledge, mcp_monitor, produced_games, reference_games, tasks, workflow
from app.api.auth import LoginRequiredMiddleware, storage_unavailable
from app.services.auth import AuthStore
from app.services.business_db import BusinessStoreError
from app.services.game_reports import GameReportStore
from app.services.h5_report_api import H5ReportClient
from app.services.image_jobs import ImageJobs
from app.services.mcp_activity import MCPActivity
from app.lifespan import backend_lifespan


def create_app(*, auth_store: AuthStore | None = None, game_report_store: GameReportStore | None = None,
               mcp_activity: MCPActivity | None = None, image_jobs: ImageJobs | None = None) -> FastAPI:
    """组装 REST 与可选 MCP，共用一个工作流执行器和应用生命周期。"""
    logging.getLogger("uvicorn.error").info("日报取数方式：%s", "本机报表服务" if os.getenv("H5_REPORT_SOCKET") else "直连")
    mcp_app = None
    monitor = None
    activity = mcp_activity or MCPActivity()
    config_path = os.getenv("GAME_MCP_CONFIG", "").strip()
    if config_path:
        from app.mcp.auth import load_settings
        from app.mcp.monitor import MCPMonitor
        from app.mcp.server import create_mcp_app

        path = Path(config_path).expanduser()
        settings = load_settings(path if path.is_absolute() else BASE_DIR / path)
        mcp_app = create_mcp_app(settings, image_jobs=image_jobs)
        monitor = MCPMonitor(mcp_app, settings, activity)

    app = FastAPI(
        title="Game Agent Backend",
        description="游戏 AI Agent 系统后端：全流程工作台 / 知识库 / 产出游戏 / 登录",
        version="0.1.0", lifespan=partial(backend_lifespan, mcp_app=mcp_app, monitor=monitor),
    )
    app.state.auth_store = auth_store or AuthStore()
    app.state.game_report_store = game_report_store or GameReportStore(
        client=H5ReportClient.from_env(),
    )
    from app.services.workflow.task_intake import TaskIntake
    app.state.task_intake = mcp_app.state.task_intake if mcp_app else TaskIntake()
    app.state.mcp_monitor = monitor
    app.state.mcp_activity = activity
    # REST 查询共享已有的身份和单图存储，无须走 MCP 工具协议。
    app.state.task_mcp_verifier = mcp_app.state.token_verifier if mcp_app is not None else None
    app.state.task_image_jobs = mcp_app.state.image_jobs if mcp_app is not None else None
    app.state.task_mcp_url = settings.public_url if mcp_app is not None else None
    app.add_middleware(LoginRequiredMiddleware)
    # 跨域只服务现有工作台；MCP 使用显式 Bearer 认证，没有 OAuth 浏览器流程。
    app.add_middleware(
        CORSMiddleware, allow_origins=CORS_ALLOW_ORIGINS, allow_credentials=True,
        allow_methods=["*"], allow_headers=["*"],
    )
    for router in (auth.router, health.router, knowledge.router, workflow.router, tasks.router,
                   reference_games.router, produced_games.router, game_reports.router, mcp_monitor.router):
        app.include_router(router, prefix="/api")
    if mcp_app is not None:
        app.mount("/mcp", mcp_app)

    @app.exception_handler(BusinessStoreError)
    async def database_unavailable(request, error):
        """未单独处理的业务存储错误统一返回可重试响应，不回显连接信息。"""
        return storage_unavailable()

    @app.get("/")
    def root() -> dict:
        """根路径返回服务信息，便于浏览器确认服务存活。"""
        return {"name": "Game Agent Backend", "version": "0.1.0", "docs": "/docs"}

    return app


app = create_app()
