# V232 挑战：对主线构建的独立验收复验（只读）

- 对象：**主线工作树** `E:\AIlab\OneConnectRe\analysis\v232_online_candidate\game`（仅 HTTP 只读服务；输出只写我方任务目录）
- 复验脚本：`verify-main-acceptance.cjs`｜原始证据：`main-acceptance.json`、`main-acceptance-out.txt`
- 复现命令：
  ```powershell
  node OneConnectRe/working/reskin/v232_challenge_runtime/verify-main-acceptance.cjs
  ```
- 结果：**29/29 断言通过，exit 0**；`pageerror` 全为 0。

## 覆盖的验收点

| 验收点 | 证据 |
|---|---|
| **(1) 自然点击 Play → 真实 C2 `game` 布局、原生棋子（非 DOM 棋盘）** | 4/4 天 `running_layout === 'game'`；`#oc-challenge [data-cell]` 计数 **0** |
| **(2a) ≥4 种差异盘面** | 4 天来源关卡/维度/格子**互不相同**（见下表），跨盘面差异断言通过 |
| **(2b) 原生盘面三方一致** | `game.board_configured.tileCount` === 原生 `t5` **非空**实例数 === 原生 `t0` 非零格数（4/4 天精确相等） |
| **(2c) 无建盘错误** | `config.board_error` 计数 **0/4 天** |
| **(3) 主线 raw storage 不被挑战改变** | enter + 自然进关 + 实战 1.6 s 后，**全部 localStorage 键逐字节不变**（含 `oneconnect.daily.v1`、`oneconnect.online.weekly.race.v1`、`oneconnect.round.score-candidate.v1`、`*.hammer/theme*`），4/4 天 `changed: []` |
| **(4) 无页面异常** | `pageerror` 0/4 天 |

## 实测盘面（4 天抽样）

| day | 来源关卡 | 原生维度 | 格子数 | `board_configured` | 计时/道具 |
|---|---|---|---|---|---|
| 0 | **32** | 6×12 | 44 | `{level:32, tileCount:44}` | `timer=150, tip=1, shuffle=1` |
| 5 | **176** | 8×12 | 50 | `{level:176, tileCount:50}` | 同上 |
| 11 | **15** | 8×10 | 42 | `{level:15, tileCount:42}` | 同上 |
| 19 | **166** | 8×12 | 50 | `{level:166, tileCount:50}` | 同上 |

⇒ 与主代理所述"采用原生完整 source entry（保留原生 mask/boardSize），仅覆盖 seconds/typeCount/seed"完全吻合：**盘面维度与格子数均来自真实原生关卡**（8×8/8×10/8×12/6×12 等天然多样），非自造 9×6。

## 复验过程中的一次自查（探针缺陷，非主线缺陷）

首轮跑出 4 项失败（`boardConfiguredTileCount: null`）：原因是我的事件监听挂在 `document`，而 `oneConnectHost.emit` 在 **`window`** 上派发 ⇒ 取不到 `game.board_configured`。改为监听 `window` 后 29/29 通过。**该失败与主线实现无关**（同批次 `t5`/`t0` 计数本就一致：44/44、50/50、42/42、50/50）。

## 仍未验证（诚实清单，我方分支范围内不做）

1. **四道具逐一实战消耗**（含主线库存恒定）——需真实点击原生工具并逐次核对 `tip`/`shuffle` 与 theme/hammer 挑战库存；
2. **断网开始/清盘/领奖/刷新续局**；
3. **胜利/失败/超时/重试/返回**全路径（含 `capture/captureFinal` 落盘）；
4. **3 画幅 + 多语言代表 + 截图**；
5. 既有 `tests/v232-*.cjs` 回归套件（主代理侧运行；我未在主线产生文件）。

以上 1–3 需要与主线 owner（`challenge-runtime.js` / `online-challenge-ui.js`）协同或在其授权下进行；本报告只做只读验收复验。
