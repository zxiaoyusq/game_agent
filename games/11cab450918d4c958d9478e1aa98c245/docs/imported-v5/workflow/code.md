# Chroma Current V5 · 独立代码候选

## 候选与玩法

- 正常竖屏首页：**Three-Team Battle** 进入原创 Delta Docks，**Play** 保留 V4 Switchback Yard 双方试炼及教程。三方局为 Teal（玩家和 2 友军）对 Coral、Amber（各 3 AI）。沿用原输入模块、固定朝向的跟随取景、侧边夹紧与动态安全区；V5 用三角分布出生区、中路分隔与两侧掩体、原创六边形滑行器、队色＋菱形／圆形／三角形队标、两队离屏方向提示。保留现有静音，无新依赖、素材下载或存档。
- `src/trio.js`：540 个可涂格，每队开场占 9 格。默认 **174 秒（2:54，5220 个 30 Hz 步）**，另有不计入局长的 3 秒预备倒计时；约三分钟，给九名单位多次夺格、失地与回墨的空间，又略短于整 3 分钟。调整入口为 `TRIO_SECONDS` 或 `createTrio(id, seconds)`，不是自由跳时接口。每格一个所属队，同队多人涂到同格不重复计分；单一队可涂中立或抢敌地；同一步有不同队争同格时保持原色，合法喷射仍耗墨。最后一拍计入，按格数决胜，最高分并列即平局、不加赛；百分比以全部可涂格为分母。重开清空输入和统计、换局 ID、重建规则网格、单位、AI 计划和计时。
- 只有异队喷射并命中才降低牵引力；同 tick 对同一单位最多扣一次，命中来源优先最近，等距按固定单位顺序。每次损失 18，最大减速 28%，无伤害或击退，离开喷射后按原窗口恢复。独立 Dive：必须移动且在己色上，无有效瞄准；潜泳与回墨沿用 V4。`src/trio-bot.js` 用分流巡线、网格寻路、短周期选喷向和低墨回己色，同规则输出意图，不直接写分数。未加入地图目标、击败／复活、通路潜泳。

## 实际验证

| 验证 | 结果与证据 |
|---|---|
| `import:build` → `npm run build` | 退出码 0；`evidence/build.json` 含源码与运行时指纹；13 个文件随原构建暂存到 `.game-agent/build`；暂存构建指纹 `5c90042f07d3f0c3735a0623d9d17220390375e28f877cc6db0062ec559fa22b`。 |
| `import:test` → `npm test` | 退出码 0，18/18：12 条原 V4 用例、6 条 V5 用例；`evidence/rules.json`、`evidence/trio-rules.json`。包括双方/三方同帧抢涂、同队归属、敌命中与恢复、独立潜泳、最后一拍、二／三队并列、暂停、陈旧局 ID、重置与可复跑 AI 争夺。 |
| `import:check` | 退出码 0；项目详细记录 `evidence/portrait-browser.json`；平台另存的 `evidence/import-browser.json` 只是通用探测，不用于证明对局。Chromium 实际页面：360×640 从离线 ZIP 解包目录启动；390×844、540×900 从 `.game-agent/build` 启动。三视口均用 Chromium CDP 双触点并记录可信原生 Pointer Events，验证移动与喷涂同时生效、独立 Dive 回墨、取消后停止，检查模拟安全区和按钮尺寸。无页面或请求错误，拦截非本地网络请求。 |
| 390×844 完整 V5 | 正常入口开局，期间用触点走位、喷涂、Dive，并做暂停/继续；真实 AI 全场运行。快照记录三队各自覆盖敌色、8 AI 走位/喷涂、实战异队牵引力命中。未缩时或注入规则状态；实钟 176.802 秒（含验收交互及短暂停顿），tick 5220、0:00；Teal 58、Coral 174、Amber 308，中立 0，**Amber Wins**。Play Again 后验证 2:54、tick 0、9/9/9、原出生坐标、满墨／满牵引力、统计清空、无残留输入，随后实际再次进入 Playing。 |
| V4 双方回归 | 390×844 正常入口，能进入教程、跳过并开始 1:00 双方局；真实双指控制、Dive、AI 得分、双方分数、取消输入、暂停恢复、刷新回首页。完整 1800 步及其结算和规则重置由原 Node 测试复跑；本次 V4 浏览器运行未等待到时。 |

截图：`evidence/v5/mode-select.png`、`trio-{360,390,540}-playing.png`、`trio-spawn.png`、`trio-contest.png`、`trio-results.png`、`trio-restart.png`、`duel-playing.png`。逐秒规则快照、命中记录、输入采样、布局矩形与结果在 `evidence/portrait-browser.json`，不是画面模拟数据。

## 失败记录与复跑

- 初次调用 `import:test` 发生在暂存入口生成前，被工具拒绝；按构建 → 测试 → 浏览器顺序后通过。第一次真实浏览器运行在 `540 touch`、`controls()` 回墨增量断言超时：取 Dive 初样时已满墨（100），继续等待不可能增长。保留 `evidence/v5/failure-1.json` 及 `failed-1796091198447.png`。仅调整测试操作，先保持真实喷涂至墨量 ≤72，再触发 Dive；之后三条门全部通过。
- 运行入口：构建 `dist/index.html`；离线 ZIP 解到空目录，`python3 -m http.server 8080 --bind 127.0.0.1` 后打开 `http://127.0.0.1:8080/`。不支持 `file://`，需要 WebGL 2，无外部运行依赖。源码用 Node 22 执行 `npm run build`、`npm test`；装好锁定 Playwright 和本地 Chromium 后执行 `npm run check`（会按默认速度等待完整 V5）；`npm run pack` 复建两个归档。详情见 `README.md`。
- 离线包 `releases/chroma-current-offline.zip`：288,890 B，展开 1,366,314 B，均小于 10,000,000 B；SHA-256 `047b1d73712a38d2de34067c7b12cd5b5927f3c59d1acb1204d9dc4c609104b4`。13 个 ZIP 文件校验解包并与暂存版逐字节比较。源码包 `releases/chroma-current-source.zip`；归档字节数、SHA-256、逐文件清单见 `evidence/package.json`。源码包包含本报告，因此不在报告内硬编码其自身哈希。
- 差异核对：未删导入文件；保留原 V4 输入、AI、测试、旧截图回归脚本及 baseline；新增 V5 规则、AI、规则测试和浏览器回归文件。`docs/imported-v4/workflow/` 在副本中无可读历史合同，以已导入 V4 源码、测试和 `baseline/v3` 历史记录为依据；没有额外原版证据附件，未猜测或照搬外部原版公式。
- 局限：本轮 Chromium 软件 WebGL 和模拟安全区，不代表物理手机触摸、刘海、AHA 容器或低端机性能；回环运行并拦截非本地请求，不是物理断网实测；未做平衡分布或多局硬件性能统计。没有发布。
