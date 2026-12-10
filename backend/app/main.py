"""FastAPI 应用入口。

启动方式（在 backend/ 目录下，conda activate base 后）：
    uvicorn app.main:app --reload --port 8003
"""

# 务必在 import app.config 之前加载 .env，否则 config 读到的就是默认空值
from dotenv import load_dotenv

load_dotenv()  # 默认从当前工作目录的 .env 加载；启动命令一般在 backend/ 下

import asyncio
import logging
import os
import sys
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

# 共享 Conda 环境可以为本服务单独安装 SQLite。先加载项目私有库，
# 后续账号、MCP 和检查点使用同一原生库，子进程仍使用各自的运行环境。
if sys.platform == "linux":
    sqlite_library = Path(__file__).resolve().parents[1] / ".runtime" / "libsqlite3.so.0"
    if sqlite_library.is_file():
        from ctypes import CDLL

        _sqlite_runtime = CDLL(str(sqlite_library))

import sqlite3

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import BASE_DIR, DATA_DIR, CORS_ALLOW_ORIGINS
from app.api.routes import auth, game_reports, health, knowledge, mcp_monitor, produced_games, reference_games, workflow
from app.api.auth import LoginRequiredMiddleware
from app.services.auth import AuthStore
from app.services.game_reports import GameReportStore
from app.services.h5_report_api import H5ReportClient
from app.services.mcp_activity import MCPActivity
from app.services.skill_library import import_skill_library
from app.services.production_library import import_production_library
from app.services.workflow.engine import recover_interrupted_runs, shutdown_workers


def create_app(*, auth_store: AuthStore | None = None, mcp_activity_path: Path | None = None) -> FastAPI:
    """组装 REST 与可选 MCP，共用一个工作流执行器和应用生命周期。"""
    logging.getLogger("uvicorn.error").info("项目出站网络：后端、MCP 和工作流子进程均使用直连")
    mcp_app = None
    monitor = None
    activity = MCPActivity(mcp_activity_path or DATA_DIR / "mcp" / "activity.sqlite3")
    config_path = os.getenv("GAME_MCP_CONFIG", "").strip()
    if config_path:
        from app.mcp.auth import load_settings
        from app.mcp.monitor import MCPMonitor
        from app.mcp.server import create_mcp_app

        path = Path(config_path).expanduser()
        settings = load_settings(path if path.is_absolute() else BASE_DIR / path)
        mcp_app = create_mcp_app(settings)
        monitor = MCPMonitor(mcp_app, settings, activity)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        """保留资料导入和中断恢复；MCP 必须显式启动，退出时先清理真实任务。"""
        logging.getLogger("uvicorn.error").info("后端 SQLite 运行版本：%s", sqlite3.sqlite_version)
        import_skill_library()
        import_production_library()
        recover_interrupted_runs()
        from app.services.workflow.unity_writeback import recover_prepared
        await asyncio.to_thread(recover_prepared)
        async with AsyncExitStack() as stack:
            if mcp_app is not None:
                await stack.enter_async_context(mcp_app.lifespan(app))
                # 重启后保留单图回执与成品；未结束的计费请求不自动重发。
                await asyncio.to_thread(mcp_app.state.image_jobs.recover)
                await monitor.load_catalog()
            try:
                yield
            finally:
                if mcp_app is not None:
                    await mcp_app.state.link_requests.shutdown()
                    await mcp_app.state.standalone_tasks.shutdown()
                    await mcp_app.state.image_jobs.shutdown()
                await shutdown_workers()

    app = FastAPI(
        title="Game Agent Backend",
        description="游戏 AI Agent 系统后端：全流程工作台 / 知识库 / 产出游戏 / 登录",
        version="0.1.0", lifespan=lifespan,
    )
    app.state.auth_store = auth_store or AuthStore(DATA_DIR / "auth" / "users.sqlite")
    app.state.game_report_store = GameReportStore(
        DATA_DIR / "game-reports" / "reports.sqlite3",
        H5ReportClient(os.getenv("H5_REPORT_APP_ID", ""), os.getenv("H5_REPORT_APP_SECRET", "")),
    )
    app.state.mcp_monitor = monitor
    app.state.mcp_activity = activity
    app.add_middleware(LoginRequiredMiddleware)
    # 跨域只服务现有工作台；MCP 使用显式 Bearer 认证，没有 OAuth 浏览器流程。
    app.add_middleware(
        CORSMiddleware, allow_origins=CORS_ALLOW_ORIGINS, allow_credentials=True,
        allow_methods=["*"], allow_headers=["*"],
    )
    for router in (auth.router, health.router, knowledge.router, workflow.router,
                   reference_games.router, produced_games.router, game_reports.router, mcp_monitor.router):
        app.include_router(router, prefix="/api")
    if mcp_app is not None:
        app.mount("/mcp", mcp_app)

    @app.get("/")
    def root() -> dict:
        """根路径返回服务信息，便于浏览器确认服务存活。"""
        return {"name": "Game Agent Backend", "version": "0.1.0", "docs": "/docs"}

    return app


app = create_app()
