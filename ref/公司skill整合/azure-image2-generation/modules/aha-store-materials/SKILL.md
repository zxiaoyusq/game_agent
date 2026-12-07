---
name: aha-store-materials
description: 为已有游戏制作 AHA/H5 联运上架物料。适用于按渠道表单或参考样包做整套游戏运营物料，补做图标、Banner、浮窗、Hotgame 海报或玩法 GIF，以及验收并交付上传 ZIP 和离线预览。
metadata:
  display_name: "AHA 游戏上架物料"
  version: "3.0.0"
  updated: "2026-12-01"
---

# AHA 游戏上架物料

从当前版本的游戏取材，让运营拿到可以逐项上传的图片、能看懂操作的动图，以及方便核对的一页预览。

## 先确定本次交什么

- 用户点名某个版位或只改一张时，按该范围工作。用户说“按这个样包做一套”时，先读取样包的实际文件名、编码和像素，直接得到本次清单。已有且获准沿用的正式图标可以计入成套交付。
- 用户给出的当前渠道表单决定上传要求，样包补充未说明的命名、张数和视觉参考。两者冲突时指出具体字段，能按表单确定的先做。没有样包或新表单时，“做一套 AHA 上架物料”可沿用[内置 11 件配置](assets/aha-default.json)，交付时说明这一选择。
- 认准**本游戏的发布版**、品牌字标、可重用母图、目标语言和输出目录。工程素材、实拍与参考样包可以同时使用。若缺少足以识别游戏的素材，先完成已有依据的版位，再集中索要缺少的试玩入口、截图或录屏。

## 制作

1. **做版位表。** 每张记下目标文件、一个真实卖点、主角或动作、所用参考、Logo 和按钮的位置。优先拉开玩法与镜头差异。查看[规格与画面设计](references/spec-and-layout.md)里的版位表和单张提示词写法。
2. **采集游戏证据。** 从目标语言的可玩版本截取大厅和局内动作，记录版本与对应模式。原 Logo、角色/棋子、棋盘/跑道、道具按画面需要选取。其他游戏的样图用来判断构图和操作引导。
3. **先做一张代表图，再批量出图。** 用可用的生图工具，给参考图分配明确角色。宣传画可以重构场景，保留能辨认游戏的形状、阵营色、轨道或棋格关系。需要字标完全一致时，用正式透明 Logo 合成。逐张核对品牌拼写、PLAY 可读性和手指落点。留存选用母图和对应提示词。
4. **按动作剪 GIF。** 优先录两段各自完整的“操作 → 反馈”，分别设计标准版和高清版的取景。画面可用实录直出，也可用品牌底图承载实录。仅有静态素材时可以制作明确标注的宣发动效。用户指定“实机”时将缺少的实录列为待补。剪辑、编码和修复接缝见[动图与交付验收](references/postprocess-and-qa.md)。
5. **精确导出并目检。** 按目标比例裁切再缩放，在目标像素下看 Logo、主体、按钮、手指及 GIF 首尾。超宽图用框外压暗预览确认保留范围。技术验收检查真实编码、像素、文件名、循环和字节数。发生二次压缩、品牌混用、镜头跳接时，按[常见问题与两个实例](references/pitfalls.md)定位。

## 随包工具

在技能目录运行以下命令。三个脚本使用 Python 3.10+ 和 Pillow 10+。从视频读取帧时还需 FFmpeg，可使用系统程序或 `imageio-ffmpeg`。选择脚本所需的依赖即可。

```bash
# 查看样包并得到可编辑的 JSON 规格
python3 scripts/store_pack.py inspect "渠道样包.zip" > spec.json

# 只制作一张静态图时可输出裁切示意，用 --anchor 调整后复查
python3 scripts/prepare_static.py hero.png ready/banner_1080x422.webp --size 1080x422 --guide work/crop.jpg

# 从实录剪出标准动图。--start 和 --seconds 是该段实际动作的时间范围
python3 scripts/make_gif.py match.mp4 ready/gif_164x260.gif --size 164x260 --start 3 --seconds 4.8

# 按样包校验并交付。指定 --only 文件名 可只提交用户选定的版位
python3 scripts/store_pack.py pack ready delivery-v1 --title "游戏名" --spec spec.json
python3 scripts/store_pack.py check delivery-v1/upload.zip --spec spec.json
```

`delivery-v1/` 含平铺的 `upload.zip`、可离线播放和逐张下载的 `preview.html`、`overview.jpg` 总览和 `manifest.md` 清单。把用户可下载的 ZIP 和预览交付给用户。需要局内画面来源或实际提示词时，通过 `--notes` 带入制作记录。若任务还包含指定域名分发，从该地址下载并对照 SHA-256，分别说明源站与公网的实测结果。
