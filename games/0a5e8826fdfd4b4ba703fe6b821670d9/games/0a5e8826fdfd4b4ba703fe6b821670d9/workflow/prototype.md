# Color War（AHA 96837）原型定义阶段报告

**项目**：AHA 96837 Color War · 详细工程拆解  
**阶段**：prototype（原型定义 / 拆解分析）  
**执行时间**：2026-11-30  
**证据来源**：本机原包/本机运行证据，由调用方提供（E01–E05）  
**工作区**：`games/0a5e8826fdfd4b4ba703fe6b821670d9/`

---

## 1. 参考路径与证据等级说明

本报告所有结论均追溯到调用方提供的 E01–E05 证据，分三个等级标注：

- **[静态原包]**：直接来自 ZIP 条目、文件字节、魔数或符号名
- **[解码取证]**：来自 XZ 解压、GPK5 反交织、UnityWebData 解析、UnityPy 枚举等工具链产物
- **[代码分析]**：来自 JS 源码（index.html / main.js / payload-decoder.js 等）的逐行阅读
- **[推断]**：基于多条静态证据的合理推论，未经浏览器实测

> **未执行项**：工厂环境无公开 CDN 下载工具，未独立下载 ZIP 并重算哈希；未执行浏览器实测、截图或宿主 SDK 验收。所有"浏览器实测"均标为待闭环项。

---

## 2. 原始包校验与文件清单

### 2.1 源包身份

| 字段 | 值 |
|---|---|
| 来源 URL | `https://aha-zip-static.ahagamecenter.com/resources/20261108/08bc1af66c436faea5c6e98426916d28.zip` |
| 文件大小 | 17,117,673 B |
| SHA-256 | `cd94f6dbcc0be81ad924a3cec22a15ad4ac0cf439bedc8b7da3cdd5b44a3819a` |
| MD5 | `08bc1af66c436faea5c6e98426916d28` |
| HTTP 状态 | 200（2026-11-30 本机实测） [静态原包] |
| ZIP 条目数 | 21 |
| 输入根目录 | `www.shanzhih5game.com/Color_War` |

> 证据 E01：本机原包/本机运行证据，由调用方提供。

### 2.2 ZIP 顶层条目（21项，已知部分）

| 路径 | 说明 |
|---|---|
| `index.html` | 外壳宿主页（AHA iframe 嵌入层） |
| `game/index.html` | 内层游戏入口 |
| `game/main.js` | WebGL 加载主控 |
| `game/Build/webgl.loader.js` | Unity WebGL loader |
| `game/Build/webgl.framework.js` | Unity WebGL framework |
| `game/Build/payload-decoder.js` | 自定义 GPK5 多级解码器 |
| `game/Build/payload-worker.js` | Web Worker 解码调度 |
| `game/Build/payload-cache.js` | IndexedDB 缓存管理 |
| `game/Build/game-code.bin` | XZ 压缩 WASM 包（8,299,876 B） |
| `game/Build/game-data.bin` | XZ+GPK5 压缩 Unity 数据包（8,671,180 B） |
| `game/adSet.js` | 广告配置 |
| `game/game-ads.js` | AHA 广告 SDK 桥接 |

> 其余条目未在 E01–E05 中逐一列出，标为待闭环（见 `docs/UNKNOWNS.md` U-01）。

---

## 3. 编解码链（双 bin 文件）

### 3.1 game-code.bin → WebAssembly

```
game-code.bin (8,299,876 B, XZ)
  sha256: 29685cc34db910e43127a452da30267ed0afde06dcd980f445a2a41d48ff5a8e
  │
  └─ XZ 解压 → WASM 模块 (43,996,485 B)
       sha256: aa8ca1faf7df92e2543d0583d2d921924e602346e89643ed36cf45393a6cf635
       WebAssembly.compile 通过
       806 imports / 544 exports [解码取证]
```

### 3.2 game-data.bin → UnityWebData1.0

```
game-data.bin (8,671,180 B, XZ)
  sha256: a8badcd04429e346da2fc90349b352e8c6b33f4ba735fa24e0c51f82e6326edc
  │
  └─ XZ 解压 → GPK5 容器 (44,998,914 B)
       sha256: 0b5642769828ac6ccd28d4e03c88cc47c3af14d86a1c3c2f0045c4bcf5748804
       头标识: GPK5；733 分段；699 补丁
       │
       └─ GamePayloadCodec.decode() [代码分析]
            步骤: XZ → GPK5 位平面反交织 → 差值/XOR 反变换 → Meshopt 索引块解码 → 旋转还原
            │
            └─ UnityWebData1.0 (44,152,211 B)
                 sha256: f7f9d97597b742997a9d48e8ce3a118a275ca0183f87dedb85869d95ece9a51f
```

> 证据 E02：本机原包/本机运行证据，由调用方提供。解码器逻辑来自 `Build/payload-decoder.js` 末段实见代码。

---

## 4. UnityWebData 内部结构（Unity 资产索引）

### 4.1 文件偏移表

| 文件名 | 偏移 (B) | 大小 (B) | 说明 |
|---|---|---|---|
| `boot.config` | 270 | 49 | 启动配置（0–269 为 UnityWebData1.0 头与索引） |
| `data.unity3d` | 319 | 28,467,130 | 主 Unity 资产包 |
| `resources.resource` | 28,467,449 | 518,517 | 外部资源包 |
| `RuntimeInitializeOnLoads.json` | 28,985,966 | 3,835 | 运行时初始化列表 |
| `ScriptingAssemblies.json` | 28,989,801 | 4,498 | 程序集配置 |
| `Il2CppData/Metadata/global-metadata.dat` | 28,994,299 | 11,636,488 | IL2CPP 元数据（11.1 MB） |
| `Resources/unity_default_resources` | 40,630,787 | 3,521,424 | Unity 默认资源 |

> 证据 E03：本机原包/本机运行证据，由调用方提供。

### 4.2 引擎版本与工具验证

| 指标 | 值 |
|---|---|
| `data.unity3d` UnityFS 头版本串 | **2021.3.40f1** [解码取证] |
| `unity_default_resources` 内部字符串 | `2021.3.39f1`（默认资源独立构建，非玩家包版本） |
| UnityPy 版本（本机） | 1.25.3，实际成功打开 `data.unity3d` |
| `global-metadata.dat` 魔数 | `af1bb1fa1f000000`（十六进制），IL2CPP metadata 格式版本 31 |
| `global-metadata.dat` SHA-256 | `02198c8ab86134dda242d60a3a5c586f5b9440552cd87df97e2f558d2c2aa53f` |
| WASM 与 metadata 映射 | 本轮未执行 WASM 函数→元数据逐项映射，源码未声明恢复 |

> `resources.resource` 开头字节 `ftypM4A`，为 MP4/M4A 音频容器格式 [解码取证]。

---

## 5. Unity 资产枚举

### 5.1 序列化对象统计

| 指标 | 数量 |
|---|---|
| 序列化对象总数 | 64,422 |
| Bundle 条目数 | 22 |

**Bundle 组成**：`globalgamemanagers`、`Resources/unity_builtin_extra`、`globalgamemanagers.assets`、`sharedassets0..8.assets`（9个）、`level0..8`（9个）、`resources.assets`

### 5.2 对象类型分布

| 类型 | 数量 |
|---|---|
| GameObject | 17,677 |
| Transform | 14,217 |
| MonoBehaviour | 10,369 |
| MonoScript | 3,709 |
| Mesh | 1,104 |
| Sprite | 295 |
| Texture2D | 271 |
| Shader | 252 |
| Animator | 205 |
| Material | 178 |
| ParticleSystem | 142 |
| Canvas | 134 |
| AudioClip | 42 |
| AnimationClip | 37 |
| TextAsset | 14 |

> 证据 E04：本机原包/本机运行证据，由调用方提供。

### 5.3 关键 MonoScript 锚点（globalgamemanagers.assets）

以下为静态符号锚点，仅证明类名存在，不代表已验证运行时行为：

| pathID | 类名 | 语义推断（待验证） |
|---|---|---|
| 228 | `GameplayController` | 核心游戏循环控制器 [推断] |
| 233 | `CirclePaintRGBProcessor` | 颜色涂色处理器，可能管理颜色扩散 [推断] |
| 236 | `PlayerTowerAlarmHandler` | 玩家塔楼告警处理器 [推断] |
| 195 | `UnitTurretInterplayBehaviour` | 炮塔交互行为组件 [推断] |
| 161 | `AIAimTimeParameter` | AI 瞄准时间参数 [推断] |
| 247 | `AIAimDelayParameter` | AI 瞄准延迟参数 [推断] |
| 3761 | `PlayerInputHandler` | 玩家输入处理 [推断] |
| 3763 | `HealthHandler` | 生命值处理 [推断] |
| 3777 | `LobbyDisplayBehaviour` | 大厅界面显示 [推断] |
| 3785 | `DeathMatchGameplayScreenGameplayBehaviour` | 死亡竞赛模式游戏界面行为 [推断] |
| 3813 | `EndScreenGameplayBehaviour` | 结算界面行为 [推断] |
| 3830 | `LobbyScreen` | 大厅界面 [推断] |
| 3840 | `BattleModeNoConnectionBehaviour` | 无网络战斗模式行为 [推断] |

> 符号名说明游戏存在炮塔/涂色/PVP/AI 对手等系统，但具体参数、触发条件和联机机制未经运行验证，标为推断。

### 5.4 本地化字符串锚点

| Bundle | pathID | 名称 |
|---|---|---|
| sharedassets1.assets | 238 | `Dye Hard Localization - Text` |

> 游戏内部代号为 **Dye Hard**（非 Color War），`productName: Dye Hard`、`productVersion: 1.0` 在 `game/main.js` 第 154–163 行出现。AHA 对外标题"Color War"是发行标题。[代码分析]

---

## 6. 外壳与宿主分层架构

### 6.1 双层 HTML 结构

```
index.html（外壳 AHA 宿主层）
├── <meta> 游戏描述："团队射击、喷颜色、夺塔"（发行描述，非运行验证）[静态原包]
├── 第57行：<iframe> 嵌入 game/index.html
├── 第82行：外部 hippoobox adsdk_1.8.0.0.js（广告 SDK）
├── 第84–85行：window.onload → h5sdk.gameLoadingCompleted
├── 第132–149行：gameInit / h5sdk.init / Athena game_start / adConfig
└── 第190–191行：接收内层 postMessage(gameLoadingCompleted)

game/index.html（内层游戏容器层）
├── 第278–281行顺序加载：
│   adSet.js → game-ads.js → webgl.loader.js → main.js
└── Unity WebGL Canvas 容器
```

### 6.2 加载阶段时序

```
1. 外壳 window.onload
   └── h5sdk.init() → Athena game_start → adConfig 配置广告

2. 内层 game/index.html 解析
   └── 顺序加载：adSet.js, game-ads.js, webgl.loader.js, main.js

3. game/main.js 启动
   ├── 尝试 IndexedDB 缓存（payload-cache.js, DB名: DyeHard.GamePayload.v1）
   ├── 命中缓存：直接使用 wasmBinary + preloadedData
   └── 未命中：创建 Web Worker（payload-worker.js）
       └── worker: decode() → valid() → put() → 存入 IndexedDB

4. payload-decoder.js 解码流程
   └── XZ → GPK5 反交织 → 差值/XOR → Meshopt → UnityWebData1.0

5. 解码完成
   ├── wasmBinary → WebAssembly.compile
   └── preloadedData → Unity 数据

6. createUnityInstance()（main.js 第154–163行）
   └── productName: "Dye Hard" / productVersion: "1.0"

7. 场景就绪
   ├── 监测 LoadIndex 日志（main.js 第165–171行）
   └── requestAnimationFrame × 2 → 隐藏遮罩 → postMessage(gameLoadingCompleted)

8. 外壳接收 gameLoadingCompleted
   └── h5sdk.gameLoadingCompleted()（第190–191行）
```

> 证据 E05：本机原包/本机运行证据，由调用方提供。

---

## 7. 玩法系统分析

### 7.1 核心循环（静态推断）

基于 MonoScript 符号名与宿主描述"团队射击、喷颜色、夺塔"，推断核心循环为：

```
[进入大厅 LobbyScreen]
    ↓
[匹配/开始 GameplayController]
    ↓
[操作角色射击 PlayerInputHandler → UnitTurretInterplayBehaviour]
    ↓
[颜色涂色扩散 CirclePaintRGBProcessor]
    ↓
[占领区域/塔楼 PlayerTowerAlarmHandler + HealthHandler]
    ↓
[结算 EndScreenGameplayBehaviour / DeathMatchGameplayScreenGameplayBehaviour]
    ↓
[返回大厅或复盘]
```

> **证据等级**：全部来自静态符号名推断，未经浏览器实测验证。

### 7.2 对战模式标识

| 符号 | 含义推断 |
|---|---|
| `DeathMatchGameplayScreenGameplayBehaviour` | 存在死亡竞赛（DeathMatch）模式 [推断] |
| `BattleModeNoConnectionBehaviour` | 存在离线/无网络战斗模式分支 [推断] |
| `AIAimTimeParameter` + `AIAimDelayParameter` | 存在 AI 对手，具备可配置瞄准参数 [推断] |
| `Dye Hard Localization - Text`（TextAsset） | 游戏存在多语言本地化资源 [解码取证] |

### 7.3 状态机（推断骨架）

| 状态 | 触发条件 | 目标符号 |
|---|---|---|
| Lobby（大厅） | 启动/结算后 | `LobbyScreen`, `LobbyDisplayBehaviour` |
| Gameplay（对战中） | 开始匹配 | `GameplayController`, `PlayerInputHandler` |
| DeathMatch | 特定模式 | `DeathMatchGameplayScreenGameplayBehaviour` |
| NoConnection（离线） | 无网络 | `BattleModeNoConnectionBehaviour` |
| EndScreen（结算） | 游戏结束 | `EndScreenGameplayBehaviour` |

### 7.4 技术边界说明

- 游戏内部名称为 **Dye Hard**，对外发行名为 Color War。
- 在线 PVP、bot 数量、规则参数和评分阈值需运行时验证，当前标为待闭环。
- `main.js` 第199行说明回访直接进入大厅的分支 [代码分析]；该条件是否等同于 IndexedDB 缓存命中，待核对。

---

## 8. 资源与网络依赖

### 8.1 SDK 与外部依赖

| 依赖 | 来源 | 用途 |
|---|---|---|
| `hippoobox adsdk_1.8.0.0.js` | 外部 URL [静态原包] | AHA 广告 SDK |
| `h5sdk` 对象 | 外壳调用 [代码分析]；由 adsdk 还是宿主注入待核对 | 游戏生命周期回调（init / gameLoadingCompleted） |
| `Athena` | 外壳脚本调用 [代码分析] | 埋点/事件上报 |
| `adSet.js` | 内层加载 [静态原包] | 广告参数配置 |
| `game-ads.js` | 内层加载 [静态原包] | 广告 SDK 适配层 |
| `unity.SendMessage` | game-ads.js 第71行 [代码分析] | 广告回调→Unity |

### 8.2 存储与缓存

| 机制 | 实现 |
|---|---|
| IndexedDB | DB 名：`DyeHard.GamePayload.v1`；至少存解码后 UnityWebData（约 44 MB），是否含 WASM 待核对（U-13）|
| 缓存验证 | `payload-cache.js` 第29行：验证 UnityWebData 魔数 |
| 有效期 | 未在证据中明确 |

### 8.3 网络域名与在线依赖

- `hippoobox` 广告 SDK 域名（外部 JS URL）：在线加载，需网络
- Unity 场景/热更资源：当前证据未发现热更端点，标为待核实（见 U-05）

---

## 9. 资源清单摘要

| 类别 | 数量 | 代表性证据 |
|---|---|---|
| Mesh（3D 模型/地图） | 1,104 | 推断含地图几何体、角色模型 |
| Texture2D（贴图） | 271 | 推断含角色、UI、特效贴图 |
| Sprite（精灵） | 295 | 推断为 UI 切图 |
| Shader | 252 | 包含颜色涂抹着色器（推断） |
| ParticleSystem | 142 | 喷射颜料粒子特效（推断） |
| Canvas（UI 画布） | 134 | 多个 UI 界面 |
| AudioClip | 42 | 外部流 `resources.resource` 以 `ftypM4A` 开头；具体内容未导出 |
| AnimationClip | 37 | 角色/UI 动画 |
| TextAsset | 14 | 含本地化文本（已确认） |
| Animator | 205 | 动画状态机 |

> 以上数量为 UnityPy 枚举结果 [解码取证]，类别语义为推断。

---

## 10. 结论与首版范围

1. 目标是 **Unity 2021.3.40f1 IL2CPP WebGL** 构建，内部产品名 Dye Hard 1.0，AHA 发行名 Color War（E03、E05）。
2. 双 bin 解码链在调用方证据中成立，每层都有大小与 SHA-256（E02）。
3. metadata 为 v31 标准头；未做 WASM↔metadata 映射，不宣称源码恢复。
4. 玩法只有类名锚点与发行描述。核心循环写成假设 H1–H8（`docs/02_gameplay-system.md` §4），**成功/失败条件、计分、成长均为待验证**。已确认的状态转移只有 Boot 揭幕（main.js 第118–124、165–171行）。
5. 首版（本阶段）范围：只交付静态拆解报告与机器可读证据。不做重制、源码修改、出包、商业化改造，也不交付 HTML 全书（无浏览器验收条件）。

## 11. 验收条件与实际核对

| 条件 | 结果 |
|---|---|
| 交付文件均存在且非空 | 已写入（见 §12） |
| 每条数值可追到 E01–E05 | 已在各文档标注证据编号与行号 |
| 源 ZIP SHA-256 在 README、03、04、JSON 中一致 | 已核对，四处均为 `cd94f6db…3819a` |
| UnityWebData 偏移自洽 | `270+49=319`；`319+28,467,130=28,467,449`；`40,630,787+3,521,424=44,152,211` |
| 类型计数自洽 | 15 类合计 48,646，其他 15,776，总 64,422 |
| 两 bin 合计 | 16,971,056 B，整包余 146,617 B |
| 相对链接 | README 链接的 `../workflow/prototype.md`、`01..04`、`UNKNOWNS.md`、`_EVIDENCE_INDEX.md`、`../evidence/forensic-evidence.json` 均存在 |

下一轮闭环条件（未完成）：工厂可读原包并复算哈希（T-01/T-02）；21 条目全量清单（U-01）；浏览器隔离运行到结算或明确停止点（U-03）；类型结构恢复后读出 AI 与规则参数（U-02/U-06）。完整清单见 `docs/UNKNOWNS.md`。

## 12. 交付物路径

| 文件 | 说明 |
|---|---|
| `workflow/prototype.md` | 本报告 |
| `docs/README.md` | 拆解入口：身份、阅读顺序、已确认/未确认结论、快速复跑 |
| `docs/01_architecture-and-loading.md` | 文件级架构、解码链、双层 HTML、启动时序、缓存、离线、错误分支、行号索引 |
| `docs/02_gameplay-system.md` | 玩法符号骨架、核心循环假设、状态转移、场景、UI 路径、数值缺口 |
| `docs/03_assets-and-resources.md` | 产物链哈希、UnityWebData 偏移、Bundle、类型分布、pathID 锚点、样本状态 |
| `docs/04_host-and-browser-verification.md` | SDK 调用点、证据等级矩阵、浏览器隔离方案、阻断方法、独立复跑流程与判据 |
| `docs/UNKNOWNS.md` | 工具缺口 T-01..05、数据缺口 U-01..16、冲突 C-01..04、不宣称清单 |
| `docs/_EVIDENCE_INDEX.md` | 证据编号、缩写、文档映射、写作规范 |
| `evidence/forensic-evidence.json` | 机器可读证据：哈希链、偏移、计数、锚点、行号、算术核对、未闭合项 |

## 13. Skill 与资料使用记录

项目 `references` 为空，原包未上传；输入只有请求中的 E01–E05。

| Skill / 资料 | 读取 | 采用内容 |
|---|---|---|
| `game-reverse-engineering/SKILL.md` | read_skill，单次返回至 EOF | 分发表路由（识别→unity-extract→deliverable）、未知清单义务、不复制案例字面值 |
| `modules/engine-identification/SKILL.md` | read_skill 全文 | Unity 结论写版本串与 metadata 状态；metadata 可读 ≠ 源码恢复；外壳不决定引擎 |
| `modules/hosted-minigame-harvest/SKILL.md` | read_skill 全文 | 已有包时先核身份与哈希，不重复采集；不触碰账号/支付；附未知清单 |
| `modules/unity-extract/SKILL.md` | read_skill 全文 | 资源身份按文件+pathID；magic 须实际加载验证；TextAsset 字节保真；导出计数对账 |
| `modules/gameplay-logic-reverse/SKILL.md` | read_skill 全文 | 其流程限 Cocos JS/JSB，不适用于 Unity IL2CPP；只沿用「结论标来源、未知入局限」 |
| `modules/deliverable-book-template/SKILL.md` | read_skill 全文 | 证据索引先行；`[证据]/[推断]/待验证` 三档；HTML 须浏览器验收后才交付 |
| `genre/docs/general.md`、`framework/docs/web-common.md`、`framework/docs/native-web.md` | read_game_knowledge | 原型需写核心循环、状态、结束条件与范围；web 构建契约不适用于本次纯分析产物 |

`hosted-minigame-harvest/references/harvest-pipeline-and-gates.md` 是起读建议；本任务不涉及采集，未读取，不引用。工具边界：本环境无 CDN 下载、shell、Python、原包浏览器运行、ADB、AssetRipper、Il2Cpp 工具。下轮若做 IL2CPP 类型恢复，应读 unity-extract 的 `references/managed-native-code-recovery.md`。

## 14. 已知限制

1. 工厂未下载、未解码、未运行原包；哈希与计数是调用方转述，工厂只做了算术自洽核对。
2. 没有浏览器、AHA 宿主或真机证据；所有玩法描述是静态推断。
3. 未映射 WASM 806 imports / 544 exports 到 metadata；未运行 Il2Cpp 工具确认 metadata 能否完整加载。
4. 未导出任何贴图、模型、音频、动画样本。
5. `unity_default_resources` 中的 `2021.3.39f1` 不作为构建版本。
6. 在线 PVP 的服务器、匹配与协议未发现；`BattleModeNoConnectionBehaviour` 只说明存在连接判断。
7. 调用方提到的 `local-evidence/decoded-payloads.json` 与 Unity 导出目录不在本工作区，本报告未生成它们；`E:\AIlab\ColorWarRe` 仅为回传目标。
