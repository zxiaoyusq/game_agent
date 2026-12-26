"""统一任务入口。上传、只读查询和明确授权的发布维持独立契约。"""

import asyncio
from typing import Annotated, Literal

from fastmcp import FastMCP
from pydantic import Field

from app.mcp.auth import Identifier
from app.mcp.tool_contracts import READ_ONLY, WRITE, CurrentClient, ModelId, ModelProvider, RequestId, business_errors
from app.models.game_task import GameTask
from app.models.workflow import SkillPaths
from app.services.workflow.execution_plan import ExecutionOptions
from app.services.workflow.project_imports import H5Export, ProjectImport
from app.services.workflow.stages import Stage
from app.services.workflow.task_intake import TaskIntake, task_view


def register_task_entry(server: FastMCP, current_client: CurrentClient, *, intake: TaskIntake, public_url: str):
    @server.tool(annotations=WRITE)
    async def submit_task(
        request_id: RequestId,
        prompt: Annotated[str, Field(max_length=20000, description="用户本次原话，保留范围与禁令，不添加模板或模型默认限制")],
        project_id: Identifier | None = None,
        name: Annotated[str, Field(max_length=120)] | None = None,
        source_url: Annotated[str, Field(max_length=2048)] | None = None,
        source_import: ProjectImport | None = None,
        h5_export: H5Export | None = None,
        references: Annotated[list[str], Field(max_length=100)] | None = None,
        prepare_only: bool = False,
        base_run_id: Identifier | None = None,
        model_provider: ModelProvider | None = None,
        model_id: ModelId | None = None,
        image_model: ModelId | None = None,
        image_budget: Annotated[int, Field(ge=0, le=1000, strict=True)] = 20,
        autonomous: bool = False,
        stage: Stage | None = None,
        skill_paths: SkillPaths | None = None,
        excluded_skill_paths: SkillPaths | None = None,
        skill_mode: Literal["auto", "manual"] = "auto",
        genre_id: str = "general",
        framework_id: str = "native-web",
        knowledge_paths: Annotated[list[str], Field(max_length=100)] | None = None,
        execution: ExecutionOptions | None = None,
    ) -> dict:
        """所有游戏制作、迭代、策划、美术、测试都用此入口。只需 request_id 和原话 prompt。新游戏可传 name；续做传 project_id；操作新链接传 source_url；明确基于工程 ZIP 开发时传 source_import；资料传 references。取包或建档不制作加 prepare_only=true。组合需求一次提交，通常省略 stage。返回 task_id，用 get_task 查询。默认不发布。断线或补件后原参重试。"""
        client = current_client()
        with business_errors():
            body = GameTask(
                request_id=request_id, prompt=prompt, project_id=project_id, name=name, source_import=source_import, h5_export=h5_export,
                source_url=source_url, references=references or [], prepare_only=prepare_only, base_run_id=base_run_id,
                model_provider=model_provider, model_id=model_id, image_model=image_model, image_budget=image_budget,
                autonomous=autonomous, stage=stage, skill_paths=skill_paths or [], skill_mode=skill_mode,
                excluded_skill_paths=excluded_skill_paths or [], genre_id=genre_id, framework_id=framework_id,
                knowledge_paths=knowledge_paths or [], execution=execution,
            )
            return await intake.submit(body, "mcp:" + client.client_id, client.project_ids, client.can_create_projects)

    @server.tool(annotations=READ_ONLY)
    async def get_task(task_id: Identifier) -> dict:
        """使用 submit_task 返回的 task_id 只读查询理解、补件、当前运行与交付状态。取得 run_id 后用 get_run 查看事件、待答问题和产物。"""
        client = current_client()
        with business_errors():
            return await asyncio.to_thread(task_view, task_id, "mcp:" + client.client_id, client.project_ids,
                                           download_base=public_url)
