"""低成本分项估算当前请求的文本规模，独立于供应商返回的实际计费用量。"""

import json

CONTEXT_METRICS = ("estimated_system_tokens", "estimated_user_tokens", "estimated_history_tokens",
                   "estimated_tool_tokens", "context_tool_count")


def _estimate(text: str) -> int:
    # 同时看字符数和字节数，兼顾中文、英文和代码。线上无需分词器词表或网络请求。
    return (len(text) + len(text.encode("utf-8", errors="replace")) + 6) // 7


def _json_size(value) -> int:
    # 只估算协议中的 JSON，不展开不可序列化的 SDK 对象，也不记录参数或工具正文。
    try:
        return _estimate(json.dumps(value, ensure_ascii=False))
    except (TypeError, ValueError, RecursionError):
        return 0


def estimate_request(messages, tools) -> dict[str, int]:
    """系统与首条用户消息单列，后续对话和工具回执归历史。图片单独按字节统计。"""
    system = user = history = 0
    seen_user = False
    for message in messages:
        size = _estimate(message.text)
        if message.type == "system":
            system += size
        elif message.type == "human" and not seen_user:
            user = size
            seen_user = True
        else:
            history += size
            if calls := getattr(message, "tool_calls", None):
                history += _json_size(calls)
    fields = {"estimated_system_tokens": system, "estimated_user_tokens": user, "estimated_history_tokens": history}
    # 部分适配器未提供工具定义，此时不把未知数量记成零。
    if isinstance(tools, (list, tuple)):
        fields.update(context_tool_count=len(tools), estimated_tool_tokens=_json_size(tools) if tools else 0)
    return fields
