# Neon Substation｜代码与集成交付

入口 `dist/index.html`。`releases/play.zip` 是可部署的试玩包（237661 字节）；`releases/source.zip` 含源码、引擎、锁文件、上游母版和重建脚本（264569 字节）。将试玩包解压到同一静态目录，通过 HTTP(S) 访问入口；模块脚本不以 file:// 双击作为运行契约。未更改发布配置。

## 依据与取舍

用户没有指定参考游戏文件；`read_reference("")` 仅列公共目录，未采用其中素材。实际读取两份已选 Skill、`genre/docs/general.md`、`framework/docs/web-common.md`、`framework/docs/cocos-web.md` 及 `workflow/prototype.md`、`workflow/art.md`、`workflow/art-manifest.json`、`workflow/art-preview.html`。承接单人无尽刷分、首次练习、原创变电站绘制与默认英文，不引入外部字体、联网排行榜或音频。

引擎选型是本轮 AI 决定：采用官方 Cocos2d-html5 3.12，不声称使用 Creator 3.8.8。官方标签 `Cocos2d-html5-v3.12` 对应提交 `4e9596e72a389b8f0502fffbd4cd75d397bdeb2c`。逐文件 raw 请求连接重置，改用该提交的 codeload 归档，正确解析长路径后按官方 moduleConfig 展开 `shape-nodes` 及其 `core` 依赖。实际归档 SHA-256 `5fd50e71377556defdc56ba15fdfb93eb5cdca0e6605bf6028611e7ed806cf6c`；75 个源文件构成的运行时 SHA-256 `80201cf655a554c33e1836e8cac3dc573ab2180846db6682e83949c9ac81ae9c`。完整来源及顺序见 `vendor/source.json`，重取脚本 `scripts/engine-archive.mjs`，常规构建使用包内 vendor，无需在线获取引擎。此前 dist 单列无扩展名 LICENSE 被发布规则拒绝；最终保留运行时内嵌许可、源码包独立许可，不再额外复制到 dist。

## 实现

- `public/rules.js`：10×20 可见格及两隐藏行、七袋、顺时针踢墙、重力/接地计时、硬降、同步消行计分、等级和堆顶结束。锁定与动画分离。
- `public/view.js`：Cocos 的 Scene、DrawNode、Director 与逐帧更新。绘制 `public/assets/substation-plates.js` 的盘面、刻度及活动/固定/落点母版；盘外预告与馈线签章由同源指令转 SVG。上游预览是设计对照，不打包。硬降、锁定和清行读取快照，减少动态时去尾迹、不扫行。
- `public/input.js` 映射鼠标、单指和键盘；`public/index.html`、`style.css` 实现响应布局与英文按钮。`public/app.js` 管理首页、练习、消行窗口、正式局、暂停和结算；`storage.js` 管理版本化本地快照。刷新后由 Continue 打开暂停盘面，写失败不假报成功。

## 本次最终验证（attempt 1）

|命令|退出码|证据|
|---|---:|---|
|`npm run build`|0|展开 1182138 字节，低于 10 MB；核对引擎与上游清单指纹，文件清单见 `evidence/build.json`|
|`npm test`|0|8/8：发袋、单至四行压实/跨级、非法移动、锁定、练习、隐藏区结束、坏档字段|
|`npm run check`|0|Chromium 153.0.8010.12 通过局部静态服务访问 `/arcade/ns/index.html`，正常关闭；中文 locale 下运行英文界面，1280×720 鼠标键盘、390×844 与 740×360 触屏模拟均完成教程首消、开始、暂停刷新、继续、堆顶及重开|

正式局另通过真实按键完成首消，实得 100 分，未注入结果；桌面模拟存储写失败后确认留在暂停页，再恢复写入。重复两轮重开后活动场景仍为 `Substation`，含一个真正的 DrawNode，运行版本为 `Cocos2d-JS v3.12`。三个视口 Drop 的实测高度为 45、44、44 CSS px。无检测到的页面或控制台错误。见 `evidence/browser.json`、`desktop-first-line.png`、各视口 home/training/playing/over 截图；`evidence/line-frames.json` 索引正常速度教程首消连续帧。回读桌面首页与手机局内截图核对了实体、断线落点和按钮位置。

最终源码指纹 `03ef8797ccd42582774999fc18500eaa1676588560e542063d06684bd8b10935`，构建指纹 `cc719e2ff21fe53bd20bdf40b07e2c324c02c7ab57aa397b7f66969715341ee8`。验证后仅打 ZIP 和写交接报告，没有重建或修改 dist。试玩 ZIP SHA-256 `1efba82cf382c08a0abd3d7829c1ed12660f8513ae40e82574d9c79ac8d68fb2`，源码 ZIP `117528a1689b036cff29785990acb230c6a3178689ddaaf626ea10333580e384`。

## 边界

这是代码阶段的集成回归，不是独立测试阶段确认。未进行 iOS/Android 真机、Safari、Creator 编辑器、原生包或真人易用性测试；节点复用检查不等于长期堆内存分析。源码 ZIP 的独立清洁目录复建、更多边缘输入及后台反复切换留待独立验收。