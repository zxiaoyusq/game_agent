---
name: game-build-engine-identification
description: Use when 用户要逆向、解包或检查未知游戏构建，需要先识别 Cocos Creator、Unity IL2CPP 或其他引擎；也适用于 Cocos 检测返回 unknown，或发现 libil2cpp.so、global-metadata.dat、data.unity3d 等 Unity 指纹时；也适用于 HTML5 web 游戏识别 Phaser 3/4 指纹（phaser.min.js、dist VERSION 字符串、Capacitor/Cordova 打包壳）时。 也适用于 Three.js、PixiJS/Planck/Odie、Construct 2、PlayCanvas 的运行时、候选与造模工具身份分流。
metadata:
  version: "1.2.0"
  updated: "2026-11-30"
  created: "2026-08-01"
  author: bai-lian
  tags: [reverse-engineering, engine-detection, cocos, unity, il2cpp, game-build, phaser, html5, web-game, capacitor, cordova, threejs, pixijs, planck, odie, construct2, playcanvas]
  triggers: [识别引擎, 什么引擎, 游戏逆向, 逆向工具链, unity il2cpp, libil2cpp, global-metadata, 解包游戏, 不是 cocos, engine detection, phaser, phaser 3, phaser 4, html5 游戏, web 游戏, Three.js, PixiJS, Planck.js, Odie, Construct 2, PlayCanvas]
---

# 游戏构建引擎识别

## 执行卡（先用这张卡，再读正文）

**我管什么**：判断游戏实际运行引擎及渲染/物理扩展、候选目标、造模工具（Cocos、Unity、Phaser、Three.js、PixiJS/Planck/Odie、Construct 2、PlayCanvas 等），据此指定下一条工具链；不处理解包、解密和资源提取本身。

**第一步做什么**：宿主内嵌功能先按「宿主 App 内嵌功能」章节确认前台归属；独立构建则打开目标构建目录，对照本文件「指纹对照表」逐行实测——先查 Cocos 四类指纹（`src/settings.js` + `src/project.js` + `res/`、`main.js` + `settings.js` + `assets/`、`index.html` + `data/` + `assets/main/config.json` + `cocos-js/`、`.jsc` + XXTEA 标记），再查 Unity 指纹（`lib/arm64-v8a/libil2cpp.so` + `libunity.so`、`assets/bin/Data/global-metadata.dat`、`assets/bin/Data/data.unity3d`），web/混合包最后查 Phaser/HTML5 指纹（`phaser.min.js`、dist 内 `VERSION:"x.y.z"` 字符串、Capacitor/Cordova 打包壳）。 对 H5 继续查 Three.js Scene/Renderer、PixiJS renderer/ticker 及 Planck World/Odie 消费者、Construct 2 runtime 与 layout/project data、PlayCanvas Application/Entity/registry；结合真实入口、当前版本与消费链人工核对，旧脚本不保证覆盖。分别记录原版、候选与资产生产工具。

**做完怎么算完成**：
- [ ] 给出受证据支持的引擎/渲染层结论（Cocos / Unity / 宿主自研渲染层等）；宿主页面技术与渲染引擎分开记录，不能确定时明确 unknown 与缺失证据
- [ ] 结论可追溯到目标构建决定性指纹，或宿主目标 Activity/组件与 loader 证据；后台其他应用的视图不算目标证据
- [ ] Unity 命中时已记录 metadata 是否加密，以及 `data.unity3d` 的版本串（如 `6000.3.16f1`）
- [ ] Cocos 指纹全空时只记 Cocos 未识别，继续核查其他引擎；无真实消费者证据才记整体 `NEEDS_CONTEXT`
- [ ] 命中 Phaser 时已区分 3 与 4（依据 dist/运行时 `VERSION` 主版本号）与打包壳（裸 web / Capacitor / Cordova），并写明下游走哪条工具链
- [ ] 命中其他 H5 引擎时已记录实际版本、启动和消费链、物理/渲染扩展及候选/资产工具身份，并路由相应专项；不要把原作引擎等同于当前分发版本
- [ ] 已写明下一步交给哪个技能 / 哪条工具链

**红线（不可违反）**
- 先识别引擎、再选工具链：Unity 构建不许跑 cc-reverse。
- `HEK:` 或 `.jsc` 只是加密族线索，不能用来判定引擎。
- 未加密的 IL2CPP metadata ≠ 源码和业务语义全部恢复，不许承诺「能拿到源码」。
- Java/Kotlin 外壳（广告 SDK / 内购）不决定本体引擎，别被外层壳误导。
- 静态字符串不足时不许仅凭字符串判引擎，必须用原生 loader / 组件证据补证。
- Phaser 版本结论必须来自 dist 或运行时的 `VERSION` 字符串；"Beam" 等渲染器名在压缩 dist 中不出现（2026-10-12 实测 4.2.1 dist 0 命中），不能当静态指纹。
- Cocos 指纹全空不代表无其他引擎；不能确认整体身份时如实记 unknown/NEEDS_CONTEXT，不猜。

**卡住时按顺序读**：
- 指纹对不上 / 不知道查哪些文件 → 本文件「指纹对照表」
- 疑似 Unity 但证据不足 → 本文件「路由规则」+ `references/native-code-evidence.md`
- 出现 `HEK:` / `.jsc` 需进一步定性 → `modules/cocos-reverse-engineering/SKILL.md` 的 Phase 2
- Unity 工具链命令与产物 → `modules/cocos-reverse-engineering/references/unity-il2cpp.md`

全局五步循环与六条铁律见 `references/execution-protocol.md`。

范围：`GENERAL_DEFAULT`。文中的 Sudoku.com 路径、版本和资产数量属于 `CASE_ONLY_SUDOKU`。

**先识别引擎，再选工具链。** 逆向一个游戏构建的第一步永远是判断它是什么引擎做的——选错工具链等于白干。已证实案例：Sudoku.com 7.8.0（Easybrain）表面像 Cocos 目标，实际是 **Unity 6000.3.16f1 IL2CPP**，cocos-reverse-engineering 的检测器三项指纹全空、正确返回 unknown，随后改用 Unity 工具链完成同等深度拆解。

## 宿主 App 内嵌功能（非独立 APK）识别

范围：`GENERALIZED_PATTERN`（方法）+ `CASE_ONLY_QQPET`（字面值）。QQ 宠物(Adelie/Ergo)全案见
`references/host-app-embedded-qqpet-case.md`。

目标可能是"宿主 App 里内嵌的小游戏/3D 功能"(如社交 App 内置宠物)，不是独立游戏 APK。此时：

1. **先确认前台窗口归属，再判引擎。** 桌面/后台还开着别的游戏时，`dumpsys activity top` 会把其它窗口的渲染视图混进来（案例：把后台某 Cocos 游戏的 `Cocos2dxGLSurfaceView` 误判为目标引擎）。
   判据链：`topResumedActivity` → `dumpsys window | grep mCurrentFocus` → 目标 Activity 段内(不是整份 dump)的 View Hierarchy。
2. **宿主内嵌 ≠ 独立小游戏。** 资源与代码放在宿主 data 目录(`files/` `cache/` `app_lib/`)，而非自有 APK；页面可能是"动态包 + dex"(案例：Kuikly `kuikly_dynamic.zip` → `*.apk` → `classes.dex`，是 Kotlin 不是 JS)；3D 缓存可能是自研引擎私有格式(案例：Ergo + Filament 的 `.filamat`/`.ktx2`/`zplanlite://`)。
3. **别被单屏视图误导**：同一 Activity 可能混 TextureView/WebView/GL，用 Fragment/反编译类确认真实页面栈。
4. 判断"本地 vs 远程"用三重证据：APK entries 扫描、客户端下载痕迹(etag/manifest)、远程配置中心内嵌模块 JSON(downloadUrl/isLoadFromPresetAssets/diffInfoList)。
5. 拉取清单：宿主远程配置(如 unitedconfig MMKV)里已含每个模块的版本与 CDN 目录模板，比抓包更直接。

典型指纹追加：

| 场景 | 决定性指纹 |
| --- | --- |
| 宿主 App 内嵌 3D 功能(自研引擎) | 前台 Activity = 宿主包内 `…FragmentActivity`；页面 = Kuikly 动态包(apk 内 classes.dex)；渲染 = 自研(案例 Ergo+Filament)；资源 = 宿主 `cache/zplan`+`files/ZRes` |
| 引擎误判陷阱 | 后台独立游戏窗口(Cocos/Unity so/view)混入 activity top，须按窗口/focus 归属过滤 |

## 指纹对照表

| 引擎 | 决定性指纹 |
|---|---|
| Cocos 2.3.x | `src/settings.js` + `src/project.js` + `res/` |
| Cocos 2.4.x | `main.js` + `settings.js` + `assets/` + `subpackages/` |
| Cocos 3.x | `index.html` + `data/` + `assets/main/config.json` + `cocos-js/` + `application.js` |
| Cocos 加密 | `.jsc` 文件 + XXTEA 标记 |
| **Unity IL2CPP** | `lib/arm64-v8a/libil2cpp.so` + `libunity.so` + `lib_burst_generated.so`；`assets/bin/Data/global-metadata.dat`（magic `0xFAB11BAF`，**先查是否加密**）；`assets/bin/Data/data.unity3d`（UnityFS 头 + 版本串，如 `6000.3.16f1`） |
| **Phaser 3（HTML5 web）** | 页面引 `phaser.min.js` / `phaser-arcade-physics.min.js`（npm `phaser@3`）；dist 内 `VERSION:"3.x.y"`（实测 3.90.0）；运行时 `window.Phaser.VERSION` |
| **Phaser 4（HTML5 web）** | 页面引 `phaser.min.js`（npm `phaser@4`，2026-10 实测 dist 含 `VERSION:"4.2.1"`）；脚手架工程有 `npm create @phaserjs/create-game` 痕迹（package.json + Vite + `moduleResolution: "bundler"`）；运行时 `window.Phaser.VERSION` 4.x |
| **Phaser 打包 APK 壳** | Capacitor：`assets/capacitor.config.json` + `assets/public/`（web 资产）；Cordova：`assets/www/` + `cordova.js`；内核仍是 WebView + Phaser dist 指纹 |
| **Three.js** | 依赖/实际 bundle 版本与游戏入口调用 Scene/Camera/WebGLRenderer 等真实消费链；静态 THREE 或 GLB 查看器不是本体指纹；记录是否仅离线建模 |
| **PixiJS / Planck** | 实际 PIXI version/renderer/stage/ticker 启动与业务消费者；Planck 另验证 World/step/body/fixture 的游戏调用，不以同包存在推定 |
| **PixiJS + Odie** | PixiJS 入口之外，实际 Odie 场景/几何、GB 资源消费者及自然游戏画面，不能用 Unity 原作身份或 GB 后缀单独推断 |
| **Construct 2** | cr/runtime 启动、实际导出 project data/事件与 layout 消费者组合；区分 Construct 3 与是否具有原编辑源 |
| **PlayCanvas** | 实际 pc/version、Application/Engine 启动及 Entity、组件、registry、场景资源消费；GLB 造模库不是本体指纹 |

## 路由规则

- 对 H5 新建、重建、换皮：分别记录原版运行引擎、候选实际/指定引擎、渲染/物理扩展、资产生产/查看工具。未有消费者证据即 `NEEDS_CONTEXT`，不可凭 WebGL 或文件名强认；本表为手动取证分流，不声称旧检测脚本已覆盖这些 H5 指纹。
- Three.js → `modules/threejs-development/SKILL.md`；PixiJS（含真实 Planck/Odie）→ `modules/pixijs-development/SKILL.md`；Construct 2 → `modules/construct2-development/SKILL.md`；PlayCanvas → `modules/playcanvas-development/SKILL.md`。仅使用 Three.js 造模时，保留目标引擎，再加载 Three.js 的模型导出参考。AHA 公共流程走 `modules/hosted-minigame-harvest/SKILL.md`，不因选引擎扩大任务。

- Cocos 指纹命中 → `cocos-reverse-engineering` skill（按实际格式选择 cc-reverse、XXTEA 或 HEK 变体处理）。

- Unity 指纹命中 → 不要对 Unity 构建跑 cc-reverse。改用 Unity 工具链：

**Il2CppInspectorRedux**（历史路径 `${IL2CPP_INSPECTOR}\`）→ 导出 dummy DLL、C# 桩代码、il2cpp.json；先验证当前 .NET 与目标 Unity/metadata 版本兼容。

**UnityPy**（历史路径 `${PYLIBS}\`）→ 解 data.unity3d：Sprite/Texture2D、AudioClip、Font、TextAsset；每次记录实际安装版本。

完整案例与产物：`E:\download\sudoku-re\REVERSE_ANALYSIS_REPORT.md`（Sudoku.com 7.8.0：58k 对象 / 51 类型 / 663 资产 / 12.5MB，导出在 `E:\download\sudoku-re\assets-export\`）。

- 本机已落地的逆向资产目录（E:\\download\\sudoku-re\\）可作为同类手游逆向的素材源：319 Sprite PNG + 156 贴图 + 17 音效 + 7 字体 + 164 文本。

- Phaser/HTML5 web 指纹命中 → JS bundle 直接可读（无 jsc/XXTEA 加密层，只有压缩混淆），资源多为公开目录（`assets/`、`static/`、`media/`）。下游分流：
  - 解包/资产提取：按 web 静态资源直接抓取/解压，对照 sourcemap（有 `.map` 更佳）；APK 壳先解 APK 再按上表确认壳类型。
  - 开发/重建/玩法移植/v3→v4 迁移：外部技能注册表（`references/external-game-skills.md` E 节）→ phaser4-gamedev（26 个 phaser-* 技能，本机克隆 `D:\skills\phaser4-gamedev`）+ phaserjs/phaser 官方 skills 与迁移指南，按名 skill() 加载，不在本 hub 复制正文。
  - Agent 云端构建/试玩：Phaser Game Agent MCP（注册表 E-3，付费云沙箱，接入前先确认 token 与预算）。

## 关键判断

- **未加密的 IL2CPP metadata 通常可恢复大量类名/方法名/字段名，但不等于源码和业务语义全部恢复。** 优先检查 `global-metadata.dat` 是否加密，再结合对应 `libil2cpp.so`、Unity 版本和工具兼容性判断工作量。

- 游戏外层是 Java/Kotlin 壳（广告 SDK/内购），游戏本体在 Unity 数据里——解包时别被外层壳误导。

- 逆向产物 ≠ 可编辑工程：素材提取后仍需按目标引擎（如 Cocos 2.4.13 复刻）组装场景、挂脚本、连引用，见 Sudux 项目的 sudux-ui-rebuild-plan。

## References

- `E:\download\sudoku-re\REVERSE_ANALYSIS_REPORT.md` — Unity IL2CPP 全流程逆向报告（引擎指纹、工具链命令、资产导出、变现 SDK 版图）。

- `E:\download\sudoku-re\assets-export\` — 已导出的 663 个官方资产（可直接复用为 UI 素材）。

## 代码执行层与保护层分流

引擎识别与代码/壳身份分别记录：Unity 可能是 Mono 或 IL2CPP；Java/Kotlin 壳、动态 DEX 与原生 loader 不决定本体引擎。metadata 路径还应检查 `Data/Managed/Metadata/`。静态指纹不足时读 [原生代码取证](../../references/native-code-evidence.md)，以真实组件/loader/consumer 补证，不能仅凭字符串判引擎。
