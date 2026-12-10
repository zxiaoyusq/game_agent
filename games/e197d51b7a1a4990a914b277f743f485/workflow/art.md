# 美术阶段记录（Merge Town · 已有工程迭代）

## 结论
本轮没有换皮或新增美术需求，沿用原包全部资源。未调用 `generate_art_image`、`replace_imported_texture`、`process_art_image`，没有写入或覆盖任何图片文件。

## 做了什么
1. 读取冻结的 `existing-game-iteration` Skill（v1.2.0）和 `workflow/prototype.md`。
2. 调用 `inspect_assets` 取得当前工程图片资源的真实路径、字节数和 SHA256。
3. 写入 `workflow/art-manifest.json`，共 61 项（不含 evidence/ 截图），全部为 `original-reused`，每项记录路径、哈希和用途。

## 清单范围
- 加载页：`game/merge-town-background.webp`、`game/merge-town-logo.webp`、`game/logo.png`。
- 榜单（已验收，禁止改动）：`rank-medal-1/2/3.webp`、`rank-chest-gem/gold/silver.webp`。
- 国旗：`assets/flags/` 下 12 张 PNG，加上 `flag-globe.webp` 和 `flag-unset-dot.webp`。
- 活动面板：`activity-panel/card/checklist/close/cup/gold-button/title`、`album-frame`、`gift-closed`、`teal-tile`、`weekly-trophy`。
- 庭院项目图标：`project-house/fountain/patioSet/fence/garden.webp`。
- 食谱、奖励、明信片：共 22 张。

## 对代码阶段的约束
- 以上所有路径只读。`game/live-ops/assets/**`、`game/*.webp`、`game/logo.png` 的哈希必须与清单一致。测试阶段用 `get_project_changes` 核对。
- 庭院「限定装饰」奖励复用 `weekly-trophy.webp` 和 `project-*.webp`，用 CSS 状态区分三态，不新增图片。
- 需要新增图片时必须先回到美术阶段，由用户确认。

## 未覆盖的部分
`game/Build/` 下的 Unity data、wasm、framework 是引擎内嵌资源，`inspect_assets` 没有列出，本轮也不会触碰。它们的完整性由测试阶段的 `get_project_changes`（无改动）确认。
