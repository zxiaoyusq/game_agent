"""工作流模型选择与API调用证据；API模式从不回退到Codex登录。"""

from collections.abc import Callable, Iterator

from langchain_core.callbacks import BaseCallbackHandler

from app import config
from app.providers import get_chat_model
from app.services import art_image
from app.services.workflow.codex_model import CODEX_MODELS, LEGACY_CODEX_MODEL, inspect_runtime as inspect_codex_runtime
from app.services.workflow.context_metrics import estimate_request
from app.services.workflow.model_messages import inline_image_data
from app.services.workflow.run_activity import valid_upstream_request_id

DEFAULT_MODEL = config.DEFAULT_WORKFLOW_MODEL


def validate_selection(provider: str, model_id: str) -> dict:
    """模型标识和身份来源都显式冻结，不允许把失败请求替换成另一种身份。"""
    if provider not in {"api-key", "codex-login"}:
        raise ValueError("模型来源必须是 API Key 网关或 Codex 登录")
    if provider == "codex-login" and model_id not in CODEX_MODELS:
        raise ValueError("Codex 登录支持的模型为 " + "、".join(CODEX_MODELS))
    if provider == "api-key" and model_id not in config.LLM_MODEL_INDEX:
        raise ValueError("模型不在工程API白名单内")
    if provider == "api-key" and config.LLM_OPENAI_API not in {"responses", "chat-completions"}:
        raise ValueError("LLM_OPENAI_API 必须为 responses 或 chat-completions")
    return {"model_provider": provider, "model_id": model_id}


def capabilities() -> dict:
    """区分已接入工具与已配置服务，不把工具名称当作外部调用成功。"""
    image_service = art_image.model_catalog()
    return {"reference_archives": True, "web_validation": True, "publishing": True,
            "image_generation": image_service["configured"], "image_service": image_service}


async def inspect_runtime(provider: str = "api-key", model_id: str = DEFAULT_MODEL) -> dict:
    """页面查询只检查配置，不产生计费推理；真实连通性由运行事件证明。"""
    validate_selection(provider, model_id)
    if provider == "codex-login":
        result = await inspect_codex_runtime(model_id)
        return {**result, "configured": result["available"], "connection_checked": True,
                "models": [item for item in result.get("models", []) if item["id"] in CODEX_MODELS],
                "capabilities": capabilities()}
    spec = config.LLM_MODEL_INDEX[model_id]
    api = spec.get("openai_api", config.LLM_OPENAI_API)
    configured = bool(config.LLM_API_KEY and config.get_llm_base_url(spec["provider"]))
    result = {"provider": "api-key", "model": model_id, "upstream_model": spec.get("upstream_model", model_id), "framework": "deepagents",
              "configured": configured, "available": configured, "connection_checked": False,
              "transport": f"langchain {spec['provider']} " + (api if spec['provider'] == 'openai' else 'API'), "capabilities": capabilities(),
              "models": [{"id": item["id"], "name": item["label"]} for item in config.LLM_AVAILABLE_MODELS
                         if item.get("selectable", True)]}
    if not configured:
        result["error"] = "服务器未配置有效的模型密钥或网关地址，请检查 LLM_API_KEY_FILE、LLM_API_KEY 和 LLM_GATEWAY_URL"
    return result


def _hide_credentials(text: str) -> str:
    """上游即使把配置的凭据放进描述或追踪标识，也不向日志、网页和 MCP 转发。"""
    for name in ("LLM_API_KEY", "IMAGE_API_KEY", "AZURE_IMAGE_API_KEY", "ANTHROPIC_API_KEY", "DEEPSEEK_API_KEY"):
        secret = getattr(config, name, "")
        if secret:
            text = text.replace(secret, "[凭据已隐藏]")
    return text


def safe_error(error: Exception) -> str:
    """事件可展示错误原因，但不能将上游回显的服务器凭据写入运行记录。"""
    # SDK 的 str(APIStatusError) 可能含完整响应字典，网关也可能返回一整页 HTML。
    # 只保留已知的业务错误描述和确切状态，不展开 body、headers 或 request 对象。
    status = getattr(getattr(error, "response", None), "status_code", None)
    if type(status) is int and 100 <= status <= 599 and hasattr(error, "body"):
        body = getattr(error, "body", None)
        detail = body.get("error", body) if isinstance(body, dict) else None
        reason = detail.get("message") if isinstance(detail, dict) else None
        detail_text = reason if isinstance(reason, str) and len(reason) <= 3000 else type(error).__name__
        message = f"HTTP {status} · {detail_text}"
    else:
        message = str(error)
    return _hide_credentials(message)[:3000]


def _inline_image_sizes(blocks: list) -> Iterator[int]:
    """只计图片的 base64 字符数（ASCII 字节数），不解码像素、不复制 data URL 正文。"""
    for block in blocks:
        if not isinstance(block, dict):
            continue
        kind = block.get("type")
        # Claude 的 tool_result 和 Responses 的 function_call_output 可以再包含一组内容块。
        if kind in ("tool_result", "function_call_output", "server_tool_result"):
            nested = block.get("content", block.get("output"))
            if isinstance(nested, list):
                yield from _inline_image_sizes(nested)
            continue
        # 与模型投影共用图片格式识别，避免二者对同一历史图片的计量不一致。
        data = inline_image_data(block)
        if data is not None:
            encoded, offset = data
            yield len(encoded) - offset


def _upstream_error_fields(error: BaseException) -> dict:
    """记录异常链的类型和实际 HTTP 响应标识，不保存请求、响应正文或嵌套异常文本。"""
    fields = {"error_type": type(error).__name__}
    cause_types = []
    seen = set()
    current = error
    while current is not None and id(current) not in seen and len(seen) < 8:
        seen.add(id(current))
        if current is not error:
            cls = type(current)
            cause_types.append(f"{cls.__module__}.{cls.__name__}")
        response = getattr(current, "response", None)
        status = getattr(response, "status_code", None)
        if "http_status" not in fields and type(status) is int and 100 <= status <= 599:
            fields["http_status"] = status
            # 优先使用 SDK 对应这份响应的 request_id，兼容代理转发的标准追踪头。
            headers = getattr(response, "headers", None) or {}
            request_id = (getattr(current, "request_id", None) or headers.get("x-request-id")
                          or headers.get("request-id") or headers.get("x-ms-request-id") or headers.get("apim-request-id"))
            if valid_upstream_request_id(request_id) and _hide_credentials(request_id) == request_id:
                fields["upstream_request_id"] = request_id
        current = current.__cause__ or (None if current.__suppress_context__ else current.__context__)
    if cause_types:
        fields["error_cause_types"] = cause_types
    return fields


class ModelEvents(BaseCallbackHandler):
    """保留原生AIMessage/tool_calls，记录API来源、响应模型和实际token用量。"""

    def __init__(self, model_id: str, emit: Callable):
        self.model_id = model_id
        self.emit = emit

    def on_chat_model_start(self, serialized, messages, *, run_id, **kwargs):
        # 统计回调接到的请求视图，按每次出现计数。此处不包含 HTTP 包头、系统文本或工具定义的字节数。
        sizes = [size for batch in messages for message in batch if isinstance(message.content, list)
                 for size in _inline_image_sizes(message.content)]
        data = {"model": self.model_id, "provider": "api-key", "call_id": str(run_id),
                "messages": sum(len(batch) for batch in messages), "inline_image_count": len(sizes),
                "inline_image_base64_bytes": sum(sizes)}
        tools = (kwargs.get("invocation_params") or {}).get("tools")
        data.update(estimate_request((item for batch in messages for item in batch), tools))
        # 记录框架提供的真实图步；单独调用模型时可能没有该字段。
        step = (kwargs.get("metadata") or {}).get("langgraph_step")
        if type(step) is int:
            data["graph_step"] = step
        self.emit("model_started", "开始API Key模型推理", data)

    def on_llm_end(self, response, *, run_id, **kwargs):
        for generations in response.generations:
            for generation in generations:
                message = getattr(generation, "message", None)
                if message is None:
                    continue
                metadata = getattr(message, "response_metadata", {})
                self.emit("model_completed", "API Key真实推理完成", {
                    "model": self.model_id, "provider": "api-key", "call_id": str(run_id),
                    "response_model": metadata.get("model_name") or metadata.get("model"),
                    "response_id": getattr(message, "id", None),
                    "content": message.content, "tool_calls": getattr(message, "tool_calls", []),
                    "usage": getattr(message, "usage_metadata", None) or metadata.get("token_usage", {}),
                })

    def on_llm_error(self, error, *, run_id, **kwargs):
        self.emit("model_error", "API模型调用失败，没有切换身份或模型", {
            "model": self.model_id, "provider": "api-key", "call_id": str(run_id), "error": safe_error(error),
            **_upstream_error_fields(error),
        })


def create_api_model(model_id: str, emit: Callable | None = None):
    """共用项目选择的 API 协议；有运行记录时单独绑定回调，路由推理也沿用同一身份。"""
    validate_selection("api-key", model_id)
    spec = config.LLM_MODEL_INDEX[model_id]
    # 生成完整规格或代码文件可能耗时数分钟，后台任务可取消，避免四分钟读超时重复计费请求。
    options = {"timeout": 600, "max_retries": 1}
    if spec["provider"] == "openai":
        # 单个兼容模型的协议优先于全局设置，GPT 和 Gemini 可以在同一网关并存。
        api = spec.get("openai_api", config.LLM_OPENAI_API)
        options.update(stream_usage=False, use_responses_api=api == "responses")
        if api == "responses":
            options.update(store=False, use_previous_response_id=False, include=("reasoning.encrypted_content",))
    model = get_chat_model(model_id, **options)
    return model.model_copy(update={"callbacks": [ModelEvents(model_id, emit)]}) if emit else model
