"""创建运行时的提交摘要、模型配置和冻结输入。恢复旧运行时不重新选择或冻结。"""

import json
from dataclasses import dataclass
from uuid import uuid4

from app.database import offline_test_mode
from app.services.workflow import execution_plan
from app.services.workflow.runs import now
from app.services.workflow.skill_routing import analysis_reason, plan_skill_selection
from app.services.workflow.submissions import describe_submission
from app.services.workflow.verification_policy import required_validations, run_only


@dataclass(frozen=True, slots=True, kw_only=True)
class RunRequest:
    """各入口在转交时显式列出所有参数，保留省略模型和明确指定模型的区别。"""

    project_id: str
    stage_id: str
    prompt: str
    skill_paths: list[str] | None
    skill_mode: str
    excluded_skill_paths: list[str] | None
    request_id: str | None
    request_scope: str
    model_provider: str | None
    model_id: str | None
    execution_mode: str
    task_route: dict | None
    runtime_only: bool
    execution: dict | None = None
    standalone_source: dict | None = None

    @property
    def standalone(self) -> bool:
        return self.execution_mode == "standalone"

    def submission(self) -> dict | None:
        """校验模式与分派是否匹配。只对原请求里参与去重的字段计算摘要。"""
        payload = {
            "project_id": self.project_id, "stage": self.stage_id, "prompt": self.prompt,
            "skill_paths": self.skill_paths or [], "skill_mode": self.skill_mode,
            "excluded_skill_paths": self.excluded_skill_paths or [],
        }
        if self.execution_mode != "standalone":
            raise ValueError("任务只在隔离工程副本执行")
        if self.execution:
            payload["execution"] = self.execution
        if self.standalone_source:
            if (not self.standalone or self.stage_id != "code" or not self.request_scope.startswith("mcp:")
                    or not self.standalone_source.get("standalone_export") or not self.request_id):
                raise ValueError("静态导出包只允许在独立 MCP 编码任务中使用")
            # 提交身份只绑定不可变输入，重新识别引擎不应改变旧请求的幂等性。
            payload["h5_export"] = {key: self.standalone_source[key] for key in
                                    ("upload_id", "sha256", "project_root", "html_encoding")}
        if self.runtime_only:
            if not self.standalone or self.stage_id != "test":
                raise ValueError("原包只读试玩仅适用于独立测试阶段")
            payload["runtime_only"] = True
        payload["execution_mode"] = self.execution_mode
        if self.task_route is not None:
            if not self.standalone or self.task_route["target"] != self.stage_id:
                raise ValueError("自然语言分派结果只能用于对应的独立阶段")
            payload["task_route"] = self.task_route
        if self.model_provider is not None or self.model_id is not None:
            payload.update(model_provider=self.model_provider, model_id=self.model_id)
        return describe_submission(self.request_id, self.request_scope, payload)


def _freeze_recovery(run: dict, project: dict, request: RunRequest) -> None:
    """恢复所用的工程能力以已校验的包元数据为准，续做保留已交付的工程结构。"""
    origin = run["source_import"].get("origin") or {}
    for key in ("unity_recovery", "three_recovery", "recovery"):
        if isinstance(origin.get(key), dict) and origin[key]:
            run[key] = origin[key]
    if run.get("three_recovery") or run.get("recovery"):
        run["reference_scope"] = (project.get("submission") or {}).get("scope") or request.request_scope
    if run.get("recovery") and not project.get("current_version"):
        from app.services.workflow.h5_base import select_base
        run.update(validation_policy="incremental-v1",
                   h5_base={"renderer": select_base(run["source_import"], request.prompt)})


def prepare_run(request: RunRequest, project: dict, *, model: dict, skills: list[dict], submission: dict | None) -> dict:
    """使用当前技能库和本次需求生成运行记录，保留本次实际生效的选择。"""
    stage_id, task_route = request.stage_id, request.task_route
    if request.standalone_source:
        if project.get("source_import") or (request.execution or {}).get("baseline_path"):
            raise ValueError("独立 H5 导出包不能覆盖已导入的工程或复用其他工程的基线")
        # 只给本轮选型、提示词和工具使用，不写回正式项目。
        project = {**project, "source_import": request.standalone_source, "knowledge_paths": []}
        if profile := project.get("production_profile"):
            # H5 ZIP 仅属于这次独立副本，不能把父项目的新建框架知识和 dist 目录带入副本。
            project["production_profile"] = {**profile, "knowledge_paths": []}
    # 运行时只消费已确认的语义结果，不再从模板或历史简报中重新推断授权范围。
    route = task_route or {}
    requirements = [item["request"] for item in (request.execution or {}).get("milestones", [])]
    skill_prompt = "\n".join([request.prompt, *requirements])
    selection = plan_skill_selection(
        project, stage_id, skill_prompt, skills, mode=request.skill_mode,
        include_paths=request.skill_paths, exclude_paths=request.excluded_skill_paths,
        task_route=route, execution_mode=request.execution_mode,
    )
    run = {
        "id": uuid4().hex, "project_id": request.project_id, "stage": stage_id, "status": "queued", "progress": 0,
        "execution_mode": request.execution_mode, "checkpoint_store": "project" if offline_test_mode() else "postgres",
        "autonomous": project.get("production_plan", {}).get("autonomous") is True,
        "prompt": request.prompt, "skill_paths": selection["selected_paths"], "skill_selection": selection,
        "model": model["model_id"], "provider": model["model_provider"],
        "created_at": now(), "updated_at": now(), "summary": "", "error": None, "events": [], "artifacts": [], "attempt": 1,
    }
    if project.get("source_import"):
        run["source_import"] = project["source_import"]
        source = run["source_import"]
        if not request.runtime_only and source.get("engine") == "static-web" and not source.get("output_dir"):
            run["package_policy"] = "h5-v1"
        if stage_id == "code":
            _freeze_recovery(run, project, request)
    if task_route is not None:
        # 上传回执由调用层按身份校验。续做只增补本次明确提供的资料，避免漏掉已有工程输入。
        references = list(dict.fromkeys([*project.get("references", []), *route.get("references", [])]))
        run.update(task_route=route, goals=route.get("goals") or [request.prompt], references=references,
                   read_only=stage_id in {"prototype", "test"} or bool(route.get("read_only")),
                   autonomous=bool(route.get("autonomous")), discover_skills=request.skill_mode == "auto",
                   auto_publish=False)
        if references and request.request_scope.startswith("mcp:"):
            run.setdefault("reference_scope", request.request_scope)
        for key in ("task_id", "image_model", "image_budget"):
            if route.get(key) is not None:
                run[key] = route[key]
    if request.runtime_only:
        run["runtime_only"] = True
    if submission:
        run["submission"] = submission
    run["upstream_decisions"] = []
    if project.get("production_profile"):
        from app.services.production_library import snapshot_knowledge
        # 运行记录独立保存配置与资料全文；目录更新、资料编辑不会改变恢复输入。
        run["production_profile"] = json.loads(json.dumps(project["production_profile"], ensure_ascii=False))
        run["knowledge_snapshot"] = snapshot_knowledge(selection["context"]["knowledge_paths"])
    execution_plan.configure(run, project, request.execution)
    if run_only(run) and (profile := run.get("production_profile")):
        from app.services.workflow.projects import _sign_profile
        # 仅改本轮的深拷贝。客户端看到的命令和入口必须与实际执行工具一致。
        profile["framework"]["required_validations"] = required_validations(run)
        if run.get("source_import"):
            profile["framework"]["preview_entry"] = ".game-agent/build/index.html"
        _sign_profile(profile)
    if selection["context"].get("include_art"):
        run["include_art"] = True
    # 冻结批量分析的用途和允许读取的参考包。后续改简报、换模型或恢复旧图不会扩大读取范围。
    if reason := analysis_reason(run, skill_prompt, project):
        from app.services.workflow import interpreter

        if interpreter.available():
            run["interpreter_reason"] = reason
            owner_scope = (project.get("submission") or {}).get("scope") or request.request_scope
            run["interpreter_archives"] = interpreter.allowed_archives(
                run.get("references", project.get("references", [])), owner_scope)
    return run
