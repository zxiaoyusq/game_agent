"""只有显式授权的独立进程才能使用评测网关。模型调用须同时满足单轮及总预算。"""

import os
from urllib.parse import urlsplit

from httpx2 import AsyncClient, URL

from app import config
from app.providers.llm import _claude_gateway_auth
from app.services.workflow import model_runtime
from .metrics import LimitReached


class PaidSession:
    def __init__(self, *, approved: bool, model: str, maximum: int, output: int, timeout: int):
        if not approved or maximum <= 0 or output <= 0:
            raise ValueError("真模型需要明确授权及正数调用与输出上限")
        model_runtime.validate_selection("api-key", model)
        spec = config.LLM_MODEL_INDEX[model]
        key = os.getenv("GAME_BENCH_API_KEY", "").strip()
        url = os.getenv("GAME_BENCH_GATEWAY_URL", "").strip()
        endpoint = urlsplit(url)
        if (not key or key != config.LLM_API_KEY or not endpoint.hostname or endpoint.scheme != "https"
                or endpoint.username or endpoint.password or endpoint.query or endpoint.fragment
                or url != config.get_llm_base_url(spec["provider"])):
            raise ValueError("需要独立配置评测专用密钥及 HTTPS 网关")
        self.model, self.provider = model, spec["provider"]
        self.calls, self.maximum = 0, maximum
        # 复用工程白名单、网关及协议。关闭 SDK 的内部重试，避免额外的不可见付费请求。
        self.endpoint = URL(url)
        self.http = AsyncClient(follow_redirects=False, trust_env=False, timeout=timeout,
                                auth=_claude_gateway_auth if self.provider == "anthropic" else None,
                                event_hooks={"request": [self._before_send]})
        options = dict(max_tokens=output, timeout=timeout, max_retries=0, http_async_client=self.http)
        if self.provider == "openai":
            responses = spec.get("openai_api", config.LLM_OPENAI_API) == "responses"
            options.update(stream_usage=False, use_responses_api=responses)
            if responses:
                options.update(store=False, use_previous_response_id=False, include=("reasoning.encrypted_content",))
        self.client = model_runtime.get_chat_model(model, **options)

    async def _before_send(self, request):
        """实际发出请求前逐次扣减。拒绝其他目的地、预算外的重试及未计量的后台摘要。"""
        target = request.url
        if ((target.scheme, target.host, target.port) != (self.endpoint.scheme, self.endpoint.host, self.endpoint.port)
                or request.method != "POST" or not target.path.startswith(self.endpoint.path.rstrip("/") + "/")):
            raise ValueError("请求超出评测网关范围")
        # 同一事件循环中检查和递增之间无挂起点。各轮顺序执行，轮内主子图使用同一计量器。
        if self.calls >= self.maximum or self.calls - self.initial >= self.meter.calls:
            raise LimitReached("请求未获得本轮或全局预算")
        self.calls += 1

    def bind(self, budget, meter):
        self.meter, self.initial = meter, self.calls
        events = model_runtime.ModelEvents(self.model, budget)
        return self.client.model_copy(update={"callbacks": [events]}), self.provider
