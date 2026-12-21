"""一次确认的四阶段调度，复用 DeepAgents、检查点与原有证据门禁。

调度器只负责顺序和生命周期，不替模型生成产物。人工问题由图中的
interrupt 产生；网页回答经 Command(resume=...) 返回同一运行。
"""

import asyncio
from uuid import uuid4

from app.database import OwnershipLost, ownership_lost
from app.services.workflow import engine, model_runtime, recovery_scope, runs
from app.services.workflow.engine import cancel_pipeline, recover_pipelines, validate_plan
from app.services.workflow.ownership import OWNED, current_run_id, require_owner
from app.services.workflow.recovery_validation import RecoveryRepairRequired, recovery_input, verify_repair_report
from app.services.workflow.runs import PIPELINES
from app.services.workflow.submissions import describe_submission, find_answer_run_id
from app.services.workflow.transitions import change_pipeline, change_status, edit_project


def update_pipeline(project_id: str, *, control_receipt: dict | None = None,
                    ended_at: str | None = None, **fields) -> dict:
    return runs.update_pipeline(engine.STORE, project_id, control_receipt=control_receipt, ended_at=ended_at, **fields)


def launch(project_id: str) -> None:
    """同一项目最多一个调度协程，刷新页面或重复点击不会重复消费模型。"""
    if ownership_lost():
        raise OwnershipLost("已失去工作流执行权，不能启动全流程")
    if project_id not in PIPELINES or PIPELINES[project_id].done():
        PIPELINES[project_id] = asyncio.create_task(drive_pipeline(project_id))


def _test_needs_repair(run: dict) -> bool:
    """只认平台最后一次失败类型，不把普通工具故障或报告中的示例当作返修要求。"""
    failure = next((e for e in reversed(run["events"]) if e["type"] == "failed"), {})
    return (run["stage"] == "test" and bool(recovery_input(run))
            and failure.get("data", {}).get("error_type") == RecoveryRepairRequired.__name__)


def _start_revision(project: dict, brief: str, receipt: dict | None, motion_review: str,
                    validation_mode: str = "auto") -> dict:
    """已交付或明确退回开发的恢复工程可按新要求返修，原计划和交付仍按原运行 ID 查询。"""
    project_id = project["id"]
    if not isinstance(brief, str) or not brief.strip() or len(brief) > 12000:
        raise ValueError("返修要求不能为空，最多 12000 字")
    plan, stages = project["pipeline"], project["stages"]
    if (not recovery_input(project) or plan["status"] not in {"completed", "failed"}
            or tuple(stage["id"] for stage in stages) != engine.STAGE_IDS
            or not plan.get("run_id") or plan["run_id"] != stages[-1].get("run_id")
            or stages[-1]["status"] != plan["status"]
            or any(stage["status"] != "completed" or not stage.get("run_id") for stage in stages[:-1])):
        raise ValueError("仅已完成或独立验收明确退回开发的原包恢复流程可指定返修要求")
    # 不提高自动返修次数。用新请求继续处理测试退回时，必须属于当前项目和当前失败的测试。
    if plan["status"] == "failed":
        test = engine.load("runs", plan["run_id"])
        if (test["project_id"] != project_id or test.get("pipeline_id") != plan["id"]
                or test["status"] != "failed" or not _test_needs_repair(test)):
            raise ValueError("本次失败没有独立测试退回依据，请从原检查点恢复")
        verify_repair_report(engine.resolve_workspace(project["workspace"]), test)
    if project_id in PIPELINES and not PIPELINES[project_id].done():
        raise ValueError("原调度任务尚未结束，请稍后再试")
    engine.ensure_workspace_available(project)
    # 重置下游前核对上次测试接收的源码、原型、美术及其归档，避免基于被替换的文件继续开发。
    engine.verify_confirmed_dependencies(project, "test")
    stamp = engine.now()
    # 调度预登记与事务间没有 await，事务失败时撤销协程，状态与回执同成同败。
    launch(project_id)
    try:
        with edit_project(engine.STORE, project_id, expected=project) as (current, _):
            previous = current["pipeline"]
            current.setdefault("pipeline_history", []).append({
                "pipeline": previous, "stages": current["stages"],
            })
            current["stages"] = [
                {**stage, "status": "pending", "run_id": None, "confirmed_at": None, "confirmed_by": None}
                if stage["id"] in {"code", "test"} else stage for stage in current["stages"]
            ]
            current["production_plan"].update(auto_publish=False, publish_slug="")
            current["pipeline"] = {"id": uuid4().hex, "status": "draft", "revision_brief": brief.strip(),
                                   "validation_policy": "incremental-v1", "validation_mode": validation_mode,
                                   "previous_pipeline_id": previous["id"], "motion_review": motion_review}
            if previous["status"] == "failed":
                current["pipeline"]["defects"] = _review_defects(test)
                current["pipeline"]["previous_repair"] = True
            if previous["status"] == "failed" and previous.get("motion_samples") and motion_review == "sample":
                current["pipeline"]["motion_samples"] = previous["motion_samples"]
                current["pipeline"]["inherited_samples"] = True
            change_pipeline(current, stamp, status="running", approved_at=stamp, current_stage="code",
                            run_id=None, error=None, retries={}, control_receipt=receipt)
    except Exception:
        if scheduler := PIPELINES.pop(project_id, None):
            scheduler.cancel()
        raise
    return engine.get_project(project_id)


def start_pipeline(project_id: str, *, control_receipt: dict | None = None,
                   revision_brief: str | None = None, motion_review: str | None = None,
                   validation_mode: str | None = None) -> dict:
    """此入口代表用户已阅读需求并明确授权连续执行和计划中的发布选项。"""
    with engine.LOCK:
        project = engine.load("projects", project_id)
        pipeline = project.get("pipeline")
        if not pipeline or not project.get("production_plan"):
            raise ValueError("项目未保存全流程计划，请使用模板创建新项目")
        if project["production_plan"].get("standalone_code"):
            raise ValueError("该计划只授权独立编码，请使用 start_standalone_task")
        if motion_review is not None and (motion_review not in {"sample", "full"} or not recovery_input(project)):
            raise ValueError("只有原包恢复流程可指定动效验收范围")
        if validation_mode is not None and (validation_mode not in {"auto", "full"} or not recovery_input(project)):
            raise ValueError("只有原包恢复流程可指定回归范围")
        if recovery_input(project) and (revision_brief is not None or pipeline["status"] == "draft"):
            # MCP 显式参数优先。普通 H5、历史已启动任务均不重新解析旧需求。
            functional, motion = recovery_scope.requested_modes(revision_brief or project.get("brief") or "")
            validation_mode = validation_mode or functional
            motion_review = motion_review or motion
        if revision_brief is not None:
            return _start_revision(project, revision_brief, control_receipt, motion_review or "sample", validation_mode or "auto")
        if (motion_review or validation_mode) and pipeline["status"] != "draft":
            raise ValueError("当前计划已启动，如要改变抽查场景请通过恢复入口调整")
        if pipeline["status"] != "draft":
            if control_receipt is not None:
                with edit_project(engine.STORE, project_id) as (current, _):
                    current.setdefault("remote_operations", []).append(control_receipt)
            return engine.get_project(project_id)
        from app.services.workflow.project_engines import restrict_stage
        restrict_stage(project.get("source_import"), "prototype", standalone=False)
        validate_plan(project["production_plan"])
        engine.ensure_workspace_available(project)
        with edit_project(engine.STORE, project_id, expected=project) as (current, _):
            if recovery_input(current):
                current["pipeline"].update(validation_policy="incremental-v1", validation_mode=validation_mode or "auto")
            if motion_review is not None:
                current["pipeline"]["motion_review"] = motion_review
            change_pipeline(current, engine.now(), status="running", approved_at=engine.now(),
                            error=None, retries={}, control_receipt=control_receipt)
        launch(project_id)
        return engine.get_project(project_id)


def stage_prompt(project: dict, stage_id: str) -> str:
    plan = project["production_plan"]
    pipeline = project.get("pipeline", {})
    if pipeline.get("validation_policy") == "incremental-v1" and pipeline.get("revision_brief") and stage_id in {"code", "test"}:
        previous = "先读 workflow/test.md 的上次退回意见并复验。" if pipeline.get("previous_repair") else ""
        return previous + "保留现有功能和美术，按本轮要求" + ("返修" if stage_id == "code" else "独立验收") + "。\n" + pipeline["revision_brief"]
    prompt = plan["stages"][stage_id]["prompt"] + "\n\n统一美术需求：\n" + plan["art_requirements"]
    if (brief := project.get("pipeline", {}).get("revision_brief")) and stage_id in {"code", "test"}:
        prompt += (f"\n\n在现有工程上继续返修，保留原要求和既有功能。本次返修要求：\n{brief}"
                   f"\n先读取已有报告，按本轮实际工作更新 workflow/{stage_id}.md，旧测试结论不可沿用。")
    if project.get("pipeline", {}).get("motion_samples") and stage_id in {"code", "test"}:
        prompt += ("\n用户调整了最后对照范围，按系统提示抽查关键项，允许细微视觉差异。"
                   "请省去逐项画面对比与非关键场景的反复调试，如实记录未抽查项。")
    return prompt


def _start_stage(project: dict, stage_id: str, prompt: str) -> dict:
    settings = project["production_plan"]["stages"][stage_id]
    return engine.start_run(project["id"], stage_id, prompt, settings["skill_paths"],
                            skill_mode=settings["skill_mode"], pipeline_id=project["pipeline"]["id"])


def _review_defects(run: dict) -> list[str]:
    """只从最近一次退回的服务器回执提取场景，后续缩小抽查也须复验。"""
    report = next((e["data"] for e in reversed(run["events"]) if e["type"] == "recovery_review_saved"), {})
    return report.get("defects", []) if report.get("verdict") == "REPAIR" else []


def _retry_or_repair(project: dict, stage_id: str, run: dict) -> bool:
    """每次运行最多重试一次。测试再次失败时，整条计划最多退回代码阶段一次。"""
    # 已到达分段预算或发现空转时保留现场，调度器不能绕过限额再次自动执行。
    failure = next((item["data"] for item in reversed(run["events"]) if item["type"] == "failed"), {})
    if failure.get("error_type") in {"GraphBudgetExceeded", "GraphStalled"}:
        return False
    project_id, run_id = project["id"], run["id"]
    plan = project["pipeline"]
    retries = engine.load("projects", project_id)["pipeline"].get("retries", {})
    # 测试已经定位到实现缺陷时，重复执行只读测试无法修复。只信服务端最近的异常类型，不解析模型正文。
    needs_repair = stage_id == "test" and _test_needs_repair(run)
    if not needs_repair and retries.get(run_id, 0) < 1:
        update_pipeline(project_id, retries={**retries, run_id: 1})
        engine.resume_run(run_id, pipeline_id=plan["id"])
        return True
    if stage_id != "test" or plan.get("repair_cycles", 0) >= 1:
        return False

    # 测试图不修改上游源码。把最近三段实际报错交还给开发运行，随后重新验证下游。
    issues = _review_defects(run) if needs_repair else []
    update_pipeline(project_id, repair_cycles=1, **({"defects": issues} if issues else {}))
    failures = [item["data"].get("output", "")[-3000:] for item in run["events"]
                if item["type"] == "validation_completed" and item["data"].get("exit_code") != 0]
    prompt = (stage_prompt(project, "code")
              + "\n独立测试未通过，请读取 workflow/test.md（若存在）及验证脚本，针对以下实际错误修复后重验：\n"
              + (run.get("error") or "") + "\n" + "\n".join(failures[-3:]))
    _start_stage(project, "code", prompt)
    return True


async def drive_pipeline(project_id: str) -> None:
    """逐阶段运行并校验；失败最多自动恢复一次，人工中断绝不自动回答。"""
    scheduler = asyncio.current_task()
    try:
        while not ownership_lost():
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
                run = _start_stage(project, stage["id"], stage_prompt(project, stage["id"]))
            update_pipeline(project_id, run_id=run["id"])
            if run["status"] in engine.ACTIVE:
                await runs.wait_for_run(run["id"])
                if PIPELINES.get(project_id) is not scheduler or ownership_lost():
                    return
                run = engine.load("runs", run["id"])
            if run["status"] == "awaiting_input":
                update_pipeline(project_id, status="awaiting_input", error=None)
                return
            if run["status"] == "awaiting_confirmation":
                engine.confirm_stage(project_id, stage["id"], "依据已确认计划自动校验并衔接下一阶段",
                                     pipeline_id=pipeline["id"])
                continue
            if run["status"] == "failed" and _retry_or_repair(project, stage["id"], run):
                continue
            if run["status"] != "completed":
                update_pipeline(project_id, status=run["status"] if run["status"] in {"cancelled", "interrupted"} else "failed",
                                error=run.get("error") or "阶段未通过校验，请查看事件并重试")
                return
    except asyncio.CancelledError:
        # 显式取消与服务关闭由调用方落盘，不在这里覆盖其决定。
        raise
    except OwnershipLost:
        # 旧实例仅清理本地登记。项目状态交由持锁的新实例恢复。
        return
    except Exception as error:
        if PIPELINES.get(project_id) is scheduler:
            update_pipeline(project_id, status="failed", error=model_runtime.safe_error(error))
    finally:
        # 旧调度器退出期间，恢复可能已经登记了同一项目的新调度器。
        if PIPELINES.get(project_id) is scheduler:
            PIPELINES.pop(project_id)


def resume_pipeline(project_id: str, *, control_receipt: dict | None = None,
                    model_provider: str | None = None, model_id: str | None = None,
                    motion_samples: list[str] | None = None) -> dict:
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
        if motion_samples is not None:
            if not resumable or not run.get("motion_required") or run["stage"] not in {"code", "test"}:
                raise ValueError("只有已清点的恢复开发或测试可调整动效抽查场景")
            from app.services.workflow import recovery_motion, import_runtime
            workspace = engine.resolve_workspace(project["workspace"])
            rows = recovery_motion.inventory(workspace, import_runtime.import_record(workspace))
            groups, mapping = recovery_motion.read_plan(workspace, rows, implemented=False)
            if not motion_samples:
                raise ValueError("抽查场景不可为空")
            recovery_motion.select_scenes(groups, mapping, rows, motion_samples)
        if not resumable and (model_provider is not None or model_id is not None):
            raise ValueError("当前计划没有可换模型恢复的阶段运行，省略模型参数即可继续调度")
        engine.ensure_workspace_available(project)
        attempt = pipeline.get("attempt", 1)
        receipt = {**control_receipt, "operation": "resume_task"} if control_receipt is not None else None
        previous_scheduler = PIPELINES.get(project_id)
        try:
            # 预先登记调度器以检查调度是否可用。同步段内不让出事件循环，提交后才开始执行。
            launch(project_id)
            if resumable:
                engine.resume_run(run["id"], pipeline_id=pipeline["id"], model_provider=model_provider,
                                  model_id=model_id, resume_plan=True, control_receipt=receipt,
                                  **({"motion_samples": motion_samples} if motion_samples is not None else {}))
            else:
                with edit_project(engine.STORE, project_id, expected=project) as (current, _):
                    change_pipeline(current, engine.now(), status="running", attempt=attempt + 1,
                                    error=None, control_receipt=receipt)
        except Exception:
            scheduler = PIPELINES.get(project_id)
            if scheduler is not None and scheduler is not previous_scheduler:
                PIPELINES.pop(project_id)
                scheduler.cancel()
            raise
        return engine.get_project(project_id)


def _find_answer_submission(submission: dict | None) -> dict | None:
    """只加载命中回执的运行，避免为一次网络重试回放整个项目的日志。"""
    run_id = find_answer_run_id(engine.STORE, submission)
    return engine.load("runs", run_id) if run_id is not None else None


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
        submissions = run.get("answer_submissions", []) + ([submission] if submission else [])
        answered = engine.event_entry("human_input_answered", "用户已补充，准备从原检查点继续", {"answers": answers})
        with edit_project(engine.STORE, project["id"], expected=project) as (current, db):
            stamp = engine.now()
            change_status(db, current, engine.run_key(run_id), "queued", stamp, expected=run,
                          pending_answers=answers, error=None, answer_submissions=submissions, event_entry=answered)
            if not standalone:
                # 项目回答、运行回执和待恢复输入必须同成同败。独立任务只写自己的运行。
                current.setdefault("human_answers", []).extend(
                    {"run_id": run_id, "id": item["id"], "question": item["value"], "answer": answers[item["id"]]}
                    for item in questions)
            if managed:
                change_pipeline(current, stamp, status="running", error=None)
        engine.start_worker(run_id, resume=True, attempt=run.get("attempt", 1))
        if managed:
            launch(project["id"])
        return engine.load("runs", run_id)


async def shutdown_pipelines(*, persist: bool = True) -> None:
    await runs.shutdown_pipelines(engine.STORE, persist=persist)
