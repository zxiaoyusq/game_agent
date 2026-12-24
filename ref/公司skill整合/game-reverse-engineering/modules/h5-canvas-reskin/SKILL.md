---
name: game-h5-canvas-reskin
description: Use when 开发或续接 AHA 游戏、执行换皮和运营固定流程、逐屏审稿与 47 项验收，或处理 H5 / Canvas 换皮。
metadata:
  version: "3.7.0"
  updated: "2026-12-22"
  created: "2026-10-23"
  author: bai-lian
  tags: [reskin, skinning, h5, html5, canvas, phaser, webview, apk, atlas, tiling, alpha, luminance, visual-hierarchy, runtime-diagnosis, cdp, freeze, feature-planning, live-ops, ui-first-frame, 3d-runtime-appearance, poki, portal-harvest, content-host, package-size, engine-manifest]
  triggers: [逐屏换皮对照, 还原效果图, 换皮实机截图, 手指引导, 新手教学, 长期游玩引导, 有网时长, 分网人均, AHA换皮, 换皮方向未定, 没有效果图, HTML设计评审, 目标市场, H5换皮, canvas游戏换皮, Phaser换皮, webview换皮, 平铺背景重绘, 拼图没拼上, 接缝, 底板发暗, 深色块, 背景太花, 四级配色, 特效看不清, 卡死无法拖动, 拖不动, 输入锁死, 色相回锁, 图集契约, h5 reskin, AHA长线迭代, 功能选型, 运营配置, 新增功能UI, UI首帧重叠, 改完UI截图, 3D场景换皮, 远景雾色, 角色UV换色, Poki取包, 门户站取包, 原包获取, 包体评估, 下载原包, 试玩诊断, 自动化玩法优化, 玩法优化工作台]
---

# AHA 换皮与运营开发

## 执行卡

**我管什么**　新项目、完整换皮、已有游戏续作及 AHA 专项修订。先核项目和权限。纯美术、只读诊断及局部修订保持原范围，暂停不启动。非 AHA 的 H5 走[原有专项](references/reskin-specialists.md)，不套平台清单。

**第一步做什么**　AHA 必先打开[分阶段索引](references/aha-stages.md#开工)，从[已确认的 v1.4 正文](references/aha-checklist-v1.4.md)复制 01–47 到项目，README 指向副本与台账。续作先读原进度、旧档和授权，逐号补差，禁止覆盖已有记录。历史 32 项与工作台候选列表都不能决定完整范围。

**红线**　所有新增或修改 UI 先按[逐屏审稿](references/aha-stages.md#逐屏审稿)用 GPT 生图，用户确认对应界面、状态和版本后才可做原型、占位或实装。效果图是唯一设计确认点。未确认仍可做无关基线、底层与验证准备。发布权限单独核实。

如由[游戏工厂 MCP](../game-factory-mcp/SKILL.md)执行，先核工单和副本。工厂自动推进不得越过逐屏审稿、官方 SDK 保护或发布授权。

**美术全程必读**　[同一份 HTML 逐屏对照](references/visual-comparison.md)从 03 建行，07–09 联动美术自动化和 GPT 生图。全程保留原图、批准稿和换皮后实机图，逐屏修到与批准稿一致才收口。

## AHA 统一研发流程

| 何时必读 | 对账要求 |
|---|---|
| 开工或接手 | [开工](references/aha-stages.md#开工)先验编号齐全、玩法分支与基线，再进 [01–09](references/aha-stages.md#基线与换皮)。 |
| 首玩与运营 | [10–17](references/aha-stages.md#首玩与续玩)实跑到下一轮有效操作。[18–33](references/aha-stages.md#运营与地区)逐项实测，单独核榜单。 |
| 接广告、提速、改策略、打包 | [硬命令](references/aha-stages.md#官方接入与广告)严禁改官方 SDK、接入参数和根 index.html。只动 game/，与官方 ZIP 不符禁止交付。 |
| 每阶段结束、整包及交付前 | [38–47](references/aha-stages.md#性能与交付)及[逐号核对](references/aha-stages.md#逐号核对)。阻塞项留责与下一步，继续独立工作。 |

工作台具体操作、2D / 3D 资源与引擎问题按[技术专项](references/reskin-specialists.md#工作台步骤)查阅。

## AHA 基础交付规范

**做完怎么算完成**　按[整包与平台规范](references/reskin-specialists.md#整包与平台规范)和第 38 项同时核对。逐号分层核证，阻塞或不适用写原因。[39 与 43](references/regression-evidence.md)核同条件计时、主路径、反例和相邻功能。在[原工作台](references/html-workbench.md)展示缺口与回退方式。
