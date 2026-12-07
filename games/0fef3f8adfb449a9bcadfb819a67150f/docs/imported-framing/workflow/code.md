# Breakwater Run · 代码迭代

仅改 Breakwater 展示模式和验收工具。三队 V9、墨闸、原 2v2 碰撞/涂地/喷漆规则及 60 秒计时保持原样。构建仍为原 `npm run build` → `dist/index.html`。未发布。

- `src/sea-camera.js`：近景世界轴固定、跟随玩家位置和平滑瞄准预览；离开可走甲板时限制预览，保留水面和平台侧壁。
- `src/sea-view.js`、`sea-model.js`：关节步态、腿部摆动和装备轮廓；炮口由规则与渲染共同使用的常量对齐。
- `src/sea.html`、`sea.css`：紧凑比分和倒计时、保留安全区和触控范围。
- `tools/sea-recheck.mjs`、`sea-measure.mjs`：真实入口、受信触摸事件、可走区域投影、差分轮廓和同帧采集。

## 交付路径

- `releases/chroma-current-offline.zip`：解压后从本地 HTTP 服务访问 `index.html`，不要求外网；不要双击 `file://` 入口。
- `releases/chroma-current-source.zip`：Node 22；`npm ci` 后 `npm run build`，构建结果 `dist/`，`npm test` 运行规则测试。原参考图只在源码的 `docs/original-reference/`。
- `evidence/breakwater/report.json`、`evidence/v9-short.json`、`evidence/v9-full.json`、`evidence/package.json`：浏览器原始记录和包清单。`evidence/breakwater/390-idle.png`、`390-combat.png` 是实局代表画面；同名 `-arena.png` 与报告 tick 严格对应。

## 证据与限制

验证结果见本轮运行日志及上述原始记录；安全区由 Chromium 注入代表性 inset，不等同于实体设备刘海/系统手势实测。正式美术审批仍待用户看代表屏；没有执行发布。
