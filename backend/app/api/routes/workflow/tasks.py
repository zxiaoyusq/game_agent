"""网页和 MCP 共用同一个任务队列与版本管理。"""

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from app.models.game_task import GameTask
from app.services.workflow.task_intake import cancel_submission, task_view

from .errors import workflow_errors

router = APIRouter()


def _scope(request: Request) -> str:
    return "web:" + str(request.state.user["username"])


@router.post("/tasks", status_code=202)
async def submit_task(body: GameTask, request: Request):
    with workflow_errors():
        try:
            return await request.app.state.task_intake.submit(body, _scope(request))
        except PermissionError as error:
            raise HTTPException(403, "无权提交该任务") from error


@router.get("/tasks/{task_id}")
def get_task(task_id: str, request: Request):
    with workflow_errors():
        try:
            return JSONResponse(task_view(task_id, _scope(request)), headers={"Cache-Control": "private, no-store"})
        except PermissionError as error:
            raise HTTPException(404, "任务不存在或无权访问") from error


@router.post("/tasks/{task_id}/cancel")
def cancel_preparation(task_id: str, request: Request):
    with workflow_errors():
        try:
            return cancel_submission(task_id, _scope(request))
        except PermissionError as error:
            raise HTTPException(404, "任务不存在或无权访问") from error
