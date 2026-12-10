"""一次确认的四阶段调度，复用 DeepAgents、检查点与原有证据门禁。

调度器只负责顺序和生命周期，不替模型生成产物。人工问题由图中的
interrupt 产生；网页回答经 Command(resume=...) 返回同一运行。
"""

import asyncio

from app.services.workflow import engine
from app.services.workflow.submissions import describe_submission
from app.services.workflow.task_metrics import record_active_span
from app.services.workflow.templates import ProductionPlan

PIPELINES: dict[str, asyncio.Task] = {}
OWNED = {"running", "awaiting_input", "failed", "interrupted"}


def validate_plan(value: dict) -> dict:
    """提交时发现失效 Skill，避免执行到美术阶段才发现配置无法使用。"""
    # 省略自动选型的字段，保留旧模板及相同 request_id 的原始提交摘要。
    plan = ProductionPlan.model_validate(value).model_dump(exclude_none=True)
    available = {item["path"] for item in engine.list_skills()}
    for stage in plan["stages"].values():
        missing = set(stage["skill_paths"]) - available
        if missing:
            raise ValueError("模板中的 Skill 不存在：" + "、".join(sorted(missing)))
    return plan


def require_owner(project: dict, pipeline_id: str | None) -> None:
    """全流程与手动阶段共享工作区，暂停提问时也不能并行覆盖检查点输入。"""
    pipeline = project.get("pipeline", {})
    if pipeline_id:
        if pipeline.get("id") != pipeline_id or pipeline.get("status") != "running":
            raise ValueError("全流程执行身份已失效，请刷新项目状态")
    elif pipeline.get("status") in OWNED:
        raise ValueError("项目由全流程任务管理，请在全流程面板继续、补充或取消")


def current_run_id(project: dict) -> str | None:
    """计划刚接管原有手动阶段时，调度器尚未写入 run_id，以首个未完成步骤为准。"""
    plan = project.get("pipeline") or {}
    if plan.get("run_id") or plan.get("status") not in OWNED:
        return plan.get("run_id")
    stage = next((item for item in project["stages"] if item["status"] != "completed"), None)
    return stage.get("run_id") if stage else None


def update_pipeline(project_id: str, *, control_receipt: dict | None = None,
                    ended_at: str | None = None, **fields) -> dict:
    with engine.LOCK:
        project = engine.load("projects", project_id)
        plan = project["pipeline"]
        stamp = engine.now()
        if "status" in fields:
            record_active_span(plan, fields["status"], stamp, ended_at=ended_at)
        plan.update(**fields, updated_at=stamp)
        # 全流程控制收据与生命周期变更同次落盘，重连或重启可直接识别成功的原请求。
        if control_receipt is not None:
            project.setdefault("remote_operations", []).append(control_receipt)
        engine.save("projects", project)
        return project


def launch(project_id: str) -> None:
    """同一项目最多一个调度协程，刷新页面或重复点击不会重复消费模型。"""
    if project_id not in PIPELINES or PIPELINES[project_id].done():
        PIPELINES[project_id] = asyncio.create_task(drive_pipeline(project_id))


def start_pipeline(project_id: str) -> dict:
    """此入口代表用户已阅读需求并明确授权连续执行和计划中的发布选项。"""
    with engine.LOCK:
        project = engine.load("projects", project_id)
        pipeline = project.get("pipeline")
        if not pipeline or not project.get("production_plan"):
            raise ValueError("项目未保存全流程计划，请使用模板创建新项目")
        if pipeline["status"] != "draft":
            return engine.get_project(project_id)
        from app.services.workflow.project_engines import restrict_stage
        restrict_stage(project.get("source_import"), "prototype", standalone=False)
        validate_plan(project["production_plan"])
        engine.ensure_workspace_available(project)
        update_pipeline(project_id, status="running", approved_at=engine.now(), error=None, retries={})
        launch(project_id)
        return engine.get_project(project_id)


def stage_prompt(project: dict, stage_id: str) -> str:
    plan = project["production_plan"]
    return plan["stages"][stage_id]["prompt"] + "\n\n统一美术需求：\n" + plan["art_requirements"]


async def drive_pipeline(project_id: str) -> None:
    """逐阶段运行并校验；失败最多自动恢复一次，人工中断绝不自动回答。"""
    scheduler = asyncio.current_task()
    try:
        while True:
            project = engine.load("projects", project_id)
            pipeline = project["pipeline"]
            if pipeline["status"] != "running":
                return
            stage = next((item for item in project["stages"] if item["status"] != "completed"), None)
            if stage is None:
                plan = project["production_plan"]
                if plan["auto_publish"]:
                    # 默认唯一地址，恢复发布仍走原有归属、指纹和大小门禁。
                    engine.publish_project(project_id, plan["publish_slug"] or project_id)
                update_pipeline(project_id, status="completed", error=None, completed_at=engine.now())
                return
            update_pipeline(project_id, current_stage=stage["id"])
            run = engine.load("runs", stage["run_id"]) if stage.get("run_id") else None
            if run is None:
                settings = project["production_plan"]["stages"][stage["id"]]
                run = engine.start_run(project_id, stage["id"], stage_prompt(project, stage["id"]),
                                       settings["skill_paths"], skill_mode=settings["skill_mode"],
                                       pipeline_id=pipeline["id"])
            update_pipeline(project_id, run_id=run["id"])
            if run["status"] in engine.ACTIVE:
                worker = engine.WORKERS.get(run["id"])
                if worker is None:
                    raise ValueError("执行进程已中断，请从检查点继续")
                # 取消调度器与取消阶段分别处理，防止正在写检查点时提前发布状态。
                await asyncio.shield(worker)
                if PIPELINES.get(project_id) is not scheduler:
                    return
                run = engine.load("runs", run["id"])
            if run["status"] == "awaiting_input":
                update_pipeline(project_id, status="awaiting_input", error=None)
                return
            if run["status"] == "awaiting_confirmation":
                engine.confirm_stage(project_id, stage["id"], "依据已确认计划自动校验并衔接下一阶段",
                                     pipeline_id=pipeline["id"])
                continue
            if run["status"] == "failed":
                retries = engine.load("projects", project_id)["pipeline"].get("retries", {})
                if retries.get(run["id"], 0) < 1:
                    update_pipeline(project_id, retries={**retries, run["id"]: 1})
                    engine.resume_run(run["id"], pipeline_id=pipeline["id"])
                    continue
                if stage["id"] == "test" and pipeline.get("repair_cycles", 0) < 1:
                    # 测试图不写上游源码；有限退回代码阶段，修复后重新验证整个下游。
                    update_pipeline(project_id, repair_cycles=1)
                    failures = [item["data"].get("output", "")[-3000:] for item in run["events"]
                                if item["type"] == "validation_completed" and item["data"].get("exit_code") != 0]
                    prompt = stage_prompt(project, "code") + "\n独立测试未通过，请读取 workflow/test.md（若存在）及验证脚本，针对以下实际错误修复后重验：\n" + (run.get("error") or "") + "\n" + "\n".join(failures[-3:])
                    settings = project["production_plan"]["stages"]["code"]
                    engine.start_run(project_id, "code", prompt, settings["skill_paths"],
                                     skill_mode=settings["skill_mode"], pipeline_id=pipeline["id"])
                    continue
            if run["status"] != "completed":
                update_pipeline(project_id, status=run["status"] if run["status"] in {"cancelled", "interrupted"} else "failed",
                                error=run.get("error") or "阶段未通过校验，请查看事件并重试")
                return
    except asyncio.CancelledError:
        # 显式取消与服务关闭由调用方落盘，不在这里覆盖其决定。
        raise
    except Exception as error:
        if PIPELINES.get(project_id) is scheduler:
            update_pipeline(project_id, status="failed", error=engine.model_runtime.safe_error(error))
    finally:
        # 旧调度器退出期间，恢复可能已经登记了同一项目的新调度器。
        if PIPELINES.get(project_id) is scheduler:
            PIPELINES.pop(project_id)


def resume_pipeline(project_id: str, *, control_receipt: dict | None = None,
                    model_provider: str | None = None, model_id: str | None = None) -> dict:
    """用户明确继续失败或重启中断的计划，已通过阶段不重新生成。"""
    with engine.LOCK:
        project = engine.load("projects", project_id)
        pipeline = project.get("pipeline", {})
        if pipeline.get("status") not in {"failed", "interrupted", "cancelled"}:
            raise ValueError("只有失败、取消或中断的全流程可以继续")
        # 模型覆盖属于被恢复的运行。阶段间中断或仅剩发布时没有可切换的检查点。
        stage = next((item for item in project["stages"] if item["status"] != "completed"), None)
        run = engine.load("runs", stage["run_id"]) if stage and stage.get("run_id") else None
        resumable = run is not None and run["status"] in {"failed", "interrupted", "cancelled"}
        if not resumable and (model_provider is not None or model_id is not None):
            raise ValueError("当前计划没有可换模型恢复的阶段运行，省略模型参数即可继续调度")
        engine.ensure_workspace_available(project)
        attempt = pipeline.get("attempt", 1)
        receipt = {**control_receipt, "operation": "resume_task"} if control_receipt is not None else None
        update_pipeline(project_id, status="running", attempt=attempt + 1, error=None, control_receipt=receipt)
        previous_scheduler = PIPELINES.get(project_id)
        try:
            # 先登记调度器。此处到函数返回均未让出事件循环，步骤准备失败时可撤回此次登记。
            launch(project_id)
            if resumable:
                engine.resume_run(run["id"], pipeline_id=pipeline["id"], model_provider=model_provider, model_id=model_id)
        except Exception:
            # 调度未启动时恢复原计划的完整状态，保留并发写入的其他项目字段。
            scheduler = PIPELINES.get(project_id)
            if scheduler is not None and scheduler is not previous_scheduler:
                PIPELINES.pop(project_id)
                scheduler.cancel()
            current = engine.load("projects", project_id)
            current["pipeline"] = pipeline
            if receipt is not None:
                current["remote_operations"].remove(receipt)
            engine.save("projects", current)
            raise
        return engine.get_project(project_id)


def _find_answer_submission(submission: dict | None) -> dict | None:
    """按调用方查持久答复记录；跨运行复用同一标识也必须拒绝改参数。"""
    if submission is None:
        return None
    for path in (engine.STORE / "runs").glob("*.json"):
        record = engine.load("runs", path.stem)
        for previous in record.get("answer_submissions", []):
            if (previous.get("scope"), previous.get("request_id")) != (submission["scope"], submission["request_id"]):
                continue
            if previous.get("sha256") != submission["sha256"]:
                raise ValueError("request_id 已用于不同参数；请为新答复生成新的标识")
            return record
    return None


def answer_run(run_id: str, answers: dict[str, str], *, request_id: str | None = None,
               request_scope: str = "rest") -> dict:
    """按问题 ID 提交全部回答；网络重试返回原运行，不重复写入回答或恢复检查点。"""
    if not isinstance(answers, dict) or not 1 <= len(answers) <= 100:
        raise ValueError("一次须提交 1 至 100 项回答")
    if any(not isinstance(key, str) or not key or not isinstance(value, str)
           or not value.strip() or len(value) > 12000 for key, value in answers.items()):
        raise ValueError("问题 ID 和回答不能为空，回答须为文本且每项最多 12000 字")
    submission = describe_submission(request_id, request_scope, {"run_id": run_id, "answers": answers})
    with engine.LOCK:
        run = engine.load("runs", run_id)
        previous = _find_answer_submission(submission)
        if previous is not None:
            return previous
        project = engine.load("projects", run["project_id"])
        stage = next(item for item in project["stages"] if item["id"] == run["stage"])
        standalone = run.get("execution_mode") == "standalone"
        if run["status"] != "awaiting_input" or (not standalone and stage["run_id"] != run_id):
            raise ValueError("该运行当前没有待回答的问题，或已被新运行取代")
        owner = project.get("pipeline") or {}
        managed = not standalone and owner.get("status") in OWNED
        if managed and (owner["status"] != "awaiting_input" or current_run_id(project) != run_id
                        or run.get("pipeline_id") not in {None, owner["id"]}):
            raise ValueError("全流程正在同步中断状态，请稍后提交回答")
        if (not standalone and owner.get("status") == "cancelled" and owner.get("run_id") == run_id
                and owner.get("cancelled_run_attempt") == run.get("attempt", 1)):
            raise ValueError("全流程已取消，请先恢复该计划或步骤，再读取当前待答问题")
        questions = run.get("interrupts", [])
        if not questions or set(answers) != {item["id"] for item in questions}:
            raise ValueError("请回答当前全部问题；问题已变化时先刷新页面")
        if not standalone:
            engine.verify_confirmed_dependencies(project, run["stage"])
            engine.ensure_workspace_available(project, exclude_run=run_id)
            # 正式阶段共享用户回答，独立任务的回答仅保存在自己的检查点和事件中。
            project.setdefault("human_answers", []).extend(
                {"run_id": run_id, "id": item["id"], "question": item["value"], "answer": answers[item["id"]]}
                for item in questions)
            engine.save("projects", project)
        # 去重摘要与排队状态写入同一运行记录；重试不以客户端连接是否仍存在为依据。
        submissions = run.get("answer_submissions", []) + ([submission] if submission else [])
        engine.set_status(run_id, "queued", pending_answers=answers, error=None, answer_submissions=submissions)
        engine.event(run_id, "human_input_answered", "用户已补充，准备从原检查点继续", {"answers": answers})
        engine.WORKERS[run_id] = asyncio.create_task(engine.execute_run(run_id, resume=True))
        if managed:
            update_pipeline(project["id"], status="running", error=None)
            launch(project["id"])
        return engine.load("runs", run_id)


async def cancel_pipeline(project_id: str, *, target_run: dict | None = None, expected_target: dict | None = None,
                          control_receipt: dict | None = None) -> dict:
    """冻结当前流程拥有的运行与执行次数，等待旧调度器退出时不再发现新任务。"""
    with engine.LOCK:
        project = engine.load("projects", project_id)
        state = project.get("pipeline", {})
        if state.get("status") not in OWNED:
            raise ValueError("当前全流程没有可取消的任务")
        current_id = current_run_id(project)
        try:
            current = engine.load("runs", current_id) if current_id else None
        except FileNotFoundError:
            # 历史计划可能缺失步骤记录，整个计划仍应能停止。
            current = None
        # 在发信号的锁内再次核对 MCP 的步骤与轮次。网页及调度器不持有 MCP 的异步锁。
        if expected_target is not None:
            from app.services.workflow.task_controls import check_target
            check_target(expected_target, project, current if expected_target.get("run_id") else None)
        if target_run is not None:
            # 阶段入口只允许停止仍以此运行为当前步骤的流程，包括接管既有手动阶段的情况。
            if current_id != target_run["id"] or target_run.get("pipeline_id") not in {None, state["id"]}:
                raise ValueError("该运行已不是当前全流程的执行步骤，请用 get_project 读取最新流程")
            if (current is None or current.get("attempt", 1) != target_run.get("attempt", 1)
                    or current["status"] not in engine.ACTIVE | {"awaiting_input"}):
                return engine.get_project(project_id)
            runs = [current]
        else:
            runs = [run for run in engine.project_runs(project_id)
                    if run.get("execution_mode") != "standalone" and run["status"] in engine.ACTIVE | {"awaiting_input"}
                    and (run.get("pipeline_id") == state["id"]
                         or (not run.get("pipeline_id") and run["id"] == current_id))]
        receipt = {**control_receipt, "operation": "cancel_task"} if control_receipt is not None else None
        update_pipeline(project_id, status="cancelled", error="用户取消了全流程", control_receipt=receipt,
                        run_id=current_id, cancelled_run_attempt=current.get("attempt", 1) if current else None)
        task = PIPELINES.pop(project_id, None)
    if task:
        task.cancel()
    # 冻结后立即向原 worker 发信号，避免等待调度器退出期间遗漏实际取消。
    for run in runs:
        await engine.stop_run_attempt(run)
    if task:
        await asyncio.gather(task, return_exceptions=True)
    return engine.get_project(project_id)


def recover_pipelines() -> None:
    """重启后保留人工问题；其他未完成计划显式等待继续，不重新计费启动。"""
    for project in engine.list_projects():
        if project.get("pipeline", {}).get("status") == "running":
            run_id = project["pipeline"].get("run_id")
            run = engine.load("runs", run_id) if run_id else {}
            status = "awaiting_input" if run.get("status") == "awaiting_input" else "interrupted"
            spans = run.get("active_spans") or [{}]
            last_active = spans[-1].get("end") or project["pipeline"].get("updated_at")
            update_pipeline(project["id"], status=status, ended_at=last_active,
                            error=None if status == "awaiting_input" else "服务重启，点击继续全流程恢复")


async def shutdown_pipelines() -> None:
    tasks = list(PIPELINES.items())
    for _, task in tasks:
        task.cancel()
    await asyncio.gather(*(task for _, task in tasks), return_exceptions=True)
    for project_id, _ in tasks:
        update_pipeline(project_id, status="interrupted", error="服务关闭，等待继续全流程")
