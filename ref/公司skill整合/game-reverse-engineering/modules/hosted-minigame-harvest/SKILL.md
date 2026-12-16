---
name: hosted-minigame-harvest
description: Use when 用户要采集宿主小游戏原包及物料，或对现成 AHA/H5 游戏做原版还原、自动化玩法优化、游戏时长与激励设计、持续迭代、留存/联网权益/商业化优化、每日礼物/挑战/周赛/成就、新功能选型、运营配置、关卡编辑、平台语言同步与 QA；也适用于 H5 包体、AHA 点击至可操作、低内存优化、上线交付及批量出库。
metadata:
  version: "2.0.0"
  updated: "2026-12-14"
  created: "2026-10-20"
  author: bai-lian
  tags: [reverse-engineering, host-app-embedded, minigame, h5game, zipgame, storefront, api-contract, bulk-harvest, asset-catalog, adb, root, md5-verify, index-page, h5-restoration, lifecycle, live-ops, package-optimization, loading, low-memory, iteration-editor, delegation, ad-integration, combimons, bubble, retention, feature-planning, daily-challenge, feature-runtime, host-language, release-lifecycle]
  triggers: [小游戏包体, 拉取包体, 即点即玩, 内嵌小游戏, 宿主小游戏, 游戏商店拉取, 批量拉游戏, 小游戏素材, icon hotgame banner, 游戏介绍页, 索引页, 宿主H5还原, 小游戏全流程, 自然截图, 持续迭代, aha games, net.bat.store, watertube, zip game, 重置立项, 竞品调研, 优化方向报告, 关卡参考竞品, 传音用户画像, H5包体优化, 加载优化, 低内存手机, 关卡编辑器, 跨会话解码, 技能沉淀, 广告接入, combimons sdk, bubble广告, 激励广告, 插屏广告, banner刷新, AHA长线迭代, 次留率, 联网率, 每日礼物, 每日挑战, 周赛, 功能选型, 运营配置, 原生玩法复用, AHA平台语言, X-Language, 宿主语言同步, AHA点击至可操作, 正式发包, 线上部署, AHA 自动化玩法优化, 首局, 断网复网, 游戏时长, 有效时长, 激励视频, 结算续玩]
---

# 宿主小游戏采集与全生命周期

## 执行卡（先用这张卡，再读正文）

**我管什么**：宿主小游戏从**采集、拆解、原版运行到后续迭代的路由与交付闭环**。批量采集仍是本模块的专门执行流程；引擎识别、各引擎解包、玩法和 H5 美术由对应模块负责，不把采集产物当成玩法分析。完整任务读 [端到端生命周期](references/hosted-game-lifecycle.md)；已有包的 H5 原码路线读 [原版还原与持续迭代](references/hosted-h5-restoration.md)。

**AHA 玩法、运营与换皮**　从 [AHA 统一研发流程](../h5-canvas-reskin/SKILL.md#aha-统一研发流程)恢复研发范围。功能阶段使用[同一次试玩与选型](references/aha-feature-planning.md#玩法与运营统一选型)，再按已选 ID 读[运行契约](references/aha-feature-integration.md)和专项。由换皮流程转入时沿用已有工作台与计划。

**对标其他游戏的时长、次留、ARPU 或加载**：走 [跨品类数据对标与验收](references/aha-cross-genre-benchmark.md)，先定可比口径并实走自己游戏，按首个反馈、续玩、回访、可选激励和真实加载依赖选择优先项；源样本数值见 [标杆证据](references/aha-live-ops-benchmark-evidence.md)。

**已指定活动或参考项目**　直接在当前计划补齐缺失事项，读 [活动立项与交付](references/aha-activity-reference-and-delivery.md)，先找参考项目实际版本、自然入口与操作结果，逐条映射到当前项目的规则、原生事件、界面和证据。排行榜、地区榜、个人排名或周赛直接加读 [排行榜设计与 QA](references/aha-leaderboard-design-and-qa.md)；按已选交互验证国旗、固定本人行、入榜同步、前三奖励、真实结算与滚动末行。

**宿主语言与正式交付分流**：平台多语言/默认英文/已有手选冲突读 [宿主语言契约](references/aha-platform-language.md)，不重复全量美术；官方 SDK 模板获取、建档和正式发包分别按 [生命周期](references/hosted-game-lifecycle.md) 联动 `aha-game-release`，只在对应明确授权与真实工具可用时执行。

**AHA 联网接口、活动资格与离线降级**：读 [统一联网状态与离线降级](references/aha-feature-integration.md#统一联网状态与离线降级)，用一个入口提供设备、业务与广告三类状态，按活动正式资格处理。先验离线可结算和重赛，再验复网后资格恢复及奖励防重。

**运营层已翻译、Unity 画布仍显示英文或弹窗卡顿**：先按 [Unity WebGL 画布文字覆盖](references/aha-platform-language.md) 分辨引擎文字、H5 词表和设置/剧情的渲染归属，拿到一个可开关的原生弹窗实证后扩大范围；出现动画或文字覆盖层卡顿时联动 [H5 UI 性能](../ui-feature-pipeline/references/h5-ui-feature.md)，用已验基线复现、定位和对照复测。

包体、加载或低内存优化读 [H5 包体与运行优化](references/h5-package-runtime-optimization.md)：先保护当前有效修改并区分成本，再按引用证据裁剪、按目标平台复测；无需重复采集或套用 Cocos 构建。

**范围边界**：Cocos/Unity/Construct/Phaser 等依实际指纹路由；`gameplay-logic-reverse` 的 Cocos 专属方法不能原样套到其他引擎。

确认实际 H5 引擎身份后，仅为对应技术阶段联动 `modules/threejs-development/SKILL.md`、`modules/pixijs-development/SKILL.md`（按真实 Planck/Odie）、`modules/construct2-development/SKILL.md`、`modules/playcanvas-development/SKILL.md`。资产生产工具与游戏运行引擎分别记录；仅 Three.js 造模不意味着游戏改用 Three.js。公共运营、广告、语言与发布仍用本模块已有专项，不重复选型或采集。

**第一步做什么**：先确认用户目标、交付路径、已有输入及授权。**已取得包体**或已有解包时先核验身份、版本、哈希、只读基线与引擎，不重复采集；从 [端到端生命周期](references/hosted-game-lifecycle.md) 的阶段 0/2 进入。缺包且需要采集时才执行采集 S0：确认宿主归属、下载解压/流式形态和包体落点，再按现有采集链路操作。

**做完怎么算完成**：完整任务按 [端到端生命周期](references/hosted-game-lifecycle.md) 各阶段和用户要求收口，区分静态、浏览器、模拟宿主及真实设备/SDK 证据。以下六条是**仅对采集阶段**的门禁（缺任一条按 `BLOCKED` / `NEEDS_CONTEXT` 报），不能反向套给用户已提供包体的任务：

- [ ] 按任务范围确认可用来源、目标身份/版本与形态；只有需要设备缓存或宿主验收时才要求对应设备证据
- [ ] 每个请求的包体已落盘、格式/完整性核查；来源提供官方散列时逐个比对，未提供时记录本地 SHA-256 并标明无法证明与上游一致
- [ ] 对本任务请求的素材按 magic bytes 核验真实格式及后缀；未请求的素材记 N/A
- [ ] 若请求索引页，引用的本地资源均存在且页面无乱码；未请求记 N/A
- [ ] 按目标范围记录清单，含可获得的身份、来源、散列和状态；仅在要求素材编目时提供对应清单，缺失字段如实标注
- [ ] 交付附未知清单（见 `references/unknowns-ledger-template.md`），写明未打通的接口与未覆盖的目标

**红线（不可违反）**

- **采集阶段区分 UI 运行与实际包体获取**：AHA 来源案例中点搜索结果只进流式 WebView、不落缓存；当前宿主先核验是否实际下载。接口或缓存可取时核验来源与散列；自然 UI 操作仍用于后续玩法取证。
- **不许用文件名当 MD5**：仅在可信来源明确提供对应版本的校验值时比对；没有来源校验值时只报告本地身份哈希，不声称与上游一致。
- **不许按 URL 后缀判图片格式**：必须读 magic bytes 定真实格式再决定后缀。
- **采集请求要节流**：按当前服务限制控制速率、观察并退避；AHA 来源案例用间隔 ≥1.2s，非其他接口通用阈值。
- **核对批量端点实际返回条数**：AHA 来源案例 `offline-home` 单次最多返回 20 条，曾采用 6 条/批；当前端点的上限与批量大小须重新验证，避免静默漏项。
- **不碰账号态与支付**：只用匿名可见的目录/详情接口；不提交登录态、不触发下单/支付路径。
- **不把案例字面值当通用**：域名、路径、字段名、gameId、磁贴尺寸一律重新取证（`DO_NOT_COPY_LITERAL_VALUES`）。

**卡住时按顺序读**：

- 全链路如何从现有包进入、按引擎衔接 → [hosted-game-lifecycle.md](references/hosted-game-lifecycle.md)
- H5 原码自然运行、路线验证、关卡/广告/埋点/美术迭代与交接 → [hosted-h5-restoration.md](references/hosted-h5-restoration.md)
- 迭代中建立关卡可视化编辑器、按用户授权委派 DSH 解码、阶段性将可复用经验写回技能 → [iteration-editor-and-delegation.md](references/iteration-editor-and-delegation.md)
- 提升次留、联网、时长、IAA、每日/周赛等功能选型、运营配置 HTML → [aha-feature-planning.md](references/aha-feature-planning.md) 与 [候选目录](references/aha-feature-catalog.json)
- 选定活动、独立挑战、原生玩法/领奖、存档隔离、跨期、网络及功能 QA → [aha-feature-integration.md](references/aha-feature-integration.md)
- 道具或现金到账反馈、去重、动效触发和 HUD 落点 → [业务到账](references/aha-feature-integration.md#到账反馈与业务结算) · [UI 动效](../ui-feature-pipeline/references/h5-ui-feature.md#获得道具与货币的到账反馈)
- 参考项目映射、每日活动与经营目标、逐项交付 → [aha-activity-reference-and-delivery.md](references/aha-activity-reference-and-delivery.md)
- 周赛/地区榜、本人行/前三装饰与奖励、结算刷新 → [aha-leaderboard-design-and-qa.md](references/aha-leaderboard-design-and-qa.md)
- AHA 默认语言/平台切换、X-Language、手选优先级与安全动态同步 → [aha-platform-language.md](references/aha-platform-language.md)
- 新增 H5 UI、入口、状态、原生动效和多语言 → [H5 新功能 UI](../ui-feature-pipeline/references/h5-ui-feature.md)；广告频控、预加载、收益与策略 → [AHA 商业化策略](../sdk-replacement/references/aha-commercialization-policy.md)
- 重置立项要做平台/用户画像/竞品调研与分析报告（md + 带竞品图 HTML），或找可参考关卡的同玩法竞品 → [reboot-market-analysis.md](references/reboot-market-analysis.md)

- 包体减小却加载不快、动态资源能否删、图片/图集取舍、低 RAM 测量、触屏与异步就绪验证 → [h5-package-runtime-optimization.md](references/h5-package-runtime-optimization.md)
- 用户提供匹配 CombiMons SDK 模板或要求参照其 iframe 广告接入 → [combimons-host-sdk-template.md](references/combimons-host-sdk-template.md)；样本 API/参数须重新核验，模拟不等于真实广告
- 用户要求参考 Bubble 项目的 Banner、激励或插屏 → [bubble-ad-integration-audit.md](references/bubble-ad-integration-audit.md)；区分原生桥、模拟成功和真实宿主回调
- 不知道接口有哪些端点 → [store-api-contract.md](references/store-api-contract.md) `1「静态挖端点」
- 端点通了但报参数错 → 同文件 `2「错误码驱动的参数爆破」
- 拿到直链但不确定包体/素材对不对 → [harvest-pipeline-and-gates.md](references/harvest-pipeline-and-gates.md)
- 脚本跑不通（中文乱码 / 报 `无法绑定参数"Id"` / 图片打不开）→ [powershell-harvest-pitfalls.md](references/powershell-harvest-pitfalls.md)
- 要判断"本地缓存版 vs 接口最新版" → 本文件「包体版本关系」

全局五步循环与六条铁律见 `references/execution-protocol.md`。

范围：`GENERAL_DEFAULT`（方法） + `CASE_ONLY_AHA`（AHA Games 实测字面值，见 [store-api-contract.md](references/store-api-contract.md) 附录）。

---

## 1. 适用形态判定

宿主 App 内嵌小游戏有三种形态，**先判形态再选路线**：

| 形态 | 判据 | 包体在哪 | 拉取路线 |
|---|---|---|---|
| **A. 下载解压型（zip 包体）** | `files/h5GameCache/`、`files/*Pool/`、MMKV 有 `local_zip_game_manager` / `statistics_zip_game`；缓存目录里每个游戏有 `gameInfo`（含 `pkgs[].uri`） | 宿主 data 目录 + CDN zip | **优先走接口**（见 `2）；接口不通再从 `gameInfo` 收集直链 |
| **B. WebView 流式型** | 当前观察为点播运行，未发现独立下载包 | 已观察到 WebView 资源与入口；是否有其他下发路径未定 | 记录观察范围，继续按可用来源核查；尚未取得独立包时如实记 `NEEDS_CONTEXT` |
| **C. 动态包 + dex 型** | 宿主下发 `*_dynamic.zip` → 内含 `*.apk` → `classes.dex`（Kotlin/Java，非 JS） | 宿主 `files/` + `cache/` | 走 `engine-identification` 的宿主内嵌章节 + jadx；**不是本模块的 zip 包体路线** |

> 形态 A 的关键证据：缓存目录里存在 `gameInfo` 一类的**每游戏元数据文件**，它通常已经写明 `gameId / 包体直链 / md5 / resourceId`。**先读它，再去挖接口** —— 它能直接给出 CDN 直链模板。

## 2. 两条拉取路线

**路线 1（首选）：商店接口直取**
匿名可用的目录/搜索/详情接口通常同时返回**元数据 + 包体直链**。一次请求即可拿到 `bundles[].url/.md5/.size`，不必进游戏、不必点 UI。优点：可枚举"未玩过"的游戏、可批量、与设备状态无关。

**路线 2（兜底）：设备缓存反查**
接口不可用时，遍历宿主 data 目录里的 `gameInfo`（`find <cache> -name gameInfo -exec cat {} \;`）收集 `gameId → 直链` 映射。缺点：只能拿到该设备已缓存的目标，版本代表缓存时取到的包；与当前接口版本的新旧关系需核验。

两条路线的字段含义与契约还原方法见 [store-api-contract.md](references/store-api-contract.md)。

## 3. 端到端阶段（S0–S5）

每一步的通过判据与门禁详见 [harvest-pipeline-and-gates.md](references/harvest-pipeline-and-gates.md)。

| 阶段 | 动作 | 通过判据 |
|---|---|---|
| **S0 目标确认** | 确认目标、请求范围、可用来源和版本；需要设备缓存时再检查设备权限 | 可定位目标和来源，未知形态单列；接口直取不要求设备/root |
| **S1 落点测绘（按需）** | 需要缓存取包或判断已玩状态时查相关落点与账本 | 在权限范围内记录路径与覆盖；接口或用户给定包无需强制设备取证 |
| **S2 契约发现（按需）** | 根据来源和目标查证端点与必要参数 | 已知 ID 仅需足以取目标的接口；需要搜索/枚举才要求发现端点 |
| **S3 发现集** | 关键字搜索 / 推荐流 / 分类 / ID 枚举，汇总目标 gameId 集合 | 目标集合有 ID 或可解析出 ID；"未玩过"有判据 |
| **S4 拉取** | 逐目标取请求范围内的包体、素材和文案；散列可用时比对 | 对适用项执行 G1–G3，来源无散列时保留身份哈希并标明无法上游对比 |
| **S5 编目交付** | 按需求生成清单、索引页、校验报告和未知清单 | 对请求项执行 G4–G6；未请求的素材/索引记 N/A |

**推荐输入优先级**：用户直接给 `gameId` > 给名称（需解析，有同名歧义风险）> 给分类/关键词（需枚举）。**拿到 ID 就不要用名称搜索**。

## 4. 关键判断

**"未玩过"的定义**：`gameId` 既不在宿主的包体缓存里（无对应 `gameInfo` / 缓存目录），也没有游玩账本记录（如 `game_statistics_kv` 的 `game.opened_<id>`、`game.loaded_<resourceId>`）。两个来源都要查，只查一个会漏。

**包体版本关系（容易搞错）**：
- 接口可能返回当前发布包，设备缓存对应设备下载时的包；以版本、元数据和实际哈希取证，不能未经核验断定哪个更新。
- 同一 gameId 在两处的哈希可能不同；差异要登记，不能直接视为损坏或忽略。
- 用户指定的原包/目标版本是基线，不因接口有新版本就替换；需要当前发布版时可与缓存版另作对照。

**素材字段分工**（不同端点给的字段不同，要拼）：

| 素材 | 通常来源 | 字段 |
|---|---|---|
| icon | 详情 / 批量接口 | `iconPictureLink` |
| **hotgame** | **批量接口（offline-home 类）** | `hotGameImageLink` |
| banner | 详情 / 轻量详情 | `banner` |
| theme | 详情 | `themePictureLink` |
| preview（动图） | 详情 | `imageLink` |
| 文案 | 详情 | `description`（一句话）/ `introduction`（详情）/ `tags` / `source`（开发商） |

> AHA 来源案例的 hotgame 在批量接口取得；仅在用户请求该素材且当前接口证据表明需要时查询对应端点。不要把案例端点或字段当成所有宿主的必经条件。

## 5. 交付物形态

```
<Root>\
  index.html              索引页（搜索 + 分类筛选，本地图片，无外链）
  manifest.csv/json        原包体清单（id/名称/直链/md5/大小/状态）
  art_manifest.csv         素材 + 文案清单（含开发商/评分/分类/标签）
  <gameId>_<安全名>\
     <安全名>.zip           原包体（未解压、未修改）
     gameInfo.json          该包元数据
     art\ icon.* hotgame.* banner.* theme.* preview.*
```

索引页每张卡片应含：**文件夹名**（原文要求，便于和磁盘对账）、icon、banner/hotgame/theme/preview、名称 + gameId、分类/评分/包体大小、开发商、`description` + `introduction`、标签、原包体文件名 + MD5 + 在线入口。

## 6. 本模块文件

| 文件 | 内容 |
|---|---|
| [hosted-game-lifecycle.md](references/hosted-game-lifecycle.md) | 采集、拆解、原版自然运行、路线决策、持续迭代到验收的端到端分阶段路由 |
| [hosted-h5-restoration.md](references/hosted-h5-restoration.md) | 现有 H5 包的原码开发、关卡/埋点/宿主接口、美术替换及证据交接；含 Construct 2 案例边界 |
| [aha-feature-planning.md](references/aha-feature-planning.md) · [aha-feature-catalog.json](references/aha-feature-catalog.json) | 统一诊断玩法与运营，优先复用，按同一份规则核对资格、选择、活动和激励实际使用 |
| [aha-live-ops-benchmark-evidence.md](references/aha-live-ops-benchmark-evidence.md) | 需要对照标杆时读：样本证据与逆向代理指标边界、可迁移与明确不采用做法 |
| [aha-cross-genre-benchmark.md](references/aha-cross-genre-benchmark.md) | 八个对标维度、各品类玩法替换、真实加载顺序拆解、按实际操作和现有报表验收 |
| [aha-feature-integration.md](references/aha-feature-integration.md) | 功能契约、实际引擎 owner、挑战及奖励原生复用、独立存档、跨期与网络、组合功能 QA |
| [aha-activity-reference-and-delivery.md](references/aha-activity-reference-and-delivery.md) · [aha-leaderboard-design-and-qa.md](references/aha-leaderboard-design-and-qa.md) | 将参考版本的实际交互、状态和依赖落实到活动卡；排行榜逐项验收入口、结算更新、列表滚动、本人行和领取 |
| [aha-platform-language.md](references/aha-platform-language.md) | 真实宿主语言契约、支持语言映射、优先级与回退、运行中安全动态同步、SDK 初始化及分层实测 |
| [h5-package-runtime-optimization.md](references/h5-package-runtime-optimization.md) | 可迁移的当前版本保护、资源可达性、发布裁剪、加载对照、低内存与生命周期证据；项目数值不作通用预算 |
| [reboot-market-analysis.md](references/reboot-market-analysis.md) | 宿主小游戏重置立项：平台/用户画像/竞品调研分析流程、报告输出规范、踩坑纠错与关卡参考竞品筛选法 |
| [combimons-host-sdk-template.md](references/combimons-host-sdk-template.md) | CombiMons 模板父页面/iframe 广告契约、适配、风险与分层验收；仅匹配模板时使用 |
| [bubble-ad-integration-audit.md](references/bubble-ad-integration-audit.md) | Bubble 广告接入与刷新静态证据、原生桥限制和迁移验收 |
| [store-api-contract.md](references/store-api-contract.md) | 端点静态挖掘法、错误码驱动的参数爆破、AHA 实测完整契约（`CASE_ONLY_AHA`） |
| [harvest-pipeline-and-gates.md](references/harvest-pipeline-and-gates.md) | S0–S5 细则、素材字段分工、六道门禁 G1–G6 与校验脚本行为 |
| [powershell-harvest-pitfalls.md](references/powershell-harvest-pitfalls.md) | 实测六坑：UTF-8 BOM、单字母函数名被别名抢占、Latin-1 乱码、批量上限、混合图片格式、CSV 转义 |
| [harvest_store_pull.ps1](scripts/harvest_store_pull.ps1) | 通用拉取器（按 ID 或名称，含 MD5 校验与分批复用） |
| [harvest_build_catalog.ps1](scripts/harvest_build_catalog.ps1) | 通用索引页生成器（按 `artFiles` 解析真实后缀） |
| [harvest_validate.ps1](scripts/harvest_validate.ps1) | 门禁校验器（G1 包体 magic / G2 MD5 / G3 素材格式 / G4 引用完整 / G5 乱码），非零退即失败 |
| [landing-log.md](references/landing-log.md) | 落地记录（每次里程碑追加一行） |

## 7. 与相邻模块的衔接

- **上游**：`engine-identification` 的「宿主 App 内嵌功能」章节 —— 用来确认前台归属、区分形态 A/B/C。
- **下游（包体到手后）**：
  - 已有 H5 包做原版自然取证、持续迭代与路线评估 → [hosted-h5-restoration.md](references/hosted-h5-restoration.md)；H5 美术换皮 → `h5-canvas-reskin`，按实际授权区分纯美术与代码/UI 修改
  - 解包/解密/资源恢复 → `cocos-reverse-engineering`（`cc.config.json`、`HEK:`、`.jsc`）或 `unity-extract`
  - 玩法/算法/远程开关 → `gameplay-logic-reverse`
  - 美术换皮 → `skinning-pipeline`（本模块的 `<id>_<名>/art/` 是天然输入）
  - 竞品/策划对标 → 交付物可直接作为对标素材库
- **并行**：`vision-device-testing` 的设备采集边界（本模块只拉取公开目录资源，不采集账号态与隐私数据）。
