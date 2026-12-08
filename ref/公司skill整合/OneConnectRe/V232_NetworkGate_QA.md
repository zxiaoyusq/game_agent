# V232 联网门控与离线挑战验收

> 本记录为历史阶段验收。最终上传包、最新复核及清理记录见 `V232_AHA_Final_QA.md`；本记录对应的旧 ZIP、QA 截图已按最终清理要求移除，实拍对照保留在 `V232_feature_report.html` 中。

## 用户确认的设计

| 界面 | 未联网 | 联网后 |
|---|---|---|
| 联网奖励 | 隐藏奖励卡；断网图标、提示和检查网络按钮 | 恢复奖励卡、可领取状态，按日去重 |
| 周赛 | 隐藏排名、积分、倒计时及里程碑 | 本地生成的对手、排名与里程碑；对局结算后更新排名 |
| 每日挑战 | 仍可预览、开始、完成和领取 | 与离线行为一致 |

以 `working/reskin/generated/v232_offline_empty/ui_mock_01_offline_empty.png` 的左、右屏为确认母版；中屏取消。既有弹窗结构、标题、关闭键和按钮体系不变，不将效果图整屏作为运行时资源。

## 控件来源与接入

| 控件 | 资源 | 状态 |
|---|---|---|
| 断网图标 | `game/images/ui-offline-wifi.webp`，由已确认母版生成独立透明素材 | 256×230 WebP，24,212 B，已接入 |
| 弹窗与周赛空板 | `game/images/ui-dialog-panel.webp` | 复用，已接入 |
| 操作按钮 | `game/images/ui-victory-next.webp` 与每日奖励既有按钮样式 | 复用，已接入 |
| 奖杯、关闭键、标签 | 周赛及每日奖励原有控件 | 复用，已接入 |
| 提示与操作文案 | 13 个语种动态文字 | 已接入 |

## 构建与验收记录（2026-11-25）

- `analysis/v232_online_candidate/release_final_r4`；ZIP `One_Connect_Pro_V232_NetworkGate_r2.zip`，2,773,209 B，SHA-256 `cc022ceba64d3bc2b1d4ebc9b63fe5ba686f7d85cbb13ca19cb9e9d418258d12`。
- `v232-network-empty-browser.cjs`：断网空态、提示、复网、隐藏/恢复已加入排行榜、奖励、完全离线完成每日挑战、13 语言 × 4 画幅，通过。
- `v232-online-gift-browser.cjs`：联网奖励领取、重复进入幂等、语言画幅，通过。
- `v232-challenge-browser.cjs`：离线重载续局、完成和领取，主线存档隔离，通过。
- `v232-challenge-model.test.cjs`：365 日生成可解、24 种既有关卡盘面、道具、过期与重试，通过。
- `v232-challenge-rollover.test.cjs`：真实完局耗时、跨日未领奖不丢失，通过。
- `v232-weekly-race-browser.cjs`：主线实玩、排名动态动画，通过。
- `v232-weekly-race-revive-browser.cjs`：失败、复活、最终失败同一轮次单次结算，通过。
- `v232-challenge-layout-browser.cjs`：4 种实盘 × 3 画幅，通过。
- `v232-home-integrated-browser.cjs`：等级入口、统一提示、13 种语言 × 4 画幅，通过。
- `v232-weekly-race-model.test.cjs`、`v232-online-gift.test.cjs`、`v232-online-analytics.test.cjs`：本地模型、幂等及事件分离，通过。

实际截图：`analysis/v232_online_candidate/network-gift-offline.png`、`network-race-offline.png`。与母版比对：蓝色面板、黄标题、断网图标、白提示、蓝按钮及内容留白一致；字号与面板高度使用既有弹窗自适应设计，有轻微比例差异；提示与按钮均为运行时可本地化文本。

## 未验证项 / 边界

- 联网条件使用浏览器 `navigator.onLine` 和 online/offline 事件，未接入外部联网服务。它是设备网络状态信号，不代表能访问公网；AHA 宿主网络状态信号及真机模式尚需验收。
- 周赛和奖励账本均由本地游戏执行；无真人联机或远端排名。内部事件仍带 `demo` 标签，避免将本地模拟误报为正式服务事件。
- 实际运营指标（联网率、次留及收入）未经线上实验，不作提升承诺。
- 本地预览服务启动受当前操作环境限制；已提供指向最终构建的 `launch_preview_final.cmd`，可由用户启动后访问 `http://127.0.0.1:18766/index.html`。
