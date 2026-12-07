# 潮汐小筑 · Tideglass Courtyard

原创离线合成与庭院修复游戏。试玩：解压 `releases/tideglass-play.zip`，打开其根目录的 `index.html`，也可用本地静态 HTTP 服务访问 `dist/`。不要从 ZIP 预览里运行。存档依赖浏览器允许在同一路径或来源使用本地存储；移动文件或切换浏览器不保证迁移。请勿同时开多个标签操作同一存档。

## 开发与验证

使用支持 Node.js 测试运行器的 Node 20+，在源码目录依次运行 `npm ci`、`npm run build`、`npm test`、`npm run check`。浏览器检查需要 Playwright 可启动的 Chromium；可用 `npx playwright install chromium` 安装测试浏览器，或以 `CHROMIUM_PATH` 指定现有 Chromium。构建和游戏不依赖浏览器测试包。检查会启动和关闭临时本地服务器，生成 `evidence/` 和 `releases/`，不会上传或发布。

- `src/content.js`：合成链、供给、订单、修复和里程碑配置。
- `src/rules.js` / `storage.js`：纯规则与双槽存档；`ui.js`、`input.js`、`main.js` 分离绘制和输入。
- `public/assets/tideglass-art.js`：原创程序化美术及本地图片的唯一覆盖表。更新美术时同步上游清单 SHA-256；构建校验清单。
- `workflow/prototype.md` 与 `workflow/art.md`：规格和资源接口。
