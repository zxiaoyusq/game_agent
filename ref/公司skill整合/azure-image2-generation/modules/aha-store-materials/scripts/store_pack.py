"""读取参考样包、校验成品，并生成可逐项上传的物料 ZIP 和离线预览。"""
import argparse
import json
import sys
import unicodedata
from hashlib import sha256
from io import BytesIO
from pathlib import Path, PurePosixPath, PureWindowsPath
from zipfile import BadZipFile, ZipFile

from PIL import Image, ImageChops, ImageStat

from handoff import write_delivery
from media_utils import DEFAULT_SPEC, FORMATS, gif_limit


def validate_name(name):
    """交付包成员平铺；保留原文件名，同时兼容 Mac 的大小写与 Unicode 归一化。"""
    if (not isinstance(name, str) or not name or name.startswith(".") or any(c in name for c in '/\\:*?"<>|')
            or any(ord(c) < 32 for c in name)
            or Path(name).suffix.lower() not in FORMATS):
        raise ValueError(f"无效的物料文件名：{name!r}")
    return unicodedata.normalize("NFC", name).casefold()


def read_materials(path, *, reference=False, selected=None, subset_from_zip=False):
    """直接在包内读取字节。参考包可带统一外层目录，交付 ZIP 严格检查根目录。"""
    data = {}
    keys = set()

    def add(name, load):
        key = validate_name(name)
        if key in keys:
            raise ValueError(f"文件名重复或在 Mac 上冲突：{name}")
        keys.add(key)
        data[name] = load()

    if path.is_dir():
        for f in sorted(path.iterdir()):
            if f.is_file() and not f.name.startswith(".") and f.suffix.lower() in FORMATS:
                if selected is None or f.name in selected:
                    add(f.name, f.read_bytes)
    else:
        with ZipFile(path) as archive:
            folders = set()
            for member in archive.infolist():
                parts = PurePosixPath(member.filename)
                if (parts.is_absolute() or PureWindowsPath(member.filename).drive or
                        ".." in parts.parts or "\\" in member.filename):
                    raise ValueError(f"ZIP 包含无效的成员路径：{member.filename}")
                if reference and (member.is_dir() or any(p.startswith(".") or p == "__MACOSX" for p in parts.parts)):
                    continue
                if not reference and (member.is_dir() or member.filename != parts.name):
                    raise ValueError(f"交付文件应位于 ZIP 根目录：{member.filename}")
                if reference and parts.suffix.lower() not in FORMATS:
                    continue
                # 从既有整包抽取少数版位时，仅载入指定文件。最终 ZIP 校验仍检查全部成员。
                if subset_from_zip and parts.name not in selected:
                    continue
                folders.add(parts.parent)
                add(parts.name, lambda: archive.read(member))
            if reference and len(folders) > 1:
                raise ValueError("参考图散在多个目录，请指定本次上传图所在目录")
    if not data and selected is None:
        raise ValueError(f"没有读到约定的物料文件：{path}")
    return data


def check_encoding(im, name):
    expected = FORMATS[Path(name).suffix.lower()]
    if im.format != expected:
        raise ValueError(f"{name} 的文件内容为 {im.format}，后缀要求 {expected}")


def inspect(path):
    rows = []
    for name, blob in read_materials(path, reference=True).items():
        with Image.open(BytesIO(blob)) as im:
            check_encoding(im, name)
            row = {"name": name, "width": im.width, "height": im.height}
            if im.format == "GIF":
                row["max_bytes"] = gif_limit(im.size)
                if row["max_bytes"] is None:
                    print(f"请在导出的规格中补充 {name} 的字节上限。", file=sys.stderr)
            im.verify()
        rows.append(row)
    return rows


def contract(args):
    if args.reference:
        rows = inspect(args.reference)
    else:
        rows = json.loads((args.spec or DEFAULT_SPEC).read_text(encoding="utf-8"))
    if not isinstance(rows, list) or not rows:
        raise ValueError("规格需要非空的 JSON 数组")
    by_name = {}
    keys = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("每个规格条目须含 name、width、height")
        name = row.get("name")
        key = validate_name(name)
        if key in keys:
            raise ValueError(f"规格中出现重复文件名：{name}")
        keys.add(key)
        if not all(type(row.get(k)) is int and row[k] > 0 for k in ("width", "height")):
            raise ValueError(f"{name} 的像素尺寸应为正整数")
        by_name[name] = row.copy()
    names = args.only or list(by_name)
    unknown = set(names) - by_name.keys()
    if unknown or len(names) != len(set(names)):
        raise ValueError(f"--only 包含清单外或重复的文件名：{', '.join(sorted(unknown)) or names}")
    out = [by_name[n] for n in names]
    for row in out:
        if Path(row["name"]).suffix.lower() == ".gif" and row.get("max_bytes") is None:
            row["max_bytes"] = gif_limit((row["width"], row["height"]))
            if row["max_bytes"] is None:
                raise ValueError(f"{row['name']} 缺少渠道 GIF 字节上限，请在规格中填写 max_bytes")
        if "max_bytes" in row and (type(row["max_bytes"]) is not int or row["max_bytes"] <= 0):
            raise ValueError(f"{row['name']} 的 max_bytes 应为正整数字节")
    return out


def rgb_change(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


def animation_metrics(im, name):
    """逐帧验证时长与可见变化。仅保存首帧和上一帧以控制内存。"""
    if im.n_frames < 2 or im.info.get("loop") != 0:
        raise ValueError(f"{name} 需要多帧且无限循环")
    first = im.convert("RGB")
    previous = first
    duration = 0
    changes = 0.0
    for i in range(im.n_frames):
        im.seek(i)
        frame_ms = im.info.get("duration", 0)
        if frame_ms <= 0:
            raise ValueError(f"{name} 第 {i + 1} 帧缺少正的显示时长")
        duration += frame_ms
        current = im.convert("RGB")
        if i:
            changes += rgb_change(current, previous)
        previous = current
    if not changes:
        raise ValueError(f"{name} 解码后没有可见动作")
    return {"frames": im.n_frames, "duration_ms": duration, "seam": rgb_change(previous, first),
            "step": changes / (im.n_frames - 1)}


def verify(path, rows, *, subset_from_zip=False):
    expected = {row["name"] for row in rows}
    data = read_materials(path, selected=expected, subset_from_zip=subset_from_zip)
    missing, extra = expected - data.keys(), data.keys() - expected
    if missing or extra:
        raise ValueError(f"文件名单不一致，缺少 {sorted(missing)}，多出 {sorted(extra)}")
    records = []
    for row in rows:
        name = row["name"]
        blob = data[name]
        if "max_bytes" in row and len(blob) > row["max_bytes"]:
            raise ValueError(f"{name} 为 {len(blob):,} 字节，超过 {row['max_bytes']:,} 字节")
        record = {**row, "bytes": len(blob), "sha256": sha256(blob).hexdigest()}
        try:
            with Image.open(BytesIO(blob)) as im:
                check_encoding(im, name)
                if im.size != (row["width"], row["height"]):
                    raise ValueError(f"{name} 实际 {im.size}，要求 {row['width']}×{row['height']}")
                im.verify()
            # verify 对部分格式只检查头部，重开读取像素可发现截断及损坏。
            with Image.open(BytesIO(blob)) as im:
                if im.format == "GIF":
                    record.update(animation_metrics(im, name))
                elif getattr(im, "n_frames", 1) != 1:
                    raise ValueError(f"{name} 需要单帧静态图")
                else:
                    im.load()
        except (OSError, EOFError, SyntaxError) as exc:
            raise ValueError(f"{name} 图片无法完整解码：{exc}") from exc
        records.append(record)
    return records, data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="command", required=True)
    inspect_cmd = subs.add_parser("inspect", help="从 ZIP 或平铺素材目录读取实际尺寸与编码，输出 JSON 规格")
    inspect_cmd.add_argument("source", type=Path)
    for name in ("check", "pack"):
        cmd = subs.add_parser(name, help="核对现有成品" if name == "check" else "导出上传包、清单、总览与离线预览")
        cmd.add_argument("source", type=Path, help="成品目录或现有上传 ZIP")
        if name == "pack":
            cmd.add_argument("output", type=Path, help="本次版本的独立交付目录")
            cmd.add_argument("--title", required=True, help="本游戏正式名称")
            cmd.add_argument("--notes", type=Path, help="要附在规格清单内的 UTF-8 制作记录")
        group = cmd.add_mutually_exclusive_group()
        group.add_argument("--reference", type=Path, help="用于确定规格的样包 ZIP 或目录")
        group.add_argument("--spec", type=Path, help="用户核准的 JSON 规格")
        cmd.add_argument("--only", nargs="+", help="本次实际交付的文件名，空缺则使用完整清单")
    args = parser.parse_args()
    try:
        if args.command == "inspect":
            print(json.dumps(inspect(args.source), ensure_ascii=False, indent=2))
            return
        records, data = verify(args.source, contract(args), subset_from_zip=args.command == "pack" and bool(args.only))
        if args.command == "pack":
            if args.output.resolve() == args.source.resolve():
                raise ValueError("交付目录须与素材来源分开")
            notes = args.notes.read_text(encoding="utf-8") if args.notes else ""
            write_delivery(args.output, args.title, notes, records, data)
        for r in records:
            if "step" in r and r["seam"] > r["step"]:
                print(f"请目检 {r['name']} 的接缝：首尾差 {r['seam']:.3f}，相邻均差 {r['step']:.3f}")
        print(f"已通过文件校验，共 {len(records)} 件。")
    except (OSError, ValueError, BadZipFile, EOFError, SyntaxError, Image.DecompressionBombError) as exc:
        parser.exit(1, f"物料检查失败：{exc}\n")


if __name__ == "__main__":
    main()
