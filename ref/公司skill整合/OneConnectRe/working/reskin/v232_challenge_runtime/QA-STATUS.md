# V232 挑战原生运行时 — 阶段 1 QA 状态（Round 2）

命令（本分支工作树内）
```powershell
node OneConnectRe/working/reskin/v232_challenge_runtime/qa-challenge-native.cjs
# → qa-challenge-native.json / qa1-out.txt
```
真实 Chromium（`channel:'chrome'`）+ 本分支候选 **`game.html?onlineDemo=1`**（已确认 `game.html` 才是完整入口页；
`index.html` 缺少 `oneConnectDailyChallenge/WeeklyRace/HomeFeatureEntries`）。

## ✅ 已通过（36/44；4 个盘面 day=0/5/11/19 各 9 项）
| 断言 | 证据 |
|---|---|
| `enter()` 成功（合成关卡 entry 注入 + 挑战全局量） | `globals: {level: 900000, timer: 150, tip: 1, shuffle: 1}` |
| **自然点击 Play 进关，原生 game 布局** | `running_layout === 'game'` |
| **原生盘面已建（非 DOM）** | `t5` 原生棋子实例存在；`t0.arr` 已填充 |
| **全程无 DOM 棋盘** | `domChallenge=false`、`domCells=0` |
| 挑战关卡/计时正确 | `level=900000`、`timer=150` |
| **exit() 后主线零污染（原始字节比较）** | `diffMainline().changed === []`，逐键比较 `oneconnect.currentLevel.candidate.v1`、`oneconnect.round.score-candidate.v1`、`oneconnect.online.challenge.round.v1`、`oneconnect.theme-tool.candidate.v1`、`oneconnect.hammer.candidate.v1`、**`oneconnect.daily.v1`**、**`oneconnect.online.weekly.race.v1`** |
| 无页面异常 | `pageerror` 计数 0 |

## ❌ 未通过（8/44，两个技术项 ×4 盘面）
1. **挑战模式下原生工具按钮（`t26`）不存在** ⇒ `nativeBottomTools()` 为空、`clickNativeTool()` 返回 `target_not_found`。
   - **已排除页面差异**：同一 `game.html`、同为 level 8、**非挑战**跑法下 UI 层有 `t26×2`（`iv=[1]/[0]`，css≈(307,747)/(226,747)），
     `globals: {tip:3, shuffle:5, timer:196}`。
   - **挑战**跑法下 UI 层仅 `{t21:1, t24:3, t25:3, t36:2}`（**无 t26**），而 `tip=1/shuffle=1` 已在进关前设定。
   - ⇒ 原生工具条与**主线工具库存/等级解锁**相关（主代理新接口 `oneConnectDaily.toolStock(kind)` / `spendTool(kind)`），
     挑战模式需要**挑战自有的工具库存接入**（见「待办 1」）。
2. **盘面与掩码的比对口径需修正**：挑战跑法 `t5=72`、我的 `occupied` 计数=91（重复计数 bug），而 `configFor(day).count=44`。
   ⇒ 不能据此判定"掩码未生效"；需用**正确的空/非空判定**（按 `t0.arr` 网格逐格 `[col][row][0] >= 0` 且非空对象）与 `t5` 中**可见棋子**数量核对。

## 本轮新增的隔离手段（不改任何 owner 文件）
- **事件宿主隔离**（关键）：包装 `window.oneConnectHost.emit`；挑战期把 `game.level_win` / `game.level_fail` /
  `screen.SCREEN_BONUS` **改发**为 `challenge.*`，使 `daily-wallet`、`round-save`、周赛、result-bridge 等
  **install 期注册的内部闭包监听器根本收不到**主线胜负/结算事件（对象级 shim 绕不过闭包，见下）。
- 数据层 shim（保守默认零消耗，仅包装不改文件）：`oneConnectRoundSave.restore/capture/clear/canRevive/prepareRevive`、
  `oneConnectProgress.recordCleared`、`oneConnectDaily.recordWin/claim/creditWinBonus/creditRaceMilestone/`
  **`toolStock→0`/`spendTool→false`/`creditOnlineGift→false`/`creditVerifiedBonus→false`**、
  `oneConnectHammer.credit/use`、周赛 `open/startRound`。
- **共享判据**：`window.oneConnectChallengeRuntime.isActive()`（加载后即可安全调用；兼容别名 `active()`），
  供主代理的库存/赠礼适配在挑战模式直接返回 0。

## 待办（下一轮，按优先级）
1. **挑战自有工具库存**：让原生工具条在挑战下出现且**每样恰好 1**，且**不消耗**主线 `toolStock/spendTool/tokens`：
   - 需要与主代理的 `toolStock/spendTool` 适配约定：挑战期 `toolStock('hint'|'shuffle'|'hammer'|'theme')` 可返回挑战计数（1），
     或由本运行时维护独立挑战计数并驱动原生按钮可见性；
   - `hammer-runtime.js` 的内部闭包 `use`（DOM click 路径）**必须**加 `isActive()` guard 或走挑战计数（**已声明冲突点**）。
2. **owner 入口 guard（最小差异，供主代理合并时取舍）**：
   - `round-save.js` 内部 `capture/clear`（`install` 期闭包）——挑战期必须 return false/no-op，否则**胜/负/重试时**会把挑战盘面写进主线回合存档键；
   - `level-progress.js` 内部 `recordCleared`；
   - 周赛 `startRound/outcome` 内部闭包。
3. **补 QA 场景**（本轮只覆盖"局中退出"）：真实 **win / fail(150s 超时) / retry / 返回**，并在**每个**场景后比较上述 7 个 localStorage 键的**原始字节**、C2 原生 counter（`tip`/`shuffle`/`timer`/`level`/`score`）与主题/锤子 stock。
4. 修正盘面比对口径（见上「未通过 2」）。
5. 断网（`context.setOffline(true)`）开始/清盘/领奖/刷新续局；跨日未领保留；3 画幅 + en/zh/ar 代表语言；既有 `v232-challenge-*` 测试回归。

## 明确不改动 / 冲突声明
- **未修改** `daily-wallet.js`、`daily-panel.js`、`online-gift-*`、`online-home-entry.js`、`online-ui-art.css`、`layout-candidate.js`、`tool-reward-candidate.js`、`hammer-runtime.js`、周赛模块。
- **仅新增/改动**：新增 `challenge-runtime.js`；`game.html` **加一行** `<script src="challenge-runtime.js"></script>`（纯新增引入）。
- **联网资格边界**：本运行时**不改变**每日挑战/每日本地礼物/联网礼物/周赛的联网资格逻辑（挑战全离线可玩、可领挑战奖励保持原样）。
