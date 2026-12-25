"""systemd 每条连接启动一个普通用户进程。只允许现有来源适配器和固定的工具参数。"""

import json
import os
import sys
import tempfile
import zipfile
from argparse import Namespace
from contextlib import redirect_stdout
from pathlib import Path

sys.path[:0] = ["/srv/deps", "/srv/backend", "/srv/tools"]
from app.services.workflow import capture_transport, game_sources, import_archive
from portal_release import browser, capture_portal


def handle(request, output):
    """从只读部署配置重新鉴别来源，所有中间文件限定在本服务独占的临时目录。"""
    if (not isinstance(request, dict) or set(request) - {"url", "metadata_only"}
            or not isinstance(request.get("url"), str) or type(request.get("metadata_only", False)) is not bool):
        raise ValueError("采集请求参数无效")
    os.environ["GAME_IMPORT_OWNED_ROOTS"] = Path("/srv/capture-roots.txt").read_text().strip()
    page = game_sources.portal_page(game_sources.normalize_game_url(request["url"]))
    if not page or page[1] != request["url"]:
        raise ValueError("只允许已支持的规范游戏入口")
    with tempfile.TemporaryDirectory(prefix="capture-") as work:
        dest = Path(work) / "capture"
        args = Namespace(url=page[1], output=dest, sessions=1, actions=None, require_files=None, compare_build=None,
                         metadata_only=request.get("metadata_only", False))
        # 工具原有的控制台输出不能混入二进制回执。子进程的 stdout 也与业务流隔离。
        with redirect_stdout(sys.stderr):
            capture_portal(args)
        if page[0] == "y8":
            info = json.loads((dest / "capture.json").read_bytes())
            archive = dest / info["filename"]
            manifest = import_archive.archive_manifest(archive)
            if manifest["skipped"] or "index.html" not in {f["path"] for f in manifest["files"]}:
                raise ValueError("Y8 包缺少入口或包含无效文件")
            build = Path(work) / "build"
            with zipfile.ZipFile(archive) as package:
                package.extractall(build)
            browser("replay-portal.mjs", build, dest / "replay.json")
        capture_transport.send_result(output, dest)


if __name__ == "__main__":
    # socket 仅作二进制回传，浏览器不继承连接。服务日志不记录用户链接或原始响应。
    with os.fdopen(os.dup(1), "wb") as output:
        os.dup2(2, 1)
        try:
            line = sys.stdin.buffer.readline(4096)
            if not line.endswith(b"\n"):
                raise ValueError("请求过长")
            with open(os.devnull, "rb") as empty:
                os.dup2(empty.fileno(), 0)
            handle(json.loads(line), output)
        except Exception as error:
            print("隔离采集未完成", type(error).__name__, file=sys.stderr)
            output.write(b'{"error":"unavailable"}\n')
