"""任务级生图预算。使用运行事件同一事务更新，子任务、并发调用、恢复均共享。"""

from langgraph.types import interrupt

from app.services.workflow.workspace import run_workspace_io


class GenerationStopped(ValueError):
    """本次任务禁止再请求生图。"""


class BudgetExceeded(ValueError):
    """上游请求发出前耗尽预算。"""


def charge(current: dict, data: dict) -> dict:
    """调用方持有运行写锁。计数与事件同时提交，避免并发请求读到相同的剩余额度。"""
    if current.get("image_budget") is None:
        return {}
    if current["image_budget"] == 0 or current.get("image_budget_declined"):
        raise GenerationStopped("本次任务已停止生图")
    used = current.get("image_attempts", 0)
    limit = current["image_budget"]
    if used >= limit:
        if not data.get("approved_extra"):
            raise BudgetExceeded(f"已使用 {used} 次生图请求额度")
        limit += 1
    return {"image_attempts": used + 1, "image_budget": limit}


async def begin(emit, details: dict) -> bool:
    """只有真实人工回复才能放宽预算，自主模式不能代用户追加费用。"""
    try:
        await run_workspace_io(emit, "image_generation_started", "开始通过工程图片 API 生产美术", details)
    except GenerationStopped:
        return False
    except BudgetExceeded as error:
        choice = interrupt({"kind": "clarification", "question": f"{error}，是否允许再请求一次？",
                            "context": f"目标文件 {details['destination']}。追加仅限本次调用。",
                            "options": ["追加 1 次", "停止生图"]})
        if choice != "追加 1 次":
            await run_workspace_io(emit, "image_budget_declined", "用户未批准追加生图额度", {})
            return False
        await run_workspace_io(emit, "image_generation_started", "用户已批准本次追加请求",
                               {**details, "approved_extra": True})
    return True
