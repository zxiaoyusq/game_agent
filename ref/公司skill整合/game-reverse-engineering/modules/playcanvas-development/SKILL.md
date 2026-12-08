---
name: playcanvas-development
description: Use when 开发、维护或换皮 PlayCanvas 3D H5 游戏、GLB 模型和材质、资产 registry、Entity/Component、脚本绑定、碰撞及真实场景回归，或用 Three.js 离线建模再合入 PlayCanvas。
metadata:
  version: "1.0.0"
  updated: "2026-11-30"
---

# PlayCanvas 3D 游戏开发专项

## 执行卡

**我管什么**：实际 PlayCanvas Engine/Editor 项目和合法导出工程的维护，实体与组件、资源身份、脚本及可动模型的运行绑定。Three.js 可以是离线资产生产工具，不迁移现有 PlayCanvas 运行时。

**第一步做什么**：核对 PlayCanvas 实际版本、启动代码、asset registry/配置、场景层级及 Entity/Component/Script 消费者，记录当前可运行包与自然证据；区分是否真正有 Editor 项目源。选定代表模型/场景，填原/新模型与实际功能合同。

**做完怎么算完成**：目标资源与原场景实体、render/animation、script、碰撞、功能配置及 UI 图标一致；代表真实游戏验证后才量产，所有实际变体与功能自然操作、同镜头外观和性能量测覆盖，最终 ZIP 独立运行，目标宿主与低 RAM 未实测列未知。

**红线**：不以 glTF viewer 或 Three.js 渲染证明 PlayCanvas 实景通过；原始索引、父子节点、pivot、脚本的本地坐标、碰撞/触发体积不可任意改变。不因共用材质看起来相同就全局替换；不得把浏览器包当完整 Editor 工程或未经批准引入第二套运行引擎。

## 专项执行

- API 和运行特性必须匹配实际引擎版本（[官方引擎文档](https://developer.playcanvas.com/user-manual/engine/)）；从 Application/场景加载、asset registry、Entity 名/ID、render 或 model、material、script attributes、physics/碰撞等实际消费者建立表。Editor 源存在则经 Editor 验证导出；导出项目保留其可重现构建与配置，不伪称已恢复 Editor 源。
- 模型合同沿 `modules/threejs-development/references/asset-authoring.md` 做（使用其他建模工具也可沿用合同）；映射项目逻辑 slot → asset ID → container → renderIndex/mesh → scene Entity/部件 → UI ID。不要认为 slot、renderIndex 和文件名后缀相同；旧名字可以与新模型语义不同，以实际引用证实。
- 车辆、机械、角色等每个活动部件分别记录局部轴、pivot、层级、骨骼/动画、collider 和脚本控制范围。保留现有控制逻辑，检查前进/反向、转向、动作、升级及满载/空载等真实变体。只允许在明确授权时变更业务碰撞；若图模型变宽，先在真实场景测定功能体积与碰撞是否依赖外形，而非直接把视觉 bbox 写回玩法。
- 按当前 registry/容器的真实 slot 原位合入，验非目标 mesh/material 的结构指纹、原节点/脚本引用以及实际导入后的资源。共用材质若只有某一场景区域改色，复制必要实例或最小化绑定分离，保留其它对象与原场景光照。多角度检查法线/绕序、贴图、阴影与场景交界；不得用全局双面/新增光源掩盖模型或贴图错误。
- 以实际运行状态/交互验证每个模型及图标绑定，区分空地、活动/生产、完整状态、完成/重置等项目适用阶段。记录当前 scene 的 draw calls、triangles、活跃对象、纹理和帧尾；同一预算下再调整粒子等短生命周期资源，验证发射、结束回收及反复触发。任何压缩均在真实 PlayCanvas loader 和功能流程中检验。
- 目标效果图/代表模型/全量回填仍走 `modules/h5-canvas-reskin/SKILL.md`；AHA 生命周期、运营、商业化、设备及包体验收仍走 `modules/hosted-minigame-harvest/SKILL.md` 的已有专项。

范围：`GENERALIZED_PATTERN`，来源及边界见 [landing-log](references/landing-log.md)，全局执行协议见 `references/execution-protocol.md`。
