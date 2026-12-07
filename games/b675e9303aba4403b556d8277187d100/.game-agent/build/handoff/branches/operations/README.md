# 并行 · 按压反馈 / 弹窗入场 / 指针残留黄框（v163 取证）

日期 2026-11-30。基线 v163，ZIP SHA-256 `7991918ed6bb4455dabc4bd3d1a37ea26df4f77288ef3f2964150a3ceff699b3`（6,345,801 B）**已核对一致**，306 文件，全新解包。只写 `dsh-work/operations`（分支 `codex/harvest-operations`）；**未动主管试玩端口 8976、其它分支与固定候选**，全部使用随机独立端口，未推送未部署。

**本轮结论：v163 已具备用户要求的三项反馈，未发现需要补丁的缺口；本轮为纯取证。** 下面按订单要求分状态记录。

## 一、已实测（在本机真实运行中测到）

| 项 | 实测值 | 结论 |
| --- | --- | --- |
| 弹窗入场（普通动效） | overlay `harvest-popup-in` **245 ms**＋过渡 105 ms；art `harvest-popup-art-in` **245 ms** | 用户可见（art 位移 17px、缩放 .94） |
| 弹窗入场（减少动效） | `reduce: true` 时 `overlay: []`、`art: []` | **正确尊重减少动态效果**（关键帧只在 `no-preference` 下生效） |
| 鼠标按压 | 页面内 MutationObserver 记录：`t=111ms` 设 `data-harvest-pressed=true`，按住保持，`t=475ms` 释放为 `false` | 按下→保持→释放正常 |
| 触屏按压 | 同一属性在触屏按下时观测到 `true` | 正常 |
| 按压样式（DOM） | `background-position-y: calc(50% + 4px)`、`filter: brightness(.72) saturate(1.15) drop-shadow(0 4px 2px rgba(2,18,22,.8))` | **位移＋阴影＋色调三者齐备** |
| 按压阴影（原生） | `HarvestPressShadow` 实体在按下时创建、释放后清除；普通动效一轮 **7/7** 可达原生路径全部出现（HUD 左/右/上/下、种子店、车库、重置） | 原生面板同样有按压反馈 |
| 指针残留黄框 | 全路径扫描 `potentialYellow: []` | 未发现残留 |
| 上一轮焦点补丁 | v163 中 `isFocusNavigation` / `ACTIVATION_KEYS` / `NATIVE_KEYS` 均在 | 已合入并保留 |
| 页面错误 | 各轮 `errors=0` | — |

测试视口：390×960（长竖屏，普通动效与减少动效各一轮）。

## 二、已复现

**用户报告的三项症状在 v163 中未复现**：按压并非"太弱且缺变色"（实测 +4px 位移与 `brightness/saturate` 色调变化），弹窗入场并非"不明显"（245 ms 位移＋缩放动画）。

## 三、已修

**本轮无补丁。** 按订单"纯取证时说明不需补丁"处理：未发现缺失的按下位移、阴影或色调，未发现残留黄框，Tab 键盘线框保持（沿用上一轮已合的收窄方案）。既有切图、热区、功能与奖励未动，车库切图与词典未动。

## 四、待验（未完成，需下一轮）

| 项 | 说明 |
| --- | --- |
| `hud:button_up` 阴影一次缺失 | 减少动效那一轮报 `nativeNoShadow: ["hud:button_up"]`，普通动效轮为 7/7 全通过。**未确认为缺陷**，疑为探针时序或该轮未找到启用的 up 按钮；需复测确认后才能判定 |
| 播种/成长 未被探到 | 原生路径一轮探到 7 条，`plant`/`grow` 未进入（`plant.show(plot)` 未生效），需显式打开后补测 |
| 领取防重 | 双次点击／连点只发一次奖励，尚未测 |
| 短横屏 740×390 | 尚未用修正后的判据跑 |
| 逐路径按下/释放/取消截图与时长 | 尚未产出（本轮只有 JSON 与一张截图） |
| 真机与宿主 | 真实 AHA 宿主、2–3 GB 低端真机无设备证据 |

## 五、两处我自己的探针错误（记录以免误判）

1. 第一版探针把"按压反馈"判在读**猜的样式节点**上（`.hg-entry-part` 等），得出全部 5 条 DOM 路径"缺反馈"——**错**。正确判据是**按压缩放器实际设置的 `data-harvest-pressed` 属性**，已改正为 `domPressRegistered`/`domPressNotRegistered`。
2. 诊断脚本里"鼠标按下后再触屏"的顺序有误：鼠标按下已经**打开了礼物弹层**，随后的触屏落在遮罩上而非入口，于是显示触屏"没有事件"。据此我一度以为触屏无反馈——**也是错的**。触屏按压在独立一轮中已证实生效。

## 六、工具与证据

- [`tools/press-feedback-probe.cjs`](../tools/press-feedback-probe.cjs)：DOM＋原生全路径按压探针
- [`tools/press-dom-diag.cjs`](../tools/press-dom-diag.cjs)：DOM 按压原始样式转储
- [`tools/press-attr-observer.cjs`](../tools/press-attr-observer.cjs)：页面内 MutationObserver 记录按压属性生命周期（本轮最可靠的证据）
- 证据：`press-feedback/qa/v163-390x960.json`、`v163-390x960-reduce.json`、`dom-diag.json`、`attr-observer.json` 及截图
