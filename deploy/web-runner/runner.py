"""处理 systemd 传入的一条本地构建请求。服务与沙箱均无管理员权限。"""

import json
import os
import re
import selectors
import socket
import subprocess
import time

MAX_LINE_BYTES = 512 * 1024
# 主机目录由服务管理器绑定。客户端只能选单个工程或当前任务副本。
WORKSPACES = (
    (re.compile(r"/service/games/([a-zA-Z0-9_-]+)"), "/srv/games"),
    (re.compile(r"/service/backend/data/workflow/inputs/([a-z0-9_-]+/standalone/workspace)"), "/srv/inputs"),
    (re.compile(r"/service/backend/data/workflow/inputs/(import-original-baseline-[a-z0-9_]+/games/[a-zA-Z0-9_-]+)"), "/srv/inputs"),
)


def open_workspace(path):
    """逐级拒绝链接，最终使用打开的目录描述符绑定，避免检查与挂载之间被替换。"""
    flags = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_PATH
    for pattern, base in WORKSPACES:
        match = pattern.fullmatch(path)
        if not match:
            continue
        fd = os.open(base, flags)
        try:
            for part in match[1].split("/"):
                child = os.open(part, flags, dir_fd=fd)
                os.close(fd)
                fd = child
            return os.dup(fd)
        finally:
            os.close(fd)
    raise ValueError("未登记的工作区")


def allowed_node_entry(args: list[str]) -> bool:
    """测试入口只接收相对脚本路径或通配符，不接受 Node 选项。普通脚本仅限 scripts 目录。"""
    entry = args[1]
    paths = args[2:] if entry == "--test" else [entry]
    if entry != "--test" and not entry.startswith("scripts/"):
        return False
    return all(not path.startswith(("-", "/")) and path.endswith((".js", ".cjs", ".mjs"))
               and not any(part in {"", ".", ".."} for part in path.split("/"))
               and not any(c in path for c in "\\:\r\n\x00") for path in paths)


def allowed(args):
    """只接收工程工具已定义的 Node 和 npm 入口，不接收环境变量、网络和挂载参数。"""
    if not isinstance(args, list) or not 2 <= len(args) <= 512:
        return False
    if not all(isinstance(s, str) and len(s.encode()) < 131072 and "\x00" not in s for s in args):
        return False
    if args[0] == "node":
        return args[1] in ("/opt/game-agent/browser-check.mjs", "/opt/game-agent/motion-check.mjs") or allowed_node_entry(args)
    if args[0] != "npm":
        return False
    if args[1] == "run":
        return len(args) == 3 and args[2] in ("build", "test", "check")
    return args[1:] in (
        ["test"], ["ci", "--no-audit", "--no-fund"],
        ["install", "--package-lock=false", "--no-audit", "--no-fund"],
        ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-dev", "--save-exact", "playwright@1.63.0"],
        ["install", "--prefix", ".game-agent/browser", "--ignore-scripts", "--no-audit", "--no-fund", "playwright@1.63.0"],
    )


def command(fd, args):
    """浏览器只需回环。依赖缓存私有可写，每次执行后随临时文件系统销毁。"""
    cmd = ["/usr/bin/bwrap", "--unshare-all", "--die-with-parent", "--new-session", "--clearenv", "--cap-drop", "ALL",
           "--ro-bind", "/srv/runtime", "/", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
           "--tmpfs", "/dev/shm", "--bind-fd", str(fd), "/workspace", "--chdir", "/workspace"]
    env = {
        "PATH": "/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "HOME": "/tmp", "CI": "true",
        "NPM_CONFIG_CACHE": "/tmp/npm-cache", "NPM_CONFIG_OFFLINE": "true",
        "NPM_CONFIG_UPDATE_NOTIFIER": "false", "PLAYWRIGHT_BROWSERS_PATH": "/opt/browsers",
    }
    for key, value in env.items():
        cmd.extend(("--setenv", key, value))
    if args[1] in ("install", "ci"):
        # 仅固定初始化命令交给 shell；项目参数原样通过位置参数传入。
        cmd.extend(("/bin/sh", "-ec", 'cp -R /opt/npm-cache /tmp/npm-cache && exec "$@"', "prepare"))
    return cmd + args


def execute(client, request):
    """限制日志体积；客户端取消时立即终止整个 PID 命名空间。"""
    args = request["args"]
    timeout = request["timeout"]
    if type(timeout) is not int or not 1 <= timeout <= 600 or not allowed(args):
        raise ValueError("无效的构建参数")
    fd = open_workspace(request["workspace"])
    try:
        process = subprocess.Popen(command(fd, args), pass_fds=(fd,), stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env={})
    finally:
        os.close(fd)
    tail = bytearray()
    try:
        deadline = time.monotonic() + timeout
        with selectors.DefaultSelector() as poll:
            poll.register(client, selectors.EVENT_READ)
            poll.register(process.stdout, selectors.EVENT_READ)
            while True:
                delay = deadline - time.monotonic()
                if delay <= 0:
                    return {"error": "网页命令执行超时"}
                for key, _ in poll.select(delay):
                    if key.fileobj is client:
                        return None
                    block = os.read(process.stdout.fileno(), 16384)
                    if not block:
                        code = process.wait(timeout=max(0.1, deadline - time.monotonic()))
                        return {"exit_code": code, "output": tail.decode(errors="replace"), "sandbox": "bubblewrap"}
                    tail.extend(block)
                    del tail[:-40000]
    finally:
        if process.poll() is None:
            process.kill()
        process.wait()
        process.stdout.close()


def main():
    # 每个连接由独立的 systemd 实例处理。日志和异常均不附带请求正文。
    with socket.socket(fileno=0) as client:
        client.settimeout(5)
        try:
            with client.makefile("rb") as stream:
                line = stream.readline(MAX_LINE_BYTES + 1)
            if len(line) > MAX_LINE_BYTES or not line.endswith(b"\n"):
                raise ValueError("无效请求")
            result = execute(client, json.loads(line))
        except (ValueError, KeyError, TypeError, RecursionError, UnicodeError):
            result = {"error": "构建请求或工作区不符合要求"}
        except (OSError, subprocess.SubprocessError):
            result = {"error": "工作区不可用或构建进程启动失败"}
        if result is not None:
            try:
                client.sendall(json.dumps(result, ensure_ascii=False).encode() + b"\n")
            except OSError:
                pass


if __name__ == "__main__":
    main()
