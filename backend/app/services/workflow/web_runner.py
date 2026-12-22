"""工作流 API 与独立网页构建服务之间的本机通信。"""

import asyncio
import json
import os
from contextlib import suppress
from pathlib import Path

MAX_LINE_BYTES = 512 * 1024


def allowed_node_entry(args: list[str]) -> bool:
    """测试入口只接收相对脚本路径或通配符，不接受 Node 选项。普通脚本仅限 scripts 目录。"""
    entry = args[1]
    paths = args[2:] if entry == "--test" else [entry]
    if entry != "--test" and not entry.startswith("scripts/"):
        return False
    return all(not path.startswith(("-", "/")) and path.endswith((".js", ".cjs", ".mjs"))
               and not any(part in {"", ".", ".."} for part in path.split("/"))
               and not any(c in path for c in "\\:\r\n\x00") for path in paths)


def socket_path() -> str:
    """无独立构建服务时仍须通过本地隔离环境执行。"""
    path = os.getenv("GAME_WEB_RUNNER_SOCKET", "")
    if path and not os.path.isabs(path):
        raise ValueError("GAME_WEB_RUNNER_SOCKET 必须指定本机套接字的绝对路径")
    return path


def _result(line: bytes) -> dict:
    """只接受完整的单行回执，避免把半截输出或协议错误记为验证通过。"""
    if len(line) > MAX_LINE_BYTES or not line.endswith(b"\n"):
        raise ValueError("网页构建服务没有返回完整回执")
    try:
        data = json.loads(line.decode("utf-8"))
    except (ValueError, RecursionError):
        raise ValueError("网页构建服务回执无法解析") from None
    if isinstance(data, dict) and isinstance(data.get("error"), str):
        raise ValueError("网页构建服务执行失败：" + data["error"][:1000])
    if (not isinstance(data, dict) or type(data.get("exit_code")) is not int
            or not isinstance(data.get("output"), str) or data.get("sandbox") != "bubblewrap"):
        raise ValueError("网页构建服务回执格式无效")
    return {"exit_code": data["exit_code"], "output": data["output"][-40000:], "sandbox": data["sandbox"]}


async def execute(path: str, workspace: Path, args: list[str], timeout: int) -> dict:
    """每条命令单独连接。只传工作区、参数与时限，依赖安装也使用服务端的离线沙箱。"""
    if not workspace.is_absolute() or ".." in workspace.parts:
        raise ValueError("网页构建需要工作区的绝对路径")
    if type(timeout) is not int or not 1 <= timeout <= 600:
        raise ValueError("网页构建时限必须是 1 到 600 秒之间的整数")
    request = {"workspace": str(workspace), "args": args, "timeout": timeout}
    line = json.dumps(request, ensure_ascii=False, separators=(",", ":")).encode("utf-8") + b"\n"
    if len(line) > MAX_LINE_BYTES:
        raise ValueError("网页构建请求超过 512 KiB")

    try:
        # 执行器负责命令本身的超时，外层另留启动、清理和传输回执的时间。
        async with asyncio.timeout(timeout + 60):
            reader, writer = await asyncio.open_unix_connection(path, limit=MAX_LINE_BYTES)
            try:
                writer.write(line)
                await writer.drain()
                response = await reader.readline()
            except BaseException:
                # 取消或超时时丢弃未发完的请求，立即断连通知执行器终止本次任务。
                writer.transport.abort()
                raise
            finally:
                writer.close()
                with suppress(ConnectionError):
                    await writer.wait_closed()
    except TimeoutError:
        raise TimeoutError("等待网页构建服务返回结果超时") from None
    except OSError:
        raise OSError("网页构建服务连接失败，请检查服务与套接字权限") from None
    except ValueError:
        raise ValueError("网页构建服务回执超过大小限制") from None
    return _result(response)
