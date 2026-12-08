"""MCP 生命周期操作的输入。目标由状态查询签发，调用方可把整个对象原样回传。"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

from app.mcp.auth import Identifier

Attempt = Annotated[int, Field(ge=1, strict=True)]


class RunTarget(BaseModel, extra="forbid"):
    """单次独立任务或手动阶段，attempt 取自当时看到的运行。"""

    kind: Literal["run"]
    run_id: Identifier
    attempt: Attempt


class PipelineTarget(BaseModel, extra="forbid"):
    """整个已授权计划；从阶段查询取得的目标还绑定当时的步骤和运行轮次。"""

    kind: Literal["pipeline"]
    project_id: Identifier
    pipeline_id: Identifier
    attempt: Attempt
    run_id: Identifier | None = None
    run_attempt: Attempt | None = None

    @model_validator(mode="after")
    def check_run_binding(self):
        if (self.run_id is None) != (self.run_attempt is None):
            raise ValueError("流水线步骤的 run_id 和 run_attempt 须一起提供")
        return self


ControlTarget = Annotated[RunTarget | PipelineTarget, Field(discriminator="kind")]
