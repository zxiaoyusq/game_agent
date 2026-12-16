"""识别 Unity Web 构建的真实压缩方式，供试玩和浏览器验收使用。"""

from pathlib import Path


def response_headers(path: Path, *, prefix: bytes | None = None) -> dict[str, str]:
    """最后一层 .unityweb 表示容器，内层后缀决定 MIME，文件头决定传输编码。"""
    if path.suffix.lower() != ".unityweb":
        return {}
    inner = path.with_suffix("").suffix.lower()
    media_type = {".wasm": "application/wasm", ".js": "application/javascript", ".json": "application/json"}
    headers = {"Content-Type": media_type.get(inner, "application/octet-stream")}
    if prefix is None:
        with path.open("rb") as stream:
            prefix = stream.read(64)
    if prefix.startswith(b"\x1f\x8b\x08"):
        headers["Content-Encoding"] = "gzip"
    elif 0 <= prefix.find(b"UnityWeb Compressed Content (brotli)") <= 3:
        headers["Content-Encoding"] = "br"
    return headers
