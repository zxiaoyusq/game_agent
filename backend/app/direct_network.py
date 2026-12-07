"""项目进程的直连规则；也可用本文件在同一环境下启动安装或运维命令。"""

import json
import os
import sys
from pathlib import Path

_policy = json.loads((Path(__file__).resolve().parents[2] / "resources/direct-network.json").read_text(encoding="utf-8"))
_network_keys = {name.lower() for name in _policy}
# npm 的字符串 "null" 表示禁用配置项，防止用户级 .npmrc 再次指定代理。
DIRECT_ENV = {key: value for name, value in _policy.items() if value is not None
              for key in (name, name.lower())}


def configure_direct_network() -> None:
    """仅修改当前进程及后续子进程；大小写混用的代理变量也不能覆盖直连。"""
    for name in tuple(os.environ):
        if name.lower() in _network_keys:
            del os.environ[name]
    os.environ.update(DIRECT_ENV)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("用法：python direct_network.py 命令 [参数...]")
    configure_direct_network()
    os.execvp(sys.argv[1], sys.argv[1:])
