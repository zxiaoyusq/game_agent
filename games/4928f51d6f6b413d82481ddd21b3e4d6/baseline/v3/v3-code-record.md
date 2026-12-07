# Chroma Current · V2 互喷反馈

本轮仅在导入工程新增原创命中反馈，不做正式换皮或发布。V2 原始运行与工具源码归档于 `baseline/v2/`，随源码 ZIP 保留 `baseline/v1/`。构建所需 `workflow/prototype.md` 从 `v2-prototype-record.md` 按原字节恢复，SHA-256 为 `022d2c73c1403f3be4092f6eeb80decba2befebddd3d9b43f0c9a8a6cfddd283`。

## 实装

- `src/rules.js`：固定步内先更新双方位置，再对合法喷射独立结算角色触碰与涂地。角色触碰采用原射程（3 世界单位）、0.34 横向半径、前向及路障检查。命中损失 18 牵引力（下限 0）；连续 15 tick 未命中后，每 tick 回 3。移动最多缩减 28%，不锁方向、喷涂或 Dive。地板归属、同时争格、墨量费用与 1800 tick 胜负仍按 V2；敌色地面本身不施加牵引力损失。
- `src/bot.js`：原找地、回墨优先级仍在；未回墨且对手在清晰射线内时瞄向对手，服从同一冷却、墨量、命中与恢复规则。
- `src/{view,main}.js`、`src/index.html`、`src/style.css`：命中点产生对手色墨滴，预分配两组实例；角色受涂后有就地状态条，玩家另有独立 `Traction` 数字和 `Coated`；标记不接收指针事件，减弱动态偏好下使用静态冲击提示。原 `input.js`、`ink.js` 不变。只读 `chroma-hit` 事件用于记录自然输入结果。

## 复跑与证据

- `releases/chroma-current-source.zip`：完整源码、原始 V2 快照、V1 归档、Three.js 0.170.0 本地依赖与复跑脚本。`releases/chroma-current-offline.zip`：解压后用本地 HTTP 服务访问 `index.html`（不支持 `file://`）。ZIP 的字节数、SHA-256、内容清单及解包校验见 `evidence/package.json`；两个包都受 10,000,000 字节门槛约束。
- `evidence/build.json` / `evidence/rules.json`：实际 `import:build` 和 `import:test` 通过；12 条规则测试覆盖合法互喷、瞄空、超射程、隔障碍、空墨、涂地无额外计分、减速时照常移动和喷涂、潜泳与恢复。`import:check` 通过，`evidence/portrait-browser.json` 为项目 Chromium 明细，`evidence/import-browser.json` 为平台另存的通用检查（仅通用报告不能证明互喷）。
- `evidence/duel/{before,after}-spawn.png`：390×844 同一个出生倒数状态（tick 0、坐标 4.75/12.25、1:00、9:9、满墨）；`before-spray.png` 与 `after-exchange.png` 为同类近距离喷涂场景，不是同一精确 tick 或相同 AI 位置。`after-recovered.png`、`after-results.png`、`after-restart.png` 分别记录恢复、自然结算及重开。明细 JSON 的 `duel` 有双方命中时刻、世界坐标、牵引力、可信双触点样本，未写入游戏状态。实测撤离同时保留 Move 与 Aim，读数回到 100%；比赛实钟跑至 tick 1800，结算三类格数合计 536，重开初始 9:9、满墨及牵引力 100%。
- 原回归保留：360×640（离线试玩包解包入口）、390×844、540×900 安全区模拟、移动加喷涂、独立 Dive、双指取消、暂停恢复；桌面 880×760 减弱动态和 125% 字体用键鼠走完教程。`.game-agent/build` 与离线试玩包解包的 11 个文件逐字节比对通过。
- 未复跑真实 AHA 容器（安全区、宿主手势与前后台）和低端 Android（帧时、冷启、真实双指）。Chromium 仅回环、拦截非本地请求，不代表宿主物理断网；软件渲染帧间隔不能外推真机。原版 AHA 状态变化仅为用户提供的机制证据，其触发、参数、模式均未复刻。正式美术等待基线确认，未发布。
