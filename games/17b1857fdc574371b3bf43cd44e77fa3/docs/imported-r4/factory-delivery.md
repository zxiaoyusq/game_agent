# ColorWar R4 隔离集成候选 · 代码交付

本轮在上传工程的工作副本中完成，未公开发布。运行入口是离线包内 `index.html`；用本地 HTTP 静态服务访问解压目录，无需外部素材或脚本，WebGL 2 必需。技术栈沿用原项目 ES modules 与本地 Three.js r170。

## 改动与保留范围

- `src/index.html`、`src/opening.js`：真实过关按钮和已通过教程的正常入口均到 R3 大厅。`?practice` 不清除也不预填存档。未改教程规则、触控模块、教程摄像、角色、场景及存档实现。
- `scripts/r4-lobby-assets.mjs`：构建时逐文件比对冻结 `docs/r3-verified-input/transfer-manifest.json`，只把八个明确列出的大厅、舞台、图标、图案及一次性同标签启动模块装入 `dist`。六个保持原字节，HTML/CSS 只加旧模式、重练导航；编辑入口为冻结参考文件与构建增量 `src/r4-lobby-links.css`。没有把 R3 的 `main.js`、`modes.html`、`battle.css` 或其他旧规则直接覆盖当前基座。原始 `docs` 文件全数写入源码 ZIP；当前副本 `docs/imported-exchange/`、`docs/imported-portrait-pass/`、`docs/imported-r2/`、`docs/imported-saltglass/` 没有可见文件，未补造遗漏的历史报告；R3 清单所列历史 `workflow/code.md` 不在 `docs/r3-verified-input` 中，本报告是新文档。
- `src/main.js`、`src/modes.html`、`src/battle.css`、`src/trio-debrief.js`：仅经真实 Team Brawl 入口的三方局启用 R3 HUD 和详细战报；队员数读取现有参赛者，领地、名次、个人涂格数取自然结束快照。移动端战报按队叠放，名单逐行，姓名和数值分列。奖励仍标注待定，锁定模式和未接入服务没有伪造数据或解锁。旧模式入口及结算路径保留。
- `src/restored-resume.js`：仅在 Duel 的 WebGL 恢复后且暂停、页面可见且聚焦、按钮可用的条件下接受有效可信单指触摸，避免依赖后续 click；普通暂停继续用原生按钮，键盘激活保留。
- `scripts/build.mjs`、`scripts/pack.mjs`、`tools/zip-{bytes,path}.mjs`：ZIP 条目使用标准正斜杠，使用原生 `resolve/relative/isAbsolute` 判断解包根路径；拒绝逃逸、跨平台危险别名和重复项，保留 CRC、逐文件 SHA-256，并比对长度。没有实际 Windows 主机；在 Linux 运行 Node `path.win32` / `path.posix` 端到端路径例，包括正常嵌套写入路径、重复、大小写别名和逃逸拒绝。Windows Node 22 的原生命令尚未复跑。

## 冻结交付与命令结果

| 路径 | 字节 | SHA-256 |
|---|---:|---|
| `releases/color-war-r4-offline.zip` | 376,553 | `7ba415586b31fc99e03ac11669a3097f162089f43d4099fa1773ebfcf226f9af` |
| `releases/color-war-r4-source.zip` | 1,762,109 | `25d1ed1378a4a884f98da8568e816b32d0ed98471f79c0ef213c98ece9144ebe` |
| `releases/color-war-r4-evidence.zip` | 9,849,615 | `3722f442544f83b7a6bfd410ba77af41c8a451f6934c407776b3ebb9b4dff61e` |

离线包 53 项，解包 1,573,458 字节；低于 10 MB。平台构建 SHA-256 `12a3a8590b356fdb9b310e1e3c9c45e9111fb2a85db41066394ef023a0c234b8`。最终一次源码修改后实际运行：Linux、Node v22.23.3，`import:build` 退出 0，`import:test` 58 通过（含既有测试）、退出 0，`import:check` 项目脚本与平台桌面/手机浏览器检查均退出 0。浏览器 Chromium 153.0.8010.12，软件 WebGL；检查前后核对源码 ZIP、离线 ZIP、源码逐项以及 `dist`、解压目录、平台暂存逐项字节。机器可读索引 `releases/color-war-r4-manifest.json`，逐文件索引 `evidence/package.json`。本报告独立于冻结源码 ZIP，避免写验收结果后重打源码包。

## 实际浏览器覆盖

| 项目 | 结果与原始证据 |
|---|---|
| 390×844 自然主链 | 干净 profile 从 `index.html` 信任触控自然通关（4 命中、1 击败、3 信号），从真实按钮同标签进大厅。Team Brawl 3×3，双触点移动/喷射，暂停冻结后继续，174 秒规则计时自然到 **5220 tick / 0:00**，从 Playing 到结果实测 181.694 秒；Amber 149、Coral 136、Teal 133。独立记录了出局后相隔 66 tick 复活事件。赛后按钮同标签回大厅、再开显示新倒计时。战报与真实数据逐项比对，390 和同一真实结算的 360 缩放布局均验证无姓名/分数挤换行。见 `evidence/r4-long/chain.json`、`trio-trace.json`、`report.json` 和 `chain-*.png`。 |
| 960×540 短链 | 干净 profile 真实教程胜利、进大厅、两张禁用卡实际点触无跳转、旧 Breakwater 真实开始且可移动、暂停后走 Mode Select、Duel Trial 开始与普通暂停/恢复、历史前进后退、旧三方入口、R3 三方真实进入对局并移动/喷射。短链不等待结算。见 `evidence/r4-short/`。 |
| 360×640 教程与双竖屏视觉 | 360 独立从清洁入口通关并验证再打开与重练；390 与 360 两个交火样本包含双方喷流、命中/松手、油墨铺设、下潜穿栅和出栅。见 `evidence/r4-tutorial360/`、`evidence/saltglass-exchange/`。 |
| 存档与重练 | 真胜写入 `chroma-current:sea-training:v2`，再次访问正常入口恢复大厅，重练与 Restart 不抹存档。独立旧档 profile 仅植入历史 `chroma-current:sea-training:v1=complete`；先按原兼容逻辑进入大厅，确认没有伪造 v2，再从 Practice again 真通关写出 v2，v1 未改。见 `evidence/r4-legacy/report.json` 与各自然教程报告。 |
| Duel 恢复（单列） | 390×844 进入正式 Duel；普通暂停冻结与恢复通过。用浏览器 `WEBGL_lose_context` 触发真实上下文丢失/恢复，不向游戏世界注入状态。验证按钮禁用、恢复前按下、移出、取消、多指、按钮失焦均不恢复；Enter、Space 原生恢复；恢复后重新触控移动。最小复现顺序：Duel Trial → Skip Tutorial → Playing → 丢失/恢复 WebGL → 可信单指按/放 Resume。最终 trace 中同一 pointer 13 在 `#action` 的 `pointerdown/up` 均可信，tick 6；**没有送达 Resume 的 click**，后续 click 被重定向到无 ID 元素时已 Playing 且 tick 为 7。没有声称本机完全没生成 click，也没有用旧 R3 报告当本次证据。见 `evidence/r4-duel/report.json` 的 `repro`、`nativeClick`、`recovered` 与截图。原 Duel 规则只有 traction，没有出局重生；实局复活证据属于三方。 |

自然教程与三方长局没有注入胜利、快进、改时钟或改比赛数据；读取 DOM 与只读游戏遥测。浏览器套件各自启动子进程、独立产出证据，单条超时不会丢弃其它已运行的证据。首次短链发现测试误把 Breakwater 开局当作已有暂停对话框；最终冻结版实际进局、移动、触控暂停再走原链接，重跑通过。

### 冷启动样本

无存档的新 Chromium profile，从发起本地正常入口导航到 UI 可接收移动、到可信触控后首次观测位移（包含自动化输入开销），每种 1 个样本：390×844 **511 / 678 ms**；360×640 **504 / 664 ms**；960×540 **527 / 642 ms**。该数据不是网络/真机 SLA。

### 未覆盖与局限

- **AHA（首次体验）**：有首次交火和首次潜泳的自动化画面、动作证据，无新手真人观察、理解度或留存结论。
- **1–2 GB 真机**：没有实际低内存 Android/iOS；软件渲染的 emulated viewport 不作 FPS、内存、热状态、耗电或真实触控延迟承诺。
- **其他未覆盖**：无 Windows 原生打包复跑、Safari/Firefox、Duel / Breakwater 完整浏览器长局结算、960 与 360 独立三方长局、详细战报的 Play Again 按钮回归（本轮跑的是同标签返回大厅并再开）、未恢复 WebGL 模式的穷举。旧规则覆盖来自原单测，不能替代这些实机/长局项目。未覆盖线上服务、奖杯规则或发布。
