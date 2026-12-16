"""在隔离试玩页的游戏脚本前准备图片加载和文档内存存储，保持交付包原件不变。"""

import codecs
import re
from collections.abc import Iterator
from pathlib import Path
from typing import BinaryIO


PREVIEW_BOOTSTRAP = (b"<script data-game-agent-preview>\n"
                     + b"\n".join(Path(__file__).with_name(name).read_bytes()
                                  for name in ("preview_storage.js", "preview_images.js"))
                     + b"\n</script>\n")
_PREAMBLE = re.compile(rb"\s+|<!--.*?-->|<!doctype\b[^>]*>|<\?xml\b.*?\?>|<(?:html|head)\b[^>]*>", re.I | re.S)


def preview_html_chunks(stream: BinaryIO) -> Iterator[bytes]:
    """保留 BOM、DOCTYPE 和已有的文档声明，分块传输支持大体积的单文件游戏。"""
    with stream:
        prefix = stream.read(65536)
        offset = len(codecs.BOM_UTF8) if prefix.startswith(codecs.BOM_UTF8) else 0
        while match := _PREAMBLE.match(prefix, offset):
            offset = match.end()
        yield prefix[:offset] + PREVIEW_BOOTSTRAP + prefix[offset:]
        while chunk := stream.read(65536):
            yield chunk
