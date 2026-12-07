# 原型定义 · Subway Surfers Bali 88788 跨引擎还原（Cocos Creator 3.8.7）

阶段：prototype（设计定义，不构建可玩 Demo）
日期：2026-11-20
工作区根：当前项目工作区（`/`）
上游：用户提交的统一玩法与美术需求 + cocos-chain-plan.md + 技术交接 ZIP + D0 客户端证据 ZIP
本阶段语言约定：报告用中文；游戏面向玩家内容默认英文（English），HTML 设 `lang="en"`。

---

## 1. 项目定位

把 gameId 88788「Subway Surfers Bali」从原 PixiJS 5.3.10 + Odie/3D 的 H5 成品，跨引擎重构为原生 Cocos Creator 3.8.7、TypeScript、可打开编辑场景/Prefab/骨骼动画/材质/配置的可维护工程，并产出完全离线、单 ZIP ≤ 10,000,000 字节、冷启动至可操作 ≤ 7000 ms、面向 1–2 GB RAM Android 手机的 Web-mobile 构建包。

不是把原 Odie/Pixi 运行时或 iframe 包进 Cocos，不是换皮，不是近似跑酷 Demo。原版权商业复用与发布权未知，按研究候选处理，本阶段不发布、不采购、不推送。

## 2. 参考证据与路径

| 资料 | 路径（相对 ref/ 或工作区） | 用途 |
|---|---|---|
| 原版游戏 ZIP | `mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`（SHA256 2761fa4f...0f45bf2，185 项，ZIP 25,858,646 B，展开 38,223,750 B） | 原资产、原 JS、原配置真源，只读 |
| D0 客户端证据 | `mcp-inputs/mac-codex/4b2c6ea28332dd4f693385491ea69a48763d3fecf3e420617d565eacebf90db2/D0-client-evidence-20261120.zip` | 客户端只读复验：185/185 文件 SHA 一致；隔离 Chromium 自然开局到首教程 |
| 技术交接 ZIP | `mcp-inputs/mac-codex/8312266be201cd1f3ed8a42a3ccfa54587ea7236c0499965011a42fb2197e0e5/SubwayCocos-technical-handoff.zip` | R1–R6 静态分析：玩法/配置/渲染/首帧/资产/许可/未知账本 |
| 跨引擎计划 | `mcp-inputs/mac-codex/4b7e4899b52b9df49e0e96e1902d7cb6f4d1af71e1e8a5bcab768378038b0c16/cocos-chain-plan.md` | 用户最新独立计划，C0–C8 阶段门禁，硬门槛来源 |
| 品类知识 | `genre/docs/general.md` | 通用休闲玩法：核心循环/状态/输入/结束条件 |
| 框架知识 | `framework/docs/web-common.md`、`framework/docs/cocos-web.md` | 三条命令、dist/index.html、四阶段契约、引擎身份与边界 |
| 主 Skill | `cocos-game-production/SKILL.md` | 四阶段产物、实现与调试约定 |

本轮已实际读取以上全部资料；原 ZIP 内单文件未逐字节再读，依赖交接 ZIP 的静态取证与 D0 的 185/185 SHA 一致结论。

## 3. 设计决策与参考取舍

### 3.1 引擎与版本
- 项目锁定 Cocos Creator 3.8.7（用户明确指定，非框架默认）。框架 `cocos-web.md` 的已验证案例为 3.8.8 独立 Web 工程；本项目要求 Creator 编辑器工程（.scene/.prefab/骨骼动画/材质），超出框架已验证范围。代码阶段必须重新核实 3.8.7 官方正式 release 并固定源码提交/归档哈希。
- 运行时目标为 Cocos Web-mobile 最小引擎构建；不引入未验证的大框架、库或原厂 SDK。
- 本轮无 Creator 编辑器执行器或 MCP 通道工具可用，编辑器端握手/烘焙/真机验收为 BLOCKED，记入限制。

### 3.2 资产路线
- 原资产为 Goodboy GB 二进制容器（几何/节点/场景/材质/动画/skin，量化＋deflate＋元数据），需通过公开 `@goodboydigital/gb-model-tools` 4.3.0 与 `@goodboydigital/odie` 12.3.2（已从 npm 官方 registry 取证完整性）的转换链或等价合法工具，转回标准 glTF/mesh + 纹理 + 材质 + 骨骼/clip，再导入 Cocos。
- 公开包的 Pixi 依赖为 ^6.0.2，而 Bali 运行时为 Pixi 5.3.10；不能假设下载版本与 Bali 精确兼容，转换链须按实际样本验证。
- 上游 Unity 侧导出器/工程未拿到，FBX→glTF→GB 中段已有公开源码落实，FBX 入口仍待验证。
- 不用 AI 生成近似美术替代原版资产，不用廉价占位图压体积。

### 3.3 玩法保真
- 以原版静态与运行证据为基线，逐项在 `parity-matrix.csv` 标记 owner、原依据、Cocos 重构 owner、验收与状态。
- 原版数值取本 Bali ZIP 值（如 Tricky 3 coins、Yutani 500、hoverboard 300），不用官方移动版 token 逻辑覆盖。
- 商业化外围（广告/支付/登录）无已授权宿主契约，仅做离线安全接口，不伪造真实回调或权益。
- 不删除角色、滑板、道路、任务、奖励、音效等已证明存在的功能。

## 4. 核心循环

一局内循环（局内）：
1. 标题/IDLE → 进入 intro → RUNNING，角色自动沿 +Z 前进。
2. 玩家输入：三轨切换（左/中/右）、跳、滚、激活/取消滑板。
3. 道路按前进距离分段生成（RouteBuilder：start 全串联、mid 随机一项、end 全串联；Randomizer/Mirror/RandomizeOffset 提供变体），障碍、金币、道具、教程 checkpoint 按段挂接。
4. 持续累计：距离→score、coins、任务进度、道具时长、滑板剩余。
5. 碰撞分支：绊倒（可被滑板保护吸收一次）/触发追捕；真死 → GAMEOVER。
6. GAMEOVER → Save Me 付费复活（cost = 2 ** paidRevivals keys，或 free revials 额度）或结算 → 重开。

跨局成长（局外）：
- 任务组（每组 3 个，按 set/id 恢复，完成发 onCompleteMission，跨局累计由 getMissionMultiplier 计连续完成组数）。
- 奖项（12 组 × bronze/silver/gold/diamond，阈值达 goal 即 ready，领取后 2000 ms 加 keys，非事务）。
- 商店角色/服装/滑板/消耗品/永久升级（purchase 无 await 无 rollback，静态风险待测）。
- 存档：GameSettings/ShopSettings/CharacterSettings/BoardSettings 依序 save；许可 localStorage→sessionStorage→cookie 30 天，多 store 非事务。
- 多语言：11 份 lang JSON，260 键/份，运行按用户显式选择，缺 fallback 不当已存在。

## 5. 游戏状态与状态转移

主状态机（承接原版，模块 28）：

| 状态 | 值 | 进入条件 | 退出条件 | 期间允许 |
|---|---|---|---|---|
| IDLE | 0 | 启动到标题 | intro 触发 run | 标题、角色/滑板/商店/任务/奖项面板 |
| RUNNING | 1 | intro 完成 / resume / revive 完成 | pause / 真死 | 自动前进、全部玩家输入 |
| PAUSED | 2 | 用户暂停 / blur（待验） | resume | 仅恢复、退出 |
| GAMEOVER | 3 | 真死（滑板未保护且致命碰撞） | revive（回 RUNNING）/ 重开（回 IDLE→intro）/ 退出 | Save Me 面板、结算、重开 |

转移方法：`reset`/`run`/`pause`/`resume`/`revive`。教程 checkpoint 回退为特殊路径（`goBackToLastCheckPoint`，倒序扫描 body.z > playerz，rewindDuration=600 为 frameTime 回退单位非秒）。

状态不变量：
- 一次输入只提交一次状态变化；动画/回调不成为唯一事实来源。
- revive 本身无余额检查、无重复调用防护（静态风险，重构时必须补）。
- Game.revive 倒计时递归至 0 才扣 keys 并 clamp ≥ 0；计数为内存局内值，非已证持久付款次数。
- 切换局面后旧异步结果不生效；延迟结算绑定当前会话/视图生命周期。

## 6. 输入映射

| 输入 | 原版 owner | 状态变化 | 重构 owner（计划） |
|---|---|---|---|
| 三轨左/右 | 模块 288 Player/Lane | lane -= 1 / += 1，clamp 0..2 | `PlayerLaneController` (TS) |
| 跳 | D1102326 | jump 动作、ground>7 派生 trains 任务、onerun | `PlayerActionController` |
| 滚 | D1123007 | roll 动作、CENTRAL lane 任务、onerun | `PlayerActionController` |
| 滑板激活/取消 | D1088290 / D1090426 | 开启加 1、到期记 nocrash、cancel 返库存减 1 | `HoverboardController` |
| 道具拾取 | D532704/D532887/D536940 | powerup 任务、onPickupPowerup、mystery draw | `PickupSystem` |
| 金币拾取 | D527889 | coins+=1、mission-pickup-coins | `CoinSystem` |
| 暂停/恢复 | UI | state RUNNING↔PAUSED | `GameStateMachine` |
| 触控坐标 | — | 转游戏坐标，拖拽取消、重复触发、动画期间允许动作按原版 | `InputMapper`，按实际画布/CSS 像素比校验 |

触控目标按实际画布到 CSS 像素比例设置命中范围，随视口重算；检查相邻命中区重叠。触控目标至少 44 px（触控），焦点环在明暗主题均可见。

## 7. 内容范围（首版）

首版范围 = 完整还原原 Bali 版已证玩法/功能/资产，不预设排序或消除（本品类为跑酷，非排序/三消）。

### 7.1 角色
- 12 个配置条目，9 个 available；默认 Jake 免费。Tricky 3 coins、Yutani 500（本 ZIP 值）。服装与角色分别定义货币和成本。
- Character.updateScene（D1138463）读取 Data.getCharData、outfit features/texture。

### 7.2 滑板
- 16 个配置条目（`embedded-0.json`）；Hoverboard（D1086214）读取 board features/powerups，user.boardPowers 选择模型能力。
- 消耗库存模型：spendHoverboard 减 ShopSettings 库存；returnHoverboard 加库存但调 gameSettings.save（保存 owner 不匹配，静态风险待修）。

### 7.3 道路与随机化
- 三套道路数据：idle（1,296 B）、basic（35,004 B）、full（1,289,575 B）。
- RouteBuilder：minDistanceBetweenRepeats=2700，隧道共享 distance + 0.75*2700=2025；但 picked 后 Object.assign 无条件重赋，防重复覆盖异常（重构必须修）。
- 难度：level=floor(time/20)，Route clamp 0..3 对应 easy/normal/hard/expert；hard 额外 bonus_short/bonus_long/pogostick_start。
- headstart 增加 stats.time，非纯现实秒计时。

### 7.4 道具与经济
- 消耗品（magnet/jetpack/air/pogo 等）、永久升级（maxUpgrade=levels.length，cost0 变 -1 为配置边界）、mysteryBox（转领奖，记 buy-mystery）。
- 货币：coins、keys（premium）。canBuy 只验证 cost<=user[currency]，boost 另 counter<max；不检查 available/locked/purchased/cost>=0（重构须补）。
- Save Me：cost=2**paidRevivals；free/paid 在 reset 清 0。

### 7.5 任务与奖项
- 任务：每组 3，按 id 恢复并 clamp 到 amount；progress=min(data[id], params.amount)；完成发 onCompleteMission 并 User.progressMission + save。跳任务 UI 1700 coins 直扣，不经 onCompleteMission（不等价自然完成）。
- 奖项：12 组 × 4 tier，末 tier 附 Infinity/reward 0；单局金币 handler 要求 stats.coins 严格 === goal（非 >=）；领取 2000 ms 后加 keys，非事务。

### 7.6 本地化
- 11 份 lang JSON，260 键/份，无相对 en 缺键或多键；占位符不一致 44 条差异。中文浏览器缺省英文，ur/hi 显式选择，无 fallback 不当已存在。

### 7.7 音频与动画
- 29 个 OGG（时长/响度/触发未完整测）；主动画按 fps/帧区间裁 clip、复用 times/values；骨骼数据纹理。GB 内部模型归属/三角/骨数/UV/材质通道待解码验证。

### 7.8 美术资源（体积结构，来自交接 ZIP）

| 资源组 | 文件数 | 原始字节 |
|---|---:|---:|
| characters-basic | 9 | 24,456,040 |
| characters-idle | 36 | 2,636,706 |
| bundles/1106-bali 等 | 14 | 3,697,496 |
| js（含备份） | 6 | 3,552,338 |
| data | 15 | 1,464,946 |
| game-basic | 13 | 580,178 |
| game-full | 1 | 620,836 |
| boards | 32 | 227,696 |
| ui | 2 | 278,049 |

原展开 38.2 MB → 目标单 ZIP ≤ 10 MB，需真实压缩策略（去重共享网格/材质/动画、量化、纹理/音频编码选择、本地分组渐进加载、对象池），不删功能。

## 8. 成功与失败条件

### 局内
- 成功：存活推进，累计距离/score/coins/任务进度；无固定终点胜利。
- 失败：真死（致命碰撞且滑板未保护）→ GAMEOVER。滑板保护吸收一次绊倒；教程 checkpoint 回退为非致命路径。

### 局外（成长）
- 任务组完成、奖项 tier 达成、角色/滑板/消耗品/永久解锁、存档跨局保留。
- 无全局"通关"，局外目标为收集与解锁。

### 项目验收（硬门槛，不可放宽）
- 最终可运行 ZIP ≤ 10,000,000 字节（十进制），全部运行内容含引擎/代码/角色/场景/音频/字体/配置/后加载资源，无 CDN/远程 bundle/二次下载。
- AHA 纯单机无网络，全新缓存离线运行所有功能；无第三方登录/支付/真实广告请求。
- 冷启动（宿主点击 → 首个真正响应玩家操作的游戏状态）≤ 7000 ms，1–2 GB RAM Android 真机独立取证。ZIP 解包/脚本解析/首帧/首次输入/内存/帧时间分开记录。
- 先保真后优化；不得删功能或换廉价占位。两项硬门槛无法同时达到 → FAIL/BLOCKED，提交实际权衡，不放宽或另写 Demo。

## 9. 界面布局

主 Canvas + HUD（承接原版静态结构，实际呈现待 C3 验证）：
- 标题屏（IDLE）：PRESS TO PLAY、角色/滑板/商店/任务/奖项入口。
- 跑酷 HUD（RUNNING）：score、coins、距离/任务进度、道具图标与剩余、滑板状态、暂停按钮。
- 暂停面板（PAUSED）：RESUME/退出。
- Save Me 面板（GAMEOVER）：倒计时 6 秒、keys 余额、revive/notEnoughCurrency。
- 结算/重开（GAMEOVER）：本局成绩、任务完成、再来一局。
- 商店/角色/滑板/任务/奖项面板：购买、解锁、升级、跳任务、领奖。

界面文案默认英文：PRESS TO PLAY、RESUME、REVIVE、SHOP、CHARACTERS、HOVERBOARDS、MISSIONS、AWARDS、PLAY AGAIN 等。HTML `lang="en"`。

## 10. 验收条件（可检查，prototype 阶段）

prototype 阶段验收 = 设计完整性与可追溯性，非可玩构建：
1. /workflow/prototype.md 存在且包含本文件全部章节，参考路径完整可回溯。
2. 核心循环覆盖标题→intro→RUNNING→输入→碰撞→GAMEOVER→复活/重开完整路径。
3. 状态机 4 态 + 转移方法 + 不变量已定义，与原版模块 28 一致。
4. 输入映射每项标注原版 owner 与重构 owner。
5. 内容范围覆盖角色/滑板/道路/道具/经济/任务/奖项/本地化/音频/动画/美术资源结构。
6. 成功失败条件区分局内/局外/项目硬门槛。
7. 界面布局列出全部主要面板与默认英文文案。
8. 已知限制与 BLOCKED 项如实列出（编辑器/MCP/真机/许可/GB 解码）。
9. 产物清单与下一阶段依赖明确。

下一阶段（art）进入依据：本文件已确认 + 资产转换工作台计划就绪 + 代表样本测试协议就绪。代码阶段进入依据：资产小样在真实 Creator 3.8.7 预览/编辑/导出 Web 视觉验证通过。

## 11. 已知限制与 BLOCKED

| 项 | 状态 | 说明 |
|---|---|---|
| Creator 编辑器/MCP 工具 | BLOCKED | 本轮无 Creator 执行器或 MCP 通道工具可用；C0 要求的服务器端 Creator 3.8.7 + Funplay/harady MCP 握手未验，本地安装仅协作不替代远端门禁 |
| 原版自然完整一局 | BLOCKED | D0 仅到首教程 checkpoint 158 分；完整失败/付费复活/重开/全角色路径未覆盖；工厂 Chromium 原包启动曾 init undefined/404（本地 loopback 正常） |
| GB 二进制解码 | BLOCKED（静态） | 47 GB 元数据和 parser 静态实现；原 magic/metadata/buffer 解码、几何骨架动画 UV、模型导出未完成；gzip 提示待检 |
| AHA 宿主 / 2GB 真机 | BLOCKED | 无 APK、宿主实现、真实 2GB 设备、冷暖下载/解包/WebView、PSS/RSS/FPS/堆/长局证据 |
| 正式 AHA SDK | BLOCKED | 外壳 h5sdk、Poki 是旧链非正式目标契约；mock JSON 仅建议未实现 |
| 原版权商业复用/发布 | NEEDS_CONTEXT | 解析授权已给；原品牌/模型/动画/UI/音频/字体/包内工具的商业衍生/再分发许可未知；不发布 |
| 原始开发工程 | NEEDS_CONTEXT | 当前为混淆压缩 Webpack H5 成品；无 C#/source map/原 FBX/完整 AST |
| 引擎版本 | 风险 | 项目锁 3.8.7，框架已验证案例为 3.8.8 独立 Web 工程；Creator 编辑器工程超出框架已验证范围，代码阶段须重新核实 |
| 框架已验证案例 | 参考 | `games/ball-sort-fusion` 用 3.8.8 独立 Web 工程，无 Creator GUI 工程/原生包；不照搬其关卡/撤销/Worker/模块拆分 |

## 12. 产物清单

本阶段产物：
- `/workflow/prototype.md`（本文件）

本阶段不产生（属后续阶段）：
- 资产转换工作台、asset_source_map、小样 → art 阶段
- parity-matrix.csv、architecture.md、size-budget.csv、Cocos 工程 → code 阶段
- 真机/AHA/冷启动实测、构建 ZIP → test 阶段

C0 计划中 environment-capability.md / environment-receipt.json / source-inventory.json / asset-conversion-plan.md / parity-matrix.csv / architecture.md / size-budget.csv / cold-start-and-low-end-plan.md / risk-and-unknowns.md 属 C0 细分交付，本 prototype 阶段以其设计内容收敛于本文件，具体多文件产物在 art/code 阶段按 cocos-chain-plan.md 产出。

## 13. 阶段真实验证结果

- 已实际读取本轮全部选定品类/框架知识与主 Skill 入口。
- 已实际读取技术交接 ZIP 的 04/05/08/10/11/remaining_unknowns 章节与 D0 客户端证据。
- 已实际读取 cocos-chain-plan.md（用户最新独立计划）。
- 本阶段为设计定义，未执行 npm run build/test/check（属代码/测试阶段），未构建可玩产物，未运行浏览器，未做真机/AHA/冷启动实测。
- 本阶段无源码/资源修改，无需重新验证。
- 已知限制与 BLOCKED 项如实记录于第 11 节。

## 14. 下阶段依赖与风险传递

art 阶段必须先：
- 调用 inspect_assets 清点工作区现有资产（当前工作区无资产，需从原 ZIP 经合法转换链引入）。
- 输出 `/workflow/art-manifest.json`（`{assets:[{path,sha256,usage,source}]}`，每项非空字符串）。
- 先做一个静态障碍/滑板 + 一个带真实骨骼/动画的角色小样，在真实 Creator 3.8.7 预览/编辑/导出 Web 视觉/动画/碰撞验证。
- GB→标准可编辑 Cocos 资产转换链须落实工具来源/许可与验证门，不用近似或静态截图冒充。

关键风险传递：
- 编辑器/MCP 不可用 → art/code 的 Creator 端编辑/烘焙/真机验证 BLOCKED，仅可做本地转换与 Web 引擎验证。
- 原资产许可未知 → 不发布，研究候选。
- 10 MB / 7 s 硬门槛 → 需真实压缩策略与低端机独立取证，不放宽。

---

## 15. C0 技术并行补证（2026-11-20 · attempt 1）

本章为同一 prototype 阶段的技术研究补充，与先前 §1–§14 为同一 C0 产物，不启动 C1/art/code 或接受阶段确认。

### 15.1 新增参考附件校验

已通过 `list_reference_archive` + `read_reference_archive` 实际读取以下6个新增参考ZIP。每个附件的 archive SHA-256、条目数、展开字节及核心文档已逐一验证：

| 附件 | archive SHA-256 | 条目 | 展开字节 | 核心发现 |
|---|---|---:|---:|---|
| GB-static-sample | 60e680db...b38a31b77 | 6 | 33,995 | Big Kahuna 静态板 glTF 导出(250顶点/222三角)；证实 GB 节点矩阵 w=0 问题 |
| GB-skeletal-sample | fb3ed2a1...91bbbc | 8 | 11,913,470 | Jake 骨骼角色 glTF 导出(3321顶点/48joints/76tracks)；逆绑定矩阵、权重归一化、四元数连续性已验结构 |
| GB-clip-index | 96f457a3...020eb8c | 5 | 127,307 | 173条命名动作索引(3 idle + 170 game)；24fps；6组 module 偏移；introRun 同名冲突；coverage 56.41%/96.78% |
| GB-animation-coverage | bb591b91...331b92 | 6 | 1,099,565 | 全22资产(9game+9idle+4chaser)覆盖：1586实例、5,836,379源关键帧；精确共享524唯一/2336引用；Dog_Bite_After异常 |
| GB-animation-pool-proof | 7c828f36...55de27c | 4 | 18,122 | 真实共享池ZIP：baseline 18,392,086B → pooled **7,566,364B**(-58.86%)；全22时间轴无删减 |
| GB-animation-predictor-proof | 14396698...6ca9cc1b9e | 3 | 11,102 | 预测压缩ZIP：pooled → predicted **6,107,214B**(-19.29%)；逐块可逆差分+ZigZag+字节重排 |

### 15.2 证据范围论述

**已证明**（静态结构+数据完整性，非Cocos运行时）：
1. GB 容器格式完全可解码：Float32 magic + UTF-16LE JSON manifest + typed buffer + zlib/deflate
2. 静态网格 glTF 导出：Big Kahuna 板 → 标准 glTF 2.0(250顶点/222三角/6节点)，w=0已修正为v2
3. 骨骼角色 glTF 导出：Jake game → 51节点/48joints/76tracks/349.29s时间线，逆绑定矩阵逐份保留、权重归一化误差1.39e-5、四元数误差4.14e-5、TRS重组误差8.60e-8
4. 全22资产动画覆盖：1586个clip实例完整索引，无截断/无空轨道(仅Dog_Bite_After例外)
5. 精确数组共享：times 99.8%重复(23.3M→46.6K唯一)、values 56.8%重复(82.8M→35.7M唯一)
6. 共享池真实ZIP：18.39MB → 7.57MB (无损，22资产完整保留)
7. 预测压缩真实ZIP：7.57MB → **6.11MB** (无损，逐数组SHA验证)

**未证明**（BLOCKED或NEEDS_CONTEXT）：
1. Cocos Creator 实际 glTF 导入/骨骼绑定/动画播放 → BLOCKED(无编辑器环境)
2. 10MB全包可行性 → NEEDS_CONTEXT(动画6.11MB已证，剩余3.89MB尚不确定能否容纳)
3. 冷启动≤7s → BLOCKED(无真机)
4. 1-2GB RAM运行稳定性 → BLOCKED(无真机)
5. AHA宿主集成 → BLOCKED(无SDK)
6. introRun同名映射实际行为 → NEEDS_CONTEXT
7. Dog_Bite_After是否实际被调用 → NEEDS_CONTEXT

### 15.3 资产到 Cocos 3.8.7 转换契约摘要

完整机读契约见 `/c0-technical-research/asset_transfer_contract.json`。转换链路：

```
原 GB → gb-model-tools 4.3.0 → glTF 2.0 (.gltf+.bin)
       → Cocos Creator import pipeline → .mesh/.skeleton/.anim/.material
       → .prefab/.scene → web-mobile build → dist/
```

**关键转换映射**：

| 源格式 | 目标 Cocos 类型 | 转换链 | 风险 | 证据 |
|---|---|---|---|---|
| GB(含骨骼+动画) | cc.Mesh + cc.Skeleton + cc.AnimationClip | GB→glTF→Cocos import | critical | proven-sample(Jake) |
| GB(静态网格) | cc.Mesh + cc.Material | GB→glTF→Cocos import | medium | proven-sample(BigKahuna) |
| WebP 贴图 | cc.Texture2D/SpriteFrame | 直接导入 | low | unverified |
| OGG 音频 | cc.AudioClip | 直接导入 | low | unverified |
| WOFF2 字体 | cc.Font | 导入或转TTF | low | unverified |
| JSON 配置 | TypeScript schema + static data | 手工映射 | medium | — |
| HTML/JS 脚本 | 完全丢弃 | 从配置重建TS | — | — |

**24/25fps clip切片逻辑**：
- 标准帧率为24fps，game的6个module偏移为帧单位(0/2455/3272/3993/7339/7573)
- module 105 `addScene` 按 fps 计算秒数并 clamp 到原始时长
- module 154 `fromAnimation` 按每轨道 start/end 关键帧位置裁切(不含end帧)，首帧归零
- IconJump/IconRoll 仅0.1帧短区间，保留为单帧pose clip

**introRun异常处理**：idle和game时间轴均存在同名`introRun`，module 288 `refreshScenes`先注册idle再game，同名覆盖行为取决于加载时序。**不能删除任一个条目**，迁移时须保留两个版本并在运行时按原版时序选择。待验。

**Dog_Bite_After异常**：module 249中 fps=25(非24!)、offset=50、frames=[220,228]→start=10.8s，超过 model-dog-movement.gb 总时长10.458s，产生负时长，34轨道切片空。静态发现，不确认是否被调用。**不删除、不补造动画、不称已修复**。

### 15.4 精确预算

完整预算表见 `/c0-technical-research/offline_zip_budget.csv`。

**动画池（已证）**：

| 阶段 | ZIP字节 |
|---|---:|
| 原始重复基准(22资产独立) | 18,392,086 |
| 精确共享(524唯一数组) | 7,566,364 |
| **预测压缩(差分+ZigZag)** | **6,107,214** |

**全包预算**：

| 项 | 估计ZIP字节 | 状态 | 预算归属 |
|---|---:|---|---|
| 动画池(22资产) | 6,107,214 | PROVEN | animation_pool |
| characters-basic 网格/骨骼(动画已计入pool) | ~17,558,000 | **关键瓶颈** | remaining |
| 环境/列车(6 GB) | ~1,800,000 | 未验 | remaining |
| 追捕者网格(4 GB) | ~249,000 | 未验 | remaining |
| 贴图(WebP ~77个) | ~697,000 | 估算 | remaining |
| 音频(29 OGG) | ~790,000 | 估算 | remaining |
| 配置/语言(17 JSON) | ~120,000 | 估算 | remaining |
| 字体(3 WOFF2) | ~80,000 | 估算 | remaining |
| UI atlas | ~240,000 | 估算 | remaining |
| PNG icons | ~145,000 | 估算 | remaining |
| Cocos引擎JS | ~1,200,000 | **未验证** | remaining |
| 游戏TS编译后 | ~120,000 | 未验 | remaining |
| HTML外壳 | ~5,000 | 微量 | remaining |
| **remaining 合计(估)** | **~23,004,000** | — | — |
| **总目标** | **10,000,000** | — | — |
| **remaining 目标** | **3,892,786** | — | — |
| **remaining 缺口** | **~19,111,000** | — | — |

**核心矛盾**：characters-basic 的9个角色GB在原ZIP中占17.56MB压缩字节，其中动画部分已通过共享池从18.39MB压缩至6.11MB，但**网格/骨骼几何数据**仍是主要瓶颈。原始存储缓冲区总计30,346,805B、解码122,343,830B，远超剩余预算。

**不确定性与实测门禁**：
1. 网格/骨骼的实际 Cocos 序列化+压缩后字节 → **未知**，必须实际构建才能确定
2. Cocos引擎最小模块裁剪后字节 → **未知**，依赖3.8.7官方裁剪能力
3. 纹理是否需要ASTC/ETC2及其对体积的影响 → **未知**
4. 原版9角色是否可共享网格拓扑(仅换贴图/比例) → **待验**（可能大幅减少几何冗余）
5. 环境/列车的GB转换后体积 → **未知**

**预算结论**：动画6.11MB + 剩余需≤3.89MB，面对原始~23MB的非动画资源估算，缺口约19MB。闭合路径依赖：
(a) 角色共享网格+差异贴图（如9角色共享同一骨骼拓扑→单份几何）
(b) 网格量化+Draco/meshopt压缩
(c) Cocos构建tree-shaking引擎
(d) 纹理质量降档作为最后手段（需视觉验收）
(e) 环境LOD/简化
上述均需实际Cocos构建验证，不能预判通过。

### 15.5 Cocos原生集成方案与验证器设计

完整方案见 `/c0-technical-research/native_cocos_integration_plan.md`。

**工程架构**：不套用CFW/DADAPET框架，采用轻量原生架构，维护清晰的：
- `scripts/core/` — GameStateMachine, EventBus, StorageManager
- `scripts/gameplay/` — PlayerController, LaneSystem, RouteBuilder, CollisionSystem, CoinSystem, PickupSystem
- `scripts/characters/` — CharacterManager, HoverboardController, ChaserController  
- `scripts/economy/` — ShopSystem, MissionSystem, AwardsSystem
- `scripts/ui/` — UIManager + 各面板

**编辑/运行分离**：
- 编辑模式：标准 .gltf 导入 → .mesh/.skeleton/.anim meta 自动生成 → .prefab/.scene 可编辑
- 构建模式：web-mobile 最小模块(3d-core/skeletal-animation/mesh-renderer/sprite/label/audio/input/ui/tween) + 动画共享池 + 纹理压缩

**验证器设计**（不依赖Creator环境）：
1. glTF结构验证器：accessor边界、节点层级、骨骼索引、动画通道完整性
2. 动画完整性验证器：逐数组SHA对比原始解码值
3. 资产覆盖验证器：源→目标1:1映射检查
4. 预算验证器：各组字节加总对比10MB目标

**小样测试协议**（待正常Creator环境）：
1. 静态板Big Kahuna: glTF→Creator导入→编辑器预览→Web构建→截图对比
2. 骨骼角色Jake: glTF→Creator导入→骨骼绑定→3个idle clip播放→Web构建→同状态截帧

### 15.6 完整产物清单

C0技术并行补证产物（与先前§12产物分离）：

| 产物 | 路径 | 说明 |
|---|---|---|
| 资产转换契约(JSON) | `/c0-technical-research/asset_transfer_contract.json` | 完整源→目标映射、SHA、风险、证据等级 |
| 动画clip契约(MD) | `/c0-technical-research/animation_clip_contract.md` | 24fps切片逻辑、共享池策略、introRun/Dog_Bite_After处理 |
| 离线ZIP预算(CSV) | `/c0-technical-research/offline_zip_budget.csv` | 逐组字节预算、缺口分析、不确定性 |
| Cocos集成方案(MD) | `/c0-technical-research/native_cocos_integration_plan.md` | API设计、工程目录、构建策略、验证器 |
| 验证矩阵(CSV) | `/c0-technical-research/validation_matrix.csv` | 22条验证项：7 PROVEN + 1 NEEDS_CONTEXT + 14 UNVERIFIED |
| 未知项总账(MD) | `/c0-technical-research/unknowns.md` | 7 BLOCKED + 15 NEEDS_CONTEXT + 6 RISK |
| 原型定义(MD) | `/workflow/prototype.md`（本文件，含§15补充） | 工厂阶段报告 |

### 15.7 下一实际环境验证的可执行手册

**一旦Creator 3.8.7环境可用**（本地或远端）：

| 步骤 | 操作 | 预期验证 | 失败处理 |
|---|---|---|---|
| E-01 | 创建空Cocos工程,导入board-bigkahuna-v2.gltf | 编辑器预览网格/材质 | 检查glTF合规性/矩阵修正 |
| E-02 | 导入jake-game.gltf(51节点/48joints) | 骨骼层级可见/蒙皮绑定 | 调查joint限制/绑定差异 |
| E-03 | 在Jake上播放3个idle clip | 动画播放/四元数/插值验证 | 检查插值模式/通道映射 |
| E-04 | Web-mobile构建+测量产物字节 | 引擎最小模块字节实测 | 调整模块配置/排除非必需 |
| E-05 | 共享池运行时动态clip创建 | cc.AnimationClip API可用性 | 研究替代方案(预生成clip) |
| E-06 | 9角色网格共享可行性调查 | 是否同拓扑仅换贴图/比例 | 评估几何去重策略 |

**一旦目标设备可用**（1-2GB RAM Android + AHA）：

| 步骤 | 操作 | 预期验证 |
|---|---|---|
| D-01 | 完整构建ZIP安装至AHA WebView | 冷启动计时、首操作延迟 |
| D-02 | PSS/RSS/JS heap监控 | 内存峰值/稳态 |
| D-03 | 20轮重开 | 内存泄漏/帧率降级 |
| D-04 | 后台切换恢复 | 存档/状态恢复 |

### 15.8 本轮证据回执

| 证据来源 | archive SHA-256 | 读取工具 | 核心文档已读 |
|---|---|---|---|
| GB-static-sample ZIP | 60e680db...b38a31b77 | list/read_reference_archive | ✓ 技术准备与两件样本.md, README.md |
| GB-skeletal-sample ZIP | fb3ed2a1...91bbbc | list/read_reference_archive | ✓ README.md, skeletal-probe-receipt.json |
| GB-clip-index ZIP | 96f457a3...020eb8c | list/read_reference_archive | ✓ clip-index-review.md, receipt.json |
| GB-animation-coverage ZIP | bb591b91...331b92 | list/read_reference_archive | ✓ coverage-review.md, receipt.json |
| GB-animation-pool-proof ZIP | 7c828f36...55de27c | list/read_reference_archive | ✓ pool-review.md, receipt.json, zip-verification.json |
| GB-animation-predictor-proof ZIP | 14396698...6ca9cc1b9e | list/read_reference_archive | ✓ predictor-review.md, receipt.json |
| cocos-chain-plan.md | 4b7e4899...038b0c16 | read_reference | ✓ 完整文档 |
| SubwayCocos-technical-handoff ZIP | 8312266b...2197e0e5 | list_reference_archive(子代理) | ✓ 23文件目录+关键章节摘要 |
| D0-client-evidence ZIP | 4b2c6ea2...bf90db2 | list_reference_archive(子代理) | ✓ 68文件目录+阻塞报告 |
| Subway_Surfers_Bali ZIP | 2761fa4f...0f45bf2 | list_reference_archive(子代理) | ✓ 185文件结构目录 |

本轮未执行原包源脚本、未修改项目文件、未使用Creator登录绕行、无正式发布。远端Creator 3.8.7及Funplay/harady双MCP安装门槛仍BLOCKED。C0未完整通过，不能派发C1批量生产或接受阶段确认。

---

## 16. C0 非动画预算纠正与补充映射（2026-11-20 · attempt 1 续）

本章基于用户第7份证据ZIP（`GB-nonanimation-budget-proof-20261120.zip`，SHA256 `421bccf3befe027b48a64031b320e17d683085cceb4428a81aa7229d0538395b`，7文件/1,676,116B展开）的完整机读数据，纠正 §15.4 的预算错误，并产出6个新的机器可读映射/分析文件。

### 16.1 预算纠正

§15.4 的**核心错误**：将 characters-basic 9个角色GB的全部 ~17.56MB ZIP 字节当作"网格/骨骼几何数据"，与动画池 6.11MB 双重计算。

**实际情况**（证据 budget-review.md + gb-block-census.json 逐块验证）：

| 计量项 | 值 |
|---|---:|
| 22个池内GB原始字节合计 | 27,324,752 B |
| 其中动画引用编码块 | 25,730,908 B |
| 剩余非动画段（几何/骨骼/元数据） | 1,593,844 B |
| 剩余段 DEFLATE 代理 | 1,174,584 B |
| 独立动画池实际ZIP | 6,107,214 B |
| 25个非池GB源ZIP字节 | 3,468,284 B |
| 图片（74） | 765,451 B |
| 音频（29） | 925,280 B |
| 字体（3） | 60,534 B |
| JSON配置（17） | 112,267 B |
| **资产代理合计** | **12,613,614 B** |
| **10MB预算减去池后剩余** | **3,892,786 B** |

**纠正后矛盾**：资产代理合计 12.6MB 仍超硬预算 10MB 约 2.6MB（还未计 Cocos 引擎+新代码），但缺口从 §15.4 估算的 ~19MB 大幅降低至 ~2.6MB+引擎/代码。environment-full.gb（2.1MB ZIP，229K顶点/89K三角）是首要优化目标。

### 16.2 25个非动画池GB映射

详见 `/c0-technical-research/environment_asset_map.json`（25条记录，含顶点/三角/节点/几何/蒙皮/动画/加载组/风险标注）。

关键发现：
- environment-full.gb：2,107,157B ZIP，229,203顶点/89,490三角/63几何/66节点 — 最大单项
- props.gb：459,828B ZIP，41,212顶点/33,109三角/163几何/223节点 — 道具库
- environment-basic.gb：504,039B ZIP，54,519顶点/21,128三角 — 可能与full有LOD重叠
- mystery-box.gb：第23个含动画GB（1.583s），不在22资产池中，需独立处理

### 16.3 纹理owner映射

详见 `/c0-technical-research/texture_owner_map.json`（74条记录，含SHA256/字节/owner分类/材质绑定/纹理槽/重复标注）。

重复文件已标记：
- yutani-tex/tex-1/tex-2 三文件同SHA — 单套装无变体
- trains-tex 与 trains-tex@2x 同SHA — 缓存破坏副本
- train-start 与 train-start-cc3e0b070cf68 同SHA — 缓存破坏副本
- environment-tex 与 environment-tex@2x 同SHA — 缓存破坏副本

### 16.4 路线chunk依赖映射

详见 `/c0-technical-research/route_chunk_dependency_map.json`。三套chunk配置（idle 1.3KB / basic 35KB / full 1.29MB）映射到各自的环境/列车/纹理/道具依赖。chunk内部结构未解析（标记NEEDS_CONTEXT）。

### 16.5 动画契约纠正

详见 `/c0-technical-research/animation_contract_corrections.md`。纠正内容：
1. Clip切片公式：先加帧偏移再除fps再clamp，不能混用帧号与秒
2. Dog_Bite_After：保留为空clip，标记 NEEDS_RUNTIME_EVIDENCE
3. Mystery-box：第23个含动画GB，2几何4节点0蒙皮，1.583s刚体动画（箱体+盖子），不入池独立处理

### 16.6 原生导入方案

详见 `/c0-technical-research/world_native_import_plan.md`。覆盖：
- GB→glTF→Cocos完整转换链（8阶段风险矩阵）
- Creator工程目录规划
- 6组资产加载策略（preload/idle/basic/full/boards/characters）
- 4个关键技术决策点（共享池/环境优化/道具共享/材质切换）
- 8个BLOCKED/NEEDS_CONTEXT项

### 16.7 纠正后的产物总清单

| 产物 | 路径 | 来源 |
|---|---|---|
| 原型定义 | `/workflow/prototype.md`（本文件） | §1-§16 |
| 资产转换契约 | `/c0-technical-research/asset_transfer_contract.json` | §15 |
| 动画clip契约 | `/c0-technical-research/animation_clip_contract.md` | §15 |
| 离线ZIP预算（旧，已被纠正） | `/c0-technical-research/offline_zip_budget.csv` | §15（废弃） |
| **纠正后预算** | `/c0-technical-research/asset_budget_corrected.csv` | §16 |
| Cocos集成方案 | `/c0-technical-research/native_cocos_integration_plan.md` | §15 |
| 验证矩阵 | `/c0-technical-research/validation_matrix.csv` | §15 |
| 未知项总账 | `/c0-technical-research/unknowns.md` | §15 |
| **环境资产映射** | `/c0-technical-research/environment_asset_map.json` | §16 |
| **纹理owner映射** | `/c0-technical-research/texture_owner_map.json` | §16 |
| **路线chunk依赖映射** | `/c0-technical-research/route_chunk_dependency_map.json` | §16 |
| **动画契约纠正** | `/c0-technical-research/animation_contract_corrections.md` | §16 |
| **原生导入方案** | `/c0-technical-research/world_native_import_plan.md` | §16 |

### 16.8 证据回执

| 证据 | archive SHA-256 | 文件数 | 展开字节 | 核心验证 |
|---|---|---:|---:|---|
| GB-nonanimation-budget-proof | 421bccf3...0538395b | 7 | 1,676,116 | 185文件SHA全匹配，47GB全解码，逐块预算量化 |

### 16.9 限制声明

- 代理量不等于最终Cocos构建字节；DEFLATE代理是分析流非可用Cocos资源
- Chunk JSON内部结构未解析，路线段→道具→碰撞的精确映射待C1
- 25个非池GB的glTF转换与Cocos导入均为pending状态
- environment-full优化（实例化/共享/LOD/Draco）需实际Creator环境验证
- C0仍未完整通过，Creator 3.8.7 + MCP + 真机门禁依旧BLOCKED
