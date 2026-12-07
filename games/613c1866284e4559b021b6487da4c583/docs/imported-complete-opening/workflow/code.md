# 海上平台完整开局 · 代码交付

基于导入工程在独立代码阶段实现；不触发公开发布或自动发布。六张 `docs/original-opening/` 图仅用于核对阶段、反馈与 UI 职责，不放进运行包。

- `src/opening-rules.js` 沿用海战喷射、命中与潜入条件。命中激活蓝色导向带；低顶检修舱需要持续潜入通过，中止回到舱口；出舱后由三次喷流实际与航标接触驱动三片机械护板展开。
- `src/opening-fixtures.js` 原创程序化检修舱、潜入水纹及信标；现有画布与跟随镜头保留，新增外海潮位桩。潜入控件只在需要时显示，结束只显示确认与大厅链接。
- 正常主页按浏览器同源的完成标记分流；模式页可独立进入训练及已有对局。无账号、跨浏览器同步或中途进度存档。既有对局规则、AI、V9 墨闸未重写。沿用本地 Three.js 0.170.0 与原始 MIT 声明和校验文件。

## 运行与证据路径

- `npm run build`、`npm test`、`npm run pack`。平台另执行 `import:build`、`import:test`、`import:check`。用 Node 22 和 Chromium WebGL 2。本机可执行 `node tools/opening-browser.mjs` 重做教学浏览器检查，`node tools/sea-recheck.mjs` 重做海战验收，`node scripts/v9-check.mjs short` / `full` 重做 V9。
- `releases/chroma-current-source.zip` 源码和开发工具；`releases/chroma-current-offline.zip` 解压后用本地 HTTP 服务访问 `index.html`，无需 WAN。压缩和解压字节及 SHA-256、逐文件目录见 `evidence/package.json`，并用落盘解压和重算验证。
- 教学两档截图与结构化动作记录：`evidence/opening/`；红蓝海战：`evidence/breakwater/`；固定 V9：`evidence/v9-short.json`、`evidence/v9-full.json` 及各自截图。以本次生成的报告结论为准，不把旧本机截图或旧报告当作本轮验证。

## 验收与历史诊断

- 当前验证结果以同批次 `evidence/build.json`、`evidence/opening/report.json`、`evidence/breakwater/report.json`、`evidence/v9-short.json` 和 `evidence/v9-full.json` 为准。教程两档使用解压包、独立触控上下文及自然时钟；失焦用同页测试 iframe 转移真实 DOM 焦点，断言收到可信 blur 且游戏触点未先释放，不等同于实体设备切后台。
- 已观察到一次红蓝结算等待超时：自 tick 121 等待，97,455 ms 时采样 tick 1783、`playing`、`0:01`。查看 `evidence/breakwater/390-results-wait-1.png` 可见真实战场、`0:01` 以及回泊位中的玩家；同局 98,173 ms 到达 tick 1800、`results`，随后第 2 局从 tick 0 重开并继续走时。该次采样支持慢帧，不支持卡死结论；未降低 1800 tick、0:00 或重开断言。
- 固定 V9 的一次历史 `combat` 失败在 tick 1635，阶段仍为 `Playing`，截图显示对局仍在运行。事件记录有受击、出局、66 tick 后回场和同指继续移动，但无玩家出射命中，最后只剩移动捕获。`scripts/v8-browser.mjs` 仅调整浏览器驱动：回场截图完成后重新读取状态；先验证原移动指，再在仍缺瞄准时重新触碰，避免在出局期间漏捕后一直空拖。保留原检查时限、命中、退场、回场、同指重入及完整回合重开的断言。

## 局限

验收使用 Chromium 手机视口和真实浏览器触控事件，不等价于 Android/iOS 实机。未验证物理触屏手感、低端 GPU、系统级触控中断、嵌入宿主、分发或发布；不交付商店、账号或非教学新模式。
