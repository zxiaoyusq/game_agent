"""工作流服务的单实例所有权、启动恢复和退出顺序。"""

import asyncio
import logging
import os
from contextlib import AsyncExitStack, asynccontextmanager, contextmanager
from pathlib import Path

from app import database
from app.config import prepare_knowledge_directories
from app.services import documents
from app.services.knowledge import KnowledgeIndexError
from app.services.production_library import import_production_library
from app.services.skill_library import import_skill_library
from app.services.workflow import engine, run_postgres, run_store
from app.services.workflow.checkpoint_store import checkpoint_pool, setup_postgres_checkpoints


@contextmanager
def own_workflow_store(directory: Path):
    """在实际工作流目录上持有独占锁；进程异常退出也由内核释放。"""
    import fcntl

    directory.mkdir(parents=True, exist_ok=True)
    # 锁住目录本身，端口和路径别名不会影响互斥，也没有可被误删的锁文件。
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise RuntimeError(
                f"工作流数据目录已由另一个后端实例使用，已拒绝启动，本实例不会恢复或停止任务：{directory}"
            ) from error
        yield
    finally:
        os.close(fd)


async def _monitor_owner(owner: database.WorkflowOwner, stop: asyncio.Event) -> None:
    """持锁会话与业务池独立。断开后停止执行，交由后续实例恢复未完成状态。"""
    while not stop.is_set():
        if not await asyncio.to_thread(owner.ping):
            logging.getLogger("uvicorn.error").error("工作流持锁连接已断开，停止执行并拒绝新请求")
            await engine.shutdown_workers(persist=False)
            return
        try:
            await asyncio.wait_for(stop.wait(), timeout=2)
        except TimeoutError:
            continue


async def _shutdown_workers() -> None:
    if database.ownership_lost():
        await engine.shutdown_workers(persist=False)
    else:
        await engine.shutdown_workers()


async def _recover_store() -> None:
    """先导入资料，再恢复未完成任务及工作区回写。启动失败时仍由外层归还锁。"""
    # 损坏分类保留原索引等待修复，其余分类和服务仍可使用。
    try:
        import_skill_library()
    except KnowledgeIndexError as error:
        logging.getLogger("uvicorn.error").error("跳过技能库启动导入：%s", error)
    import_production_library(skip_damaged=True)
    engine.recover_interrupted_runs()
    from app.services.workflow.unity_writeback import recover_prepared

    # 等恢复线程真正结束，避免启动被取消时在后台继续写入已经交还的目录。
    await engine.run_workspace_io(recover_prepared)


@asynccontextmanager
async def backend_lifespan(app, *, mcp_app=None, monitor=None):
    """先预检配置和两把锁，最后依次关停任务、数据库连接池、持锁会话和工作流目录。"""
    offline = database.offline_test_mode()
    if not offline:
        database.require_postgres_dsn()
    async with AsyncExitStack() as stack:
        stack.enter_context(own_workflow_store(engine.STORE))
        owner = None
        if not offline:
            # 第二实例未取得持锁会话时不能初始化业务表、恢复任务或关闭第一实例的池。
            owner = stack.enter_context(database.own_postgres_store(schema=run_postgres.SCHEMA))
            stack.push_async_callback(engine.run_workspace_io, database.close_pools)
            await engine.run_workspace_io(_prepare_postgres, app)
            await stack.enter_async_context(checkpoint_pool(owner))
            logging.getLogger("uvicorn.error").info("后端使用 PostgreSQL 保存业务数据和工作流检查点")
            prepare_knowledge_directories()
        await _recover_store()
        if mcp_app is not None:
            await stack.enter_async_context(mcp_app.lifespan(app))
        # 逆序退出；其中一步清理失败时，仍会执行其余清理，最后才释放目录锁。
        stack.push_async_callback(_shutdown_workers)
        if mcp_app is not None:
            stack.push_async_callback(mcp_app.state.image_jobs.shutdown)
            await engine.run_workspace_io(mcp_app.state.image_jobs.recover)
            await monitor.load_catalog()
        if owner is not None:
            await engine.run_workspace_io(_activate_postgres)
            stop = asyncio.Event()
            monitor_task = asyncio.create_task(_monitor_owner(owner, stop))
        if app is not None and (intake := getattr(app.state, "task_intake", None)):
            stack.push_async_callback(intake.shutdown)
            await intake.recover(app.state.task_mcp_verifier)
        try:
            yield
        finally:
            if owner is not None:
                stop.set()
                await monitor_task


def _prepare_postgres(app) -> None:
    """只在持锁后初始化。LangGraph 表的版本由官方检查点实现管理。"""
    with database.connection(documents.SCHEMA) as db:
        documents.setup(db)
    run_store.setup_postgres()
    setup_postgres_checkpoints()
    app.state.auth_store.setup()
    app.state.game_report_store.setup()
    app.state.mcp_activity.setup()
    if app.state.task_image_jobs is not None:
        app.state.task_image_jobs.setup()


def _activate_postgres() -> None:
    with database.connection(documents.SCHEMA) as db:
        documents.activate(db)
