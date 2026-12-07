"""将商路美术和 Oasis Ludo 品牌资源装配到作者的 Cocos 原包，生成可部署的游戏目录。"""
import argparse
import hashlib
import json
import shutil
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image


# 以帧名识别图集用途。同页如有多种精灵，按更精细的那一档编码整页。
DEFAULT_WEBP_QUALITY = 80
BRAND_WEBP_QUALITY = 86
FRAME_WEBP_QUALITY = {
    "bg": 86,                         # 棋盘格线和营地分界
    "img_logo": BRAND_WEBP_QUALITY,    # 大厅字标
    "组 103": 92,                       # 赛事海报同页含小字、细边栏和奖杯
    "original_img_chess_lan": 96,      # 同页含四色棋子、小箭头和安全格标记
}


def save_runtime_webp(image: Image.Image, target: Path, quality: int) -> None:
    """按原 WebP 容器写入发布件，保留分辨率和每个像素的透明度。"""
    image.save(target, format="WEBP", quality=quality, alpha_quality=100, method=6)


def patch_page(path: Path, entries: list[dict], kit: Path) -> None:
    """从作者原图集回填无损散件，在最终导出时只进行一次有损颜色编码。"""
    with Image.open(path) as source:
        page = source.convert("RGBA")

    for entry in entries:
        x, y, width, height = entry["rect"]
        with Image.open(kit / entry["asset"]) as asset:
            sprite = asset.convert("RGBA")
        if sprite.size != (width, height):
            raise ValueError(f"{entry['frame']} 要求 {width}×{height}，实际为 {sprite.size}")
        if entry["rotated"]:
            sprite = sprite.transpose(Image.Transpose.ROTATE_270)
        # 不使用蒙版，透明区域也应完整覆盖被替换的旧图。
        page.paste(sprite, (x, y))

    # 原包用 .png 路径承载 WebP；Cocos 帧名、矩形和旋转方向沿用原定义。
    quality = max(FRAME_WEBP_QUALITY.get(entry["frame"], DEFAULT_WEBP_QUALITY) for entry in entries)
    save_runtime_webp(page, path, quality)


def write_web_brand(game: Path, kit: Path) -> None:
    """用同一套美术导出游戏启动图、手机桌面图标和浏览器小图标。"""
    shutil.copyfile(kit / "web" / "index.html", game / "index.html")
    with Image.open(kit / "masters" / "brand.png") as logo:
        # 保留宽高比和透明通道，沿用原壳的启动图文件名和 WebP 编码。
        logo.thumbnail((720, 520), Image.Resampling.LANCZOS)
        save_runtime_webp(logo, game / "splash.png", BRAND_WEBP_QUALITY)
    with Image.open(kit / "masters" / "app-icon.png") as badge:
        badge.resize((180, 180), Image.Resampling.LANCZOS).save(game / "app-icon.png")
    # 标签页只有十几个像素，使用同款棋盘罗盘来识别游戏。
    with Image.open(kit / "frames" / "original_img_terminal_point.png") as compass:
        compass.save(game / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])


def repack(archive: Path, destination: Path, kit: Path) -> None:
    """校验原包版本，在临时目录组装，成功后整体落到新目录。"""
    manifest = json.loads((kit / "frames.json").read_text(encoding="utf-8"))
    if hashlib.sha256(archive.read_bytes()).hexdigest() != manifest["source_zip_sha256"]:
        raise ValueError("输入 ZIP 与本套图集坐标对应的原包版本不符")
    if destination.exists():
        raise FileExistsError(f"目标目录已存在，请指定一个新目录：{destination}")

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temporary:
        game = Path(temporary) / "game"
        with ZipFile(archive) as src:
            # 原包游戏位于两层目录下，输出从可直接部署的 index.html 开始。
            index_path = next(Path(item) for item in src.namelist() if item.endswith("/index.html"))
            for entry in src.infolist():
                if entry.is_dir():
                    continue
                relative = Path(entry.filename).relative_to(index_path.parent)
                output = game / relative
                output.parent.mkdir(parents=True, exist_ok=True)
                output.write_bytes(src.read(entry))

        pages = defaultdict(list)
        for entry in manifest["frames"]:
            pages[entry["page"]].append(entry)
        for name, entries in pages.items():
            patch_page(game / name, entries, kit)

        # 商路版共用一份棋子贴图，同格棋子的尺寸和排列由 Cocos 的显示脚本控制。
        shutil.copyfile(kit / "runtime" / "main-index.js", game / "assets" / "main" / "index.js")
        write_web_brand(game, kit)
        game.rename(destination)
    print(f"已将 {len(manifest['frames'])} 个美术帧回填到 {len(pages)} 张贴图，游戏位于 {destination}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="作者提供的原始游戏 ZIP")
    parser.add_argument("destination", type=Path, help="要创建的游戏目录")
    args = parser.parse_args()
    repack(args.archive, args.destination.resolve(), Path(__file__).resolve().parent)
