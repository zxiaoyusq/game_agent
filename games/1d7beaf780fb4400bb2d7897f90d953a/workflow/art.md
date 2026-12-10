# 美术阶段｜Merge Town 96676 · v6

本轮不换皮。本阶段只盘点原包、核对引用和记录真实文件 SHA-256；未生成候选图、未转码或替换文件、未改源码或页面样式。

## 盘点与证据

- `workflow/art-manifest.json` 记录 65 个现存文件：`game/live-ops/assets/` 下 58 张图片、`game/` 下 3 张独立图片、`game/Build/` 下 4 个保护文件。每项记录工程相对路径、用途、来源和通过 `inspect_assets` 读取的 SHA-256；证据截图和日志不是游戏资产，未纳入。清单文件 SHA-256：`32510841475d54a857101444f1d434fa9dfd36547011c9d2bb9dfc4df32aafe1`。
- 根 `index.html` 的 iframe 指向 `game/index.html`。后者引入 Unity 加载器，指定 data、framework、WASM，并引用独立加载背景和 WebP 标志。内嵌纹理未提取，使用现有 `.data.unityweb` 整包哈希保护；另外三个 `game/Build/` 文件也纳入保护，并不计作独立贴图。
- `game/live-ops/activities.css` 引用活动底图、卡片、边框及前三名奖牌（290–292 行）；`activities.js` 以 `Image` 加载入口杯、任务、相册、庭院、奖励、国旗等图片，并在榜单前三名依次引用宝石、金、银宝箱（579 行）。国旗文件与 `locale.js` 的 12 项国家代码一致。`game/logo.png` 和 `flag-unset-dot.webp` 均记录为随包保留项，未在当前入口或 live-ops 中找到对应图片 URL 引用。
- **原包缺档：** `activities.js:751` 的回归礼物已领取分支引用 `game/live-ops/assets/webp/gift-open.webp`，但路径不在原文件清点中，指定路径的 `inspect_assets` 也没有返回该文件的哈希。只记作已有缺档，不加占位图、不改引用；本阶段没有浏览器复现该条件分支，不将其归因为开窗冻结。
- `get_project_changes` 对照导入基线显示原包 92 个文件不变、无修改或删除；工具列出的新增 `scripts/perf-measure.mjs` 在本阶段写入清单前就已存在，未在本阶段修改或执行。阶段实际新写入仅 `workflow/art-manifest.json` 和本报告。

## 代码和验收交接

1. 仅优化性能，不改清单内任一文件或 `game/Build/*`；保留原路径与视觉引用，不换奖牌、宝箱、面板、加载图或 Unity 内嵌贴图，不改阴影与 `border-image` 视觉定义。
2. 代码和测试阶段用此清单逐文件重新计算 SHA-256，对照构建输出及工程差异；缺失、换路径或哈希变化均视为保护项不通过。另以同一场景的手机和桌面稳态截图复核尺寸、样式和文字排版，避免把「素材字节一致」误当作「页面外观一致」。
3. 本阶段按要求仅做清点，没有新增浏览器截图、运行性能测试或宣称修复。桌面和手机原版活动弹窗截图索引见 `workflow/prototype.md`；修复前后同脚本计时、构建/测试/检查、静态外观与功能回归留待对应阶段。
