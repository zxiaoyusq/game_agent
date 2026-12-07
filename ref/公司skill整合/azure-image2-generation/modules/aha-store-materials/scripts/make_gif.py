"""把选好的实录片段或零填充编号的 PNG 序列编码成限额内的循环 GIF。"""
import argparse
import math
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageChops, ImageOps

from media_utils import atomic_output, checked_box, gif_limit, rect_arg, size_arg


def input_frames(args, work):
    """视频按时间取样。已有 PNG 序列使用同一时间单位。"""
    if args.source.is_dir():
        paths = sorted(p for p in args.source.iterdir() if p.is_file() and p.suffix.lower() == ".png")
        start = round(args.start * args.fps)
        end = start + round(args.seconds * args.fps) if args.seconds is not None else None
        return paths[start:end]
    if not args.source.is_file():
        raise ValueError("找不到输入录像或帧目录")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        try:
            from imageio_ffmpeg import get_ffmpeg_exe
            ffmpeg = get_ffmpeg_exe()
        except (ImportError, RuntimeError) as exc:
            raise ValueError("读取视频需要系统 FFmpeg 或 imageio-ffmpeg，也可直接提供 PNG 帧目录") from exc
    result = subprocess.run([
        ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-ss", str(args.start),
        "-i", str(args.source.resolve()), "-t", str(args.seconds or 5), "-an", "-sn",
        "-vf", f"fps={args.fps}", "-threads", "1", str(work / "%08d.png")
    ], capture_output=True, text=True)
    if result.returncode:
        raise ValueError(f"读取录像失败：{result.stderr.strip()[-500:]}")
    return sorted(work.glob("*.png"))


def compose(args, paths):
    if len(paths) < 2:
        raise ValueError("片段需要至少两帧，请检查起点、时长和帧率")
    w, h = args.size
    window = args.window or (0, 0, w, h)
    checked_box(window, args.size)
    background = Image.new("RGB", args.size)
    if args.cover:
        with Image.open(args.cover) as f:
            poster = ImageOps.exif_transpose(f).convert("RGBA")
        if poster.getchannel("A").getextrema()[0] != 255:
            raise ValueError("品牌底图需先合成为不透明画面")
        background = ImageOps.fit(poster.convert("RGB"), args.size, method=Image.Resampling.LANCZOS)
    frames = []
    for path in paths:
        with Image.open(path) as f:
            image = f.convert("RGBA")
        if args.crop:
            image = image.crop(checked_box(args.crop, image.size))
        panel = ImageOps.fit(image, window[2:], method=Image.Resampling.LANCZOS)
        if not args.cover and panel.getchannel("A").getextrema()[0] != 255:
            raise ValueError("透明序列需提供不透明品牌底图，或先合成为完整视频帧")
        frame = background.copy()
        frame.paste(panel, window[:2], panel.getchannel("A"))
        frames.append(frame)
    # 用原时长的最后一小段回到首帧，避免附加重复末帧造成停顿。
    tail = min(len(frames) - 2, round(args.blend_ms * args.fps / 1000))
    for j in range(tail):
        t = (j + 1) / (tail + 1)
        index = len(frames) - tail + j
        frames[index] = Image.blend(frames[index], frames[0], t * t * (3 - 2 * t))
    return frames


def encode(frames, source_fps, rate, colors, output):
    """抽帧时保留总时长，使用同一调色板与透明差分。"""
    count = min(len(frames), max(2, round(len(frames) * rate / source_fps)))
    subset = [frames[round(i * (len(frames) - 1) / (count - 1))] for i in range(count)]
    w, h = subset[0].size
    sample_count = min(10, count)
    sheet = Image.new("RGB", (w, h * sample_count))
    for i in range(sample_count):
        sheet.paste(subset[round(i * (count - 1) / (sample_count - 1))], (0, h * i))
    # 留一个颜色索引给帧间的透明像素。
    palette = sheet.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in subset]
    ticks = round(len(frames) * 100 / source_fps)
    durations = [10 * (round((i + 1) * ticks / count) - round(i * ticks / count)) for i in range(count)]
    indexed[0].save(output, save_all=True, append_images=indexed[1:], duration=durations, loop=0,
                    disposal=1, optimize=True, palette=palette.getpalette())


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path, help="游戏实录视频或 PNG 帧目录")
    p.add_argument("output", type=Path, help="交付的 .gif 路径")
    p.add_argument("--size", required=True, type=size_arg, help="成品宽x高")
    p.add_argument("--start", type=float, default=0, help="片段起点，秒")
    p.add_argument("--seconds", type=float, help="片段时长，秒；视频默认 5 秒，序列默认到末尾")
    p.add_argument("--fps", type=int, default=15, help="视频取样帧率或 PNG 序列原帧率")
    p.add_argument("--crop", type=rect_arg, help="输入画面中的 X,Y,宽,高")
    p.add_argument("--cover", type=Path, help="带预留录像区域的品牌底图")
    p.add_argument("--window", type=rect_arg, help="底图在成品尺寸下的 X,Y,宽,高")
    p.add_argument("--blend-ms", type=int, default=0, help="片尾溶接毫秒数，默认保留自然接缝")
    p.add_argument("--max-bytes", type=int, help="用户表单限定字节数；已知 GIF 自动取 AHA 上限")
    args = p.parse_args()
    if args.output.suffix.lower() != ".gif" or args.output.resolve() in [v.resolve() for v in (args.source, args.cover) if v]:
        p.error("请指定不同于输入的 .gif 输出文件")
    if args.window and not args.cover:
        p.error("--window 需要对应的 --cover")
    if not 1 <= args.fps <= 50 or not math.isfinite(args.start) or args.start < 0 or args.blend_ms < 0:
        p.error("请检查帧率、起点和溶接时间")
    if args.seconds is not None and (not math.isfinite(args.seconds) or args.seconds <= 0):
        p.error("--seconds 应为正数")
    limit = gif_limit(args.size) if args.max_bytes is None else args.max_bytes
    if limit is None or limit <= 0:
        p.error("该规格需要指定正数 --max-bytes")
    try:
        with TemporaryDirectory() as work:
            frames = compose(args, input_frames(args, Path(work)))
        if not any(ImageChops.difference(frames[0], frame).getbbox() for frame in frames[1:]):
            raise ValueError("选段只有静止画面，请换用有操作反馈的片段")
        rates = sorted({min(args.fps, rate) for rate in (args.fps, 12, 10, 8)}, reverse=True)
        attempts = [(rate, 255) for rate in rates] + [(rates[-1], c) for c in (192, 128, 96, 64)]
        with atomic_output(args.output) as tmp:
            for rate, colors in attempts:
                encode(frames, args.fps, rate, colors, tmp)
                with Image.open(tmp) as result:
                    valid = result.n_frames > 1 and result.info.get("loop") == 0
                if valid and tmp.stat().st_size <= limit:
                    break
            else:
                raise ValueError("在当前时长、取景和体积上限内未得到合格动图，请选更短的动作或固定镜头")
        print(f"已导出 {args.output}，{args.output.stat().st_size:,} 字节，目标帧率 {rate}")
    except (OSError, ValueError) as exc:
        p.exit(1, f"编码失败：{exc}\n")


if __name__ == "__main__":
    main()
