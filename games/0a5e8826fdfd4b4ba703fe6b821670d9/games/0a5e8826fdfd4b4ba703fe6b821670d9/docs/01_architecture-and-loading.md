# 01 文件级架构与加载流程（Color War / Dye Hard）

> 证据缩写：`[SP]`=静态原包 `[DT]`=解码取证 `[CA]`=代码分析 `[INF]`=推断
>
> 本机原包/本机运行证据，由调用方提供（E02/E03/E05）

---

## 1. 系统概述

Color War 是一个 Unity 2021.3.40f1 IL2CPP WebGL 构建，通过 AHA Games 宿主 iframe 运行。整体分三层：**宿主层**（AHA SDK/广告）、**内层容器**（WebGL 加载器/缓存/广告桥）、**Unity 运行时**（游戏逻辑/渲染/音频）。两个核心 bin 文件经过四级编解码才到达 Unity。

---

## 2. ZIP 包体结构

### 2.1 顶层条目（已知 12 / 共 21）

```
www.shanzhih5game.com/Color_War/      ZIP 根（21 entries，E01）
├── index.html                         外壳宿主页
├── game/
│   ├── index.html                     内层游戏容器
│   ├── main.js                        WebGL 主控
│   ├── adSet.js                       广告参数配置
│   ├── game-ads.js                    广告 SDK 适配
│   └── Build/
│       ├── webgl.loader.js            Unity WebGL loader
│       ├── webgl.framework.js         Unity WebGL framework
│       ├── payload-decoder.js         GPK5 多级解码器
│       ├── payload-worker.js          Web Worker 调度
│       ├── payload-cache.js           IndexedDB 缓存管理
│       ├── game-code.bin              XZ 压缩 WASM（8,299,876 B）
│       └── game-data.bin              XZ+GPK5 压缩 Unity 数据（8,671,180 B）
└── [其余 9 个条目未逐一列出，见 UNKNOWNS U-01]
```

**整包大小**：17,117,673 B（约 16.3 MiB）。两个 bin 合计 16,971,056 B，约占整包的 99.1%；其余条目（HTML/JS 等）合计不足 150 KB（按差值估算，含 ZIP 目录开销）。两个 bin 解码后的运行负载为 WASM 43,996,485 B + UnityWebData 44,152,211 B ≈ 88.1 MB。[SP/DT]

### 2.2 bin 文件校验

| 文件 | 压缩大小 | SHA-256（压缩） | 解压后大小 | SHA-256（解压） | 格式 |
|---|---|---|---|---|---|
| `game-code.bin` | 8,299,876 B | `29685cc3...` | 43,996,485 B | `aa8ca1fa...` | XZ→WASM |
| `game-data.bin` | 8,671,180 B | `a8badcd0...` | 44,998,914 B（GPK5） | `0b564276...` | XZ→GPK5→UnityWebData |

> 两文件首字节均为 `FD 37 7A 58 5A 00`（XZ 魔数）。[SP/DT]

---

## 3. 编解码链（四级）

### 3.1 game-code.bin → WebAssembly

```
压缩包 (8,299,876 B, SHA-256: 29685cc3...)
  ↓ XZ 解压
WASM 二进制 (43,996,485 B, SHA-256: aa8ca1fa...)
  ↓ WebAssembly.compile（浏览器）
WASM 模块：806 imports / 544 exports
```

WASM 模块大小 44 MB，说明游戏逻辑完全编译到 native WebAssembly。806 个 imports 包含 JS 调用入口（DOM/WebGL/AudioContext 等），544 个 exports 提供 Unity 对外接口。逐项映射到 IL2CPP 类名未执行，标为 U-02。[DT]

### 3.2 game-data.bin → UnityWebData1.0（四级）

```
①  game-data.bin (8,671,180 B)
    XZ 魔数 FD 37 7A 58 5A 00 → 合法 XZ 流
    ↓ XZ 解压
②  GPK5 容器 (44,998,914 B, SHA-256: 0b564276...)
    头标识 "GPK5"，733 分段，699 补丁
    ↓ GamePayloadCodec.decode() [payload-decoder.js 末段]
      步骤 2a: GPK5 位平面反交织（bit-plane deinterleave）
      步骤 2b: 差值/XOR 反变换（delta/XOR inverse）
      步骤 2c: Meshopt 索引块解码（meshopt decompress）
      步骤 2d: 数据旋转还原（rotation）
③  UnityWebData1.0 (44,152,211 B, SHA-256: f7f9d975...)
    头标识 "UnityWebData1.0"，含文件偏移索引表
    ↓ 按偏移拆分
④  7 个 Unity 文件（见第 4 节）
```

> GPK5 是本包自定义压缩容器，`GamePayloadCodec` 是对应解码器，实现在 `payload-decoder.js` 末段。[CA]

---

## 4. UnityWebData 文件布局

| 偏移 (B) | 大小 (B) | 文件名 | 格式/说明 |
|---|---|---|---|
| 270 | 49 | `boot.config` | 启动配置（偏移 0–269 为 UnityWebData1.0 头与文件索引表）|
| 319 | 28,467,130 | `data.unity3d` | UnityFS，头版本 `2021.3.40f1` |
| 28,467,449 | 518,517 | `resources.resource` | 外部资源（首字节 `ftypM4A` = M4A 音频容器）|
| 28,985,966 | 3,835 | `RuntimeInitializeOnLoads.json` | 运行时初始化列表 |
| 28,989,801 | 4,498 | `ScriptingAssemblies.json` | 程序集配置 |
| 28,994,299 | 11,636,488 | `Il2CppData/Metadata/global-metadata.dat` | IL2CPP 元数据（v31，11.1 MB）|
| 40,630,787 | 3,521,424 | `Resources/unity_default_resources` | Unity 内置资源（内含 `2021.3.39f1` 字符串，非玩家版本）|

**关键标志**：
- `data.unity3d` UnityFS 头明确写 `2021.3.40f1`，这是游戏构建的 Unity 版本。[DT]
- `global-metadata.dat` 魔数 `af1bb1fa1f000000`（十六进制），符合 IL2CPP metadata 格式，版本字段为 31。[DT]
- `resources.resource` 首字节为 `ftypM4A`，说明外部资源包以 M4A 音频容器开头（游戏音效）。[DT]

---

## 5. 双层 HTML 分层

### 5.1 外壳层 `index.html`

```
index.html
├── <meta> 游戏描述："团队射击、喷颜色、夺塔"（发行描述）[SP]
├── 第12行：页面元数据
├── 第57行：<iframe> 嵌入内层 game/index.html（src 属性原文未在 E05 给出）
├── 第82行：<script src="hippoobox adsdk_1.8.0.0.js">（外部 URL，在线加载）
├── 第84–85行：window.onload → h5sdk.gameLoadingCompleted
├── 第132–149行：
│   ├── gameInit()
│   ├── h5sdk.init()
│   ├── Athena game_start（埋点）
│   └── adConfig（广告参数配置）
└── 第190–191行：监听 iframe postMessage("gameLoadingCompleted")
    └── h5sdk.gameLoadingCompleted()
```

[CA E05]

### 5.2 内层 `game/index.html`

```
game/index.html
├── 第278行：<script src="adSet.js">
├── 第279行：<script src="game-ads.js">
├── 第280行：<script src="webgl.loader.js">（Unity WebGL loader）
└── 第281行：<script src="main.js">
    └── → createUnityInstance(...)，传入 wasmBinary 与 preloadedData（main.js 第154–163行；其余配置键未在 E05 列出）
```

加载顺序固定：广告配置 → 广告桥 → Unity loader → Unity 主控。[CA E05]

---

## 6. 启动时序（game/main.js）

```
main.js 启动
│
├─ 阶段 1：缓存检查（payload-cache.js）
│   ├── 打开 IndexedDB：DyeHard.GamePayload.v1
│   ├── 验证 UnityWebData1.0 魔数（第29行）
│   └── 命中 → 直接使用 wasmBinary + preloadedData（跳过下载解码）
│       [main.js 第199行说明回访直接进入大厅的分支；"命中缓存"与"回访直达大厅"是否同一条件待核对]
│
├─ 阶段 2：Worker 解码（未命中缓存时）
│   ├── 创建 Web Worker：Build/payload-worker.js
│   ├── worker 第18–25行：
│   │   ├── decode()：GPK5 四级解码
│   │   ├── valid()：验证 UnityWebData 魔数
│   │   └── put()：存入 IndexedDB
│   └── 解码完成 → 通知主线程
│
├─ 阶段 3：创建 Unity 实例（main.js 第154–163行）
│   ├── wasmBinary：已解码的 WASM 字节
│   ├── preloadedData：已解码的 Unity 数据
│   ├── productName：Dye Hard
│   └── productVersion：1.0
│
├─ 阶段 4：场景就绪判定（main.js 第165–171行）
│   └── 监测 LoadIndex 日志关键字 → 场景揭幕依据
│
└─ 阶段 5：通知宿主（main.js 第118–124行）
    ├── requestAnimationFrame（x2）
    ├── 隐藏加载遮罩
    └── 向父窗口 postMessage(gameLoadingCompleted)
        （消息体字段与 targetOrigin 参数未在 E05 中给出，待逐行核对）
```

[CA E05]

---

## 7. 缓存机制

| 属性 | 值 |
|---|---|
| 存储类型 | IndexedDB |
| 数据库名 | `DyeHard.GamePayload.v1` |
| 存储内容 | 至少包含解码后的 `UnityWebData1.0`（约 44 MB，由第29行魔数校验推出）；是否同时缓存 WASM 待核对 [CA/INF] |
| 验证方式 | 检查 UnityWebData1.0 魔数（`payload-cache.js` 第29行）|
| 首次加载 | 读取 2 个 bin（共约 17 MB）→ worker decode → valid → put [CA] |
| 再次加载 | 命中缓存时跳过解码（main.js 第3–58行 cache 分支）；实际耗时收益未测量 [CA/INF] |
| 版本失效策略 | DB 名带 `.v1` 后缀；是否另有按内容哈希失效的键未在 E05 给出，待核对 |

> IndexedDB 存储 44 MB 数据在移动端可能受浏览器存储配额限制，是潜在的兼容性风险。[INF]

---

## 8. 离线可达性分析

| 资源 | 类型 | 离线可达 |
|---|---|---|
| `index.html` | 本地 ZIP | ✓ |
| `game/index.html` | 本地 ZIP | ✓ |
| `main.js`, `webgl.loader.js`, etc. | 本地 ZIP | ✓ |
| `game-code.bin`, `game-data.bin` | 本地 ZIP | ✓ |
| `hippoobox adsdk_1.8.0.0.js` | **外部 URL** | ✗（需网络）|
| `h5sdk` 对象 | AHA 宿主注入 | ✗（需宿主）|
| 在线 PVP 服务器（待确认） | 未知 | 待验证 |

> 外壳 `hippoobox adsdk_1.8.0.0.js` 是唯一已知必须在线的资源。若 `h5sdk` 未注入（独立打开 index.html），广告回调调用可能静默失败。[CA/INF]

---

## 9. 错误分支（代码推断）

| 分支 | 条件 | 行为 |
|---|---|---|
| 缓存失效 | IndexedDB 读取失败或魔数校验不通过 | 重新走 Worker 解码流程 |
| Worker 不可用/失败 | Worker 创建或解码失败 | `main.js` 第3–58行存在 cache→worker/fallback 结构；fallback 是否在主线程调用同一解码器待核对 |
| `h5sdk` 未注入 | 独立打开内层 HTML | 广告 SDK 调用报错，Unity 仍可能加载 |
| `LoadIndex` 日志未出现 | Unity 启动失败 | 场景揭幕门限未达到，遮罩保留 |

> 具体 fallback 路径和超时逻辑需浏览器实测确认，标为 U-07。[CA/INF]

---

## 10. 关键文件行号索引

| 文件 | 行 | 内容 |
|---|---|---|
| `index.html` | 12 | 页面元数据（团队射击/喷颜色/夺塔） |
| `index.html` | 57 | `<iframe>` 嵌入 `game/index.html` |
| `index.html` | 82 | 加载 `hippoobox adsdk_1.8.0.0.js` |
| `index.html` | 84–85 | `window.onload → h5sdk.gameLoadingCompleted` |
| `index.html` | 132–149 | `gameInit / h5sdk.init / Athena game_start / adConfig` |
| `index.html` | 190–191 | 接收内层 `gameLoadingCompleted` → `h5sdk.gameLoadingCompleted` |
| `game/index.html` | 278–281 | 顺序加载 adSet / game-ads / webgl.loader / main |
| `game/main.js` | 118–124 | `requestAnimationFrame x2` → 隐藏遮罩 → `postMessage` |
| `game/main.js` | 154–163 | `createUnityInstance`（productName Dye Hard / 1.0）|
| `game/main.js` | 165–171 | `LoadIndex` 日志场景揭幕 |
| `game/main.js` | 199 | 回访直接大厅分支注释 |
| `Build/payload-cache.js` | 13 | IndexedDB 名称 `DyeHard.GamePayload.v1` |
| `Build/payload-cache.js` | 29 | 验证 UnityWebData 魔数 |
| `Build/payload-worker.js` | 18–25 | `decode / valid / put` 三步流程 |
| `game/game-ads.js` | 71 | `unity.SendMessage`（广告→Unity 回调）|
