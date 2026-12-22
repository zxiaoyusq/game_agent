"""从已认证的 MCP 调用签发单文件上传授权。长期令牌不进入交接页或客户端脚本。"""

import asyncio
import hashlib
import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Literal

from cachetools import TTLCache

from app.mcp.auth import ClientTokenVerifier, MCPClient
from app.services.workflow import project_imports, reference_inputs, upload_quota

UploadKind = Literal["project", "reference"]
HEADER = "X-MCP-Upload"
LIFETIME_SECONDS = 900
_SITE = "https://pagent.ahagamecenter.com"


class InvalidUploadTicket(PermissionError):
    """区分票据无效和文件系统拒绝写入，避免让用户因存储故障反复申请授权。"""


@dataclass(frozen=True)
class UploadGrant:
    client: MCPClient
    kind: UploadKind
    filename: str
    request_id: str
    expected: upload_quota.ExpectedFile

    def metadata(self) -> dict:
        """只返回核对文件需要的字段，避免把权限、客户端或其他凭据序列化给浏览器。"""
        return {"filename": self.filename, "request_id": self.request_id,
                "sha256": self.expected.sha256, "size_bytes": self.expected.size_bytes}

    def receipt(self, root: Path) -> dict | None:
        """用本身份的持久回执确认上次是否已经成功。进程重启后仍可按原参数重查。"""
        if self.kind == "reference":
            return reference_inputs.find_uploaded_reference(
                root, self.client.client_id, self.filename, self.request_id, self.expected)
        record = project_imports.find_upload_by_digest(
            root, "mcp:" + self.client.client_id, self.expected.sha256, request_id=self.request_id)
        if record and (record["filename"] != self.filename or record["bytes"] != self.expected.size_bytes):
            raise ValueError("request_id 已用于不同的工程文件")
        return record


class UploadTickets:
    """进程内只保存票据摘要。失败可重试，成功立即作废；并发传输不持有全局锁。"""

    def __init__(self, *, timer=monotonic):
        self._lock = Lock()
        self._grants = TTLCache(maxsize=4096, ttl=LIFETIME_SECONDS, timer=timer)
        self._busy: set[bytes] = set()

    def issue(self, grant: UploadGrant) -> str:
        ticket = secrets.token_urlsafe(32)
        with self._lock:
            self._grants[hashlib.sha256(ticket.encode()).digest()] = grant
        return ticket

    @contextmanager
    def authorize(self, ticket: str, kind: UploadKind, verifier: ClientTokenVerifier, *,
                  check: bool) -> Iterator[UploadGrant]:
        """上传开始时校验时限与当前权限。已开始的传输可在到期后完成，避免大包在传输中被截断。"""
        key = hashlib.sha256(ticket.encode()).digest()
        with self._lock:
            grant = self._grants.get(key)
            if (not grant or grant.kind != kind or not grant.client.can_create_projects
                    or verifier.clients.get(grant.client.client_id) != grant.client):
                raise InvalidUploadTicket("上传授权无效或已过期，请用原参数重新调用 get_upload_info")
            if not check:
                if key in self._busy:
                    raise ValueError("文件正在上传，请等待完成后用原参数查回执")
                self._busy.add(key)
        if check:
            yield grant
            return
        committed = False
        try:
            yield grant
            committed = True
        finally:
            with self._lock:
                self._busy.discard(key)
                if committed:
                    self._grants.pop(key, None)


async def temporary_upload_info(root: Path, tickets: UploadTickets, client: MCPClient, kind: UploadKind,
                                filename: str | None, sha256: str | None, size_bytes: int | None,
                                request_id: str | None, public_url: str) -> dict:
    """只绑定声明的单个本机文件。省略标识时由文件信息稳定生成，网络重试无需本地保存授权。"""
    if not filename or not sha256 or not size_bytes:
        raise ValueError("临时上传需要 filename、sha256 和 size_bytes，请在文件所在设备计算")
    sha256 = sha256.lower()
    if request_id is None:
        identity = f"{kind}\0{filename}\0{sha256}\0{size_bytes}"
        request_id = "file-" + hashlib.sha256(identity.encode()).hexdigest()
    if kind == "project":
        project_imports.check_upload_fields(filename, request_id)
        limit = project_imports.MAX_UPLOAD_BYTES
    else:
        reference_inputs.check_upload_fields(filename, request_id)
        limit = reference_inputs.upload_limit(filename)
    if not 0 < size_bytes <= limit:
        raise ValueError(f"此类文件须在 1 至 {limit} 字节之间")

    grant = UploadGrant(client, kind, filename, request_id, upload_quota.ExpectedFile(size_bytes, sha256))
    receipt = await asyncio.to_thread(grant.receipt, root)
    if receipt:
        return {**grant.metadata(), "matched_upload": receipt, "instructions": "同一文件已签收，使用 matched_upload 即可，无需重传。"}

    ticket = tickets.issue(grant)
    result = {
        **grant.metadata(), "matched_upload": None, "expires_in_seconds": LIFETIME_SECONDS,
        "upload_headers": {HEADER: ticket},
        "authentication": "仅把 upload_headers 用于本次 url。不要加 Bearer、打印凭据、跟随重定向或转发链接。",
        "instructions": "用返回的 filename 和 request_id 作查询参数 POST 原始字节，核对回执 bytes 和 sha256。断线或过期时同参重查。"
    }
    if public_url.rstrip("/") == _SITE + "/mcp":
        # 仅本站部署了交接页。授权留在片段，页面加载时先清理，再通过请求头发送给同源接口。
        route = "projects" if kind == "project" else "references"
        result.update(browser_upload_url=f"{_SITE}/tools/game-upload/index.html?kind={route}&mode=link#upload={ticket}",
                      browser_instructions="如终端网络不通，在本机系统浏览器私下打开本次链接，选同一文件上传，无需填写令牌。完成后同参重查。")
    return result
