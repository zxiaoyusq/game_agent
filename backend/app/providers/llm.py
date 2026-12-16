"""LLM Provider：统一走 langchain 的 init_chat_model 入口。

设计要点：
- 模型必须由调用方显式指定 model_id，且要在 LLM_MODEL_INDEX 白名单内；
- 同一个 (model_id, 关键参数) 的 chat model 会被缓存，避免每次请求都重新构造 client；
- base_url / api_key 来自 .env 中的统一网关配置，所有 provider 共用。

典型用法：
    from app.providers import get_chat_model
    from langchain_core.messages import HumanMessage

    model = get_chat_model("claude-opus-5-5", temperature=0)
    resp = model.invoke([HumanMessage(content="hi")])
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import httpx2
from langchain.chat_models import init_chat_model

from app.config import (
    LLM_API_KEY,
    LLM_MODEL_INDEX,
    get_llm_base_url,
)
from app.providers.base import LLMConfigError, LLMUnknownModelError


def _resolve_spec(model_id: str) -> dict:
    """从白名单里取出完整模型 spec，未知 id 直接抛错。"""
    if not model_id:
        raise LLMUnknownModelError("model_id 必传")
    spec = LLM_MODEL_INDEX.get(model_id)
    if spec is None:
        allowed = ", ".join(LLM_MODEL_INDEX.keys()) or "（白名单为空，请检查 config.LLM_AVAILABLE_MODELS）"
        raise LLMUnknownModelError(f"未知模型 id：{model_id}；可选：{allowed}")
    return spec


def _check_credentials(provider: str) -> None:
    """启动时不强制 key 必填（方便先跑骨架），真正调用前再校验。"""
    if not LLM_API_KEY:
        raise LLMConfigError(
            "未配置模型密钥，请检查 LLM_API_KEY_FILE 或 LLM_API_KEY"
        )
    if not get_llm_base_url(provider):
        raise LLMConfigError(
            "未配置 LLM_GATEWAY_URL；请在 backend/.env 中填写后再调用 LLM 接口"
        )


def _claude_gateway_auth(request: httpx2.Request) -> httpx2.Request:
    """Anthropic 2.x 默认使用 Bearer，工程的 Claude 网关只接收 x-api-key。"""
    # 仅转换 SDK 已为本次请求生成的凭据，避免把密钥写入可序列化的模型配置。
    request.headers["x-api-key"] = request.headers.pop("authorization").removeprefix("Bearer ")
    return request


@lru_cache(maxsize=32)
def _build_cached(model_id: str, override_items: frozenset) -> Any:
    """真正构造 chat model 的内部入口（带缓存）。

    overrides 通过 frozenset 形式传入，避免 dict 不可哈希的问题。
    """
    spec = _resolve_spec(model_id)
    _check_credentials(spec["provider"])

    # 这里把网关 URL 与 key 显式传入，覆盖 langchain 默认从官方 base_url 走的行为
    # 不同 provider 的 base_url 可能不一样（例如 OpenAI 协议要求 /v1 前缀），
    # 通过 get_llm_base_url 按 provider 单独解析。
    provider = spec["provider"]
    kwargs: dict[str, Any] = {
        "model": spec.get("upstream_model", model_id),
        "model_provider": provider,
        "api_key": LLM_API_KEY,
        "base_url": get_llm_base_url(provider),
    }
    if spec.get("openai_api"):
        # 网关的 Gemini 入口使用 Chat Completions，不能继承 GPT 的 Responses 默认协议。
        kwargs["use_responses_api"] = spec["openai_api"] == "responses"
    kwargs.update(override_items)
    if provider == "anthropic":
        from anthropic import DefaultAsyncHttpxClient, DefaultHttpxClient

        # Claude Messages 要求传 max_tokens，使用上游原生上限以免 SDK 默认值截断输出。
        kwargs.setdefault("max_tokens", spec["provider_max_output_tokens"])
        # 沿用 SDK 连接池配置，禁止重定向转发网关密钥。外部显式传入客户端时由它接管传输。
        if "http_client" not in kwargs:
            kwargs["http_client"] = DefaultHttpxClient(auth=_claude_gateway_auth, follow_redirects=False)
        if "http_async_client" not in kwargs:
            kwargs["http_async_client"] = DefaultAsyncHttpxClient(auth=_claude_gateway_auth, follow_redirects=False)
    return init_chat_model(**kwargs)


def get_chat_model(model_id: str, **overrides: Any) -> Any:
    """获取一个 langchain BaseChatModel 实例。

    Args:
        model_id: 必填。工作流选择的模型 id，必须在 LLM_MODEL_INDEX 白名单内。
        **overrides: 透传给 init_chat_model 的额外参数（如超时和重试设置）。

    Raises:
        LLMUnknownModelError: model_id 不在白名单
        LLMConfigError: 缺 LLM_API_KEY / LLM_GATEWAY_URL
    """
    # frozenset(items()) 保证缓存命中：相同参数命中同一个客户端实例
    return _build_cached(model_id, frozenset(overrides.items()))
