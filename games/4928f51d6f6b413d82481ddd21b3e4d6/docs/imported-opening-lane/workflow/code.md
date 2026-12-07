# Color War / Chroma Current：完整教学通行修复

## 范围与修改

基于导入的 Three.js 0.170.0 原生 Web 工程，沿用入口、工程结构、Node 构建和原有美术。用户提供的上传包标识为 `94142b9b1a662a5db7d3266991fb07ca39de0417a7cf7f5adc6f5aeabf973196`，另报告本机 Edge 复现使用离线包 `fa3202bb8bc749347b5c336be8f0a1c47444854a8a35f186489efe019c42b64c`；两者不是同一个文件。

- `src/opening-rules.js`：红靶首次命中仍是上墨触发点。训练底墨取与实际洞口横向范围 `[5.35, 6.65)` 有重叠的格，包括格中心在墙内、但有一部分属于洞口的边缘格。墙面仍是实心、碰撞采样仍要求己方墨；不改 `src/sea-rules.js`、半径、速度、移动门槛、松手退出或通关条件。
- `src/sea-view.js`：仅有训练舱时绘制连续的己方底墨，在舱内由原墙轮廓裁切。失墨格不绘制底墨，红蓝 2v2 不使用这一绘制分支；无新资产、远程依赖或 UI。
- `tests/opening.test.mjs`：覆盖中心、实测双侧偏移、共享碰撞边界、墙、干地及异色墨、普通走动、松手及失墨回退。`tools/opening-browser.mjs`：自然时钟下用受信任的双触点输入走左右偏移，航标只根据事件断言先后，截图仅在截图前后观测到同一中间充能时保留。`tools/opening-baseline.mjs`：对照构建还原两处运行文件并验证其原始 SHA-256。
- `scripts/import-check.mjs`：验收离线包与平台构建字节一致，依序执行导入原版复现、修复后教学双档、Breakwater 和 V9 短回归，并保存交付清单。完整长局仍可用 `FULL_MATCH_REGRESSION=1` 运行，而非本轮短回归的必经项。

## 交付与复跑

| 文件 | 用途 |
|---|---|
| `releases/chroma-current-offline.zip` | 本地 HTTP 服务解压目录，打开 `index.html`；需要 WebGL 2，不使用 CDN，不支持直接 `file://`。 |
| `releases/chroma-current-source.zip` | Node 22 下执行 `npm run build`、`npm test`；包含锁文件和已固定来源的 Three.js。 |
| `releases/chroma-current-opening-evidence.zip` | 原版卡住、修复后双档的实际截图、触点轨迹、规则事件与入口回归报告。 |
| `releases/SHA256SUMS`、`releases/manifest.json` | 压缩包 SHA-256、字节数及文件级清单；在 `releases/` 执行 `sha256sum -c SHA256SUMS`。 |

规则与浏览器验收独立运行。打包后可用 `node tools/opening-browser.mjs --baseline` 重跑原版卡点，用 `node tools/opening-browser.mjs` 重跑解压离线包；使用系统 Chromium 或设置 `CHROMIUM_PATH`。验收报告分别位于 `evidence/opening-before/report.json`（原版）、`evidence/opening/report.json`（修复后）、`evidence/breakwater/report.json`（2v2）及 `evidence/import-browser.json`（V9）。浏览器证据使用 Chromium 移动视口及 CDP 触控，不能替代本机 Edge 或实体手机；对照组是由上传源码还原的原版构建，不声称运行了用户报告的独立 `fa320…` ZIP。当前工作未触发自动或公开发布。
