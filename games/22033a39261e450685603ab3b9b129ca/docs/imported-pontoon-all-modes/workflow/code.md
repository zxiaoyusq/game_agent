# Chroma Current · 海事检修浮台 · 独立代码交付

在上传的 Node 22 / Three.js 0.170.0 工程上改动，不迁引擎，不替换规则。保留 30 Hz、原视口内部分辨率与相机、键鼠和多指输入、三队/双人/训练/墨闸、原有完成存档键。没有公开或自动发布。

## 实际改动与观测点

- `src/sea-ink.js`、`src/sea-view.js`：仅普通红蓝对局由每次领地变更重画 768×1152 Canvas、上传和生成 mip 改为静态笔印图集与动态顶点/UV 更新。按真实网格刷出双层色和高光，通过真实甲板/遮挡边界裁墨；保留开口训练的连续底漆、原喷口和粒子。甲板使用共享材质、共享原几何的空间实例批次；以包围盒和视锥跳过整批画面外装饰，跳过画面外粒子提交，不跳过其寿命；水面在不透明甲板之后提交。没有降低像素比或模拟频率。
- `src/view.js`、`src/docks.js`、`src/ink.js`：三队与 Duel 改为同系原创动态海面、浅色防滑甲板、海工设备涂层、作业艇瓷白部件和挡风镜。保留原地图/碰撞、轻型服务艇外包络、队色及 ◆●▲、喷射与墨闸灯条反馈。没有从外部作品提取素材。
- `src/main.js`、`src/modes.html`、`src/maritime.css`、`src/sea.js`：共用仪表语言覆盖 HUD、指令、墨闸、暂停、结算、图形恢复。触屏大厅焦点为红蓝常规入口，实体键盘首选仍为三队，Tab 可访问其他入口；快捷入口仅在有其他真实键盘焦点时退为次要样式。首进继续只显示当前提示和操作区。WebGL 恢复等待 Three 重建再绘制。

## 性能证据与因果限度

- 对原导入运行复制 `.game-agent/build` 后执行同机前测，记录 `evidence/pontoon-before.json`（Chromium 153.0.8010.12、ANGLE/SwiftShader Vulkan、DPR 1）。390×844 正常 p50/p95 133.3/350.0 ms，360×640 为 66.7/283.2 ms。只冻结诊断分支的墨更新为 33.4/100.0 和 33.2/66.6 ms；隐藏墨层但仍做 Canvas 工作 p95 仍约 233 ms。隐藏甲板后 p50 三角形约从 11.6k 到 5.4k；粒子单因素在两视口差异不稳定。以上不是原工厂旧数据，也不是硬件性能。
- `evidence/pontoon-comparison.json` 为交付时同浏览器内串行配对，普通入口按同一双指位移，取真实对局 tick 35–135 的 rAF 统计；另用全新上下文走普通根 URL 测实际首次移动超过 0.15 米。2v2 首动数据另含三秒模拟倒计时、导航、输入和观测调度。`renderer.render` 墙钟耗时只有 CPU 提交与可能的排队阻塞，不等于 GPU 时间；没有 GPU timer/readback 干扰测量。三角形、draw calls、纹理与几何数量从 `renderer.info` 采样；JS heap 是浏览器估算，不是 VRAM。逐帧、区间、两种首动分别见 JSON。历史工厂 133.4 ms p95 不作为异机直接比较；优先对本次同机旧实现。`evidence/pontoon-final.json` 单列性能阈值结果，不把回归通过当成性能达标。

## 交付与复验

- `releases/chroma-current-offline.zip`：仅 `dist/`，解压后用本地 HTTP 服务打开目录根 URL；不要用 `file://`。对 `dist`、平台暂存和 ZIP 解压目录核对文件集合和逐文件 SHA-256。ZIP 及解压运行内容分别限制在 10,000,000 B。
- `releases/chroma-current-source.zip`：源码、锁文件、原测试和新增浏览器脚本、许可。Node 22 运行 `npm run build`、`npm test`；平台入口为 `scripts/import-check.mjs`。独立环境需安装 Chromium / Playwright；对照原版时把原上传包实际构建复制至 `evidence/pontoon-before-web/`，并保留原始上传摘要。测试和报告依赖不在离线运行包内。
- `releases/chroma-current-state-evidence.zip`、`releases/manifest.json`、`releases/SHA256SUMS`：同一次验收生成，报告套件状态、保存的截图及可逐件核对的哈希。`evidence/opening/report.json`（双竖屏普通首进、目标、左右偏移、完成、读档、重练）；`evidence/breakwater/report.json`（真实触控、作战、暂停、自然 1800 tick 与重开）；`evidence/v9-all.json`（三队及墨闸、Duel、结算和重开）；`evidence/pontoon-recovery/report.json`（实际 WebGL 上下文丢失及恢复、桌面焦点）；`workflow/art-license.md` 记录来源。请以 `evidence/pontoon-final.json` 和平台最终命令退出码区分通过、失败和未执行；文件未生成不是通过。
- 实体低端设备、实体触屏焦点、实体 ≤7 秒首动、AHA 宿主未连接，Chromium 触控与软件渲染不能替代。若 p95 未达标，下一步做交错多轮同宿主采样，并分离帧上传、像素覆盖、提交和 GPU 时间；先判断剩余开销，再决定下一轮批次或材质路径，不删规则和效果。
