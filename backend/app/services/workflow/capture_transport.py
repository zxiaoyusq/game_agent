"""API 与隔离浏览器的单次采集通信。只传规范 URL，文件流不携带宿主路径。"""

import json
import os
import re
import shutil
import socket
from pathlib import Path

from app.services.workflow.import_archive import MAX_UPLOAD_BYTES

# 只有固定名称的观察证据和一个运行包可以穿过进程边界，禁止任意文件名和目录。
_LIMITS = {"capture.json": 48_000_000, "observation.json": 48_000_000, "observation-1.json": 48_000_000,
           "replay.json": 2_000_000, "replay.png": 12_000_000}


def socket_path() -> str:
    """复用现有只读套接字目录。配置了隔离服务后不降级为业务进程本地执行。"""
    if path := os.getenv("GAME_CAPTURE_SOCKET"):
        if not os.path.isabs(path):
            raise ValueError("隔离采集需要绝对套接字路径")
        return path
    runner = os.getenv("GAME_WEB_RUNNER_SOCKET")
    return str(Path(runner).with_name("capture.sock")) if runner else ""


def socket_ready() -> bool:
    """能力查询只检查套接字是否已挂载，既不触发采集，也不透露配置路径。"""
    try:
        path = socket_path()
        return bool(path and Path(path).is_socket())
    except (OSError, ValueError):
        return False


def _validate(files: dict):
    if not isinstance(files, dict) or "capture.json" not in files or len(files) > 5:
        raise ValueError("采集文件清单无效")
    archives = 0
    for name, size in files.items():
        limit = _LIMITS.get(name, 0)
        if re.fullmatch(r"[a-zA-Z0-9_-]{1,175}\.zip", name):
            limit = MAX_UPLOAD_BYTES
            archives += 1
        if type(size) is not int or not 0 < size <= limit or archives > 1:
            raise ValueError("采集文件名、数量或长度无效")


def send_result(stream, folder: Path):
    """先核对工作目录中工具的直接产物，再分块发送，避免把整个运行包放入内存。"""
    files = {}
    for child in sorted(folder.iterdir()):
        if child.is_symlink() or not child.is_file():
            raise ValueError("采集结果必须是普通文件")
        files[child.name] = child.stat().st_size
    _validate(files)
    stream.write(json.dumps({"files": files}).encode() + b"\n")
    for name in files:
        with (folder / name).open("rb") as source:
            shutil.copyfileobj(source, stream, 1024 * 1024)
    stream.flush()


def receive_result(stream, folder: Path):
    """不解压外层包，只写入本次空目录，实际 ZIP、摘要与观察语义仍由签收流程独立核验。"""
    header = stream.readline(4096)
    if not header.endswith(b"\n"):
        raise ValueError("采集服务未返回完整回执")
    response = json.loads(header)
    if not isinstance(response, dict):
        raise ValueError("采集服务回执格式无效")
    if response.get("error"):
        raise ValueError("隔离浏览器未能取得可用运行包，请核对来源、站点访问和发布目录")
    files = response.get("files")
    _validate(files)
    folder.mkdir()
    for name, size in files.items():
        with (folder / name).open("xb") as target:
            remaining = size
            while remaining:
                block = stream.read(min(remaining, 1024 * 1024))
                if not block:
                    raise ValueError("采集文件传输中断")
                target.write(block)
                remaining -= len(block)
    if stream.read(1):
        raise ValueError("采集结果含未声明的数据")


def capture(path: str, url: str, folder: Path, *, metadata_only: bool = False):
    """不向隔离服务传递业务身份、请求头、文件系统路径或命令参数。"""
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(315)
            client.connect(path)
            request = {"url": url}
            if metadata_only:
                request["metadata_only"] = True
            client.sendall(json.dumps(request).encode() + b"\n")
            with client.makefile("rb") as stream:
                receive_result(stream, folder)
    except OSError as exc:
        raise ValueError("隔离采集服务当前不可用，请检查浏览器服务状态后重试") from exc
