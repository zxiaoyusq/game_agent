# 换皮技术专项

AHA 先读[阶段索引](aha-stages.md)。下表仅用于找对应操作。纯美术不改游戏代码、布局或图集坐标，非美术文件逐字节比对，壳差异单列。修改前备份，必要代码补丁先提最小方案。暂停须显式恢复。按当前范围登记[未验项](../../../references/unknowns-ledger-template.md)。

| 现在要做什么 | 第一步做什么 |
|---|---|
| 已有项目，继续开发 | 读 `reskin-state.json`，核对实际版本、有效设计、暂停状态、授权与进度。沿用已批计划，先核全部编号，再补本轮适用专项。 |
| 只有门户链接 | 先[核实并取得未修改原包](poki-source-harvest.md)。需要评估时再比较包体，保留指定基线。 |
| 纯美术 `art_only` | 核对原版代表屏与目标，缺方向从第 2 步开始。跳过功能选型，只回归已有行为。 |
| 纯功能 `functional` | 从第 4 步开始，已有明确功能直接按[专项索引](../../hosted-minigame-harvest/SKILL.md#功能与运营)实施，新做和改动的界面、状态均须先按[逐屏审稿](aha-stages.md#逐屏审稿)核批。 |
| 完整换皮 `combined` | 按下表走同一份计划。范围不明时用 HTML 澄清。只诊断时给证据和建议，保持工程原状。 |

## 工作台步骤

以下 1–11 是工作台的操作顺序，和固定清单的 01–47 不同。AHA 实施时每个工作台步骤关联对应清单编号，逐号核对先于选型。

开工、每阶段结束和交付前各核对一次[基础交付规范](#整包与平台规范)。用同一[HTML 工作台](html-workbench.md)完成选择、预告、进度、评审与交付。沿用有效选择，离线回传单要导入并回显。默认选中、下载或超时均不代表确认。

| 步骤 | 执行与通过条件 |
|---|---|
| 1　定范围 | 确认原包、最小可玩版本或测试入口，按执行卡决定从哪一步继续。 |
| 2–3　定美术 | 缺方向时用[市场、产品、用户和风格选择题](intake-and-direction.md)引导。只核对少量原画面，读取 GPT 生图当前风格及地区配色，保留旧编号含义。生成概念候选并记录用户选定的具体版本。 |
| 4　定玩法 | 用同一轮[试玩诊断](html-workbench.md#试玩诊断与自动推荐)和[功能选型](../../hosted-minigame-harvest/references/aha-feature-planning.md#玩法与运营统一选型)定位首个中断点。核查玩法、成长、回访、竞争、激励和已有功能。完整换皮、首局或续玩优化同时查[手指教学与长期游玩](player-guidance.md)。 |
| 5　定计划 | 主动展示全部已选项、依赖、成本、逐步交付物与验收平台。分别记录逐屏稿确认与已有执行授权。诊断建议不能覆盖指定项。引导写清触发、成功、退出和恢复。 |
| 6–8　生产合入 | 按[阶段编排](end-to-end-orchestration.md)先做代表件，实际回填验证后再批量生产。概念和正式素材分开生成。功能按已选 ID 读[运行契约](../../hosted-minigame-harvest/references/aha-feature-integration.md)，接入原生事件、奖励和语言。 |
| 9–11　复测交付 | 走原触发路径、免费第二轮、旧档恢复和所选活动的成功与异常路径。验证真实反馈与存档。用[实包检查](html-workbench.md#aha-完整包与验收证据检查)绑定最终 ZIP 的 SHA-256。获准发布时再核对[原测试地址](../../hosted-minigame-harvest/references/hosted-game-lifecycle.md#原测试链接覆盖与站点验收)。 |

## 整包与平台规范

按原包与最终完整包字节实核第 38 项。相对上限、平台限制和下列团队要求同时成立，语种和国家先对照项目官方模板。

| 项目 | 默认要求 |
|---|---|
| 包体与低端机 | AHA 先查[官方 SDK 禁改范围](../../sdk-replacement/references/aha-sdk-template.md#优化禁令)。[最终完整 ZIP](../../hosted-minigame-harvest/references/h5-package-runtime-optimization.md#aha-整包与低端机预算) **必须 ＜20 MB，建议 ＜10 MB**，按十进制字节。1 GB、2 GB RAM 真机分别验证离线冷启动到实际可操作 ≤7 秒。完整还原再优化，不删减玩法或靠联网补资源。 |
| 语言与界面 | 按[13 语基线](../../hosted-minigame-harvest/references/aha-platform-language.md#aha-13-语项目基线)核对词典、字体、方向、动态奖励和宿主语言变化。保留项目已有扩展语种。 |
| 联网和激励 | 必查[宿主能力与联网资格](../../hosted-minigame-harvest/references/aha-feature-integration.md#统一联网状态与离线降级)、[接口预检与联网激励](../../hosted-minigame-harvest/references/aha-feature-integration.md#aha-联网状态检测与联网激励对接)及[激励回执](../../sdk-replacement/references/ad-fallback-and-reward-lifecycle.md#aha-激励视频验收)。单机核心断网能完成首轮、结算、重试。按范围验证联网礼物、有效在线时长和视频分支，未接入能力明确记录。 |
| 双市场美术 | 目标覆盖巴基斯坦＋尼日利亚时在[方向选择](intake-and-direction.md#巴基斯坦与尼日利亚融合换皮)展示三组 PKNG 提案。其他市场按简报选择，不自动改动已确认方向或玩法识别色。 |

## 美术合入与实景验收

1. **找资源**。按[散件定位与复原](component-restoration.md)给全量资源做轻索引，记录实际替换件的用途、母版、版本及未覆盖原因。高风险或不确定的散件先用原版复原。
2. **守住几何与视觉**。按[四类资产](pipeline.md)核对原尺寸、名称、图集页和帧。要求锁轮廓时从原件内部重画。仅契约要求时锁 alpha，先对齐主体再查边缘。柔光和加色特效保留原配色与透明度，旋转件看转轴。检查真实格式，留意伪装后缀的 WebP。
3. **对照选定稿**。保持玩法功能色可辨，按目标验明暗、层级和[背景结构](background-reference-workflow.md)。按实际相接顺序看完整画面。选定稿有接缝或裁切时局部修复，临时占位显式标注。设计改变只使相关证据失效。
4. **实景复测**。并列原版、批准目标与同状态实景。每轮 UI 改动在回复中附真实候选截图或短录屏及入口。按[H5 UI](../../ui-feature-pipeline/references/h5-ui-feature.md)验首个可见帧、稳定帧、同语义控件、触摸热区和窄屏。逐项走已知入口，检查画面与逻辑停摆。区分自然解锁、受控场景、浏览器和设备证据。

## 快速索引

| 遇到的问题 | 直接打开 |
|---|---|
| 引擎不明、需解包、通用图集或真机取证 | [总集按引擎和任务分流](../../../SKILL.md#任务意图快速分发ai-先查这张表)。H5 用实际运行证据，不套用 Godot 重导命令。 |
| 3D 模型、三视图、材质、天空、UV 串色 | [低模与合入](3d-reskin-production.md) · [外观复核](component-restoration.md)。仅造模用 Three.js 时，仍在实际运行引擎验证功能、碰撞和多姿势。 |
| 已确认运行引擎 | [Three.js](../../threejs-development/SKILL.md) · [PixiJS](../../pixijs-development/SKILL.md) · [Construct 2](../../construct2-development/SKILL.md) · [PlayCanvas](../../playcanvas-development/SKILL.md) |
| 有网时长、分网数据、高 DPI 坐标 | [统计口径](../../hosted-minigame-harvest/references/aha-cross-genre-benchmark.md#aha-有网时长与分网统计) · [画布坐标](../../hosted-minigame-harvest/references/iteration-editor-and-delegation.md) |
| 活动、联网、排行榜、广告 | [玩法和运营索引](../../hosted-minigame-harvest/SKILL.md#功能与运营) · [接口、性能、发布](../../hosted-minigame-harvest/SKILL.md#接口性能与交付) |
| 太花、看不清、拖不动、卡死 | [定位指标](complaint-to-metric.md) · [输入与运行诊断](runtime-diagnosis.md) |
| 修复无效、重复返工 | [上游缺陷](upstream-defect-patterns.md) · [常见误区](wrong-approaches.md) |
| 搭工作台、查工具 | [渲染器](../scripts/render_workbench.py) · [模板](../assets/workbench.html) · [工具说明](tooling.md) · [迭代记录](landing-log.md) |

遵循[执行协议](../../../references/execution-protocol.md)和[适用范围](../../../references/scope-map.md)中的 `GENERALIZED_PATTERN`，按当前项目重新确认技术条件。
