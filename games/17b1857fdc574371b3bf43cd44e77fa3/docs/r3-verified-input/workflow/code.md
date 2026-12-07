# R3 · Color War 大厅与三方实局

## 范围与工作副本

- 输入：`c1ef64f6f5b53027169c6e7b98f0301a1d2e5ffc0d9d380a867a1236ebe363ec`，请求记录为 174 个文件。沿用原 HTML/CSS/ES Modules、Three.js r170、原 WebGL 场地与原 vendored MIT 许可。无外网运行依赖，无公开发布。
- `src/modes.html` 的原正式模式页新增 `Color War Lobby`，新玩家仍从 `index.html` 进入原海上训练。旧完成标记仍按原逻辑回到原模式页。原三方按钮保留旧结果和重开，Duel、Breakwater Run 与重训入口仍独立。
- `src/reference-lobby.html` / `src/reference-lobby.js`：大厅的 Battle 展开选择，只有真实 Team Brawl 卡片激活向 `src/lobby-match.js` 发起会话内、一次性直开。两个锁定卡仍为原生 disabled；拼接 URL 不产生启动意图，也不写训练标记。不添加样例运营入口。禁用会话存储时卡上反馈，可回原模式选择页手动开局。
- `src/main.js` / `src/battle.css`：沿用场地、30 Hz 规则时钟、三队分数、输入和战斗；大厅路径的 HUD 强调规则时间、队色和车组人数（从实际阵容读取，暂退成员仍计为该组成员），未改双摇杆及 Dive 命中尺寸。大厅和旧候选结果测试仍使用原 Three.js 画面。
- `src/trio-debrief.js`：在终局消费当前轮真实规则结果与九个车位的统计。按终场领土排队伍，队内按真实累计涂色格次数排序；同值并列，展示顺序按原队伍/车位编号稳定处理。累计涂色次数可含重复抢占，不等同队伍终场占格。`You` 与其他车组的编号和实局战斗提示一致。到时终止，平局无加时。同一轮仅打开一次独立结果视图；重开走正常倒计时，返回使用同源大厅链接。奖励规则待定，无奖杯增减、没有虚构奖励或新存档格式。

## 与 R2 隔离的对接口

本轮不修改 `src/opening-rules.js`、`src/opening.js`、`src/index.html` 或开局画面。将来 R2 合入时，最小对接是在真实规则从非 `complete` 进入 `complete`、且原训练标记写入后，将原「Continue to lobby」链接设为 `./reference-lobby.html`；若需要旧完成玩家直接进入大厅，再在原完成标记判定分支改同一路径。保留 `?practice` 原分支。不要从教程发出 Team Brawl 启动凭据，也不要用 URL 伪造完成或胜局；教程结束与普通局的报表互不相干。

## 验收与交付路径

- `tests/reference-lobby*.mjs` 保留 R3A 三视口、输入、锁卡、样例阶段截图、数据契约；只替换需求明确变更的 Team Brawl 交接断言，并验证拼接 URL 不直开。`tests/trio-debrief.test.mjs` 增加按规则自然产生的平局、胜局和实际统计排序测试。
- `tools/r3-browser.mjs` 用真实点击和触摸，从固定离线 ZIP 提取目录运行三视口；不改实局时钟、不注入结果。报告 `evidence/r3/browser.json`，截图 `evidence/r3/`。旧回归使用原有脚本；`evidence/pontoon-final.json` 记录分项。
- 原构建为 `dist/`，工厂预览 `.game-agent/build/`；原打包器输出 `releases/chroma-current-offline.zip`、`releases/chroma-current-source.zip`；`evidence/package.json` 记录哈希、尺寸和逐项解包校验。工厂长检查未跑到证据打包步骤，未生成证据 ZIP；使用下列散件。未发布。

## 实际执行结果

| 检查 | 状态与证据 |
| --- | --- |
| `prepare_import_browser` | 首次工具报错，第二次成功并提供 Chromium。 |
| `import:build` | exit 0，Node 22.23.3，42 个文件 / 1,510,227 B；构建 SHA-256 `158fbbff601ee38c1e6754a0c92d393f98828d36445b3ce8d99ed54b1c72a40a`。`evidence/build.json`。 |
| `import:test` | exit 0，52/52；保留输入 50 项测试意图，新增两个自然终局规则测试。旧候选三视口报告 `evidence/r3a/browser.json`。 |
| `import:check` | 工具返回通用错误，无成功退出记录。原始汇总 `evidence/pontoon-final.json` 停在 `running`；下列分项按各自落盘结果判定。 |
| `r3LobbyAndRealTrio` | 通过。从离线 ZIP 解包运行，通过 960×540、360×640、390×844 的大厅、选卡及 HUD 检查；390×844 通过真实触摸验证双指移动和喷射、Dive 回墨、暂停冻结，并用正常时钟完成 174 秒规则局（浏览器墙钟约 181 秒）。终局 tick 5220、0:00，终场占格 61 / 188 / 169，总数 418，与规则快照及战报一致。验证结果不重复提交、通过 Ctrl-click 打开真实返回链接并加载大厅（保留同一结算页以继续测重开）、实际重开并回到正常倒计时、旧完成标记未改变。无快进、无实局数据注入；浏览器仅预置旧标记测试读取。`evidence/r3/browser.json` 与 `evidence/r3/*.png`。 |
| `opening`、`breakwaterFull` | 通过，分别见 `evidence/opening/report.json`、`evidence/breakwater/report.json`。 |
| `graphicsAndFocus` | 通过，键盘菜单及 opening、Breakwater、trio、Duel 的基础 WebGL 丢失与恢复通过；Duel 冻结 tick 5，恢复后到 11。`evidence/pontoon-recovery/report.json`。 |
| `duelTouchRecovery` | 强化项未通过。防误触场景保持暂停；随后真实触摸恢复并移动（tick 9→14）。额外循环的第一次 Pause 收到可信 pointerdown/up，trace 无 click，等待重新暂停 30 秒超时，未完成后续 Enter / Space / mouse 分支。根因未确定，不把此结果归为基础 WebGL 恢复失败，也不以基础通过代替强化项。`evidence/duel-recovery/report.json` 与同目录失败截图。 |
| `v9ShortAndFull` | `evidence/v9-all.json` 停在 `running`。已落盘 9 项通过：三个 edge 视口、desktop、newcomer-west、west/east replay、retreat-and-return、inklock-390；未取得后续长局和完整 Duel 的该套件结果。 |
| `matchedPerformance` | 候选采样完成；390×844 / 360×640 的候选帧间隔 P95 分别约 50.1 / 50.0 ms。没有原版运行目录，`meetsP95` 为 `null`，不判性能对照达标。`evidence/pontoon-comparison.json`。物理低端设备、AHA 宿主未验。 |

## 固定交付物

| 路径 | 大小 / SHA-256 |
| --- | --- |
| `releases/chroma-current-offline.zip` | 349,701 B（低于 10 MB），解包 1,510,227 B；`5935d2086b74d3afba0cd21462452e028b0be51c81679382a5fa1fafae9cfc67`。42 项逐文件哈希与 `dist`、`.game-agent/build`、`evidence/extracted-play` 一致。解包后本地 HTTP 打开 `index.html`，不使用 `file://`。 |
| `releases/chroma-current-source.zip` | 1,659,987 B；`899b578e27cd43095ffcdcae0aac3d2de67278ec293c4d0f4d1f54c595cb8dea`。保持打包时源码与测试的快照不变；ZIP 内工作记录是验收前版本，最终记录以此 `workflow/code.md` 为准。 |
| `releases/SHA256SUMS`、`releases/manifest.json` | 实际两份 ZIP 的校验和及交付清单；不将未完成的工厂检查标为通过。 |

与冻结输入比较：工程交付变更新增 4、修改 8、删除 0；教程规则/渲染、`src/index.html`、三方规则与原许可未改。不计本次对话恢复记录和验收报告等工程外文件。未合入 R2、未开启公开发布。
