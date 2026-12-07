# Harvest Run 93047 · v171 — R3 双竖屏冻结补丁短复验

当前代码运行 `5ff102b3d73e4f799c2cf50a52bb98dc`。导入原工程 SHA-256 `d701d87e67c615afa6d3fa49370f637ea710f52902bb331616e0cad79c85c413`。**本轮未完整合入、未验收、未发布。**

## 冻结输入与阻塞

- 入口 `ref/mcp-inputs/mac-codex/ef3b19a602724ecfd6fd153a5d9bd12635106c5c7686ccac7ea1b4138b9219e0/harvest-v171-r3-portrait-frozen-overlay.zip`。工具实报 SHA-256 `ef3b19a602724ecfd6fd153a5d9bd12635106c5c7686ccac7ea1b4138b9219e0`，23 条、解包 330,373 字节。21 个目标，另外两条 `supervisor-reference/portrait-delta.json`（`0b53b7f5e2d31c7b0c7628afb41173476550a2fa694144f6c61cd6611ac0ab3b`）和 `supervisor-reference/portrait-expected-runtime.json`（`1ad26d658e2b5ab379a700856e9672a9b56ba311b2ed433f6c5933661a0d0813`）仅核对，未写入工程或封包。
- 15 个现存文本文件中 11 个已经与附件字节数、SHA-256 一致：`game/__game-scripts.js`、`game/harvest-g4.js`、`game/harvest-garage-skin.js`、`game/harvest-plant-grow-skin.js`、`game/harvest-task-notice.js`、`game/harvest-video-art.js`、`game/harvest-week.js`、`game/index.html`、`scripts/harvest-perf-baseline.mjs`、`scripts/offline-candidate.mjs`、`tests/harvest-week.test.mjs`。
- 4 个待覆盖但本轮未写入：

| 路径 | 当前 SHA-256 | 附件 SHA-256 |
|---|---|---|
| `game/harvest-ops.css` | `225811d1752df8d61287ad96eba224c75bb178513167cee628f0d59c458f2ce2` | `ffba2a610469291f2a3c7c7fde659ae3430455f55508e1b2e5f4a49c29871897` |
| `game/harvest-week-copy.js` | `d0b0e46fe2a47921ff1b43a921afa10598f6b82338c00b4935258fa0645dc523` | `6cdd888166eae84592419bb46ebb837e916bf5697845eefed951f400494cc203` |
| `game/harvest-week-ui.js` | `1276f0915f1a753f615385198175ff7f1ecf6bacf941800bd904fc2c2c60159c` | `8c6e23f8bf74814ea07848c31a4b9fd100bd1a0ea54b1040dd578ffecc1607b4` |
| `scripts/import-check.mjs` | `ae1e8fc4b15d98179b3fdf590f6daf07ce6410773f73d46972f2cf134e08efea` | `86dacc2c82c9266f192a953af1ee7b4577fbc112dc34fc63209a14c685ee6ef0` |

- `extract_reference_asset` 向 `game/ui/week-r3/calendar.png` 写入时被目标路径白名单拒绝；改用 `reference-assets/harvest-r3-portrait/` 分别提取六张均报「取材目录总量超过 8MB」，最小的 `calendar.png`（2,595 字节）单独尝试 `public/assets/harvest-r3-portrait/` 也报同一错误。附件目录清单与成员哈希可读，但下列 6 个原路径均未获得二进制原件：

| `game/ui/week-r3/` 下文件 | 字节 | 附件 SHA-256 |
|---|---:|---|
| `calendar.png` | 2595 | `9d92a773040e37b71517ead574b49ede5b2da46a11cca89a77aa2cd747283d0f` |
| `checking.png` | 4239 | `e51798d1638a7b92dd38242e3d2f5f490bc5ceaa328fcca59d99d7362bf6b153` |
| `final-rank.png` | 7468 | `df18e6b682f90871c9a273b27ec78e78b5ac05a0de4b3748e8b7ff71fe8ccf6f` |
| `finalizing.png` | 6210 | `aafbe799be307f95a5bfb42064d8cadc808cbb42b2e02dd0209c8e3fcad5f0c1` |
| `offline.png` | 7912 | `95b96ab418f496515242651caf24b323cf2620b4162755a1c998873aadca08b9` |
| `recovered.png` | 6355 | `674ced93202f713b7813578fc3651ed400c5d4acfda4b0b57ca325b8da657791` |

## 当前工厂状态与续验条件

| 验证 | 本轮退出状态 |
|---|---|
| `import:build` | 未运行，无退出码 |
| `import:test` | 未运行，无退出码 |
| `import:check` | 未运行，无退出码 |

在 AI 自主决策记录中选择不做缺图的部分合入，不重跑旧候选，不重裁或加占位图，不用既有实景代替本轮证据。`evidence/harvest-code/harvest-93047-v171-r3-offline.zip` 仍实测为 6,194,403 字节、SHA-256 `47056d58a8d16d9cc6b0131e05ca222976cad679da90d19b40e07b03a9113519` 的旧 306 文件版；同目录清单和浏览器截图为历史。仅本阶段报告新增记录，原生产开关、周榜数据、广告按钮与保护逻辑、成长弹窗、存档、构建与发布配置均未更改。未请求真实广告，未确认阶段。

续验需要平台提供对这六个 PNG 的授权逐字节写回原路径能力，或以保留同一导入基线和运行历史的方式应用原冻结覆盖包。完整写回后核查 21 路径 SHA；在最终三项验证前保留旧 `evidence/harvest-code/` 及平台浏览器记录，避免固定输出路径覆盖历史。冻结后依次 `import:build` → `import:test`（四条） → `import:check`（桌面与 390×844、320×568 的真实 Chromium 双竖屏，保存各态截图）；核实产物 ZIP 为 312 文件、6,230,550 字节、SHA-256 `44838067c81758b74ff9371a9f11991653a521867b6c09fcc9b0223a24d1f19a` 并核对逐文件清单。性能、AHA 宿主及广告奖励、低内存 Android、部署和最终 QA 另行验证。

---

# 历史附录：Harvest Simulator 93047 · v171 — R3 冻结候选工厂复验

当前运行 `118638335f0f429f91008aec6541a930`，导入 SHA-256 `d701d87e67c615afa6d3fa49370f637ea710f52902bb331616e0cad79c85c413`。本段在工厂三项验证之前固化。实际退出状态、耗时和指纹以**当前运行**按序调用的 `validate_imported_project` 的 `build`、`test`、`check` 工具记录为准；下方历史报告不作本轮执行凭证。

- 冻结附件 `harvest-v171-r3-frozen-code-overlay.zip` 实读 SHA-256 `a318c86c5cfe395298efe8831f944a8b7af546e8b1c54aad4d31167b8dec4d7b`。15 个源码/QA 路径的字节数和 SHA-256 与 ZIP 条目及监督清单逐项相同；已是原路径上的目标字节，未重复写入。范围为下方文件表所列 `game/` 11 项、`scripts/` 3 项、`tests/` 1 项。原导入差异另有既有美术审阅和对话存档，保留，不是本轮功能差异。无资源、源码、测试、构建/发布配置变化，不将 `supervisor-reference/` 写入工程或运行包。
- 预期 ZIP 306 文件、6,194,403 字节，SHA-256 `47056d58a8d16d9cc6b0131e05ca222976cad679da90d19b40e07b03a9113519`；预期逐文件清单 SHA-256 `f386a1aea5b159c76ed46d8d69b4cfec711d2cb7261be936ad826822e7de671d`。本轮 `check` 项目脚本预定先以真实 Chromium 测 `.game-agent/build` 的运行白名单，三视口均过后才从同一暂存根打包；须以本轮日志及实际文件哈希确认，不以预期值代替。
- 路径：[候选 ZIP](../evidence/harvest-code/harvest-93047-v171-r3-offline.zip)、[逐文件清单](../evidence/harvest-code/candidate-sha256.json)、[项目浏览器结果及截图索引](../evidence/harvest-code/check.json)、[平台浏览器结果](../evidence/import-browser.json)。检查两竖屏的实际采收/位置夹具触发原生卸货、农事账本、周赛隔离状态、广告按钮与成长弹窗；桌面覆盖键盘驾驶采收。隔离周赛数据不进入生产，验证 `week/gift/supplies` 关闭；不接真实广告桥，不发送真实广告请求。真实 AHA 业务、投放/奖励、2–3 GB Android、性能专项与最终 QA 留待后续分别复验。禁发布，等待阶段确认。

---

# 历史附录：a5b936fc479c4f61b3961895d99fd394 的原始记录（非本轮验收）

运行 `a5b936fc479c4f61b3961895d99fd394`，原工程 SHA-256 `d701d87e67c615afa6d3fa49370f637ea710f52902bb331616e0cad79c85c413`。基于 14 语 PlayCanvas 静态导出，不迁移引擎；现有 `index.html` 宿主壳 → `game/index.html`。本次为代码阶段候选，不确认阶段、不发布。R3 准入依据 `art-code-admission.md`、R3 审图及 `art-aha-evidence.md`；运行契约另读 `aha-feature-integration.md`。沿用资产/引用与回滚方法，不套用 Cocos 或 Unity 命令。

## 可核查交付

- [离线运行候选 ZIP](../evidence/harvest-code/harvest-93047-v171-r3-offline.zip)：6,194,403 字节，306 文件，SHA-256 `47056d58a8d16d9cc6b0131e05ca222976cad679da90d19b40e07b03a9113519`（独立 `inspect_assets` 一致）。解压后从本地 HTTP 静态服务器访问根 `index.html`，不要用 `file://`。发布配置不变。
- [候选逐文件 SHA-256](../evidence/harvest-code/candidate-sha256.json)。ZIP 取自实际验收的 `.game-agent/build` 的运行白名单，仅根入口、`game/` 和真实运行引用的红土地纹理；不含审图、假服务夹具、补测脚本、交接文档。通用平台暂存目录另保留审阅资料，不把该暂存目录整包冒充离线候选。浏览器通过此同一白名单对暂存文件实测；未另外解压再启动。
- [实际 Chromium 记录](../evidence/harvest-code/check.json) 与 [平台记录](../evidence/import-browser.json)。前者独立保存真实 iframe、实车操作、各状态及错误统计（SHA-256 `74ebb94d3ad6da3b685f7e96d4f0e434e193cf11eb8257c40a84bb2af3ba8d0e`）。后者已被平台通用检查覆盖，`gameSurface: false`，仅作顶层入口补充，不作为玩法通过依据。候选 ZIP 确认存在于工厂工程文件；本轮未独立验证外部下载 URL。
- 最终 `import:build`、`import:test`、`import:check` 均退出 0。`test`: 4/4（生产开关、非空榜伪造、切国旧响应、历史确权、过期结果/授权）。`check`: 项目与平台浏览器各退出 0；Chromium 153.0.8010.12，视口 1280×800、390×844、320×568；外部请求拦截策略启用，三个上下文均无外部请求或项目资源异常。构建指纹 `6852d658f60d4fb5aba4c36f47d445be505bf049361b5b15a509784636d01ef6`。启动状态记录为 `fallback`（原加载屏超时兜底分支），未冒报 `ready`；三个视口均正常退场并实际可驾驶及采收，无未归因 JS 异常，但未定位何项原皮肤 ready 条件未满足。原构建出口和广告逻辑未改。

## 实现和差异清单

|文件|修改/用途|
|---|---|
|`game/__game-scripts.js`|在实际采收点计数；原生完全卸货卖出发一次观察事件。原售卖广告保护继续处理。未改作物经济及现有动画。|
|`game/harvest-g4.js`|原 IndexedDB 农事账本消费真实采收/完整交货。日切隔离、回拨保护、前后台恢复；仅提交成功后播报达标/实际到账。不加奖、不改日礼印章及旧字段。|
|`game/harvest-task-notice.js`、`game/harvest-ops.css`|L-H2/L-H5 无交互 HUD；复用农事小卡与代币、动态本地化数值；遇遮挡、广告、后台、回拨或横屏不抢占。另提供 R3 周榜样式。|
|`game/harvest-week.js`、`game/harvest-week-copy.js`、`game/harvest-week-ui.js`|隔离周榜读、历史、配置国家、连接及回执槽。按身份/国/周核验结果；会话请求版本隔离迟到结果；签收与待同步持久化独立。无默认宿主连接/业务传输或 UI 挂载。|
|`game/harvest-garage-skin.js`、`game/harvest-plant-grow-skin.js`、`game/harvest-video-art.js`|使用指定 atlas 底板重现广告图面，成长独立标题与关窗，保持 7 个 owner/placement 与原购买、领取、广告回调。|
|`game/index.html`|模块与样式接入。|
|`tests/harvest-week.test.mjs`、`scripts/import-check.mjs`、`scripts/offline-candidate.mjs`|单元测试、真实入口隔离浏览器、独立可重现运行 ZIP。`scripts/harvest-perf-baseline.mjs` 仅整理 Node 专用本地模块解析以兼容静态暂存引用检查，未执行性能专项。|

对原导入工程差异检查无删除（337 原文件未变）；根壳、`game/sdk.js`、广告 UI/回调文件、模型/场景配置、五份保护 handoff 文件无差异。生产 `week/gift/supplies` 三项均为 false。未知的 AHA 业务身份、授权国家、榜单读写、结算与发奖合同不以 stub、广告、设备 online 标志代替；本机不可降格为生产权益。不启用农场币消费。待同步只能由经过端口验证的签收减少，连接恢复不减，正式接通尚需权威稳定标识、跨周/idempotency 服务方案及真实合同验证。未冻结历史仅显示结算中，不产出名次或奖励。

## 覆盖包及资产回写边界

参考 ZIP SHA `a95a6215ae88273c3f8b76df8d1f85fa6acd6664200255a7d85c696adc0540cd`；可读 manifest/脚本，两个原脚本哈希均吻合；三 WebP 和两脚本的可写提取遭工厂取材目录 8 MB 配额拦截（两种取材目录均失败）。遵循最新工单授权，保留参考原件和回退图，按项目原 atlas 和播放轮廓程序复合、语义合并成长布局；不是附件字节复制。图集 `game/files/assets/239846315/1/atlas.png` SHA `fb11f47e51a74a287bb14d2d4c86bdcb7255e461c5cd0b46cd8ed0b6b8a2360f`；frame 16 原 rect `[437,200,68,73]` 从左上裁 `[437,239,68,73]`。原 R3 配置审计把该 9patch 标为 `239846313`，不以工单引用 `239846354` 作为已换写的绑定；实作按明确的 atlas+frame，未改源配置或 atlas。原 v40 升级/皮肤和 v41 成长图均未覆盖，作为播放轮廓来源及失败回退，实际合成规格 126×90、96×68、86×68。亮黄面/橙色底沿来自 frame 16，播放符号从原图局部提取；浏览器记录核对图面已挂载并留存原生场景截图，但未完成与 R3 或附件的独立目视逐项对照，也未排除轮廓提取的细微伪影。

|运行复用资源|SHA-256|
|---|---|
|`game/ui/garage/v122/panel.webp`|`4b13a8c3ca7eec66a7eadfac4a4c78787edaabd1c410be7ef56ca179c3d2bcf2`|
|`game/ui/garage/v40/heading.webp`|`14f8a552c6ec6f56e3c04c39da8ca97e78012a5ac8a4c0e33bd592a5f7cd02ad`|
|`game/ui/seed-shop/v39/close.webp`|`e76802fcca614793616c369fc5f348d23c89e57d54ae6c2ebe54822ff2fd0fa5`|
|`game/ui/task-row-card.webp`|`393546ff02a20056fbb481a9c35d132c194178ffefa460c2065411136c245432`|
|`game/ui/farm-tasks/v42/reward-token.webp`|`5251e0f85ee2e1175bc88cfc7af5c7275ea6bb37418829e3a6c68a7c3f4bf359`|

复合回滚可移除 `harvest-video-art.js` 注册而保留原三个 WebP 回退。成长与车库的旧脚本版本由导入基线保留，最终源码及资产哈希以候选逐文件清单为准。

## 真实浏览器与隔离边界

- 三视口真的按键/触屏驾驶、刀具收割、货舱增长。两手机视口用仅位置夹具进入真实谷仓碰撞区，由原生代码卸货、加钱、货舱归零且只发一次事件；并非全程纯输入导航或自然跑完 200 门槛。然后用预置旧形状账本（7 枚）与合格货量，在真实卸货时触发达标；并发领取为 `granted`/`claimed`、两者均读取 8 枚，只播报 `+1`，无触控拦截。日礼可读及特殊存档形状有验证，不等于完整历史存档迁移回归。
- 图 36：国家签、榜首金色、交替青色行、本人独立入口；图 33：切国、附近本人高亮、真实语义空榜；图 37：独立历史且结算中无名次；图 32：曾确认名次、待同步、检查与恢复待签收；另有 35 不可用、授权不足、34 阿语 RTL。两竖屏实景，用隔离接口注入响应，候选不含样表。签收记录实测 `1 → 无凭证失败 → 有凭证成功 → 重复失败 → 0`；未宣称真实服务、跨重载同步或真实结算完成。已目视对照图 36/34/37 与关键实机帧：保留深青框、金色榜首、本人高亮、RTL 左侧关窗及独立历史；当前样本只有一条榜单数据，截图不能证明多行交替对比。实际面板更紧凑，省略设计稿日历、历史沙漏与奖章图标；320×568 的历史标题及 RTL 历史链接换行。图 31 的提示位置及深青小卡一致，但达标文案实景为三行。上述为可见差异，非逐像素等版；未逐态完成全部设计稿目视核对。
- 车库实拍三项升级、三项锁定皮肤；成长实拍第七个入口。原生按钮回调进入皮肤与成长离线反馈，未解锁、未跳过成长、没有真实广告请求；未测试真宿主奖励或成功回调。关闭热区在 390×844 与 320×568 均实测约 44.05×44.05 CSS px，标题右缘至热区左缘 11.98/5.87 CSS px。
- 截图相对路径均记录在 `../evidence/harvest-code/check.json`。快速索引：[国家榜](../evidence/harvest-code/390x844-R3-36-board-fixture.png)、[历史](../evidence/harvest-code/390x844-R3-37-history-fixture.png)、[RTL](../evidence/harvest-code/320x568-R3-34-rtl-fixture.png)、[成长](../evidence/harvest-code/320x568-growth-topbar.png)、[成长离线广告反馈](../evidence/harvest-code/320x568-growth-ad-offline-feedback.png)、[到账](../evidence/harvest-code/390x844-L-H5-receipt-ledger-fixture.png)。旧 `*-failure.png` 为调试过程证据，不属于通过清单。

## 留给后续回读与验证

真正 AHA 业务与广告投放/发奖分别验收，需核真实宿主应用/版本、身份与资格、分区、权威签收、冻结榜结算/奖励凭证。有授权才接通。未跑 Android 真机、全 14 语逐屏、横短播种滚动、完整旧档及生产签收重载/多标签回归、性能三次对照、AHA 测试发布或最终 QA。仅报本包字节数，不据此推断启动/帧率达标。等待监督席回读，不自行发布。
