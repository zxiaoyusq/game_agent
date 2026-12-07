# 原型阶段报告 — Harvest Simulator 逆向拆解

**项目 ID**：d0e09eed9e90429ca1769e9a7d574ccc  
**阶段**：prototype（原型定义 / 静态逆向取证）  
**执行轮次**：attempt=1，resume=false  
**本轮状态**：静态取证完成；本轮补读全部冻结 Skill 正文、刷新本报告、补写未知清单与单文件全书

---

## 0. Skill 阅读确认（本轮门禁）

本轮已用 `read_skill` / `read_skill_resource` 实际读取以下全部冻结正文，每份从字符 0 读至文件末尾；根 skill 在首次返回处截断后，以 `offset=17000` 与 `offset=20000` 续读至末尾（末段为「技能发布与同步」表，无 `next_offset` / `has_more`）。

| Skill 路径 | 名称 | 版本 | 读取状态 |
|---|---|---|---|
| `game-reverse-engineering/SKILL.md` | 游戏逆向与二开总集 | 10.5.0 | ✅ 完整（含续读后段） |
| `game-reverse-engineering/modules/engine-identification/SKILL.md` | 游戏构建引擎识别 | 1.1.0 | ✅ 完整 |
| `game-reverse-engineering/modules/hosted-minigame-harvest/SKILL.md` | 托管小游戏采集与全生命周期 | 1.4.0 | ✅ 完整 |
| `game-reverse-engineering/modules/gameplay-logic-reverse/SKILL.md` | 玩法逻辑/算法体系与 Trait 逆向 | — | ✅ 完整 |
| `game-reverse-engineering/modules/deliverable-book-template/SKILL.md` | 逆向拆解交付与报告模板 | 1.0.0 | ✅ 完整 |
| `game-reverse-engineering/modules/hosted-minigame-harvest/references/hosted-game-lifecycle.md` | 宿主小游戏端到端生命周期（建议配套） | — | ✅ 完整 |
| `game-reverse-engineering/references/execution-protocol.md` | 五步循环执行协议 | — | ✅ 完整 |

采用的方法：owner 与真实执行路径优先、原包身份/哈希先核验、证据分级（`[证据]`/`[推断]`/待验证）、只读编目、单文件自包含全书 + 页内导航。未套用 Cocos / BlockMaster 的案例参数、偏移、数值或版本结论；工厂框架标签 `native-web` 仅作任务承载，不是原包引擎结论。

---

## 1. 参考路径与包体身份

| 字段 | 值 |
|---|---|
| 参考 ZIP | `mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip` |
| ZIP SHA-256（工具实测） | `46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a` |
| ZIP SHA-256（用户提供） | `46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a` |
| MD5（用户提供，工厂未独立计算） | `f8b230e0e483cca2bc61cb58360a7d63` |
| CRC 完整性 | PASS（list_reference_archive 全 30 条无报错） |
| ZIP 条目数 | 30 |
| 展开总字节 | 5,259,444 B |
| 本机交叉核验（用户提供）| SHA-256 一致，MD5 一致，ZIP CRC PASS，30 项，5,259,444 B |

---

## 2. 玩法设计（逆向取证结论）

### 2.1 游戏类型与目标

Harvest Simulator 是**3D 收割模拟休闲游戏**，玩家驾驶拖拉机在农场地块收割作物、售卖换取金钱、购买种子并升级装备。游戏持续循环，无最终结束条件，无失败状态。

### 2.2 核心循环

```
驾驶拖拉机
  ↓
进入空地块 → PlantScreen 弹出
  → 选择种子（消耗库存，Wheat 无限）
  → 种下 → Harvest.grow_progress 从 0 增长
  ↓
作物成熟（grow_progress ≥ 1）→ bell 音效
  ↓
割刀（Cutter）触碰格子 → harvestCell()
  → BarCont 进度条更新
  → harvestedCount ≥ instanceCount → 地块收完
  ↓
车厢（Trunk）装满 → Arrow 指向 Barn
  ↓
进入 Barn → removeCargo() → 结算金钱
  → price_per_unit = 0.0025 × 2^crop_index
  → 触发插屏广告
  ↓
金钱 ≥ 20 → Arrow 指向 UpgradeArea
  ↓
升级速度/割幅/容量（花钱或看激励广告）
  ↓
8 关循环，spawnLevel((n-1) % 8)
  ↑—————————————————————————————————
```

### 2.3 状态机

| 状态 | 触发条件 | 退出条件 |
|---|---|---|
| 驾驶 | 游戏启动 / 关卡加载 | 进入触发区 |
| 种植选择 | 进入无作物地块 | 选择种子 / 离开 |
| 生长等待 | 种子种下 | grow_progress ≥ 1 |
| 收割进行 | 割刀触碰成熟地块 | 全部格子收完 |
| 售卖结算 | 进入 Barn，车厢有货 | removeCargo 完成 |
| 升级界面 | 进入 UpgradeArea | 关闭界面 |
| 种子购买 | 进入 BuySeedArea | 关闭界面 |
| 关卡切换 | 所有地块收完或触发下关 | 淡入淡出加载 |

### 2.4 成功条件

无明确"胜利"。核心正向进度：金钱累积 → 高级种子 → 更高单价 → 更快升级循环。

### 2.5 失败条件

**无失败状态**。存档即时持久化（localStorage），刷新后原样恢复。皮肤解锁在 `onDeleteProgress` 重置时明确保留，不受重置影响。

---

## 3. 引擎与技术识别

| 项目 | 结论 | 证据 |
|---|---|---|
| 引擎 | PlayCanvas 1.77.0 revision f90da0d (RELEASE) | `game/playcanvas-stable.min.js` 文件头 L1 |
| 渲染 | WebGL2（优先）→ WebGL1 → legacy 降级链 | `__start__.js` createDevice |
| 物理 | Ammo.js（Bullet）WASM，无 WASM 时回退 asm.js | `__modules__.js`、config.json wasm 资产 |
| 外层宿主 SDK | Hippoo h5sdk 1.8.0.0（外部 CDN） | `index.html` |
| 内层广告 SDK | Poki SDK（`game-cdn.poki.com` CDN） | `core.js`、`sdk.js` |
| 打包工具 | Rollup + Terser 单行压缩 | `__game-scripts.js` 结构特征 |
| 场景/配置格式 | PlayCanvas JSON（未压缩） | `config.json`（149 资产）、`2277227.json`（252 实体）|
| 3D 模型 | GLB v2，1 个 container，39 nodes，38 meshes | `harvest_models_fbx.glb`（本机用户提供 GLB 内部统计）|

---

## 4. 界面布局

| 界面元素 | 类 | 触发 |
|---|---|---|
| 加载屏（进度条） | `__loading__.js` | 启动时覆盖 canvas |
| 导航箭头 | `Arrow` | 距目标 >22 单位时显示 |
| 收割进度条 | `BarCont` / `RadialBar` | 割刀触碰地块后 |
| 种植选择界面 | `PlantScreen` | 进入空地块 |
| 生长进度界面 | `GrowScreen` | 地块正在生长时点击 |
| 种子商店界面 | `ShopScreen` | 进入 BuySeedArea |
| 升级界面 | `UpgradeScreen` | 进入 UpgradeArea |
| 静音按钮 | `MuteButton` | 常驻 HUD |
| 摄像机切换按钮 | `ChangeCamera` | 常驻 HUD（键盘 E）|
| 底部横幅广告 | AdSense（外层 HTML） | 常驻 50px 底栏 |

横竖屏自动切换：`Controls` 检测屏幕方向，`FovAspectRatio` 切换 FOV（横屏 90°，竖屏 110°）。

---

## 5. 数据与公式汇总

### 5.1 作物定价（完整 11 种）

| crop_index | 名称 | 购种价 | 生长(s) | 收割单价 |
|---|---|---|---|---|
| 0 | Wheat | 0 | 15 | 0.0025 |
| 1 | Beet | 10 | 15 | 0.0050 |
| 2 | Cauliflower | 20 | 30 | 0.0100 |
| 3 | Corn | 30 | 30 | 0.0200 |
| 4 | Daisy | 40 | 60 | 0.0400 |
| 5 | Eggplant | 50 | 60 | 0.0800 |
| 6 | Lavander | 60 | 120 | 0.1600 |
| 7 | Lettuce | 70 | 120 | 0.3200 |
| 8 | Pumpkin | 80 | 240 | 0.6400 |
| 9 | Soy | 90 | 240 | 1.2800 |
| 10 | Sunflower | 100 | 480 | 2.5600 |

购种价由 `ShopScreen.initialize` 覆写为 `[0,10,30,60,140,240,720,1400,2300,3000,4500]`；生长时长公式：`15 × 2^floor(crop_index/2)`；收割单价公式：`0.0025 × 2^crop_index`。

### 5.2 升级公式

| 升级类型 | localStorage key | 费用 | 效果 |
|---|---|---|---|
| Spread（割幅） | `spread_level` | `5 × level` | 割刀宽度 = `5 + level` 段 |
| Capacity（容量）| `capacity_level` | `5 × level` | 上限 = `2000 + 1000×(level-1)` |
| Speed（车速） | `speed_level` | `5 × level` | 速度系数 = `1 + level/6` |

---

## 6. 资源清单摘要

| 类型 | 数量 | 关键文件 |
|---|---|---|
| 脚本类 | 36 ID → 20 业务类 + 工具类 | `__game-scripts.js`（74,083 字符）|
| 关卡模板 | 8 | level_01 ~ level_08（ID 见 02-玩法.md §9）|
| 音频 | 6 | engine_loop / cash_register / ambient_sound / bell / pop / cutting_loop |
| 图集帧 | ≥35 | `atlas.png`（33,484 B）|
| 位图字体 | 1 | LilitaOne-Regular.png |
| GLB 模型 | 1 | `harvest_models_fbx.glb`（1,617,032 B）|
| 物理 WASM | 1 | `ammo.wasm.wasm`（441,312 B）|
| 场景 | 1 | `2277227.json`（252 实体）|

---

## 7. 已产出文件

| 文件路径 | 描述 |
|---|---|
| `docs/README.md` | 包体身份、工程概况、交付文档索引 |
| `docs/01-入口与引擎.md` | HTML 层次、加载顺序、引擎版本、第三方库、脚本 ID 表 |
| `docs/02-玩法与数据.md` | 核心循环、作物/升级/稀有度数据、脚本类完整列表、存档键、关卡列表 |
| `docs/03-资源与场景.md` | ZIP 30 条目完整表、音频资产、GLB 渲染索引、UI 图集帧、关卡地块 |
| `docs/04-宿主与运行验证.md` | 宿主桥架构、postMessage 契约、Poki SDK 接入、广告触发节点、运行验证状态 |
| `docs/UNKNOWNS.md` | 未闭合项（静态/浏览器/真机三级分层） |
| `docs/evidence/zip_entries.csv` | 30 条 ZIP 条目完整清单 |
| `docs/evidence/scripts_index.csv` | 36 个脚本 ID 与类名映射 |
| `docs/evidence/environment.json` | 工厂侧真实 Node 环境探查 |
| `docs/Harvest_Simulator_解析全书.html` | 单文件交互式全书（UTF-8，无外链）|
| `workflow/prototype.md` | 本文件（阶段门禁产物）|

---

## 8. 核验过程记录

| 核验项 | 方法 | 结果 |
|---|---|---|
| ZIP 完整性 | `list_reference_archive` 遍历全 30 条目 | PASS，大小/路径与用户提供值一致 |
| 引擎版本 | `read_reference_archive` 读取 `playcanvas-stable.min.js` 头 8 行 | PlayCanvas 1.77.0 f90da0d RELEASE，MIT |
| 配置解析 | `read_reference_archive` 读取 `config.json` 前后段（约 100 KB）| 149 资产，20 类型分布，脚本 36 ID |
| 场景解析 | `read_reference_archive` 读取 `2277227.json` | 252 实体，crops 数组 11 项，升级值完整 |
| 脚本符号 | `read_reference_archive` 读取 `__game-scripts.js` 多段 | 20 个 `pc.createScript` 注册，属性 schema 可读 |
| GLB 拓扑（本机）| 用户 Windows 本机补充 | 39 nodes，1 scene，38 meshes，0 材质/动画/骨骼 |
| 浏览器启动 | 本机用户补充：原包启动正常，键盘移动/收割/卸货/流水/刷新持久化均验证 | PASS（本机，非工厂）|

---

## 9. 未闭合项（缺口）

| 编号 | 项目 | 分级 | 状态 |
|---|---|---|---|
| U-01 | config.json ID < 239846310 资产段未完整枚举 | 静态 | NEEDS_CONTEXT |
| U-02 | GLB 内部材质绑定完整列表（PlayCanvas 单独绑定，不在 GLB 内）| 静态 | NEEDS_CONTEXT |
| U-03 | `cutting_loop` 音量控制调用路径（Cutter 还是 CarMovement）| 静态 | NEEDS_CONTEXT |
| U-04 | `game/index.js`（986 B）未被 HTML 引用，用途不明 | 静态 | NEEDS_CONTEXT |
| U-05 | `ShopScreen` 覆写后购种价数组来源（硬编码 vs 配置）| 静态 | PASS（硬编码已确认）|
| U-06 | 关卡完成条件（所有地块收完后具体触发逻辑）| 静态 | NEEDS_CONTEXT |
| U-07 | 工厂侧浏览器启动验证 | 浏览器 | BLOCKED |
| U-08 | `gameLoadingCompleted` 双重上报宿主侧是否去重 | 浏览器/宿主 | BLOCKED |
| U-09 | 真实 AHA 广告回调（`a_bridge` 存在时）完整流程 | 真机/宿主 | BLOCKED |
| U-10 | 付费购买及后续解锁推进 | 真机/宿主 | BLOCKED |
| U-11 | 空田触发菜单的 UI 状态边界 | 本机已补 | PASS（本机，非工厂）|
| U-12 | 升级区触发菜单 | 本机已补 | PASS（本机，非工厂）|

---

## 10. 验收条件

本阶段为纯静态取证，验收标准：

1. ✅ ZIP SHA-256 比对一致
2. ✅ 引擎与版本精确识别（PlayCanvas 1.77.0 f90da0d）
3. ✅ 全量脚本类与职责记录（20 业务类 + 工具类）
4. ✅ 作物/升级/稀有度数值完整枚举（来源 JSON 文件行级证据）
5. ✅ 宿主桥 postMessage 契约记录（3 种消息类型）
6. ✅ 存档键完整记录（含 typo `plot_porgress`）
7. ✅ 资源清单 CSV 生成（30 ZIP 条目、36 脚本 ID）
8. ✅ 未知项按静态/浏览器/真机三级分层登记
9. ⬜ 浏览器端运行验证：**BLOCKED**（由 Windows 端补充）
10. ⬜ 真实宿主广告回调：**BLOCKED**（需 AHA Games 宿主环境）

---

*静态取证完成。工厂侧 Node v22.23.3，无浏览器环境。本机用户已另行补充浏览器与操作验证。*
