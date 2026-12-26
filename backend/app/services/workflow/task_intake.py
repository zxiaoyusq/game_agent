"""统一任务受理。先持久化原始输入，再异步理解和准备工程，运行状态只从执行器读取。"""

import asyncio
import hashlib
import logging
import re

from app.models.game_task import GameTask
from app.services import documents
from app.services.workflow import (
    engine, game_sources, model_runtime, project_imports, reference_inputs, remote, run_store, task_routing,
)
from app.services.workflow.activity import asset_summary
from app.services.workflow.submissions import describe_submission, find_request_record

logger = logging.getLogger(__name__)
_PENDING = {"queued", "running"}
_WAITING = {"awaiting_source", "needs_source_selection", "needs_clarification"}
_PUBLIC = ("task_id", "request_id", "project_id", "run_id", "status", "phase", "message", "created_at",
           "updated_at", "source_check", "source_upload", "recovery", "source_url", "error")


def _key(task_id: str):
    if not re.fullmatch(r"task-[a-f0-9]{64}", task_id):
        raise ValueError("任务标识无效")
    return engine.STORE / "submission_status" / "task" / f"{task_id}.json"


def _authorize(record: dict, scope: str, allowed) -> None:
    project_id = record.get("project_id")
    if record["scope"] != scope or ("*" not in allowed and project_id not in allowed):
        raise PermissionError("任务不存在或当前身份无权访问")


def _save(record: dict, **values) -> dict:
    # 业务文档在正式环境使用 PostgreSQL，离线测试复用相同的存储接口。
    updated = {**record, **values, "updated_at": engine.now()}
    documents.write(_key(record["task_id"]), updated)
    return updated


def _register(body: GameTask, scope: str, allowed, can_create: bool) -> dict:
    """请求标识按提交方隔离。事务落盘失败时，不能启动任何后台工作。"""
    if body.project_id:
        remote.require_project(body.project_id, allowed)
    elif not can_create:
        raise PermissionError("当前身份无权新建项目")
    if scope.startswith("mcp:"):
        if body.workspace:
            raise ValueError("远程提交不能指定服务器工作目录")
        reference_inputs.validate_references(engine.ROOT, scope[4:], body.references)
    payload = body.model_dump(mode="json", exclude_none=True)
    digest = describe_submission(body.request_id, scope, payload)["sha256"]
    task_id = "task-" + hashlib.sha256(f"{scope}\0{body.request_id}".encode()).hexdigest()
    key = _key(task_id)
    with engine.LOCK:
        if documents.exists(key):
            record = documents.read(key)
            _authorize(record, scope, allowed)
            if record["sha256"] != digest:
                raise ValueError("request_id 已用于不同参数，请为新任务更换标识")
            # 只有重新提交才检查补件。查询接口不会产生副作用。
            if record["status"] == "awaiting_source":
                return _save(record, status="queued", phase="preparing", message="重新检查补件")
            return record
        return _save({"task_id": task_id, "request_id": body.request_id, "scope": scope, "sha256": digest,
                      "request": payload, "project_id": body.project_id, "created_at": engine.now()},
                     status="queued", phase="submitted", message="已受理")


def task_view(task_id: str, scope: str, allowed=("*",), *, download_base: str | None = None) -> dict:
    """返回受理进度和已绑定的真实运行，不复制模型上下文或未公开的请求参数。"""
    record = documents.read(_key(task_id))
    _authorize(record, scope, allowed)
    result = {k: record[k] for k in _PUBLIC if record.get(k) is not None}
    route = record.get("route", {})
    result.update(started=bool(record.get("run_id")), goals=route.get("goals", []),
                  understanding=route.get("reason"), stage=route.get("target"))
    if run_id := record.get("run_id"):
        fields = ("id", "project_id", "stage", "status", "updated_at", "progress", "attempt", "error",
                  "visual_review", "delivery_check", "model", "provider", "asset_check", "image_budget", "image_attempts")
        run = run_store.fields(engine.run_key(run_id), fields)
        if run["project_id"] != record["project_id"]:
            raise PermissionError("任务归属不一致")
        result.update({k: v for k, v in run.items() if k in fields and k != "id" and v is not None})
        if assets := run.get("asset_check"):
            result["asset_check"] = asset_summary(assets)
        if run["status"] != "completed":
            result["control_target"] = {"kind": "run", "run_id": run_id, "attempt": run.get("attempt", 1)}
        result["phase"] = "executing" if run["status"] in _PENDING else run["status"]
        if run.get("error"):
            result["message"] = result["error"] = model_runtime.safe_error(ValueError(run["error"]))
        elif run["status"] == "completed":
            result["message"] = "执行完成，通过 get_run 查看交付与验收记录"
    elif record["status"] in _PENDING | _WAITING:
        result["control_target"] = {"kind": "task", "task_id": task_id}
    if result["status"] in _PENDING:
        result["poll_after_seconds"] = 3
    if result.get("recovery"):
        result = project_imports.with_recovery_downloads(result, authorized=True, download_base=download_base)
    return result


def cancel_submission(task_id: str, scope: str, allowed=("*",)) -> dict:
    """锁内与派发互斥。过期的准备期目标不能误取消已启动或恢复的运行。"""
    with engine.LOCK:
        record = documents.read(_key(task_id))
        _authorize(record, scope, allowed)
        if record.get("run_id"):
            raise ValueError("任务已派发，请刷新并使用最新的运行轮次取消")
        if record["status"] in _PENDING | _WAITING:
            _save(record, status="cancelled", phase="cancelled", message="已停止派发")
    return task_view(task_id, scope, allowed)


def _transition(task_id: str, **values) -> dict:
    with engine.LOCK:
        record = documents.read(_key(task_id))
        if record["status"] not in _PENDING:
            raise asyncio.CancelledError
        return _save(record, **values)


def _context(body: GameTask, scope: str) -> tuple[dict, dict, str | None]:
    """只读取选型所需信息，链接实际采集在需求明确后进行。"""
    project = engine.load("projects", body.project_id) if body.project_id else {
        "genre_id": body.genre_id, "framework_id": body.framework_id,
    }
    url = game_sources.normalize_game_url(body.source_url) if body.source_url else None
    if body.h5_export:
        if not scope.startswith("mcp:") or project.get("current_version") or project.get("source_import"):
            raise ValueError("静态导出包仅可用于尚无工程或交付的 MCP 项目")
        project["source_import"] = project_imports.standalone_h5_source(engine.ROOT, scope[4:], body.h5_export)
    elif body.source_import:
        source = body.source_import
        project["source_import"] = project_imports.inspect_project(engine.ROOT, scope, source.upload_id,
                                                                   source.project_root)
        project["source_import"]["target_engine"] = source.target_engine
    elif not body.project_id and not body.workspace and not url:
        # 裸链接跳过意图模型，不触发制作。其余链接等模型判定用途后才决定是否导入。
        link = game_sources.BRIEF_LINK.search(body.prompt)
        if link and game_sources.bare_source(body.prompt, link[0]):
            url = game_sources.normalize_game_url(link[0])
    provider = body.model_provider or "api-key"
    default = model_runtime.DEFAULT_MODEL if provider == "api-key" else model_runtime.LEGACY_CODEX_MODEL
    return project, model_runtime.validate_selection(provider, body.model_id or default), url


def _task_source(body: GameTask, context: dict, route: dict) -> tuple[str | None, str | None]:
    """网页和 MCP 共用一次链接决策。保留参考文字，绝不从中另建或替换已有工程。"""
    use = route.get("source_use", "unspecified")
    if body.project_id or body.source_import or body.workspace:
        try:
            game_sources.require_linked_project(engine.ROOT, body.prompt, context, source_use=use)
        except ValueError as error:
            return None, str(error)
        return None, None
    return game_sources.infer_brief_source(engine.ROOT, body.prompt, source_use=use)


def _prepare_project(record: dict, body: GameTask) -> dict:
    if body.project_id:
        return engine.load("projects", body.project_id)
    route = record["route"]
    action = route["target"] if route["target"] in {"code", "art"} else None
    brief = body.brief or body.prompt
    if isinstance(brief, dict):
        brief = {**brief, "idea": body.prompt or brief.get("idea", "")}
    return engine.create_project(
        body.name or body.prompt[:48] or "新游戏", brief, body.workspace, body.references,
        body.genre_id, body.framework_id, body.knowledge_paths, **record["selection"],
        request_scope=record["scope"], request_id=record["task_id"],
        source_import=body.source_import.model_dump() if body.source_import else None,
        source_url=record.get("source_url"), auto_capture=True, link_action=action,
    )


def _dispatch(task_id: str, body: GameTask, project: dict) -> None:
    """运行自己的提交收据兜底，进程在创建成功、回填编号前重启时找回同一运行。"""
    project_id = project["id"]
    with engine.LOCK:
        record = _transition(task_id, project_id=project_id, phase="dispatching")
        route = record["route"]
        previous = find_request_record(engine.STORE / "runs", record["scope"], task_id, project_id=project_id)
        if previous:
            run_id = previous["id"]
        else:
            execution = body.execution.model_dump(exclude_none=True) if body.execution else {}
            if route["target"] in {"code", "art"} and route.get("verification") == "none":
                execution.setdefault("verification", "none")
            refs = [engine.normalize_reference(path) for path in body.references]
            task_route = dict(route, task_id=task_id, autonomous=body.autonomous, image_budget=body.image_budget,
                              image_model=body.image_model, references=refs, base_run_id=body.base_run_id)
            # 链接先理解需求再取包，只有此时才能确定是否支持原包只读试玩。
            if task_route.get("runtime_only"):
                task_route["runtime_only"] = (project.get("source_import") or {}).get("engine") == "static-web"
            source = record.get("h5_source")
            if source:
                # 分派时重查，防止等待意图识别期间已有其他任务交付。
                current = engine.load("projects", project_id)
                if current.get("source_import") or current.get("current_version") or route["target"] != "code":
                    raise ValueError("当前项目已有交付或本次目标不是改代码，不能导入临时静态工程")
            run = engine.start_run(
                project_id, route["target"], body.prompt, body.skill_paths, skill_mode=body.skill_mode,
                excluded_skill_paths=body.excluded_skill_paths, request_id=task_id, request_scope=record["scope"],
                execution_mode="standalone", task_route=task_route, runtime_only=task_route.get("runtime_only", False),
                execution=execution or None, standalone_source=source, **record["selection"],
            )
            run_id = run["id"]
        _save(record, run_id=run_id, status="submitted", phase="executing", message=route["reason"])


class TaskIntake:
    """单实例工作流拥有提交队列。后台工作与客户端断开解耦，查询仅访问持久记录。"""

    def __init__(self):
        self.pending: dict[str, asyncio.Task] = {}
        self.closing = False

    def _schedule(self, record: dict):
        task_id = record["task_id"]
        if not self.closing and record["status"] in _PENDING and task_id not in self.pending:
            task = asyncio.create_task(self._process(record))
            self.pending[task_id] = task
            task.add_done_callback(lambda done: self.pending.pop(task_id, None))

    async def submit(self, body: GameTask, scope: str, allowed=("*",), can_create=True) -> dict:
        record = await asyncio.to_thread(_register, body, scope, allowed, can_create)
        self._schedule(record)
        return await asyncio.to_thread(task_view, record["task_id"], scope, allowed)

    async def _process(self, record: dict):
        task_id = record["task_id"]
        try:
            body = GameTask.model_validate(record["request"])
            if not record.get("route"):
                record = await asyncio.to_thread(_transition, task_id, status="running", phase="understanding",
                                                 message="正在理解目标与限制")
                context, selection, url = await asyncio.to_thread(_context, body, record["scope"])
                if body.prepare_only or (url and (not body.source_url or game_sources.bare_source(body.prompt, url))):
                    route = {"target": "prepare_only", "reason": "只准备工程，不启动制作或发布",
                             "skill_paths": [], "source_use": "project"}
                else:
                    route = await task_routing.classify_task(context, body.prompt, selection)
                    if body.stage and route["target"] not in _WAITING | {"prepare_only"}:
                        if route.get("read_only") and body.stage in {"art", "code"}:
                            raise ValueError("指定的执行范围与只读要求冲突")
                        route.update(target=body.stage, read_only=body.stage in {"prototype", "test"})
                        if route["read_only"]:
                            route["image_generation"] = False
                        if body.stage != "test":
                            route["runtime_only"] = False
                if not url and route["target"] != "needs_clarification" and game_sources.BRIEF_LINK.search(body.prompt):
                    url, guidance = await asyncio.to_thread(_task_source, body, context, route)
                    if guidance:
                        route.update(target="needs_clarification", reason=guidance)
                if route["target"] == "needs_clarification":
                    await asyncio.to_thread(_transition, task_id, status="needs_clarification", route=route,
                                            message=route["reason"])
                    return
                record = await asyncio.to_thread(_transition, task_id, route=route, selection=selection,
                                                 source_url=url, phase="preparing", message=route["reason"],
                                                 h5_source=context.get("source_import") if body.h5_export else None)
            while not self.closing:
                record = await asyncio.to_thread(_transition, task_id, status="running", phase="preparing")
                project = await asyncio.to_thread(_prepare_project, record, body)
                if project.get("status") != "acquiring_source":
                    break
                await asyncio.sleep(3)
            else:
                return
            if project.get("status") in _WAITING:
                extra = {key: project[key] for key in ("source_upload", "source_check", "recovery") if key in project}
                await asyncio.to_thread(_transition, task_id, status=project["status"], message=project["message"], **extra)
            elif record["route"]["target"] == "prepare_only":
                await asyncio.to_thread(_transition, task_id, project_id=project["id"], status="completed",
                                        phase="prepared", message="工程已准备好，未启动制作")
            elif not self.closing:
                await engine.run_control(_dispatch, task_id, body, project)
        except Exception as error:
            message = model_runtime.safe_error(error) if isinstance(error, (PermissionError, ValueError, FileNotFoundError)) else "受理失败，请检查服务日志"
            if not isinstance(error, (PermissionError, ValueError, FileNotFoundError)):
                logger.exception("任务受理失败，任务 %s", task_id)
            await asyncio.to_thread(_transition, task_id, status="failed", message=message, error=message)

    async def recover(self, verifier=None):
        """恢复没有完成派发的提交。已派发的运行由原检查点和运行控制接口管理。"""
        directory = engine.STORE / "submission_status" / "task"
        rows = await asyncio.to_thread(documents.read_all, directory, fields=("task_id", "status"))
        for row in rows.values():
            if row["status"] not in _PENDING:
                continue
            record = await asyncio.to_thread(documents.read, _key(row["task_id"]))
            if record["scope"].startswith("mcp:"):
                client = verifier.clients.get(record["scope"][4:]) if verifier else None
                project_id = record["project_id"]
                if not client or (not project_id and not client.can_create_projects) or (
                        project_id and "*" not in client.project_ids and project_id not in client.project_ids):
                    await asyncio.to_thread(_transition, row["task_id"], status="failed", message="提交身份已失效")
                    continue
            self._schedule(record)

    async def shutdown(self):
        self.closing = True
        await asyncio.gather(*list(self.pending.values()), return_exceptions=True)
