# 原型阶段记录（Merge Town 迭代 · v1.0.9 基线）

## 1. 原版基线核验

- `prepare_project_environment`：ready=true，development_ready=true。桌面 1280×800、手机 390×844 均通过，控制台无错误，Unity 的 data/framework/wasm 加载 200，`gameSurface=true`。
- 唯一警告：外部广告 SDK `https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js` 报 `net::ERR_INTERNET_DISCONNECTED`。这是沙箱无外网所致，不是工程缺陷。`sdk-load-guard.js` 会补一个空的 `h5sdk` 垫片，adBreak 返回 `unavailable`，不发奖励。广告在宿主内的投放与奖励无法在沙箱验证，需在报告中单列。
- 手机实跑截图：加载后进入 “Chapter 1: Homecoming” 剧情页，游戏画布正常。
- 活动入口（奖杯按钮）在 `merge_home_visible` 为真且未被剧情、设置、建造、分区界面遮挡时才显示。无原生导出时，要存档里有任一建筑 `UpgradeStep>=2` 才解锁。
  - 测试阶段要么玩到首次修复，要么注入合法存档。
  - 注入的存档必须同时满足 Unity 的读取格式。这是已知风险，测试阶段要先验证 Unity 能否接受该存档。

## 2. 工程结构（实际阅读结果）

| 路径 | 作用 |
|---|---|
| `index.html`（外层） | iframe 载入 `game/index.html`，加载广告 SDK，转发 `reward`/`next` 消息到 `h5sdk.adBreak`。 |
| `sdk-load-guard.js` | 仅在 SDK 下载失败时启用的兜底，注释写明“连通性不阻断 SDK 与广告”。 |
| `game/index.html` | Unity 加载器，渲染恢复弹窗，按需挂载 `live-ops/*`，最后加载 `settings_language.js`、`overlay_translations.js`、`overlay.js`。 |
| `game/live-ops/activities.js` | 活动弹窗主逻辑，视图有 home、rank、flags、gift、projects、album、postcard、recipes、returnGift、festival。 |
| `game/live-ops/locale.js` | 词条表和 13 语言映射。`rows` 里是 en/hi/ur 三列，`columns={en:1,hi:2,ur:3}`，其余 10 种语言在 `extra` 对象里。 |
| `game/live-ops/reward-save.js` | 存档桥接，负责读取、回执标记与能量事务。回执标记写在存档信封里，对 Unity 隐藏。 |
| `game/live-ops/renovation-catalog.js` | 三个 zone 的建造价格表。 |
| `game/live-ops/overlay.js`、`overlay_translations.js` | 通过 WASM 读取 TMP 文本并翻译叠加，与活动逻辑无关。 |

注意：任务说明提到的“词条真源 i18n TSV”不在上传包中（全工程无 `*.tsv`）。词条只能直接改 `locale.js`，并保持列映射不变。报告里要如实写明。

## 3. 现状问题定位

### 3.1 庭院项目
`showProjects()`（activities.js 约 631–675 行）渲染 5 个建筑卡（house/fountain/patioSet/fence/garden），每张含 `stage/total` 和 `projectCost`（金币价格）。底部奖励 `renovationReward` 是原生建造完成后的能量奖励（回执 `renovation` 位图）。所以它与原生建造页重合。

### 3.2 联网判定分散且含宿主门槛
- `showGift()` 用 `navigator.onLine ? "giftNeedsHost" : "connectToClaim"`。在线时显示 “Open in the AHA app to claim your daily gift”，这就是“必须 AHA 宿主”的硬门槛，且命中禁用文案。
- `rankNeedsService` 在 en 列是 “Leaderboard service is not connected yet”（命中 not connected），在 hi/ur 与 10 种 extra 语言里都是 “在 AHA 应用中开启”。代码里目前没有视图使用这个键，但词条仍在。
- `unavailable` 词条（“Temporarily unavailable”）被 `collectEnergy` 当作失败提示，`adUnavailable`（“Ad unavailable”）在 13 种语言里存在。两者都命中“unavailable”禁用词。
- `online`/`offline` 事件只刷新 gift 和 rank 视图，没有统一判定，没有探测，没有缓存。
- album 视图没有联网判定。广告判定在外层 `index.html`/`sdk-load-guard.js`，与活动层无关。
- 榜单（`showRank`）由本地种子生成 10 个游戏角色名，加玩家固定行 YOU（第 12 名）。这些要原样保留。

## 4. 原功能保留清单（回归基线，不得回退）

1. 榜单 v7：前三名使用金/银/铜奖牌（`rank-medal-1/2/3.webp`）和宝箱（`rank-chest-gem/gold/silver.webp`）。美术文件不得改动，哈希需前后一致。
2. 固定玩家行 YOU：挂在 dialog 上而不是滚动内容里，第 12 名，国旗按钮可点。
3. 每局刷新：`window.__opsRankSeed` 每次页面加载随机，面板打开期间保持稳定。
4. 金色按钮（`activity-gold-button.webp`）和呼吸动画。
5. 13 种语言：`locales=[en,fr,ar,hi,ur,bn,sw,am,ha,id,fil,pt,zh]`，列映射 `{en:1,hi:2,ur:3}` 不变，`extra` 里 10 种语言词条不得丢失，RTL（ar/ur）方向保持。
6. “响应头无关加载修复”：`readAhaLanguage` 在无 `x-language` 时返回 unknown，宿主语言同步只在 AHA 下生效。不得因为去掉宿主门槛而误删该逻辑。
7. 每日任务、领取能量事务、图鉴（明信片与食谱）、回归礼物、周活动（festival）、旗帜选择、广告奖励飞行动画、存档冲突与重载提示。
8. 入口按钮位置换算（`ENTRY_LAYOUT`）、`settings_language.js`、`overlay.js` 的 TMP 翻译叠加。
9. Unity 数据包 `game/Build/*` 一字节不动，`game/index.html` 的加载与恢复逻辑不动。

## 5. 本次修改方案

### 5.1 庭院项目独立化（改动：activities.js、activities.css、locale.js、reward-save.js）
- `showProjects()` 重写为“本周庭院目标”：
  - 进度取 `save().upgrades`（当前 zone 所有建筑 `max(0,UpgradeStep-1)` 之和）。显示 `min(upgrades,3)/3`，加 `<progress max=3>` 进度条，并标明 3 个阶段。
  - 保留 zone 标签页（`projectRegion`）和各建筑项目的阶段进度（`stage/total`），仅去掉价格行（`projectCost`、`projectComplete` 不再用于此视图）。
  - 活动自己的独立奖励：与原生 `renovationReward` 分离。
- 奖励选型：限定装饰“庭院灯笼”，不用 20 能量。理由：原生能量发放钩子 `merge_ops_grant_daily_energy` 发放额度固定为 `amount=15`，并且回执校验 `amount===15`，不能发 20 能量。用装饰不会触碰 wasm 能量事务，也不会让原有 `renovation` 回执受影响。
  - 在 `reward-save.js` 新增回执标记 `mergeTownCourtyardGoalReceipt`，格式 `{version:1}`，加入 `storedMetadata`，读出时对 Unity 隐藏，写入时随存档信封保留。
  - 新增 API `courtyardGoal()` 与 `claimCourtyardGoal()`，只改本地回执，不走 `transactEnergy`。
  - 状态有三种：未达成（锁定，按钮禁用）、可领取（金色按钮）、已领取（显示“已领取”，按钮禁用，装饰图标点亮）。
  - 图标沿用现有素材（`weekly-trophy.webp` 或 `project-garden.webp`），不新增美术。
- 注意：这是一次性领取，进度不按周重置，因为需求指定进度取存档 `upgrades`。
- 入口红点：`pendingActivityKeys()` 里 `courtyardProjects` 判定改为“新目标可领取”。
- 新词条（13 语言全部提供）：`courtyardGoalTitle`、`courtyardGoalStage`、`courtyardGoalReward`、`courtyardGoalLocked`、`courtyardGoalClaimed` 等。

### 5.2 联网活动统一审计（改动：新增 `live-ops/online-service.js`，并改 activities.js、locale.js、index.html）
- 新模块 `MergeTownOnlineService`：`check(feature)` 返回 `{state: "ready" | "offline" | "preparing"}`。
  - 连通性：`navigator.onLine` 为假则 `offline`，不发探测。
  - 服务可用性：一次轻量探测（同源 `HEAD`，`cache:"no-store"`，带超时）。成功则 `ready`，失败则 `preparing`。
  - 结果缓存 60 秒，同一时刻只允许一次在途探测。`online`/`offline` 事件清缓存。
  - 适用 rank、gift、album、ad 四个功能，可通过可选配置覆盖每个功能的探测地址。
- 删除所有宿主门槛：`showGift` 不再依赖 `giftNeedsHost`。宿主语言同步仍保留，只管语言，不管可用性。
- 文案规则：
  - 离线：显示“离线/连接后领取”（现有 `offline`、`connectToClaim`）。
  - 在线但服务缺失：显示中性文案“功能准备中”（新键 `comingSoon`，13 语言）。
  - 删除或改写含 `not connected`、`unavailable`/`Unavailable`、`Open in the AHA app`、`AHA 应用` 的词条：`rankNeedsService`、`giftNeedsHost`、`unavailable`、`adUnavailable`，并检查 `extra` 里 10 种语言的同名键。键名如被代码引用，保留键名只换文案；未被引用的键删除。
  - 绝不显示 bot、虚拟、mock 类字样。虚拟对手继续使用游戏内角色名（Ayesha、Tunde 等）。
- 各功能接入：
  - rank：`showRank` 先 `check("rank")`。ready 时显示原榜单，offline 或 preparing 时只显示提示卡和返回按钮（YOU 行保留规则：仅在榜单可见时挂载）。
  - gift：`showGift` 按状态显示礼物卡，在线服务就绪时保持原礼物展示。
  - album：图鉴视图的联网区块（奖励领取）按同一判定。离线时仍可浏览本地已解锁的明信片，只对网络相关的提示使用统一文案。
  - ad：新增 `adAvailability()`，供广告入口和现有 `collectEnergy` 失败文案使用，失败统一落到中性文案。外层 `index.html` 的 `adBreak` 流程保持不变。
- 在线状态变化时，rank、gift、album 视图重绘；当前只重绘 gift 和 rank。

## 6. 验收标准

### 6.1 庭院项目
1. `upgrades=0/1/2/3/5` 分别显示 0/3、1/3、2/3、3/3、3/3，进度条 `value` 同步。
2. zone 标签与每个建筑的 `stage/total` 仍显示，视图中任意位置不含金币价格（`[data-project-cost]` 数量为 0，无“coins/金币”字样）。
3. 奖励三态正确：未达成时按钮禁用，达成时可领取，领取后显示已领取状态，刷新页面后仍为已领取（回执写入存档）。
4. 领取不改变能量，不影响原 `renovation` 奖励的回执和每日奖励回执。
5. 13 种语言下无缺词（`translate` 不抛 RangeError），ar/ur 为 RTL。

### 6.2 联网审计
1. 离线（Playwright `context.setOffline(true)` 或覆盖 `navigator.onLine`）：rank/gift/album/ad 显示离线文案。
2. 在线但探测失败（拦截探测请求返回错误）：显示“功能准备中”，不出现“AHA”。
3. 在线且探测成功：功能可用，榜单正常显示。
4. 缓存：60 秒内重复打开面板只发 1 次探测；超过 60 秒后重新探测；`online`/`offline` 事件清除缓存。
5. 全工程 `game/` 下（含 13 语言词条）grep 不到：`not connected`、`Open in the AHA`、`unavailable`（不区分大小写，排除 `unavailable` 作为内部状态码字符串的情况，需逐项说明）、`bot`、`virtual`。
6. 去掉 AHA 硬门槛后，非 AHA 宿主（顶层窗口）仍可看到榜单。

### 6.3 回归
- 榜单 v7 的奖牌和宝箱图片哈希不变。YOU 行固定、两次页面加载榜单分数不同、金色按钮和呼吸动画仍在。
- 13 语言列映射不变：`locales` 数组、`columns` 对象不变，`extra` 现有键仅允许文案被替换，不允许被删除。
- `game/Build/*` 哈希不变，`get_project_changes` 里不应出现 Unity 数据包的修改。
- 桌面 1280×800 和手机 390×844 都要实测，截图存 `evidence/`。

## 7. 已知限制与风险

- 沙箱无外网，广告 SDK 加载失败。广告在宿主内的投放与奖励无法验证，只验证可用性判定与中性文案。
- 无 `package.json`，原工程没有构建或测试命令。代码阶段要补 `tests/*.test.mjs`，build/test/check 通过 `validate_imported_project` 执行。
- i18n TSV 不在包内，词条真源不可得。新增和修改的词条只能写进 `locale.js`，需向用户说明。
- 20 能量不可行，改用限定装饰（见 5.1），如用户要求 20 能量需要改动 wasm 或接受 15 能量。
- 活动入口要解锁后才可见，浏览器验收需要真实玩到首次修复或注入合法存档。
- 探测地址默认同源。若线上宿主有真实服务端点，可通过配置覆盖。

## 8. 下一阶段交接

- 美术阶段：无新增美术。沿用 `live-ops/assets/webp/*`，并在 `art-manifest.json` 列明用途与哈希，重点标注奖牌与宝箱文件不变。
- 代码阶段：按第 5 节实现，新增 `online-service.js` 并在 `game/index.html` 的 `mountMergeTownActivities` 加载序列中引入。该文件属于 `game/index.html` 的受控改动，仅增加一项加载。
