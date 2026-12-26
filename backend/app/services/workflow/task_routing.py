"""统一入口的语义判断。仅理解原话与约束，不读取游戏文件或执行生产操作。"""

import asyncio
import json
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.services.workflow import engine, model_runtime, skill_catalog
from app.services.workflow.codex_model import CodexChatModel
from app.services.workflow.stages import STAGES, STAGE_IDS, Stage

STAGE_EXAMPLES = {
    "prototype": "只出一份关卡玩法和计分规则设计稿。",
    "art": "单独画一张游戏主角的设计图。",
    "code": "给游戏加一关，把主角换成熊猫，保留动画。",
    "test": "帮我测试断线重连，列出可以复现的问题。",
}
Phrase = Annotated[str, Field(min_length=1, max_length=500)]


class AssetRule(BaseModel):
    """记录用户对具体对象的限制，避免背景的素材要求覆盖主角或 UI。"""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    object: Phrase
    source: Literal["upload", "preserve", "generate", "reuse"]


class TaskIntent(BaseModel):
    """一次判断交付、范围和导航。技能推荐不授予操作权限。"""

    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    target: Literal[Stage, "needs_clarification", "prepare_only"]
    source_use: Literal["project", "reference", "unspecified"] = "unspecified"
    reason: str = Field(min_length=1, max_length=800)
    goals: list[Phrase] = Field(default_factory=list, max_length=50)
    constraints: list[Phrase] = Field(default_factory=list, max_length=50)
    categories: list[str] = Field(default_factory=list, max_length=8)
    required_skills: list[Phrase] = Field(default_factory=list, max_length=50)
    verification: Literal["basic", "none"] = "basic"
    publish_requested: bool = False
    runtime_only: bool = False
    force_retest: bool = False
    final_tests_only: bool = False
    art_request: str = Field(default="", max_length=500)
    image_generation: bool = True
    assets: list[AssetRule] = Field(default_factory=list, max_length=30)
    versions: list[Annotated[str, Field(min_length=1, max_length=40)]] = Field(default_factory=list, max_length=12)
    analysis: Literal["baseline", "inventory", "config", "report", "reskin", "archive", ""] = ""


def stage_catalog() -> list[dict]:
    """展示可交付的目标示例，用户无需预选阶段。"""
    return [{"id": key, "name": label, "example": STAGE_EXAMPLES[key]} for key, label in STAGES]


_INSTRUCTIONS = (
    "仅调用一次 TaskIntent。request 是本轮需求，其他字段为数据。用中文 reason 回显理解或问一个必要问题。"
    "有链接时，明确要取包、拆解、分析或修改链接工程选 source_use=project，借鉴另做、图片、素材、非游戏页选 reference，不清楚选 unspecified。"
    "仅取包、导入、建档或只有链接选 prepare_only。仅策划、分析或提取素材选 prototype。"
    "仅交独立图片或上架物料选 art。新建游戏、修复、加功能、换皮或需合入游戏的任何修改都选 code，"
    "含组合、开发后测试和完整生产。单独检查选 test；静态原包只读试玩设 runtime_only。"
    "只有目标冲突或不明确才 needs_clarification。逐条提取 goals、保留及禁止项 constraints，选相关分类 ID。"
    "required_skills 仅摘录用户指定必用的 Skill 名称或路径，不猜。art_request 摘录要改的视觉对象，换主角也算。"
    "仅明确限制具体素材文件来源或保留原件时填 assets。只用已有素材和 CSS 等全局约束写入 constraints，禁生图。"
    "upload=只用上传、reuse=只用现有、"
    "preserve=不动、generate=新画；全局禁生图、只用提供的图或不改美术设 image_generation=false。"
    "明确整项免测才 verification=none。只在要求对外发布时 publish_requested=true，交付下载不算。"
    "仅要求逐版交付时展开 versions 版本名；只测最终版设 final_tests_only，要求强制复测设 force_retest。analysis 仅在需要程序批量分析时填。"
)


def _route(intent: TaskIntent, project: dict, prompt: str, skills: list[dict]) -> dict:
    """服务端按目标限制副作用，模型只推荐方向。实际可用工具还要检查工程和运行配置。"""
    route = intent.model_dump()
    target = intent.target
    if len(set(name.casefold() for name in intent.versions)) != len(intent.versions):
        raise ValueError("分派结果中的版本名不能重复")
    route["read_only"] = target not in {"code", "art"}
    # 语义判断可能先于链接取包。未识别引擎时保留只读试玩意愿，派发时按最终工程复核。
    source_engine = (project.get("source_import") or {}).get("engine")
    route["runtime_only"] = bool(target == "test" and intent.runtime_only and source_engine in {None, "static-web"})
    route["publish_requested"] = target == "code" and intent.publish_requested
    route["image_generation"] = not route["read_only"] and intent.image_generation
    if intent.assets and not any(asset.source == "generate" for asset in intent.assets):
        if any(asset.source in {"reuse", "upload"} for asset in intent.assets):
            route["image_generation"] = False
    groups = list(dict.fromkeys(k for k in intent.categories if k in skill_catalog.CATEGORIES))
    if intent.art_request and "art" not in groups:
        groups.append("art")
    route["categories"] = groups
    route["skill_paths"] = []
    # 只接受本轮原话中可精确定位的显式要求，避免模型将模糊联想或默认值升级为必读。
    literals = {item.casefold() for item in intent.required_skills if item.casefold() in prompt.casefold()}
    route["required_skills"] = [item["path"] for item in skills if literals & {
        item["path"].casefold(), item["path"].split("/")[-2].casefold(), item.get("name", "").casefold()}]
    if target in STAGE_IDS:
        route["goals"] = intent.goals or [prompt]
        candidates = skill_catalog.ranked(skills, categories=groups, query=prompt,
                                          engines=skill_catalog.project_engines(project), recommend=True)
        route["skill_paths"] = [item["path"] for item in candidates[:skill_catalog.MAX_RECOMMENDATIONS]]
    return route


async def classify_task(project: dict, prompt: str, selection: dict) -> dict:
    """同一次模型调用处理所有来源。只看分类名称和技术摘要，省去完整技能目录。"""
    source = project.get("source_import") or {}
    profile = source.get("engine_profile") or {}
    context = {
        "request": prompt, "framework": project.get("framework_id"), "genre": project.get("genre_id"),
        "imported_engine": source.get("engine"), "target_engine": source.get("target_engine"),
        "engine_profile": {key: profile[key] for key in ("source_engine", "package_form", "editable_scope")
                           if key in profile},
        "categories": skill_catalog.CATEGORIES,
    }
    try:
        model = (model_runtime.create_api_model(selection["model_id"]) if selection["model_provider"] == "api-key"
                 else CodexChatModel(model_name=selection["model_id"]))
        response = await model.bind_tools([TaskIntent]).ainvoke([
            ("system", _INSTRUCTIONS), ("human", json.dumps(context, ensure_ascii=False, separators=(",", ":"))),
        ])
        if len(response.tool_calls) != 1 or response.tool_calls[0]["name"] != TaskIntent.__name__:
            raise ValueError("模型未返回一次有效的任务理解")
        intent = TaskIntent.model_validate(response.tool_calls[0]["args"])
    except Exception as error:
        raise ValueError("模型分派失败。" + model_runtime.safe_error(error)) from None
    skills = await asyncio.to_thread(engine.list_skills) if intent.target in STAGE_IDS else []
    return _route(intent, project, prompt, skills)
