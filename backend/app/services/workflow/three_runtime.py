"""固定 Three.js 发行版，运行阶段只读取已校验的本地依赖。"""

import hashlib
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

CACHE = Path(__file__).resolve().parents[4] / "resources/game-production/h5-game-base/three-r180"
VENDOR = "vendor/three-r180"
FILES = {
    "three.module.min.js": "e2b5ee6bccd38fd6d8a2428546b83c5f2426d84b152ef82be8055556e3b40eb6",
    "three.core.min.js": "61ba0df005b05991361d040d8ff670e1aadfd0ce7aeebd1fdb0725957a8957de",
    "LICENSE.txt": "bfe119ea4fd413f5f7ca3fcd63adb0c4a073ed39daa2fe7d3e6b769e21272601",
}


def put_verified(path: Path, data: bytes, digest: str) -> None:
    """只允许首次写入和同内容重试。临时文件与目标同目录，避免覆盖现有文件。"""
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("依赖或素材摘要不符：" + path.name)
    if path.exists():
        if path.is_file() and path.stat().st_size == len(data) and path.read_bytes() == data:
            return
        raise ValueError("已有同名文件，未覆盖：" + path.name)
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent) as temp:
        temp.write(data)
        temp.flush()
        os.fchmod(temp.fileno(), 0o644)
        os.link(temp.name, path)


def install(workspace: Path) -> None:
    """开发阶段无需联网、运行包管理器或执行上传工程里的安装命令。"""
    from app.services.workflow.import_runtime import plain_path

    for name, digest in FILES.items():
        source = CACHE / name
        if not source.is_file():
            raise ValueError("服务端缺少 Three.js 依赖，请执行 scripts/game-import/prepare-three-runtime.py")
        put_verified(plain_path(workspace, f"{VENDOR}/{name}"), source.read_bytes(), digest)
