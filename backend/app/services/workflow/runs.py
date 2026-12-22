"""本进程的运行与调度协程。协程登记、取消、恢复和关停共用同一把锁。"""

import asyncio
import threading
from collections.abc import Callable, Coroutine, Iterable
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from app.database import OwnershipLost, ownership_lost
from app.services.workflow import run_store
from app.services.workflow.ownership import ACTIVE, OWNED, check_target, current_run_id
from app.services.workflow.transitions import change_pipeline, change_status, edit_project
from app.services.workflow.workspace import run_workspace_io


LOCK = threading.RLock()
WORKERS: dict[str, asyncio.Task] = {}
# 以协程对象为键，避免同一轮人工答复替换协程后混淆归属。
# 主动停止时发起方取走轮次，接管完成回调的清理职责。
ACTIVE_ATTEMPTS: dict[asyncio.Task, int] = {}
PIPELINES: dict[str, asyncio.Task] = {}
CONTROL_FIELDS = ("id", "project_id", "stage", "status", "attempt", "pipeline_id", "execution_mode")


@dataclass(eq=False)
class _Dispatch:
    """一次控制请求可同时恢复调度器和子运行。关停期间禁止再启动在途请求。"""
    callbacks: list[Callable[..., asyncio.Event | None]] = field(default_factory=list)
    shutdown: bool | None = None  # None 正常派发，True 关停并持久化中断，False 失权仅清理。

    async def finish(self) -> None:
        if self.shutdown is False:
            return
        ready = []
        failure = None
        for dispatch in self.callbacks:
            try:
                if started := dispatch(stopping=bool(self.shutdown)):
                    ready.append(started)
            except OwnershipLost:
                raise
            except Exception as error:
                # 已补偿的关联子任务会按轮次和状态跳过，独立提交的任务仍需各自完成派发。
                failure = failure or error
        if failure:
            raise failure
        # 首次提交计划时等到首个运行可查询，不等待模型推理或整条计划完成。
        for started in ready:
            await started.wait()


_DISPATCH: ContextVar[_Dispatch | None] = ContextVar("workflow_dispatch", default=None)
_CONTROLS: set[_Dispatch] = set()


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run_key(store: Path, run_id: str) -> run_store.RunKey:
    if not run_id or any(char not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for char in run_id):
        raise ValueError("无效的运行标识")
    return run_store.key(store / "runs", run_id)


async def run_control(function, /, *args, **kwargs):
    """在线程内完成同步预检和提交，回到原事件循环再创建协程。断线也要处理已提交的派发。"""
    pending = _Dispatch()
    _CONTROLS.add(pending)
    # to_thread 继承当前上下文。主循环派发时须先还原，避免新任务继续向旧队列登记。
    token = _DISPATCH.set(pending)
    try:
        return await run_workspace_io(function, *args, **kwargs)
    finally:
        _DISPATCH.reset(token)
        _CONTROLS.discard(pending)
        await pending.finish()


def defer_dispatch(dispatch: Callable) -> bool:
    """同步入口在原事件循环可直接登记。在线程中只保存回调，不操作 asyncio 任务。"""
    pending = _DISPATCH.get()
    if pending is None:
        return False
    pending.callbacks.append(dispatch)
    return True


def schedule(coroutine: Coroutine) -> asyncio.Task:
    """事件循环拒绝登记时显式关闭尚未交给任何任务的协程。"""
    try:
        return asyncio.create_task(coroutine)
    except BaseException:
        coroutine.close()
        raise


def interrupt_worker(store: Path, run_id: str, attempt: int, reason: str) -> None:
    """仅补偿没有执行者的本轮任务。保留用户答案和幂等回执，等显式恢复再调用模型。"""
    if ownership_lost():
        return
    with LOCK:
        key = run_key(store, run_id)
        project_id = run_store.identity(key)["project_id"]
        with edit_project(store, project_id) as (project, db):
            run = run_store.fields(key, CONTROL_FIELDS, transaction=db)
            if run["status"] not in ACTIVE or run.get("attempt", 1) != attempt:
                return
            stamp = now()
            entry = {"type": "interrupted", "time": stamp, "message": reason, "data": {"attempt": attempt}}
            change_status(db, project, key, "interrupted", stamp, event_entry=entry, error=reason)
            plan = project.get("pipeline") or {}
            if (run.get("execution_mode") != "standalone" and plan.get("status") == "running"
                    and current_run_id(project) == run_id and run.get("pipeline_id") in {None, plan["id"]}):
                change_pipeline(project, stamp, status="interrupted", error=reason)


def dispatch_worker(store: Path, run_id: str, attempt: int, start: Callable) -> None:
    """提交后派发，失败时只撤销本次新登记的协程，不误停尚在收尾的旧轮次。"""
    def dispatch(*, stopping=False):
        with LOCK:
            if ownership_lost():
                raise OwnershipLost("已失去工作流执行权，不能启动新任务")
            previous = WORKERS.get(run_id)
            try:
                if deferred:
                    # 在提交和回到主循环之间，另一入口可能已经取消或恢复本运行。
                    run = run_store.fields(run_key(store, run_id), ("status", "attempt"))
                    if run["status"] != "queued" or run.get("attempt", 1) != attempt:
                        return
                if stopping:
                    interrupt_worker(store, run_id, attempt, "服务关闭，等待恢复")
                    return
                start()
            except BaseException as error:
                task = WORKERS.get(run_id)
                if task is not None and task is not previous:
                    ACTIVE_ATTEMPTS.pop(task, None)
                    WORKERS.pop(run_id)
                    task.cancel()
                if not isinstance(error, OwnershipLost):
                    interrupt_worker(store, run_id, attempt, "执行任务派发失败，已保留本次请求，请从检查点恢复")
                raise

    deferred = defer_dispatch(dispatch)
    if not deferred:
        dispatch()


def start_worker(store: Path, run_id: str, *, execute: Callable, resume: bool = False, attempt: int = 1) -> None:
    """在入队提交后登记协程。首次调度前就被取消的任务也会触发完成回调。"""
    if ownership_lost():
        raise OwnershipLost("已失去工作流执行权，不能启动新任务")
    task = schedule(execute(run_id, resume=resume))
    WORKERS[run_id] = task
    ACTIVE_ATTEMPTS[task] = attempt

    def release(done: asyncio.Task) -> None:
        # 执行函数通常自行落盘。仅在未捕获异常或首次调度前取消时检查是否留下活动记录。
        failed = done.cancelled() or done.exception() is not None
        with LOCK:
            if ACTIVE_ATTEMPTS.pop(done, None) is None or WORKERS.get(run_id) is not done:
                return
            WORKERS.pop(run_id)
            if failed:
                interrupt_worker(store, run_id, attempt, "执行协程异常退出，请从检查点恢复")

    task.add_done_callback(release)


def _release_worker(run_id: str, task: asyncio.Task) -> None:
    """旧协程退出时，同一轮人工答复也可能已经登记了新的协程。"""
    if WORKERS.get(run_id) is task:
        WORKERS.pop(run_id)


async def wait_for_run(run_id: str) -> None:
    """调度器退出不应打断阶段的检查点写入，停止运行由独立的取消逻辑处理。"""
    worker = WORKERS.get(run_id)
    if worker is not None:
        try:
            await asyncio.shield(worker)
        except asyncio.CancelledError:
            # 子任务自行中止时仍需同步运行终态。调度器本身被取消则由取消方负责收尾。
            if asyncio.current_task().cancelling():
                raise


async def stop_run_attempt(store: Path, run: dict, *, event: Callable, set_status: Callable) -> None:
    """只终止快照指向的 worker；等待其清理期间，其他入口可能已经恢复同一 run_id。"""
    run_id, attempt = run["id"], run.get("attempt", 1)
    key = run_key(store, run_id)
    with LOCK:
        current = run_store.fields(key, ("attempt", "status"))
        if current.get("attempt", 1) != attempt or current["status"] not in ACTIVE | {"awaiting_input"}:
            return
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
                # 已接管取消的收尾。模型连接清理抛错也要完成对应轮次的取消落盘。
                await asyncio.gather(task, return_exceptions=True)
            except asyncio.CancelledError:
                pass
        with LOCK:
            if stopping or WORKERS.get(run_id) is not task:
                return
            current = run_store.fields(key, ("attempt", "status"))
            if current.get("attempt", 1) != attempt or current["status"] not in ACTIVE | {"awaiting_input"}:
                return
            set_status(run_id, "cancelled", error="用户取消")
    finally:
        if task and not stopping:
            with LOCK:
                _release_worker(run_id, task)


def update_pipeline(store: Path, project_id: str, *, control_receipt: dict | None = None,
                    ended_at: str | None = None, **fields) -> dict:
    with LOCK, edit_project(store, project_id) as (project, _):
        change_pipeline(project, now(), control_receipt=control_receipt, ended_at=ended_at, **fields)
        return project


async def cancel_pipeline(store: Path, project_id: str, *, load: Callable,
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
            current = run_store.fields(run_key(store, current_id), CONTROL_FIELDS) if current_id else None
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
            # 取消只需运行归属和轮次，不在全局锁中回放整个项目的历史事件与产物。
            records = run_store.project_fields(store / "runs", {project_id}, CONTROL_FIELDS, check_workspace=True)
            runs = [run for run in records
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


def _paused_run(store: Path, run_id: str | None, db=None) -> dict:
    """只读取判断暂停点所需的字段。阶段切换中缺失运行时保留计划等待显式恢复。"""
    if not run_id:
        return {}
    try:
        return run_store.fields(run_key(store, run_id), (*CONTROL_FIELDS, "active_spans"), transaction=db)
    except FileNotFoundError:
        return {}


def interrupt_pipeline(store: Path, project_id: str, reason: str) -> None:
    """计划恢复已提交但调度器未能启动时，未派发的阶段也必须一起中断。"""
    if ownership_lost():
        return
    with LOCK, edit_project(store, project_id) as (project, db):
        plan = project["pipeline"]
        if plan["status"] != "running":
            return
        run_id = current_run_id(project)
        run = _paused_run(store, run_id, db)
        if (run.get("project_id") != project_id or run.get("execution_mode") == "standalone"
                or run.get("pipeline_id") not in {None, plan["id"]}):
            run = {}
        if run.get("status") == "awaiting_input":
            change_pipeline(project, now(), status="awaiting_input", error=None)
            return
        stamp = now()
        if run.get("status") in ACTIVE and run_id not in WORKERS:
            entry = {"type": "interrupted", "time": stamp, "message": reason, "data": {}}
            change_status(db, project, run_key(store, run_id), "interrupted", stamp, event_entry=entry, error=reason)
        change_pipeline(project, stamp, status="interrupted", error=reason)


def recover_pipelines(store: Path, projects: Iterable[dict]) -> None:
    """重启后保留人工问题；其他未完成计划显式等待继续，不重新计费启动。"""
    for project in projects:
        if project.get("pipeline", {}).get("status") == "running":
            run = _paused_run(store, current_run_id(project))
            status = "awaiting_input" if run.get("status") == "awaiting_input" else "interrupted"
            spans = run.get("active_spans") or [{}]
            last_active = spans[-1].get("end") or project["pipeline"].get("updated_at")
            update_pipeline(store, project["id"], status=status, ended_at=last_active,
                            error=None if status == "awaiting_input" else "服务重启，点击继续全流程恢复")


async def shutdown_pipelines(store: Path, *, persist: bool = True) -> None:
    """先停止调度，保留已取消的计划以及人工问题。实例失去所有权后仅做本地清理。"""
    tasks = dict(PIPELINES)
    PIPELINES.clear()
    interrupted = set()
    for project_id, task in tasks.items():
        if not task.cancelling() and task.cancel():
            interrupted.add(project_id)
    await asyncio.gather(*tasks.values(), return_exceptions=True)
    if persist:
        for project_id in interrupted.difference(PIPELINES):
            interrupt_pipeline(store, project_id, "服务关闭，等待继续全流程")


async def shutdown_workers(store: Path, *, set_status: Callable, persist: bool = True) -> None:
    """只中断本次关停主动停止的执行。丢失数据库所有权后仅清理本地任务。"""
    # 首次让出事件循环前，同时通知调度器与运行停止，避免失联后启动排队任务。
    for pending in _CONTROLS:
        pending.shutdown = persist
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
