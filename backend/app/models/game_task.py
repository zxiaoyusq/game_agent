"""网页与 MCP 共用的任务提交契约。送入执行器前仍需核对身份、文件和模型。"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.workflow import ModelId, ModelProvider, RequestId, SkillPaths
from app.services.workflow.execution_plan import ExecutionOptions
from app.services.workflow.project_imports import H5Export, ProjectImport
from app.services.workflow.stages import Stage

RecordId = Annotated[str, Field(pattern=r"^[a-z0-9_-]{1,128}$")]


class GameTask(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    request_id: RequestId
    prompt: str = Field(max_length=20000)
    project_id: RecordId | None = None
    base_run_id: RecordId | None = None
    name: str | None = Field(default=None, max_length=120)
    brief: str | dict = ""
    workspace: str | None = None
    genre_id: str = "general"
    framework_id: str = "native-web"
    knowledge_paths: list[str] = Field(default_factory=list, max_length=100)
    references: list[str] = Field(default_factory=list, max_length=100)
    source_import: ProjectImport | None = None
    h5_export: H5Export | None = None
    source_url: str | None = Field(default=None, min_length=1, max_length=2048)
    prepare_only: bool = False
    model_provider: ModelProvider | None = None
    model_id: ModelId | None = None
    image_model: ModelId | None = None
    image_budget: int = Field(default=20, ge=0, le=1000, strict=True)
    autonomous: bool = False
    stage: Stage | None = None
    skill_paths: SkillPaths = Field(default_factory=list)
    skill_mode: Literal["auto", "manual"] = "auto"
    excluded_skill_paths: SkillPaths = Field(default_factory=list)
    execution: ExecutionOptions | None = None

    @model_validator(mode="after")
    def check_inputs(self):
        if sum(bool(v) for v in (self.project_id, self.source_url, self.source_import, self.workspace)) > 1:
            raise ValueError("已有项目、工程 ZIP、游戏链接、本地工作区只能选一个作为开发起点")
        if self.h5_export and (not self.project_id or self.base_run_id or self.prepare_only or self.stage not in (None, "code")):
            raise ValueError("h5_export 用于给空项目补入静态 H5 工程，不能同时选择其他版本")
        if self.base_run_id and not self.project_id:
            raise ValueError("续做指定版本时需要同时提供所属 project_id")
        if not self.prompt and not self.prepare_only:
            raise ValueError("请填写本次任务目标；仅取包或建档可传 prepare_only=true")
        if self.prepare_only and (self.stage or self.execution or self.base_run_id):
            raise ValueError("仅准备工程不能指定执行阶段、版本或验证要求")
        if set(self.skill_paths) & set(self.excluded_skill_paths):
            raise ValueError("同一技能不可同时指定与排除")
        return self
