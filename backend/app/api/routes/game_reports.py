"""登录后管理游戏 ID、筛选日报及手动同步。"""

import logging
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints

from app.services.game_reports import GameReportLimitError

router = APIRouter(prefix="/game-reports", tags=["数据看板"])
logger = logging.getLogger(__name__)
GAME_ID_PATTERN = r"^[0-9]{1,24}$"
GameId = Annotated[str, StringConstraints(strip_whitespace=True, pattern=GAME_ID_PATTERN)]


class GameIn(BaseModel):
    game_id: GameId


def _filters(name: Annotated[str, Query(max_length=120)] = "",
             game_id: Annotated[str | None, Query(pattern=GAME_ID_PATTERN)] = None,
             date_from: date | None = None, date_to: date | None = None) -> dict:
    # 只填写一个边界时视为单日查询；不传日期才使用各游戏最新的可用日报。
    date_from, date_to = date_from or date_to, date_to or date_from
    if date_from is not None and (date_to < date_from or (date_to - date_from).days >= 31):
        raise HTTPException(422, "请选择有效的日期区间，最多查询连续 31 天。")
    return {"name": name, "game_id": game_id, "date_from": date_from, "date_to": date_to}


def _call(action, *args, **kwargs):
    try:
        result = action(*args, **kwargs)
    except GameReportLimitError as error:
        raise HTTPException(409, str(error)) from error
    except OSError as error:
        logger.exception("读写游戏日报缓存失败")
        raise HTTPException(503, "暂时无法读写日报缓存，请重试。") from error
    # 字段均由日报服务规范化，在查询线程完成 JSON 编码。
    return JSONResponse(result, headers={"Cache-Control": "private, no-store"})


@router.get("")
def reports(request: Request, filters: Annotated[dict, Depends(_filters)]):
    return _call(request.app.state.game_report_store.query, **filters)


@router.post("/games")
def register_game(game: GameIn, request: Request):
    return _call(request.app.state.game_report_store.register, game.game_id)


@router.post("/games/remove")
def remove_game(game: GameIn, request: Request):
    if request.state.user["role"] != "admin":
        raise HTTPException(403, "仅管理员可从看板移除游戏")
    return _call(request.app.state.game_report_store.remove, game.game_id)


@router.post("/refresh")
def refresh_reports(request: Request, filters: Annotated[dict, Depends(_filters)]):
    return _call(request.app.state.game_report_store.query, refresh=True, **filters)
