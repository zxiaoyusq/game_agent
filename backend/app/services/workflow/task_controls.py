"""为运行与全流程生成精确的控制目标，并将已鉴权的启停意图交给既有调度器。"""

from typing import Literal

from app.services.workflow import engine, ownership, pipeline, remote_actions
from app.services.workflow.ownership import check_target, pipeline_target
from app.services.workflow.submissions import describe_submission

ControlAction = Literal["cancel", "resume"]


def run_target(run: dict, project: dict | None = None) -> dict | None:
    """单次查询按需补读项目。批量查询和锁内复核使用已有快照。"""
    if (project is None and run.get("execution_mode") != "standalone"
            and run["status"] in ownership.RUN_STATES | {"awaiting_confirmation"}):
        try:
            project = engine.load("projects", run["project_id"])
        except FileNotFoundError:
            return None
    return ownership.run_target(run, project)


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
                  model_provider: str | None = None, model_id: str | None = None,
                  motion_samples: list[str] | None = None) -> tuple[dict, bool]:
    """调用方已鉴权并持有异步操作锁。控制目标过期时不回落到工作区中的其他任务。"""
    operation = action + "_task"
    # 去重绑定调用者给出的选择。省略字段沿用旧摘要；恢复后当前模型变化也不改变重试的原意。
    selection = {key: value for key, value in (("model_provider", model_provider), ("model_id", model_id))
                 if value is not None}
    if motion_samples is not None:
        if action != "resume" or target["kind"] != "pipeline":
            raise ValueError("仅恢复全流程时可调整动效抽查场景")
        selection["motion_samples"] = motion_samples
    if selection and action != "resume":
        raise ValueError("取消任务不接受模型参数")
    submission = describe_submission(request_id, scope, {"operation": operation, "target": target, **selection})
    record, replayed = await engine.run_control(_submit_control, action, target, submission, selection)
    if replayed or action == "resume":
        return record, replayed
    if target["kind"] == "pipeline":
        if record["pipeline"]["status"] == "cancelled":
            return record, False
        result = await pipeline.cancel_pipeline(target["project_id"], expected_target=target, control_receipt=submission)
    else:
        result = await engine.stop_run_attempt(record)
    return result, False


def _submit_control(action: ControlAction, target: dict, submission: dict, selection: dict) -> tuple[dict, bool]:
    """核对身份、去重、校验轮次和提交在同一个锁内，异步停止留给事件循环。"""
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
            return engine.resume_run(run["id"], control_receipt=submission, **selection), False
        if not is_pipeline or status == "cancelled":
            # 单运行的异步 worker 清理可长于连接寿命；先持久化已受理意图，重连不会再次发信号。
            remote_actions.record_operation(project_id, submission, "cancel_task")
        return (project if is_pipeline else run), False
