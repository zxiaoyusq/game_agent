"""网页工作流的请求字段。创建使用默认模型，恢复时仅覆盖明确指定的字段。"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field


ModelProvider = Literal["api-key", "codex-login"]
ModelId = Annotated[str, Field(min_length=1, max_length=120)]
RequestId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.:-]{1,128}$")]
SkillPaths = Annotated[list[str], Field(max_length=50)]


class RunModelSelection(BaseModel, extra="forbid"):
    """可选模型覆盖；恢复时缺省字段继承当前运行的实际选择。"""
    model_provider: ModelProvider | None = None
    model_id: ModelId | None = None


class HumanAnswersRequest(BaseModel):
    answers: dict[str, str] = Field(min_length=1, max_length=20)


class PublishRequest(BaseModel):
    run_id: str = Field(pattern=r"^[a-z0-9_-]{1,128}$")
    slug: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")


class SkillRevisionRequest(BaseModel):
    path: str
    reason: str
    run_id: str


class SkillSourceSyncRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=2000)
    expected_digest: str = Field(pattern=r"^[0-9a-f]{64}$")
