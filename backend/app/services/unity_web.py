"""识别 Unity Web 构建的真实压缩方式，供试玩和浏览器验收使用。"""

import re
from pathlib import Path

# 与隔离验收的 build-server.mjs 一致，只给标准数据、代码和框架文件补充支持。
_BUILD_FILE = re.compile(r"[^./\\][^/\\]*\.(?:data|(?:data|wasm|framework\.js)\.(?:br|gz))", re.I)
_MEDIA_TYPES = {".wasm": "application/wasm", ".js": "application/javascript", ".json": "application/json"}
_ENCODINGS = {".br": "br", ".gz": "gzip"}


def is_build_asset(relative: Path) -> bool:
    """仅支持网页入口旁或 Build/ 下的文件，不把通用压缩后缀加入静态白名单。"""
    return relative.parts[:-1] in ((), ("Build",)) and bool(_BUILD_FILE.fullmatch(relative.name))


def response_headers(path: Path, *, prefix: bytes | None = None) -> dict[str, str]:
    """标准导出按后缀发送压缩头，.unityweb 保持原先的文件头检测。"""
    suffix = path.suffix.lower()
    if suffix != ".unityweb" and not _BUILD_FILE.fullmatch(path.name):
        return {}
    inner = path.with_suffix("").suffix.lower() if suffix != ".data" else suffix
    headers = {"Content-Type": _MEDIA_TYPES.get(inner, "application/octet-stream")}
    if suffix != ".unityweb":
        if suffix in _ENCODINGS:
            headers["Content-Encoding"] = _ENCODINGS[suffix]
        return headers
    if prefix is None:
        with path.open("rb") as stream:
            prefix = stream.read(64)
    if prefix.startswith(b"\x1f\x8b\x08"):
        headers["Content-Encoding"] = "gzip"
    elif 0 <= prefix.find(b"UnityWeb Compressed Content (brotli)") <= 3:
        headers["Content-Encoding"] = "br"
    return headers
