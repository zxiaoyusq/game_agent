"""管理员查看 MCP 调用、接口目录和连通检测的站内接口。"""

import sqlite3
from enum import IntEnum
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.services.workflow import engine
from app.services.workflow.uploaded_games import uploaded_games


def require_admin(request: Request, response: Response):
    """沿用网站登录会话，监控信息仅对管理员可见。"""
    if request.state.user["role"] != "admin":
        raise HTTPException(403, "仅管理员可查看 MCP 监控")
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/mcp-monitor", tags=["MCP 监控"], dependencies=[Depends(require_admin)])


class Window(IntEnum):
    hour = 1
    day = 24
    week = 168


@router.get("/overview")
def overview(request: Request, hours: Window = Window.day):
    monitor = request.app.state.mcp_monitor
    try:
        summary = request.app.state.mcp_activity.overview(hours)
    except (OSError, sqlite3.Error):
        raise HTTPException(503, "暂时无法读取 MCP 调用记录") from None
    return {**summary, "enabled": monitor is not None, "public_url": monitor.settings.public_url if monitor else None,
            "configured_clients": len(monitor.settings.clients) if monitor else 0,
            "probe": monitor.last_probe if monitor else None}


@router.get("/events")
def events(request: Request, hours: Window = Window.day, status: Literal["ok", "error", "denied", "probe"] | None = None,
           kind: Literal["tool", "protocol", "http"] | None = None, q: str = Query("", max_length=128),
           before: int | None = Query(None, ge=1), limit: int = Query(20, ge=1, le=100),
           min_ms: int = Query(0, ge=0, le=86_400_000), operation: str | None = Query(None, max_length=200)):
    try:
        return request.app.state.mcp_activity.events(hours, status, kind, q, before, limit, min_ms, operation)
    except (OSError, sqlite3.Error):
        raise HTTPException(503, "暂时无法读取 MCP 调用记录") from None


@router.get("/interfaces")
def interfaces(request: Request):
    monitor = request.app.state.mcp_monitor
    return {"items": monitor.interfaces if monitor else []}


@router.get("/uploaded-games")
def list_uploaded_games():
    """从已经提交的工程及参考资料收据读取历史游戏，沿用管理员权限。"""
    try:
        return uploaded_games(engine.ROOT)
    except (OSError, ValueError, KeyError):
        raise HTTPException(503, "暂时无法读取 MCP 游戏上传记录") from None


@router.post("/check")
async def check(request: Request):
    monitor = request.app.state.mcp_monitor
    if monitor is None:
        raise HTTPException(409, "MCP 服务未启用")
    return await monitor.check()
