"""用真实 MCP 提交、查询统一任务。只替换意图模型，避免离线回归消耗服务器配额。"""

import asyncio
import os
import shutil
from unittest.mock import patch

from app.services.workflow import engine, task_routing


def route_to(target: str = "code", **intent):
    """保留 TaskIntent 校验、语义约束和技能推荐，模拟一次模型返回。"""
    async def classify(project, prompt, selection):
        result = task_routing.TaskIntent(target=target, reason="按本次需求处理", **intent)
        return task_routing._route(result, project, prompt, engine.list_skills())

    return patch.object(task_routing, "classify_task", side_effect=classify)


async def wait_for_dispatch(test, client, result: dict) -> dict:
    """等到取得运行 ID、仅准备完成、等待补件或失败。模型执行留给各测试夹具。"""
    async with asyncio.timeout(12):
        while not result.get("run_id") and result["status"] in {"queued", "running"}:
            await asyncio.sleep(0.02)
            result = await test.call(client, "get_task", task_id=result["task_id"])
    return result


async def submit_and_wait(test, client, *, target="code", intent=None, **arguments):
    """提交后通过返回的 task_id 取回原始 get_task 响应，调用方核对实际状态。"""
    with route_to(target, **(intent or {})):
        result = await test.call(client, "submit_task", **arguments)
        return await wait_for_dispatch(test, client, result)


async def offline_browser(workspace):
    """复用本机离线的 Playwright 依赖，脚本和浏览器仍在真实沙箱执行。"""
    shutil.copytree(os.environ["GAME_TEST_PLAYWRIGHT_MODULES"], workspace / ".game-agent/browser/node_modules")
    return {"exit_code": 0}
