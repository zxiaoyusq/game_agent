# 04 宿主依赖、浏览器验证方法与独立复跑流程

> 证据缩写：`[SP]`=静态原包 `[CA]`=代码分析 `[INF]`=推断
>
> 本机原包/本机运行证据，由调用方提供（E05）。**本章所有浏览器与宿主步骤均未由工厂执行**，工厂本阶段没有 CDN 下载工具，也没有原包文件可运行。

---

## 1. 宿主与 SDK 依赖

### 1.1 调用点

| 位置 | 内容 | 层 | 证据 |
|---|---|---|---|
| `index.html` 第57行 | iframe 承载内层游戏 | 外壳 | [CA] |
| `index.html` 第82行 | 外部脚本 hippoobox `adsdk_1.8.0.0.js` | 外壳 | [CA] |
| `index.html` 第84–85行 | `window.onload` 调 `h5sdk.gameLoadingCompleted` | 外壳 | [CA] |
| `index.html` 第132–149行 | `gameInit`、`h5sdk.init`、Athena `game_start`、`adConfig` | 外壳 | [CA] |
| `index.html` 第190–191行 | 接内层 `gameLoadingCompleted` 消息 | 外壳 | [CA] |
| `game/index.html` 第278–281行 | 顺序加载 `adSet.js`、`game-ads.js`、`webgl.loader.js`、`main.js` | 内层 | [CA] |
| `game/main.js` 第118–124行 | reveal 门限后两次 rAF → 隐藏遮罩 → 向父窗口 postMessage | 内层 | [CA] |
| `game/game-ads.js` 第71行 | `unity.SendMessage` 把广告结果送回 Unity | 内层→引擎 | [CA] |

### 1.2 需要注意的顺序问题

外壳在两处触发「加载完成」：

1. 第84–85行：外壳自身 `window.onload` 时调用 `h5sdk.gameLoadingCompleted`。
2. 第190–191行：收到内层 postMessage 后再接一次。

外壳 `window.onload` 不等待 iframe 内 Unity 解码完成的可能性较高（iframe 的 load 与 Unity 实例创建是异步的），所以第 1 处可能早于真实首帧。**两处是否都会调用、SDK 是否去重，待验证**（U-08）。这影响宿主统计的加载时长口径。[CA/INF]

### 1.3 域名与网络

| 依赖 | 已知信息 | 未知 |
|---|---|---|
| hippoobox 广告 SDK | 文件名 `adsdk_1.8.0.0.js`，外部加载 | 完整 URL 与域名（E05 未给出原文） |
| Athena | 事件 `game_start` | 上报端点 |
| `h5sdk` | 由外壳/宿主提供 | 是否由 adsdk 注入 |
| 游戏服务器 | 静态未发现 | 是否存在（U-05） |

不要依赖本表补全域名。下一轮应对四个 JS 文件做 URL 字符串提取，逐条记录行号。

### 1.4 存档

已确认的持久化只有 IndexedDB `DyeHard.GamePayload.v1`（资源缓存）。[CA]  
Unity 的 PlayerPrefs 在 WebGL 中通常写入 IndexedDB `/idbfs`，游戏进度是否使用它待验证。

---

## 2. 证据等级与执行状态

| 检查项 | 静态原包/解码 | 浏览器实测 | AHA 宿主/真机 |
|---|---|---|---|
| 原包哈希 | 调用方已完成 | — | — |
| 双 bin 解码链 | 调用方已完成 | 未执行 | 未执行 |
| WASM 可编译 | 调用方已完成（`WebAssembly.compile`） | 未执行实例化 | 未执行 |
| 首页 → 大厅 | — | 未执行 | 未执行 |
| 入局 → 自然操作 | — | 未执行 | 未执行 |
| 结算 | — | 未执行 | 未执行 |
| 刷新 / 二次访问缓存 | 代码路径已读 | 未执行 | 未执行 |
| 静音 | — | 未执行 | 未执行 |
| 断网 | 代码有 `BattleModeNoConnectionBehaviour` 类名 | 未执行 | 未执行 |
| 广告回调 | 代码路径已读 | 未执行（应阻断） | 未执行 |

---

## 3. 浏览器隔离验证方案（供下一轮执行）

### 3.1 环境

- 本地静态服务器托管解开的 ZIP 根目录，绑定 `127.0.0.1` 随机端口，测试结束关闭。
- 使用全新浏览器配置（无 IndexedDB 残留），分别测试桌面视口（1280×720）与手机视口（390×844，触屏）。
- 记录浏览器版本、UA、视口、时间。

### 3.2 阻断外部请求（避免触发真实广告与上报）

- 对所有非 `127.0.0.1` 请求做路由拦截，记录 URL 后返回空响应或 404，不放行。
- 记录被拦截请求的 URL、方法、发起文件，作为域名清单的实测补充。
- 如外壳因 `h5sdk` 缺失报错，再单独直接打开 `game/index.html` 做第二组运行；两组结果分开记录。
- **不要**为了让游戏跑起来去伪造广告成功回调并提交奖励。如需观察奖励逻辑，只在本地桩中记录 `SendMessage` 参数。

### 3.3 观测点

| 步骤 | 记录 |
|---|---|
| 开始加载 | t0；网络请求列表 |
| Worker 启动 | 控制台日志；是否走 fallback |
| IndexedDB 写入 | `DyeHard.GamePayload.v1` 是否创建、存储大小 |
| LoadIndex 日志出现 | 时间点 |
| 遮罩隐藏 / postMessage | 时间点；消息内容 |
| 首页截图 | 大厅画面 |
| 入局 | 点击位置、截图 |
| 自然操作 30–60 秒 | 截图序列；观察涂色、塔、AI |
| 结算或停止点 | 截图；停在哪一步、为什么 |
| 刷新 | 第二次加载是否命中缓存、是否直达大厅 |
| 断网 | 离线时入局行为 |
| 静音 | 是否有静音入口；AudioContext 状态 |
| 控制台 | 全部 error / warning |

产物写入 `evidence/browser-run-<日期>/`：截图、`console.log`、`network.json`、`timeline.json`、`conditions.json`。

### 3.4 判定口径

- 能到达结算：记录完整循环。
- 停在中途：写明停止的步骤、最后一张截图、报错，不用推测补全后续步骤。
- 截图只证明该画面出现过，不证明规则。

---

## 4. 本地阻断与延迟观测方法

| 目的 | 方法 |
|---|---|
| 看缓存命中路径 | 首次运行后保留配置目录再次打开，比较是否请求 `game-data.bin` |
| 强制走 fallback | 在测试页注入脚本让 `Worker` 构造抛错（只在本地副本，不改原包） |
| 观察广告桥 | 在 `unity.SendMessage` 外包一层日志（只在本地副本） |
| 测加载阶段耗时 | 在 Performance 面板或 `performance.now()` 打点 t0 / decode 完成 / LoadIndex / postMessage |
| 观察离线 | 加载完成后切断网络，再进入对局 |

> 所有注入只作用于复制出的本地副本，原包保持不变，哈希可复查。

---

## 5. 独立复跑流程（调用方本机）

### 5.1 原包校验

```bash
curl -sSL -o Color_War.zip "https://aha-zip-static.ahagamecenter.com/resources/20261108/08bc1af66c436faea5c6e98426916d28.zip"
sha256sum Color_War.zip   # 必须为 cd94f6dbcc0be81ad924a3cec22a15ad4ac0cf439bedc8b7da3cdd5b44a3819a
md5sum    Color_War.zip   # 必须为 08bc1af66c436faea5c6e98426916d28
```

哈希不一致立即停止，不用其他包代替。

### 5.2 解包与逐文件清单

```bash
mkdir -p work/unzipped && cd work/unzipped && unzip -q ../../Color_War.zip
find . -type f -print0 | xargs -0 sha256sum > ../zip-files.sha256    # 应有 21 行
find . -type f -printf '%s\t%p\n' > ../zip-files.size
```

### 5.3 bin 解码

```bash
B=www.shanzhih5game.com/Color_War/game/Build
xxd -l 6 $B/game-code.bin; xxd -l 6 $B/game-data.bin      # fd377a585a00
xz -dc $B/game-code.bin > ../code.wasm                      # 43,996,485 B, aa8ca1fa...
xz -dc $B/game-data.bin > ../data.gpk5                      # 44,998,914 B, 0b564276...
head -c 4 ../data.gpk5                                      # GPK5
```

GPK5 → UnityWebData1.0 需要包内 `payload-decoder.js` 的 `GamePayloadCodec.decode`。建议写一个 Node 脚本：在独立目录中加载解码器文件（不加载外壳、广告或网络脚本），对 `game-data.bin` 调用 decode，输出 `unitywebdata.bin`，比对 `f7f9d975...`。

> 注意：这一步会执行包内的解码器代码。应在隔离目录中运行，并先通读该文件确认它没有网络或文件系统副作用。

### 5.4 UnityWebData 拆分与 Unity 检查

1. 按 03 章 §2 偏移表切出 7 个文件，各自计算 SHA-256；`global-metadata.dat` 应为 `02198c8a...`。
2. `head -c 8 global-metadata.dat | xxd` 应为 `af1bb1fa1f000000`。
3. UnityPy（记录实际版本）打开 `data.unity3d`，确认版本串 `2021.3.40f1`，按类型计数，与 03 章 §3.2 对账。
4. 枚举 `globalgamemanagers.assets` 中 MonoScript，导出 `pathID, m_ClassName, m_Namespace, m_AssemblyName`，确认 13 个锚点。

### 5.5 通过判据

| 检查 | 期望 |
|---|---|
| ZIP SHA-256 | `cd94f6db...3819a` |
| ZIP 条目数 | 21 |
| WASM SHA-256 / 大小 | `aa8ca1fa...` / 43,996,485 |
| GPK5 SHA-256 / 大小 | `0b564276...` / 44,998,914 |
| UnityWebData SHA-256 / 大小 | `f7f9d975...` / 44,152,211 |
| metadata SHA-256 | `02198c8a...` |
| UnityFS 版本 | `2021.3.40f1` |
| 对象总数 | 64,422 |

完整期望值见 `../evidence/forensic-evidence.json`。
