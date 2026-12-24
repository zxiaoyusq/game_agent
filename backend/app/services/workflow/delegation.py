"""同一次运行中的子任务标识。只隔离日志和私有文件，不改模型协议或工作区。"""

from contextvars import ContextVar
from hashlib import sha256

from langgraph.config import get_config


# LangGraph 的子图流和父图 task 节点使用同一个检查点命名空间。
# 模型请求、工具回执通过各自的异步调用链发出，不能靠事件到达顺序推断归属。
current = ContextVar("workflow_subagent", default="")


def identifier(namespace: str) -> str:
    """检查点标识只用于配对，日志和磁盘中均不使用原始路径。"""
    return sha256(namespace.encode()).hexdigest()[:24]


async def delegate(request, handler, slots):
    """委派期间不占文件锁，子图按实际工具逐次申请同一把锁。"""
    async with slots:
        token = current.set(identifier(get_config()["configurable"]["checkpoint_ns"]))
        try:
            return await handler(request)
        finally:
            current.reset(token)


def scope_event(kind: str, data: dict) -> dict:
    """并行子图可能使用相同的工具编号。仅在运行事件副本中加前缀，保留模型、图片服务的计费编号。"""
    scope = data.get("subagent_id") or current.get()
    if not scope:
        return data
    result = {**data, "subagent_id": scope}
    if "graph_step" in result:
        result["subagent_step"] = result.pop("graph_step")
    if kind in {"tool_started", "tool_error", "file_written", "interpreter_read", "interpreter_completed"}:
        if result.get("call_id"):
            result["call_id"] = f"{scope}/{result['call_id']}"
    if kind in {"model_completed", "graph_update"}:
        message = result
        if kind == "graph_update":
            message = result["message"] = dict(result["message"])
        if message.get("tool_call_id"):
            message["tool_call_id"] = f"{scope}/{message['tool_call_id']}"
        if message.get("tool_calls"):
            message["tool_calls"] = [
                {**call, "id": f"{scope}/{call['id']}"} if call.get("id") else call
                for call in message["tool_calls"]
            ]
    return result
