"""已认证的 MCP 查询可直接返回一张原图，或按需签发单文件 HTTP 取件凭据。"""

import base64
import hashlib
import io
import json
import secrets
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from time import monotonic

from cachetools import TTLCache
from fastmcp.tools import ToolResult
from mcp_types import ImageContent, TextContent
from PIL import Image

from app.mcp.auth import MCPClient


HEADER = "X-MCP-Download"
LIFETIME_SECONDS = 300
MAX_INLINE_BYTES = 8 * 1024 * 1024


def inline_image_result(record: dict, path: Path) -> ToolResult:
    """调用方先核对归属与快照。原图只进协议图片块，文本和结构化回执仅带校验信息。"""
    # 单图的 size 表示画布尺寸，工单产物的 size 才是字节数。
    size = record["bytes"] if "bytes" in record else record["size"]
    if not isinstance(size, int) or size <= 0:
        raise ValueError("图片回执的字节数无效")
    if size > MAX_INLINE_BYTES:
        raise ValueError("单张原图超过 8 MiB，请使用认证下载或浏览器取件")
    # 校验本次要发送的字节，防止检查快照和实际读取之间文件发生变化。
    with path.open("rb") as source:
        data = source.read(size + 1)
    if len(data) != size or hashlib.sha256(data).hexdigest() != record["sha256"]:
        raise ValueError("图片内容与归档摘要不一致")
    try:
        # 不相信扩展名，不解码或重编码像素，保留完整的原图和元数据。
        with Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "WEBP", "GIF")) as image:
            mime = Image.MIME[image.format]
    except (OSError, Image.DecompressionBombError, KeyError):
        raise ValueError("MCP 原图传输仅支持有效的 PNG、JPEG、WebP 或 GIF 文件") from None
    item = {key: value for key, value in record.items() if key not in {"download_url", "authentication"}}
    item.update(transfer="mcp_image", content_type=mime)
    return ToolResult(content=[
        TextContent(text=json.dumps(item, ensure_ascii=False)),
        ImageContent(mime_type=mime, data=base64.b64encode(data).decode("ascii")),
    ], structured_content=item)


@dataclass(frozen=True)
class Grant:
    client_id: str
    resource: tuple[str, ...]
    sha256: str


class DownloadTickets:
    """每个服务实例单独保管摘要。限定时间内可重试同一文件，服务重载后重新查询。"""

    def __init__(self, *, timer=monotonic):
        # 同步 MCP 工具在线程池运行，HTTP 请求在事件循环中消费，临界区内不做文件操作。
        self._lock = Lock()
        self._grants = TTLCache(maxsize=4096, ttl=LIFETIME_SECONDS, timer=timer)

    def attach(self, item: dict, client: MCPClient, resource: tuple[str, ...]) -> dict:
        """只给本次返回值附加取件头。原始文件回执、URL 和数据库不包含凭据。"""
        ticket = secrets.token_urlsafe(32)
        key = hashlib.sha256(ticket.encode()).digest()
        with self._lock:
            self._grants[key] = Grant(client.client_id, resource, item["sha256"])
        return {
            **item,
            "authentication": "仅对本项 download_url 发起 GET，使用 download_headers，禁止转发、打印或跟随重定向。到期重新查询即可。",
            "download_headers": {HEADER: ticket},
            "expires_in_seconds": LIFETIME_SECONDS,
        }

    def lookup(self, ticket: str, resource: tuple[str, ...]) -> Grant | None:
        """仅用于专用下载路由，不接入 MCP 登录、上传或其他工具的令牌校验。"""
        key = hashlib.sha256(ticket.encode()).digest()
        with self._lock:
            grant = self._grants.get(key)
        return grant if grant and grant.resource == resource else None
