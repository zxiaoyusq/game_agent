"""运行环境、模板、品类和技能目录。同步的目录操作由 FastAPI 在线程池执行。"""

from fastapi import APIRouter

from app.models.workflow import ModelProvider, SkillRevisionRequest, SkillSourceSyncRequest
from app.services.workflow import engine, pipeline
from app.services.workflow.model_runtime import DEFAULT_MODEL, inspect_runtime
from app.services.workflow.templates import WorkflowTemplate, list_templates

from .errors import invoke

router = APIRouter()


@router.get("/runtime")
async def runtime(provider: ModelProvider = "api-key", model_id: str = DEFAULT_MODEL):
    try:
        return await inspect_runtime(provider, model_id)
    except (OSError, RuntimeError, TimeoutError, ValueError) as error:
        return {"provider": provider, "model": model_id, "framework": "deepagents", "available": False,
                "configured": False, "connection_checked": False, "error": str(error), "models": []}


@router.get("/skills")
def skills():
    return engine.list_skills()


@router.get("/templates")
def templates():
    return invoke(list_templates)


@router.post("/templates/validate")
def validate_template(body: WorkflowTemplate):
    """导入只校验输入，不创建项目、启动模型或接受模板中的工作区/凭据。"""
    value = body.model_dump()
    value["production_plan"] = invoke(pipeline.validate_plan, value["production_plan"])
    value["references"] = [invoke(engine.normalize_reference, path) for path in value["references"]]
    invoke(engine.model_runtime.validate_selection, body.model_provider, body.model_id)
    from app.services.production_library import resolve_profile
    invoke(resolve_profile, body.genre_id, body.framework_id)
    return value


@router.get("/skills/source-sync")
def skill_source_sync_plan():
    """只读比较工程与公司技能来源，不在页面查询时补导或覆盖资料。"""
    from app.services.skill_library import plan_company_skill_sync
    return invoke(plan_company_skill_sync)


@router.post("/skills/source-sync")
def skill_source_sync_apply(body: SkillSourceSyncRequest):
    """显式同步当前计划，旧正文先备份；计划过期时要求重新查看差异。"""
    from app.services.skill_library import apply_company_skill_sync
    return invoke(apply_company_skill_sync, body.reason, body.expected_digest)


@router.get("/catalog")
def catalog():
    """品类、技术框架及可选资料索引，创建项目后由运行冻结实际输入。"""
    from app.services.production_library import get_catalog
    return invoke(get_catalog)


@router.post("/skills/publish")
def publish_skill(body: SkillRevisionRequest):
    """本次明确指定的技能修订发布，完整记录关联运行与版本证据。"""
    from app.services.skill_library import sync_skill_revision
    invoke(engine.load, "runs", body.run_id)
    revision = invoke(sync_skill_revision, body.path, body.reason, body.run_id)
    engine.event(body.run_id, "skill_published", "已发布并归档指定 Skill 修订", revision)
    return revision
