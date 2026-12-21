"""只在已认证的 MCP 查询中按需签发单文件取件凭据，普通轮询不产生凭据。"""

import hashlib
import secrets
from dataclasses import dataclass
from threading import Lock
from time import monotonic

from cachetools import TTLCache

from app.mcp.auth import MCPClient


HEADER = "X-MCP-Download"
LIFETIME_SECONDS = 300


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
