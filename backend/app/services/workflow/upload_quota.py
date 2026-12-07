"""参考资料和工程 ZIP 分别按上传身份累计，使用同一额度上限。"""

MAX_CLIENT_BYTES = 10 * 1024**3  # 10 GiB


def check_quota(category: str, used_bytes: int, added_bytes: int) -> None:
    """在各自的提交锁内检查新增占用，已有收据的重试由调用方提前返回。"""
    remaining = max(0, MAX_CLIENT_BYTES - used_bytes)
    if added_bytes > remaining:
        raise ValueError(
            f"本客户端的{category}上传总量将超过 {MAX_CLIENT_BYTES:,} 字节上限。"
            f"当前剩余 {remaining:,} 字节，本次需新增 {added_bytes:,} 字节。"
        )
