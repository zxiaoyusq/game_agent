# 01 — 入口与引擎

## 1. 两层 HTML 架构

包根目录为 `www.excellenth5game.com/Harvest_Simulator/`，包含两个独立的 HTML 入口。

```
Harvest_Simulator/
├── index.html          (5,630 B)  ← 外层宿主页
├── readme.md           (416 B)
└── game/
    ├── index.html      (665 B)    ← 内层 PlayCanvas 入口
    └── ...
```

### 1.1 外层宿主页 `index.html`

结构：全屏 `.game` 容器内嵌一个 `<iframe id="iframe">`，底部 50 px 高的 `.foot` 广告位。

关键流程（脚本按页面顺序执行）：

```js
// 第一段：无 a_bridge 时立即设置 iframe
if (!window.a_bridge) {
  document.getElementById("iframe").src = "./game/index.html";
}
```

```html
<!-- 第二段：加载 Hippoo 宿主 SDK -->
<script src="https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js"></script>
```

```js
// 第三段：onload 上报
window.onload = function () {
  window.h5sdk.gameLoadingCompleted();
};
```

```js
// 第四段：gameInit 定义 + 条件调用
if (window.a_bridge) {
  window.addEventListener("load", () => {
    document.getElementById("iframe").src = "./game/index.html";
    gameInit();
  });
} else {
  gameInit();
}
```

**分支语义**：`window.a_bridge` 由宿主 App 注入的 WebView 桥接对象。
- 存在 → 走 `load` 事件后再设置 iframe，并初始化广告 SDK（宿主环境）
- 不存在 → 立即设置 iframe（纯浏览器直开），但仍会执行 `gameInit()`

`gameInit()` 内容（`window.h5sdk.init([原宿主标识已脱敏], ...)`）：
- 第一参数 `[原宿主标识已脱敏]`：Hippoo 侧应用/游戏 ID
- 传入 GA 配置 `[分析标识已脱敏]`
- 传入 AdSense 配置 `[广告发布商标识已脱敏]`、`data-ad-frequency-hint: "45s"`、`data-ad-channel: "[原宿主标识已脱敏]"`
- `callback` 内调用 `h5sdk.athenaSend("game_start")`（埋点），随后 `h5sdk.adConfig({ preloadAdBreaks: "on", onReady })`，`onReady` 中触发一次 `preroll` 广告
- 注册 `message` 监听器处理内层发来的三种消息

### 1.2 内层 `game/index.html`

665 B，PlayCanvas 标准导出模板。加载顺序：

```html
<head>
  <script src="sdk.js"></script>                  <!-- Poki SDK 包装器 -->
  <script src="playcanvas-stable.min.js"></script><!-- 引擎 -->
  <script src="__settings__.js"></script>         <!-- 场景/脚本配置 -->
</head>
<body>
  <canvas id="application-canvas"></canvas>
  <script src="__modules__.js"></script>          <!-- WASM 模块加载器 -->
  <script src="__start__.js"></script>            <!-- 应用启动器 -->
  <script src="__loading__.js"></script>          <!-- 加载屏 -->
  <script src="index.js"></script>               <!-- 早期版本残留（986 B） -->
</body>
```

注意 `index.js` 存在但未被任何 HTML 引用（见 `UNKNOWNS.md` U-04）。

## 2. 引擎识别

文件头直接声明：

```
PlayCanvas Engine v1.77.0 revision f90da0d (RELEASE)
Copyright 2011-2025 PlayCanvas Ltd. All rights reserved.
This source code is licensed under the MIT license...
```

- SHA-256：`7ad502873aa814fc5b2c74193806e088e92acc087230a11116c1a615804e1145`
- 大小：1,766,329 B（1,766,196 字符）
- 打包形式：UMD（`typeof exports === "object"` → CJS；`define.amd` → AMD；否则挂 `globalThis.pc`）

### 2.1 图形设备降级链

`__start__.js` 中调用 `pc.createGraphicsDevice(canvas, options)`，选项：
- `antialias: false`（关闭 MSAA，移动端性能取舍）
- `alpha: false`
- `preserveDrawingBuffer` 未启用

创建失败时的降级顺序（`__start__.js` 内 `createDevice` 递归）：
1. `webgl2`
2. `webgl`
3. `legacy` / `null`

### 2.2 已注册的 ComponentSystem

`__start__.js` 的 `initApp()` 中逐个 `app.systems.add(new pc.XxxSystem(app))`，覆盖：`anim`、`animation`、`audiolistener`、`button`、`camera`、`collision`、`element`、`layoutchild`、`layoutgroup`、`light`、`particlesystem`、`posteffect`、`render`、`rigidbody`、`script`、`scrollbar`、`scrollview`、`sound`、`sprite` 等。

未启用 `pc.XrSystem`（无 VR）。

## 3. 启动序列（内层）

`__settings__.js`（1,108 B）定义三项全局常量：

| 常量 | 值 |
|---|---|
| `SCENE_PATH` | `"2277227.json"` |
| `CONFIG_FILENAME` | `"config.json"` |
| `SCRIPTS` | 36 个脚本资产 ID 的数组（见 §5） |

同时配置 `ASSET_PREFIX`（空）、`polish`、`preload` 等标志。

`__modules__.js`（1,733 B）：定义 `wasmModuleConfig` 数组，登记 Ammo WASM 模块名、glue 脚本路径、wasm 路径，供 `app.loadModules()` 使用。

`__loading__.js`（7,345 B）：
- 创建加载屏 DOM（canvas 上覆盖的 div + 进度条）
- `PokiSDK.init()` → 成功后 `PokiSDK.gameLoadingStart()`
- `app.on("preload:progress")` 更新进度条
- 加载完成后 `PokiSDK.gameLoadingFinished()` 并移除加载屏

`__start__.js`（12,272 B）主流程：

```js
main() {
  const device = createDevice(canvas);     // 1. 图形设备
  const app = initApp(canvas, device);     // 2. 注册 ComponentSystem
  await loadModules(app);                  // 3. Ammo WASM
  await configure(app);                    // 4. fetch config.json
  await app.preload(...);                  // 5. 预载资产（按 preload 标志）
  await app.scenes.loadScene("2277227.json"); // 6. 加载场景
  app.start();                             // 7. 主循环
}
```

## 4. 第三方库与外部依赖

| 库 | 位置 | 大小 | 用途 |
|---|---|---|---|
| PlayCanvas 1.77.0 | `game/playcanvas-stable.min.js` | 1,766,329 B | 3D 引擎 |
| Ammo.js (WASM) | `files/assets/239846349/1/ammo.wasm.wasm` | 441,312 B | Bullet 物理引擎 |
| Ammo.js glue | `files/assets/239846397/1/ammo.wasm.js` | 257,380 B | WASM JS 绑定 |
| Ammo.js asm.js 回退 | `files/assets/239846345/1/ammo.js` | 1,202,416 B（`preload:false`） | 无 WASM 环境回退 |
| Poki SDK 加载器 | `game/core.js` | 360,564 B | 从 CDN 拉取 `poki-sdk-core-*.js` |
| Poki SDK 包装器 | `game/sdk.js` | 7,958 B | 暴露 `PokiSDK` 全局对象 |
| Hippoo h5sdk | `https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js` | 外部 | 宿主广告桥 |
| Google Analytics | 外层 `index.html` 注入 | — | `[分析标识已脱敏]` |
| Google AdSense | 外层 `index.html` `<ins class="adsbygoogle">` | — | `[广告发布商标识已脱敏]` / slot `[原宿主标识已脱敏]` |
| Amazon apstag | `game/aax2/apstag.js` | **0 B** | 空占位，不执行 |
| Prebid | `game/prebid/prebid_1750427869.js` | **0 B** | 空占位，不执行 |

`config.json` 的 `externalScripts` 字段还声明了 `https://game-cdn.poki.com/scripts/v2/poki-sdk.js`，这是 `core.js` 实际拉取的地址。

## 5. 脚本注册表（36 个 ID）

`__settings__.js` 的 `SCRIPTS` 数组按 PlayCanvas 导出顺序排列，全部指向同一个打包文件 `__game-scripts.js`（74,083 字符，SHA-256 `6ef8a80f1eba6868a0993db012be752c18847fdeffa3472023b33cd47e4ede2e`）：

```
239846322  239846335  239846317  239846367  239846385  239846318
239846392  239846393  239846321  239846333  239846334  239846395
239846448  239846347  239846348  239846340  239846374  239846428
239846384  239846355  239846356  239846357  239846402  239846363
239846364  239848380  239848384  239848385  239848388  239859369
239859383  239859400  239869959  239869999  239870072  240172571
```

这些 ID 在 `config.json` 中均有 `type: "script"` 的条目，含 `data.scripts` 下的属性 schema。详细映射见 `evidence/scripts_index.csv`。

## 6. 编码特征

- `__game-scripts.js` 由 Rollup + Terser 打包，**单行压缩**，无 sourcemap
- 类名保留（`pc.createScript("harvest")` 等字符串不可压缩），但局部变量全部变为单字母
- 属性名保留（PlayCanvas 序列化依赖），使 `attributes.add(...)` 调用可读
- `config.json` 未压缩（缩进格式），实体 ID 使用 UUIDv4
- 场景文件 `2277227.json`（256,854 B）同样为未压缩 JSON

## 7. 与本轮任务的关系

本次为静态逆向分析，不产出可运行构建。若需在本机复现，仅需静态服务器 + 支持 WebGL2 的浏览器，打点 `index.html` 即可（无需构建步骤）。宿主桥在无 `a_bridge` 时自动降级为浏览器直开。
