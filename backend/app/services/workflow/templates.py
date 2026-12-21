"""可导入的生产模板：只保存需求与配置，不包含密钥、工作区或执行状态。"""

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

from app.config import DEFAULT_WORKFLOW_MODEL
from app.services.workflow.execution_plan import ExecutionOptions
from app.services.workflow.stages import STAGE_IDS, Stage


class StagePlan(BaseModel):
    """每阶段的预置输入，创建时一次保存，执行时仍冻结实际 Skill 正文。"""

    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=1, max_length=6000)
    skill_mode: Literal["auto", "manual"] = "auto"
    skill_paths: list[str] = Field(default_factory=list, max_length=50)


class ProductionPlan(BaseModel):
    """用户确认前的完整执行计划；发布权限随计划一起明确保存。"""

    model_config = ConfigDict(extra="forbid")
    template_id: str = Field(default="custom", max_length=120)
    art_requirements: str = Field(default="", max_length=12000)
    # 自动模式不保存型号，执行时读取工厂当前图片网关的可用列表。
    image_model: str | None = Field(default=None, min_length=1, max_length=120)
    stages: dict[Stage, StagePlan]
    # 自主决策须由用户明确开启；旧项目和旧模板继续采用人工补充。
    autonomous: StrictBool = False
    auto_publish: bool = True
    publish_slug: str = Field(default="", pattern=r"^(?:[a-z0-9][a-z0-9-]{1,62}[a-z0-9])?$")
    execution: ExecutionOptions | None = None
    standalone_code: StrictBool | None = None

    @model_validator(mode="after")
    def complete_stages(self):
        if set(self.stages) != set(STAGE_IDS):
            raise ValueError("模板必须包含原型、美术、代码、测试四阶段配置")
        if self.standalone_code and self.auto_publish:
            raise ValueError("独立编码只交付副本，请关闭自动发布")
        if self.standalone_code and self.execution and self.execution.baseline_mode in {"minimal", "full"}:
            raise ValueError("独立编码没有原型复测阶段，请选择自动或复用基线清单")
        if not self.standalone_code and self.execution and self.execution.verification in {"basic", "none"}:
            raise ValueError("正式流程必须完整验收，减少最终验证请选独立编码副本")
        return self


class WorkflowTemplate(BaseModel):
    """版本化 JSON 交换格式；严格拒绝运行命令、密钥等额外字段。"""

    model_config = ConfigDict(extra="forbid")
    schema_version: Literal[1] = 1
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
        if set(self.brief) - allowed or any(len(value) > 12000 for value in self.brief.values()):
            raise ValueError("简报包含未知字段或单项内容超过 12000 字")
        return self


def list_templates() -> list[dict]:
    """模板随工程版本发布，读取时校验，不依赖浏览器写死的重复提示词。"""
    directory = Path(__file__).resolve().parents[4] / "resources" / "workflow-templates"
    return [WorkflowTemplate.model_validate(json.loads(path.read_text(encoding="utf-8"))).model_dump(exclude_none=True)
            for path in sorted(directory.glob("*.json"))]


def linked_remake_plan() -> dict:
    """沿用已有工程模板，链接改版的交付是测试后的工程包，阶段决策交给已授权流水线。"""
    template = next(item for item in list_templates() if item["id"] == "existing-game-project")
    plan = template["production_plan"]
    plan.update(autonomous=True, auto_publish=False, publish_slug="")
    steps = plan["stages"]
    steps["prototype"]["prompt"] += " 用真实玩家输入试玩原版，记录初始状态、操作和结果，确定需要调整的玩法或运行入口。"
    steps["art"]["prompt"] += " 把本次主题换皮实际应用到游戏画面；使用可加载的素材或渲染代码并保留前后对照证据。"
    steps["code"]["prompt"] += " 只实施原需求中的玩法、关卡或重构任务，保留入口和实际操控步骤供测试复验。"
    steps["test"]["prompt"] += " 实际进入改版游戏并试玩，核对皮肤、需求变更和应保留的行为，交付修改版工程 ZIP、测试记录与截图。"
    return plan


def recovery_plan() -> dict:
    """宿主依赖的运行包单独保留，在同版恢复工程中完成美术、运行适配与验收。"""
    plan = ProductionPlan(
        template_id="recovered-game-project", autonomous=True, auto_publish=False,
        art_requirements="换皮覆盖局内主要对象与界面，仅改功能时沿用原图。",
        stages={
            "prototype": StagePlan(prompt="核对同版代码、美术、玩法和关卡，梳理原版动画、特效及教学流程与验收条件。"),
            "art": StagePlan(prompt="核对图集、动画和教学引用，按要求交付局内素材与映射。"),
            "code": StagePlan(prompt="完成场景映射，接入原规则、配置和局内表现，按需求改动并验证受影响功能。"),
            "test": StagePlan(prompt="独立简测最终构建，复验已知问题和重点表现，明确限制，关键缺失退回开发。"),
        },
    )
    return plan.model_dump(exclude_none=True)
