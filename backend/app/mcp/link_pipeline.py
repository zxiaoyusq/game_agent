"""MCP 请求断线后继续取得工程并启动对应任务；项目与运行收据仍使用工厂原有存储。"""

import asyncio

from app.services.workflow import engine, pipeline, submission_status
from app.services.workflow.submissions import describe_submission


class LinkPipelineRequests:
    """合并同身份、同参数的在途请求。完成后重复调用直接读取引擎的持久回执。"""

    reply_timeout = 3.0

    def __init__(self):
        self.pending = {}
        self.closing = False

    async def _run(self, arguments, action):
        # 其他项目占用浏览器时仍按当前请求继续排队，客户端断开不影响接续。
        while True:
            project = await asyncio.to_thread(engine.create_project, **arguments, auto_capture=True, link_action=action)
            if project.get("status") != "acquiring_source" or self.closing:
                break
            await asyncio.sleep(3)
        # 仅取包时传空阶段，避免触发工程恢复。即便重试返回旧项目也不授权启动任何生产任务。
        if action is None:
            if project.get("status") == "awaiting_source" and project.get("recovery"):
                return {**project, "message": "已取得原始运行包，可通过 runtime_package 下载。本次未启动恢复或生产。"}
            return project
        if project.get("link_pipeline") and project["pipeline"]["status"] == "draft":
            # 线程内持锁提交，回到服务事件循环时派发。
            project = await engine.run_control(pipeline.start_pipeline, project["id"])
        if stage := project.get("link_stage"):
            # 只执行首次创建时冻结的单项阶段。运行收据绑定项目，轮询或服务重启后重试都复用原运行。
            brief = project["brief"]
            prompt = brief if isinstance(brief, str) else "\n".join(str(value) for value in brief.values())
            run = await engine.run_control(engine.start_run, project["id"], stage, prompt, execution_mode="standalone",
                                   request_id=project["id"], request_scope="link-standalone")
            project["standalone_run"] = {key: run[key] for key in ("id", "stage", "status", "execution_mode")}
        return project

    async def submit(self, arguments, action):
        scope, request_id = arguments["request_scope"], arguments["request_id"]
        key = (scope, request_id)
        submission = describe_submission(request_id, scope, arguments)
        digest = submission["sha256"]
        if key in self.pending:
            saved, task = self.pending[key]
            if saved != digest:
                raise ValueError("request_id 已用于不同参数，请为新请求生成新的标识")
        else:
            submission_status.start_submission("source", submission)
            task = asyncio.create_task(self._run(arguments, action))
            self.pending[key] = (digest, task)

            def retire(done):
                self.pending.pop(key, None)
                submission_status.finish_submission("source", submission, done)

            task.add_done_callback(retire)
        # 请求超时或客户端断开不取消已授权的采集工作，轮询只用于查看结果。
        completed, _ = await asyncio.wait({task}, timeout=self.reply_timeout)
        if completed:
            return task.result()
        progress = "只导入原包，不启动生产" if action is None else "完成后自动执行所请求的任务"
        return {"status": "acquiring_source", "started": False, "request_id": request_id, "poll_after_seconds": 3,
                "message": f"正在取得并核验原游戏工程，{progress}。请使用相同参数重查 create_project。"}

    async def shutdown(self):
        # 采集已在线程中处理；停机时等待它发布完整收据，再由现有停机流程回收已启动的阶段。
        self.closing = True
        await asyncio.gather(*(task for _, task in list(self.pending.values())), return_exceptions=True)
