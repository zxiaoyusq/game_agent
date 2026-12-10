"""为运行与全流程生成精确的控制目标，并将已鉴权的启停意图交给既有调度器。"""

from typing import Literal

from app.services.workflow import engine, pipeline, remote_actions
from app.services.workflow.submissions import describe_submission

ControlAction = Literal["cancel", "resume"]
RUN_STATES = engine.ACTIVE | {"awaiting_input", "failed", "interrupted", "cancelled"}


def pipeline_target(project: dict) -> dict | None:
    """项目查询只代表这条计划。草稿、已完成、未建立计划的项目没有启停目标。"""
    plan = project.get("pipeline") or {}
    if not plan.get("id") or plan.get("status") not in pipeline.OWNED | {"cancelled"}:
        return None
    return {"kind": "pipeline", "project_id": project["id"], "pipeline_id": plan["id"],
            "attempt": plan.get("attempt", 1)}


def run_target(run: dict, project: dict | None = None) -> dict | None:
    """独立任务始终只影响副本；正式阶段只有仍是当前步骤时才可控制。"""
    status = run["status"]
    if status not in RUN_STATES | {"awaiting_confirmation"}:
        return None
    single = {"kind": "run", "run_id": run["id"], "attempt": run.get("attempt", 1)}
    if run.get("execution_mode") == "standalone":
        return single if status in RUN_STATES else None
    if project is None:
        try:
            project = engine.load("projects", run["project_id"])
        except FileNotFoundError:
            return None
    stage = next((item for item in project["stages"] if item["id"] == run["stage"]), None)
    if not stage or stage.get("run_id") != run["id"]:
        return None
    plan = project.get("pipeline") or {}
    owner = pipeline_target(project)
    if owner is not None:
        if pipeline.current_run_id(project) == run["id"] and run.get("pipeline_id") in {None, plan["id"]}:
            if plan["status"] == "cancelled":
                # 网页可单独恢复已取消计划的子运行，后续控制只应影响这个新的 worker。
                at_cancel = plan.get("cancelled_run_attempt")
                if at_cancel is not None and at_cancel != single["attempt"]:
                    return single if status in RUN_STATES else None
                if status in engine.ACTIVE | {"awaiting_input"}:
                    # 旧记录没有冻结轮次，只控制可见的单运行。新取消正在收尾时等待状态落定。
                    return single if at_cancel is None else None
            return {**owner, "run_id": run["id"], "run_attempt": single["attempt"]}
        if plan["status"] in pipeline.OWNED:
            return None
    if run.get("pipeline_id") or status not in RUN_STATES:
        return None
    return single


def check_target(target: dict, project: dict, run: dict | None) -> None:
    """比较完整目标，同时校验作用范围、所属计划、当前步骤及其执行次数。"""
    current = run_target(run, project) if run is not None else pipeline_target(project)
    if current != target:
        raise ValueError("控制目标的范围、步骤或 attempt 已变化，请重新读取 control_target 并确认本次操作")


def _legacy_payloads(action: ControlAction, target: dict) -> list[dict]:
    """按旧入口原样计算摘要。旧运行取消可能已经联动整条计划，重放只读取当前状态。"""
    payloads = []
    if target["kind"] == "pipeline" and target["attempt"] != 1:
        return []
    if target["kind"] == "pipeline" and not target.get("run_id"):
        payloads.append({"operation": action + "_pipeline", "project_id": target["project_id"]})
    if action == "cancel" and target.get("run_id"):
        attempt = target.get("run_attempt", target["attempt"])
        payloads.append({"operation": "cancel_run", "run_id": target["run_id"], "expected_attempt": attempt})
    return payloads


def _replayed(action: ControlAction, target: dict, submission: dict, run: dict | None, *, allow_legacy: bool) -> bool:
    """先识别成功收据，再核验当前轮次，避免已受理的旧操作跟随恢复后的新执行。"""
    scope, request_id = submission["scope"], submission["request_id"]
    previous = remote_actions.find_operation_receipt(scope, request_id)
    if previous:
        hashes = {submission["sha256"]}
        if allow_legacy:
            hashes.update(describe_submission(request_id, scope, payload)["sha256"]
                          for payload in _legacy_payloads(action, target))
        if previous["sha256"] not in hashes:
            raise ValueError("request_id 已用于不同参数，请为新操作使用新的标识")
        return True
    if run:
        # 2.x 的单运行恢复收据和 3.x 的新轮次都随运行状态在同一次写盘中登记。
        previous = next((row for row in run.get("resumptions", [])
                         if (row["scope"], row["request_id"]) == (scope, request_id)), None)
        if previous:
            hashes = {submission["sha256"]}
            if allow_legacy:
                hashes.add(describe_submission(request_id, scope, {"run_id": run["id"]})["sha256"])
            if action != "resume" or target["kind"] != "run" or previous["sha256"] not in hashes:
                raise ValueError("request_id 已用于不同参数，请为新操作使用新的标识")
            return True
    return False


def _bound_run(project_id: str, run_id: str) -> dict:
    """调用者只能看到已授权项目的步骤，其他项目和未知运行返回同一结果。"""
    try:
        run = engine.load("runs", run_id)
    except FileNotFoundError:
        run = None
    if run is None or run["project_id"] != project_id:
        raise ValueError("步骤归属已失效，请重新读取 get_project")
    return run


async def perform(action: ControlAction, target: dict, request_id: str, scope: str, *,
                  model_provider: str | None = None, model_id: str | None = None) -> tuple[dict, bool]:
    """调用方已鉴权并持有异步操作锁。控制目标过期时不回落到工作区中的其他任务。"""
    operation = action + "_task"
    # 去重绑定调用者给出的选择。省略字段沿用旧摘要；恢复后当前模型变化也不改变重试的原意。
    selection = {key: value for key, value in (("model_provider", model_provider), ("model_id", model_id))
                 if value is not None}
    if selection and action != "resume":
        raise ValueError("取消任务不接受模型参数")
    submission = describe_submission(request_id, scope, {"operation": operation, "target": target, **selection})
    with engine.LOCK:
        is_pipeline = target["kind"] == "pipeline"
        if is_pipeline:
            project_id = target["project_id"]
            run = _bound_run(project_id, target["run_id"]) if target.get("run_id") else None
        else:
            run = engine.load("runs", target["run_id"])
            project_id = run["project_id"]
        project = engine.load("projects", project_id)
        plan = project.get("pipeline") or {}
        if is_pipeline and plan.get("id") != target["pipeline_id"]:
            raise ValueError("全流程标识已失效，请重新读取 get_project")
        if _replayed(action, target, submission, run, allow_legacy=not selection):
            return (project if is_pipeline else run), True
        check_target(target, project, run)
        status = plan["status"] if is_pipeline else run["status"]
        if action == "resume":
            if status == "awaiting_input" or (is_pipeline and run and run["status"] == "awaiting_input"
                                              and status == "running"):
                raise ValueError("任务正在等待用户补充，请读取 get_run 的待答问题并用 answer_questions 提交")
            if is_pipeline:
                return pipeline.resume_pipeline(project_id, control_receipt=submission, **selection), False
            result = engine.resume_run(run["id"], control_receipt=submission, **selection)
            remote_actions.record_operation(project_id, submission, operation)
            return result, False
        if not is_pipeline or status == "cancelled":
            # 单运行的异步 worker 清理可长于连接寿命；先持久化已受理意图，重连不会再次发信号。
            remote_actions.record_operation(project_id, submission, operation)
            if is_pipeline:
                return project, False

    if is_pipeline:
        result = await pipeline.cancel_pipeline(project_id, expected_target=target, control_receipt=submission)
    else:
        # 已限定为单运行，直接取消这个 worker，杜绝归属变更后意外扩大为整条计划。
        result = await engine.stop_run_attempt(run)
    return result, False
