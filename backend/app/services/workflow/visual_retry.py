"""用同一运行的模型传输记录判断何时启用高画质图片副本。"""

import io

from PIL import Image

from app.services.workflow.art_processing import decode_art_image


_TRANSPORT_ERRORS = {
    "OpenAIConnectionError", "OpenAITimeoutError", "AnthropicConnectionError", "AnthropicTimeoutError",
    "StreamChunkTimeoutError", "ModelConnectionError", "ModelTimeoutError",
    "APIConnectionError", "APITimeoutError", "NetworkError", "RemoteProtocolError",
    "ConnectError", "ReadError", "WriteError", "ConnectionError", "ConnectionResetError",
    "ConnectionAbortedError", "ConnectionRefusedError", "BrokenPipeError",
    "TimeoutError", "TimeoutException", "ConnectTimeout", "ReadTimeout", "WriteTimeout", "PoolTimeout",
}
_NON_RETRYABLE = {
    "SSLCertVerificationError", "AuthenticationError", "PermissionDeniedError",
    "OpenAIAuthenticationError", "OpenAIPermissionDeniedError", "OpenAIRateLimitError",
    "AnthropicAuthenticationError", "AnthropicPermissionDeniedError", "AnthropicRateLimitError",
    "ModelAuthenticationError", "ModelPermissionDeniedError", "ModelRateLimitError", "RateLimitError",
}


def _transport_failed(data: dict) -> bool:
    """优先识别实际 HTTP 状态。鉴权、限流等响应即使被 SDK 包装也不能触发降级。"""
    if data.get("http_status") is not None:
        return data["http_status"] in (408, 504)
    causes = data.get("error_cause_types") or []
    names = [data.get("error_type"), *(causes if isinstance(causes, list) else [])]
    names = {name.rsplit(".", 1)[-1] for name in names if isinstance(name, str)}
    # 某些代理只留下异常链，证书校验或鉴权错误不能因恰好包装成 ConnectError 而误触发。
    if names & _NON_RETRYABLE:
        return False
    return bool(names & _TRANSPORT_ERRORS)


def _is_preparing(event: dict) -> bool:
    # 恢复前的额度登记和提醒不会调用模型。自动续段已推进检查点，不能借用旧图步的错误。
    kind, data = event.get("type"), event.get("data") or {}
    return (kind in {"runtime_checked", "graph_budget_warning"}
            or (kind == "graph_segment_started" and data.get("segment") == 1)
            or (kind == "phase_started" and data.get("phase") == "preparing"))


def _api_model(data: dict, model_id: str) -> bool:
    return data.get("provider") == "api-key" and data.get("model") == model_id


def _matches_projection(compact: dict, started: dict) -> bool:
    """初版精简事件先于 SDK 创建调用 ID；相邻关系和实际发送的图片字节数要同时吻合。"""
    before, after = compact.get("before_bytes"), compact.get("after_bytes")
    return (type(before) is int and type(after) is int and 0 < after < before
            and started.get("inline_image_base64_bytes") == after
            and compact.get("graph_step", started.get("graph_step")) == started.get("graph_step")
            and compact.get("call_id", started.get("call_id")) == started.get("call_id"))


def _compacted_failure(events: list[dict], end: int, model_id: str | None = None) -> dict | None:
    """只检查恢复边界前固定的几条记录。匹配成功时返回传输失败的那一次 model_started。"""
    # 模型失败后，引擎会另外记录阶段失败；归档失败现场时还可能追加一条诊断。
    if end and events[end - 1].get("type") == "artifact_collection_failed":
        end -= 1
    terminal_type = None
    if end and events[end - 1].get("type") == "failed":
        terminal_type = (events[end - 1].get("data") or {}).get("error_type")
        end -= 1
    expected = ["visual_context_compacted", "model_started", "model_error"]
    recent = events[max(0, end - len(expected)):end]
    if [event.get("type") for event in recent] != expected:
        return None
    compact, started, error = (event.get("data") or {} for event in recent)
    step = started.get("graph_step")
    call_id = started.get("call_id")
    if (type(step) is not int or step < 0 or not isinstance(call_id, str) or not call_id
            or error.get("call_id") != call_id or error.get("graph_step", step) != step
            or not _matches_projection(compact, started) or compact.get("retry_graph_step") == step
            or (terminal_type and terminal_type != error.get("error_type")) or not _transport_failed(error)):
        return None
    if model_id is not None and not (_api_model(started, model_id) and _api_model(error, model_id)):
        return None
    return started


def visual_retry_step(events: list[dict]) -> int | None:
    """在本次恢复建图时，只认上一轮同一模型调用的精简记录、开始记录和传输错误。"""
    end = len(events)
    # execute_run 在读取记录前会检查环境。运行已继续推进后，不能用旧错误再开启降级。
    while end and _is_preparing(events[end - 1]):
        end -= 1
    if not end or events[end - 1].get("type") != "resumed":
        return None
    started = _compacted_failure(events, end - 1)
    if started is None:
        return None
    step, call_id = started["graph_step"], started["call_id"]
    # 同一检查点仅使用一次有损高画质副本，成功图步的历史错误也不能再次触发。
    for i in range(end - 1):
        event = events[i]
        data = event.get("data") or {}
        if event.get("type") == "visual_context_compacted" and data.get("retry_graph_step") == step:
            return None
        if event.get("type") == "model_completed" and (data.get("graph_step") == step or data.get("call_id") == call_id):
            return None
    return step


def has_repeated_visual_recovery(events: list[dict], model_id: str) -> bool:
    """同一 API Key 模型在两个独立图步以高画质副本恢复成功后，才对本运行启用持续精简。"""
    if not model_id:
        return False
    recovered = set()
    for i, event in enumerate(events):
        if event.get("type") != "visual_context_compacted" or i + 2 >= len(events):
            continue
        compact = event.get("data") or {}
        step, images = compact.get("retry_graph_step"), compact.get("full_resolution_preview_images")
        if type(step) is not int or step < 0 or step in recovered or type(images) is not int or images < 1:
            continue

        # 专用副本只在恢复时使用。只跨越准备事件，不把另一轮的失败或成功借给本轮。
        resume = i - 1
        while resume >= 0 and _is_preparing(events[resume]):
            resume -= 1
        if resume < 0 or events[resume].get("type") != "resumed":
            continue
        selection = events[resume].get("data") or {}
        if selection.get("model_provider") != "api-key" or selection.get("model_id") != model_id:
            continue
        failed = _compacted_failure(events, resume, model_id)
        if failed is None or failed["graph_step"] != step:
            continue

        # 以 SDK 的真实开始、完成和字节数配对。仅有曾经请求恢复的标记不能作为成功证据。
        start, finish = events[i + 1], events[i + 2]
        if start.get("type") != "model_started" or finish.get("type") != "model_completed":
            continue
        started, completed = start.get("data") or {}, finish.get("data") or {}
        call_id = started.get("call_id")
        if (not isinstance(call_id, str) or not call_id or call_id == failed["call_id"]
                or completed.get("call_id") != call_id or started.get("graph_step") != step
                or completed.get("graph_step") != step or not _matches_projection(compact, started)
                or not _api_model(started, model_id) or not _api_model(completed, model_id)
                or compact["after_bytes"] >= failed["inline_image_base64_bytes"]):
            continue
        recovered.add(step)
        if len(recovered) == 2:
            return True
    return False


def full_resolution_webp(raw: bytes) -> bytes | None:
    """生成仅供本次模型输入的等分辨率 WebP Q95 副本，保留透明度。工作文件原图不动。

    沿用美术工具的容器、单帧、尺寸、像素总量和字节上限。错误或节省不足四分之一时返回 None。
    """
    try:
        image, _ = decode_art_image(raw)
        with image, io.BytesIO() as output:
            # 涉及方向的原件交给现有路径，避免丢失 EXIF 后模型看到旋转的画面。
            if image.getexif().get(274, 1) != 1:
                return None
            image.save(output, "WEBP", quality=95, alpha_quality=100, exact=True, method=4,
                       icc_profile=image.info.get("icc_profile", b""))
            if output.tell() * 4 <= len(raw) * 3:
                return output.getvalue()
    except (ValueError, OSError, SyntaxError, KeyError, Image.DecompressionBombError):
        # 解码或编码能力缺失时，调用方将原件保留在模型请求中。
        pass
    return None
