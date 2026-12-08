---
name: threejs-development
description: Use when 在 Three.js 中开发、独立重建或换皮 3D H5 游戏，处理渲染、相机、触控、资源生命周期、低端机性能，或把 Three.js 作为建模及 glTF/GLB 导出工具给其他引擎使用。
metadata:
  version: "1.0.0"
  updated: "2026-11-30"
---

# Three.js 游戏开发与资产生产

## 执行卡

**我管什么**：区分实际 Three.js 游戏运行时、获准独立重建的目标 Three.js 项目、仅使用 Three.js 生产 3D 资产三种情形。处理真实规则、渲染、输入、资源、构建专项，不替代 AHA 产品选型及发布流程。

**第一步做什么**：建立身份表：原版和候选的版本/哈希、授权范围、实际入口、依赖锁及运行消费者、资源/模型 owner、已有自然可玩证据、目标平台预算。确认是运行时还是离线工具；未知先走 `modules/engine-identification/SKILL.md`。独立重建先证明核心循环与手感，批准后换皮；仅建模不改变目标运行引擎。

**做完怎么算完成**：

- [ ] 规则、输入、视图、阶段状态、资源 owner 有清楚边界，现有玩法自然开始→操作→结算→重开与暂停恢复有对照；不以直接设胜利变量代替。
- [ ] 真实视口、触点、相机、DPR、WebGL 能力与资源装载按目标构建验证；模型制作分支另验证真实引擎内的功能部件。
- [ ] 最终可玩包独立解包、锁定依赖、离线运行，资源及性能有同条件数据；真实 AHA、目标低 RAM 设备未覆盖则单列未知，不宣称通过。

**红线**：不要从 WebGL、文件名或独立模型查看器推定本体引擎。不要以帧率驱动奖励或规则、复用两个模拟循环、将整件动态模型平移归中或用整体 GLB 替换破坏索引；不要未经授权迁移引擎、替换玩法或引入运行时 CDN。严格按所选范围转入现有换皮、运营、SDK 与 QA 模块。

## 按任务读参考

| 场景 | 下一步 |
|---|---|
| 实际 Three.js 运行、独立移植、竖屏、多指、WebGL 低端机 | [运行时与 QA](references/runtime-and-qa.md) |
| Three.js 造低模、导出 GLB 并合入 PlayCanvas/其他引擎 | [模型与导出契约](references/asset-authoring.md)，目标是 PlayCanvas 另读 `modules/playcanvas-development/SKILL.md` |
| 已批准设计、模型/UI 换皮 | `modules/h5-canvas-reskin/SKILL.md`，仅将引擎技术步骤交给本模块 |
| AHA 完整功能、包体与真实宿主验收 | `modules/hosted-minigame-harvest/SKILL.md` 及其包体/运行优化参考；新增 UI 走 `modules/ui-feature-pipeline/SKILL.md` |

范围：`GENERALIZED_PATTERN`；版本、阈值和项目 ID 仅为来源事实。来源及迭代记录见 [landing-log](references/landing-log.md)。全局执行协议见 `references/execution-protocol.md`。
