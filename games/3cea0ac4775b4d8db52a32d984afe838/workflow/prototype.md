# 原型阶段记录 · Harvest Simulator 93047 甘蔗换皮续接

阶段：prototype，attempt 1，resume=False，AI 自主决策模式。

## 1. 原版基线（本次导入候选）

- `prepare_project_environment`：`ready=true`，沙箱 bubblewrap。依赖安装退出码 0，桌面与手机浏览器检查退出码 0。
- 暂存目录 `.game-agent/build`，复制 32 个文件、7,372,461 B，排除 `.md` 3 个。构建 SHA-256 `1d4391b7ebcf753740f965d7a51bed3f1c8d27b1348a46c57f94cf8ee05c9e77`。
- 平台基线报告 `evidence/baseline-import-browser.json`：desktop 1280×800 和 mobile 390×844 均为 HTTP 200，errors 为空，failedScripts 为空，passed=true。
- 无 `package.json`，工程属于静态 Web（PlayCanvas 1.77.0 + Ammo wasm）。原构建输出目录未改变。

### 入口与内层启动实测

| 探针 | 入口 | 视口 | 结果 | 证据 |
| --- | --- | --- | --- | --- |
| 内层启动 + 键盘驾驶 | `game/index.html` | desktop | 无页面错误；场景、甘蔗图标 HUD、货量条、钱数、Daily gift 按钮都已显示；按 ArrowUp/ArrowLeft 后画面变化 | `evidence/gameplay/adb0a6dbf6314c0d8837f397cfc591ed/` |
| 外层 iframe 启动 | `index.html` | mobile | 无页面错误；iframe 内游戏可见，触屏方向键/油门/刹车布局完整；底部 50 px Banner 区为空白（无 SDK） | `evidence/gameplay/be820921111a44539fba9826714358a6/` |

截图核验观察：车辆已是青绿/米白的甘蔗样件配色，地表为赤土，顶部田块进度用甘蔗图标 `cane-hud.png`。远处田块仍是原版绿色作物网格，称重棚仍是原蓝色桁架，这两项和其余 10 个作物都还没有替换，留给美术阶段。

### 关键文件哈希（SHA-256）

| 文件 | 字节 | SHA-256 |
| --- | --- | --- |
| index.html（外层壳，含 SDK/Banner） | 7,148 | 0752c451a16a90e7825728f72b7c9749ae4b981be03b6ba7a69adf3335e86ed2 |
| game/index.html（内层） | 667 | 31597c9cbbfee040b291a08dc9f726c44927ca0541d506706e864d1d53e84d1c |
| game/harvest-g4.js（G4 首轮） | 17,062 | 9ceef006762e4b28f586ff97cdc63c3d5ff127b8c6674514e5edbf3a2a9c34c2 |
| game/__game-scripts.js | 74,084 | 6ef8a80f1eba6868a0993db012be752c18847fdeffa3472023b33cd47e4ede2e |
| game/config.json | 223,752 | 2c66cabc1b105c7926ab7be9c7b59889dbfd8e9bf529a9319372381afb08ebe8 |
| game/2277227.json（场景） | 256,251 | 65d02ff42b4a03a57d244d6aee47f27c40d8f37afaded575e28232609f9867a1 |
| game/files/assets/239846439/1/harvest_models_fbx.glb | 1,671,728 | eb3edb433736b72fad939a6b63a3a8373bf5638b1adfad809af139b7f5b43ab0 |
| game/files/assets/239846315/1/atlas.png | 33,484 | fb11f47e51a74a287bb14d2d4c86bdcb7255e461c5cd0b46cd8ed0b6b8a2360f |
| game/files/assets/239900001/1/cane-hud.png（甘蔗首样 HUD） | 1,954 | 45f1a502a57ce1c584d19e183f016d7bd540d4e260f5f9344f3ee14eee2322eb |
| game/files/assets/239846396/1/dirt.jpg | 5,910 | 963cf590776a6b63408eecfe6628d89a9af6f0d253a3ffa4f7e89c638974ae88 |
| game/files/assets/239846389/1/LilitaOne-Regular.png | 23,348 | 25dcaa4c0ff9f04c7de5d25f66425fd9deb00f0ee90ae17213d5c42ceb8539f2 |
| game/playcanvas-stable.min.js | 1,766,329 | 7ad502873aa814fc5b2c74193806e088e92acc087230a11116c1a615804e1145 |
| game/files/assets/239846349/1/ammo.wasm.wasm | 441,312 | 75d9f5516e4e545c17f04726efa863db956213879fd7fac94ba8060daa343857 |
| handoff/cane-approved.png（已定视觉） | 2,038,895 | e8b0ddabf05ca58a0f41988a1f97ee4d776fcea76d2188601700966d591066b1（与需求一致） |

`handoff/cane-approved.png` 目前会被复制进 `.game-agent/build`。最终玩家包必须排除 `handoff/`，这一步留到测试/交付阶段处理，功能不依赖它。

## 2. 核心循环与状态（保持不变）

驾驶（键盘方向键 / 触屏四键）→ 进入田块，割台接触作物实例，按 `harvest` 脚本密度扣除并留茬 → 货量条上升，田块进度上升 → 货量满（FULL 图标），割台抬起停止收割 → 驶入称重棚 `barn` 触发区，卸货清零，钱增加（cash_register 音效）→ 升级面板：幅宽/容量/速度三项和 4 款车皮，支持付费或广告解锁 → 种植/成长按 `gameManager.crops`（model、icon、crop_name、crop_price、duration、bar_color）和 rarity → 存档刷新后保留钱、等级、车皮。

失败条件：本游戏无失败结局，满仓只阻止继续收割。成功事件为田块收割完成提示（`completeMessage`）。

## 3. 本轮要修改的行为

- 美术（G2b/G3）：按 `handoff/cane-approved.png` 精修青绿收割机、青紫甘蔗、留茬、短蔗段、开放称重棚和 HUD，再把 11 个作物槽位逐一换成不同的真实作物，并替换车辆 4 皮、割台段、田景、天空雾色、atlas 图标与字体。资源路径、asset id、renderIndex、atlas 帧 rect 和 pivot、碰撞体、轮组和割台枢轴保持契约。
- 代码（G4）：在现有 `game/harvest-g4.js` 上扩展签到/任务/成就等已批准项，接入画布内文字本地化（EN/FR/UR，含 RTL），拆分激励与插屏、冷却、可信回执和 Banner 分档。缺真实 AHA SDK 合同时只做安全可验证的边界。
- 测试（G5/G6）：完整离线 ZIP ≤10 MB，排除 handoff，双入口双视口回归。

## 4. 保留功能（不得删除或改变）

原驾驶物理与碰撞（Ammo）、11 个作物槽位和种植/成长/收割/留茬、满仓抬割台、称重棚卸货售卖、三项升级与 4 车皮、镜头切换（E）、静音（M）、重置进度、原存档键与格式、外层 `index.html` 的 SDK/Banner/iframe 逻辑与 `MIAD`/`MIAD_NEXT` 回调、调试 L 键行为、G4 独立礼物账本（IndexedDB `harvest-93047-g4-v1`）。

## 5. 验收步骤（后续阶段沿用）

1. 两入口（`index.html`、`game/index.html`）在 desktop 1280×800 与 mobile 390×844 启动，console 无错误。
2. 自然驾驶进田，田块进度与货量上升，作物留茬可见。
3. 驾驶直到满仓，出现 FULL 并抬割台；驶入称重棚，货量归零，钱增加。
4. 打开升级面板并完成一次付费升级；刷新页面后钱、等级和车皮保留。
5. 每个换皮资源核对路径、尺寸、atlas 帧、renderIndex、材质引用，并做原版/目标/当前同镜头三列截图。
6. G4：礼物领取幂等、跨日、断网可领；语言切换与 RTL；广告不可用、成功、失败、取消、超时分支。
7. 断网刷新可玩，打包 ZIP ≤10 MB。

## 6. 门禁与未闭合项（照实记录）

| 门禁 | 状态 | 原因 |
| --- | --- | --- |
| 原版基线构建、双视口浏览器启动 | 通过 | 本次 prepare_project_environment 与两次探针 |
| 真实 AHA 宿主 / 真实 SDK 回调 | 未通过（未取证） | 隔离环境无宿主，外层远程 SDK 不可达；standalone 下广告请求直接回退 failback |
| 真实广告展示与回执 | 未通过（未取证） | 无供应商合同和凭据 |
| 1–2 GB RAM 真机、AHA 点击到可操作 ≤7 秒 | 未通过（未取证） | 无设备通道 |
| 完整离线 ZIP ≤10 MB | 待测试阶段 | 当前暂存 7.37 MB，其中 handoff 设计图 2.04 MB 须排除 |

上一项目的原包拆解和 SDK 阻塞已有档案（handoff/PLAN-context.md、roadmap-10.8.md），本阶段按需求没有重复审计。

## 7. 本阶段 AI 决策

- 以本次导入候选作为原版基线，沿用已批准甘蔗设计，不重做方向问卷，直接放行美术阶段（已用 request_user_input 记录）。
- 宿主、真实广告、真机三类门禁保留"未通过"状态，不伪造，也不阻塞可独立推进的美术和代码工作。

## 8. 技能使用

读取 existing-game-iteration 1.0.0、h5-canvas-reskin 2.0.0、casual-game-art-style 的完整入口。本阶段只用到基线和续接规则；换皮工作台问卷因设计已定而跳过。本阶段没有修改源码或资源。
