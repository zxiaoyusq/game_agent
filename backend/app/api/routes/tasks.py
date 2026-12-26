"""任务查询 REST 入口，网页和远程提交复用同一份持久状态。"""

from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response
from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from app.services.workflow import h5_prepare
from app.services.workflow.task_query import TaskIdConflict, query_task, resolved_h5_task

router = APIRouter(prefix="/tasks", tags=["任务查询"])
TaskId = Annotated[str, Path(pattern=r"^[A-Za-z0-9_.:-]{1,128}$", description="提交回执返回的任务标识")]
ProjectId = Annotated[str | None, Query(pattern=r"^[a-z0-9_-]{1,128}$")]
TaskKind = Literal["run", "pipeline", "image", "writeback", "source", "routing", "h5"]
NO_STORE = {"Cache-Control": "private, no-store"}


class H5Link(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    url: str = Field(min_length=1, max_length=2048, validation_alias=AliasChoices("url", "source_url"))


def _scope(request: Request) -> str:
    """网页账号和远程客户端的准备记录各自隔离。"""
    client = getattr(request.state, "task_mcp_client", None)
    if client:
        return f"mcp:{client.client_id}"
    if user := getattr(request.state, "user", None):
        return f"web:{user['username']}"
    raise HTTPException(401, "请先登录或提供有效的 Bearer 令牌", headers=NO_STORE)


@router.post("/prepare", summary="按 H5 链接查询已有任务，或预检新游戏并登记为准备生成")
def prepare_h5(body: H5Link, request: Request, response: Response) -> dict:
    """已有游戏返回真实任务状态，只有新游戏需要通过浏览器预检。"""
    response.headers.update(NO_STORE)
    client = getattr(request.state, "task_mcp_client", None)
    if client and not client.can_create_projects:
        raise HTTPException(403, "当前令牌没有创建任务权限", headers=NO_STORE)
    allowed = client.project_ids if client else ("*",)
    try:
        record = h5_prepare.prepare(body.url, _scope(request), allowed)
    except ValueError as error:
        raise HTTPException(422, str(error), headers=NO_STORE) from None
    except OSError:
        raise HTTPException(503, "链接检测或任务存储暂不可用，请稍后重试", headers=NO_STORE) from None
    if not (task_id := record.get("resolved_task_id")):
        return record
    # 已有任务也只返回简要回执，事件和产物由调用方按需从 status_url 读取。
    try:
        result = resolved_h5_task(record, allowed, None, limit=1, after_event=None)
    except (FileNotFoundError, PermissionError):
        raise HTTPException(404, "任务不存在或无权访问", headers=NO_STORE) from None
    except (OSError, ValueError):
        raise HTTPException(503, "任务状态暂不可读，请稍后重试", headers=NO_STORE) from None
    fields = ("source_url", "status_url", "kind", "status", "status_label", "progress",
              "project_id", "pipeline_id", "run_id", "created_at", "updated_at")
    return {"task_id": task_id, **{key: result.get(key) for key in fields}}


@router.get("/{task_id}", summary="按提交标识查询任务状态和最新输出",
            responses={401: {"description": "需要有效的登录会话或 Bearer"},
                       404: {"description": "任务不存在或当前身份无权访问"}})
def task_status(
    task_id: TaskId, request: Request, response: Response,
    kind: Annotated[TaskKind | None, Query(description="等待取包和分派阶段使用 source 或 routing 查询 request_id")] = None,
    project_id: ProjectId = None,
    limit: Annotated[int, Query(ge=1, le=50, description="每次返回的事件和产物各自的上限")] = 20,
    after_event: Annotated[int | None, Query(ge=0, description="当前运行的事件游标，省略时返回最近事件")] = None,
) -> dict:
    """读取当前持久状态。轮询不会重复执行，失败和等待输入照常返回最新快照。"""
    response.headers.update(NO_STORE)
    client = getattr(request.state, "task_mcp_client", None)
    scope = _scope(request)
    try:
        if task_id.startswith("task-") and len(task_id) == 69 and kind is None:
            from app.services.workflow.task_intake import task_view
            view = task_view(task_id, scope, client.project_ids if client else ("*",),
                             download_base=request.app.state.task_mcp_url if client else None)
            if project_id and view.get("project_id") != project_id:
                raise PermissionError
            return view
        result = query_task(
            task_id, kind=kind, allowed=client.project_ids if client else ("*",), scope=scope,
            download_base=request.app.state.task_mcp_url if client else None,
            image_jobs=request.app.state.task_image_jobs if client else None,
            image_owner=client.client_id if client else None, can_create_projects=bool(client and client.can_create_projects),
            project_id=project_id, limit=limit, after_event=after_event,
        )
    except (FileNotFoundError, PermissionError):
        # 未授权和不存在使用同一个结果，不能凭 ID 检测其他客户端的任务。
        raise HTTPException(404, "任务不存在或无权访问", headers=NO_STORE) from None
    except TaskIdConflict as error:
        raise HTTPException(409, str(error), headers=NO_STORE) from None
    except (OSError, ValueError):
        raise HTTPException(503, "任务状态暂不可读，请稍后重试", headers=NO_STORE) from None
    return {"task_id": task_id, **result}
