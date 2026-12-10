# 原型阶段报告：Merge Town 96676 · 续开发 v3（含按周重置）

## 1. 原版基线

- `prepare_project_environment`：`ready=true`，`development_ready=true`。
- 桌面 1280×800 与手机 390×844 均通过：Unity 的 data/framework/wasm 返回 200，游戏画布可见，无页面脚本错误。
- 唯一警告是外部广告 SDK `https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js`，报 `net::ERR_INTERNET_DISCONNECTED`。这是沙箱无外网造成的，不算未达标项，广告由用户在测试环境单独验证。
- 基线证据：`evidence/baseline-import-browser.json`、`baseline-import-desktop.png`、`baseline-import-mobile.png`。
- 一次手机 probe（`evidence/gameplay/801ab18d…`）停在原生 Chapter 1 剧情页，需要先点过剧情才会出现杯子入口。
- 原包没有 `package.json`，构建、测试、检查由 `validate_imported_project` 的隔离流程执行。

### 工程结构（已读）
| 层 | 文件 | 说明 |
|---|---|---|
| 外壳 | `index.html`、`sdk-load-guard.js` | iframe 加载 `game/index.html`。`index.html` 第 92 行用静态 `<script src="https://www.hippoobox.com/…adsdk_1.8.0.0.js">`，紧跟 `sdk-load-guard.js`。`window.onload` 与 `gameInit()` 依赖 `window.h5sdk`。 |
| Unity | `game/Build/*`、`game/index.html` | Unity WebGL 导出，不改。`game/index.html` 内联 `mountMergeTownActivities()` 依次加载 `activities.css`、`locale.js`、`daily-tasks.js`、`activities.js`。 |
| 运营层 | `game/live-ops/` | `activities.js`（1055 行）、`activities.css`、`locale.js`、`reward-save.js`、`weekly-festival.js`、`daily-tasks.js`、`renovation-catalog.js`、`overlay*.js`、`settings_language.*`。 |

## 2. 与需求描述不一致的事实（实施以实际代码为准）

1. 需求说周规则在 `reward-save.js` 的 `weekStart/weekId`。实际 `reward-save.js` 里没有这两个名字。
   - 周规则在 `weekly-festival.js`，导出 `MergeTownWeeklyFestival.weekStart(seconds)`。
   - 它返回该周周一 00:00 UTC 的 epoch 秒：`days=floor(s/86400); days-((days+3)%7)`。
   - 工程里没有 `weekId`。
   - `reward-save.js` 已经把 `MergeTownWeeklyFestival` 作为 `weeklyFactory` 引入。
   - 处理方式：沿用 `weekStart` 作为唯一周起点来源，在 `reward-save.js` 新增 `weekId(start)`，把周一起点换算成 ISO 周标识，例如 `2026-W34`。2026-08-17（周一）经核算为 ISO 2026-W34，与规则一致。不重复实现周判定。
2. 工程里没有「必须 AHA 宿主」的代码门槛。`giftNeedsHost` 与 `rankNeedsService` 只是词条。
   - `showGift()` 用 `navigator.onLine ? "giftNeedsHost" : "connectToClaim"`，所以在线时总显示「Open in the AHA app…」。
   - `showRank()` 没有联网判断，直接渲染榜单。
   - `activities.js` 里没有 `adEnergy/adGems/adUnavailable` 的调用，对应词条只在 `locale.js`。激励广告的实际入口在 Unity 内部（`merge_ops_ad_*` 全局计数仅用于飞行动画）。
   - 所谓「删除宿主硬门槛」，对应删除 `giftNeedsHost` 的使用和文案。`syncHostLanguage` 读取宿主语言的逻辑属于语言功能，保留。
3. 现有 `locale.js` 的 `rows` 中，`projectGoalHint`、`regionalChallenge` 的 en 列是 `"None"`，且没有任何调用。新增词条时不要借用这两行。
4. `locale.js` 的 `extra` 对象为 ar/bn/fr/hi/ur/sw/am/ha/id/fil/pt/zh 提供独立译文，`translate()` 优先取 `extra`。含 AHA 的 `rankNeedsService`、`giftNeedsHost` 在 `extra` 中也有，需要一并改写。`locales` 数组（13 项）和 `columns = {en:1,hi:2,ur:3}` 保持不动。
5. 「unavailable」一词也存在于现有词条：`unavailable`="Temporarily unavailable"、`adUnavailable`="Ad unavailable"，以及多语言对应项。要求是禁止出现该文案，所以在代码阶段改写这些英文值，key 保持不变。

## 3. 原功能保留清单（回归基线）

| # | 保留项 | 位置 | 验收方式 |
|---|---|---|---|
| K1 | 排行榜 v7：金银铜奖牌背景图、宝箱图（gem/gold/silver）、固定玩家行 `YOU`（`.ops-rank-pinned`）、每局刷新种子 `window.__opsRankSeed` | `showRank`，`activities.css` 197–286 行 | 浏览器打开榜单，核对 3 个奖牌和 3 个宝箱，固定行在滚动时不动，刷新页面后分数变化 |
| K2 | 金色按钮 `activity-gold-button.webp` 的 border-image | `[data-content] button` 样式 | 截图比对 |
| K3 | 呼吸动画：`ops-cup-breathe`（入口杯子）、`ops-claim-ready`（可领取按钮）、`ops-arrive` | `activities.css` | `getAnimations()` 或计算样式确认存在 |
| K4 | 响应头无关加载修复：`sdk-load-guard.js` 在 SDK 下载失败时注入降级 `h5sdk`，不发奖。`game/index.html` 的 `mt_retry` 重试，以及 `mountMergeTownActivities` 的单次重试 | 外壳、`game/index.html` | 无外网下页面不卡死，`window.h5sdk` 存在，`window.onload` 无异常 |
| K5 | 13 种语言：`locales` 数组、`columns` 映射、`extra` 各语言词条，RTL（ar/ur）方向 | `locale.js` | 逐语言 `translate()` 取遍所有 key，无抛错，locales 长度 13，`columns` 深度相等 |
| K6 | 奖牌与宝箱图片字节不变 | `assets/webp/rank-medal-1/2/3.webp`、`rank-chest-gem/gold/silver.webp` | 哈希与下表一致 |
| K7 | 每日任务、每日在线礼物（20 能量，仅展示）、专辑/明信片、食谱、回归礼物、周咖啡节（含上周）、原 `renovation` 回执 `mergeTownRenovationReceipt` | `activities.js`、`reward-save.js` | 各视图可打开，旧存档回执读取不变 |
| K8 | 存档桥：`readGame` 对 Unity 剥离所有 metadata 键，`writeGame` 回写，多标签冲突提示 | `reward-save.js` | 新键 `mergeTownCourtyardGoalReceipt` 必须加入 `storedMetadata`，Unity 读不到 |
| K9 | 原生建造页、庭院入口杯子的位置与显隐逻辑 | `ENTRY_LAYOUT`、`refreshEntryVisibility` | 不改 |
| K10 | `overlay.js`、`overlay_translations.js`、`settings_language.*` | — | 不改 |

### 受保护图片哈希（SHA256，原型阶段实测）
| 文件 | SHA256 |
|---|---|
| rank-medal-1.webp | 6def219857907ae6c834b175b46dff8a9e1e43d7ee8a77dd47040f93040060ac |
| rank-medal-2.webp | 2536c756e986e6d110220a169ccf1ed0771e316df6694fbc1551e0dac3fb9e95 |
| rank-medal-3.webp | 114678d2c37384ab14c43eb1dbd10c27714fa9a214f68533b4fbce9b13c82f2a |
| rank-chest-gem.webp | b7d9ee6c34e308c18824d0c690eb59f3046297470d4177e06ec40fc21eb9eba5 |
| rank-chest-gold.webp | bac94488195b982c6b8a44a72a7bd99663ef2eb74f441f7fcd5417e8dc83ad9d |
| rank-chest-silver.webp | bf9135893481f2fb6fc02a75c2f21d77a223a1cb40d18376d406ef34721c670a |
| activity-gold-button.webp | 26c6dc01e4c47b24f38b9cd35046adbc57a3498a3ac88d190e3c054bb3419320 |

工程里没有 `art-manifest.json`，美术阶段需新建并写入这些哈希。

## 4. 本次三项改动设计

### 4.1 本周庭院目标（独立于原生建造页）
- `showProjects` 现在渲染 5 个建筑格（房子、喷泉、座椅、围栏、花园）、金币价格 `projectCost` 和星级，与原生建造页重合。改为「本周庭院目标」，视图 id 与 `selectedProjectZone` 沿用。
- 3 个阶段，进度 `min(本周升级数,3)/3`，用进度条加数字展示。
- 阶段 n 的状态（locked / available / claimed）：
  - claimed：`claimed >= n`。
  - available：本周进度 ≥ n 且尚未领取。
  - locked：其余。
  - 领取必须按阶段顺序，不能跳阶段。
- 奖励是活动自有的限定装饰，不发体力、不调用 `energyGrant`。装饰以 `decoration` 字段记录，只存在于活动层，Unity 不消费。图标复用现有 `project-*.webp`、`weekly-trophy.webp`，本迭代不新增美术。
- 保留 zone 标签（`projectRegion` 页签）和各项目 `stage/total`（`data-project-stage`），去掉金币价格（`projectCost`、`data-project-cost`）。
- 「本周升级数」取存档 `Building` 容器里所有建筑 `UpgradeStep` 之和（跨区域累计）。计数口径与已有 `buildingSteps()` 和 `stage/total` 显示一致。
- 首页入口 `courtyardProjects` 的红点：改为有可领取阶段时显示，代替原来的 `area.complete && !area.claimed`。原 `awardRenovation` 与 `mergeTownRenovationReceipt` 保留（K7），但不再在本视图渲染。

### 4.2 按自然周重置
- 周起点：`MergeTownWeeklyFestival.weekStart(Math.floor(now()/1000))`，周一 00:00 UTC。周标识为 `weekId`，格式 `YYYY-Www`，由周一起点推算该周周四所在的 ISO 年和周序号。
- 回执键 `mergeTownCourtyardGoalReceipt`，结构 `{version:2, week, baseline, decoration, claimed}`。
  - `week`：回执所属周的标识。
  - `baseline`：该周起点时的累计升级数。
  - `decoration`：已发放的限定装饰标识列表。
  - `claimed`：已领取阶段数，0 到 3。
- 本周进度 = `max(0, 当前累计升级数 − baseline)`。
- 跨周：当前 weekId 晚于回执 week 时，本周进度归 0，状态回到未领取。新回执在下一次写存档时用当前累计数作 baseline。
- 回执写入走 `reward-save.js` 的 `writeGame`，与既有回执一样加入 `storedMetadata`，`readGame` 对 Unity 剥离。
- 面板开着时每秒检查：`calendarKey()` 在 `view==="projects"` 时加入 weekId，挂在现有 `refreshCalendar`（1 秒间隔）上，周变化即重绘。
- 旧回执（无 `week` 字段，或 `version` 不是 2）视为更早的周，不报错。
- 设备时间回拨：回执 week 晚于当前 week 时，按回执所在周处理。保持已领取状态，不重置，也不重复发放，不用低周标识覆盖回执。
- 无存档接口（没有 `rewardBridge` 或存档不可读）时降级为 0/3，三阶段全部 locked。
- 领取同时校验 `canWrite`（多标签冲突检测）并写入后读回确认。领取失败时不改变 UI 状态。

### 4.3 联网活动统一审计
- 新增 `game/live-ops/online-service.js`，提供 `window.MergeTownOnline`。
  - 判定顺序：`navigator.onLine === false` 返回 `offline`。在线时做一次同源轻量探测，探测目标用同源相对路径（例如 `live-ops/online-service.js` 的 HEAD 或 `no-store` GET），超时约 4 秒。
    - 成功返回 `online`。
    - 失败或超时返回 `service-missing`。
  - 结果缓存 60 秒。监听 `online/offline` 事件，立即使缓存失效。
  - 接口：同步 `status()` 读缓存，异步 `check({force})`，`subscribe(fn)`。
- 在 `game/index.html` 的 `mountMergeTownActivities` 里于 `activities.js` 前加载。这是 `game/index.html` 的唯一必要改动，已在 K4 之外单独记录。
- rank、gift、album、ad 共用同一判定：
  - 离线：显示 `offline` 词条「Offline」。
  - 在线但服务缺失：显示中性词条 `featurePreparing`（「Feature coming soon」），不用 unavailable 一词。
  - 在线且服务可用：保持现有行为。
- 删除「必须 AHA 宿主」的门槛：`showGift` 不再使用 `giftNeedsHost`。
- 词条只改 `locale.js`：
  - 新增 `featurePreparing`，在 `rows` 追加一行，`columns` 不变。
  - 改写 `rankNeedsService`、`giftNeedsHost`、`unavailable`、`adUnavailable` 的 en 值，`extra` 中各语言的同名值同步改写。这四个 key 保留，避免外部引用抛 RangeError。
  - 不得出现 `not connected`、`unavailable`、`Open in the AHA app`，也不得出现 bot、virtual、mock、fake、demo 等人机或虚拟数据措辞。
- 榜单虚拟对手继续使用游戏内角色名（Ayesha、Tunde、Sana…），不加任何「虚拟」标注。榜单内容和样式不动（K1）。

### 4.4 根壳 SDK 改动（方案 A，已获批准）
- `index.html` 第 92 行删除静态 `<script src="https://…adsdk_1.8.0.0.js">`。
- 由 `sdk-load-guard.js` 在运行时用 `document.write('<script src="https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js"><\/script>')` 插入同一 URL。使用 `document.write` 保持阻塞时序，后面的内联脚本才能拿到 `window.h5sdk.init`。
- 原有 capture 阶段 `error` 监听保留。加载失败时仍走降级 `h5sdk`，不发奖。
- `sdk-load-guard.js` 必须在 `index.html` 里同步加载并紧跟在 `window.onload` 脚本之前，不加 `async/defer`。

## 5. 验收标准

### 5.1 构建、测试、检查
- `validate_imported_project` 的 build、test、check 实际退出码均为 0。
- 最终网页构建在 `.game-agent/build`，不改原输出目录。
- 构建校验不再报外部 `<script src>`（静态扫描 `index.html` 无 `hippoobox`）。

### 5.2 庭院目标
- A1：新建存档下 0/3，3 个阶段全 locked，页面无 `projectCost` 金币价格。
- A2：累计升级数增加后，进度按 `min(n,3)/3` 变化，对应阶段 available。
- A3：领取阶段 → claimed，刷新页面后保持。`mergeTownCourtyardGoalReceipt` 存在于 localStorage 存档 JSON 中，Unity 侧 `readGame` 读不到该键。
- A4：领取不改变体力，不调用 `merge_ops_grant_daily_energy`。
- A5：同周内继续升级，进度累计，已领取阶段不重复领取。
- A6：通过注入 `now()`，模拟跨到下周：进度归 0、状态回到 locked/未领取，回执 week 更新为新周。
- A7：面板开着时跨周，1 秒内自动重绘。
- A8：旧回执（无 week）读成更早周，不抛错。
- A9：时间回拨到上周，已领取状态保持，不能重复领取。
- A10：存档接口不可用时显示 0/3 且全部锁定。
- A11：zone 页签和各项目 `stage/total` 仍存在。

### 5.3 联网
- B1：断网（`context.setOffline(true)`）时，gift、rank、album、ad 相关入口显示「Offline」。
- B2：在线但同源探测失败（用路由拦截），显示「功能准备中」中性文案。
- B3：恢复在线后，缓存失效并立即恢复，60 秒内重复调用只发一次探测。
- B4：13 种语言取遍所有 key，没有 `not connected`、`unavailable`、`Open in the AHA app`，也没有人机、虚拟措辞。
- B5：`locales.length === 13`，`columns` 仍为 `{en:1,hi:2,ur:3}`。

### 5.4 回归
- K1 到 K10 全部通过。受保护 7 个文件哈希与第 3 节一致。
- 桌面（1280×800）与手机（390×844）两个视口都要用真实浏览器覆盖，截图写入 `evidence/`，结果写入 `evidence/import-browser.json`。
- 控制台无新增错误。外部广告 SDK 的网络失败单列为沙箱限制。

## 6. 风险与限制
- 广告投放与奖励无法在沙箱验证（无外网），由用户在测试环境单独验证。本迭代只保证 SDK 加载失败时降级不发奖，以及 `document.write` 的时序。
- 激励广告入口在 Unity 内部，活动层没有可审计的广告调用点。本次以「共用判定模块 + 词条」覆盖活动层，Unity 内的广告提示文字属于内嵌资源，不在可编辑范围，在报告中说明。
- 手机视口需要先点过原生剧情页才能出现活动入口。测试脚本需要写入存档或模拟点击。
- 本阶段没有修改任何源码、素材或测试。
