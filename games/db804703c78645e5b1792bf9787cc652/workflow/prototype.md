# 原型阶段报告：UI 动画卡顿修复（Merge Town 96676 · v4）

阶段：prototype，attempt 1。本阶段没有改动任何源码、素材或测试。

## 1. 原版基线（已执行）

`prepare_project_environment` 返回 `ready=true`，`development_ready=true`。

| 项 | 结果 |
|---|---|
| 单元测试（node --test，tests/*.test.mjs） | 42 个全部通过，0 失败 |
| 桌面/手机浏览器检查 | 通过（证据：`evidence/baseline-import-browser.json`、`baseline-import-desktop.png`、`baseline-import-mobile.png`） |
| 外部告警 | 广告 SDK `https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js` 报 `net::ERR_INTERNET_DISCONNECTED`，来自沙箱离线，不属于本次范围，不验证广告 |
| 暂存构建 | `.game-agent/build`，84 个文件，sha256 `41401541a7fdf0af24330c4b980a627e33589e27a1ab5c84e74aabe54b76481a` |

另外在手机视口跑了一次 `probe_import_gameplay`（`evidence/gameplay/19b5a38928764681aa0c847e7312d1ca/`）。游戏停在第 1 章剧情，活动入口按钮（`[data-open]`）要等原生主页显示后才出现，所以这次没有拍到活动面板。

## 2. 量化基线：本阶段未取得，原因

本阶段可用的工具只有静态文件读取、`probe_import_gameplay`（截图序列）和 `prepare_project_environment`。没有能执行自定义 Playwright/CDP 脚本的入口，也没有 CPU 限速和 Tracing 的手段。所以 **4×/6× 限速下的帧耗时分布、长任务数、jank 比例尚无实测数据，本报告不给出任何估算数字。**

补救安排：

- 代码阶段新增 `scripts/perf-measure.mjs`，由 `validate_imported_project(action="check")` 执行。它不改原有 `scripts/import-check.mjs`。
- 测试阶段用同一脚本重测并做 before/after 对比。
- 第 5 节给出这套测量方法，修前修后必须完全一致。

## 3. 静态阅读得到的根因（读取了 activities.css/js、overlay.js/css、settings_language.js/css、index.html）

状态说明：**证据确凿**表示仅凭 CSS/JS 语义即可确定。**待实测**表示机制成立，但影响大小需要数据。**静态不成立**表示按代码判断线索不成立，仍要用实测复核。

### R1 弹窗入场动画与缩放互相覆盖（证据确凿，对应线索 1、2）

- `activities.css:47` 的 `@keyframes ops-arrive` 写的是 `from{transform:scale(.97);opacity:0} to{transform:scale(1);opacity:1}`。
- `activities.css:203-209` 后来加了 `#merge-ops dialog{--ops-panel-scale:1.7; width:calc(…/1.7); transform:scale(var(--ops-panel-scale))}`，手机宽度 ≤420px 时为 1.55，≤380px 时为 1.42。
- CSS 动画在层叠顺序上高于普通声明。170ms 的入场动画期间，面板的 `transform` 被 `scale(.97→1)` 取代。面板此时按"布局宽度 ÷1.7"的小尺寸显示，大约是最终尺寸的 59%。动画结束后 `transform` 回到 `scale(1.7)`，面板在一帧内跳大约 1.7 倍。
- 同时，合成器在动画期间按约 1× 的缩放栅格化图层。动画结束后缩放变为 1.7，整个面板要在新缩放下重新栅格化。面板里有大量 `border-image`、`drop-shadow`、文字。
- 这解释了"弹窗开关缩放不畅"：开场先小后跳大，动画结束帧还带一次整面板重新栅格化。
- `dialog.close()` 没有关闭动画。"开关"里的"关"是瞬时的，此处没有可修的动画。

### R2 overlay.js 每 180ms 全量扫描并写 DOM（机制确凿，大小待实测，对应线索 6 的"文字"部分）

- `overlay.js:600` 的 `setInterval(tick, 180)` 无论语言都执行。`tick()` 每次用 `merge_fn_findByType` 在 wasm 里取全部 TMP 文本对象，再逐个调用 `merge_fn_*` 并 `readString`。这占用跑 Unity 渲染的主线程，并产生托管数组分配。
- 语言不是 `en` 且命中翻译时，每个文本每 180ms 还会做这些事：
  - `coveredByDom()` 调 `document.elementsFromPoint`，强制样式和布局，再做命中测试。
  - `draw()` 重写 `textContent`（新建文本节点）和 `left/top/width/height/padding*/fontSize/color` 共约 10 个 inline style。
  - `fit()` 在写样式之后立刻调用 `Range.getBoundingClientRect`，最多 12 轮，每轮都是写后读，强制同步布局。
  - `hideNative()` 每次都调 `merge_fn_setRendererColor`，让 Unity 侧 UI 网格每 180ms 脏一次。
- 英文下只有扫描开销。非英文下是 N 个文本 × 每 180ms 的布局抖动。这解释了"切换语言后文字渲染也卡"。
- 有节点已绘制且内容、几何、颜色都没变时，这些写入没有必要。

### R3 面板内元素重建与动画（待实测，对应"文字出现/位移"）

- `render()`（`activities.js:938`）每次 `content.replaceChildren()` 后重建全部节点。`image()` 每次 `new Image()`，图片先显示空白再解码，表现为文字和图标"分批冒出"。每次 `go()` 和语言切换都会触发。
- `.ops-task-reward button` 和 `.ops-decoration button` 各有 1250ms×2 次 `ops-claim-ready` 缩放动画。每个按钮被提升为独立合成层，层内文字改用灰度抗锯齿并整体重新栅格化。动画结束后再变回来。这是文字位移时可见的"抖一下"。
- `refreshFestivalProgress` 用 rAF 逐帧改 `progress.value`（360ms）。这是主线程布局加绘制，不是合成器动画。

### R4 入口按钮无限呼吸动画在弹窗打开后仍在跑（机制确凿，大小待实测，对应线索 2）

- `activities.css:182-185`：`.ops-entry-cup` 的 `ops-cup-breathe 2600ms infinite`，元素上带 `filter:drop-shadow`。
- 弹窗用 `showModal()`，入口按钮在其下方仍可见。没有任何规则暂停该动画。弹窗开着的整个期间，合成器都在合成这个带滤镜的层，并与 `::backdrop` 叠加。
- 动画属性是 `transform`，本身可合成，不会触发布局。主要影响是弹窗动画期间多一路持续的合成工作。

### R5 入口位置 180ms 定时器（静态判断影响小，仍需实测，对应线索 3）

- `activities.js:1006` 的 `setInterval(…, 180)` 在原生 UI 下调用 `refreshEntryVisibility()` → `positionEntry()`：先 `getBoundingClientRect`，再写 6 个 inline style。
- 这些值每次相同。Blink 对相同值的 inline 写入不会让样式失效，读取也不会强制布局。只有读取前 DOM 已被别处弄脏时才会触发强制布局，比如被 R2 弄脏的时刻。
- 它只在窗口改变大小时真的需要重算，但 `window.resize` 已有监听。这个定时器很可能不是主因。实测要确认定时器内是否出现 "Forced reflow"。

### R6 庭院目标面板"每秒重绘"（静态不成立）

- 打开面板时的 `setInterval(refreshCalendar, 1000)` 只在 `calendarKey() !== displayedCalendar` 时才 `render()`。`projects` 视图的 key 是 `courtyardGoal().week`，同一周内值不变，不会重绘。
- 实际每秒开销只有 `courtyardGoal()` 里的 `readSave()`（对本地存档做一次 `JSON.parse`）。待用 tracing 看它的耗时是否值得降频，现在不能说它是根因。

### R7 text-shadow / drop-shadow / border-image / backdrop（待实测，对应线索 5）

- 逐项核对：`dialog::backdrop` 是纯色半透明，没有 `backdrop-filter`。`border-image` 用在对话框、标题、各按钮、各卡片。`drop-shadow` 用在枢纽图标、入口杯子、礼物图、排行宝箱。`text-shadow` 只有 `.ops-header h1` 和排行里的少量元素。
- 在稳定的合成层里，这些只在栅格化时付一次成本，不会逐帧付。它们的代价主要集中在 R1 的重新栅格化那一帧。所以这类效果先不动，除非实测表明栅格化耗时占主导。不能在没有数据时就删除或改变阴影，那会改变视觉。

### R8 13 语言的字体回退与重排（待实测，对应线索 6）

- 面板字体是 `system-ui,sans-serif`，overlay 字体栈列出了 Noto Sans Devanagari/Bengali/Ethiopic 等。印地、孟加拉、阿姆哈拉、乌尔都等脚本在中低端安卓上会命中系统回退字体，首次整形较慢。
- 沙箱里的 Linux Chromium 字体与安卓不同，沙箱数据不能代表这一项。测试时要注明这是限制，并只比较修前修后的相对差。
- `settings_language.js` 的 `fitLabel/fitPicker` 也是"写-读"循环，但只在原生设置面板打开时运行，影响范围小。

## 4. 修复方案（只改动画、合成、重绘方式，静态外观不变）

按预期收益排序。代码阶段逐项实施，每项用实测确认有效，没有收益的项回退。

1. **F1 入场动画与缩放合成**（对应 R1）。把 `ops-arrive` 改成基于 `--ops-panel-scale`：`from{transform:scale(calc(var(--ops-panel-scale)*.97));opacity:0} to{transform:scale(var(--ops-panel-scale));opacity:1}`。起点终点都与静态外观一致，不再跳变，不再重新栅格化。这会改变入场过程中的观感：原来是先小后跳，改后是从 97% 平滑到 100%。这是修复预期行为，不是设计变更。不会常驻 `will-change`，以免固定栅格缩放造成模糊。
2. **F2 overlay 增量更新**（对应 R2）。给每个 entry 缓存上一次的文本、矩形、颜色、字号。输入完全一致时跳过 `textContent`、样式写入、`fit()`、`setRendererColor`。把读取（`elementsFromPoint`、`Range` 测量）与写入分批，避免写后立刻读。面板打开时，`coveredByDom` 直接按"对话框打开"短路。面板打开且弹窗动画进行中暂停 tick。翻译结果、字号公式和可见性规则保持不变。
3. **F3 暂停入口呼吸动画**（对应 R4）。弹窗打开时 `animation-play-state:paused`，弹窗被遮挡时用户看不到，关闭后恢复。
4. **F4 `ops-claim-ready` 与 progress 动画**（对应 R3）。动画保持，只做不改外观的处理：优先 `transform/opacity`，rAF 填充条改成 `transform:scaleX` 或 CSS transition 等价实现（效果与时长一致，若实现有视觉差异则保持原状并在报告说明）。
5. **F5 `render()` 增量化与图片预热**（对应 R3）。预先创建并 `decode()` 面板内用到的图片，让重建节点时命中缓存。语言切换只更新文字节点，不整体 `replaceChildren`，前提是不破坏榜单 v7、三态、联网判定。如果这项风险过高，退而只做图片预热。
6. **F6 `positionEntry` 降频与去重**（对应 R5）。值没变就不写。把读和写分开。改成 `ResizeObserver`/`resize` 驱动，保留低频兜底，防止原生布局变化时错位。仅在 R5 实测确有强制布局时实施。
7. **F7 庭院目标每秒读存档**（对应 R6）。仅在 tracing 显示耗时可观时，才把 `readSave()` 结果按存档快照缓存。

红线：不改原生 Unity 文件（`game/Build/*`）、奖牌与宝箱图片、活动面板素材、13 语言词条与 columns 映射。不改尺寸、位置、配色、文案、层级。

## 5. 量化方法（修前修后必须相同）

- 工具：Playwright Chromium（沙箱中已有 `.game-agent/browser`）、CDP `Emulation.setCPUThrottlingRate`、`Tracing`、`PerformanceObserver`。
- 视口：手机 390×844（`isMobile`、`hasTouch`）、桌面 1280×800。
- CPU 限速：1×（对照）、4×、6×。
- 场景（每个场景每种条件重复 ≥5 次，取全部帧的合并分布）：
  - S1 原生界面动画：点击原生设置齿轮（或等价的原生弹窗），采样其开关动画期间的帧间隔，作为"原版流畅度"参照。
  - S2 覆盖层弹窗开关：点击入口按钮 → 面板入场 → 关闭，采样前 600ms。
  - S3 面板内视图切换（首页 → 庭院目标 / 周榜）的出现和位移，采样 600ms。
  - S4 语言切换：在 13 种语言之间循环（至少含 en、hi、ur、bn、am、ar、zh、fr），面板打开和关闭两种状态，采样 1000ms。
  - S5 静置 5s：面板关闭，统计 overlay、入口定时器的基础开销。
- 指标：每帧 rAF 间隔的 p50/p90/p99/最大值，长任务（>50ms）个数与总时长，jank 比例（间隔 >1.5×16.7ms 的帧占比），`layout/recalc style/paint` 的 Tracing 统计，强制布局次数（Tracing 的 `Layout` 事件带 `stackTrace`），`Rasterize` 次数与耗时，`Layer` 提升数量和 `drawsContent` 面积。
- 原始数据与截图：`evidence/perf/before/*.json`、`evidence/perf/after/*.json`、`trace-*.json`。
- 验收线：S2、S3、S4 在 4× 与 6× 下，jank 比例和长任务数比修前下降，p99 帧间隔下降。S1 原生数据作为参照，不要求覆盖层达到原生，但差距要写清楚。

## 6. 原功能保留清单（回归）

静态约束：`tests/` 中已有 42 个测试全部要继续通过。注意 `tests/courtyard-goal.test.mjs` 对 `activities.js` 做了源码扫描（测试 21、22：无价格节点、目标块、三态、分区页签；`a_bridge` 只用于语言同步），改 `activities.js` 时必须保持这些结构。

| 功能 | 保留点 | 验证方式 |
|---|---|---|
| 榜单 v7 | 前三名奖牌（`rank-medal-1/2/3.webp`）与宝箱（`rank-chest-gem/gold/silver.webp`），底部固定的本人行，国旗按钮和未设置红点，对手保留游戏内角色名，列表滚动不被裁切 | 浏览器截图对比修前修后；DOM 快照比对 |
| 庭院目标 | 锁定（<3 次升级）、可领取（=3）、已领取三态；进度 min(升级,3)/3；按周（ISO 周一 00:00 UTC）重置；跨周重置进度与领取；旧版本回执视为更早周；设备时钟回拨不重开领取；两个标签页冲突走保存冲突路径 | 现有 `courtyard-goal*.test.mjs` + 浏览器按周种子 |
| 联网判定 | 离线（不探测，显示离线文案）、在线但同源探测失败（"准备中"）、恢复（online 事件后重新探测）；60 秒缓存；并发共用一次探测；榜单/礼物/相册/图鉴/明信片受控，广告状态行不变 | `online-service.test.mjs` + 浏览器 `setOffline` 切换 |
| 13 语言 | 顺序不变、`columns` 为 `{en:1,hi:2,ur:3}`、所有词条含新词条均有译文、禁用词扫描通过；RTL（ar、ur）方向；overlay 翻译字号拟合规则 | `locale.test.mjs` + 浏览器遍历 13 种语言截图 |
| 视觉静态一致 | 面板尺寸（1.7/1.55/1.42 倍）、位置、配色、层级 | 修前修后静态截图像素比对（动画结束后） |

## 7. 受保护资产（只记录，不修改）

| 路径 | sha256 |
|---|---|
| game/live-ops/assets/webp/rank-medal-1.webp | 6def219857907ae6c834b175b46dff8a9e1e43d7ee8a77dd47040f93040060ac |
| game/live-ops/assets/webp/rank-medal-2.webp | 2536c756e986e6d110220a169ccf1ed0771e316df6694fbc1551e0dac3fb9e95 |
| game/live-ops/assets/webp/rank-medal-3.webp | 114678d2c37384ab14c43eb1dbd10c27714fa9a214f68533b4fbce9b13c82f2a |
| game/live-ops/assets/webp/rank-chest-gem.webp | b7d9ee6c34e308c18824d0c690eb59f3046297470d4177e06ec40fc21eb9eba5 |
| game/live-ops/assets/webp/rank-chest-gold.webp | bac94488195b982c6b8a44a72a7bd99663ef2eb74f441f7fcd5417e8dc83ad9d |
| game/live-ops/assets/webp/rank-chest-silver.webp | bf9135893481f2fb6fc02a75c2f21d77a223a1cb40d18376d406ef34721c670a |
| game/live-ops/assets/webp/activity-panel.webp | 055cb365524833970968e195e6856961c9b12d104e20e5154d7982a073fda264 |
| game/live-ops/assets/webp/activity-cup.webp | abf57b8892a57037069152e75a09eb9057ff152cbcf1254e4ae692e14fa5abd0 |
| game/live-ops/assets/webp/activity-card.webp | f73c34eccacd19fffe2ebd37802c15b7f6d262e1a31b315eb1156a20a624bea4 |
| game/live-ops/assets/webp/activity-title.webp | 6df7b5c774139e6f75b5729d07edc4247d57c58caf7d8d8ae517a6bd88460a6a |
| game/live-ops/assets/webp/activity-gold-button.webp | 26c6dc01e4c47b24f38b9cd35046adbc57a3498a3ac88d190e3c054bb3419320 |
| game/live-ops/assets/webp/activity-close.webp | 7d3e2f32f9ee542541dc6d9af1c8bd9dadf98298de00b21b149cd6c479497c74 |

Unity 数据包（`game/Build/*`）不改动。其余 live-ops 素材由美术阶段统一登记哈希。

## 8. 计划改动的文件范围

- `game/live-ops/activities.css`：F1、F3、F4。
- `game/live-ops/activities.js`：F5、F6、F7（按实测取舍）。
- `game/live-ops/overlay.js`：F2。
- `game/live-ops/overlay.css`：仅在 F2 需要时加层提升相关声明。
- 新增 `scripts/perf-measure.mjs`、`evidence/perf/`。

## 9. 剩余限制与风险

- 没有实测基线，本报告的根因是"代码级证据加待实测"，不是"已量化证实"。其中 R1 的跳变、R2 的写后读、R4 的持续动画可以从代码直接确认，其余需实测。
- 沙箱字体与安卓不同，R8 只能比较修前修后的相对变化。
- 沙箱无 GPU，合成器行为可能与真机不同。报告里如实标注。
- 原生 Unity 画布的帧率只能通过 rAF 间隔和 `GetMetricsInfo().movingAverageFps` 间接观察。
- 下轮若需要真机数据，应补选性能测量类技能。
