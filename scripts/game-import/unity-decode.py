"""在隔离进程内将 WebGL 数据载荷还原为标准 Unity 容器。"""

import gzip
import lzma
import subprocess
import sys
from pathlib import Path

import brotli

LIMIT = 512 * 1024**2
UNITY_HEADERS = (b"UnityWebData1.0\0", b"UnityFS\0")
SOURCE = Path("/input.game")
OUTPUT = Path("/result")


def unpack_brotli() -> bytes:
    """Brotli 没有固定文件头，解压后仍须核验 Unity 魔数。"""
    decoder = brotli.Decompressor()
    data = bytearray()
    with SOURCE.open("rb") as stream:
        for chunk in iter(lambda: stream.read(16384), b""):
            data.extend(decoder.process(chunk))
            if len(data) > LIMIT:
                raise ValueError("展开后的 Unity 数据超过处理上限")
    if not decoder.is_finished():
        raise ValueError("Brotli 数据不完整")
    return data


def decode():
    with SOURCE.open("rb") as stream:
        head = stream.read(16)
    if head.startswith(UNITY_HEADERS):
        data = SOURCE.read_bytes()
    elif head.startswith(b"\x1f\x8b"):
        with gzip.open(SOURCE, "rb") as stream:
            data = stream.read(LIMIT + 1)
    elif head.startswith(b"\xfd7zXZ\0"):
        with lzma.open(SOURCE, "rb") as stream:
            data = stream.read(LIMIT + 1)
    else:
        data = unpack_brotli()
    if len(data) > LIMIT:
        raise ValueError("展开后的 Unity 数据超过处理上限")
    if data.startswith(b"GPK5") and Path("/codec.cjs").is_file():
        # GPK5 的几何重建按原包公开的网页加载协议执行；解码进程仅能写指定的单个输出文件。
        size = len(data)
        del data
        subprocess.run(["node", "--disable-wasm-trap-handler", "/opt/game-agent/unity-codec.cjs", str(size)], check=True)
    elif data.startswith(UNITY_HEADERS):
        OUTPUT.write_bytes(data)
    else:
        raise ValueError("暂不支持该容器或缺少配套的 GPK5 网页解码器")


if __name__ == "__main__":
    try:
        decode()
    except Exception as error:
        sys.exit(f"Unity 数据解码失败：{error}")
