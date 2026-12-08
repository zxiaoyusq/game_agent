# Neon Substation

独立 Cocos2d-html5 Web 游戏。Node 22：`npm ci` 安装锁定的 Playwright，`npm run build` 从随包 vendor 和 public 离线生成 dist，`npm test` 验证规则，`npm run check` 自动起停服务并操作 Chromium（可设置 CHROMIUM_PATH）。将 dist 内容部署到静态服务器任意目录，打开 index.html。浏览器端无需联网。`node scripts/release.mjs` 需要 zip 命令。

官方引擎来源与模块顺序见 vendor/source.json，许可证见 vendor/LICENSE 及源码头。可选 `node scripts/engine-archive.mjs` 从锁定的官方压缩包再生成引擎；正常构建不下载引擎。`public/rules.js` 为规则真源，存档仅保存在当前浏览器。键盘方向键移动、旋转、软降，Space 硬降，Esc 暂停；亦可使用屏幕按钮。
