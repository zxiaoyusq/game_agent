"""网页工作流的请求字段。创建使用默认模型，恢复时仅覆盖明确指定的字段。"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.services.workflow.model_runtime import DEFAULT_MODEL
from app.services.workflow.execution_plan import ExecutionOptions
from app.services.workflow.project_imports import ProjectImport
from app.services.workflow.templates import ProductionPlan

ModelProvider = Literal["api-key", "codex-login"]
ModelId = Annotated[str, Field(min_length=1, max_length=120)]
RequestId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.:-]{1,128}$")]
SkillPaths = Annotated[list[str], Field(max_length=50)]


class ProjectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    brief: str | dict = ""
    workspace: str | None = None
    references: list[str] = Field(default_factory=list)
    genre_id: str = "general"
    framework_id: str = "cocos-web"
    knowledge_paths: list[str] = Field(default_factory=list)
    model_provider: ModelProvider = "api-key"
    model_id: ModelId = DEFAULT_MODEL
    request_id: RequestId | None = None
    production_plan: ProductionPlan | None = None
    start_immediately: bool = False
    source_import: ProjectImport | None = None
    source_url: str | None = Field(default=None, min_length=1, max_length=2048,
                                   description="本次要导入的原游戏 HTTPS 链接，按团队登记版本创建工程")


class RunModelSelection(BaseModel, extra="forbid"):
    """可选模型覆盖；恢复时缺省字段继承当前运行的实际选择。"""
    model_provider: ModelProvider | None = None
    model_id: ModelId | None = None


class RunRequest(RunModelSelection, extra="ignore"):
    stage: str
    execution: ExecutionOptions | None = None
    execution_mode: Literal["workflow", "standalone"] = "workflow"
    prompt: str = ""
    skill_paths: SkillPaths = Field(default_factory=list)
    skill_mode: Literal["auto", "manual"] = "auto"
    excluded_skill_paths: SkillPaths = Field(default_factory=list)
    request_id: RequestId | None = None


class ConfirmRequest(BaseModel):
    note: str = ""


class HumanAnswersRequest(BaseModel):
    answers: dict[str, str] = Field(min_length=1, max_length=20)


class PublishRequest(BaseModel):
    slug: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")


class SkillRevisionRequest(BaseModel):
    path: str
    reason: str
    run_id: str


class SkillSourceSyncRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=2000)
    expected_digest: str = Field(pattern=r"^[0-9a-f]{64}$")
