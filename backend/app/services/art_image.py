"""美术 Agent - AI 图片生成业务核心。

封装 Azure 与 OpenAI 兼容网关的 gpt-image 两个端点：
- generate(prompt, size, quality)            → 文生图
- edit(prompt, size, quality, references=[]) → 参考图编辑（多参考图）

数据流：上层只关心 (prompt, size, quality, references) → 拿到 PNG bytes。
本文件不感知 HTTP 框架，路由层负责请求/响应包装。

图片网关返回 b64_json 格式，本文件做一次解码后向上返回 raw bytes。
"""

from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
import random
from collections.abc import Callable
from dataclasses import dataclass
from typing import List, Literal, Optional, Tuple, get_args
from urllib.parse import urlsplit

import httpx

from app.config import (
    AZURE_IMAGE_API_KEY,
    AZURE_IMAGE_API_VERSION,
    AZURE_IMAGE_DEPLOYMENT,
    AZURE_IMAGE_ENDPOINT,
    IMAGE_PROVIDER, IMAGE_API_BASE_URL, IMAGE_API_KEY, IMAGE_MODEL, IMAGE_AVAILABLE_MODELS,
)

logger = logging.getLogger(__name__)


# ---- 常量 -----------------------------------------------------------------

# MCP、工作流工具和发送前校验必须使用同一份枚举，避免模型提交网关不支持的尺寸。
ImageSize = Literal[
    "1024x1024",
    "1280x720", "2048x1152", "2560x1440", "3584x2016",
    "720x1280", "1152x2048", "1440x2560", "2016x3584",
    "1536x1024", "1024x1536",
]
ALLOWED_SIZES = frozenset(get_args(ImageSize))

# Azure gpt-image 接受的 quality 取值
ImageQuality = Literal["low", "medium", "high", "auto"]
ALLOWED_QUALITIES = frozenset(get_args(ImageQuality))

# 默认请求超时：生图较慢，给到 3 分钟。
DEFAULT_TIMEOUT = 180.0

# 上游遇到 429 / 5xx 时的退避重试参数。
# Azure gpt-image-2 当前会高频出现"429 限流"和"500 上游 OpenAI 错误"，
# 单次调用成功率很低；不重试的话用户在 UI 上几乎一次都点不通。
RETRY_MAX_ATTEMPTS = 3            # 总共最多尝试 3 次（首次 + 2 次重试）
RETRY_BASE_DELAY = 2.0            # 第一次重试等待 ~2s，之后指数级翻倍
RETRY_MAX_DELAY = 12.0            # 单次等待上限，避免堆叠到几十秒
RETRY_RETRYABLE_STATUSES = {408, 409, 425, 429, 500, 502, 503, 504}


# ---- 异常 -----------------------------------------------------------------

class ArtImageConfigError(RuntimeError):
    """配置缺失（endpoint / api_key 等）。"""


class ArtImageAPIError(RuntimeError):
    """图片接口返回非 2xx 或缺少图片字段。"""

    def __init__(self, message: str, status_code: Optional[int] = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class ImageModelUnavailable(ArtImageAPIError):
    """网关明确拒绝了所选型号，自动模式可尝试同网关的下一项。"""


# ---- 输入数据结构 ---------------------------------------------------------

@dataclass
class ReferenceImage:
    """参考图：一份待发给 Azure /images/edits 的图片。"""

    filename: str
    data: bytes
    content_type: str = "image/png"


# ---- 公共校验 -------------------------------------------------------------

def _ensure_config() -> None:
    """启动期校验：缺失关键配置时立刻报错，避免 500。"""
    if IMAGE_PROVIDER == "openai":
        if not IMAGE_API_BASE_URL or not IMAGE_API_KEY:
            raise ArtImageConfigError("OpenAI图片配置缺失：请检查 IMAGE_API_BASE_URL / IMAGE_API_KEY 或工程LLM配置")
        return
    if IMAGE_PROVIDER != "azure":
        raise ArtImageConfigError("IMAGE_PROVIDER 必须为 azure 或 openai")
    if not AZURE_IMAGE_ENDPOINT or not AZURE_IMAGE_API_KEY:
        raise ArtImageConfigError(
            "Azure 图片生成配置缺失：请检查 .env 中 AZURE_IMAGE_ENDPOINT / AZURE_IMAGE_API_KEY"
        )


def model_catalog() -> dict:
    """返回工厂当前的生图能力。公开供应商名称和型号，地址与认证信息留在服务端。"""
    if IMAGE_PROVIDER == "openai":
        gateway = "HiModels" if urlsplit(IMAGE_API_BASE_URL).hostname == "api.himodels.ai" else "OpenAI 兼容网关"
        models = list(dict.fromkeys(m for m in (IMAGE_MODEL, *IMAGE_AVAILABLE_MODELS) if m))
        configured = bool(IMAGE_API_BASE_URL and IMAGE_API_KEY and models)
    elif IMAGE_PROVIDER == "azure":
        # Azure 的部署名称在 URL 中固定，不能把其他网关的模型列作备选。
        gateway = "Azure OpenAI"
        models = [AZURE_IMAGE_DEPLOYMENT] if AZURE_IMAGE_DEPLOYMENT else []
        configured = bool(AZURE_IMAGE_ENDPOINT and AZURE_IMAGE_API_KEY and models)
    else:
        gateway, models, configured = "", [], False
    return {"gateway": gateway, "configured": configured, "default_model": models[0] if models else None,
            "models": models}


def model_candidates(requested: str | None = None, preferred: str | None = None) -> list[str]:
    """区分指定、偏好和自动。偏好只调整同一图片网关内的尝试顺序。"""
    models = model_catalog()["models"]
    if not models:
        raise ArtImageConfigError("服务器尚未配置可用图片模型")
    if requested is None:
        if preferred in models:
            return [preferred, *(model for model in models if model != preferred)]
        return models
    if requested not in models:
        raise ValueError("所选图片模型未在当前网关启用，可选型号为 " + "、".join(models))
    return [requested]


def provider_info(model: str | None = None) -> dict:
    """保留调用证据所需的来源字段，按这一次实际发送的型号记录。"""
    catalog = model_catalog()
    return {"provider": f"{IMAGE_PROVIDER}-image-api", "gateway": catalog["gateway"],
            "model": model if model is not None else catalog["default_model"]}


def _connection(operation: str) -> tuple[str, dict]:
    """按已选协议构造端点和认证，生成与编辑共用同一配置。"""
    if IMAGE_PROVIDER == "openai":
        return f"{IMAGE_API_BASE_URL}/images/{operation}", {"Authorization": f"Bearer {IMAGE_API_KEY}"}
    return (f"{AZURE_IMAGE_ENDPOINT}/openai/deployments/{AZURE_IMAGE_DEPLOYMENT}/images/{operation}"
            f"?api-version={AZURE_IMAGE_API_VERSION}", {"api-key": AZURE_IMAGE_API_KEY})


def _validate_size(size: str) -> None:
    if size not in ALLOWED_SIZES:
        raise ValueError(
            f"非法尺寸：{size}（合法值见 ALLOWED_SIZES）"
        )


def _validate_quality(quality: str) -> None:
    if quality not in ALLOWED_QUALITIES:
        raise ValueError(
            f"非法质量：{quality}（应为 low / medium / high / auto）"
        )


# ---- 出口：文生图 ---------------------------------------------------------

async def generate(
    *,
    prompt: str,
    size: str,
    quality: str,
    model: str | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    on_usage: Callable[[dict], None] | None = None,
) -> bytes:
    """无参考图的纯文生图。返回 PNG 字节。"""
    _ensure_config()
    _validate_size(size)
    _validate_quality(quality)
    selected = model_candidates(model)[0]
    if not prompt or not prompt.strip():
        raise ValueError("prompt 不能为空")

    url, headers = _connection("generations")
    payload = {
        "prompt": prompt,
        "size": size,
        "quality": quality,
        "output_format": "png",
        "n": 1,
    }
    if IMAGE_PROVIDER == "openai":
        payload["model"] = selected
    headers["Content-Type"] = "application/json"

    resp = await _post_with_retry(
        url,
        timeout=timeout,
        json=payload,
        headers=headers,
        op="generate",
    )
    return _parse_image_response(resp, on_usage=on_usage)


# ---- 出口：参考图编辑 -----------------------------------------------------

async def edit(
    *,
    prompt: str,
    size: str,
    quality: str,
    references: List[ReferenceImage],
    model: str | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    on_usage: Callable[[dict], None] | None = None,
) -> bytes:
    """带参考图的图片生成（multipart/form-data）。

    references 列表内的顺序就是 Azure 接口里"图1、图2、…"的编号顺序。
    上层应保证 references 非空；空时请走 generate()。
    """
    _ensure_config()
    _validate_size(size)
    _validate_quality(quality)
    selected = model_candidates(model)[0]
    if not prompt or not prompt.strip():
        raise ValueError("prompt 不能为空")
    if not references:
        raise ValueError("references 为空时请走 generate()")

    url, headers = _connection("edits")

    # multipart：与 ai_image_tool.html 的 callEditApi 完全等价
    # prompt 加上"按上传顺序编号为图1、图2..."的前缀，方便用户在描述里指代
    decorated_prompt = (
        "参考图按上传顺序编号为图1、图2、图3……。请严格按照用户描述理解这些编号。"
        f"用户需求：{prompt}"
    )

    # 注意：httpx 0.28+ 在 AsyncClient 上同时使用 data=list[tuple] + files= 时，
    # 内部 multipart 编码会落到同步流路径，触发
    # "Attempted to send an sync request with an AsyncClient instance."
    # 这里所有字段名都是唯一的，用 dict 即可绕开该路径。
    data: dict = {
        "prompt": decorated_prompt,
        "size": size,
        "n": "1",
        "quality": quality,
        "output_format": "png",
    }
    if IMAGE_PROVIDER == "openai":
        data["model"] = selected
    files: List[Tuple[str, Tuple[str, bytes, str]]] = []
    for ref in references:
        files.append(
            (
                "image[]",
                (ref.filename, ref.data, ref.content_type or "image/png"),
            )
        )

    # 注意：files 是包含 bytes 的内存对象，可以重复使用——httpx 不会在第一次请求里
    # 消费掉 bytes（与文件句柄不同），这让我们能安全地把整个 (data, files) 一起重试。
    resp = await _post_with_retry(
        url,
        timeout=timeout,
        headers=headers,
        data=data,
        files=files,
        op="edit",
    )
    return _parse_image_response(resp, on_usage=on_usage)


# ---- 公共：带退避重试的 POST ----------------------------------------------

async def _post_with_retry(
    url: str,
    *,
    timeout: float,
    op: str,
    headers: Optional[dict] = None,
    json: Optional[dict] = None,
    # data 用 dict 而不是 list[tuple]：见 edit() 里的注释，
    # 后者会在 httpx 0.28+ 上触发 "sync request with AsyncClient" 错误。
    data: Optional[dict] = None,
    files: Optional[List[Tuple[str, Tuple[str, bytes, str]]]] = None,
) -> httpx.Response:
    """带退避重试的 httpx POST。

    重试触发条件：
      1) 网络层错误（httpx.TransportError、ReadTimeout 等）
      2) 上游返回 429 / 5xx（详见 RETRY_RETRYABLE_STATUSES）
    其它情况一律不重试，直接把响应交给上层做错误透传。
    """
    last_exc: Optional[BaseException] = None
    last_resp: Optional[httpx.Response] = None

    for attempt in range(1, RETRY_MAX_ATTEMPTS + 1):
        try:
            # httpx 会把 bytes 作为一个大块写入，弱网传输整张参考图容易触发单次写超时。
            # 改用文件流让 multipart 分块读取，每次重试都从头开始，图片原始字节和顺序不变。
            uploads = [(field, (name, io.BytesIO(content), mime))
                       for field, (name, content, mime) in files] if files else None
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.post(
                    url,
                    headers=headers,
                    json=json,
                    data=data,
                    files=uploads,
                )
        except (httpx.TransportError, httpx.TimeoutException) as e:
            # 网络抖动 / 超时：明确属于可重试范畴
            last_exc = e
            last_resp = None
            logger.warning(
                "图片服务[%s] 第%d/%d次请求网络失败：%r",
                op, attempt, RETRY_MAX_ATTEMPTS, e,
            )
        else:
            # 拿到响应：成功或非可重试错误就立刻返回
            if resp.status_code < 400 or resp.status_code not in RETRY_RETRYABLE_STATUSES:
                return resp
            last_resp = resp
            logger.warning(
                "图片服务[%s] 第%d/%d次请求上游返回%d：%s",
                op, attempt, RETRY_MAX_ATTEMPTS, resp.status_code,
                _short_error_text(resp),
            )

        # 走到这里说明本次失败但允许重试；如果已经是最后一次就跳出
        if attempt >= RETRY_MAX_ATTEMPTS:
            break

        # 指数退避 + 抖动，避开"齐步走"的雪崩重试
        delay = min(RETRY_MAX_DELAY, RETRY_BASE_DELAY * (2 ** (attempt - 1)))
        delay += random.uniform(0, 0.5)
        await asyncio.sleep(delay)

    # 所有尝试都失败：优先把最后一次的 HTTP 响应抛回给上层（保留 status/detail）
    if last_resp is not None:
        return last_resp
    # 全程网络层失败：把异常包成 ArtImageAPIError 让路由层走 502 分支
    raise ArtImageAPIError(
        f"调用图片服务失败（{op}）：{last_exc!r}",
        status_code=None,
    )


def _short_error_text(resp: httpx.Response) -> str:
    """截短上游响应正文用于日志，避免 500 错误页污染日志文件。"""
    try:
        text = _redact(resp.text or "")
    except Exception:  # noqa: BLE001 —— 仅用于日志兜底
        return "<unreadable>"
    return (text[:160] + "…") if len(text) > 160 else text


def _redact(text: str) -> str:
    """上游错误可能回显认证信息，返回页面和记录日志前统一隐藏。"""
    for secret in (IMAGE_API_KEY, AZURE_IMAGE_API_KEY):
        if secret:
            text = text.replace(secret, "[凭据已隐藏]")
    return text


# ---- 响应解析 -------------------------------------------------------------

def _parse_image_response(resp: httpx.Response, *, on_usage: Callable[[dict], None] | None = None) -> bytes:
    """从 Azure 响应中抽出 b64_json 并解码为字节。"""
    text = resp.text
    try:
        data = resp.json()
    except json.JSONDecodeError:
        data = None

    if resp.status_code >= 400:
        detail = ""
        error_code = ""
        if isinstance(data, dict):
            err = data.get("error")
            if isinstance(err, dict):
                detail = str(err.get("message", "")) or str(err)
                error_code = err.get("code") or err.get("type")
        if not detail:
            detail = (text or resp.reason_phrase or "未知错误").strip()
        # 只有上游明确拒绝型号才允许自动换型。认证、内容、额度与网络错误保留原失败原因。
        error_type = ArtImageAPIError
        if resp.status_code in (400, 403, 404, 422, 503) and error_code in (
            "model_not_found", "unsupported_model", "model_not_supported", "model_unavailable",
        ):
            error_type = ImageModelUnavailable
        raise error_type(
            f"图片服务返回 {resp.status_code}：{_redact(detail)}",
            status_code=resp.status_code,
        )

    b64 = None
    if isinstance(data, dict):
        # 图片写入失败仍可能已消耗 Token，只从成功响应保留上游的数字用量。
        if on_usage and isinstance(usage := data.get("usage"), dict):
            tokens = {key: usage[key] for key in ("input_tokens", "output_tokens", "total_tokens")
                      if type(usage.get(key)) is int and usage[key] >= 0}
            if tokens:
                on_usage(tokens)
        items = data.get("data")
        if isinstance(items, list) and items:
            first = items[0]
            if isinstance(first, dict):
                b64 = first.get("b64_json")
    if not b64:
        raise ArtImageAPIError("图片服务响应未包含 b64_json 字段")

    try:
        return base64.b64decode(b64)
    except (ValueError, TypeError) as e:
        raise ArtImageAPIError(f"图片 base64 解码失败：{e}")
