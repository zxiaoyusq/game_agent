"""本进程的运行与调度协程。协程登记、取消、恢复和关停共用同一把锁。"""

import asyncio
import threading
from collections.abc import Callable, Iterable
from datetime import datetime, timezone
from pathlib import Path

from app.database import OwnershipLost, ownership_lost
from app.services.workflow import run_store
from app.services.workflow.ownership import ACTIVE, OWNED, check_target, current_run_id
from app.services.workflow.transitions import change_pipeline, edit_project


LOCK = threading.RLock()
WORKERS: dict[str, asyncio.Task] = {}
# 以协程对象为键，避免同一轮人工答复替换协程后混淆归属。
# 主动停止时发起方取走轮次，接管完成回调的清理职责。
ACTIVE_ATTEMPTS: dict[asyncio.Task, int] = {}
PIPELINES: dict[str, asyncio.Task] = {}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run_key(store: Path, run_id: str) -> run_store.RunKey:
    if not run_id or any(char not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for char in run_id):
        raise ValueError("无效的运行标识")
    return run_store.key(store / "runs", run_id)


def start_worker(run_id: str, *, execute: Callable, resume: bool = False, attempt: int = 1) -> None:
    """在入队提交后登记协程。首次调度前就被取消的任务也会触发完成回调。"""
    if ownership_lost():
        raise OwnershipLost("已失去工作流执行权，不能启动新任务")
    task = asyncio.create_task(execute(run_id, resume=resume))
    WORKERS[run_id] = task
    ACTIVE_ATTEMPTS[task] = attempt

    def release(done: asyncio.Task) -> None:
        with LOCK:
            if ACTIVE_ATTEMPTS.pop(done, None) is not None:
                _release_worker(run_id, done)

    task.add_done_callback(release)


def _release_worker(run_id: str, task: asyncio.Task) -> None:
    """旧协程退出时，同一轮人工答复也可能已经登记了新的协程。"""
    if WORKERS.get(run_id) is task:
        WORKERS.pop(run_id)


async def wait_for_run(run_id: str) -> None:
    """调度器退出不应打断阶段的检查点写入，停止运行由独立的取消逻辑处理。"""
    worker = WORKERS.get(run_id)
    if worker is None:
        raise ValueError("执行进程已中断，请从检查点继续")
    await asyncio.shield(worker)


async def stop_run_attempt(store: Path, run: dict, *, event: Callable, set_status: Callable) -> dict:
    """只终止快照指向的 worker；等待其清理期间，其他入口可能已经恢复同一 run_id。"""
    run_id, attempt = run["id"], run.get("attempt", 1)
    with LOCK:
        current = run_store.load(run_key(store, run_id))
        if current.get("attempt", 1) != attempt or current["status"] not in ACTIVE | {"awaiting_input"}:
            return current
        task = WORKERS.get(run_id)
        # 并发取消共用第一次信号，让正在释放的模型连接或临时文件完成清理。
        stopping = task is not None and task.cancelling()
        if not stopping:
            event(run_id, "cancelled", "用户已请求取消本次执行", {"attempt": attempt})
            if task:
                ACTIVE_ATTEMPTS.pop(task, None)
                task.cancel()
    try:
        if task:
            try:
                await task
            except asyncio.CancelledError:
                pass
        with LOCK:
            current = run_store.load(run_key(store, run_id))
            if (stopping or current.get("attempt", 1) != attempt or WORKERS.get(run_id) is not task
                    or current["status"] not in ACTIVE | {"awaiting_input"}):
                return current
            set_status(run_id, "cancelled", error="用户取消")
            return run_store.load(run_key(store, run_id))
    finally:
        if task and not stopping:
            with LOCK:
                _release_worker(run_id, task)


def update_pipeline(store: Path, project_id: str, *, control_receipt: dict | None = None,
                    ended_at: str | None = None, **fields) -> dict:
    with LOCK, edit_project(store, project_id) as (project, _):
        change_pipeline(project, now(), control_receipt=control_receipt, ended_at=ended_at, **fields)
        return project


async def cancel_pipeline(store: Path, project_id: str, *, load: Callable, project_runs: Callable,
                          stop_run: Callable, target_run: dict | None, expected_target: dict | None,
                          control_receipt: dict | None) -> None:
    """冻结当前流程拥有的运行与执行次数，等待旧调度器退出时不再发现新任务。"""
    with LOCK:
        project = load("projects", project_id)
        state = project.get("pipeline", {})
        if state.get("status") not in OWNED:
            raise ValueError("当前全流程没有可取消的任务")
        current_id = current_run_id(project)
        try:
            current = load("runs", current_id) if current_id else None
        except FileNotFoundError:
            # 历史计划可能缺失步骤记录，整个计划仍应能停止。
            current = None
        # 在发信号的锁内再次核对 MCP 的步骤与轮次。网页及调度器不持有 MCP 的异步锁。
        if expected_target is not None:
            check_target(expected_target, project, current if expected_target.get("run_id") else None)
        if target_run is not None:
            # 阶段入口只允许停止仍以此运行为当前步骤的流程，包括接管既有手动阶段的情况。
            if current_id != target_run["id"] or target_run.get("pipeline_id") not in {None, state["id"]}:
                raise ValueError("该运行已不是当前全流程的执行步骤，请用 get_project 读取最新流程")
            if (current is None or current.get("attempt", 1) != target_run.get("attempt", 1)
                    or current["status"] not in ACTIVE | {"awaiting_input"}):
                return
            runs = [current]
        else:
            runs = [run for run in project_runs(project_id)
                    if run.get("execution_mode") != "standalone" and run["status"] in ACTIVE | {"awaiting_input"}
                    and (run.get("pipeline_id") == state["id"]
                         or (not run.get("pipeline_id") and run["id"] == current_id))]
        receipt = {**control_receipt, "operation": "cancel_task"} if control_receipt is not None else None
        update_pipeline(store, project_id, status="cancelled", error="用户取消了全流程", control_receipt=receipt,
                        run_id=current_id, cancelled_run_attempt=current.get("attempt", 1) if current else None)
        task = PIPELINES.pop(project_id, None)
    if task:
        task.cancel()
    # 冻结后立即向原 worker 发信号，避免等待调度器退出期间遗漏实际取消。
    for run in runs:
        await stop_run(run)
    if task:
        await asyncio.gather(task, return_exceptions=True)


def _paused_run(store: Path, plan: dict, db=None) -> dict:
    """只读取判断暂停点所需的字段。阶段切换中缺失运行时保留计划等待显式恢复。"""
    run_id = plan.get("run_id")
    if not run_id:
        return {}
    try:
        return run_store.fields(run_key(store, run_id), ("status", "active_spans"), transaction=db)
    except FileNotFoundError:
        return {}


def recover_pipelines(store: Path, projects: Iterable[dict]) -> None:
    """重启后保留人工问题；其他未完成计划显式等待继续，不重新计费启动。"""
    for project in projects:
        if project.get("pipeline", {}).get("status") == "running":
            run = _paused_run(store, project["pipeline"])
            status = "awaiting_input" if run.get("status") == "awaiting_input" else "interrupted"
            spans = run.get("active_spans") or [{}]
            last_active = spans[-1].get("end") or project["pipeline"].get("updated_at")
            update_pipeline(store, project["id"], status=status, ended_at=last_active,
                            error=None if status == "awaiting_input" else "服务重启，点击继续全流程恢复")


async def shutdown_pipelines(store: Path, *, persist: bool = True) -> None:
    """先停止调度，保留已取消的计划以及人工问题。实例失去所有权后仅做本地清理。"""
    tasks = dict(PIPELINES)
    interrupted = set()
    for project_id, task in tasks.items():
        if not task.cancelling() and task.cancel():
            interrupted.add(project_id)
    await asyncio.gather(*tasks.values(), return_exceptions=True)
    with LOCK:
        for project_id, task in tasks.items():
            # 首次调度前取消不会进入协程内的 finally。新登记的调度器必须保留。
            if PIPELINES.get(project_id) is task:
                PIPELINES.pop(project_id)
            if not persist or project_id not in interrupted or project_id in PIPELINES:
                continue
            with edit_project(store, project_id) as (project, db):
                plan = project["pipeline"]
                if plan["status"] != "running":
                    continue
                # 问题可能刚落库，调度器尚未来得及把暂停状态同步给项目。
                if _paused_run(store, plan, db).get("status") == "awaiting_input":
                    change_pipeline(project, now(), status="awaiting_input", error=None)
                else:
                    change_pipeline(project, now(), status="interrupted", error="服务关闭，等待继续全流程")


async def shutdown_workers(store: Path, *, set_status: Callable, persist: bool = True) -> None:
    """只中断本次关停主动停止的执行。丢失数据库所有权后仅清理本地任务。"""
    # 首次让出事件循环前，同时通知调度器与运行停止，避免失联后启动排队任务。
    tasks = dict(WORKERS)
    interrupted = {}
    for run_id, task in tasks.items():
        if not task.cancelling() and task.cancel():
            interrupted[run_id] = ACTIVE_ATTEMPTS.pop(task, 1)
    try:
        try:
            await shutdown_pipelines(store, persist=persist)
        finally:
            # 调度器收尾失败也须等所有运行退出，才能交还目录锁。
            await asyncio.gather(*tasks.values(), return_exceptions=True)
        if not persist:
            return
        for run_id, attempt in interrupted.items():
            with LOCK:
                if WORKERS.get(run_id) is not tasks[run_id]:
                    continue
                current = run_store.fields(run_key(store, run_id), ("status", "attempt"))
                if current["status"] in ACTIVE and current.get("attempt", 1) == attempt:
                    set_status(run_id, "interrupted", error="服务关闭，等待恢复")
    finally:
        with LOCK:
            for run_id in interrupted:
                _release_worker(run_id, tasks[run_id])
