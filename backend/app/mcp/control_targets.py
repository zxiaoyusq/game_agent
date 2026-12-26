"""MCP 生命周期操作的输入。目标由状态查询签发，调用方可把整个对象原样回传。"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.mcp.auth import Identifier

Attempt = Annotated[int, Field(ge=1, strict=True)]


class RunTarget(BaseModel, extra="forbid"):
    """单次独立任务或手动阶段，attempt 取自当时看到的运行。"""

    kind: Literal["run"]
    run_id: Identifier
    attempt: Attempt


class SubmissionTarget(BaseModel, extra="forbid"):
    """派发前的控制目标与运行轮次不能混用。"""

    kind: Literal["task"]
    task_id: Identifier


ControlTarget = Annotated[RunTarget | SubmissionTarget, Field(discriminator="kind")]
