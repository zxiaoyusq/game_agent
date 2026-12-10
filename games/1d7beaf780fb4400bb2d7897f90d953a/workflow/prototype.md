# 原型阶段｜Merge Town 96676 · v6 动画性能

## 结论与放行条件

原包为根 `index.html` → `game/index.html` 的 Unity WebGL 导出 + `game/live-ops/` DOM 层；本轮只优化覆盖层，不迁移、不改游戏规则。本阶段未改原文件。四条机制已有代码证据，但**没有跑出项目内 before 帧时数据，不能把其中任一条认定为数百毫秒冻结的量化主因**。用户的手机复测（390×844、1×约 450 ms；6× 最大帧 567 ms、一个 561 ms 长任务）作为外部基线单列，不冒充本工作区实测。必须先在未改源码的暂存原包运行 `scripts/perf-measure.mjs before`、保存原始结果，才允许修改生产文件。

`prepare_project_environment`: `ready=true, development_ready=true`，暂存于 `.game-agent/build`（84 文件，构建 SHA256 `41401541a7fdf0af24330c4b980a627e33589e27a1ab5c84e74aabe54b76481a`）；42/42 原测试通过；桌面 1280×800、手机 390×844 的启动检查通过，`evidence/baseline-import-browser.json` 未记载未归因异常。两端外部广告 SDK `net::ERR_INTERNET_DISCONNECTED`；不影响本次动画检查。广告投放与奖励未验，按用户要求不纳入本轮功能验收。

## 隔离浏览器中的原版观察（功能证据，非性能计时）

| 真实操作 | 证据 |
| --- | --- |
| 手机从首章跳过，点击杯子，进入 Town Activities | `evidence/gameplay/7afc7b1bf29d43b698bdac5aab2ee88f/step-3.png` |
| 桌面从首章跳过，点击杯子打开；面板后仍能看到杯子 | `evidence/gameplay/e6fcb99191474021bb112e3b5d27091c/step-3.png` |
| 手机 Home → Daily Online Gift，隔离环境实际显示 Offline 提示 | `evidence/gameplay/b19128c4d71a405f87920de85419b2e0/step-4.png` |
| 两端关闭活动后打开 Unity 设置，实际看到共用语言入口 | `evidence/gameplay/2a9a3e99858c44bbb3375dfa4251e530/step-5.png`（手机）、`evidence/gameplay/1ba0b8785a9342ba82f48207bbbe8e7f/step-5.png`（桌面） |

设置页的桌面原版截图出现了深青、米色实色块遮住部分原生界面；暂未定位或确认是否稳定复现。复测用相同截图及文字/边界对照，不把它当作本轮新增回归，也不自行扩展视觉修复范围。`expect_text` 探针等待 `Town Activities` 超时；不能用作打开失败的结论（实际证据位于内层 iframe；无文本断言重跑后以截图复核）。

## 四处问题：证据、影响边界和改法

| 项目 | 实际核对 | 拟修及归因要求 |
| --- | --- | --- |
| 入场 scale 冲突 | `activities.css:47–51,203–215,298–299`：动画覆盖 `transform` 走 `.97→1`，170 ms 后回静态 `1.7/1.55/1.42`。结束前面板宽度是静态的 **58.8%/64.5%/70.4%**，不是每档都 59%。截图验证稳态外观，不证明重栅格耗时。 | 使用同一变量，从 `.97 × --ops-panel-scale` 动到 `--ops-panel-scale`；时长、透明度、布局、减弱动效保持。在独立 `scale` 变体对比尖峰和 trace 的 Raster/Paint/Commit；450 ms 的长任务不能仅凭缩放不连续来解释。 |
| Canvas 译文 180 ms 扫描 | `overlay.js:282–291,322–326,378–534,544–600`：中英文都枚举 Unity 文本；英文翻译直接返回，非英文有候选才做 DOM 遮挡命中，实际绘制的节点每 tick 重写文本与样式并逐节点 `Range` 测量（最多 12 次），且语言事件同步 tick。已有节点和部分 Canvas/祖先缓存，不能说每 tick 都重建 DOM。覆盖层是 Unity 译文，不等同于弹窗 DOM 文本。 | 独立比较英文/非英文静置及切语言，trace 区分 WASM 枚举、hit test、Style/Layout；相同输入不写、不重新 fit，读命中与写 DOM 分批，必要时按轮批量 fit。缓存须在语言、尺寸/字体变化、界面遮挡、指针复用、原生文字更新时正确失效，原生剔除/恢复规则不变。 |
| 杯子未暂停 | `activities.css:114,182–185`：可见杯子带 `drop-shadow`，`2600ms infinite`。`activities.js:1053–1072` 开关没有暂停逻辑。桌面稳态确认弹窗后还能看到杯子；截图不证明 GPU 每帧代价。 | 只在模态打开时暂停、关闭后恢复；保留阴影、减弱动效、静态图像，覆盖关闭按钮、Esc/back、程序化开关。用 `no-cup` 单变量比较，并记录 computed play state，区分有动画和占主要耗时。 |
| 整体重建 | `activities.js:112–117,406–441,938–963,1056–1062,1099–1119`：打开先 `go('home')`（render、清节点、建内容并指派新 `Image.src`），再 `showModal`，全部处于输入处理链；切视图、已打开时切语言、有条件的数据事件会重建。`ops-claim-ready` 只加给可领奖按钮且有两轮，无证据表明首次普通打开必经该动画。新 `Image` 不等于网络重下/重新解码。 | 比较首次、复开、切换；trace 切分活动 render、同源状态回调、资源解码、Layout/Paint。还要关注 `refreshActivityEntry`、`pendingActivityKeys`、`updateDaily` 的存档读取/汇总，不能先归罪给 DOM 或图片。优先复用同视图节点与图片、按需更新；用 DOM identity/请求和解码事件核验，只有数据支持才扩大改动。 |

`refreshCalendar` 虽每秒检查，只在 `calendarKey` 变化时 render；不是庭院每秒重建。不碰原生画布重绘、backdrop、阴影或 border-image。该项按用户排除项执行，不为压指标关动效或隐去活动元素。

## 性能采集与验收

- 新增 `scripts/perf-measure.mjs`。在平台隔离 runner 上使用 `node scripts/perf-measure.mjs before`；修后重新 staging，用同一文件（校验脚本 SHA256）执行 `node scripts/perf-measure.mjs after`。相同 Chromium/渲染后端、视口、DPR、CPU 限速、在线探测条件和截图时机；记录宿主条件与两次 staged 文件 SHA。移动是 Chromium 模拟，非实机；最终建议补中低端安卓真机样本。隔离环境通过一致的 `navigator.onLine` 测试输入走真实同源探测，外部 SDK 一直阻止。
- 每端 CDP 1×/4×/6×；每格 3 个新存储会话，分首次开和复开。活动入口 → 首页、关闭、首页 → 在线礼物、Unity 设置真实语言控件切换所有 13 种（含最后切回英文）、庭院英文和设置印地语静置。计时从 click/change capture 起，静置从显式开始点；通过 rAF 记录跨窗口边界的间隔，Long Task API 统计严格 >50 ms，掉帧为 60 Hz 时隙估算，不等于 GPU present；报告原始时间戳、p50/p95/max、长任务计数和最长时长、掉帧比例。必要时用 `PERF_VARIANT=trace|scale|no-cup` 分开运行，只作诊断，不混入正式数据。若 CDP 当前环境无法运行完整脚本，先恢复 runner 不得用探针等待代替；本阶段工具只提供固定动作/截图探针和启动检查，无接口执行该项目脚本，未生成 `evidence/perf-before.json`，脚本也未运行验证。
- 拟定性能门槛：手机所有档位首次/复开无 ≥200 ms 帧且无 ≥200 ms 长任务。若同环境复现数百毫秒 before，修后 1×/6× 各档开窗最大帧至少降低 50%；若未复现，报告环境差异、每轮峰值与 trace，不以外部数字作本地降幅。桌面、关窗、切视图、每种语言与静置须报告 p95、最大值与长任务，出现新增 ≥200 ms 尖峰或持续恶化须解释和复核，不只给聚合均值。视觉门槛：稳定后截图配对、比对 DOM 边界与 computed transform，移动和桌面必测，另加 360px 窄屏核对 1.42，原语言断行/RTL、领奖态、榜单素材不得漂移；以动态原生背景的合理变化和固定活动面板分区判读，不掩盖面板差异。
- 最终在代码和测试阶段按要求重跑 build/test/check 并浏览器复核；ZIP/差异由平台交付。不能用原版通过结果代替修改后验收。

## 原功能保留清单

1. **榜单 v7**：同源在线就绪后开放；原名、名次/积分、完整滚动列表、底部固定本人行，三枚奖牌与三种宝箱，国旗按钮（未设置/选择/持久化）和返回路径一致。巡检 `.ops-rank-pinned` 在更新后只存在一份。原版启动检查未宣称验证完榜单 v7。
2. **本周庭院目标**：0/3 至 2/3 锁定、到 3/3 可领、领取后已领且重开不重复，限量装饰、进度、区域 tabs 保留；ISO 周一 00:00 UTC 重置，不把累计旧升级计入新周，不改 Unity 存档或收据。已有单测覆盖周切、过期/旧版收据、并发领奖和加载，下一阶段仍需浏览器覆盖。
3. **联网共用审计**：浏览器离线 → offline、在线探针失败 → preparing、中断后恢复 → ready；验证 rank/gift/album，统一同源探测、60 秒缓存/失效行为不变；不把广告投放与奖励纳入此次跑测。
4. **13 语**：`en, fr, ar, hi, ur, bn, sw, am, ha, id, fil, pt, zh` 原序；`columns={en:1,hi:2,ur:3}` 与词条保持，RTL `ar/ur`，设置切换、重载持久化、活动文本、Unity 覆盖层位置/字号/溢出与宿主同步路径保持。活动 HTML 内隐藏的 3 语 select 不是 13 语验收入口。既有词条单测通过，不替代实际逐语言渲染回归。
5. **不可改项**：其余合成、装修、原生动画/存档、奖励/活动逻辑保留。完全不改 `game/Build/*` 和素材；美术阶段对实际引用的奖牌、宝箱、活动面板和 live-ops 资源逐项出 `workflow/art-manifest.json`，按真实哈希保护，不生成替代素材。当前没有写回任何资产。
