# Safari Tiles · 草原连连看（动物 A 版）

这是配套的 H5 工程。本次仅修改 H5 展示、资源和构建验证，原有 Defold 源码、关卡表和存档键保留。美术来源及布局详见 workflow/art.md。workflow 中其他开发阶段记录属于改版前的工程历史。

## 试玩和发包

- Safari-Tiles.html 可单独用近期版本的 Chromium 浏览器打开，无需网络。浏览器按本地文件路径保存进度。改名或移动文件可能会生成新存档。
- H5 ZIP 的 index.html 在根目录。使用静态 HTTP 服务并为 .mjs 提供 JavaScript 类型。页面使用浏览器本地存档，也可在原有域名和路径下使用原存档。
- 在本工程根目录执行 node scripts/build-release.mjs <新目录> 生成精简发行版。交付包为减小体积，构建时通过环境变量 FFMPEG_PATH 指向支持 libvorbis 的 ffmpeg，将背景乐转成 32 kHz 单声道，18 个音效保持原文件。省略此变量会保留原始音乐。
- 如需重新生成单文件，在 scripts/offline 中运行 npm ci，回到工程根目录，执行 node scripts/offline/build-offline.mjs <精简发行目录> <新文件.html>。
- 生图原稿、输入参考、提示词以及切片脚本在 Monster-Duo-A-Art.zip 内，单独保存，不进入 H5 运行包。

## 回归

在 .game-agent/browser 内执行 npm ci 并安装 Playwright Chromium。将项目的 index.html、h5、vendor、public、defold、game-data 复制到 .game-agent/build 后，从工程根目录运行 node --test tests/*.test.mjs 和 node scripts/import-check.mjs。后者包含原始棋盘对照，所以应使用完整工程预览目录。

桌面及移动端测试采用 Chromium 与触控模拟。炸弹、火箭、限时等动效测试使用独立测试存档。主流程实录从空白存档按正常发牌通关教学与第一关、开箱和图鉴升级后进入第二关。录屏为无声视频，游戏中保留音乐与音效。

精简包可以独立执行以下脚本。录屏使用 FFmpeg，可通过 FFMPEG 环境变量指定路径。动效脚本沿用原关卡和操作，炸弹场景单独固定 Lua 测试时钟和随机种子，避免随机发牌没有两组普通配对。解锁测试独立重置上个测试升满的第二组卡牌。上述测试条件均未写入发行代码。

```sh
node scripts/capture.mjs <发行目录> <实录目录> --advanced
node scripts/verify-motion.mjs <发行目录> <动效记录目录>
node scripts/offline-check.mjs <单文件HTML>
```
