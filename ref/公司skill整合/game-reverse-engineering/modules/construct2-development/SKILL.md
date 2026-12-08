---
name: construct2-development
description: Use when 开发或维护 Construct 2 H5 导出工程、关卡编译、事件表与对象实例、时间/洗牌/原生动效、显示及存档；区别原始可编辑工程与导出运行时。
metadata:
  version: "1.0.0"
  updated: "2026-11-30"
---

# Construct 2 导出工程开发专项

## 执行卡

**我管什么**：原有 Construct 2 H5 项目持续开发及稳定事件驱动配置；若用户有 CAPX/编辑源则优先原编辑链，只有导出运行时不承诺恢复可编辑源，不把 Construct 3、Unity 或 Cocos API 硬套。

**第一步做什么**：核对源/导出身份、实际入口、runtime 与项目数据、布局/事件表/对象类型、变量和玩法 owner，保存原版或有效版本和自然对照证据，先确认现有编译器及可运行候选。

**做完怎么算完成**：配置、对象、事件与实际布局及状态一致，编译可重现；新增内容沿原生事件运行，真实结算、重开、进度、恢复、输入及存档验证；最终发布包和设备/宿主证据分层。纯美术按原图集契约保护非美术文件。

**红线**：不可将无字段名的导出数组顺序、UID、SID、旧对象编号或某版事件顺序当跨版本常量；不以独立求解器结果替代真实事件表操作，不用模拟宿主夸称真实广告或发奖成功。

## 专项执行

1. 原生事件表语义见 [Construct 2 事件文档](https://www.construct.net/en/construct-2/manuals/construct-2/project-primitives/events)。结构上区分条件筛选实例、动作及子事件、组和布局包含关系；同一 tick 的顺序与选择集合必须经当前引擎验证。导出 payload 不是可直接编辑的事件表；维护明确的源码/配置→编译→生成产物映射和稳定基础版本。
2. 给关卡、棋盘/对象生成、道具、计时、洗牌、判定、HUD 建实际 owner 表。事件前后的数据形状、对象类型/实例变量、场景重建和回调顺序需分别对照，不以偶然的实例 UID 硬绑；只在确认类型/标记等实际身份契约后兼容旧实例。状态、显示、存档分层：原规则提交唯一来源，HUD 仅消费。
3. 先验证原生生成/洗牌后的稳定边界，再接入授权的配置编译器；检查关卡编号的读取/递增与下一布局初始化先后、默认配置、重开、随机种子和加载顺序。固定棋盘成对不等于可解；独立 solver/数据检查作为门禁，真实引擎自然点选、边界（外侧通路是否允许在规则里验证）、阻挡、洗牌、计时、失败/胜利及关卡推进另验。避免重复触发原生动画或销毁对象。
4. 关卡编辑器、可视化总览和运行时由同一个数据模型驱动，确定导入/编辑/校验/编译/导出与回退；旧关卡和存档版本兼容，不在发布目录手工修改后漏回源。原生道具解锁、教学、每日活动、奖励、广告及语言按宿主公共契约接入，实际引擎 owner 重新定，不复制业务字面量。
5. 证据分脚本/数据、真实 Construct 浏览器、宿主/真机；自然点选和从胜负走到下一关是真实流转门禁，不能用调试改变量/直接跳关冒充。真实最终包冷启动、低 RAM 与宿主另测。

已存在的 Construct 2 案例与通用 H5 迭代步骤见 `modules/hosted-minigame-harvest/references/hosted-h5-restoration.md` §5，关卡编辑器规范见 `modules/hosted-minigame-harvest/references/iteration-editor-and-delegation.md`。UI/美术继续走 `modules/h5-canvas-reskin/SKILL.md` 与 `modules/ui-feature-pipeline/SKILL.md`，不要重复现有公共流程。

范围：`GENERALIZED_PATTERN`，项目字面值重新取证。来源见 [landing-log](references/landing-log.md)，全局执行协议见 `references/execution-protocol.md`。
