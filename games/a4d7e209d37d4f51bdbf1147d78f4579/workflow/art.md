# 美术阶段报告

## 结论
本迭代没有美术改动。没有生成、替换或新增任何图片，也没有调用图片生成接口。所有资源沿用原工程，清单写入 `workflow/art-manifest.json`。

## 做了什么
- 用 `inspect_assets` 实测 `game/` 下全部图片的路径、字节数和 SHA256（`live-ops/assets/webp` 含明信片子目录、`live-ops/assets/flags` 12 面国旗，以及 `game/` 根目录的加载页背景、加载页 Logo 和 `logo.png`）。清单已全部列出。
- 对照 `activities.css`、`activities.js`、`reward-save.js`、`game/index.html` 的引用，给每个文件标注用途。来源统一为 `original-reused`。
- 将受保护的 7 个文件单列为 `protected`，哈希与原型阶段实测一致。

| 受保护文件 | SHA256 |
|---|---|
| rank-medal-1.webp | 6def219857907ae6c834b175b46dff8a9e1e43d7ee8a77dd47040f93040060ac |
| rank-medal-2.webp | 2536c756e986e6d110220a169ccf1ed0771e316df6694fbc1551e0dac3fb9e95 |
| rank-medal-3.webp | 114678d2c37384ab14c43eb1dbd10c27714fa9a214f68533b4fbce9b13c82f2a |
| rank-chest-gem.webp | b7d9ee6c34e308c18824d0c690eb59f3046297470d4177e06ec40fc21eb9eba5 |
| rank-chest-gold.webp | bac94488195b982c6b8a44a72a7bd99663ef2eb74f441f7fcd5417e8dc83ad9d |
| rank-chest-silver.webp | bf9135893481f2fb6fc02a75c2f21d77a223a1cb40d18376d406ef34721c670a |
| activity-gold-button.webp | 26c6dc01e4c47b24f38b9cd35046adbc57a3498a3ac88d190e3c054bb3419320 |

## 新功能的美术处理
- 「本周庭院目标」阶段卡沿用 `activity-card.webp` 边框与金色按钮，图标复用 `project-house/fountain/patioSet/fence/garden.webp` 和 `weekly-trophy.webp`。
- 限定装饰是文字名加既有图标，不新增图片。进度条用 CSS 绘制。
- 联网提示（Offline、功能准备中）是纯文字，不需要图片。

## 对代码阶段的约束
1. 不得修改、重命名或重新压缩上表 7 个文件，以及 `assets/` 下其他任何图片。
2. 新增样式只能追加到 `activities.css` 的新规则中。不得改动第 16 行金色按钮规则、第 270 至 272 行奖牌规则、榜单 v7 区块（约 197 至 286 行）和呼吸动画关键帧。
3. 测试阶段用 `inspect_assets` 复核哈希，并用 `get_project_changes` 确认 `assets/` 下无新增、修改或删除。

## 发现的原版缺口
- `activities.js` 第 693 行引用的 `gift-open.webp` 在工程中不存在。已领取的回归礼物会请求到 404。这是原版已有问题，不在本次范围，不补图。测试阶段在报告中单列，不算新增回归。
- `game/logo.png` 没有找到任何引用，原样保留。

## 限制
- Unity 数据包内嵌的纹理和动画不在可编辑范围，本阶段未导出，也未改动。
