# 海事检修浮台 · 代码与集成

本轮为上传工程工作副本的私有候选，不自动发布、不公开发布。原包实际为 npm Web / Three.js 0.170.0；继续使用原语言、路径、构建方式与存档键。

## 可回滚映射

- `src/maritime.js`：共同美术层，圆角船体/机柜、安全边条、海面与防滑甲板、蓝菱红圆识别、低多边形安全帽和双款喷墨工具、检修舱开口与航标实充反馈。`sea-view.js` 和 `sea-model.js` 接入；碰撞和喷口坐标以原规则为准。
- `src/maritime.css` 由 `index.html`、`sea.html`、`modes.html` 引入。`opening.js`、`input.js` 仅让首步右摇杆可以试拨并在解锁前清除试拨，不提前喷墨。`main.js` 仅整理 Ready 选择器，保留海上 2v2、三方、Duel Trial、重练入口与既有焦点。V9、墨闸和三方局内美术不改。
- `tools/maritime-baseline.mjs` 从完整包重建本次上传原版，核对八个回写路由文件的改动前 SHA-256。其余运行文件照抄；删除新增的两个独立美术文件即可还原运行资源。规则、碰撞、相机、教学时序、存储键不改。
- `tools/opening-browser.mjs`、`tools/sea-recheck.mjs` 和 `scripts/import-check.mjs`：对照、回归、合包。 `scripts/pack.mjs` 排除原始观察图片（保留原工作区，运行包及重建源码包不纳入）。
- `workflow/art-license.md` 记录所有本轮原创派生场景、纹理、人物和界面素材及许可。原生渲染、无新增远程依赖。

## 交付和核对方式

- `releases/chroma-current-offline.zip`：解压后用本地 HTTP 服务打开普通 URL；需 WebGL 2，不需 WAN。`releases/chroma-current-source.zip`：保留锁文件及 vendored Three.js，Node 22 下 `npm run build` 重建，`npm test` 跑规则回归，`npm run pack` 验证逐项解压。
- `releases/chroma-current-opening-evidence.zip`：实际运行图与报告；`releases/manifest.json`：三包的逐文件字节数和 SHA-256；`releases/SHA256SUMS`：整包校验。
- `evidence/maritime-comparison.json` 对照同浏览器、同视口和同机位逻辑。对局对照按实际蓝方命中红方事件截取，连续实操轨迹和精确 tick 可能不一致；报告保留实际机位与位置，不能当作像素级 A/B。截图不嵌入游戏、不替代实玩。
- `evidence/maritime-before/report.json`、`evidence/opening/report.json`：普通 URL、清洁会话、可信双指、左/右偏轴通过、真实命中、存档重开与重练。角色尺寸采用像素差有效包围盒（不含阵营地圈），触控安全区按 DOM 实测矩形；对局相机安全区另见 `evidence/{breakwater-before-maritime,breakwater}/report.json`。
- `evidence/v9-short.json`：固定 V9 短回归、三方模式与墨闸；`evidence/import-browser.json` 汇总。工件生成前核对构建树与 ZIP 解压树内容。

## 验收口径和局限

Chromium SwiftShader 软件渲染；报告区分浏览器 rAF 帧间隔和 `renderer.render()` CPU 提交时长，并记录 draw calls。非 GPU 计时，不外推低端真机。正赛完整长局、物理手机性能及全模式视觉补齐留待后续。截图对照以不改游戏状态的采样与真实输入为准。
