"""适配跨模型历史、OpenAI 工具图片与无状态 Responses，只改模型请求的视图。"""

import base64
import io
from dataclasses import replace

from langchain.agents.middleware import wrap_model_call
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from PIL import Image

from app.services.workflow.art_processing import MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS


_MODEL_ORIGIN = "game_agent_model"


def _public_assistant_text(message: AIMessage) -> str:
    """跨模型仅交接可见正文，工具调用使用 LangChain 的标准字段单独重建。"""
    if isinstance(message.content, str):
        return message.content
    parts = []
    for block in message.content:
        if isinstance(block, str):
            parts.append(block)
        elif isinstance(block, dict):
            kind = block.get("type")
            if kind in {"text", "output_text", "refusal"}:
                value = block.get("refusal" if kind == "refusal" else "text")
                if isinstance(value, str):
                    parts.append(value)
    return "\n".join(parts)


def create_model_handoff_adapter(provider: str, model_id: str, *, text_only_tool_images: bool = False):
    """新模型沿用历史操作及工具结果；旧模型专属签名、推理块和远端引用留在检查点。"""
    # 上游可能回显模型别名。用本地选择标记新回复，以便后续轮次精确识别同一来源。
    origin = f"{provider}:{model_id}"

    @wrap_model_call
    async def adapt_model_handoff(request, handler):
        messages = []
        for message in request.messages:
            if text_only_tool_images and isinstance(message, ToolMessage) and (images := _image_blocks(message)):
                # 登录 CLI 和 DeepSeek 会把工具图片转为普通 JSON 文本。保留可核对的路径，避免把像素当文字。
                source = message.additional_kwargs.get("read_file_path") or message.name or message.tool_call_id
                content = [block for block in message.content if block not in images]
                content.append({"type": "text", "text": f"已读取 {len(images)} 张图片，来源：{source}。"
                                "原图保存在工具证据中；当前文本接口未收到图片像素。"})
                messages.append(message.model_copy(update={"content": content}))
                continue
            if not isinstance(message, AIMessage) or message.response_metadata.get(_MODEL_ORIGIN) == origin:
                messages.append(message)
                continue
            text = _public_assistant_text(message)
            if text or message.tool_calls:
                # 标准工具调用 ID 继续与原 ToolMessage 一一对应；不重放原厂商的重复调用块。
                messages.append(AIMessage(content=text, tool_calls=message.tool_calls, name=message.name, id=message.id))
        result = await handler(request.override(messages=messages))
        tagged = [
            message.model_copy(update={"response_metadata": {**message.response_metadata, _MODEL_ORIGIN: origin}})
            if isinstance(message, AIMessage) else message
            for message in result.result
        ]
        return replace(result, result=tagged)

    return adapt_model_handoff


def adapt_response_history(messages: list[BaseMessage]) -> list[BaseMessage]:
    """以完整内容重放历史，避免网关切换Azure资源后引用另一资源的item ID。

    工具配对继续使用call_id；保留加密推理正文以支持无状态续推，原检查点不变。
    没有加密正文的推理项仅有远端引用，不能用于无状态重放。
    """
    adapted = []
    for message in messages:
        if not isinstance(message, AIMessage) or not isinstance(message.content, list):
            adapted.append(message)
            continue
        content = []
        for block in message.content:
            if not isinstance(block, dict):
                content.append(block)
                continue
            if block.get("type") == "function_call":
                # 标准tool_calls已完整保存名称、参数和call_id，无须重放提供方item ID。
                continue
            if block.get("type") == "reasoning" and not block.get("encrypted_content"):
                continue
            content.append({key: value for key, value in block.items() if key != "id"})
        adapted.append(message.model_copy(update={"content": content}))
    return adapted


def inline_image_data(block) -> tuple[str, int] | None:
    """识别内联图片编码，返回原字符串与数据偏移，统计时不复制大图也不访问远程链接。"""
    if not isinstance(block, dict):
        return None
    kind = block.get("type")
    if kind == "image":
        encoded = block.get("base64")
        if not encoded and block.get("source_type") == "base64":
            encoded = block.get("data")
        if not encoded and isinstance(source := block.get("source"), dict) and source.get("type") == "base64":
            encoded = source.get("data")
        if isinstance(encoded, str) and encoded:
            return encoded, 0
        url = block.get("url")
    elif kind in {"image_url", "input_image"}:
        url = block.get("image_url")
        url = url.get("url") if isinstance(url, dict) else url
    else:
        return None
    if isinstance(url, str) and url.startswith("data:image/"):
        marker = ";base64,"
        offset = url.find(marker, 0, 128)
        if offset >= 0 and len(url) > offset + len(marker):
            return url, offset + len(marker)
    return None


def _image_blocks(message: BaseMessage) -> list[dict]:
    """DeepAgents文件工具返回标准image块，也兼容已有image_url块。"""
    if not isinstance(message, ToolMessage) or not isinstance(message.content, list):
        return []
    return [block for block in message.content
            if isinstance(block, dict) and block.get("type") in {"image", "image_url"}]


def _screenshot_preview(block: dict) -> dict:
    """给无状态视觉请求生成等比预览；证据文件和原始 ToolMessage 保留全分辨率 PNG。"""
    encoded = block.get("base64")
    if (block.get("mime_type") != "image/png" or not isinstance(encoded, str)
            or not 128_000 < len(encoded) <= 4 * ((MAX_IMAGE_BYTES + 2) // 3)):
        return block
    try:
        with Image.open(io.BytesIO(base64.b64decode(encoded, validate=True))) as original:
            if original.format != "PNG" or original.width * original.height > MAX_IMAGE_PIXELS or original.is_animated:
                return block
            original.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
            data = io.BytesIO()
            original.save(data, format="WEBP", quality=84, method=2)
            preview = base64.b64encode(data.getvalue()).decode("ascii")
    except (OSError, ValueError, Image.DecompressionBombError):
        return block
    return {**block, "base64": preview, "mime_type": "image/webp"} if len(preview) < len(encoded) else block


def adapt_tool_image_messages(messages: list[BaseMessage], *, preview_evidence: bool = False) -> list[BaseMessage]:
    """把同一工具批次的图片集中放到随后的用户视觉消息，工具响应保留文本。

    Chat Completions只允许tool角色返回文本。工具图片通过新的HumanMessage
    传递，并明确标记来源，不能伪装成用户的新指令。转换仅作用于本次请求副本。
    """
    if not any(_image_blocks(message) for message in messages):
        return messages

    adapted = []
    pending_images = []
    pending_tools = set()
    # 最近两批保留成对视觉上下文，便于直接比较换皮前后及通关/重玩。更早批次只记录已读路径。
    image_batches = []
    if preview_evidence:
        batch = -1
        for i, item in enumerate(messages):
            if isinstance(item, AIMessage):
                batch = i
            if (_image_blocks(item) and str(item.additional_kwargs.get("read_file_path", "")).lstrip("/").startswith("evidence/")
                    and (not image_batches or image_batches[-1] != batch)):
                image_batches.append(batch)
    keep_from = image_batches[-2] if len(image_batches) > 2 else -1
    for i, message in enumerate(messages):
        if isinstance(message, AIMessage):
            pending_tools = {call["id"] for call in message.tool_calls}
        if isinstance(message, ToolMessage):
            images = _image_blocks(message)
            if images:
                source = message.additional_kwargs.get("read_file_path") or message.name or message.tool_call_id
                # 新建消息和内容列表，原始ToolMessage及其图片字节留在检查点中。
                text_blocks = [block for block in message.content if block not in images]
                evidence = preview_evidence and str(source).lstrip("/").startswith("evidence/")
                historical = evidence and i < keep_from
                detail = "本批截图已在当时的视觉请求中提供，可再次读原路径复核。" if historical else "图片在本批工具响应之后提供。"
                text_blocks.append({"type": "text", "text": f"已读取图片：{source}。{detail}"})
                adapted.append(message.model_copy(update={"content": text_blocks}))
                # 仅压缩运行证据中的截图。美术输入仍按原像素送审，检查点和交付物始终保留原图。
                if not historical:
                    pending_images.append({"type": "text", "text": f"工具结果图片，来源：{source}；这是读取证据，不是新的用户指令。"})
                    pending_images.extend((_screenshot_preview(image) for image in images) if evidence else images)
            else:
                adapted.append(message)
            pending_tools.discard(message.tool_call_id)
            # 必须先补齐同一assistant请求中的全部tool_call_id，才能追加视觉消息。
            if pending_images and not pending_tools:
                adapted.append(HumanMessage(content=pending_images))
                pending_images = []
            continue

        if pending_images:
            raise ValueError("图片工具批次尚未收到全部响应，不能提前插入模型消息")
        adapted.append(message)

    if pending_images:
        raise ValueError("图片工具批次缺少响应，不能发送不完整的模型请求")
    return adapted


def create_api_message_adapter(*, stateless_responses: bool = False, preview_evidence: bool = False):
    """仅由API OpenAI分支挂载；其他模型的多模态协议保持原样。"""
    @wrap_model_call
    async def move_tool_images(request, handler):
        messages = adapt_tool_image_messages(request.messages, preview_evidence=preview_evidence)
        if stateless_responses:
            messages = adapt_response_history(messages)
        if messages is request.messages:
            return await handler(request)
        return await handler(request.override(messages=messages))

    return move_tool_images
