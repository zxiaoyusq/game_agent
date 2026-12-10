# 美术阶段记录（Merge Town 迭代 · v1.0.9 基线）

## 结论
本次不新增、不替换任何美术。两项需求都是界面逻辑与文案改动，需求里没有换皮或新图标。沿用全部原素材，清单见 `workflow/art-manifest.json`（共 61 项，覆盖 `game/` 下全部图片，每项带路径、SHA256、用途和来源）。没有调用 `generate_art_image`，没有调用 `replace_imported_texture`。

## 核验过程
- 用 `inspect_assets` 取得 `game/` 下全部图片的实际哈希，并与 `activities.js`、`activities.css`、`reward-save.js`、`game/index.html` 的引用逐项对照。
- 受保护素材（榜单 v7 金银铜奖牌 `rank-medal-1/2/3.webp`、宝箱 `rank-chest-gem/gold/silver.webp`、金色按钮 `activity-gold-button.webp`）的哈希已记录。测试阶段要核对它们和本清单一致。
- `game/Build/*` 是 Unity 数据包，内嵌纹理不在本次范围，不触碰。

## 新视图所用素材（全部复用）
| 位置 | 素材 | 说明 |
|---|---|---|
| 庭院目标奖励卡（限定装饰“庭院灯笼”） | `weekly-trophy.webp` | 与原生建造奖励同一张图，分区靠文案和 `data-courtyard-goal-reward` 区分 |
| 各建筑项目卡 | `project-house/fountain/patioSet/fence/garden.webp` | 与原版一致，只去掉价格行 |
| 进度条 | CSS 绘制 | 在 `activities.css` 内用 `<progress>` 样式实现，没有位图 |
| 联网提示卡（离线/功能准备中） | `activity-card.webp` 九宫格边框 + `.ops-message` | 与既有提示卡同款 |
| 按钮 | `activity-gold-button.webp` | 沿用金色按钮与呼吸动画 |

## 发现的原版问题（不在本次范围，未处理）
- `activities.js` 第 693 行引用 `live-ops/assets/webp/gift-open.webp`，该文件不存在。回归礼物领取后，图标会加载失败（`alt=""`，显示为空）。补图属于需求外美术，需要时在后续迭代补充。

## 交接给代码阶段
- 不需要新增图片。进度条与状态样式写在 `activities.css`。
- 修改 `activities.css` 时不要改动第 270–272 行的奖牌引用和 `activity-gold-button.webp` 的按钮与呼吸动画规则。
