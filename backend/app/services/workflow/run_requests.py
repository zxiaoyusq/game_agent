"""创建运行时的提交摘要、模型配置和冻结输入。恢复旧运行时不重新选择或冻结。"""

import json
from collections.abc import Callable
from dataclasses import dataclass
from uuid import uuid4

from app.database import offline_test_mode
from app.services.workflow import execution_plan
from app.services.workflow.runs import now
from app.services.workflow.skill_routing import analysis_reason, plan_skill_selection
from app.services.workflow.stages import STAGE_IDS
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
    pipeline_id: str | None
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
        if self.execution_mode not in {"workflow", "standalone"}:
            raise ValueError("执行方式须为 workflow 或 standalone")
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
        if self.standalone:
            if self.pipeline_id:
                raise ValueError("独立任务不能作为全流程步骤")
            payload["execution_mode"] = self.execution_mode
        if self.task_route is not None:
            if not self.standalone or self.task_route["target"] != self.stage_id:
                raise ValueError("自然语言分派结果只能用于对应的独立阶段")
            payload["task_route"] = self.task_route
        if self.model_provider is not None or self.model_id is not None:
            payload.update(model_provider=self.model_provider, model_id=self.model_id)
        return describe_submission(self.request_id, self.request_scope, payload)


def prepare_run(request: RunRequest, project: dict, *, model: dict, skills: list[dict], submission: dict | None,
                inherited_art: dict[str, str], load_run: Callable[[str], dict]) -> dict:
    """使用当前技能库和已确认的上游生成独立运行记录，保留本次实际生效的选择。"""
    stage_id, task_route = request.stage_id, request.task_route
    if request.standalone_source:
        if project.get("source_import") or (request.execution or {}).get("baseline_path"):
            raise ValueError("独立 H5 导出包不能覆盖已导入的工程或复用其他工程的基线")
        # 只给本轮选型、提示词和工具使用，不写回正式项目。
        project = {**project, "source_import": request.standalone_source, "knowledge_paths": []}
        if profile := project.get("production_profile"):
            # H5 ZIP 仅属于这次独立副本，不能把父项目的新建框架知识和 dist 目录带入副本。
            project["production_profile"] = {**profile, "knowledge_paths": []}
    # 版本范围也可能包含换皮要求，使用同一段文本规划技能与授权工具。
    scope = request.execution or {}
    if request.pipeline_id:
        scope = project.get("production_plan", {}).get("execution") or {}
    skill_prompt = request.prompt
    ad_request = None
    revision = (project.get("pipeline") or {}).get("revision_brief") if request.pipeline_id else None
    if request.pipeline_id:
        # 自动返修提示可能包含旧版清广告报错。专项仅看用户简报、阶段原文或本轮返修。
        plan = project["production_plan"]
        stage_request = plan.get("stages", {}).get(stage_id, {}).get("prompt", "")
        ad_request = revision or (
            execution_plan.brief_text(project.get("brief") or "") + "\n" + stage_request
        )
    if stage_id == "code" and scope.get("milestones"):
        skill_prompt += "\n" + "\n".join(item["request"] for item in scope["milestones"])
        # 各版本共用冻结资料。提前提供只读参考，当前版本的执行范围由本版需求决定。
        if not revision:
            ad_request = (ad_request if ad_request is not None else request.prompt) + "\n" + "\n".join(
                text for item in scope["milestones"] for text in [item["request"], *item.get("requirements", [])]
            )
    selection = plan_skill_selection(
        project if request.pipeline_id else {**project, "link_pipeline": False},
        stage_id, skill_prompt, skills, mode=request.skill_mode,
        include_paths=request.skill_paths, exclude_paths=request.excluded_skill_paths,
        task_skill_paths=task_route["skill_paths"] if task_route is not None else None,
        art_request=(task_route or {}).get("art_request", ""),
        execution_mode=request.execution_mode, ad_request=ad_request,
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
        # 仅接收链接首次建项时明确提交的改名、Logo 要求。之后在该项目新开的任务独立选型。
        if (request.standalone and request.request_scope == "link-standalone"
                and request.request_id == request.project_id and stage_id == project.get("link_stage") == "code"
                and (brand := project.get("link_brand"))):
            run["link_brand"] = dict(brand)
            if brand.get("logo") or brand.get("reskin"):
                # Logo 单项可能没有「换皮」关键词。复用编码阶段的美术工具，保留明确禁止生图的限制。
                selection["context"]["include_art"] = True
        if not request.runtime_only:
            # 编译工程与静态网页都要区分私有交付和自动发布，不能从打包方式推断发布权限。
            run["auto_publish"] = bool(not request.standalone and project.get("production_plan", {}).get("auto_publish", True))
        if not request.runtime_only and source.get("engine") == "static-web" and not source.get("output_dir"):
            run["package_policy"] = "h5-v1"
            if not request.standalone and stage_id in {"code", "test"}:
                from app.services.workflow.package_optimizer import plan_digest
                previous = project["stages"][STAGE_IDS.index(stage_id) - 1]
                if previous.get("run_id") and (digest := plan_digest(load_run(previous["run_id"]))):
                    run["package_plan_sha256"] = digest
    if task_route is not None:
        run["task_route"] = task_route
    if request.runtime_only:
        run["runtime_only"] = True
    if submission:
        run["submission"] = submission
    if request.pipeline_id:
        run["pipeline_id"] = request.pipeline_id
        if brief := project["pipeline"].get("revision_brief"):
            run["revision_brief"] = brief
        if project.get("link_pipeline"):
            run["link_pipeline"] = True
            # 只在原管线冻结恢复模式，后续独立任务不继承改名、换皮范围。
            origin = (run.get("source_import") or {}).get("origin", {})
            for key in ("unity_recovery", "three_recovery"):
                if frozen := origin.get(key):
                    run[key] = frozen
                    if stage_id == "test":
                        run["link_brand"] = frozen["brand"]
            if run.get("three_recovery"):
                run["reference_scope"] = (project.get("submission") or {}).get("scope", "")
                run["repair"] = bool(project["pipeline"].get("repair_cycles"))
            # 创建时冻结验收规则，避免旧运行在恢复、下载或返修前复核时被追溯加项。
            if run.get("source_import", {}).get("origin", {}).get("recovery"):
                run["motion_required"] = True
                plan = project["pipeline"]
                if plan.get("validation_policy") == "incremental-v1":
                    from app.services.workflow.h5_base import select_base
                    # 仅新管线和显式返修采用新策略。恢复检查点继续用创建时冻结的版本。
                    run.update(validation_policy=plan["validation_policy"], validation_mode=plan.get("validation_mode", "auto"),
                               defects=plan.get("defects", []), repair=bool(plan.get("repair_cycles")))
                    if plan.get("inherited_samples"):
                        run["inherited_samples"] = True
                    if stage_id == "test":
                        # 自动交付直接读取上游构建，不再要求开发模型提交恢复验收报告。
                        code = load_run(next(s["run_id"] for s in project["stages"] if s["id"] == "code"))
                        run["h5_base"] = code.get("h5_base", {})
                    elif stage_id == "code" and (plan.get("previous_pipeline_id") or run["repair"]):
                        # 已交付工程沿用实际的引擎和清单，不给旧工程补装模板。
                        stages = project["stages"] if run["repair"] else project["pipeline_history"][-1]["stages"]
                        previous = load_run(next(s["run_id"] for s in stages if s["id"] == "code"))
                        run["h5_base"] = previous.get("h5_base", {})
                    else:
                        run["h5_base"] = {"renderer": select_base(run["source_import"], project["brief"])}
                # 默认侧重核心表现，明确要求逐项全量验收时可选 full。
                if project["pipeline"].get("motion_samples") or project["pipeline"].get("motion_review") != "full":
                    run["motion_samples"] = project["pipeline"].get("motion_samples", "auto")
                # 参考截图只按原项目的上传身份读取，不能用返修要求切换到其他客户端。
                run["reference_scope"] = (project.get("submission") or {}).get("scope", "")
            if stage_id == "code" and inherited_art:
                run["inherited_art_revisions"] = inherited_art
        # 独立阶段使用当次请求。仅正式流程继承用户在制作计划中明确选择的图片模型。
        if stage_id == "art" and (image_model := project.get("production_plan", {}).get("image_model")):
            run["image_model"] = image_model
    # 只交接当前已确认上游的 AI 决策，旧的失效运行不参与下游上下文。
    run["upstream_decisions"] = [
        {"stage": stage["id"], **item["data"]}
        for stage in project["stages"][:STAGE_IDS.index(stage_id)] if not request.standalone and stage.get("run_id")
        for item in load_run(stage["run_id"])["events"]
        if item["type"] == "autonomous_decision"
    ]
    if project.get("production_profile"):
        from app.services.production_library import snapshot_knowledge
        # 运行记录独立保存配置与资料全文；目录更新、资料编辑不会改变恢复输入。
        run["production_profile"] = json.loads(json.dumps(project["production_profile"], ensure_ascii=False))
        run["knowledge_snapshot"] = ([] if request.pipeline_id and stage_id == "test" else
                                     snapshot_knowledge(selection["context"]["knowledge_paths"]))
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
        if project.get("production_plan", {}).get("standalone_code") and project["production_plan"].get("image_model"):
            run["image_model"] = project["production_plan"]["image_model"]
    # 复用原型阶段冻结的清单，防止后续美术或编码的合法变更触发整包重审。
    if run.get("baseline_path") and not request.standalone and stage_id != "prototype":
        previous = load_run(project["stages"][0]["run_id"])
        if previous.get("baseline_receipt"):
            run["baseline_receipt"] = previous["baseline_receipt"]
    # 冻结批量分析的用途和允许读取的参考包。后续改简报、换模型或恢复旧图不会扩大读取范围。
    if reason := analysis_reason(run, skill_prompt, project):
        from app.services.workflow import interpreter

        if interpreter.available():
            run["interpreter_reason"] = reason
            owner_scope = (project.get("submission") or {}).get("scope") or request.request_scope
            run["interpreter_archives"] = interpreter.allowed_archives(project.get("references", []), owner_scope)
    return run
