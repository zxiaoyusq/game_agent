"""用运行任务的终端核验 curl，并通过同一条已验证的 HTTPS 路径发送游戏 ZIP。"""

import argparse
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode

UPLOAD_URL = "https://pagent.ahagamecenter.com/mcp/projects/upload"
# -q 必须是首参数：不读用户 curlrc，探测和携带凭据的上传均只允许直连。
CURL_DIRECT = ("-q", "--noproxy", "*")


def probe(curl):
    """只向实际上传接口发空 POST，只有预期的业务鉴权响应才判作成功。"""
    command = [curl, *CURL_DIRECT, "--silent", "--connect-timeout", "8", "--max-time", "12",
               "--data-binary", "", "--write-out", "\n%{http_code} %{http_connect} %{time_appconnect} %{remote_ip}", UPLOAD_URL]
    result = subprocess.run(command, capture_output=True)
    body, _, metrics = result.stdout.rpartition(b"\n")
    print(f"直连：curl={result.returncode} HTTP/代理CONNECT/TLS耗时/连接对端={metrics.decode('ascii', 'replace')}")
    try:
        reply = json.loads(body)
        return (result.returncode == 0 and metrics.startswith(b"401 ") and isinstance(reply, dict)
                and "bearer" in str(reply.get("error", "")).lower())
    except (ValueError, UnicodeError):
        return False


def upload(curl, path, request_id):
    """令牌通过标准输入交给 curl；文件从磁盘流式上传，回执与本地 ZIP 核对。"""
    if not path.is_file() or path.suffix.lower() != ".zip" or not 0 < path.stat().st_size <= 500_000_000:
        raise ValueError("请选择不超过 500 MB 的有效 ZIP 文件")
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id or ""):
        raise ValueError("请提供原 request_id，首次上传请指定唯一标识")
    token = os.getenv("GAME_AGENT_MCP_TOKEN", "")
    if not token or not token.isascii() or any(ord(c) <= 32 or ord(c) >= 127 for c in token):
        raise ValueError("当前终端缺少有效的 GAME_AGENT_MCP_TOKEN，请从本机现有接入配置载入")
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(block)
    url = UPLOAD_URL + "?" + urlencode({"filename": path.name, "request_id": request_id})
    command = [curl, *CURL_DIRECT, "--silent", "--connect-timeout", "10", "--max-time", "900",
               "--header", "@-", "--header", "Content-Type: application/octet-stream", "--header", "Expect:",
               "--upload-file", str(path.resolve()), "--request", "POST", "--write-out", "\n%{http_code}", url]
    result = subprocess.run(command, input=("Authorization: Bearer " + token + "\n").encode("ascii"), capture_output=True)
    body, _, status = result.stdout.rpartition(b"\n")
    if result.returncode or status != b"200":
        raise ValueError(f"上传未确认，curl={result.returncode} HTTP={status.decode('ascii', 'replace')}。请保留原上传标识")
    receipt = json.loads(body)
    if receipt.get("sha256") != digest.hexdigest() or not receipt.get("upload_id"):
        raise ValueError("工厂回执与本地 ZIP 不一致，请保留原上传标识")
    print(json.dumps({"upload_id": receipt["upload_id"], "sha256": receipt["sha256"]}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, help="连接通过后上传指定的工程 ZIP；默认只检查连接")
    parser.add_argument("--request-id", help="同一 ZIP 重试时使用原标识")
    args = parser.parse_args()
    curl = shutil.which("curl.exe" if os.name == "nt" else "curl")
    if not curl:
        raise ValueError("当前环境找不到 curl")
    version = subprocess.check_output([curl, "-q", "--version"]).decode(errors="replace").splitlines()[0]
    print(datetime.now().astimezone().isoformat(timespec="seconds"), platform.system(), platform.release(), version)
    if not probe(curl):
        raise ValueError("当前终端尚未取得上传接口的 401 认证响应。请将以上无凭据结果交给维护者")
    print("curl 的 HTTPS 握手和工厂上传入口均已验证。")
    if args.zip:
        upload(curl, args.zip, args.request_id)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
