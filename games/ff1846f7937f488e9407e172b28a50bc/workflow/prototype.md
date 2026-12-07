# Color War（AHA 96837）原包拆解报告 · 原型阶段

> 阶段：prototype（原型定义）· 本轮性质：阶段报告交付修复
> 本轮约束：不做开发，不重跑浏览器，不改运行文件，不发布。本报告只汇总此前已完成的原包取证和浏览器取证结果。
> 资源没有任何改动；目前没有已批准的效果图，所以不进入美术合入。
> 目标差异说明：本文件原来的占位稿写的是「改为竖屏、包体更轻」，与当前项目 brief 冲突。当前 brief 要求纯美术换皮、保留原版横屏镜头和原始发布构建。本报告以当前 brief 为准；竖屏改造不在本轮范围内，若需要须由用户另行确认。

## 1. 原包身份

| 项 | 值 |
|---|---|
| 平台编号 | AHA 96837 |
| 对外名称 | Color War |
| 内部产品名/版本 | Dye Hard 1.0 |
| 引擎 | Unity WebGL（IL2CPP）|
| 原包体积 | 17,117,673 B |
| 文件数 | 21 |
| 原包 SHA-256 | `cd94f6dbcc0be81ad924a3cec22a15ad4ac0cf439bedc8b7da3cdd5b44a3819a` |
| 导入根 | `www.shanzhih5game.com/Color_War` |
| 入口 | 根 `index.html`（外壳）→ `game/index.html`（Unity 内层页）|
| 受保护路径 | `game/Build/game-code.bin`、`game/Build/webgl.loader.js`、`game/Build/webgl.framework.js` |

## 2. 加载链

1. **根 `index.html`**：AHA/H5 外壳页，负责 h5sdk 初始化、`gameLoadingCompleted` 回调和外部广告 SDK（hippoobox），然后加载内层 `game/index.html`。
2. **`game/index.html`**：Unity WebGL 内层页，由 `webgl.loader.js` 创建 Unity 实例，`webgl.framework.js` 提供 JS 胶水，并实现 806 个 import。
3. **代码分支（XZ 第一路）**：`game-code.bin` 共 8,299,876 B，XZ 解压后为 43,996,485 B 的 WASM。本机已编译确认 806 imports / 544 exports。
4. **数据分支（XZ 第二路）**：数据文件 8,671,180 B
   - XZ 解压 → 44,998,914 B，为 **GPK5** 自定义容器；
   - 用原生 GPK5 方式反交织，再做 **Meshopt** 解码 → 44,152,211 B 的 **UnityWebData1.0**；
   - UnityWebData1.0 有 7 个条目，内部是 **UnityFS** 序列化数据。
5. **Unity 版本**：属于 2021.3.40f1 系列，BuildSettings 标记为 `2021.3.40f1c1`（团结/中国版后缀），IL2CPP global-metadata 版本 31。

结论：数据经过两路 XZ，外加 GPK5 自定义交织和 Meshopt。要回写，必须按「UnityFS → UnityWebData → Meshopt 编码 → GPK5 交织 → XZ」反向重新封装，并证明原 loader 和 framework 能解码并运行重新封装后的包。拿到这个证明之前，**不能**认定资源可以安全写回。

## 3. Unity 资源清点（UnityPy 实际枚举）

- 序列化对象总数：**64,422**
- Mesh 1,104 · Sprite 295 · Texture2D 271 · AudioClip 42 · AnimationClip 37 · TextAsset 14
- 静态场景/根：`GameRoot`、`Bootstrap`、`Base`、`UI`、`Lobby`、`Tutorial`、`BattleRoyale`、`DeathMatch`、`TeamBrawl`

说明：
- 场景存在只能说明这些内容在构建里，**不能证明**在线匹配、各模式能进入或完整可玩。
- 换皮的主要候选是 Texture2D/Sprite（UI、HUD、角色和地面贴图）。Mesh 和 AnimationClip 不改，以保证玩法、碰撞和动画不变。
- 队伍功能色（喷涂颜色）可能由材质参数或 Shader 决定，而不是贴图。要先实证，再决定是否列入换皮范围。

## 4. 资源所有者与回写接口（待实证）

| 层 | 所有者 | 回写接口 | 状态 |
|---|---|---|---|
| 外壳 HTML/CSS/启动图 | 根 `index.html` | 直接编辑静态文件 | 可写，低风险 |
| Unity 内 Texture2D/Sprite | UnityFS（位于 GPK5 内）| UnityPy 替换 → 反向重新封装 | **未实证**，技术风险最高 |
| WASM/framework/loader | 受保护 | 不改 | 冻结 |
| 音频 | AudioClip | 不在纯美术范围内 | 不改 |

代码阶段开始前的技术门槛：
1. 先做一次不改任何内容的原样往返重新封装，确认产物逐字节相同或功能相同、原 loader 能加载、画面正常。
2. 再只替换一张贴图做最小验证。

## 5. 原版核心交互（已取证部分）

- 横屏团队喷涂射击，玩法类似 Splatoon。
- **移动**：触屏虚拟摇杆。
- **喷涂**：射击把地面染成己方颜色。
- **潜泳**：双指操作，进入己方墨色潜泳。
- **方向**：只支持横屏，竖屏时显示旋转提示。
- 教程场景（Tutorial）引导完成移动、喷涂和潜泳。
- 核心循环（推断，未经完整对局验证）：移动 → 喷涂占地 → 潜泳加速或补给 → 交战 → 按模式规则结算。成功和失败条件尚未取证。

## 6. 当前真实验证证据

### 6.1 工厂浏览器探查
- 运行 ID：`1039cb2259c14c96b05502d41b7c83b6`
- 证据：`evidence/gameplay/0f81434089fe4b3e9f0a3b8f8f3e888f/report.json`，`step-1.png` 至 `step-8.png`
- 环境：Chromium 1280×800，`index.html` 返回 HTTP 200
- 结果：`gameSurface: true`，`resourceErrors: []`，`developmentReady: true`，`passed: false`
- 未通过的原因：探查时隔离了 hippoobox 外部广告 SDK，引发外壳 `h5sdk init` 和 `gameLoadingCompleted` 报错。
- 结论有限：能证明 Unity 画面已加载，也有测试动作记录；**不能**证明完整对局或结算可用。

### 6.2 调用方本机证据
- Microsoft Edge 158，断开外网，自然触屏操作
- 960×540：原包教程中的移动、喷涂、双指潜泳均已确认
- 540×900：显示旋转提示，竖屏不能玩

### 6.3 外部广告与未归因异常
- 外部广告 SDK 在隔离环境中不可用。外壳 SDK 报错只在隔离环境下出现，不代表宿主内的行为。
- 广告投放和奖励回调须在真实 AHA 宿主中单独验证。

## 7. 未知项（不得视为已确认）

- 原版完整对局流程和结算界面
- 大厅之后 BattleRoyale、DeathMatch、TeamBrawl 各模式能否实际进入；对手是在线匹配还是机器人
- 真实 AHA 宿主内的启动、SDK 回调、广告投放和奖励
- 1–2 GB RAM Android 真机的内存、帧率和冷启动（目标 ≤7 s）
- 存档位置（PlayerPrefs/IndexedDB）和恢复行为
- 资源重新封装往返能否成功（这决定换皮能否落地）
- 候选 ZIP ≤10 MB：原包已是 17.1 MB，与「保留原始发布构建」可能冲突。需在不破坏解码链的前提下评估压缩空间，必要时请用户取舍。

## 8. 代表屏方案（供美术阶段使用）

已确认能到达的画面：外壳加载页、教程战斗 HUD（摇杆、喷涂按钮、潜泳提示）、竖屏旋转提示。

建议的代表屏：
1. 横屏教程战斗画面（地面墨色、角色、HUD）
2. 外壳加载/启动画面
3. 大厅界面（须先在后续复现能到达）

美术约束：保留队伍功能色的辨识度、热区位置和尺寸、动态文字区和横屏镜头。先出 2–3 个原创方向候选，用户确认具体图和 hash 后才能合入。

## 9. 分阶段验收

| 阶段 | 验收条件 |
|---|---|
| prototype | 本报告落盘；原包和证据来源明确；未知项单独列出（本轮）|
| art | 用户确认代表屏候选图和 hash；art-manifest.json 写明映射 |
| code | 往返重新封装实证；单图替换最小验证；build/test/check 通过；有原版、目标、新版对照 |
| test | 覆盖桌面和手机视口、横竖屏、移动/喷涂/潜泳、结算、资源缺失、离线冷启动；浏览器、AHA 宿主、低端真机结果分开记录；不自动发布 |

## 10. 流程说明

- 本轮按用户要求没有调用 `prepare_project_environment`，也没有运行任何浏览器探针，沿用此前证据。
- 运行文件和资源都没有修改。
- 冻结 Skill 的读取情况见附录。

## 11. 证据编号

| 编号 | 证据 | 来源 |
|---|---|---|
| E-01 | 原包 SHA-256、体积、21 个文件 | 项目 source_import 记录 |
| E-02 | 两路 XZ、GPK5 反交织、Meshopt 解码、UnityWebData1.0 共 7 条目、UnityFS | 此前本机原包拆解 |
| E-03 | WASM 806 imports / 544 exports | 此前本机编译 |
| E-04 | UnityPy 枚举出 64,422 个对象及分类计数、静态场景名 | 此前本机 UnityPy |
| E-05 | Chromium 1280×800 探查：gameSurface true、passed false | `evidence/gameplay/0f81434089fe4b3e9f0a3b8f8f3e888f/report.json`，step-1~8.png |
| E-06 | Edge 158 断外网触屏：960×540 教程移动、喷涂、潜泳；540×900 显示旋转提示 | 调用方本机证据（未存入本工作区）|

## 12. UNKNOWNS 未知清单

| 编号 | 未知项 | 还缺什么 | 当前证据 | 状态 |
|---|---|---|---|---|
| U-01 | 原版完整对局与结算流程 | 一次完整自然对局的截图或录像 | 支持：E-05（仅加载与动作），E-06（仅教程）| 未闭合 |
| U-02 | Lobby 后各模式能否进入；在线匹配还是机器人 | 联网与断网下进入各模式的运行证据和网络记录 | E-04 只有静态场景名 | 未闭合 |
| U-03 | AHA 宿主内 h5sdk、`gameLoadingCompleted`、广告投放与奖励回调 | 真实 AHA 宿主运行 | 矛盾：E-05 在隔离环境下报错 | 未闭合 |
| U-04 | 1–2 GB Android 真机的内存、帧率、冷启动 ≤7 s | 低端真机实测 | 无 | 未闭合 |
| U-05 | 存档位置与恢复行为 | 运行后检查 IndexedDB/PlayerPrefs 并重启复测 | 无 | 未闭合 |
| U-06 | GPK5/Meshopt/XZ 反向重新封装后，原 loader 能否加载 | 原样往返实验和单图替换实验 | E-02 只有解码方向 | 未闭合 |
| U-07 | 队伍功能色来自贴图还是材质/Shader | 材质与 Shader 参数取证 | 无 | 未闭合 |
| U-08 | ≤10 MB ZIP 目标与「保留原始发布构建」是否可同时满足 | 压缩空间评估；必要时请用户取舍 | E-01：原包 17.1 MB | 未闭合 |
| U-09 | 调用方本机证据未存入工作区 | 截图/录像归档到 evidence/ | E-06 | 未闭合 |

## 附录：冻结 Skill 读取记录

- `existing-game-iteration/SKILL.md` v1.1.0：已完整读取到 EOF。原型阶段要求先调用 `prepare_project_environment`，再写行为、保留功能和验收步骤。本轮没有调用它，因为用户明确禁止重跑探针；之前已有 developmentReady=true 的证据（E-05）。保留功能和验收步骤见第 4、5、9 节。
- `game-reverse-engineering/SKILL.md` v10.5.0（作参考）：已完整读取到 EOF，并按要求读取 `references/unknowns-ledger-template.md`，据此补充第 11、12 节。
- 建议下一轮补选：美术阶段用 `game-reverse-engineering/modules/h5-canvas-reskin/SKILL.md`（方向引导/代表屏）和 `azure-image2-generation/modules/casual-game-art-style/SKILL.md`。代码阶段的资源回写要再选 `game-reverse-engineering/modules/unity-extract/SKILL.md` 与 `modules/skinning-pipeline/SKILL.md`。
