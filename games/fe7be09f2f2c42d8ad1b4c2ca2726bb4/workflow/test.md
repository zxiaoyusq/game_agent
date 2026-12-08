# Neon Substation｜独立测试验收（attempt 1）

**结论：核心玩法与交付包通过，本版整体验收未通过。** 清行反馈在失焦中断后留有过期 HUD 高亮。返回代码与集成阶段修正后再验收；本轮未修改游戏、原测试、引擎、美术或发布配置。

## 未通过项 NS-QA-01：清行结束后 Lines 高亮残留

- 环境：Chromium 153.0.8010.12，1280×720、zh-CN、正常动画速度。进入 `How to Play`，真实触控点按 `Drop`；在清行的末段、`Lines` 已开始发光时，隔离页面派发 `blur` 模拟失焦。等待 320ms 后检查 `#lines`。
- 预期：清行窗口收束，HUD 恢复常态；实际：`#lines.flash` 仍存在。仅证实表现残留，未观察到重复计分、丢档或无法继续。证据：`evidence/test-supplement.json` 记录 pulse 逐帧状态、`flashAfterBlur: true` 与失败断言，截图 `evidence/test-interrupted-pulse.png`。
- 定位：`public/app.js` 的 `freeze()` 调用 `show(after)`，该函数清空 `fx`；`frame()` 仅在 `fx` 存在时更新高亮类，因而跳过收尾。建议统一清理退出动画时的 HUD 状态，不重新执行消行事务。复验时要命中发光窗口，覆盖练习和正式局暂停/恢复，并保留正常完成动画的对照。

## 本轮执行与证据

| 命令 | 退出码 | 观察 |
|---|---:|---|
|`npm run build`|0|校验两项美术指纹及引擎文件，最终 `dist/index.html` 连同依赖共 1,182,138 字节，小于 10 MB。|
|`npm test`|0|8/8：种子与七袋、1–4 行守恒及跨级、非法横移、接地锁定、练习和隐藏区结束、坏局面。|
|`npm run check`|0|从最终 dist 子路径起服，真实 Chromium 点按、触摸及键盘输入；桌面正式局清一行得 100 分，三视口均完成练习、入局、暂停刷新、续局、堆顶及两次重开。写失败阻止退出、恢复写入后可退出。页面及控制台错误列表为空。|
|`node scripts/test-delivery.mjs`|0|将已有 `releases/source.zip` 解至独立临时目录，直接 `npm run build`；复建、解包的 `releases/play.zip` 与最终 dist 共 9 个文件路径和 SHA-256 均一致。没有重打包。|
|`node scripts/test-supplement.mjs`|1|三个视口正式局按钮尺寸、边缘命中、方格比例、反复模拟失焦无粘键、未知版本禁续局并保留可验证纪录通过；动画中断断言失败。|

补测初次从正式局直接注入坏档后刷新，退出时正常自动保存覆盖了夹具，未测到坏档。仅修正新增的补测脚本，从 `Save & Exit` 返回主页后再置入坏档；已在修订后重跑表中全部验证。该夹具问题不计为游戏缺陷。浏览器及临时服务在脚本结束时关闭。

## 实际呈现与平台

- 1280×720 桌面、390×844 竖屏、740×360 横屏均观察到 `Cocos2d-JS v3.12`、`Substation` 场景、真实 DrawNode 和非空绘制缓冲。板宽高按引擎设计转换，格宽高比例误差小于 2%。三视口 Drop 高分别 45/44/44 CSS px。`evidence/browser.json`、`evidence/test-supplement.json` 含实测数据。
- zh-CN 下 `lang=en`，首页、练习、暂停、结算、操作名称与坏档/写失败提示为英文。局内截图显示切角模块、断线落点、盘侧负载刻度及同源预告；素材无烘焙文字。见 `evidence/phone-playing.png`、`desktop-first-line.png` 及各视口 `*-over.png`（均在 evidence/）。
- 正常速度桌面教程硬降：本轮 CDP 连续录屏取帧 `evidence/line-0.jpg` 至 `line-16.jpg`，时间戳索引 `evidence/line-frames.json`，跨度约 266ms。对照第 3、7、13 帧，底行扫光由短变长后消失，转为 `Line online`，分数仍为 100；正式局另测，未用夹具注入成绩。

## 取舍、来源与可复现性

承接原型的单人无尽、原创程序化电网终端、默认英文和代码阶段的独立 Cocos2d-html5 3.12；不套用关卡求解、不把旧报告当本次验证。本次无用户指定参考素材，`read_reference("")` 仅核对资料目录。依据：`workflow/prototype.md`、`workflow/art.md`、`workflow/art-manifest.json`、`workflow/art-preview.html`、`workflow/code.md`，两份已选 `casual-game-production/SKILL.md` / `cocos-game-production/SKILL.md` 及冻结 `genre/docs/general.md`、`framework/docs/web-common.md`、`framework/docs/cocos-web.md`。

引擎来源记录为官方提交 `4e9596e72a389b8f0502fffbd4cd75d397bdeb2c`，本轮离线校验 vendor 运行时 SHA-256 `80201cf655a554c33e1836e8cac3dc573ab2180846db6682e83949c9ac81ae9c`，未重新联网获取引擎。美术母版 `assets/substation-plates.js` 随最终构建交付，哈希与交接清单一致。最终工作区源码指纹（含新增两份验收脚本）`25e8a13456f88dd388989fe21c266addac9aa0675169c656b8a1339a0fec518f`；平台构建指纹 `cc719e2ff21fe53bd20bdf40b07e2c324c02c7ab57aa397b7f66969715341ee8`。逐文件与 ZIP 哈希见 `evidence/test-delivery.json`；原有源码 ZIP 不含本轮新增补测脚本，其游戏构建一致。最终检查后未改 dist。

**边界：**真实运行的是桌面 Chromium；手机尺寸与触摸为模拟，失焦时机为事件模拟，不是真机系统挂起。未测 Safari、iOS/Android 真机、减少动态效果的完整流程、长时内存或真人首玩体验。当前包只作为待修复版本和复现依据，不作为验收通过的发布版本。
