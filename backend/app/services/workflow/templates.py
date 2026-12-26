"""可导入的生产模板：只保存需求与配置，不包含密钥、工作区或执行状态。"""

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

from app.config import DEFAULT_WORKFLOW_MODEL
from app.services.workflow.execution_plan import ExecutionOptions


class ProductionPlan(BaseModel):
    """只描述本次目标和用户选择。模板不会触发自动发布或指定执行顺序。"""

    model_config = ConfigDict(extra="forbid")
    template_id: str = Field(default="custom", max_length=120)
    prompt: str = Field(default="", max_length=6000)
    art_requirements: str = Field(default="", max_length=12000)
    image_model: str | None = Field(default=None, min_length=1, max_length=120)
    image_budget: int | None = Field(default=None, ge=0, le=1000, strict=True)
    autonomous: StrictBool = False
    execution: ExecutionOptions | None = None
    skill_mode: Literal["auto", "manual"] = "auto"
    skill_paths: list[str] = Field(default_factory=list, max_length=50)
    excluded_skill_paths: list[str] = Field(default_factory=list, max_length=50)

    def validate_skills(self, skills: list[dict]) -> None:
        """导入时反馈已失效的技能，自动推荐仍取决于本次工程。"""
        selected = set(self.skill_paths)
        excluded = set(self.excluded_skill_paths)
        if selected & excluded:
            raise ValueError("同一 Skill 不能同时指定和排除")
        missing = (selected | excluded) - {item["path"] for item in skills}
        if missing:
            raise ValueError("模板中的 Skill 不存在：" + "、".join(sorted(missing)))


class WorkflowTemplate(BaseModel):
    """版本化 JSON 交换格式；严格拒绝运行命令、密钥等额外字段。"""

    model_config = ConfigDict(extra="forbid")
    schema_version: Literal[2] = 2
    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    brief: dict[str, str]
    genre_id: str = "general"
    framework_id: str = "canvas-web"
    model_provider: Literal["api-key", "codex-login"] = "api-key"
    model_id: str = DEFAULT_WORKFLOW_MODEL
    references: list[str] = Field(default_factory=list, max_length=100)
    knowledge_paths: list[str] = Field(default_factory=list, max_length=100)
    production_plan: ProductionPlan

    @model_validator(mode="after")
    def limit_brief(self):
        allowed = {"name", "genre", "platform", "engine", "audience", "cycle", "idea", "scope"}
        if set(self.brief) - allowed or any(len(value) > (20000 if key == "idea" else 12000)
                                           for key, value in self.brief.items()):
            raise ValueError("简报包含未知字段或内容过长。核心想法最多 20000 字，其他单项最多 12000 字")
        return self


def list_templates() -> list[dict]:
    """模板随工程版本发布，读取时校验，不依赖浏览器写死的重复提示词。"""
    directory = Path(__file__).resolve().parents[4] / "resources" / "workflow-templates"
    return [WorkflowTemplate.model_validate(json.loads(path.read_text(encoding="utf-8"))).model_dump(exclude_none=True)
            for path in sorted(directory.glob("*.json"))]
