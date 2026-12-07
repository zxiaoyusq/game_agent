# Color War · R1 竖屏构图与色彩复验

- 独立代码迭代，输入 SHA-256 `5d664cbd4e1e09b111ea417c2aa0679a9c7c1ff2b646ed561a3b93f9a9fb8a2f`。工程证据：`src/index.html` → `src/opening.js` → `src/sea-view.js`，使用原有随包 Three.js 0.170.0、WebGL 2 和 npm 构建；不迁移引擎、不引用旧版工件、不公开发布。
- `src/sea-camera.js`：仅在训练开局竖屏拉近、提高俯角，按纵横比调整画面中心；首中后留足反馈时间再过渡到原取景。横屏和非训练投影保留。`src/launch-art.js`、`src/sea-view.js`：训练近海由灰绿转为明亮蓝青，远海与背景颜色同步；提高头盔、背装上的蓝/珊瑚红队色比例，不改模型体积、骨骼、喷嘴或玩法墨迹。不引入新 HUD、装饰或文字。
- 除以上表现文件外不改 `src/`。规则、输入、HP、命中、物理、存档及隐藏状态的实现和后续模式文件不变。验收工具在 `tools/`，接入原 `scripts/import-check.mjs`；未替换原 npm 用例。
- `releases/color-war-r1-offline.zip`：解压后用任意本地静态 HTTP 服务打开根 `index.html`；不是 `file://` 入口。`releases/color-war-r1-source.zip` 为源码包。`evidence/package.json` 记录包大小、哈希和解压逐项核对。`releases/color-war-r1-portrait-evidence.zip` 是长局套件之前单独生成的证据包；含三个视口各两版本、两个时点的 PNG、触摸及哈希报告。`evidence/portrait-compare/report.json` 记录 Chromium CDP 真实触摸事件、固定步进、动作轨迹、规则状态和画面指标；`evidence/r1-after/report.json` 另记自然时钟开局。基线从本次候选静态目录私有复制并反向还原三个展示文件，逐个与本轮编辑前 SHA-256 对照，不用更早的原版资源。
- 全套长局独立记录在 `evidence/r1-regression.json` 和 `evidence/launch-suites.json`，不作为已归档候选的前置条件。以这些报告的明确状态区分已通过、失败和未完成。软件 WebGL 的浏览器验收不代表物理手机性能、硬件触摸或宿主平台实测。
