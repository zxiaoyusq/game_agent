---
name: aha-store-materials
description: 为已有游戏制作 AHA/H5 联运上架物料。适用于按渠道表单或参考样包做整套游戏运营物料，补做图标、Banner、浮窗、Hotgame 海报或玩法 GIF，核对固定上传文件名、目录及 ZIP，交付上传包和离线预览。
metadata:
  display_name: "AHA 游戏上架物料"
  version: "3.0.0"
  updated: "2026-12-15"
---

# AHA 游戏上架物料

从当前版本的游戏取材，让运营拿到可以逐项上传的图片、能看懂操作的动图，以及方便核对的一页预览。

## 先确定本次交什么

- 用户点名某个版位或只改一张时，按该范围工作。用户说“按这个样包做一套”时，先读取样包的实际文件名、编码和像素，直接得到本次清单。已有且获准沿用的正式图标可以计入成套交付。
- 用户给出的当前渠道表单决定上传要求，样包补充未说明的命名、张数和视觉参考。两者冲突时指出具体字段，能按表单确定的先做。没有指定其他规范时，按下方标准 PNG/GIF 文件名交付。续做已有 WebP 项目或指定沿用[内置 11 件配置](assets/aha-default.json)时，保留原清单和编码，交付时说明选择。
- 认准**本游戏的发布版**、品牌字标、可重用母图、目标语言和输出目录。工程素材、实拍与参考样包可以同时使用。若缺少足以识别游戏的素材，先完成已有依据的版位，再集中索要缺少的试玩入口、截图或录屏。

## 标准 AHA 图片命名规范

按 `Color-Dye-Hard-AHA-v3.zip` 的命名约定，先列出本次选定的版位。交付目录、清单、预览引用和 ZIP 里的文件名须一致。单张、补图、局部返工和整套交付都适用。

| 编号 | 成品固定文件名 |
|---|---|
| 1 | `icon_512x512.png` |
| 2 | `banner_720x404.png` |
| 3 | `banner_1080x422.png` |
| 4 | `banner_972x390.png` |
| 5 | `banner_164x260.png` |
| 6 | `float_540x300_1.png`、`float_540x300_2.png`、`float_540x300_3.png` |
| 7 | `hotgame_360x480.png` |
| 8 | `gif_164x260.gif` |
| 9 | `hd_gif_328x520.gif` |
| 独立 Logo（按需） | `<游戏名>-logo.png`，例如 `Color-Dye-Hard-logo.png` |

- 逐字符匹配大小写、下划线、数字、小写 ASCII `x` 和扩展名。静图统一导出真实 PNG，动图统一导出真实 GIF。表单支持的其他格式可作中间素材，禁止仅改扩展名。
- 只有独立 Logo 带项目名。用当前确认的游戏名，保留大小写，将连续空白替换成一个短横线。已有规范短名时直接使用。Logo 尺寸沿用项目要求。
- Float 从 1 连续编号，不补零。四、五张时依次追加 `float_540x300_4.png`、`float_540x300_5.png`。单独修订某张时保留原序号，合回整组再验。
- 禁止加项目名前缀、语言、日期、版本、设计说明、空格或 `(1)` 等后缀。不同版本或地区分目录或 ZIP 存放，内部沿用同一套文件名。原图、候选和预览图另存。

渠道表单或指定样包要求 WebP、JPEG 或不同文件名时，按确认的规格使用 `store_pack.py` 验收。`check_names.py` 固定检查上表的 PNG/GIF 名称与编码，不能用它验收其他规格。两种流程都要检查成品目录和最终交付的 ZIP。

## 制作

1. **做版位表。** 每张记下目标文件、一个真实卖点、主角或动作、所用参考、Logo 和按钮的位置。优先拉开玩法与镜头差异。查看[规格与画面设计](references/spec-and-layout.md)里的版位表和单张提示词写法。
2. **采集游戏证据。** 从目标语言的可玩版本截取大厅和局内动作，记录版本与对应模式。原 Logo、角色/棋子、棋盘/跑道、道具按画面需要选取。其他游戏的样图用来判断构图和操作引导。
3. **先做一张代表图，再批量出图。** 用可用的生图工具，给参考图分配明确角色。宣传画可以重构场景，保留能辨认游戏的形状、阵营色、轨道或棋格关系。需要字标完全一致时，用正式透明 Logo 合成。逐张核对品牌拼写。Banner 和生成式广告 GIF 需让 PLAY 和点击手势清晰可辨，Float 可省去手势。Hotgame（#7）只展示正式 Logo 与本游戏的真实美术或玩法主体。提示词写清要保留的字标和主体，并明确排除 PLAY、START 等行动按钮和点击手指。成图若含这些元素，重新生成。留存选用母图和对应提示词。
4. **按动作剪 GIF。** 优先录两段各自完整的“操作 → 反馈”，标准版和高清版各选一个可辨识的不同片段，按目标尺寸取景。实录保留真实操作，不额外叠加模拟点击手势或强加广告按钮。需要品牌底图时，将指定元素放在录像窗口外。仅有静态素材时可以制作明确标注的宣发动效。用户指定“实机”时将缺少的实录列为待补。剪辑、编码和修复接缝见[动图与交付验收](references/postprocess-and-qa.md)。
5. **精确导出并目检。** 按目标比例裁切再缩放，在目标像素下看 Logo、主体、按钮、手指及 GIF 首尾。超宽图用框外压暗预览确认保留范围。技术验收检查真实编码、像素、文件名、循环和字节数。发生二次压缩、品牌混用、镜头跳接时，按[常见问题与两个实例](references/pitfalls.md)定位。

## 随包工具

在技能目录运行以下命令。随包脚本使用 Python 3.10+ 和 Pillow 10+。从视频读取帧时还需 FFmpeg，可使用系统程序或 `imageio-ffmpeg`。选择脚本所需的依赖即可。

### 标准 PNG/GIF

在技能目录使用 [scripts/check_names.py](scripts/check_names.py)。不传路径时只列出文件名。将本次成品单独放在 `ready/`，按选定编号检查。下面示例包含全部版位、三张浮窗和独立 Logo。未交付独立 Logo 时省略 `--logo`，只交四张 Banner 时使用 `--slots 2 3 4 5`。

```bash
python3 scripts/check_names.py --slots 1 2 3 4 5 6 7 8 9 --floats 3 --logo "Color Dye Hard"
python3 scripts/check_names.py ready --slots 1 2 3 4 5 6 7 8 9 --floats 3 --logo "Color Dye Hard"
```

按上表把选定文件的 `name`、`width`、`height` 写入 `spec.json`，独立 Logo 用项目要求的尺寸，GIF 保留渠道字节上限。可从内置清单复制对应版位并改为标准 PNG 名称，导出时必须使用真实 PNG 编码。用下方 `pack` 和 `check` 命令显式传入该规格，打包后再核对实际 ZIP。

漏图、多图、重名、命名、格式或尺寸检查失败时，修正后复检，通过后再标为可上传。校验不执行上传。已沿用或本次未产出的图标和 Hotgame 在清单中注明。使用已有的 `尺寸清单.md`、`上架物料展示.html` 和 `_原图备份/` 时保留在交付目录。标准命名检查允许 ZIP 附 `尺寸清单.md`，下方 `store_pack.py` 生成的 ZIP 仅含根目录图片，清单与预览放在包外。原图、工作文件、预览和外层目录均不入包。

### 按规格制作与打包

```bash
# 仅在按渠道样包交付时执行。查看样包并得到可编辑的 JSON 规格
python3 scripts/store_pack.py inspect "渠道样包.zip" > spec.json

# 样包要求 WebP 时的单图示例，标准 PNG 交付改用 .png 后缀。用 --anchor 调整后复查
python3 scripts/prepare_static.py hero.png ready/banner_1080x422.webp --size 1080x422 --guide work/crop.jpg

# 从实录剪出标准动图。--start 和 --seconds 是该段实际动作的时间范围
python3 scripts/make_gif.py match.mp4 ready/gif_164x260.gif --size 164x260 --start 3 --seconds 4.8

# 按确认的规格校验并交付。只交部分版位时三个命令均指定相同的 --only 文件名
python3 scripts/store_pack.py check ready --spec spec.json
python3 scripts/store_pack.py pack ready delivery-v1 --title "游戏名" --spec spec.json
python3 scripts/store_pack.py check delivery-v1/upload.zip --spec spec.json
```

标准 PNG/GIF 交付还须用与目录检查相同的版位、数量和 Logo 参数复检最终 ZIP。按样包交付其他编码时以对应的规格检查结果为准。

```bash
python3 scripts/check_names.py delivery-v1/upload.zip --slots 1 2 3 4 5 6 7 8 9 --floats 3 --logo "Color Dye Hard"
```

`delivery-v1/` 含平铺的 `upload.zip`、可离线播放和逐张下载的 `preview.html`、`overview.jpg` 总览和 `manifest.md` 清单。把用户可下载的 ZIP 和预览交付给用户。需要局内画面来源或实际提示词时，通过 `--notes` 带入制作记录。若任务还包含指定域名分发，从该地址下载并对照 SHA-256，分别说明源站与公网的实测结果。
