# 原型阶段记录（Merge Town · 已有工程迭代）

## 1. 原版基线
- `prepare_project_environment` 结果：`ready=true`、`development_ready=true`，桌面 1280×800 与手机 390×844 均通过，游戏画布可见，无运行错误。
- 唯一告警：外部广告 SDK `https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js` 在沙箱内 `net::ERR_INTERNET_DISCONNECTED`。这是沙箱无外网造成的，不属于工程缺陷。`sdk-load-guard.js` 已提供降级，加载失败时 `adBreak` 返回 `breakStatus: unavailable`，不发奖励。
- 证据文件：`evidence/baseline-import-browser.json`、`baseline-import-desktop.png`、`baseline-import-mobile.png`。
- 构建指纹 `build_sha256=7c9ec8197412623916ad14635a225dd6fce9ee15f104bb940aa9d3623872a714`，共 83 个文件。
- 工程没有 `package.json`、`tests/`、`scripts/`。构建方式是直接托管静态文件，没有编译步骤。代码阶段需要新增回归测试，不能留空。

## 2. 工程结构（已读源码）
- 外层 `index.html` 以 iframe 加载 `game/index.html`，并负责 h5sdk 广告桥。`reward` 和 `next` 消息经 `MIAD` / `MIAD_NEXT` 回调。
- `game/index.html` 是 Unity WebGL 加载页。它内嵌 `mountMergeTownActivities()`，Unity 初始化完成后按顺序加载 `activities.css`、`locale.js`、`daily-tasks.js`，再加载 `activities.js`。其他脚本是 `renovation-catalog.js`、`weekly-festival.js`、`reward-save.js`、`settings_language.js`、`overlay_translations.js`、`overlay.js`。
- 活动层：`game/live-ops/activities.js` 约 1055 行，单个 IIFE。视图表为 `views = {home, rank, flags, gift, projects, album, postcard, recipes, returnGift, festival}`。
- 存档：localStorage 键 `build_20260817_140310_save`。`activities.js` 的 `save()` 解析 `Zone`、`Building` 容器，输出 `state = {unlocked, upgrades}`。`upgrades` 是当前 zone 内各 building 的 `max(0, UpgradeStep-1)` 之和。`UpgradeStep` 在 `reward-save.js` 中被限制为 0 到 3。目标显示值用 `min(upgrades,3)` 封顶。
- 奖励存档：`reward-save.js` 的 `mergeTownSaveBridge`。能量发放通过 `transactEnergy`，回执写入存档 JSON 的 marker 字段（`mergeTownRenovationReceipt` 等），`renovation` 回执是按 zone 序号设置的位掩码。
- 新增的限定装饰奖励没有对应的 Unity 原生字段，所以只能作为 live-ops 自有回执保存。代码阶段新增独立 marker，复用 `canWrite` / 冲突检测，不改动原有 marker 语义。

## 3. 本次要改的行为

### 3.1 庭院项目独立化（`showProjects`，activities.js 约 631–675 行）
现状：活动里的「庭院项目」用 `rewardBridge.projects()` 的 zone 数据渲染 5 张卡（house/fountain/patioSet/fence/garden）。每张卡显示金币价格 `projectCost` 和 `stage/total`，与原生建造页重合。奖励是 `renovationReward`（能量），以 zone 为单位。

目标：
- 增加「本周庭院目标」区块，共 3 个庭院阶段。进度取存档 `upgrades`，显示 `min(upgrades,3)/3`，并带 `<progress>` 进度条。
- 增加活动自己的独立奖励：限定装饰（不是能量）。含三态：未达成（locked）、可领取（available）、已领取（claimed）。领取状态持久化，刷新后保持。
- 保留各 zone 标签（`ops-project-regions`）和每个项目的 `stage/total` 进度。
- 不再显示金币价格。从 UI 中去掉 `projectCost` 渲染。词条键可以保留，以免 columns 映射变动。
- 首页 `hubTile` 的红点逻辑（`pendingActivityKeys` 里的 `courtyardProjects`）要改为同时认新奖励的「可领取」。原有 `renovation` 能量奖励的行为要保留或并入，不能静默丢失。

决策：「活动自己的限定装饰」没有 Unity 内的实体。奖励以活动面板内的装饰图标加回执记录呈现，并复用已有的 `project-*.webp` / `weekly-trophy.webp` 素材，不新增美术（`production_plan.art` 要求不改美术）。

### 3.2 联网活动统一审计（rank / gift / album / ad）
现状：
- `showGift` 用 `navigator.onLine ? "giftNeedsHost" : "connectToClaim"`。`giftNeedsHost` 写着「Open in the AHA app…」，这是硬门槛文案。
- `rankNeedsService` 的英文词条是 "Leaderboard service is not connected yet"，hi/ur/ar/bn/fr/sw/am/ha/id/fil/pt/zh 词条也写着「在 AHA 应用中开启」之类。
- `unavailable`、`adUnavailable` 是「Temporarily unavailable」「Ad unavailable」等，命中禁用词 unavailable。
- `showRank` 当前完全不判断联网，直接展示榜单。`showAlbum` 不判断联网。广告走外层 h5sdk，活动层没有可用性判定。
- `syncHostLanguage`、`readAhaLanguage` 读取 `window.parent.a_bridge` 做语言同步。这是语言同步，不是可用性门槛，保留。

目标：
- 新增 `game/live-ops/online-service.js`。它导出统一的 `MergeTownOnlineService`，提供 `check()`、`status(kind)` 等方法，覆盖 rank / gift / album / ad。
- 判定：`navigator.onLine === false` → `offline`。在线时对同源做一次轻量探测（HEAD/GET 一个已存在的同源小文件，如 `live-ops/locale.js`，带 `cache: "no-store"`），成功为 `ready`，失败为 `preparing`。结果缓存 60 秒，并发请求共享同一个 promise。`online` / `offline` 事件会使缓存失效。
- 文案：离线时显示 `offline` 类提示。在线但服务缺失时显示中性文案「功能准备中」（新词条 `featurePreparing`）。
- 在 `game/index.html` 增加该脚本的加载，顺序在 `activities.js` 之前。`mountMergeTownActivities` 里 `load()` 是 Promise.all，需要把新文件加进去，并且加载失败时不能阻塞活动层。
- 删除「必须 AHA 宿主」的硬门槛：`giftNeedsHost` / `rankNeedsService` 不再被引用，词条改成中性文案。
- 禁用词扫描范围：`locale.js` 内的 `rows` 和 `extra`，以及 `overlay_translations.js`。目标是不出现 `not connected`、`unavailable`、`Open in the AHA app`，以及它们在各语言里的 AHA 提示。
- 禁止暴露人机或虚拟数据：不能出现「bot」「fake」「dummy」「virtual」「模拟」之类词。虚拟对手继续使用游戏内角色名（Ayesha、Tunde 等）。
- `showRank` 在离线或服务不可用时显示中性提示，保留 v7 榜单结构。

约束：`columns = {en:1, hi:2, ur:3}` 与 `locales` 数组 13 项（en, fr, ar, hi, ur, bn, sw, am, ha, id, fil, pt, zh）保持不变。包里没有 i18n TSV，词条只在 `locale.js` 改，其中 `extra` 是单行大对象，编辑要精确匹配。

## 4. 必须保留的原功能清单
| 编号 | 功能 | 校验方式 |
|---|---|---|
| K1 | 榜单 v7：前三名金银铜奖牌与宝箱（`rank-medal-1/2/3.webp`、`rank-chest-gem/gold/silver.webp`） | 打开 rank 视图，前三行带 `ops-rank-top1/2/3` 和 `.ops-rank-chest` |
| K2 | 固定玩家行 YOU（`ops-rank-pinned`，在 dialog 上而非滚动内容中，名次 12） | 滚动榜单时该行始终可见 |
| K3 | 每局刷新（`window.__opsRankSeed` 每次页面加载随机，面板打开期间稳定） | 重新加载后分数不同，面板内不变 |
| K4 | 国旗选择（`flags` 视图、`countryKey` 持久化、`ops-rank-flagbtn`） | 选旗、确认后写入 localStorage |
| K5 | 金色按钮与呼吸动画（`activity-gold-button.webp`、`ops-daily-entry-cue`、`data-reward-ready`） | CSS 与动画声明不变 |
| K6 | 13 语言（`locales`、`columns`、`extra`、`overlay_translations.js`、`settings_language.js`） | 逐语言切换，词条键数不减少 |
| K7 | 响应头无关加载修复（`sdk-load-guard.js`、`_headers` / `.htaccess`、`mt_retry` 加载重试、`load()` 重试一次） | 文件哈希不变；在无 SDK 环境下游戏照常加载 |
| K8 | 每日任务、每日能量领取、回归礼物、相册、食谱、周活动 | 对应视图渲染且领取事务不变 |
| K9 | 存档格式与键名（`build_20260817_140310_save`） | 不新增破坏性字段，不改原 marker |
| K10 | Unity 画布、奖励飞行动画、渲染降级、WebGL 丢失恢复弹窗 | `game/index.html` 内相关脚本不改 |
| K11 | 美术资源：`live-ops/assets/**`、`logo.png`、背景与 Logo | 美术阶段清单中哈希不变 |
| K12 | 外层 `index.html` 的 h5sdk 初始化与广告桥 | 文件不改 |

## 5. 验收标准

### 5.1 庭院项目
- A1：存档 `upgrades=0/1/2/3/5` 时，目标区块分别显示 `0/3`、`1/3`、`2/3`、`3/3`、`3/3`（封顶），进度条 value 与之相同。
- A2：`upgrades<3` 时奖励为未达成，按钮禁用。`upgrades>=3` 且未领取时为可领取。领取后变为已领取，刷新后保持，不能重复领取。
- A3：页面中不再出现 `data-project-cost` 和「coins / 金币」价格文案。
- A4：多 zone 时标签保留，切换 zone 后各项目 `stage/total` 正确。
- A5：首页「庭院项目」红点在可领取时出现，领取后消失。
- A6：奖励不发能量，能量余额与 `rewardAmount` 回执不受影响。

### 5.2 联网审计
- B1：`navigator.onLine=false` 时，rank / gift / album / ad 全部显示离线提示。
- B2：在线且探测成功时，功能正常展示，不出现「准备中」。
- B3：在线但探测失败（模拟同源 404/网络错误）时，显示中性文案「功能准备中」（13 语言均有）。
- B4：60 秒内重复打开面板只发起 1 次探测。超过 60 秒或收到 `online`/`offline` 事件后重新探测。
- B5：在 `locale.js` 全部 13 个语言和 `overlay_translations.js` 中搜索 `not connected`、`unavailable`、`Open in the AHA`、`AHA app` 的各语言写法，结果为 0。
- B6：不存在把「宿主是否为 AHA」当作可用性条件的代码路径（`a_bridge` 只允许出现在语言同步里）。
- B7：榜单中不出现人机或虚拟数据字样，对手仍是游戏内角色名。
- B8：`locales.length===13`、`columns` 深度等于 `{en:1,hi:2,ur:3}`，通过测试断言。

### 5.3 回归与交付
- C1：`validate_imported_project` 的 build / test / check 退出码均为 0，源码改动后重跑。
- C2：桌面（1280×800）和手机（390×844）真实浏览器中，打开活动面板，覆盖 home、projects（三态）、rank、gift、album，截图写入 `evidence/`，结果写入 `evidence/import-browser.json`，控制台无新增错误。
- C3：`get_project_changes` 显示未改动的文件有：`index.html`、`sdk-load-guard.js`、`_headers`、`.htaccess`、`game/Build/**`、`game/live-ops/assets/**`、`overlay.js`。预期被修改的文件有：`game/index.html`（仅加载新脚本）、`activities.js`、`activities.css`、`locale.js`，`reward-save.js` 视实现需要修改。新增文件有：`online-service.js`、`tests/**`、`scripts/**`。

## 6. 风险与待代码阶段处理
- R1：Unity 画布内的原生文字由 `overlay_translations.js` 覆盖。本次未发现该文件含禁用词，代码阶段仍要用脚本全文扫描。
- R2：`settings_language.js` 中的 `host` 词条含「AHA app language」。这是语言同步的说明文字，不是可用性提示，也不在禁用词清单内。本次保留，在报告中说明，由用户决定是否也要改。
- R3：限定装饰需要持久化的回执字段。`reward-save.js` 的 `canWrite` / `knownReceipts` 机制严格比较回执，新增字段必须同时兼容这套比较，避免触发 `saveConflict`。
- R4：沙箱无外网，同源探测只能验证同源路径。广告投放与奖励的宿主内验证必须在最终报告中单列为「未在宿主内验证」。
- R5：`locale.js` 的 `extra` 位于单行大对象内，替换词条要用精确字符串。改后用测试逐语言校验键集合与原来一致（只允许新增新键）。

## 7. 范围外（本轮不做）
不迁移引擎，不改 Unity 包，不改美术资源，不新增 i18n TSV，不改变榜单分数算法，不改外层广告桥。
