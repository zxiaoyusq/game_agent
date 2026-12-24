---
name: h5-recovery
description: 用于 Game Agent 已核验同版运行包和恢复资料的 H5 工程，按阶段完成来源核对、局内换皮、原玩法接入和增量验收。可直接修改的原工程继续用已有工程迭代流程。
metadata:
  display_name: H5 工程恢复与增量验收
  version: "1.1.0"
---

# H5 工程恢复与增量验收

承接服务端选定的恢复工程。先用 `inspect_original_motion()` 核对清单，明细按需传 `offset`、`limit`（最多 100 项）或查看 `workflow/original-motion.json`。每个编号都要有实现去向，最终抽查仅决定实测范围。以本次需求为准，返修沿用原有入口、主题和已确认成果，只处理相关改动。

按当前阶段选读。使用 `read_skill_resource` 时路径以 `h5-recovery/references/` 开头。

- 原型按[来源核对](references/source-analysis.md)交接玩法、状态、关卡及重点表现。
- 美术按[局内换皮](references/art-reskin.md)核对图集和动画帧，交接清单中的 `assets` 每项填写字符串 `path`、`sha256`、`usage`、`source`，局内图片标记 `role=gameplay`。
- 开发改动前先核对[场景映射](references/motion-guide.md)。初次接入看 `tests/h5-base.md`，按原引擎查 [Defold 适配](references/defold-adapter.md)，按目标渲染器选 [Canvas](references/canvas-adapter.md) 或 [Cocos](references/cocos-adapter.md)。返修保留现有实现。
- 开发写单点用例、独立验收执行双端简测时按需查[测试协议](references/testing.md)。修复先定位第一处偏离，再按影响范围复查主路径、反例和相邻功能。已知缺陷必须复验，未抽查的表现不计入通过。

报告只交接本阶段新增的决策、证据路径和限制。原包静态推断、适配后实测、未验证内容分开记录，禁止将占位页、加载页或只通过脚本的结果当成完整游戏验收。
