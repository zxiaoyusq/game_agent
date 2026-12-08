#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
make-comparison.py — 生成「已确认效果图 vs 真实运行首页」并排对照图（只读输入，输出到本目录 screenshots/）

用法：
  python make-comparison.py
输出：
  screenshots/compare-mockup-vs-real-level8.png     （效果图左列 | 真实首页 level8）
  screenshots/compare-mockup-vs-real-level1.png     （效果图左列 | 真实首页 level1 锁定态）
说明：
  · 效果图是 1278x1230 的**两列设计板**，脚本取左列（0..639）作为参照；
  · 真实截图来自 test-real-home-entry.cjs（真实候选 + 只读注入本模块）。
"""
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
SHOTS = HERE / "screenshots"
MOCK = Path(r"E:\AIlab\OneConnectRe\working\reskin\generated\v232_online_home\ui_mock_01_feature_entries.png")


def load_mock_column() -> Image.Image:
    im = Image.open(MOCK).convert("RGB")
    w, h = im.size
    return im.crop((0, 0, w // 2, h))          # 左列


def label(img: Image.Image, text: str, pad: int = 10) -> Image.Image:
    out = Image.new("RGB", (img.width, img.height + 28), (12, 18, 40))
    out.paste(img, (0, 28))
    d = ImageDraw.Draw(out)
    d.text((pad, 8), text, fill=(230, 240, 255))
    return out


def compare(real_name: str, out_name: str, title: str):
    real = SHOTS / real_name
    if not real.is_file():
        print("skip (缺真实截图):", real)
        return None
    mock = load_mock_column()
    r = Image.open(real).convert("RGB")
    # 统一高度，便于并排核对
    H = 844
    mock = mock.resize((int(mock.width * H / mock.height), H), Image.LANCZOS)
    r = r.resize((int(r.width * H / r.height), H), Image.LANCZOS)
    gap = 24
    canvas = Image.new("RGB", (mock.width + gap + r.width, H + 28), (12, 18, 40))
    canvas.paste(mock, (0, 28))
    canvas.paste(r, (mock.width + gap, 28))
    d = ImageDraw.Draw(canvas)
    d.text((8, 8), title + "   |   left: approved mockup (left column)   right: real home (candidate + injected module)", fill=(230, 240, 255))
    d.line([(mock.width + gap // 2, 0), (mock.width + gap // 2, H + 28)], fill=(90, 110, 160), width=2)
    path = SHOTS / out_name
    canvas.save(path)
    print("wrote", path, canvas.size)
    return path


if __name__ == "__main__":
    SHOTS.mkdir(parents=True, exist_ok=True)
    compare("real-level8-en-390x844.png", "compare-mockup-vs-real-level8.png", "V232 home entries - level 8 (both unlocked)")
    compare("real-level1-en-390x844.png", "compare-mockup-vs-real-level1.png", "V232 home entries - level 1 (both locked)")
    compare("real-level8-zh-390x844.png", "compare-mockup-vs-real-level8-zh.png", "V232 home entries - level 8 zh")
