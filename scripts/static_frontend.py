"""正式站使用独立的非特权 Nginx，只开放构建产物、发布目录和既有业务路由。"""

import ipaddress
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def _port(name: str, default: int) -> int:
    value = int(os.getenv(name) or default)
    if not 1024 <= value <= 65535:
        raise ValueError(f"{name} 需要使用 1024 到 65535 之间的端口")
    return value


def render() -> str:
    """默认仅接受本机网关。远程网关须显式指定受信来源，不能把整个互联网列为可信。"""
    domain = os.getenv("FRONTEND_DOMAIN") or "pagent.ahagamecenter.com"
    if len(domain) > 253 or not all(
        re.fullmatch(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", label)
        for label in domain.split(".")
    ):
        raise ValueError("FRONTEND_DOMAIN 必须是有效域名")
    sources = [
        ipaddress.IPv4Network(x.strip())
        for x in (os.getenv("GAME_GATEWAY_CIDR") or "127.0.0.1/32").split(",")
    ]
    if any(s.prefixlen == 0 for s in sources):
        raise ValueError("必须指定实际网关或受信网段")
    listen = "127.0.0.1" if all(s.is_loopback for s in sources) else "0.0.0.0"
    values = {
        "BIND": listen,
        "GATEWAYS": "\n        ".join(f"allow {source};" for source in sources),
        "DOMAIN": domain,
        "PORT": str(_port("FRONTEND_PORT", 24681)),
        "API": str(_port("BACKEND_PORT", 8003)),
    }
    content = (ROOT / "deploy/frontend-nginx.conf.in").read_text(encoding="utf-8")
    for name, value in values.items():
        content = content.replace("@" + name + "@", value)
    return content


def main() -> None:
    if os.geteuid() == 0:
        sys.exit("请使用专用普通用户启动正式前端")
    nginx = shutil.which("nginx")
    if not nginx:
        sys.exit("未找到 Nginx，请安装后将其加入 PATH")
    if not (ROOT / "frontend/dist/index.html").is_file():
        sys.exit("缺少前端生产包，请先在可信构建环境执行 npm ci --ignore-scripts 和 npm run build")
    try:
        content = render()
    except ValueError as exc:
        sys.exit(str(exc))
    folder = ROOT / "logs"
    folder.mkdir(mode=0o700, exist_ok=True)
    config = folder / "frontend-domain.conf"
    with tempfile.NamedTemporaryFile(mode="w", dir=folder, encoding="utf-8", delete=False) as f:
        f.write(content)
    os.replace(f.name, config)
    # 前台运行以便启停脚本精确跟踪主进程。生产运行时不再加载 Node 或 Vite。
    # 非特权用户不必拥有系统 Nginx 日志目录的写权限。
    args = [nginx, "-p", str(ROOT) + "/", "-c", str(config), "-e", "stderr"]
    if sys.argv[1:] == ["--check"]:
        args.append("-t")
    elif sys.argv[1:]:
        sys.exit("只接受 --check 参数")
    os.execv(nginx, args)


if __name__ == "__main__":
    main()
