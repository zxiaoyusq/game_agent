# V232 每日挑战：运行时统一改造 — 隔离边界与实现方案

- 分支：`codex/oneconnect-v232-challenge-runtime`｜工作树：`C:\Users\nenghong.zhao\.codex\worktrees\oneconnect-v232-challenge-runtime\AIlab`
- 基线：`zhaonenghong` @ **`faa0bde`**（与用户给定一致）
- 正式源码（本分支**已追踪**，可直接改）：`OneConnectRe/analysis/v232_online_candidate/game/`
- 交付/文档/QA 脚本：`OneConnectRe/working/reskin/v232_challenge_runtime/`（本任务目录）
- **未修改主工作区 `E:\AIlab`；未 push、未合并。**

---

## 1. 现状（只读取证）

### 1.1 现行挑战 = 一套独立 DOM 棋盘（要被替换的核心事实）
`online-challenge-ui.js`（19,387 B / `0DA6707E76`）
- `L25 function make(){ … root.id='oc-challenge'; root.hidden=true; root.setAttribute('role','dial…` ⇒ **自建 DOM 面板**。
- `L30 function tapCell(p,g,e){ if(hammerMode){… model.hammer(p) …} …` ⇒ **自绘格子点击**，非原生棋子。
- `L37 close()` / `L39 async open()`（`available()` 且 `oneConnectProgress.get()>=5` 才开）。
- `L41 window.oneConnectDailyChallenge={available,open,close,state,label,visible,…}` ⇒ **对外接口**（首页入口依赖它，必须保持）。

`online-challenge-model.js`（11,038 B / `869C4E6E39`）
- `L6–L31 layouts=[…]` ⇒ **24 个每日轮换盘面**（`[来源主线关卡号, '1/0 掩码']`）。
- `L32 configFor(day)`：`((day*17+7) % 24)` ⇒ **保留 24 轮换**（要求保留）。
- `L33 pathFor(...)`：**自实现 ≤2 折连线判定**；`L35 pair()` / `L36 repair()` / `L47 remove()` ⇒ **自实现消除**（要替换为原生机制）。
- `L41 state()` 暴露 `phase/busy/connected/seconds/tools/…`；`L44 start()` **需要 provider 在线**；`L46 tick()` 超时判负；`L49 hammer()`；`L50 tool('theme'|'shuffle')`；`L51 submit()`；`L52 claim()`。
- 道具：`L44 … tools:{theme:1,hammer:1,shuffle:1,hint:1}` ⇒ **四道具各 1** ✓（要求保持）。
- 离线：`L43 check()` 未连接时保持已存 phase（`playing/pending/…`）⇒ **局中离线可续** ✓（要求保持）。

### 1.2 原生主线如何建盘（**可驱动，不必重写**）
`board-hooks.js`（15,202 B / `4D3023B404`）`applyBoard(runtime)`：
- `L27 var current = pendingLevel === null ? level(runtime) : pendingLevel;`（读 C2 全局 `level`）
- `L29–L30 var entries = window.oneConnectLevels.levels …; var entry = (oneConnectLevelCycle ? … : entries.find(x => x.level === current)) || {level:current,original:true};`
- `L32 var saved = window.oneConnectRoundSave && oneConnectRoundSave.restore(entry);` ← **主线存档污染点**
- `L34–L37` 教程恢复（仅 level 1）
- `L42–L54` 无 board/generator 时走原生兜底并 `emit('game.round_ready'|'game.round_source')`
- `L56–…` `t0.instances[0]` + `entry.board | entry.generator.mask` 建盘（**原生 t0 盘面/棋子**）
⇒ **结论**：只要提供 **一个 `levels` 兼容 entry**（含 `generator.mask` / `seconds` / `timed` / `boardBackground`）并把 C2 全局 `level` 指向它，**原生建盘、原生棋子、原生消除动画全都会走同一条路** ✓ 这是本改造的**核心杠杆**。

### 1.3 原生事件与开关（`event-hooks.js`，6,748 B / `8D424533EA`）
| SID | 作用 | 本改造用途 |
|---|---|---|
| `532162384668575` / `787524751091193` | Core init：**按 entry.seconds 设 `timer`**（`L51–L59`） | 挑战 150 s 由 entry.seconds 提供 ✓ |
| `367702696840255` | 计时器 tick（entry.timed===false 时**跳过**，`L48`） | 保持挑战计时（`timed` 非 false） |
| `196425296963217` | 匹配 → `emit('game.match', {level,score,tip,shuffle,source})` | 挑战内计数/上报 |
| `431416332694720` | 开局 → `emit('game.level_start', …)` | **挑战模式需拦截**（避免主线推进/任务） |
| `946296122197588` | 提示 → `emit('game.hint', …)` | 挑战 hint 计数 |
| `342934048923318` | 洗牌 → `emit('game.shuffle', …)` | 挑战 shuffle 计数 |
- 布局：`menu`（event sheet `menuEvent` sid `376693339562297`）、`game`（`gameEvent` sid `467744477137452`），二者世界尺寸 1280×720。
- **未见字面 `[7,"game"]` 的 go-to-layout 动作** ⇒ 进关动作编码未定 ⇒ **采用"自然点击 Play"路径**（QA 与挑战内启动均用真实指针事件），避免臆造 C2 动作码。

### 1.4 必须防污染的主线资产（键与 API，实测）
| 资产 | 位置 | 键 / API |
|---|---|---|
| 主线当前关卡 | `level-progress.js` | `oneconnect.currentLevel.candidate.v1`（`get/set/record`） |
| 主线回合存档 | `round-save.js` L3 | `oneconnect.round.score-candidate.v1`（`restore(entry)/capture()/clear()`；经 `round-save-model.validate` 按 `level+config指纹` 校验） |
| 挑战自身回合 | `online-challenge-model.js` L2 | `oneconnect.online.challenge.round.v1` |
| 奖励钱包 | `daily-wallet.js` L25/L30 | **`window.oneConnectDaily.creditOnlineChallenge(r)`**（已存在 ✓）、`claim(kind)`、`state()` |
| 周赛积分 / 主线每日任务 / 广告 | `weekly-race-*`、`daily-panel.js`、`result-bridge-candidate.js` + `ad-policy.js` | 由 `game.level_win/fail` 等事件与 `float money` 流程驱动 ⇒ **挑战内需阻断** |

---

## 2. 设计（复用原生运行时，只换关卡配置）

### 2.1 分层
1. **`challenge-runtime.js`（新增，本任务）** — 模式外壳（唯一新增核心文件）
   - `enter(opts)`：写入 `window.oneConnectChallengeMode = {active:true, day, challengeId, attemptId, seconds:150, tools:{theme:1,hammer:1,shuffle:1,hint:1}, sourceLevel, mask}`；
     向 `window.oneConnectLevels.levels` **追加/替换一个合成 entry**（`level = CHALLENGE_LEVEL_BASE + (day % 24)`，`generator:{mask,typeCount,seed}`，`seconds:150`，`timed` 保持默认以显示计时，`boardBackground` 继承来源关卡），并**指向 C2 全局 `level`**；
     安装**隔离垫片**（见 §2.3）。
   - `exit(reason)`：还原所有垫片、清 `window.oneConnectChallengeMode`、**回到 menu**（不触碰主线进度）。
   - `onMatch/onWin/onFail/timeout`：把原生事件换算为挑战模型的 `matched/outcome/elapsed`（**不改经济**，最终仍调用 `oneConnectDaily.creditOnlineChallenge`）。
2. **`online-challenge-ui.js`（改）** — 保留对外 `oneConnectDailyChallenge` 接口与 24 轮换/150 s/四道具 UI，但 **删除 DOM 棋盘**（`tapCell` 体系）：
   - 入口 → `challenge-runtime.enter()` → **对 Play 位置派发真实指针事件**进入 `game` 布局（自然点击路径）；
   - 局内提供**薄 HUD**（剩余时间 + 四道具按钮 ×1），按钮**触发原生道具动作**（hammer/shuffle/hint/theme 的 C2 动作或等价原生调用），不再自绘格子；
   - 结束 → `challenge-runtime.exit('win'|'fail')` → 领取/返回挑战入口。
3. **`online-challenge-model.js`（改）** — **保留**：24 轮换 `configFor`、150 s、四道具各 1、离线续局、`submit/claim/credit` 语义；**移除**自实现的 `pathFor/pair/repair/remove/hint/hammer/tool` 判定权重（改为由原生盘面驱动、仅做**记账/校验**）。
   - 保留 `pathFor` 作为**离线兜底/校验**（原生不可用时），但从主路径移除。

### 2.2 与主线的**唯一耦合点**（按用户要求先声明）
- 不修改 `board-hooks.js`（纯驱动：合成 entry + `level` 全局）。
- 需要 `layout-candidate.js` 的**挑战适配**时（棋盘 fit/工具条在 challenge 模式下的尺寸），**先在此声明冲突**，并用**独立垫片**（包装其导出函数）实现，不直接改其内部。
- 需要 `tool-reward-candidate.js` / `hammer-runtime.js` / `daily-wallet.js` 时同样先声明；**不得覆盖主代理的随机道具逻辑**。

### 2.3 隔离垫片（挑战期间临时替换、退出即还原；全部集中在 `challenge-runtime.js`）
| 垫片 | 目的 | 方式 |
|---|---|---|
| `oneConnectRoundSave.restore/capture/clear` | 防主线回合存档被挑战读写 | 挑战期间替换为 no-op（`restore→null`），退出还原 |
| `oneConnectProgress.set/record/setLevel` | 防主线关卡推进 | 替换为 no-op，退出还原（`get` 保留只读） |
| `oneConnectDaily.recordWin/claim` | 防主线每日任务/奖励被触发 | 挑战期间 no-op |
| `oneConnectWeeklyRace`（`open/state/…`） | 防周赛积分 | 挑战期间 no-op |
| `ad-policy` / `result-bridge` 的胜负流程 | 防主线广告流程 | 挑战期间不派发 `game.level_win/fail`（改发 `challenge.*` 事件） |
> 每次替换都记录原引用并在 `exit()` 精确还原；`state()` 暴露 `shims[]` 供 QA 断言"before/after 完全一致"。

---

## 3. QA 计划（真实运行，非 fixture 仿真）

1. **自然点击**：HTTP 服务本分支候选 → Playwright `channel:'chrome'`；`?onlineDemo=1`；`addInitScript` seed 主线关卡；**真实点击首页挑战入口 → 真实点击开始 → 真实指针点击 Play 进关**；断言：
   - `cr_getC2Runtime().running_layout.name === 'game'`；
   - 盘面对象为原生 `t0/t5`（非 `#oc-challenge` 内自绘格子），且 `window.oneConnectChallengeMode.active === true`；
   - **入口/开始/进关全程未出现独立 DOM 棋盘容器**。
2. **盘面差异**：至少 4 个不同 `configFor(day)` 掩码（跨 24 轮换取样）逐一开始，断言原生盘面占用格数与掩码一致。
3. **四道具逐一**：hammer/shuffle/hint/theme 各 1 次，断言计数递减、原生动画/行为发生（非 DOM 重绘）。
4. **断网**：`context.setOffline(true)` 下开始（若已在局中）/清盘/领奖/刷新续局；断言 `phase` 与存档键正常、无异常。
5. **胜负/重试/返回**：清盘胜利 → `pending` → 结算/领取；超时 150 s → 失败；重试/返回后 `menu` 且主线资产不变。
6. **主线性状 before/after 快照**：`oneconnect.currentLevel.candidate.v1`、`oneconnect.round.score-candidate.v1`、`oneConnectDaily.state()`、`oneConnectWeeklyRace.state()`、主线分数/广告状态 —— 挑战前后**逐字段相等**。
7. **3 画幅 + 多语言代表**：320×720 / 390×844 / 430×932（+ 720×480 横屏）与 en/zh/ar（RTL）代表语言；`pageerror` 计数为 0；只留少量代表截图。
8. **既有测试回归**：`OneConnectRe/tests/v232-challenge-browser.cjs`、`v232-challenge-model.test.cjs`（若与新路径冲突，先在报告中说明并给出**兼容策略**，不擅自改主代理测试语义）。

---

## 4. 未知 / 待确认（不臆造）
1. **进关动作编码**：`data.js` 未见 `[7,"game"]`；本方案用**真实指针点击 Play** 作为进关路径（可与主代理确认是否有更直接的 C2 动作 sid）。
2. `layout-candidate.js` 是否已有 challenge 适配（当前 grep 未发现 `challenge` 字样）⇒ 若 fit/工具条需要挑战专属尺寸，将走独立垫片并在此登记冲突。
3. 原生道具（hammer/shuffle/hint/theme）在 `game` 布局下的**动作 sid**：已知 `342934048923318`（shuffle）、`946296122197588`（hint 上报）、`196425296963217`（match）等事件 SID，但**触发动作**需逐一取证（下一轮在真实运行中捕获 `run_system/run_object` 的 sid 调用序）。
4. `onlineDemo=1` 的 demo provider 在离线场景下是否可用（`?onlineDemo=1` 为模拟服务）⇒ 离线用例将同时验证"无 provider 时读存档续局"。

---

## 5. 下一轮计划（按序）
1. 在真实运行中**捕获原生道具/进关动作的 sid 调用序**（包装 `cr.action.prototype.run_system/run_object` 记录 sid + 参数，只读探针页）；
2. 落地 `challenge-runtime.js`（模式 + 合成 entry + 垫片 + 事件换算）；
3. 改造 `online-challenge-ui.js`（去掉 DOM 棋盘、接原生路径、薄 HUD）与 `online-challenge-model.js`（去自实现判定，保留 24 轮换/150 s/四道具/离线/奖赏）；
4. 执行 §3 QA（含 before/after 快照），输出提交 SHA、改动文件、真实截图、可复现命令、结果与未验证项。

---

## 6. 真实运行探针结果（本轮已执行，`probe-native-sids.cjs` → `native-sid-trace.json`）

**命令**
```powershell
node OneConnectRe/working/reskin/v232_challenge_runtime/probe-native-sids.cjs
```
（服务本分支候选 `analysis/v232_online_candidate/game`，Playwright + `channel:'chrome'`，`?onlineDemo=1`，seed `level=8`，**真实指针点击原生 Play 圆钮** (195,505)@390×844）

**结果（可复现）**
| 观测 | 值 | 意义 |
|---|---|---|
| `layout after click` | **`game`** | 自然点击**确实进入原生 game 布局** ✓ |
| `board.arrInfo` | `{cols:9, occupied:81, sample:{col:1,row:1,v:0}}` | 原生 `t0` 盘面数组已填充（棋盘本体，非 DOM） |
| `counts` | `t5:32, t26:2, t38:1, t24:3, t25:5, t36:2` | **`t5`=32 个原生棋子**；`t38`=盘面背景；`t24/t25/t36`=原生 UI（计时/工具条） |
| `domChallenge` / `domGridCells` | `false` / `0` | **没有任何 DOM 棋盘容器** ✓ |
| `levels` | `292` | 主线关卡表规模（合成 entry 需与其共存，注意 id 唯一与 `oneConnectLevelCycle`） |
| `errors` | `[]` | 无页面异常 |
| **`sid 种类`** | **0** | ⚠ **挑战期包装 `cr.action.prototype.*` 拦截不到任何动作** |

### 6.1 由探针得出的一条**决定性约束**（已据此修订方案）
- `event-hooks.js` 能在加载期成功包装原型（它在 `game.html` L119 执行，早于 game 布局的动作表实例化）；而在**挑战运行期**才包装原型**为时已晚** ⇒ `sid` 记录为 0。
- ⇒ **挑战运行期不得依赖"包装原生动作"来触发/拦截道具与进关**。本改造因此改为：
  1. **触发道具**：对原生 UI 对象（`t24/t25/t36` 等，`layer.name==='UI'`）**派发真实指针点击**（与玩家操作同路径），坐标由 C2 实例位置换算；
  2. **观测与记账**：使用**已存在的事件通道**（`game.match` / `game.shuffle` / `game.hint` / `game.level_start` / `game.round_ready` / `game.round_source`）；
  3. **防污染**：仍用 §2.3 的**数据层垫片**（`oneConnectRoundSave` / `oneConnectProgress` / `oneConnectDaily.recordWin|claim` / `oneConnectWeeklyRace`），这些是普通 JS 对象，运行期替换有效 ✓；
  4. **进关**：`level` 全局 + 合成 entry **在点击 Play 之前**设定（原生 `board-hooks.applyBoard` 于 board-configure 时读取）✓。

### 6.2 对 §4 未知项的更新
- 未知项 1（进关动作编码）：**已不再需要** —— 采用自然点击（探针已验证有效）。
- 未知项 3（道具动作 sid）：**改为"原生 UI 对象点击"**，不再依赖 sid；下一轮需实测四道具对象的**实例定位与点击命中**（含洗牌/锤子/提示/主题在 `game` 布局下的对象 id 或位置）。
