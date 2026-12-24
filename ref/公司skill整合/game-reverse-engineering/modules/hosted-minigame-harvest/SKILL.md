---
name: hosted-minigame-harvest
description: Use when 采集或还原宿主小游戏，定位 AHA/H5 的玩法、运营活动、排行榜、广告激励、联网、时长、多语言、性能、发布和测试站版本问题。
metadata:
  version: "2.5.2"
  updated: "2026-12-21"
  created: "2026-10-20"
  author: bai-lian
  tags: [reverse-engineering, host-app-embedded, minigame, h5game, zipgame, storefront, api-contract, bulk-harvest, asset-catalog, adb, root, md5-verify, index-page, h5-restoration, lifecycle, live-ops, package-optimization, loading, low-memory, iteration-editor, delegation, ad-integration, combimons, bubble, retention, feature-planning, daily-challenge, feature-runtime, host-language, release-lifecycle]
  triggers: [手指引导, 新手教学, 长期游玩引导, 有网时长, 分网人均, 小游戏包体, 拉取包体, 即点即玩, 内嵌小游戏, 宿主小游戏, 游戏商店拉取, 批量拉游戏, 小游戏素材, icon hotgame banner, 游戏介绍页, 索引页, 宿主H5还原, 小游戏全流程, 自然截图, 持续迭代, aha games, net.bat.store, watertube, zip game, 重置立项, 竞品调研, 优化方向报告, 关卡参考竞品, 传音用户画像, H5包体优化, 加载优化, 低内存手机, 关卡编辑器, 跨会话解码, 技能沉淀, 广告接入, combimons sdk, bubble广告, 激励广告, 插屏广告, banner刷新, AHA长线迭代, 次留率, 联网率, 每日礼物, 每日挑战, 周赛, 功能选型, 运营配置, 原生玩法复用, AHA平台语言, X-Language, 宿主语言同步, AHA点击至可操作, 正式发包, 线上部署, AHA 自动化玩法优化, 首局, 断网复网, 游戏时长, 有效时长, 激励视频, 结算续玩]
---

# 宿主小游戏采集、还原与运营

## 执行卡

AHA 新作、换皮和续作先按[固定流程](../h5-canvas-reskin/references/aha-stages.md#开工)立 47 项台账，再查下表。已有入口和目录推荐均不能替代验收。广告实接先核第 34 项。

**我管什么**　核实宿主小游戏来源，采集指定包体与素材，衔接原版运行、AHA 功能和交付。只做换皮时直接进入[统一研发流程](../h5-canvas-reskin/SKILL.md#aha-统一研发流程)。

**第一步做什么**　先看用户已有输入和授权，按当前阶段继续。

| 手上有什么 | 从哪里开始 |
|---|---|
| 宿主、名称、gameId，缺包 | [采集流程](#采集流程)。先核对身份，同名有歧义时不替换目标。 |
| 包体、已解包工程或现成测试链接 | 核对版本、来源、散列与只读基线。走[原版运行与还原](references/hosted-h5-restoration.md)，跳过重复采集。 |
| 已经能玩，要优化玩法或活动 | 复用原工作台、授权和进度，按[功能与运营](#功能与运营)找缺口。 |
| 桥接、广告、语言、加载或版本问题 | 只查[对应接口、性能与交付](#接口性能与交付)，从最小可复现路径开始。 |

**做完怎么算完成**　按[生命周期](references/hosted-game-lifecycle.md)验用户指定阶段。包已落盘、浏览器能玩、模拟回执、实际宿主与真机分别记录。列清版本、复测路径和[未知项](../../references/unknowns-ledger-template.md)。

**红线**　只处理授权来源和范围。公开目录采集限匿名可见内容，不碰账号和支付。先保留当前修改和指定基线。未经相应授权不操作真实广告、建档和发布。

## 功能与运营

| 问题 | 读哪份 | 核对结果 |
|---|---|---|
| 从何处提升时长、次留或激励 | [一次试玩与选型](references/aha-feature-planning.md#玩法与运营统一选型) · [功能目录](references/aha-feature-catalog.json) | 已指定功能直接映射，其余先看最早中断点。保持原批准，复测到下一次有效操作 |
| 有网时长、联网率、ARPU、加载 | [跨品类与分网口径](references/aha-cross-genre-benchmark.md) · [有网时长开发](references/aha-feature-planning.md#提高有网时长的开发步骤) | 逐事件核对网络状态、分母和广告时间，区分业务成效与实玩证据 |
| 新手手势、闲置、跨局目标 | [玩家引导](../h5-canvas-reskin/references/player-guidance.md) · [道具与闲置](references/iteration-editor-and-delegation.md#引导道具与闲置保底的联动) | 成功推进、跳过续接、回访恢复 |
| 已指定活动、每日挑战、参照项目 | [活动映射](references/aha-activity-reference-and-delivery.md) · [运行契约](references/aha-feature-integration.md) | 核对参考版本与自然入口。查原生事件、存档隔离、跨期、防重复领奖 |
| 排行榜、地区榜、周赛 | [榜单设计与 QA](references/aha-leaderboard-design-and-qa.md) | 查两次真实结算、国旗、本人固定行、滚动末行、前三奖励与重进 |
| 道具到账、货币飞入、新 UI | [业务结算](references/aha-feature-integration.md#到账反馈与业务结算) · [HUD 动效](../ui-feature-pipeline/references/h5-ui-feature.md#获得道具与货币的到账反馈) | 按真实到账事件播放，验证取消、重复回调、窄屏和动效降级 |
| 关卡编辑、画布坐标、交接 | [编辑与委派](references/iteration-editor-and-delegation.md) | 核实真实配置、回写结果及授权 |
| 重置立项、市场与竞品 | [市场调研](references/reboot-market-analysis.md) · [历史样本](references/aha-live-ops-benchmark-evidence.md) | 记录可比范围，不套用旧样本数值 |

## 接口、性能与交付

AHA 整包按[基础交付规范](../h5-canvas-reskin/SKILL.md#aha-基础交付规范)核查。只处理单项问题时按下表定位。

| 现象或任务 | 先查 | 复测 |
|---|---|---|
| 13 语、X-Language、画布仍显示英文 | [宿主语言与 Unity WebGL](references/aha-platform-language.md) | 区分引擎与 H5 文字层。先验一个原生弹窗，再查语言切换、英文回退、RTL 与旧档 |
| 断网、资格异常、联网激励 | [三个网络状态](references/aha-feature-integration.md#统一联网状态与离线降级) · [接口预检](references/aha-feature-integration.md#aha-联网状态检测与联网激励对接) | 设备、业务、广告分开判定。离线能结算和重赛，复网恢复资格且不重发 |
| 接口适配与自检 | [适配器](scripts/aha_host_adapter.mjs) · [本地测试](scripts/test_aha_host_adapter.mjs) | 核对目标 SDK 版本及回调，另验实际宿主 |
| 广告位置、频控、Banner、复活 | [官方模板必验](../sdk-replacement/references/aha-sdk-template.md) · [策略](../sdk-replacement/references/aha-commercialization-policy.md) · [回调与回退](../sdk-replacement/references/ad-fallback-and-reward-lifecycle.md) | 自然触发，检查成功、失败、无回调、暂停恢复与免费路径 |
| 指定宿主接入案例 | [CombiMons 模板](references/combimons-host-sdk-template.md) · [Bubble 接入](references/bubble-ad-integration-audit.md) | 仅对匹配版本核对调用、接收方和实际结果 |
| 弹窗卡顿、冷启动慢、低内存 | [UI 性能](../ui-feature-pipeline/references/h5-ui-feature.md) · [包体与运行优化](references/h5-package-runtime-optimization.md) | AHA 先读[优化禁令](../sdk-replacement/references/aha-sdk-template.md#优化禁令)。先对齐磁盘、Git 和实际构建，分开记录下载、解包、宿主点击到可操作及内存。同条件比较冷首开、再开、最大帧间隔和可操作时间，按真实引用验证裁剪 |
| 工厂接入、工单、运行、取包 | [游戏工厂 MCP](../game-factory-mcp/SKILL.md) | 先查现有工单、实际副本与证据，收件后核版本和哈希 |
| SDK 模板、建档、MCP Git、部署 | [原链接对版与验收](references/hosted-game-lifecycle.md#原测试链接覆盖与站点验收) | 各阶段分别授权，确认仓库、ZIP、tag、已有任务，再按可用工具联动 `aha-game-release`。核对远端、原测试地址、新旧缓存，再实玩。提审与上线另证 |

## 采集流程

1. **定目标与形态**。按[宿主识别](../engine-identification/SKILL.md)区分下载包、流式 WebView 和动态包。打开页面只能证明访问过。已有 gameId 直接按 ID 核实，搜索或分类请求才枚举。
2. **定位来源**。按[来源与字段契约](references/store-api-contract.md)优先用公开目录信息，需核实设备版本时再查已授权缓存。辨别“未玩过”要同时核查缓存和游玩记录，缺一项标未知。接口包与缓存包分别记录版本、时间和散列。
3. **按需求执行 [S0–S5 与 G1–G6](references/harvest-pipeline-and-gates.md)**。核对批量返回数量，按服务限制节流和退避。包体保持原样，有上游校验值则比对，否则只记录本地 SHA-256。图片按真实文件头定格式。索引页须能离线打开，目录名、清单、素材与文案对账，未请求项标 N/A。
4. **移交开发**。按[真实引擎选模块](../../SKILL.md#先识别再选引擎)，区分造模工具和运行引擎。只在适用项目走 Cocos 工程处理。

[拉取器](scripts/harvest_store_pull.ps1) · [编目](scripts/harvest_build_catalog.ps1) · [校验](scripts/harvest_validate.ps1) · [PowerShell 排错](references/powershell-harvest-pitfalls.md) · [迭代记录](references/landing-log.md)

按[执行协议](../../references/execution-protocol.md)工作。通用方法属 `GENERAL_DEFAULT`，`CASE_ONLY_AHA` 的字段、批次、地址与版本须在当前项目复核。
