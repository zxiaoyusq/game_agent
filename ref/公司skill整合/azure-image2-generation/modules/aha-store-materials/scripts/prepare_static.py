"""从静态母图等比裁切并导出指定尺寸，可另存框外压暗的裁切预览。"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageOps

from media_utils import FORMATS, atomic_output, size_arg


def crop_at(size, target, anchor):
    """固定正确比例，只在有多余空间的轴上移动窗口。"""
    w, h = size
    tw, th = target
    cw = max(1, min(w, round(h * tw / th)))
    ch = max(1, min(h, round(w * th / tw)))
    x = round((w - cw) * anchor)
    y = round((h - ch) * anchor)
    return x, y, x + cw, y + ch


def make_guide(master, target, anchor, path):
    """两端及选中窗口并排，保留带位置标签的视觉核对依据。"""
    if path.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
        raise ValueError("裁切示意请选择 JPG 或 PNG")
    small = master.convert("RGBA")
    small.thumbnail((340, 222), Image.Resampling.LANCZOS)
    base = Image.new("RGB", small.size, "#d8d8d8")
    base.paste(small, mask=small.getchannel("A"))
    sheet = Image.new("RGB", (3 * 356, 254), "#eeeeea")
    draw = ImageDraw.Draw(sheet)
    for i, pos in enumerate((0.0, anchor, 1.0)):
        box = crop_at(base.size, target, pos)
        faded = ImageEnhance.Brightness(base).enhance(0.28)
        faded.paste(base.crop(box), box[:2])
        x, y, right, bottom = box
        ImageDraw.Draw(faded).rectangle((x, y, right - 1, bottom - 1), outline="#31d18b", width=2)
        sheet.paste(faded, (i * 356 + (356 - base.width) // 2, (225 - base.height) // 2))
        draw.text((i * 356 + 8, 229), f"anchor {pos:g}   {crop_at(master.size, target, pos)}", fill="#243331")
    with atomic_output(path) as tmp:
        sheet.save(tmp)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path, help="高清静态母图")
    p.add_argument("output", type=Path, help="最终 PNG、JPG 或 WebP")
    p.add_argument("--size", type=size_arg, required=True, help="目标宽x高")
    p.add_argument("--anchor", type=float, default=0.5, help="裁切位置，0 至 1，默认居中")
    p.add_argument("--quality", type=int, default=91, help="JPEG 或 WebP 质量，1 至 100")
    p.add_argument("--guide", type=Path, help="另存裁切示意 JPG 或 PNG")
    args = p.parse_args()
    paths = [path.resolve() for path in (args.source, args.output, args.guide) if path]
    if len(set(paths)) != len(paths):
        p.error("母图、成品与裁切示意必须使用不同路径")
    fmt = FORMATS.get(args.output.suffix.lower())
    if not 0 <= args.anchor <= 1 or not 1 <= args.quality <= 100 or fmt not in {"PNG", "JPEG", "WEBP"}:
        p.error("请检查输出格式、裁切位置和画质")
    try:
        with Image.open(args.source) as original:
            if getattr(original, "n_frames", 1) != 1:
                raise ValueError("此命令使用单帧母图，动图请用 make_gif.py")
            master = ImageOps.exif_transpose(original).convert("RGBA")
        if master.getchannel("A").getextrema()[0] == 255:
            master = master.convert("RGB")
        elif fmt == "JPEG":
            raise ValueError("JPEG 无 alpha，请先用正式背景合成，或选择 PNG/WebP")
        box = crop_at(master.size, args.size, args.anchor)
        if args.guide:
            make_guide(master, args.size, args.anchor, args.guide)
        result = master.crop(box).resize(args.size, Image.Resampling.LANCZOS)
        options = {"optimize": True} if fmt == "PNG" else {"quality": args.quality}
        if fmt == "WEBP":
            options["method"] = 6
        with atomic_output(args.output) as tmp:
            result.save(tmp, format=fmt, **options)
        print(f"已导出 {args.output}，尺寸 {result.width}×{result.height}，原图裁切框 {box}")
    except (OSError, ValueError) as exc:
        p.exit(1, f"导出失败：{exc}\n")


if __name__ == "__main__":
    main()
