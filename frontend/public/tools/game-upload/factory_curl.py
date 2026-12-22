"""检查工厂直连，或用 MCP 单文件凭据上传工程 ZIP 和参考资料。"""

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
UPLOAD_URLS = {"project": UPLOAD_URL, "reference": "https://pagent.ahagamecenter.com/mcp/references/upload"}
UPLOAD_HEADER = "X-MCP-Upload"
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


def find_curl():
    curl = shutil.which("curl.exe" if os.name == "nt" else "curl")
    if not curl:
        raise ValueError("当前环境找不到 curl")
    return curl


def check_request_id(request_id):
    if not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id):
        raise ValueError("请提供原 request_id，首次上传请指定唯一标识")


def prepare(path, kind, request_id=None):
    """只读取本地文件，输出可直接传给 get_upload_info 的参数，不包含本机目录。"""
    if kind not in ("project", "reference"):
        raise ValueError("请指定 project 或 reference")
    if not path.is_file() or re.search(r"[:\\\x00-\x1f\x7f]", path.name):
        raise ValueError("请选择普通文件，文件名不能含路径分隔符、冒号或控制字符")
    size = path.stat().st_size
    if kind == "project" and (path.suffix.lower() != ".zip" or not 0 < size <= 500_000_000):
        raise ValueError("请选择不超过 500 MB 的有效 ZIP 文件")
    if kind == "reference" and not 0 < size <= 64 * 1024**2:
        raise ValueError("请选择不超过 64 MiB 的非空参考资料")
    if request_id is not None:
        check_request_id(request_id)
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(block)
    info = {"kind": kind, "filename": path.name, "sha256": digest.hexdigest(),
            "size_bytes": size, "temporary_upload": True}
    if request_id is not None:
        info["request_id"] = request_id
    return info


def post_file(curl, path, kind, request_id, header):
    """只向固定 HTTPS 入口提交原始字节。禁用 curl 文件名展开，拒绝跟随重定向。"""
    url = UPLOAD_URLS[kind] + "?" + urlencode({"filename": path.name, "request_id": request_id})
    command = [curl, *CURL_DIRECT, "--silent", "--globoff", "--connect-timeout", "10", "--max-time", "900",
               "--header", "@-", "--header", "Content-Type: application/octet-stream", "--header", "Expect:",
               "--upload-file", str(path.resolve()), "--request", "POST", "--write-out", "\n%{http_code}", url]
    # 仅标准输入承载认证头。子进程不继承长期令牌，日志也不复制响应正文或 curl 错误文本。
    env = {k: v for k, v in os.environ.items() if k.upper() != "GAME_AGENT_MCP_TOKEN"}
    result = subprocess.run(command, input=(header + "\n").encode("ascii"), capture_output=True, env=env)
    body, _, status = result.stdout.rpartition(b"\n")
    if result.returncode or status != b"200":
        code = status.decode("ascii") if re.fullmatch(rb"[0-9]{3}", status) else "000"
        hint = "。直连失败时请在系统浏览器打开 MCP 返回的 browser_upload_url" if result.returncode else ""
        raise ValueError(f"上传未确认，curl={result.returncode} HTTP={code}。请保留原上传标识{hint}")
    return read_object(body)


def read_object(data):
    """错误中不得包含带上传凭据的 JSON 内容。"""
    try:
        value = json.loads(data)
    except (ValueError, RecursionError):
        raise ValueError("工厂数据不是有效 JSON，请重新核对回执") from None
    if not isinstance(value, dict):
        raise ValueError("请提供工厂返回的 JSON 对象")
    return value


def upload(curl, path, request_id):
    """兼容原 --zip 模式，仅此模式读取本机 Bearer。"""
    check_request_id(request_id)
    token = os.getenv("GAME_AGENT_MCP_TOKEN", "")
    if not token or not token.isascii() or any(ord(c) <= 32 or ord(c) >= 127 for c in token):
        raise ValueError("当前终端缺少有效的 GAME_AGENT_MCP_TOKEN，请从本机现有接入配置载入")
    local = prepare(path, "project")
    receipt = post_file(curl, path, "project", request_id, "Authorization: Bearer " + token)
    if receipt.get("sha256") != local["sha256"] or not receipt.get("upload_id"):
        raise ValueError("工厂回执与本地 ZIP 不一致，请保留原上传标识")
    print(json.dumps({"upload_id": receipt["upload_id"], "sha256": receipt["sha256"]}, ensure_ascii=False))


def verified_receipt(local, receipt):
    """复用已有回执和新上传均逐项核验，只输出白名单字段。"""
    project = local["kind"] == "project"
    name_key = "filename" if project else "name"
    id_key = "upload_id" if project else "reference_path"
    if (not isinstance(receipt, dict) or receipt.get(name_key) != local["filename"]
            or type(receipt.get("bytes")) is not int or receipt["bytes"] != local["size_bytes"]
            or receipt.get("sha256") != local["sha256"]):
        raise ValueError("工厂回执与本地文件不一致，请保留原上传标识")
    identifier = receipt.get(id_key)
    pattern = r"[a-f0-9]{32}" if project else (
        r"mcp-inputs/[a-z0-9_-]{1,128}/" + local["sha256"] + "/" + re.escape(local["filename"]))
    if not isinstance(identifier, str) or not re.fullmatch(pattern, identifier):
        raise ValueError("工厂回执缺少有效的 " + id_key)
    return {key: receipt[key] for key in (id_key, name_key, "bytes", "sha256")}


def temporary_upload(path, info):
    """先核对本地内容，再使用单文件凭据。已签收时无需联网或安装 curl。"""
    kind = info.get("kind")
    local = prepare(path, kind)
    if info.get("matched_upload") is not None:
        return verified_receipt(local, info["matched_upload"])
    if (info.get("url") != UPLOAD_URLS[kind] or info.get("method", "POST") != "POST"
            or type(info.get("size_bytes")) is not int
            or any(info.get(key) != local[key] for key in ("filename", "size_bytes", "sha256"))):
        raise ValueError("上传地址或文件与 MCP 回执不符，请重新执行 --prepare")
    request_id = info.get("request_id")
    check_request_id(request_id)
    headers = info.get("upload_headers")
    if not isinstance(headers, dict) or set(headers) != {UPLOAD_HEADER}:
        raise ValueError("请选择仅含单文件上传凭据的 MCP 回执")
    ticket = headers[UPLOAD_HEADER]
    if not isinstance(ticket, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", ticket):
        raise ValueError("临时上传凭据无效，请重新调用 get_upload_info")
    receipt = post_file(find_curl(), path, kind, request_id, UPLOAD_HEADER + ": " + ticket)
    return verified_receipt(local, receipt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--zip", type=Path, help="校验连接后用本机令牌上传工程 ZIP，默认只检查连接")
    mode.add_argument("--prepare", type=Path, help="计算文件摘要并输出 get_upload_info 的 JSON 参数")
    mode.add_argument("--upload", type=Path, help="从标准输入读取 get_upload_info 的 JSON 回执并上传")
    parser.add_argument("--kind", choices=UPLOAD_URLS, help="--prepare 的文件用途，默认 project")
    parser.add_argument("--request-id", help="同一文件重试时使用原标识，适用于 --prepare 和 --zip")
    args = parser.parse_args()
    if args.prepare:
        print(json.dumps(prepare(args.prepare, args.kind or "project", args.request_id)))
        return
    if args.kind:
        parser.error("--kind 仅用于 --prepare")
    if args.upload:
        if args.request_id:
            parser.error("--upload 自动使用凭据绑定的 request_id")
        if sys.stdin.isatty():
            raise ValueError("请用进程管道传入 get_upload_info 返回值，切勿在终端粘贴凭据")
        # 在 Windows 上优先读取原始字节，让 JSON 自行识别 UTF-8 或 UTF-16。
        info = read_object(getattr(sys.stdin, "buffer", sys.stdin).read())
        info = info.get("structuredContent", info)
        if not isinstance(info, dict):
            raise ValueError("请传入 get_upload_info 的 JSON 结果")
        print(json.dumps(temporary_upload(args.upload, info)))
        return
    curl = find_curl()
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
