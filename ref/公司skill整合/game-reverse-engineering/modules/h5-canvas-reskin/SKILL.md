---
name: game-h5-canvas-reskin
description: Use when 用户要给成品 AHA / H5 / canvas 游戏换皮、玩法与运营统一选型、试玩诊断、时长和激励优化、回访活动、长线迭代选型或新增 UI，包括尚无效果图、目标市场或风格未定、纯美术与功能混合范围未定；也适用于只有门户游玩页链接、需要先取得未修改原包作为基线，以及要评估某款游戏真实包体是否值得拉取。
metadata:
  version: "3.0.0"
  updated: "2026-12-14"
  created: "2026-10-23"
  author: bai-lian
  tags: [reskin, skinning, h5, html5, canvas, phaser, webview, apk, atlas, tiling, alpha, luminance, visual-hierarchy, runtime-diagnosis, cdp, freeze, feature-planning, live-ops, ui-first-frame, 3d-runtime-appearance, poki, portal-harvest, content-host, package-size, engine-manifest]
  triggers: [AHA换皮, 换皮方向未定, 没有效果图, HTML设计评审, 目标市场, H5换皮, canvas游戏换皮, Phaser换皮, webview换皮, 平铺背景重绘, 拼图没拼上, 接缝, 底板发暗, 深色块, 背景太花, 四级配色, 特效看不清, 卡死无法拖动, 拖不动, 输入锁死, 色相回锁, 图集契约, h5 reskin, AHA长线迭代, 功能选型, 运营配置, 新增功能UI, UI首帧重叠, 改完UI截图, 3D场景换皮, 远景雾色, 角色UV换色, Poki取包, 门户站取包, 原包获取, 包体评估, 下载原包, 试玩诊断, 自动化玩法优化, 玩法优化工作台]
---

# H5 / Canvas 游戏换皮流水线 (game-h5-canvas-reskin)

## AHA 统一研发流程

换皮、玩法和运营共用一份 `reskin-state.json` 与一个 [HTML 工作台](references/html-workbench.md)。先恢复项目、有效设计、暂停状态、批准范围与现有进度。已批准项目从未完成步骤继续，新增参考只补执行证据。

| 阶段 | 实际动作与退出条件 |
|---|---|
| 1. 当前版本和范围 | 明确原包、最小可玩版本或实际测试入口。纯美术 `art_only` 跳过玩法选型，纯功能 `functional` 跳过全局美术阶段，混合 `combined` 共用排期。范围未知先用工作台澄清。 |
| 2–3. 市场与美术 | 只补缺失的市场、产品、用户和风格方向。沿用有效目标，需设计时按[预输入与概念图](references/intake-and-direction.md)选择方向。 |
| 4. 玩法与商业运营 | 有功能需求才读[统一选型](../hosted-minigame-harvest/references/aha-feature-planning.md#玩法与运营统一选型)。已指定活动直接做映射。目标开放时用同一轮试玩评估玩法、回访、成长、竞争、激励，核对现有功能后一次选型。 |
| 5. 确认本轮计划 | 在同一页面呈现美术和功能依赖、成本、交付与 QA。用户已选的多项功能全部入计划，诊断推荐不覆盖指定项。分别保留设计确认与功能授权。 |
| 6–8. 生产与合入 | 按依赖完成代表屏、素材及适用的 3D 模型，接入原生玩法、活动、奖励和平台语言。按选定功能 ID 读取专项，新界面走 [H5 UI](../ui-feature-pipeline/references/h5-ui-feature.md)。 |
| 9–11. 性能、QA 与交付 | 复查整包、加载、低端机预算及离线主线，再走免费续玩、所选活动和激励的成功与异常路径。逐项交付实测、缺口与回退办法。发布按独立授权。 |

## 执行卡（先用这张卡，再读正文）

**我管什么**：通过 HTML 引导成品 **AHA / H5 / canvas 游戏**从市场与产品方向、概念图选定、GPT 素材生产走到实际合入和 QA。保持原尺寸、命名、实际 alpha 语义和图集契约，并按用户指定平台逐屏对照。不处理引擎解密或 Cocos/Unity 预制体；引擎未知先做必要识别后路由。

**引擎专项自动联动**：实际确认身份、设计范围批准后再读相应 `modules/threejs-development/SKILL.md`、`modules/pixijs-development/SKILL.md`、`modules/construct2-development/SKILL.md` 或 `modules/playcanvas-development/SKILL.md`。仅用 Three.js 造模时读取其资产参考及实际目标引擎的专项；代表模型真实功能验证后才批量替换，展示预览不等于实际合入。该联动不改变 HTML 审批、纯美术保护项及公共 QA。

**有 3D 模型或场景换皮**：从 [3D 换皮生产](references/3d-reskin-production.md) 做批准主题、资产族/代表件、三视图/低模、原引擎合入、量产及最终预算 QA；视觉效果图不替真实功能绑定与验收。

**第一步做什么**　先读现有状态和授权，按上方统一流程核对当前可玩版本。只调功能时进入第 4 步，新增视觉只评审涉及的界面。

**指定数据或体验标杆时**：用 [AHA 跨品类数据对标](../hosted-minigame-harvest/references/aha-cross-genre-benchmark.md) 对齐首局、续玩、回访、激励和加载的口径与自然操作。用目标游戏现有能力选改动，保持工作台已批准范围。

**续接规则**　旧快照按已选 ID 补充现行专项，保留参数、审批摘要、进度和旧存档。只有实际改变范围才重新确认对应计划。

**原包与美术准备（仅按实际需要）**：先检查已有 `reskin-state.json`、用户已给信息和明确授权。**手上没有原包时先取包**：若只有门户游玩页链接（Poki 等），读 [门户取原包](references/poki-source-harvest.md) 拿到未修改基线，再谈设计与生产；只有需要判断"某款游戏值不值得拉"时才做包体评估，不要把评估当成整件事的完成。有有效设计就沿用、跳过重复问卷；有美术任务且无方向/无效果图时，先读 [方向预输入](references/intake-and-direction.md)，用 [HTML 工作台](references/html-workbench.md) 主动给出目标市场、用户和产品方向选择题，不要求用户先准备完整效果图。此时只核对原游戏入口与少量代表画面，不展开全库制作准备。选定方向后调用 GPT 生图形成项目概念候选；具体设计与计划明确后，按 [全程编排](references/end-to-end-orchestration.md) 连续推进：**代表屏落地 → 同族批量生产 → 累计回填 → 集中 QA → HTML 交付**。技术细节仍走 [散件定位](references/component-restoration.md) 和 [背景参考](references/background-reference-workflow.md)。

**做完怎么算完成**：功能条目仅在已选功能范围适用；其余美术项仅在本轮实际存在换皮/视觉工作时适用。
- [ ] 功能迭代适用时，HTML 已导入真实功能选择与对应计划批准，逐功能分别记录实现、本地 QA、真实宿主 QA；实际完成需按专项功能契约，不能用素材进度代替
- [ ] 无方向时通过 HTML 明确市场/产品简报与风格组合；已有有效目标不重复索要选择
- [ ] GPT 生图现行风格/地区配色按需读取；具体设计图、版本及用户选择可追溯，旧 M 编号没有静默改义
- [ ] 实施前已主动展示逐项步骤、范围和验收平台；HTML 选择有真实回传与导入回显，未采用选择不冒充已确认
- [ ] 工作台持续显示有效素材、合入和 QA 各自进度；状态可续接，设计变更使受影响证据失效
- [ ] 全量资源有轻索引和分类；已替换资源有足够用途/装配证据，未覆盖项写明原因，不强制全库精确定位
- [ ] 实际替换件关联对应目标局部或标明母版推导/缺参考，记录生产版本与技术、视觉状态；失败按授权集中处理或明确未通过
- [ ] 定位不明或高风险散件按需用原版复原验证；替换后按原版/目标/用户指定的 H5 或设备实际画面三列复验
- [ ] 尺寸 / 文件名 / 图集页尺寸 / 帧完整性 / **非美术文件逐字节**全部一致（仅换美术时不允许游戏代码补丁；壳必要差异单列）
- [ ] 按逐项技术契约检查；仅实际遮罩/轮廓约束或用户要求的条目锁原 alpha
- [ ] 拼接类检查真实相接顺序和完整画面，不靠像素差单独判无缝；量化阈值按项目与用户要求确定
- [ ] 玩法对象保持可辨识的功能色；色相变更按项目要求验证，不把旧值作为所有目标的强制阈值
- [ ] 按目标和实际可读性检查前景、交互区与背景层级
- [ ] 背景保留要求的空间结构和目标装饰；不要用单一边缘密度阈值删除用户指定主景
- [ ] 按用户指定的 H5、模拟器或真机来源执行自然交互；记录真实来源与覆盖范围，不把调试调起冒充自然解锁
- [ ] 每轮 UI 修改主动附当前候选实景截图/录屏及入口；冷启动首个可见帧、所有同语义状态控件和实际热区按 H5 UI 专项验收。3D 外观按真实场景/材质 owner 与多姿势对照检查
- [ ] 稳定性：**确定性枚举入口**跑过一遍，画面/逻辑停摆检测无告警
- [ ] 交付报告附**未解决项清单**；失败就写失败，不写"应该没问题"

**红线（不可违反）**
- **有视觉任务时，缺方向先引导，缺效果图先设计**：不能直接批量生图，或只登记缺参考后等待用户自行提供方案。方向确认前可做少量原版核对，不能用全量拆解替代产品讨论。
- **HTML 是主要沟通面**：问卷、设计评审、实施计划、进度、三列对照和验收均在同一工作台呈现。短消息引导打开/提交；每轮用户可见 UI 改动同时主动在当前回复附实际候选截图/短录屏和查看入口。离线选择单须由 AI 实际导入；宿主回传只在真实支持时启用。默认勾选、页面保存、下载或等待超时都不是确认。
- **选型与生成分工明确**：先读 GPT 生图的美术指导与现行风格库；形式、配色、当地题材和玩法功能色分列。概念探索与正式素材生产分别调用生图技能，不把概念图当运行素材。已有授权范围连续推进，不逐件重复批准；暂停必须显式恢复。
- **按真实契约分流**：用户要求 UI 轮廓不变时，以原资源作几何母版，只重绘轮廓内部；禁止先生成新造型，再缩放、裁切或强贴原 alpha 补救。独立图标能否缩放或重绘须按实际占位、状态和用户要求判断。
- **技术约束与目标样式分列**；普通底板/按钮不因九宫格或家族名一律锁旧alpha/只换色。仅契约要求时回写原alpha，先配准RGB主体再查透明边缘；明暗以批准目标为准，不能强行回原亮度破坏新画法。柔光/加色特效保原配色与alpha，纯旋转资源按转轴和占位决定可重绘范围。
- **玩法对象的功能辨识优先**：色相变化按用户目标和玩法契约验证；只有用户要求或运行证据表明必须保留原色时才回锁，不以来源案例阈值作为通用规则
- **原版证明定位与技术契约，批准效果图证明美术目标**；指标用于定位问题，不代替逐件视觉与运行验收。
- **用户选定的候选是工作基准**：技术缺陷如接缝或裁切单独标记、局部修复，不因未通过技术检查擅自替换或丢弃已认可的视觉方案。正式采用仍须通过相关检查；必要时可明确标注原版临时占位，不能冒充选定方案。
- **仅换美术时不改游戏JS/HTML/CSS/布局/图集坐标**。代码修复提交最小提案，获额外授权才实施；显式声明补丁不等于已获授权。
- **修复必须用原始触发路径反证**；只跑一遍新路径不算数
- 覆盖前必须备份；禁止只信复制动作或沿用旧清单

**卡住时按顺序读**
- 只有门户游玩页链接、原包还没拿到，或要判断某款游戏真实包体值不值得拉 → [门户取原包](references/poki-source-harvest.md)（先读）
- 没有方向/效果图、目标市场或风格未定 → [方向预输入](references/intake-and-direction.md)（先读）
- HTML 如何选择、回传、确认、展示进度或恢复 → [HTML 工作台](references/html-workbench.md)
- 次留/联网率/商业化/新增玩法、运营系统或功能方向未定 → [AHA 功能选型](../hosted-minigame-harvest/references/aha-feature-planning.md)；已选功能进入 [运行契约](../hosted-minigame-harvest/references/aha-feature-integration.md)
- 新增 H5 界面、入口、红点、锁定、领奖、动画、多语言 → [H5 新功能 UI](../ui-feature-pipeline/references/h5-ui-feature.md)
- 设计已定，下一步怎么生成、合入、QA → [全程编排](references/end-to-end-orchestration.md)
- AHA换皮/散件认不出/效果图还原不准 → [散件定位到运行还原](references/component-restoration.md)（必读）
- 3D 场景天空/雾色/材质、角色局部 UV 串色或与原作观感区分 → [散件定位的 3D 外观专项](references/component-restoration.md)
- 不知道怎么分类 → [四类分流与按类执行](references/pipeline.md)
- 用户说了一句主观的话（太花 / 不明显 / 看不清 / 拖不动）→ [主观抱怨 → 可测指标](references/complaint-to-metric.md)
- 游戏"能跑但操作无反应" → [运行时诊断](references/runtime-diagnosis.md)
- 用户授权同时做关卡/UI 二开或需要区分高 DPI 画布与页面坐标 → [关卡工具与迭代交接](../hosted-minigame-harvest/references/iteration-editor-and-delegation.md)；仅美术任务仍遵守本模块的非美术变更限制。
- 打了补丁却没用 → [上游缺陷模式](references/upstream-defect-patterns.md)
- 想确认自己没在重复错误做法 → [错误流程汇总](references/wrong-approaches.md)
- 要动手写/改工具 → [工具接口说明](references/tooling.md)

全局五步循环与六条铁律见 `references/execution-protocol.md`。

范围：`GENERALIZED_PATTERN`。本模块的**方法与判据**可迁移到其他 H5/canvas 游戏；文中所有实测数值、包名、端口、路径均来自来源案例，**必须按当前项目重新获取**，不得照抄。
详见 [适用范围地图](../../references/scope-map.md)。

## 与相邻模块的边界

| 情形 | 去哪 |
|---|---|
| Cocos 2.x/3.x、Unity、JSC/HEK 解密、图集重建（Godot/Spine） | `modules/cocos-reverse-engineering`、`modules/unity-extract`、`modules/skinning-pipeline` |
| 只做结构/动作/轮廓锁定的通用换皮 | `modules/skinning-pipeline`（本文档的中立原理与之相通，但工具与判据不同） |
| 引擎未知、要先识别是不是 Phaser 2/3/4 | `modules/engine-identification` |
| 真机截图/OCR/Logcat 验收的通用手段 | `modules/vision-device-testing` |
| 功能长线迭代、游戏内运营配置、存档/原生玩法与奖励 | `modules/hosted-minigame-harvest`，按功能目录路由 |

**不要把 Godot/Spine 那边的命令照搬到 canvas 游戏**，反之亦然。

## 与 Godot/Spine 那边的相通之处与不同之处

**相通的方法**（可互相印证）：按契约配准主体 / 必要时锁alpha / 按批准目标重画 / 原版定位复原 / 先备份后覆盖 / 失败就是失败。

**不同的手段**：那边靠 `.tres` 的 `Rect2` 与 `--headless --import` 重导；
这边靠 **WebView 调试协议（CDP）** 取运行时证据，且要面对
**实机证据截图须走对应设备通道；浏览器 H5 截图标明浏览器来源**、**图片后缀可能是伪装的 WebP**、**没有文件级"重新导入"这一步**。

## 快速索引

| 文件 | 内容 |
|---|---|
| [poki-source-harvest.md](references/poki-source-harvest.md) | 门户站取原包：三段解析、按引擎清单枚举包体、兜底页与无长度文件、归档规格与完整性门禁 |
| [intake-and-direction.md](references/intake-and-direction.md) | 先问市场与产品，接入现行 GPT 生图风格，概念比较与设计锁定 |
| [html-workbench.md](references/html-workbench.md) | 初始化、回传导入、项目状态、图片与完成度、恢复执行 |
| [end-to-end-orchestration.md](references/end-to-end-orchestration.md) | 各阶段用户交互、执行动作、证据与完成条件 |
| [render_workbench.py](scripts/render_workbench.py) | 标准库 CLI：init / render / import / validate；读取当前风格来源 |
| [workbench.html](assets/workbench.html) | 渲染器使用的自包含页面模板；不直接打开未渲染模板 |
| [component-restoration.md](references/component-restoration.md) | 轻索引、按风险定位、目标样式提取与新资源装配回归 |
| [3d-reskin-production.md](references/3d-reskin-production.md) | 3D 模型/场景换皮，从三视图、低模、GLB 到真实动作、预算与最终包 |
| [pipeline.md](references/pipeline.md) | 四类分流判据、按类执行、按类门禁、容器契约、打包与真机 QA |
| [complaint-to-metric.md](references/complaint-to-metric.md) | 把"太花 / 不明显 / 看不清 / 拖不动"翻译成可测量 |
| [runtime-diagnosis.md](references/runtime-diagnosis.md) | 「能跑但拖不动」、逻辑停摆 vs 画面停摆、取证纪律 |
| [upstream-defect-patterns.md](references/upstream-defect-patterns.md) | 上游缺陷模式 + 一行修法 + 补丁纪律 |
| [wrong-approaches.md](references/wrong-approaches.md) | **错误流程汇总**：做过的错做法，逐条对照 |
| [tooling.md](references/tooling.md) | 每个工具的职责/输入输出/关键算法（按需重实现或参数化） |
