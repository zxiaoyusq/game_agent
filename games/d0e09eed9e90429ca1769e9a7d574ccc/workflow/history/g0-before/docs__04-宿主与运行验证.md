# 04 — 宿主与运行验证

## 1. 宿主桥架构

游戏通过两套 SDK 嵌套运行，职责分离：

```
宿主 App / 浏览器
  └── index.html（Hippoo h5sdk）
        ├── window.h5sdk：宿主桥对象
        ├── window.a_bridge：宿主 WebView 注入（可选）
        └── <iframe src="./game/index.html">
              └── Poki SDK（sdk.js + core.js）
                    └── PlayCanvas App
                          └── AdsManager（游戏侧）
```

### 1.1 宿主侧（Hippoo h5sdk）

入口初始化调用：

```js
window.h5sdk.init([原宿主标识已脱敏], "", "", "", "", {
  ga:      { id: "[分析标识已脱敏]" },
  adsence: {
    client:                  "[广告发布商标识已脱敏]",
    "data-ad-frequency-hint": "45s",
    "data-ad-channel":        "[原宿主标识已脱敏]",
    callback: () => { ... adConfig + preroll ... }
  }
});
```

| 参数 | 值 | 说明 |
|---|---|---|
| 应用 ID | `[原宿主标识已脱敏]` | Hippoo 侧游戏注册 ID |
| GA ID | `[分析标识已脱敏]` | Google Analytics 埋点 |
| AdSense client | `[广告发布商标识已脱敏]` | 展示广告发布商 ID |
| AdSense slot | `[原宿主标识已脱敏]` | 底部横幅广告位 |
| ad channel | `[原宿主标识已脱敏]` | AdSense 自定义渠道 |

`h5sdk.athenaSend("game_start")`：应用层埋点，游戏广告配置成功时触发。

### 1.2 内层→外层消息契约（postMessage）

内层 PlayCanvas 游戏通过 `window.parent.postMessage(type, "*")` 触发外层广告流程。外层监听并回调：

| 消息类型 | 触发时机 | 外层处理 | 回调对象 |
|---|---|---|---|
| `"next"` | 插屏广告请求（Trunk 卸货后） | `h5sdk.adBreak({ type:"next", ... })` | `window.MIAD_NEXT._callback` / `._failback` |
| `"reward"` | 激励广告请求（升级/加速生长/皮肤） | `h5sdk.adBreak({ type:"reward", ... })` | `window.MIAD._callback` / `._failback` |
| `"gameLoadingCompleted"` | 加载屏消失 | `h5sdk.gameLoadingCompleted()` | — |

回调判断逻辑（`adBreakDone` info）：
- `breakStatus === "viewed"` → `_callback()`（广告正常播放完毕）
- `breakStatus === "dismissed"` 或其他 → `_failback()`（玩家跳过/广告不可用）

**双重上报问题**（已观察到）：外层的 `window.onload` 也会调用一次 `h5sdk.gameLoadingCompleted()`，内层加载完成后通过消息再调用一次，共两次上报。宿主侧是否去重未知（UNKNOWNS.md U-08）。

### 1.3 Poki SDK 接入（内层）

`sdk.js`（7,958 B）暴露 `window.PokiSDK` 全局，`core.js`（360,564 B）负责从 CDN 拉取实际实现：

```
https://game-cdn.poki.com/scripts/v2/poki-sdk.js
```

游戏内 `AdsManager` 脚本封装了 Poki SDK 的三个核心方法：

| 方法 | 触发时机 | 说明 |
|---|---|---|
| `PokiSDK.gameplayStart()` | 游戏开始运行时 | 通知 SDK 玩法进行中 |
| `PokiSDK.gameplayStop()` | 进入菜单/广告前 | 通知 SDK 暂停玩法 |
| `PokiSDK.commercialBreak(cb)` | 插屏广告请求 | 也对应内层发 `"next"` |
| `PokiSDK.rewardedBreak(cb)` | 激励广告请求 | 也对应内层发 `"reward"` |

注：内层和外层各维护一套广告 SDK，存在双重广告触发的设计意图——Poki 负责 Poki 平台的广告计费，Hippoo/h5sdk 负责宿主 App 分发渠道的广告计费。两套系统通过不同渠道投放，互不干扰。

## 2. 广告触发节点（游戏内）

从 `__game-scripts.js` 识别到的广告触发点：

| 触发点 | 类型 | 条件 |
|---|---|---|
| `Trunk.removeCargo` → 车厢完全清空时 | 插屏 | `empty_first_flag = true` 且 `current = 0` |
| `CompleteMessage.showMessage` → 动画完成时 | 插屏 | 关卡完成 |
| `GrowScreen.onAdClick` | 激励 | 玩家点击"加速生长"按钮 |
| `UpgradeScreen.handleUpgrade` → 钱不足时 | 激励 | 玩家点击升级且金钱不足 |
| `UpgradeScreen.handleSkinClick` → 皮肤未解锁时 | 激励 | 玩家点击锁定皮肤 |
| 加载屏（`__loading__.js`） | SDK init | `PokiSDK.gameLoadingStart()` |
| 加载完成 | SDK finish | `PokiSDK.gameLoadingFinished()` |

## 3. 外层底部横幅广告

```html
<div class="foot">
  <ins class="adsbygoogle"
       style="display:inline-block;width:100%;height:50px"
       data-ad-client="[广告发布商标识已脱敏]"
       data-ad-slot="[原宿主标识已脱敏]">
  </ins>
</div>
```

游戏 iframe 高度 = `calc(100% - 50px)`，底部 50 px 预留给 AdSense 横幅。

## 4. 运行环境要求

| 项目 | 要求 | 来源 |
|---|---|---|
| WebGL | WebGL2（优先）→ WebGL1 降级 | `__start__.js` |
| 物理 WASM | Ammo.js（Bullet），需 WASM 支持；无则回退 asm.js | `__modules__.js`、config.json |
| 音频 | Web Audio API | PlayCanvas sound component |
| 触屏 | 支持 touch event（`pc.platform.touch`） | `Controls.initialize` |
| 存档 | localStorage 读写 | `GameManager` |
| 网络（首次加载） | Poki SDK CDN：`game-cdn.poki.com` | `core.js` / `config.json` externalScripts |

离线运行：需将 Poki SDK CDN 请求替换为本地文件，否则 `PokiSDK` 对象未初始化将导致 `__loading__.js` 卡死在 `PokiSDK.init()` 回调等待。

## 5. 运行验证状态

### 5.1 工厂侧静态验证（已完成）

| 项目 | 结果 |
|---|---|
| ZIP SHA-256 比对 | ✓ 一致（工具实测与用户提供值相同） |
| HTML 加载顺序 | ✓ 完整取证（静态分析） |
| 脚本符号识别 | ✓ 全部 20 个业务类 + 工具类识别完毕 |
| 配置/场景 JSON 解析 | ✓ 作物/关卡/实体树完整枚举（部分早期资产 ID 未读） |
| 广告 SDK 接入协议 | ✓ 双层 SDK 契约完整记录 |

### 5.2 浏览器端验证（BLOCKED）

工厂侧无浏览器环境（`evidence/environment.json` 记录 Node v22.23.3，Playwright/Puppeteer 均不可用）。

以下项目需 **Windows 端本机补充**：

| 验证项 | 类型 | 补充方式 |
|---|---|---|
| 游戏启动加载完整流程 | 功能 | 本机浏览器访问本地静态服务 |
| WebGL2 渲染正常 | 渲染 | 浏览器控制台 `gl.getParameter(gl.VERSION)` |
| 物理/收割碰撞触发 | 功能 | 实际操控测试 |
| Poki SDK init 成功 | 网络 | 控制台无 `PokiSDK is not defined` |
| 广告触发序列 | 广告 | mock `window.MIAD_NEXT._callback` 注入 |
| 移动端触屏 | 输入 | DevTools 移动模拟 |
| localStorage 存档读写 | 存档 | DevTools Application → Local Storage |
| `cutting_loop` 音量控制 | 音频 | 收割时监听 Sound slot volume 变化 |

### 5.3 本机测试复现步骤

```bash
# 1. 解压 ZIP 至本地目录
unzip Harvest_Simulator.zip -d /tmp/harvest

# 2. 启动静态服务器（需要正确 MIME 类型和 SharedArrayBuffer 支持）
cd /tmp/harvest/www.excellenth5game.com/Harvest_Simulator
npx serve -l 8080 .

# 3. 浏览器访问
# http://localhost:8080/index.html
# 或直接访问内层（绕过 h5sdk）：
# http://localhost:8080/game/index.html
```

注意：Ammo WASM 需要 `SharedArrayBuffer`，本地服务器须设置响应头：
```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```
否则 WASM 加载失败，物理引擎不可用（拖拉机无法移动）。若静态服务器不支持自定义响应头，可在浏览器添加扩展注入该响应头，或改用 asm.js 回退（需修改 `__modules__.js` 中 `wasmModuleConfig` 注释掉 wasm 路径）。
