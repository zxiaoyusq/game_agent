"""从已经校验的原始字节创建封闭的运营交付目录。"""
import base64
import html
import math
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from PIL import Image, ImageDraw, ImageFont

from media_utils import FORMATS


def overview(path, rows, data):
    """每件取代表帧，等比排入格子；原图和动画可在 HTML 中单独打开。"""
    cols = min(3, len(rows))
    cell_w, cell_h = 342, 238
    sheet = Image.new("RGB", (cols * cell_w, math.ceil(len(rows) / cols) * cell_h), "#f3efe5")
    draw = ImageDraw.Draw(sheet)
    fonts = ["DejaVuSans.ttf"]
    if any(not row["name"].isascii() for row in rows):
        fonts = ["NotoSansCJK-Regular.ttc", "PingFang.ttc", "msyh.ttc", *fonts]
    for family in fonts:
        try:
            font = ImageFont.truetype(family, 15)
            break
        except OSError:
            continue
    else:
        font = ImageFont.load_default()
    for i, row in enumerate(rows):
        name = row["name"]
        with Image.open(BytesIO(data[name])) as src:
            if row.get("frames"):
                src.seek(row["frames"] // 3)
            thumb = src.convert("RGBA")
        thumb.thumbnail((cell_w - 18, cell_h - 40), Image.Resampling.LANCZOS)
        x, y = i % cols * cell_w, i // cols * cell_h
        sheet.paste(thumb, (x + (cell_w - thumb.width) // 2, y + (cell_h - 40 - thumb.height) // 2 + 5), thumb)
        draw.text((x + 10, y + cell_h - 30), name, fill="#1b302c", font=font)
    sheet.save(path, quality=90, optimize=True)


def gallery(title, rows, data):
    """同一份内嵌数据同时用于图片与逐个下载，预览页可以离线使用。"""
    cards = []
    for row in rows:
        name = row["name"]
        escaped = html.escape(name, quote=True)
        fmt = FORMATS[Path(name).suffix.lower()]
        mime = "image/" + fmt.lower()
        src = base64.b64encode(data[name]).decode("ascii")
        timing = f' · {row["duration_ms"] / 1000:g} 秒' if "frames" in row else ""
        cards.append(f'<article><div class="visual"><img alt="{escaped}" src="data:{mime};base64,{src}"></div>'
                     f'<a download="{escaped}">{escaped}</a><p>{row["width"]} × {row["height"]} · '
                     f'{row["bytes"]:,} 字节{timing}</p></article>')
    safe_title = html.escape(title)
    return (f'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" '
            f'content="width=device-width,initial-scale=1"><title>{safe_title} · AHA 上架物料</title>'
            '<style>*{box-sizing:border-box}body{margin:0;background:#f6f3ea;color:#173a37;'
            'font:16px/1.5 system-ui,sans-serif}main{max-width:1240px;margin:auto;padding:24px}'
            'h1{margin:0}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,275px),1fr));'
            'gap:24px 16px}article{min-width:0}.visual{height:236px;padding:6px;background:#e9e5db}'
            'img{width:100%;height:100%;object-fit:contain}a{display:inline-block;margin-top:6px;'
            'color:#075c50;overflow-wrap:anywhere}p{margin:2px 0 18px}</style>'
            f'<main><h1>{safe_title}</h1><p>AHA 上架物料 · {len(rows)} 件。点击文件名下载原件。</p>'
            '<section>' + ''.join(cards) + '</section></main><script>'
            'document.querySelectorAll("article").forEach(c=>{c.querySelector("a").href=c.querySelector("img").src})'
            '</script></html>')


def receipt(title, rows, notes, archive_hash):
    lines = [f"# {title} · 上架物料清单", "", f"文件校验通过，共 {len(rows)} 件。", "",
             "| 文件 | 像素 | 字节 | 类型 |", "| --- | --- | ---: | --- |"]
    for row in rows:
        name = row["name"]
        fmt = FORMATS[Path(name).suffix.lower()]
        desc = f'{row["frames"]} 帧 · {row["duration_ms"]/1000:g} 秒 · 无限循环' if "frames" in row else fmt
        lines.append(f'| {name.replace("|", "&#124;")} | {row["width"]} × {row["height"]} | {row["bytes"]:,} | {desc} |')
    loops = [r for r in rows if "frames" in r]
    if loops:
        lines.extend(["", "## 动图接缝", "", "数值为解码后 RGB 通道平均绝对差。结合动作和正常播放速度人工复看。", ""])
        for row in loops:
            lines.append(f'- {row["name"]} 首尾差 {row["seam"]:.3f}，相邻帧均差 {row["step"]:.3f}。')
    lines.extend(["", "## 文件校验值", "", f"上传 ZIP 的 SHA-256 为 {archive_hash}。", ""])
    lines.extend(f'- {r["name"]}  {r["sha256"]}' for r in rows)
    if notes.strip():
        lines.extend(["", "## 制作记录", "", notes.strip()])
    return "\n".join(lines) + "\n"


def write_delivery(destination, title, notes, rows, data):
    """先完整生成并回读，再发布整个目录。同样内容可以安全重跑。"""
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temp:
        staged = Path(temp) / "release"
        staged.mkdir()
        archive = staged / "upload.zip"
        with ZipFile(archive, "w") as z:
            for row in rows:
                name = row["name"]
                # 固定 ZIP 元数据，成品字节与顺序相同就得到相同的上传包。
                entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                z.writestr(entry, data[name], compress_type=ZIP_DEFLATED, compresslevel=6)
        with ZipFile(archive) as z:
            if z.namelist() != [r["name"] for r in rows] or any(z.read(n) != data[n] for n in z.namelist()):
                raise ValueError("上传 ZIP 回读校验失败")
        overview(staged / "overview.jpg", rows, data)
        (staged / "preview.html").write_text(gallery(title, rows, data), encoding="utf-8")
        digest = sha256(archive.read_bytes()).hexdigest()
        (staged / "manifest.md").write_text(receipt(title, rows, notes, digest), encoding="utf-8")
        # 接受运营人员预建的空目录。目录一旦有内容，只允许复用完全相同的交付。
        try:
            # 部分系统无法直接用新目录替换既有空目录；rmdir 自身只接受空目录。
            if destination.is_dir() and not any(destination.iterdir()):
                destination.rmdir()
            staged.rename(destination)
        except OSError:
            if not destination.is_dir():
                raise
            if {f.name for f in staged.iterdir()} != {f.name for f in destination.iterdir()} or not all(
                    (destination / f.name).is_file() and (destination / f.name).read_bytes() == f.read_bytes()
                    for f in staged.iterdir()):
                raise ValueError(f"{destination} 已有其他内容，请为本次交付选择新的目录")
    print(f"交付目录 {destination}，上传包 SHA-256 为 {digest}")
