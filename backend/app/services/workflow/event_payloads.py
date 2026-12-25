"""为运行日志保留公开输出、调用配对和写入凭据，大对象由检查点及归档负责保存。"""

import hashlib


def _text(content, limit: int) -> str:
    """只取可展示的文本块，不序列化图片、供应商推理块和结构化工具正文。"""
    if isinstance(content, str):
        return content[:limit]
    parts = []
    for block in content if isinstance(content, list) else ():
        if not isinstance(block, dict) or block.get("type") not in {"text", "output_text"}:
            continue
        value = block.get("text")
        if isinstance(value, str) and value:
            parts.append(value[:limit])
            limit -= len(parts[-1]) + 1
            if limit <= 0:
                break
    return "\n".join(parts)


def _calls(calls) -> list[dict]:
    """工具请求只记录界面需要的定位字段。写入内容保存摘要，成功回执仍须另行配对。"""
    result = []
    for call in calls or ():
        if not isinstance(call, dict) or not isinstance(call.get("name"), str):
            continue
        if call["name"] == "eval":
            result.append({"id": call.get("id"), "name": "eval", "args": {}})
            continue
        args = call.get("args")
        args = args if isinstance(args, dict) else {}
        fields = {}
        for key in ("file_path", "path", "member", "destination", "command", "pattern", "query", "directory", "output_path"):
            value = args.get(key)
            if isinstance(value, str):
                fields[key] = value[:4096]
            elif key == "command" and isinstance(value, list):
                fields[key] = [arg[:256] for arg in value[:32] if isinstance(arg, str)]
        if isinstance(args.get("todos"), list):
            fields["todos"] = [{key: item[key][:500] for key in ("status", "content") if isinstance(item.get(key), str)}
                               for item in args["todos"][:50] if isinstance(item, dict)]
        record = {"id": call.get("id"), "name": call["name"], "args": fields}
        if call["name"] == "write_file" and isinstance(args.get("content"), str):
            record["content_sha256"] = hashlib.sha256(args["content"].encode()).hexdigest()
        result.append(record)
    return result


def compact_event(kind: str, data: dict) -> dict:
    """只缩减新增的高频模型和图事件；不改变图状态、用量、人工回答及真实工具结果。"""
    if kind == "model_completed":
        # 图更新到来前，任务查询仍可读到最近一次模型输出和完整用量。
        return {**data, "content": _text(data.get("content"), 4000), "tool_calls": _calls(data.get("tool_calls"))}
    message = data.get("message")
    if kind != "graph_update" or not isinstance(message, dict):
        return data
    summary = {key: message[key] for key in ("type", "id", "name", "tool_call_id", "status") if key in message}
    if message.get("type") == "tool" and message.get("name") == "inspect_bundle":
        # 命中上下文只进入私有检查点。定位摘要由 bundle_inspected 记录。
        summary["content"] = "已返回代码定位结果" if message.get("status") == "success" else "代码定位未完成"
        return {**data, "message": summary}
    if message.get("type") == "tool" and message.get("name") == "eval":
        # 分析结果可能包含附件正文。只向活动记录提供状态，实际摘要留在本轮图中。
        summary["content"] = "批量分析已完成" if message.get("status") == "success" else "批量分析未完成"
        return {**data, "message": summary}
    summary["content"] = _text(message.get("content"), 16000 if message.get("type") == "ai" else 4000)
    if message.get("tool_calls"):
        summary["tool_calls"] = _calls(message["tool_calls"])
    # 保留识别旧运行内部摘要所需的单个路径，其他供应商私有字段不进入事件日志。
    evicted = (message.get("additional_kwargs") or {}).get("lc_evicted_to")
    if isinstance(evicted, str):
        summary["additional_kwargs"] = {"lc_evicted_to": evicted[:1024]}
    return {**data, "message": summary}
