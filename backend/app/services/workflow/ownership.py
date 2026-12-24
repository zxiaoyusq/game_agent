"""按已读取的项目、计划和运行判定执行归属及控制目标，不进行读写或调度。"""

ACTIVE = {"queued", "running"}
OWNED = {"running", "awaiting_input", "failed", "interrupted"}
RUN_STATES = ACTIVE | {"awaiting_input", "failed", "interrupted", "cancelled"}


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


def pipeline_target(project: dict) -> dict | None:
    """项目查询只代表这条计划。草稿、已完成、未建立计划的项目没有启停目标。"""
    plan = project.get("pipeline") or {}
    if not plan.get("id") or plan.get("status") not in OWNED | {"cancelled"}:
        return None
    return {"kind": "pipeline", "project_id": project["id"], "pipeline_id": plan["id"],
            "attempt": plan.get("attempt", 1)}


def revision_source(run: dict) -> dict | None:
    """只为已签收的静态 H5 独立制作任务开放增量入口，执行前还要校验快照字节。"""
    source = run.get("source_import") or {}
    if (run.get("status") != "completed" or run.get("execution_mode") != "standalone"
            or run.get("stage") not in {"art", "code"} or run.get("runtime_only") or run.get("pipeline_id")
            or source.get("engine") != "static-web" or source.get("output_dir")):
        return None
    return next((item for item in run.get("artifacts", [])
                 if item["path"] == "releases/modified-project.zip" and not item.get("preview")), None)


def run_target(run: dict, project: dict | None = None) -> dict | None:
    """独立任务始终只影响副本；正式阶段只有仍是当前步骤时才可控制。"""
    status = run["status"]
    single = {"kind": "run", "run_id": run["id"], "attempt": run.get("attempt", 1)}
    if run.get("execution_mode") == "standalone":
        return single if status in RUN_STATES or revision_source(run) else None
    if project is None or status not in RUN_STATES | {"awaiting_confirmation"}:
        return None
    stage = next((item for item in project["stages"] if item["id"] == run["stage"]), None)
    if not stage or stage.get("run_id") != run["id"]:
        return None
    plan = project.get("pipeline") or {}
    owner = pipeline_target(project)
    if owner is not None:
        if current_run_id(project) == run["id"] and run.get("pipeline_id") in {None, plan["id"]}:
            if plan["status"] == "cancelled":
                # 网页可单独恢复已取消计划的子运行，后续控制只应影响这个新的 worker。
                at_cancel = plan.get("cancelled_run_attempt")
                if at_cancel is not None and at_cancel != single["attempt"]:
                    return single if status in RUN_STATES else None
                if status in ACTIVE | {"awaiting_input"}:
                    # 旧记录没有冻结轮次，只控制可见的单运行。新取消正在收尾时等待状态落定。
                    return single if at_cancel is None else None
            return {**owner, "run_id": run["id"], "run_attempt": single["attempt"]}
        if plan["status"] in OWNED:
            return None
    if run.get("pipeline_id") or status not in RUN_STATES:
        return None
    return single


def check_target(target: dict, project: dict, run: dict | None) -> None:
    """比较完整目标，同时校验作用范围、所属计划、当前步骤及其执行次数。"""
    current = run_target(run, project) if run is not None else pipeline_target(project)
    if current != target:
        raise ValueError("控制目标的范围、步骤或 attempt 已变化，请重新读取 control_target 并确认本次操作")
