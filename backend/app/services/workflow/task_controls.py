"""为运行生成精确的控制目标，并将已鉴权的启停意图交给既有调度器。"""

from typing import Literal

from app.services.workflow import engine, ownership, remote_actions
from app.services.workflow.ownership import check_target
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


def _replayed(action: ControlAction, target: dict, submission: dict, run: dict | None) -> bool:
    """先识别成功收据，再核验当前轮次，避免旧操作影响新执行。"""
    scope, request_id = submission["scope"], submission["request_id"]
    previous = remote_actions.find_operation_receipt(scope, request_id)
    if previous:
        hashes = {submission["sha256"]}
        if previous["sha256"] not in hashes:
            raise ValueError("request_id 已用于不同参数，请为新操作使用新的标识")
        return True
    if run:
        # 2.x 的单运行恢复收据和 3.x 的新轮次都随运行状态在同一次写盘中登记。
        previous = next((row for row in run.get("resumptions", [])
                         if (row["scope"], row["request_id"]) == (scope, request_id)), None)
        if previous:
            hashes = {submission["sha256"]}
            if action != "resume" or target["kind"] != "run" or previous["sha256"] not in hashes:
                raise ValueError("request_id 已用于不同参数，请为新操作使用新的标识")
            return True
    return False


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
    record, replayed = await engine.run_control(_submit_control, action, target, submission, selection)
    if replayed or action == "resume":
        return record, replayed
    return await engine.stop_run_attempt(record), False


def _submit_control(action: ControlAction, target: dict, submission: dict, selection: dict) -> tuple[dict, bool]:
    """核对身份、去重、校验轮次和提交在同一个锁内，异步停止留给事件循环。"""
    with engine.LOCK:
        run = engine.load("runs", target["run_id"])
        project_id = run["project_id"]
        project = engine.load("projects", project_id)
        if _replayed(action, target, submission, run):
            return run, True
        check_target(target, project, run)
        status = run["status"]
        if status == "completed":
            raise ValueError("该任务已完成，继续修改请使用 submit_task 并传入 project_id")
        if action == "resume":
            if status == "awaiting_input":
                raise ValueError("任务正在等待用户补充，请读取 get_run 的待答问题并用 answer_questions 提交")
            return engine.resume_run(run["id"], control_receipt=submission, **selection), False
        # 单运行的异步 worker 清理可长于连接寿命；先持久化已受理意图，重连不会再次发信号。
        remote_actions.record_operation(project_id, submission, "cancel_task")
        return run, False
