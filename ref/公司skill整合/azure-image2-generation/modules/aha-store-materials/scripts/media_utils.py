"""三个物料工具共用的像素规格、坐标与原子写入。"""
import argparse
import json
from contextlib import contextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile

DEFAULT_SPEC = Path(__file__).resolve().parents[1] / "assets" / "aha-default.json"
FORMATS = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP", ".gif": "GIF"}


def size_arg(value):
    """解析最终画布的宽高。"""
    try:
        width, height = map(int, value.lower().split("x"))
        if width > 0 and height > 0:
            return width, height
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("尺寸应为正整数，例如 720x404")


def rect_arg(value):
    """录像裁切框与成品窗口都用左、上、宽、高描述。"""
    try:
        x, y, w, h = map(int, value.split(","))
        if min(x, y) >= 0 and min(w, h) > 0:
            return x, y, w, h
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("矩形应为 X,Y,宽,高，左上角不可越界")


def checked_box(rect, size):
    x, y, w, h = rect
    if x + w > size[0] or y + h > size[1]:
        raise ValueError(f"矩形 {rect} 超出画面 {size}")
    return x, y, x + w, y + h


def gif_limit(size):
    """历史表单上限按像素匹配，也适用于样包中同尺寸的异名 GIF。"""
    for slot in json.loads(DEFAULT_SPEC.read_text(encoding="utf-8")):
        if (slot["width"], slot["height"]) == tuple(size) and "max_bytes" in slot:
            return slot["max_bytes"]
    return None


@contextmanager
def atomic_output(path):
    """先写同目录临时文件，确保导出失败时保留已有成品。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, prefix=".aha-", suffix=path.suffix, delete=False) as f:
        temporary = Path(f.name)
    try:
        yield temporary
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
