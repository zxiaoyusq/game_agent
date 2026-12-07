"""以已验收的 Oasis Ludo 试玩 ZIP 为输入，生成独立的渠道模板 ZIP。"""
import argparse
from copy import copy
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

SOURCE = Path(__file__).resolve().parent
BUNDLE = "game/assets/main/index.js"


def build(game_zip: Path, output: Path) -> None:
    """沿用原运行资源，精确应用广告点位补丁并校验输出后再发布。"""
    if game_zip.resolve() == output.resolve():
        raise ValueError("渠道包需要使用独立文件名")
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as temp:
        work = Path(temp)
        target = work / "main-index.js"
        archive = work / "channel.zip"
        with ZipFile(game_zip) as game:
            names = set(game.namelist())
            if not {"index.html", "game/index.html", "game/main.js", BUNDLE} <= names:
                raise ValueError("输入需要是带完整 game/ 目录的 Oasis Ludo 试玩 ZIP")
            target.write_bytes(game.read(BUNDLE))
            # 禁止模糊匹配，避免游戏升级后误改其他按钮。
            subprocess.run(["patch", "-s", "--batch", "--forward", "-F", "0", "-p1", "-i", str(SOURCE / "game.patch")],
                           cwd=work, check=True)
            overrides = {
                "index.html": SOURCE / "index.html",
                "channel-host.js": SOURCE / "channel-host.js",
                "game/index.html": SOURCE / "game.html",
                "game/channel.js": SOURCE / "game-channel.js",
                BUNDLE: target,
            }
            with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=6) as result:
                for name in sorted(names | overrides.keys()):
                    data = overrides[name].read_bytes() if name in overrides else game.read(name)
                    # 保留原包时间戳和文件权限，解压后静态服务器可读，同一输入可复现同一个 ZIP。
                    info = copy(game.getinfo(name if name in names else "index.html"))
                    info.filename = name
                    result.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=6)
            with ZipFile(archive) as result:
                if result.testzip() or set(result.namelist()) != names | overrides.keys():
                    raise ValueError("渠道 ZIP 的目录或文件校验未通过")
        archive.replace(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game_zip", type=Path, help="标准试玩 ZIP")
    parser.add_argument("output", type=Path, help="渠道版 ZIP 输出路径")
    args = parser.parse_args()
    build(args.game_zip, args.output)
