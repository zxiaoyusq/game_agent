"""通过本机已配置的 Codex MCP 客户端保存原图。仅使用 Python 3 标准库。"""

import argparse
import base64
import binascii
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from threading import Timer


EXTENSIONS = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}
IDENTIFIER = re.compile(r"[a-z0-9_-]{1,128}")


def request(process, number, method, params):
    """只读取对应的 RPC 结果，不输出通知、原始图像数据或客户端内部信息。"""
    message = {"id": number, "method": method, "params": params}
    # 本地客户端离线时应及时给出提示，避免脚本一直等待。
    timer = Timer(120, process.kill)
    timer.start()
    try:
        process.stdin.write(json.dumps(message).encode() + b"\n")
        process.stdin.flush()
        for line in process.stdout:
            reply = json.loads(line)
            if "method" in reply:
                if "id" in reply:
                    raise RuntimeError("Codex 需要交互确认，请先在客户端完成授权，脚本不会代为批准。")
                continue
            if reply.get("id") != number:
                continue
            if "error" in reply:
                if reply["error"].get("code") == -32601:
                    raise RuntimeError("当前 Codex CLI 不支持所需的 MCP 调用，请更新 CLI。")
                raise RuntimeError("Codex 调用失败，请确认同一环境的 MCP 服务名、连接和权限。")
            return reply["result"]
        raise RuntimeError("Codex 进程已退出或请求超时，请检查客户端的网络和配置。")
    finally:
        timer.cancel()


def save_image(reply, identifier, directory):
    """只处理图片块。核对原编号、长度和 SHA-256 后独占创建本地文件。"""
    info = reply.get("structuredContent") or {}
    images = [item for item in reply.get("content", []) if item.get("type") == "image"]
    if info.get("id") != identifier or len(images) != 1 or not IDENTIFIER.fullmatch(identifier):
        raise RuntimeError("没有收到对应的原图，请核对作业是否已完成、身份和工厂版本。")
    block = images[0]
    suffix = EXTENSIONS.get(block.get("mimeType"))
    if not suffix:
        raise RuntimeError("图片格式不受支持。")
    raw = base64.b64decode(block["data"], validate=True)
    digest = hashlib.sha256(raw).hexdigest()
    if len(raw) != info.get("bytes", info.get("size")) or digest != info.get("sha256"):
        raise RuntimeError("原图大小或 SHA-256 不符，已拒绝保存。")

    # 文件名由已校验的编号生成，忽略回执中的任意路径，重试不覆盖已有文件。
    target = directory / ("image-" + identifier + "." + suffix)
    try:
        stream = target.open("xb")
    except FileExistsError:
        if target.is_symlink() or not target.is_file() or target.stat().st_size != len(raw) or target.read_bytes() != raw:
            raise RuntimeError("同名文件已存在且内容不同，请换一个输出目录。") from None
    else:
        try:
            with stream:
                stream.write(raw)
            if target.read_bytes() != raw:
                raise RuntimeError("写入后校验失败。")
        except BaseException:
            target.unlink(missing_ok=True)
            raise
    print(f"已核验 {target}  {len(raw)} 字节  SHA-256 {digest}", flush=True)


def fetch(process, args):
    # 由 Codex 自己加载已授权的 MCP 配置。只创建临时线程，不发送模型请求。
    request(process, 1, "initialize", {"clientInfo": {"name": "game_image_save", "version": "1.0.0"},
                                       "capabilities": {"experimentalApi": True}})
    process.stdin.write(b'{"method":"initialized","params":{}}\n')
    thread = request(process, 2, "thread/start", {"ephemeral": True, "cwd": os.getcwd()})["thread"]["id"]
    number = 2

    def call(tool, arguments):
        nonlocal number
        number += 1
        reply = request(process, number, "mcpServer/tool/call", {
            "threadId": thread, "server": args.server, "tool": tool, "arguments": arguments,
        })
        if reply.get("isError"):
            raise RuntimeError(f"{tool} 取件失败，请确认原提交身份、图片权限和 inline_image 支持。")
        return reply

    if args.jobs:
        for job_id in args.jobs:
            result = call("get_image_job", {"job_id": job_id, "inline_image": True})
            save_image(result, job_id, args.out)
        return

    # 工单先按来源筛出生成图，再逐张取原图。独立单图作业请用 --jobs。
    offset = 0
    while True:
        page = call("query_artifacts", {"run_id": args.run, "generated_images_only": True,
                                        "offset": offset, "limit": 20})["structuredContent"]
        if not page["total"]:
            raise RuntimeError("这次运行没有已保存的生成图。")
        for item in page["items"]:
            identifier = item["id"]
            if not IDENTIFIER.fullmatch(identifier):
                raise RuntimeError("产物编号无效。")
            reply = call("query_artifacts", {"run_id": args.run, "artifact_id": identifier,
                                            "generated_images_only": True, "inline_image": True})
            save_image(reply, identifier, args.out)
        if not page["has_more"]:
            break
        if page["next_offset"] <= offset:
            raise RuntimeError("产物清单分页异常，请稍后重试。")
        offset = page["next_offset"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--server", default="game_agent", help="Codex 中的工厂 MCP 服务名")
    parser.add_argument("--out", type=Path, required=True, help="原图保存目录")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--jobs", nargs="+", help="一个或多个独立单图作业的完整编号")
    source.add_argument("--run", help="下载这个运行编号下的全部生成图")
    args = parser.parse_args()
    if not all(IDENTIFIER.fullmatch(x) for x in args.jobs or [args.run]):
        parser.error("请填写完整的作业或运行编号。")
    codex = shutil.which("codex")
    if not codex:
        parser.error("请在已配置工厂 MCP 的 Codex CLI 环境运行本脚本。")
    args.out = args.out.expanduser().resolve()
    args.out.mkdir(parents=True, exist_ok=True)
    with subprocess.Popen([codex, "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL) as process:
        try:
            fetch(process, args)
        finally:
            process.stdin.close()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        sys.exit(str(error))
    except (OSError, ValueError, binascii.Error, KeyError, TypeError):
        sys.exit("无法连接 Codex、解析图片或写入文件，请核对 CLI 版本和本地目录权限。")
