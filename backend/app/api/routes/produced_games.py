"""产出游戏目录与运行资源接口。"""

import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from app.api.game_files import game_file_response, require_preview_ticket
from app.services import produced_game_deletion, produced_games

router = APIRouter(prefix="/produced-games", tags=["产出游戏"])
logger = logging.getLogger(__name__)


def _read(function, *args):
    """目录和资源错误保持明确状态，前端可以提示并重新选择。"""
    try:
        return function(*args)
    except FileNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


@router.get("")
def games():
    return _read(produced_games.list_games)


@router.delete("/{identifier}")
def delete_game(identifier: str):
    """永久删除对应工程、发布版本和关联生成内容。"""
    try:
        return produced_game_deletion.delete_game(identifier)
    except produced_game_deletion.GameDeletionConflict as error:
        raise HTTPException(409, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except OSError as error:
        logger.exception("游戏及产出清理失败，游戏标识为 %s", identifier)
        raise HTTPException(503, "删除未完成，请重试。") from error


@router.get("/{identifier}/cover")
def cover(identifier: str):
    return FileResponse(_read(produced_games.cover_file, identifier), headers={"X-Content-Type-Options": "nosniff"})


@router.head("/{identifier}/play/{file_path:path}", include_in_schema=False)
@router.get("/{identifier}/play/{file_path:path}")
@router.head("/{identifier}/sandbox/{ticket}/{file_path:path}", include_in_schema=False)
@router.get("/{identifier}/sandbox/{ticket}/{file_path:path}", include_in_schema=False)
def play(identifier: str, file_path: str, request: Request):
    # 只从沙箱路径接收票据，游戏自己的查询参数原样传递。
    ticket = request.path_params.get("ticket")
    if ticket is not None:
        require_preview_ticket(request, "game", identifier, ticket)
    elif file_path == "index.html":
        file_path = _read(produced_games.play_entry, identifier)
    path = _read(produced_games.game_file, identifier, file_path)
    return game_file_response(request, produced_games.ROOT, path, scope="game", identifier=identifier,
                              relative=file_path, ticketed=ticket is not None)
