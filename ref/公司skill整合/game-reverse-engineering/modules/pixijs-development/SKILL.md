---
name: pixijs-development
description: Use when 开发、还原或换皮 PixiJS H5 游戏，处理 Sprite/图集/显示树/触控/加载/渲染，以及实际采用 Planck.js 物理或 Odie 三维资源场景的游戏。
metadata:
  version: "1.0.0"
  updated: "2026-11-30"
---

# PixiJS 游戏开发专项

## 执行卡

**我管什么**：PixiJS 是渲染层，不自动提供游戏规则、物理或 AI；实际采用 Planck.js 或 Odie 时按证据叠加其专项。旧版 PixiJS + Odie 不是现代 PixiJS 3D 扩展；不强制升级或引擎迁移。

**第一步做什么**：核对原版及候选实际入口、运行中 renderer/version、ticker、stage、资源缓存/loader、游戏规则 owner，独立确认物理世界或 3D 消费者。锁定版本与输入哈希，建立实际自然操作基线，明确纯美术/功能授权。

**做完怎么算完成**：正确定位显示对象、资源、真实命中区、玩法和物理/3D 消费者；同状态视图、自然操作、阶段提交、暂停/恢复/重开及最终离线包有证据。原本不含某子引擎时对应行 N/A。缺真实宿主和目标设备证据不判通过。

**红线**：不能因某库被打进 bundle 就判定被用于玩法。不得从 Sprite 坐标直接推断刚体、碰撞、奖励，或用强制清物理状态、跳结算掩盖异常；不要将 v8 API 直接套 v5。保持批准范围和非目标资源。

## 专项执行

| 实际技术 | 下一份参考 |
|---|---|
| PixiJS 2D 显示与输入，Planck 物理 | [2D 渲染与物理](references/rendering-and-physics.md) |
| PixiJS + Odie、GB 资源与 3D 场景 | [Odie 场景与分阶段资源](references/odie-runtime.md) |
| H5 全生命周期、换皮和新增活动 UI | `modules/hosted-minigame-harvest/SKILL.md`、`modules/h5-canvas-reskin/SKILL.md`、`modules/ui-feature-pipeline/SKILL.md` 按授权阶段调用 |

范围：`GENERALIZED_PATTERN`；案例来源与回填见 [landing-log](references/landing-log.md)。通用规则见 `references/execution-protocol.md`。
