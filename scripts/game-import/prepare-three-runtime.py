"""部署时缓存官方 Three.js 模块及许可，支持离线 npm 归档。"""

import argparse
import hashlib
import io
from pathlib import Path
import sys
import tarfile
from urllib.request import urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend/app/services/workflow"))
from three_runtime import CACHE, FILES, put_verified

URL = "https://registry.npmjs.org/three/-/three-0.180.0.tgz"
DIGEST = "ad66d724565ee29a2467277fa84daa5ed0211d6b8d446e9ef29f6bae0cd14144"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="本地 three-0.180.0.tgz")
    parser.add_argument("--output", type=Path, default=CACHE, help="服务端只读缓存目录")
    args = parser.parse_args()
    with args.archive.open("rb") if args.archive else urlopen(URL, timeout=60) as source:
        data = source.read(10 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Three.js 发行包摘要不符")
    # 仅取固定清单，忽略 tar 中其他路径，无安装脚本。
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        for name, digest in FILES.items():
            member = "package/LICENSE" if name == "LICENSE.txt" else "package/build/" + name
            put_verified(args.output / name, archive.extractfile(member).read(), digest)
    print("已校验 Three.js r180 的两个运行模块和许可文件")


if __name__ == "__main__":
    main()
