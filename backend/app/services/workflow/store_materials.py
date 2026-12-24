"""只读核对 AHA 固定 PNG/GIF 版位。使用已核实的命名规则，不执行知识库脚本。"""

import io
import os
import stat
import zipfile
import zlib
from pathlib import Path

from PIL import Image

from app.services.workflow.art_processing import MAX_IMAGE_BYTES, MAX_IMAGE_EDGE, MAX_IMAGE_PIXELS
from app.services.workflow.reference_tools import open_reference_zip

# 与上架物料规范的版位编号一致。独立 Logo 沿用项目尺寸，浮窗按组编号。
SLOTS = {
    1: ("icon", 512, 512), 2: ("banner", 720, 404), 3: ("banner", 1080, 422),
    4: ("banner", 972, 390), 5: ("banner", 164, 260), 6: ("float", 540, 300),
    7: ("hotgame", 360, 480), 8: ("gif", 164, 260), 9: ("hd_gif", 328, 520),
}
MAX_ENTRIES = 64


def _expected(slots: list[int], floats: int, logo: str | None) -> dict:
    if not slots and not logo:
        raise ValueError("请指定上架版位或独立 Logo 游戏名")
    if len(slots) > len(SLOTS) or any(slot not in SLOTS for slot in slots) or floats not in (3, 4, 5):
        raise ValueError("版位编号须为 1–9，浮窗数量须为 3–5")
    files = {}
    if logo is not None:
        slug = "-".join(logo.split())
        if not slug or slug.startswith(".") or len(slug) > 160 or any(c in '<>:"/\\|?*' or ord(c) < 32 for c in slug):
            raise ValueError("独立 Logo 游戏名无效")
        files[f"{slug}-logo.png"] = None
    for slot in slots:
        prefix, width, height = SLOTS[slot]
        suffix = "gif" if slot in (8, 9) else "png"
        for number in range(1, floats + 1) if slot == 6 else [None]:
            index = f"_{number}" if number else ""
            files[f"{prefix}_{width}x{height}{index}.{suffix}"] = (width, height)
    return files


def _check_images(expected: dict, sizes: dict, opener) -> dict:
    """只读取指定的标准文件。对漏图、多图、伪扩展名及尺寸问题一次性给出明细。"""
    errors = [f"多余文件 {name[:160]}" for name in sorted(sizes.keys() - expected.keys())]
    for name, size in expected.items():
        if name not in sizes:
            errors.append(f"缺失文件 {name}")
            continue
        if not 0 < sizes[name] <= MAX_IMAGE_BYTES:
            errors.append(f"{name} 为空或超过 10MB")
            continue
        try:
            # 有限读取至条目末尾，同时触发 ZIP 完整性检查。只解码 GIF 首帧，不遍历动画。
            with opener(name) as stream:
                data = stream.read(MAX_IMAGE_BYTES + 1)
            if len(data) != sizes[name]:
                raise ValueError("图片长度与清单不符")
            with Image.open(io.BytesIO(data), formats=("PNG", "GIF")) as image:
                if image.format != Path(name).suffix[1:].upper():
                    errors.append(f"{name} 编码不符，实际为 {image.format}")
                elif size and image.size != size:
                    errors.append(f"{name} 尺寸不符，实际为 {image.width}×{image.height}")
                elif max(image.size) > MAX_IMAGE_EDGE or image.width * image.height > MAX_IMAGE_PIXELS:
                    errors.append(f"{name} 超出安全像素限制")
                elif image.format == "GIF":
                    image.load()
                else:
                    image.verify()
        except (OSError, ValueError, EOFError, SyntaxError, Image.DecompressionBombError, zipfile.BadZipFile, zlib.error):
            errors.append(f"{name} 编码不符或图片损坏")
    return {"ok": not errors, "expected": list(expected), "errors": errors}


def check_delivery(target: Path, slots: list[int], floats: int, logo: str | None) -> dict:
    """调用方已以工作区规则校验路径。交付目录只读顶层文件，ZIP 只按条目读取，不落盘。"""
    expected = _expected(slots, floats, logo)
    if target.is_symlink():
        raise ValueError("上架物料路径不能使用符号链接")
    if target.is_dir():
        sizes = {}
        with os.scandir(target) as entries:
            for count, entry in enumerate(entries, 1):
                if count > MAX_ENTRIES:
                    raise ValueError("请使用不超过 64 个条目的独立上架目录")
                info = entry.stat(follow_symlinks=False)
                if stat.S_ISDIR(info.st_mode):
                    continue
                if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                    raise ValueError("上架目录内不能包含符号链接、硬链接或特殊文件")
                if entry.name not in {"尺寸清单.md", "上架物料展示.html"}:
                    sizes[entry.name] = info.st_size
        return _check_images(expected, sizes, lambda name: (target / name).open("rb"))
    if not target.is_file() or target.suffix.lower() != ".zip" or target.stat().st_nlink != 1:
        raise ValueError("请提供真实的上架物料目录或 ZIP 文件")
    # 复用工作流对重复条目、符号链接、路径、压缩比和展开总大小的检查。
    with open_reference_zip(target, Path(target.name)) as (archive, _, entries):
        if len(entries) > MAX_ENTRIES:
            raise ValueError("上架 ZIP 条目不能超过 64 个")
        for name, info in entries.items():
            if "/" in name or info.orig_filename != name or info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise ValueError("上架 ZIP 只接受根目录的存储或标准压缩文件")
        sizes = {name: info.file_size for name, info in entries.items() if name != "尺寸清单.md"}
        return _check_images(expected, sizes, archive.open)
