# 美术阶段报告：UI 动画卡顿修复（Merge Town 96676 · v4）

阶段：art，attempt 1。本阶段没有新增、替换或生成任何图片，也没有调用图片生成工具。

## 做了什么

- 调用 `inspect_assets` 取得 `game/` 下全部图片和 Unity 数据包的真实路径与 sha256。
- 用 grep 核对 `activities.js`、`activities.css`、`overlay.css`、`game/index.html` 对每个素材的引用，为每个文件写明用途。
- 结果写入 `workflow/art-manifest.json`，共 65 项（含 4 个 Unity 文件），全部标为"原包沿用，未改"。

## 受保护文件

奖牌 3 个、宝箱 3 个、活动面板素材（panel、title、close、gold-button、card、cup）、`game/Build/*` 四个 Unity 文件的哈希与原型报告第 7 节一致。代码阶段只改 `activities.css`、`activities.js`、`overlay.js`、`overlay.css` 和新增的 `scripts/`、`evidence/perf/`，不会触碰这些文件。测试阶段用 `get_project_changes` 核对它们没有出现在改动列表里。

## 发现的原包问题（不在本次范围，未处理）

1. `game/live-ops/assets/webp/gift-open.webp` 不存在，`activities.js:751` 在礼物已领取时会请求它。浏览器会得到 404，图标显示为空。该问题早于本迭代，与动画性能无关。
2. `flag-unset-dot.webp` 有文件和 CSS 规则，但 JS 没有加载它。
3. `game/logo.png` 没有任何引用。

如需处理第 1 项，应另开迭代补图或改引用，不应混入性能修复。

## 与性能修复相关的素材观察

- 面板的 `activity-panel.webp`、`activity-card.webp` 等通过 `border-image` 九宫格拉伸。素材本身只有几 KB，解码成本低。性能问题在于缩放后的栅格化方式，不在素材大小，因此无需也不应改素材。
- `image()` 每次 `new Image()` 重建。素材已在浏览器缓存里，代码阶段的图片预热只改 JS，不改文件。

## 限制

- 本阶段没有打开浏览器预览。没有素材变化，预览没有意义。
- Unity 内嵌纹理不在可编辑范围内，也不是本迭代目标。
