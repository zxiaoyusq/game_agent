"""参考资料和工程 ZIP 分别按上传身份累计，使用同一额度上限。"""

import hashlib
from collections.abc import AsyncIterable
from dataclasses import dataclass
from pathlib import Path

MAX_CLIENT_BYTES = 10 * 1024**3  # 10 GiB


@dataclass(frozen=True)
class ExpectedFile:
    """由已认证的调用方预先声明。接收时校验，不匹配的内容不能进入归档或占用配额。"""
    size_bytes: int
    sha256: str


def check_quota(category: str, used_bytes: int, added_bytes: int) -> None:
    """在各自的提交锁内检查新增占用，已有收据的重试由调用方提前返回。"""
    remaining = max(0, MAX_CLIENT_BYTES - used_bytes)
    if added_bytes > remaining:
        raise ValueError(
            f"本客户端的{category}上传总量将超过 {MAX_CLIENT_BYTES:,} 字节上限。"
            f"当前剩余 {remaining:,} 字节，本次需新增 {added_bytes:,} 字节。"
        )


async def receive_file(source: Path, chunks: AsyncIterable[bytes], limit: int, *, too_large: str, empty: str,
                       expected: ExpectedFile | None = None) -> tuple[str, int]:
    """只写本次私有暂存文件。流式限长和摘要共用，分别在各类上传的提交锁内累计额度。"""
    size, digest = 0, hashlib.sha256()
    with source.open("xb") as output:
        async for chunk in chunks:
            if not isinstance(chunk, bytes):
                raise ValueError("上传请求体必须是文件字节流")
            size += len(chunk)
            if size > limit:
                raise ValueError(too_large)
            if expected and size > expected.size_bytes:
                raise ValueError("文件超过本次授权大小，请重新选择原文件")
            output.write(chunk)
            digest.update(chunk)
    if not size:
        raise ValueError(empty)
    checksum = digest.hexdigest()
    if expected and (size != expected.size_bytes or checksum != expected.sha256):
        raise ValueError("文件大小或 SHA-256 与本次授权不符，请重新选择原文件")
    return checksum, size
