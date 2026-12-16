"""用户已上传同版原包时，在限时、无宿主凭据的子进程内恢复 Defold 脚本及图集。"""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

from app.services.workflow import project_imports

_EXTRACT = Path(__file__).resolve().parents[4] / "scripts/game-import/defold-recovery/extract.py"
_VENDOR = {
    "fengari-web.js": "fbea0ee4b2e38840f96b03eb7ee162ae391127df26fccd000a2b8756535c8186",
    "fengari-license.txt": "11190e704dc56315da7f4b9f27972f96fa0d1f312e00052fb125fd3decc026a1",
}


def extract_runtime(root: Path, runtime: Path, destination: Path) -> tuple[Path, dict]:
    """只使用服务端预置的工具及依赖，解包后按相对路径再次核对索引。"""
    tools = project_imports.storage(root).parent / "defold-tools"
    vendor = tools / "vendor"
    if not (tools / "bob.jar").is_file() or not (tools / "basisu").is_file() or not vendor.is_dir():
        raise ValueError("尚未安装 Defold v5 恢复工具")
    if ({p.name for p in vendor.iterdir()} != _VENDOR.keys()
            or any((vendor / k).is_symlink() or hashlib.sha256((vendor / k).read_bytes()).hexdigest() != digest
                   for k, digest in _VENDOR.items())):
        raise ValueError("本地 Lua 运行库及许可证与核验版本不符")
    work = destination.parent
    # 子进程只使用固定命令和临时工作目录。Java 与原生纹理解码器分别受无网沙箱保护。
    env = {"PATH": os.defpath, "HOME": str(work), "LANG": "C.UTF-8", "TMPDIR": str(work)}
    try:
        subprocess.run([sys.executable, "-B", "-s", str(_EXTRACT), str(runtime.resolve()),
                        str(destination.resolve()), str(tools.resolve())], cwd=work, env=env,
                       check=True, timeout=180, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        raise ValueError("未能完整读取 Defold v5 文本模块、分包或单页 UASTC 图集") from error
    extracted = json.loads((destination / "index/runtime.json").read_bytes())
    return vendor, extracted
