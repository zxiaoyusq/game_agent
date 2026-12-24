---
name: game-reverse-engineering
description: Use when 使用游戏工厂 MCP（game_agent）一键接入、配置升级、派工、监督或取件，或需要识别游戏引擎、逆向取证、资源提取、还原迁移、游戏换皮、玩法二开或发布验收。按任务分流 AHA/H5、Cocos、Unity、Godot、WebGL、3D 资产、Spine、SDK、运营与设备验证。
metadata:
  version: "14.3.0"
  updated: "2026-12-22"
  base_version: "8.5.0"
  distribution: "portable-local-merge"
  author: bai-lian
  tags: [reverse-engineering, game-engine, engine-detection, cocos, cocos-creator, unity, il2cpp, assetripper, jsc, xxtea, hek, spine, dragonbones, asset-extract, reskin, skinning, sprite-atlas, replace, rollback, diff, verify, qa, android, adb, screenshot, ocr, logcat, visual-regression, content-mapping, story-audit, level-editor, trait, gameplay, prefab, bake, wysiwyg, ui-bake, competitive-analysis, sdk, sdk-replacement, vendor-isolation, offline-seed, secondary-development, godot, godot-rebuild, godot-migration, migration, hub, external-skill-router, landing-log, game-dev, cocos-mcp, funplay, editor-automation, mcp-channel, transsion, hisavana, athena, ahapush, palm, host-app-embedded, kuikly, ergo, filament, gltf-preview, model-viewer, phaser, phaser3, phaser4, html5, web-game, phaser-mcp, game-agent, hosted-minigame-harvest, minigame, storefront, bulk-harvest, asset-catalog, index-page, zip-game, h5game, cocos-project-standards, project-standards, project-architecture, code-conventions, project-scaffold, luban, naming-conventions, resource-contract, live-ops, retention, feature-planning, daily-challenge, feature-runtime, monetization, host-language, startup-latency, release-lifecycle, ui-first-frame, threejs, pixijs, planck, odie, construct2, playcanvas, glb-authoring, poki, portal-harvest, content-host, package-size, engine-manifest]
  triggers: [逐屏换皮对照, 还原效果图, 换皮实机截图, 游戏工厂MCP, 游戏工厂MCP一键接入, game_agent, 工厂派工, 工厂断连, 工厂取件, 手指引导, 新手教学, 长期游玩引导, 有网时长, 分网人均, 游戏逆向, 识别引擎, 反编译 cocos, 解包 cocos, 解密 jsc, xxtea, HEK, 重建 cocos 工程, unity il2cpp, assetripper, 提取游戏资源, 换皮, 图集重建, skin_map, 回滚, 差异报告, .fire 场景修复, dragonbones 转 spine, db2spine, 真机视觉回归, 截图验收, ocr, logcat, 关卡图片配文, 图片配文错位, 剧情错配, 内容映射, 关卡配置表, 关卡编辑器, 广告隔离, athena, hisavana, blockmaster, block blast, trait, 玩法算法, UI 烘焙, prefab 固化, 烘焙, WYSIWYG, 编辑器看不到新界面, 美术无法编辑, 对标分析, 竞品拆解, 功能移植, SDK 修改, 二开, SDK 替换, 完全替换 SDK, 完全切断联网, 断网离线内置, 断网版, 原厂隔离, 原厂联网隔离, 换成自己的 SDK, 自定义 SDK 接入, 游戏构建, 出包, godot, godot 重建, 还原 godot 工程, unity 转 godot, 迁移到 godot, godot 二开, 做游戏, 游戏立项, 游戏策划, GDD, 游戏工作室, 美术管线, 游戏代码评审, 技能迭代, landing-log, flver, ba2, forge, EZST, 提取3D模型, 辐射4, 黑魂3, 尼尔, 命运2, DMC5, cocos MCP, funplay, AI 操控 cocos, MCP 通道, MCP 实时驱动编辑器, 无人值守 Cocos 开发, 宿主内嵌, QQ宠物, 社交App内置, Kuikly, Ergo引擎, Filament, gltf 预览, 3D模型预览, model-viewer, phaser, phaser 3, phaser 4, phaser迁移, html5游戏, web游戏, phaser mcp, 美术差异复核, 差异报告回写, 运行态复测, 小游戏包体, 拉取包体, 内嵌小游戏, 即点即玩, 批量拉游戏, 小游戏素材, 游戏介绍页, 索引页, aha games, 宿主小游戏, 工程规范, 代码规范, 接口规范, 分层规范, 目录规范, 命名规范, 配置规范, 数据规范, 资源规范, 预制体规范, 新工程, 工程架构, 工程评审, 规范沉淀, 框架引用规范, AHA长线迭代, 次留率, 联网率, 每日礼物, 每日挑战, 周赛, 运营配置, 功能选型, 原生领奖动画, 广告频控, AHA平台语言, 宿主语言同步, X-Language, 首次插屏, 广告无回调, AHA点击至可操作, AHA发包, SDK模板, 线上部署, UI首帧重叠, 改完UI截图, Three.js, PixiJS, Planck.js, Odie, Construct 2, PlayCanvas, GLB 模型, 3D H5开发, Poki取包, 门户站取包, 原包获取, 包体评估, 内容宿主, 游玩页链接, AHA 玩法优化, 首局, 游戏时长, 自愿激励]
---

# 游戏研发、逆向与二开

先按[执行协议](references/execution-protocol.md)只读定位，选一张执行卡，凭首份证据按需深入。续作接上次进度。反引号路径相对总集根目录，链接相对所在文档。

## AHA 开工与验收速查

AHA 开发和续作先读[换皮执行卡](modules/h5-canvas-reskin/SKILL.md#执行卡)和[分阶段索引](modules/h5-canvas-reskin/references/aha-stages.md#开工)，按 v1.4 全量对账后再用下表定位技术专项。只读复盘不写项目。发布技能仅用于授权接入和发布。

| 要解决的问题 | 先查 | 验到哪里 |
|---|---|---|
| 缺原包、按 ID 拉游戏、旧版对照 | [宿主采集与还原](modules/hosted-minigame-harvest/SKILL.md) · [Poki 门户](modules/h5-canvas-reskin/references/poki-source-harvest.md) | 身份、版本、散列和自然入口 |
| 逐屏原图、GPT 稿、实机还原、换皮汇报 | [同一 HTML 全程对照](modules/h5-canvas-reskin/references/visual-comparison.md) | 从原版取样建行。逐屏批稿、合入、实机复拍，返修至无未解决差异 |
| 风格未定、换皮、3D 模型 | [方向选择](modules/h5-canvas-reskin/references/intake-and-direction.md) · [HTML 工作台](modules/h5-canvas-reskin/references/html-workbench.md) · [3D 生产](modules/h5-canvas-reskin/references/3d-reskin-production.md) | 目标获选，代表屏或代表模型在实际引擎可用 |
| 手指引导、新手教学、长期游玩 | [玩家引导](modules/h5-canvas-reskin/references/player-guidance.md) | 错误恢复、成功撤手、第二轮与重进 |
| 玩法、运营活动、激励、排行榜 | [开放目标先选型](modules/hosted-minigame-harvest/references/aha-feature-planning.md#玩法与运营统一选型) · [已选活动](modules/hosted-minigame-harvest/references/aha-activity-reference-and-delivery.md) · [榜单](modules/hosted-minigame-harvest/references/aha-leaderboard-design-and-qa.md) | 免费续玩、真实进度、奖励使用 |
| 有网时长、次留、ARPU 对标 | [分网口径](modules/hosted-minigame-harvest/references/aha-cross-genre-benchmark.md#aha-有网时长与分网统计) · [续玩优化](modules/hosted-minigame-harvest/references/aha-feature-planning.md#提高有网时长的开发步骤) | 核对事件分母，实玩到下一次操作，单列广告和等待 |
| UI 卡顿、到账反馈、画布未翻译 | [界面与动效](modules/ui-feature-pipeline/references/h5-ui-feature.md) · [平台语言](modules/hosted-minigame-harvest/references/aha-platform-language.md) | 查实际渲染层、原生弹窗、窄屏、切换与恢复 |
| 13 语、联网、广告、启动慢、低端机 | [优化禁令：严禁改官方 SDK 及参数](modules/sdk-replacement/references/aha-sdk-template.md#优化禁令) · [基础交付规范](modules/h5-canvas-reskin/SKILL.md#aha-基础交付规范) · [联网](modules/hosted-minigame-harvest/references/aha-feature-integration.md#统一联网状态与离线降级) · [广告](modules/sdk-replacement/references/aha-commercialization-policy.md) · [性能](modules/hosted-minigame-harvest/references/h5-package-runtime-optimization.md) | 实测语言切换、离线主线、复网与目标设备 |
| 游戏工厂接入、派工、进度、恢复、交付包 | [游戏工厂 MCP](modules/game-factory-mcp/SKILL.md) | 未接入先查 Windows 一键配置，已连接先查指南和能力。断线查原工单 |
| AHA MCP 发包、测试站旧版、缓存升级 | [原测试链接覆盖与验收](modules/hosted-minigame-harvest/references/hosted-game-lifecycle.md#原测试链接覆盖与站点验收) | 在原地址核实构建，再测新档与旧缓存升级。不同步判覆盖失败 |

## 任务意图快速分发（AI 先查这张表）

### 先识别，再选引擎

| 任务与入口 | 第一步与完成判据 |
|---|---|
| [未知引擎、Phaser、宿主内嵌](modules/engine-identification/SKILL.md) | 取运行指纹和版本，核对前台归属，参见[QQ 宠物与 Filament 案例](references/host-app-embedded-qqpet-case.md)。Phaser 3/4 迁移与云构建查[外部工具](references/external-game-skills.md) |
| [Three.js、GLB、双摇杆](modules/threejs-development/SKILL.md) | 区分造模工具与运行引擎，在目标引擎验证输入、功能或模型 |
| [PixiJS、Planck、Odie](modules/pixijs-development/SKILL.md) | 对齐显示层、物理与模型实际使用方，验证生命周期 |
| [Construct 2、C2 事件表](modules/construct2-development/SKILL.md) | 区分编辑源与导出包，复现关卡构建和原生状态提交 |
| [PlayCanvas、pc.Entity](modules/playcanvas-development/SKILL.md) | 核实实体、资源槽及碰撞，先验代表模型的真实动作 |
| [Unity、IL2CPP、AB、TextAsset](modules/unity-extract/SKILL.md) | 识别版本并保留原始字节，核对提取物、引用和预览 |
| [Godot 迁移与工程重建](modules/godot-migration-port/SKILL.md) | 确认可编辑范围，按[原生还原要求](modules/godot-migration-port/references/native-restoration-gates.md)验证场景、动作和交互 |

### Cocos 工程与运行验证

| 任务与入口 | 第一步与完成判据 |
|---|---|
| [解包、JSC、JSB 与重打包](modules/cocos-reverse-engineering/SKILL.md) | 核实 Creator 版本及资源入口，验证实际加载 |
| [工程打不开、黑屏、.fire 引用](modules/cocos-creator-repair/SKILL.md) | 对照场景引用和缺失资源，回到原失败路径复测 |
| [工程规范、配置、代码评审](modules/cocos-project-standards/SKILL.md) | 先体检框架和骨架，逐项标注适用性。项目专属规范不外推 |
| [玩法算法、Trait、快照](modules/gameplay-logic-reverse/SKILL.md) | 找实际规则与状态提交点，用[运行观测重放](modules/gameplay-logic-reverse/references/observed-runtime-replay.md)核对结果 |
| [游戏工厂 MCP](modules/game-factory-mcp/SKILL.md) | game_agent 客户端接入与断连排查、上传、链接改版、独立副本、流水线、运行控制和取件 |
| [编辑器 MCP、无人值守、视觉差异](modules/cocos-mcp-channel/SKILL.md) | 核对服务与工程归属。编辑器异常按[启动与恢复](modules/cocos-mcp-channel/references/autonomous-startup.md)处理 |
| [Prefab 烘焙、编辑器不可见](modules/prefab-bake/SKILL.md) | 追到运行时创建点，重开工程检查可编辑性和运行差异 |
| [构建、APK、模拟器、剧情错配](modules/cocos-qa/SKILL.md) | 核对实际构建、运行映射及自然操作。图片配文分别验结构与语义 |

### 资源、玩法接口与交付

| 任务与入口 | 第一步与完成判据 |
|---|---|
| [通用换皮、图集、回滚](modules/skinning-pipeline/SKILL.md) | 冻结原件、制作清单，检查几何契约、差异与运行结果。成品 H5 走上方 AHA 流程 |
| [新增 UI、拆件、界面重组](modules/ui-feature-pipeline/SKILL.md) | 从功能和当前画面开始，对照同状态实景、动效和触摸热区 |
| [DragonBones 转 Spine](modules/dragonbones-spine-convert/SKILL.md) | 验证骨架、图集与真实播放。错色、遮挡、不播结合引擎 QA |
| [3D 资产、容器、高模审计](modules/3d-asset-extraction/SKILL.md) | 依据引擎和格式选工具，检查独立打开、贴图、面数及质量 |
| [SDK 替换、传音、原厂隔离](modules/sdk-replacement/SKILL.md) | 先核对业务调用者和免费路径。广告回调异常直查[奖励生命周期](modules/sdk-replacement/references/ad-fallback-and-reward-lifecycle.md)，自定义协议查[接口证据](modules/sdk-replacement/references/custom-protocol-evidence.md) |
| [真机、截图、OCR、Logcat](modules/vision-device-testing/SKILL.md) | 对准目标设备、包和页面，重现指定路径，保留可定位证据 |
| [解析全书、HTML 报告](modules/deliverable-book-template/SKILL.md) | 先组织章节和素材，验证离线入口及证据链接 |

**专项取证**　[原生代码与地址](references/native-code-evidence.md) · [运行时恢复](references/protected-runtime-recovery.md) · [版本差分](references/binary-version-diff.md)。更新版本重新验证对象与地址，静态候选只作线索。

**策划与外部技能**　立项、竞品、GDD、Godot 开发、Phaser、工作室协作、代码评审与美术生产按[外部技能注册表](references/external-game-skills.md)选用。AHA 美术按需联动 `ai-art-automation`、`azure-image2-generation` 和 `aha-store-materials`。建档、模板、发包按各自授权与可用工具调用 `aha-game-release`。

## 证据与范围

取证或二开前查[全局规则](references/global-rules.md)，采集前看[采集边界](modules/vision-device-testing/references/collection-boundaries.md)。跨阶段时查[完整流程](references/end-to-end-pipeline.md)。更改前备份。失败、未测及缺失条件写入[未知清单](references/unknowns-ledger-template.md)。

[Godot](modules/godot-migration-port/references/obligation-ledger-template.md)、[美术换皮](modules/skinning-pipeline/references/obligation-ledger-template.md)、[SDK 替换](modules/sdk-replacement/references/obligation-ledger-template.md)逐项核对责任方、证据类型、验证结果与路径。豁免须用户明确同意。

按[范围地图](references/scope-map.md)区分通用步骤 `GENERAL_DEFAULT`、须重新取证的经验 `GENERALIZED_PATTERN` 和同框架才适用的 `FRAMEWORK_BOUND_CFW`。案例仅限身份匹配或指定对照，如 `CASE_ONLY_JIGSAWCARD`。BlockMaster / Block Blast 恢复同时读[案例规则](references/blockmaster-case-rules.md)（`CASE_ONLY_BLOCKMASTER`）和玩法模块的生命周期回归。遵循 `DO_NOT_COPY_LITERAL_VALUES`，重新核对路径、标识、版本及阈值。

## 落地迭代协议（按实际效果持续更新）

- 只记录实际里程碑。在各模块的 `modules/<模块名>/references/landing-log.md` 追加日期、结果、偏差、回填和验证。超过 20 KB 时把较早条目整体移到同目录 `landing-log-archive-YYYYQn.md`，保留表头和最近记录。
- 真实项目暴露的缺口两周内回填到对应模块。行为变更升次版本，结构调整升主版本，同步[版本记录](references/CHANGELOG.md)。查旧来源见[分支历史](references/local-branch-history.md)和[合并记录](references/minimaxh3-absorption.md)。
- 新游戏开工按[外部技能更新检查](references/external-game-skills.md#每次游戏项目开始前的更新检查)确认依赖。旧独立入口按注册表映射至当前模块，保留外部技能自己的版本源。
- 本机维护源为 `D:\skills\game-reverse-engineering`。按[部署说明](README-部署说明.md)核实联接，独立副本先比较再合并，以 `scripts/validate_skill.ps1` 验证。外部发布和资料库同步需相应授权。
