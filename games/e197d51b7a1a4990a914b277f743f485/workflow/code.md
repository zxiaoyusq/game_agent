# 代码阶段记录（attempt 2）

## 范围
只改 H5 活动层（`game/live-ops/`）；Unity 引擎、`game/Build/**`、美术资源、`_headers`、`.htaccess`、`overlay.js` 均未改动，无美术变更。

## 改动清单
### 1. 庭院项目独立化（`activities.js` / `reward-save.js` / `activities.css` / `locale.js`）
- `showProjects` 新增「本周庭院目标」：3 个庭院阶段，进度 = `min(升级数,3)/3`（取自存档），`<progress>` 进度条 + `n/3` + 3 个阶段标记。
- 新增活动自有限定装饰奖励（不含体力），三态：未达成（locked）/ 可领取（available）/ 已领取（claimed）。图片复用既有 `weekly-trophy.webp`，仅用 CSS 区分（美术阶段禁止改图）。
- 领取回执存为存档里的 live-ops 自有标记 `mergeTownCourtyardGoalReceipt`（`readGame` 时剥离，Unity 看不到；`writeGame` 时回写）。新增 `courtyardGoal()` / `awardCourtyardGoal()`，沿用 `canWrite` / `knownReceipts` 冲突检查，不经过体力事务。
- 保留分区标签（`ops-project-regions`）和每个项目的 `stage/total`；移除金币价格展示（改为 `data-project-done`）。原有分区体力奖励保留。
- 可领取时入口红点和中心页磁贴高亮（`pendingActivityKeys` 加入 `courtyardProjects`）。

### 2. 排行/礼物/相册/广告统一联网审计
- 新增 `online-service.js`：`navigator.onLine` → 同源探测一次（GET `live-ops/online-service.js`，no-store），结果缓存 60 秒，并发共享一次探测，`online`/`offline` 事件使缓存失效。结果：`offline` / `ready` / `preparing`。
- `activities.js`：rank、flags、gift、album、postcard、recipes 经 `gatedViews` 统一门控；离线显示离线提示，在线但服务缺失显示中性文案「功能准备中」；首页追加广告状态行（就绪时隐藏）。移除「必须在 AHA 宿主内」的硬门槛；`a_bridge` 仅用于同步语言。
- `locale.js`：只改词条。四个门控词条在 13 种语言统一为中性文案，新增 10 个词条；`columns`、`locales` 未变。排行榜 v7 与虚拟对手的游戏角色名保持不变。
- `game/index.html`：加载 `online-service.js`；该文件加载失败不阻塞活动层（回退为 `navigator.onLine` 判断）。

### 3. 根壳例外（用户已选方案 A 批准）
- 原包 `/index.html` 第 92 行的外部广告 SDK 静态 `<script src="https://www.hippoobox.com/...">` 使构建检查失败（"网页资源必须使用包内相对路径"）。
- 改为 `<script src="sdk-load-guard.js"></script>`，由 `sdk-load-guard.js` 用 `document.write` 在运行时加载同一 URL（保持阻塞解析的原时序）。
- 竞态修复：第一版用 createElement 异步插入，导致 `gameInit()` 在 SDK 兜底之前调用 `window.h5sdk.init`，报 `Cannot read properties of undefined (reading 'init')`。现已改为 `document.write`，并在其后追加内联 `mergeTownSdkFallback()`，覆盖浏览器拦截跨域 document.write 脚本且无 error 事件的情况。验收浏览器 console 无该错误。
- SDK 加载失败时只安装兜底桩，广告返回 `unavailable`，不发放奖励。
- 误建的 `/sdk-load-guard.js.new` 草稿因无删除工具，已改为一行注释；构建会排除 `.new`（build 输出 `excluded_extensions: .new`）。

## 测试与验证
- `tests/online-service.test.mjs`、`tests/locale.test.mjs`、`tests/courtyard-goal.test.mjs`：31 项通过。`locale.test.mjs` 的 bot 正则改为 Unicode 感知，避免误匹配葡语 "botão"。
- `scripts/import-check.mjs`：真实 Chromium，桌面 1280×800 与手机 390×844。覆盖：
  - 庭院目标在升级数 0/1/2/3/5 下的进度、阶段、三态、分区标签、`stage/total`、无价格、无横向溢出；
  - 领取后回执写入、存档其余内容不变（无体力）、刷新后保持已领取；
  - 排行 v7 完整（10 行、3 宝箱、1 个固定 YOU 行、对手角色名）；
  - 礼物、相册在线可开；
  - 离线提示、同源服务 404 时「功能准备中」、服务恢复后解锁；
  - 60 秒缓存内一次探测服务排行/礼物/相册/广告；
  - DOM 无 AHA / not connected / unavailable / bot / 虚拟等字样。
- 沙箱只有回环网卡，Chromium 的 `navigator.onLine` 为 false，所以脚本用 `window.__net` 覆盖该值，并配合 `context.setOffline` 制造真实请求失败。
- 证据：`evidence/code-acceptance.json`（逐项）、`evidence/import-browser.json`（基线格式，errors 为空）、`evidence/code-{desktop,mobile}-*.png`。

## 未验证项与假设
- 广告 SDK 在沙箱无外网，未在宿主内验证广告投放与奖励发放，结论为「未在宿主内验证」。外部广告不可用已记为 `warnings: external_ad_sdk`，不计入 errors。
- 目标进度取自当前存档的升级数，未按周重置；领取为一次性回执，不按周重置。
- `locale.js` 中 `projectCost` 词条已无使用，保留未删。
- `settings_language.js` 里 "Follows the AHA app language" 属设置页文案，不在本次联网审计范围，原样保留，待用户决定。
- 测试阶段不得修改以上已确认文件，只能在 `tests/` 或 `scripts/` 补充脚本。
