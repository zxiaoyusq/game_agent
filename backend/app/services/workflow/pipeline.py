"""一次确认的四阶段调度，复用 DeepAgents、检查点与原有证据门禁。

调度器只负责顺序和生命周期，不替模型生成产物。人工问题由图中的
interrupt 产生；网页回答经 Command(resume=...) 返回同一运行。
"""

import asyncio
from contextlib import contextmanager
from functools import partial
from uuid import uuid4

from app.database import OwnershipLost, ownership_lost
from app.services import documents
from app.services.workflow import engine, model_runtime, recovery_scope, run_store, runs
from app.services.workflow.engine import cancel_pipeline, recover_pipelines, validate_plan
from app.services.workflow.ownership import OWNED, current_run_id, require_owner
from app.services.workflow.recovery_validation import RecoveryRepairRequired, recovery_input, verify_repair_report
from app.services.workflow.runs import PIPELINES
from app.services.workflow.submissions import describe_submission, find_answer_run_id
from app.services.workflow.transitions import change_pipeline, change_status, edit_project
from app.services.workflow.verification_policy import attempt_validations, recovery_smoke


def update_pipeline(project_id: str, *, control_receipt: dict | None = None,
                    ended_at: str | None = None, **fields) -> dict:
    return runs.update_pipeline(engine.STORE, project_id, control_receipt=control_receipt, ended_at=ended_at, **fields)


def launch(project_id: str) -> asyncio.Event | None:
    """同一项目最多一个调度协程，刷新页面或重复点击不会重复消费模型。"""
    if ownership_lost():
        raise OwnershipLost("已失去工作流执行权，不能启动全流程")
    if runs.defer_dispatch(partial(_launch_committed, project_id)):
        return
    if project_id in PIPELINES and not PIPELINES[project_id].done():
        return None
    started = asyncio.Event()
    scheduler = runs.schedule(drive_pipeline(project_id, started))
    PIPELINES[project_id] = scheduler

    def release(done: asyncio.Task):
        # 首次执行前取消也会触发回调。显式停止、关停或换代都已移交登记，不能覆盖它们。
        started.set()
        failed = done.cancelled() or done.exception() is not None
        with engine.LOCK:
            if PIPELINES.get(project_id) is not done:
                return
            PIPELINES.pop(project_id)
            if failed and not ownership_lost():
                runs.interrupt_pipeline(engine.STORE, project_id, "调度协程异常退出，请继续全流程恢复")

    scheduler.add_done_callback(release)
    return started


def _launch_committed(project_id: str, *, stopping=False) -> asyncio.Event | None:
    """从工作线程返回后核对事务是否已提交，取消或回滚的计划不能再派发。"""
    with engine.LOCK:
        if ownership_lost():
            raise OwnershipLost("已失去工作流执行权，不能启动全流程")
        project = documents.read(documents.project_key(engine.STORE, project_id))
        if project["pipeline"]["status"] != "running":
            return None
        if stopping:
            runs.interrupt_pipeline(engine.STORE, project_id, "服务关闭，等待继续全流程")
            return None
        try:
            return launch(project_id)
        except OwnershipLost:
            raise
        except Exception:
            runs.interrupt_pipeline(engine.STORE, project_id, "全流程派发失败，请继续全流程恢复")
            raise


@contextmanager
def _reserve_scheduler(project_id: str):
    """同步入口先预登记，事务失败撤销本次任务。线程入口由主循环核对提交状态后登记。"""
    previous = PIPELINES.get(project_id)
    try:
        launch(project_id)
        yield
    except BaseException:
        scheduler = PIPELINES.get(project_id)
        if scheduler is not None and scheduler is not previous:
            PIPELINES.pop(project_id)
            scheduler.cancel()
        raise


def _test_needs_repair(run: dict) -> bool:
    """只认平台最后一次失败类型，不把普通工具故障或报告中的示例当作返修要求。"""
    failure = next((e for e in reversed(run["events"]) if e["type"] == "failed"), {})
    return (run["stage"] == "test" and bool(recovery_input(run))
            and failure.get("data", {}).get("error_type") == RecoveryRepairRequired.__name__)


def _three_smoke_failed(run: dict) -> bool:
    """只认可当前版本在浏览器中实际执行失败的操作。缺回执、构建或容器故障仍走常规重试。"""
    if not run.get("three_recovery") or not recovery_smoke(run):
        return False
    checks = attempt_validations(run)
    build, smoke = checks.get("import:build", {}), checks.get("import:check", {})
    digest = build.get("source_before")
    return bool(digest and digest == build.get("source_after") == smoke.get("source_before") == smoke.get("source_after")
                and build.get("exit_code") == smoke.get("project_check_exit_code") == 0
                and smoke.get("exit_code") == smoke.get("browser_exit_code") == 1
                and any(line.startswith(("desktop 简测失败", "mobile 简测失败"))
                        for line in (smoke.get("output") or "").splitlines()))


def _start_revision(project: dict, brief: str, receipt: dict | None, motion_review: str,
                    validation_mode: str = "auto") -> dict:
    """已交付或明确退回开发的恢复工程可按新要求返修，原计划和交付仍按原运行 ID 查询。"""
    project_id = project["id"]
    if not isinstance(brief, str) or not brief.strip() or len(brief) > 12000:
        raise ValueError("返修要求不能为空，最多 12000 字")
    plan, stages = project["pipeline"], project["stages"]
    origin = (project.get("source_import") or {}).get("origin") or {}
    three = project.get("link_pipeline") and origin.get("three_recovery")
    if (not (three or recovery_input(project)) or plan["status"] not in {"completed", "failed"}
            or tuple(stage["id"] for stage in stages) != engine.STAGE_IDS
            or not plan.get("run_id") or plan["run_id"] != stages[-1].get("run_id")
            or stages[-1]["status"] != plan["status"]
            or any(stage["status"] != "completed" or not stage.get("run_id") for stage in stages[:-1])):
        raise ValueError("仅已完成或独立验收明确退回开发的原包恢复流程可指定返修要求")
    # 不提高自动返修次数。用新请求继续处理测试退回时，必须属于当前项目和当前失败的测试。
    if plan["status"] == "failed":
        test = engine.load("runs", plan["run_id"])
        if (test["project_id"] != project_id or test.get("pipeline_id") != plan["id"]
                or test["status"] != "failed" or test["id"] != plan["run_id"]
                or not (_three_smoke_failed(test) if three else _test_needs_repair(test))):
            raise ValueError("本次失败没有独立测试退回依据，请从原检查点恢复")
        if not three:
            verify_repair_report(engine.resolve_workspace(project["workspace"]), test)
    if project_id in PIPELINES and not PIPELINES[project_id].done():
        raise ValueError("原调度任务尚未结束，请稍后再试")
    engine.ensure_workspace_available(project)
    # 重置下游前核对上次测试接收的源码、原型、美术及其归档，避免基于被替换的文件继续开发。
    engine.verify_confirmed_dependencies(project, "test")
    stamp = engine.now()
    with _reserve_scheduler(project_id):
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
                                   "previous_pipeline_id": previous["id"]}
            # Three.js 沿用双端简测，不引入 Defold 的动作抽查和报告要求。
            if not three:
                current["pipeline"].update(validation_policy="incremental-v1", validation_mode=validation_mode,
                                           motion_review=motion_review)
            if not three and previous["status"] == "failed":
                current["pipeline"]["defects"] = _review_defects(test)
                current["pipeline"]["previous_repair"] = True
            if not three and previous["status"] == "failed" and previous.get("motion_samples") and motion_review == "sample":
                current["pipeline"]["motion_samples"] = previous["motion_samples"]
                current["pipeline"]["inherited_samples"] = True
            change_pipeline(current, stamp, status="running", approved_at=stamp, current_stage="code",
                            run_id=None, error=None, retries={}, control_receipt=receipt)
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
        with _reserve_scheduler(project_id), edit_project(engine.STORE, project_id, expected=project) as (current, _):
            if recovery_input(current):
                current["pipeline"].update(validation_policy="incremental-v1", validation_mode=validation_mode or "auto")
            if motion_review is not None:
                current["pipeline"]["motion_review"] = motion_review
            change_pipeline(current, engine.now(), status="running", approved_at=engine.now(),
                            error=None, retries={}, control_receipt=control_receipt)
        return engine.get_project(project_id)


def stage_prompt(project: dict, stage_id: str) -> str:
    plan = project["production_plan"]
    pipeline = project.get("pipeline", {})
    origin = (project.get("source_import") or {}).get("origin", {})
    browser_test = origin.get("unity_recovery") or origin.get("three_recovery")
    if stage_id == "test":
        prompt = plan["stages"]["test"]["prompt"] if browser_test else "沿用已确认的工程生成交付包。"
        return prompt + ("\n" + pipeline["revision_brief"] if pipeline.get("revision_brief") else "")
    if stage_id == "code" and origin.get("three_recovery") and pipeline.get("revision_brief"):
        return "只在现有独立版本上返修，保留未涉及的功能和美术。与旧简报冲突时以本轮为准。\n" + pipeline["revision_brief"]
    if pipeline.get("validation_policy") == "incremental-v1" and pipeline.get("revision_brief") and stage_id in {"code", "test"}:
        previous = "参考 workflow/test.md 的上次退回意见。" if pipeline.get("previous_repair") else ""
        return previous + "保留现有功能和美术，按本轮要求返修。\n" + pipeline["revision_brief"]
    prompt = plan["stages"][stage_id]["prompt"] + "\n\n统一美术需求：\n" + plan["art_requirements"]
    if (brief := project.get("pipeline", {}).get("revision_brief")) and stage_id in {"code", "test"}:
        prompt += f"\n\n在现有工程上继续返修，保留原要求和既有功能。本次返修要求：\n{brief}"
    if stage_id == "code" and not browser_test:
        prompt += "\n历史模板中附带的测试、验收、报告要求不再执行。完成开发后由工厂准备运行目录。"
    return prompt


def _start_stage(project: dict, stage_id: str, prompt: str) -> dict:
    if stage_id == "test":
        # 旧计划可能仍有已下架的测试技能。交接不启动模型，也不加载这批资料。
        return engine.start_run(project["id"], stage_id, prompt, [], skill_mode="manual", pipeline_id=project["pipeline"]["id"])
    settings = project["production_plan"]["stages"][stage_id]
    return engine.start_run(project["id"], stage_id, prompt, settings["skill_paths"],
                            skill_mode=settings["skill_mode"], pipeline_id=project["pipeline"]["id"])


def _review_defects(run: dict) -> list[str]:
    """只从最近一次退回的服务器回执提取场景，后续缩小抽查也须复验。"""
    report = next((e["data"] for e in reversed(run["events"]) if e["type"] == "recovery_review_saved"), {})
    return report.get("defects", []) if report.get("verdict") == "REPAIR" else []


def _retry_or_repair(project: dict, stage_id: str, run: dict) -> str | None:
    """每次运行最多重试一次。测试再次失败时，整条计划最多退回代码阶段一次。"""
    # 已到达分段预算或发现空转时保留现场，调度器不能绕过限额再次自动执行。
    failure = next((item["data"] for item in reversed(run["events"]) if item["type"] == "failed"), {})
    if failure.get("error_type") in {"GraphBudgetExceeded", "GraphStalled"}:
        return None
    project_id, run_id = project["id"], run["id"]
    plan = project["pipeline"]
    retries = engine.load("projects", project_id)["pipeline"].get("retries", {})
    # 测试已经定位到实现缺陷时，重复执行只读测试无法修复。只信服务端最近的异常类型，不解析模型正文。
    needs_repair = stage_id == "test" and (_test_needs_repair(run) or _three_smoke_failed(run))
    if not needs_repair and retries.get(run_id, 0) < 1:
        update_pipeline(project_id, retries={**retries, run_id: 1})
        engine.resume_run(run_id, pipeline_id=plan["id"])
        return run_id
    if stage_id != "test" or plan.get("repair_cycles", 0) >= 1:
        return None

    # 测试图不修改上游源码。把最近三段实际报错交还给开发运行，随后重新验证下游。
    issues = _review_defects(run) if needs_repair else []
    update_pipeline(project_id, repair_cycles=1, **({"defects": issues} if issues else {}))
    failures = [item["data"].get("output", "")[-3000:] for item in run["events"]
                if item["type"] == "validation_completed" and item["data"].get("exit_code") != 0]
    prompt = (stage_prompt(project, "code")
              + ("\n请根据以下错误修复构建或运行入口。\n" if run.get("run_only") else
                 "\n独立测试未通过，请读取 workflow/test.md（若存在）及验证脚本，针对以下实际错误修复后重验：\n")
              + (run.get("error") or "") + "\n" + "\n".join(failures[-3:]))
    return _start_stage(project, "code", prompt)["id"]


def _advance_pipeline(project_id: str, scheduler: asyncio.Task) -> str | None:
    """在线程中核对归属、验收和发布。需要等待执行者时返回运行 ID，绝不在锁内等待协程。"""
    while True:
        with engine.LOCK:
            if PIPELINES.get(project_id) is not scheduler or scheduler.cancelling() or ownership_lost():
                return None
            project = engine.load("projects", project_id)
            pipeline = project["pipeline"]
            if pipeline["status"] != "running":
                return None
            stage = next((item for item in project["stages"] if item["status"] != "completed"), None)
            if stage is None:
                plan = project["production_plan"]
                if plan["auto_publish"]:
                    # 默认唯一地址，恢复发布仍走原有归属、指纹和大小门禁。
                    engine.publish_project(project_id, plan["publish_slug"] or project_id)
                update_pipeline(project_id, status="completed", error=None, completed_at=engine.now())
                return None
            run_id = stage.get("run_id")
            if not run_id:
                return _start_stage(project, stage["id"], stage_prompt(project, stage["id"]))["id"]
            if not pipeline.get("run_id") or pipeline.get("current_stage") != stage["id"]:
                # 接管手动阶段时补全计划指向。自动新建的阶段已在入队事务中同步。
                update_pipeline(project_id, current_stage=stage["id"], run_id=run_id)
            run = run_store.fields(engine.run_key(run_id), ("status", "attempt", "error"))
            if run["status"] in engine.ACTIVE:
                if run_id in engine.WORKERS:
                    return run_id
                runs.interrupt_worker(engine.STORE, run_id, run.get("attempt", 1), "阶段执行已中断，请继续全流程恢复")
                return None
            if run["status"] == "awaiting_input":
                update_pipeline(project_id, status="awaiting_input", error=None)
                return None
            if run["status"] == "awaiting_confirmation":
                engine.confirm_stage(project_id, stage["id"], "依据已确认计划自动校验并衔接下一阶段",
                                     pipeline_id=pipeline["id"])
                continue
            if run["status"] == "failed":
                retry = _retry_or_repair(project, stage["id"], engine.load("runs", run_id))
                if retry:
                    return retry
            # 项目记录和运行应在同一事务中变为完成。若不一致须停下，避免反复扫描同一阶段。
            update_pipeline(project_id, status=run["status"] if run["status"] in {"cancelled", "interrupted"} else "failed",
                            error=run.get("error") or "阶段未通过校验，请查看事件并重试")
            return None


async def drive_pipeline(project_id: str, started: asyncio.Event) -> None:
    """主循环只负责派发和等待，重试与验收使用同一个提交后派发入口。"""
    scheduler = asyncio.current_task()
    try:
        while not ownership_lost():
            run_id = await engine.run_control(_advance_pipeline, project_id, scheduler)
            started.set()
            if not run_id:
                # 线程已提交提问或中断、主循环尚未接到返回值时，另一入口可能已回答或恢复。
                with engine.LOCK:
                    if PIPELINES.get(project_id) is scheduler and not ownership_lost():
                        project = documents.read(documents.project_key(engine.STORE, project_id))
                        if project["pipeline"]["status"] == "running":
                            continue
                return
            await runs.wait_for_run(run_id)
    except asyncio.CancelledError:
        # 显式取消与服务关闭由调用方落盘，不在这里覆盖其决定。
        raise
    except OwnershipLost:
        # 旧实例仅清理本地登记。项目状态交由持锁的新实例恢复。
        return
    except Exception as error:
        with engine.LOCK:
            if PIPELINES.get(project_id) is scheduler and not ownership_lost():
                with edit_project(engine.STORE, project_id) as (project, _):
                    # 已补偿为中断的派发错误不可被调度器再次改为业务失败。
                    if project["pipeline"]["status"] == "running":
                        change_pipeline(project, engine.now(), status="failed", error=model_runtime.safe_error(error))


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
        run = (run_store.fields(engine.run_key(stage["run_id"]), ("id", "stage", "status", "motion_required"))
               if stage and stage.get("run_id") else None)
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
        if not resumable:
            # 有检查点时恢复入口会核验同一个工作区，不重复扫描所有项目。
            engine.ensure_workspace_available(project)
        attempt = pipeline.get("attempt", 1)
        receipt = {**control_receipt, "operation": "resume_task"} if control_receipt is not None else None
        with _reserve_scheduler(project_id):
            if resumable:
                engine.resume_run(run["id"], pipeline_id=pipeline["id"], model_provider=model_provider,
                                  model_id=model_id, resume_plan=True, control_receipt=receipt,
                                  **({"motion_samples": motion_samples} if motion_samples is not None else {}))
            else:
                with edit_project(engine.STORE, project_id, expected=project) as (current, _):
                    change_pipeline(current, engine.now(), status="running", attempt=attempt + 1,
                                    error=None, control_receipt=receipt)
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
        previous = _find_answer_submission(submission)
        if previous is not None:
            return previous
        run = run_store.fields(engine.run_key(run_id), (*runs.CONTROL_FIELDS, "active_spans", "interrupts",
                                                        "answer_submissions"))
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
                change_pipeline(current, stamp, status="running", error=None, current_stage=run["stage"], run_id=run_id)
        attempt = run.get("attempt", 1)

        def start():
            # 同一次派发要么同时交给执行者和调度器，要么撤回未运行的协程并保留答案。
            engine.start_worker(run_id, resume=True, attempt=attempt)
            if managed:
                launch(project["id"])

        runs.dispatch_worker(engine.STORE, run_id, attempt, start)
        return engine.load("runs", run_id)


async def shutdown_pipelines(*, persist: bool = True) -> None:
    await runs.shutdown_pipelines(engine.STORE, persist=persist)
