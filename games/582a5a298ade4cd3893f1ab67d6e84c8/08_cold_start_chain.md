# Subway Surfers Bali（88788）冷启动全技术链

## 结论与边界

本轮只分析用户授权上传的同一 H5 原包，不重建、不换皮、不发布。结论分为 **静态确认**、**静态推断**、**未实测**；静态确认不等于浏览器、AHA 宿主或真机通过。

关键结论：

1. 外壳是否等待广告脚本取决于 `window.a_bridge`：无桥先启动 iframe；有桥等待外壳 `load`。两者均不显式等待 preroll 完成回调再设置 iframe。
2. boot 等待 Poki `init()` settle，随后同时插入两个动态 script；真正入口顺序由 Webpack chunk 0 栅栏保障，而非 append 顺序。
3. 当前默认 `progressive-discrete/high`。标题前加载 idle/basic 等资源，标题后继续 full；音频注册并不等待解码完成。点击开始还需等待所选角色 basic 资源。
4. 当前 `CentralDispatch.useWorkers=false`。构造时创建 Worker pool 不证明当前 GB/图片任务在线程池执行。
5. `extraLoadAttempts=5` 只是配置值：当前 ResourcePlugin 不转发这两个重试选项，低层 URL Promise 缓存吞异常且不清理失败 Promise。不能写成“自动重试五次”。
6. GB 解码器是自定义 Float32 头部、UTF-16 JSON 元数据和分段 typed buffer 容器；压缩数组内部 inflate，再量化还原。没有文件 magic 实测，不能判定所有 .gb 的真实容器或压缩比例。
7. 图片支持加载期主动 GL bind 上传，但 init 会把未设置的 uploadTexturesOnLoad 覆盖为 false，不能只看 constructor 默认 true。shader 可先在测试 context 编译提取反射数据，再在实际 renderer context 编译。不能统一归因到首帧。
8. `gameLoadingFinished`、`gameplayStart`、DOM splash、标题打开、RUNNING 和真实可控动作是不同终点。本轮没有测到实际帧呈现或输入响应。

## 1. 输入、身份、定位口径

原 ZIP：`ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`。

| 项目 | 证据/结果 |
|---|---|
| 根目录 | `www.volcanoh5game.com/Subway_Surfers_Bali/` |
| ZIP 字节 | 用户提供 25,858,646；本轮未另读原 ZIP bytes 校验 |
| ZIP MD5 | 用户提供 `b33954542af328fcd66a9c2276a99488`；未独立复算 |
| ZIP SHA256 | archive 工具核实 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2` |
| entries/解压字节 | archive 工具：185 / 38,223,750；包括目录项口径，不当作185个资源 |
| GB 条目 | archive 搜索 `.gb` 返回47个匹配；没有全量解码 |
| 引擎 | `dependencies.bundle.js` 导出 VERSION，`Qi="5.3.10"`；PixiJS 5.3.10 + 包内 Odie/3D 扩展，非依据标题推断 |
| 源码边界 | JS minified/混淆 Webpack 构建，可研究但不是原始可开发工程；不恢复 source map/编辑器工程 |

主要输入哈希：
- index.js：`2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35`。
- dependencies.bundle.js：`4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4`。
- index.html：`39e788a059e2cad6ede182ebabbdef770aa47c39f7c5d2cb94c21a3a963d477e`。
- game.html：`11db21f1717f55be34b65a298031bdcaf70e85df8025da4bd75a80df8097aea0`。
- boot.js：`3b4f7afca494cd2cabe4a608055e3a1e814e23b20c95b641cabf5c309f9d9b3e`。
- Poki core：`173829b2b5cdca5da416389bee476a860249f9c4ff2772baa5ec56fe2fde170d`。

定位约定：下文 D 表示原 `js/dependencies.bundle.js`，F 表示派生 `evidence/index.folded.txt`。所有 offset 是 **从0开始的 JavaScript UTF-16 字符位置**，不是文件字节位置。入口 HTML/boot 使用提取后行号。`owners.json`、`final-probe.json` 与 `targeted-locations.json` 给出精确切片位置；可按 symbol/term 回查。index 静态解码复写字符串表轮转公式，220次轮转匹配，替换21279处；folded 采用简单字符串拼接折叠，不是 AST，别名遮蔽/文本折叠存在误判风险，不得执行派生文本代替原版。`string-map.json` 保留原始调用位置到字符串值的映射，未提供 folded 到原始完整映射。D 的关键 GB/低层 loader 又通过 archive 原文复核。

## 2. ZIP、HTTP 与宿主层

ZIP central-directory 清单可证明文件大小、compressed_size、SHA256 与目录结构，但不能证明 AHA 如何下载、断点续传、校验、缓存、解包、启动 WebView。本轮没有宿主 APK、gameInfo 元数据、设备日志、代理/HAR 或缓存目录。

应拆开测量：宿主 ZIP 下载（含连接/HTTP 编码）→ 校验 → 解包到本地 → WebView 进程/renderer 初始化 → entry URL 导航 → 浏览器各资源请求/解码 → GL 与输入。**25.86MB ZIP 不是 H5 的 HTTP 首包，也不是首屏必需资源和实际 transferSize。** ZIP 内压缩、HTTP Content-Encoding、GB 内数组压缩、WebP/Ogg 编码是独立层；本轮没有 ZIP compression method/CRC 结果，不能把每项 compressed_size 直接命名成某一种算法。

仅能从网页看出相对 URL：外壳 `game.html`；boot `./js/...`；GB `et()` 以 iframe 所在目录拼绝对 URL（D≈639000）；manifest `bundlesPath`。宿主最终是 file://、content://、本地 HTTP、自定义 scheme 或远端 https，是否拦截路径和 query，均未知。原包域名目录不是当前 URL 映射证据。

冷暖需要分层：宿主 ZIP 缓存、已解包目录、WebView 进程存活、浏览器 HTTP memory/disk、SW/CacheStorage、页面 JS Promise/对象、已解码图片/音频、GPU context/驱动 shader cache、localStorage 用户存档。不能只刷新一次就称“全冷”。

## 3. 外壳、iframe、广告和 Poki

### 外壳分支（静态确认）

`reference-inputs/index.html:118–122`：无 a_bridge 时同步设置 iframe.src，然后遇到 parser-blocking 外链 `https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js`。iframe 请求已可开始；不能说无桥完全与广告互不干扰（浏览器网络/主线程共享、覆盖层未测）。

`index.html:204–210`：有桥时在外壳 `load` listener 内先设置 src 再 gameInit。外壳 load 可能受外链资源拖延；SDK 缺失导致 gameInit 的 h5sdk 调用 throw，但 src 已赋值。`125–151` 的 init→adConfig.onReady→preroll 与 iframe 启动没有完成回调栅栏。`153–201` message listener 在 init 调用后注册，未验 origin；next 500ms节流；reward 根据 breakStatus 回发结果。无桥 SDK 同步 throw 可阻止 listener 安装。本轮未运行广告/奖励/埋点。

### game 入口与 Poki stub

`game.html:5` 本地普通 Poki script；`:20` splash.png 是 CSS 占位；`:63–69` NOSW=true 与 GAME_CONFIG；`:75–76` loading→boot。title 是 `Subway Surfers Web`，lang=en；本轮保持原包，不修改其原有语言自适应。

Poki stub（`poki-sdk.js:1`）创建动态 core script、init 入队，仅 onload dequeue，无 onerror/timeout。默认 core v2.234.2 在 ZIP；tag=kids 立即拒绝队列 init，但所选 kids 文件不在包内；ab/pokiSDKVersion 可更改文件名。这是可覆盖分支，不是默认启动失败证据。

boot `14–38` 等 init.then/catch 后设置 adBlockerOn、gameLoadingStart、initApp。没有 boot 全局 timeout。同步 init throw、回调方法 throw 或 init pending 不受“成功失败都继续”的口号完全保障。

### 本包 core 不可当作上游 vanilla SDK

本包 core `178700–186000` 的 init 返回并缓存 initializingPromise；lazyLoadInit 使用 Promise.all(P)，reject后触发 adblocked。**当前上传文件中 Ge、Ne 等函数体为空，isBot 也被赋值为 `"1"===query || {}`（truthy object）**；非 debug 默认 y()/k() 可返回 undefined，isBot truthy 会跳过 Le("") 分支。这里存在删改/空实现的真实源码证据，但没有来源/作者/差分证明，不能编造修改历史或拿完整上游 SDK 的联网链替代。

core 的 GDPR/CCPA 条件分支含2秒 ready兜底，只覆盖对应 callback，不是包裹整个 init 的2秒超时。Promise 后续还会构造 playerSkin/IMA（`new Re`），具体是否成功或缺全局而 reject 未实测；boot 对异步拒绝会继续。core `gameLoadingFinished`（≈207255）只统计 performance resource/navigation transferSize 并 track；TAO/缓存、时间范围与 iframe 隔离等都会影响该值；它不是渲染确认，也不是宿主 ZIP 流量。

## 4. boot 动态脚本与 Webpack 栅栏

`boot.js:4–10,50–51` 动态插入 dependencies 与 index；未 async=false，不串 onload，无 onerror/timeout。不能凭插入顺序推导执行顺序。

D 开头 chunk 0 push；F bootstrap 的 `_0x50b4fd` 保存 chunk 状态，接收 chunk 标0，注册 modules，然后 `_0x9c4793` 检查 pending entry。F `main-entry.txt` 可见 pending `[0x131,0x0]`：entry 305 等 chunk0。dependencies 若先执行，既有 webpackJsonp 队列会 replay；index 若先执行，entry 等后到 chunk0。**栅栏只保障 entry 依赖已注册，不保障下载/编译失败能恢复。** 任一 script fetch/parse 失败缺 timeout/UI兜底。

F bootstrap 还包含域名 allowlist 检查和 console 方法替换（`bootstrap-code.txt`）：非允许域可能改 location，console 输出可能被抑制。自然验证应使用包内允许的 localhost，不能因“无 console error”就判无错误；需要浏览器 pageerror/requestfailed/网络证据。

## 5. 平台初始化与真实资源阶段

D Application 尾部 init 先 await Device.init，再串行插件 init，接入 Ticker，prepare/start。D `1146200–1158000`：Device.init 串行 WebP dataURI→AVIF dataURI createImageBitmap 能力探测，再 detect-gpu。dataURI fetch 不是外网；GPU vendor 可触发 `https://unpkg.com/detect-gpu@3.1.13/dist/benchmarks/<m|d>-<vendor>.json`。加载结果同一次 detection 内用 Promise 去重，reject catch 可走 FALLBACK；pending fetch 没有这里可见的 timeout，会卡住 await。Apple 检测分支还可进行测试 GL shader/buffer/draw/readPixels；“游戏资源还没加载”不等于尚未使用 GL。

F config≈447712：默认 progressive-discrete、cacheBust=true、useWebWorkers=false、loadExtraAttempts=5。GAME_CONFIG 覆盖后再应用 **iframe 自己** URL 的同名参数，布尔/数字转换。外壳 query 没有默认转发。用户存档可改变 selected character/tutorial/静音，冷 profile 与暖 profile 可走不同资源链。

默认阶段（F loader owner `_0x10a55a`，`title-final.txt` 后部及 `chain-snippets.json`）：

| 顺序 | 等待/行为 | 终点含义 |
|---|---|---|
| R1 | await preload,font | 占位/字体等进入 resource manager 完成口径 |
| R2 | await chunks-idle,game-idle,chunks-basic,game-basic,data,ui,selected-character-idle/basic,boards | 标题与基础运行所需组；不是所有角色/full |
| R3 | sound.loadGroup audio-idle/basic | 同步遍历注册，发起 preload；无音频完成栅栏 |
| R4 | language、createGame、hideLoadingMessage、nav.toTitleScreen、SDK.gameLoadingFinished | 逻辑标题/埋点，不是 compositor presented |
| R5 | 可选loadDelay，await chunks-full/game-full；注册audio-full；再可选delay、loadAllIdleCharacters | 后台/后续工作；末尾角色加载未 await |

其他 all/simple/progressive 为可配置反证，不当作本包默认。loading.js.setTotal 是 UI估值：默认 progressive-discrete 改为0（带6.4注释），其他3.6/14.5均不是网络测量。

manifest loader `_0x3079eb`（原 index char≈133641；派生查 symbol）：主题非1103-seoul读取 bundles/<theme>/manifest.json，fetch/json/合并 shortcut，catch空后可保留基础 manifest；已完成标志缓存，不等于并发初始化 Promise 栅栏。主题 patch 使用固定 `?h=sktwi23ecl4fkv8pp`，不是每次随机。ResourceManager `_canCacheBust` 是另一选项：若启用会拼 timestamp `?cache=`，不能混淆它与 F 的 config.cacheBust。

bundle logical fbx 对应真实 GB；wav key 对应 ogg/mp3；图像 high 可带 @2x，dispatcher 明确 replace @2x→--2x（保留 query）。候选缺失不等于当前必然请求缺失。无真实请求日志，未给完整 resolved URL/首屏字节和 critical-path耗时。

## 6. Promise 去重、错误与“重试”

D `502000–503500` low-level loader：先 normalize 相对路径，以 URL 为 key 的 u[t] 保存整个 load+parse Promise；h[t] 保存成功结果，Promise.all 并发聚合；后续同 key 复用，包括已拒绝 Promise。query 不同可形成另一 key，底层 HTTP缓存又是不同层。每项 catch 空，进度仍更新；失败可能返回缺失结果，错误稍后在 atlas/alias/scene 构建处表现出来。

D `1193900–1196100` ResourcePlugin.init 构造传递 renderer/basePath/manifest/version/canCacheBust/uploadTexturesOnLoad等，**未传 extraLoadAttempts/extraLoadAttemptsInterval**；load 直接 await manager.load。故当前配置不能证明重试。F loadGroups 最终 catch tearDown 报“network problems”，可能把解码、缺属性、shader等错误归成网络错误，或因下层吞错没在这儿捕获。没有无条件“所有错误都被捕获”的保证。

ResourceManager D≈645000：loaded/formated/uploaded flags 只在页面内保存。F loadCharacter 另用 characterLoadPromises 按组去重；成功后 delete 并更新loaded列表，无 finally，失败可残留。两层都与 HTTP cache、宿主缓存独立。恢复策略应先定位挂在哪层；本轮没有改动失败清理/重试逻辑。

## 7. GB fetch→inflate→量化→几何

D `697881–698900` dispatcher 本地 loadGB：fetch(url)→response.arrayBuffer→unpackGBObject；未检查 response.ok。HTTP错误页可进入解析器后报格式错，而非下载错误。

D `1472500–1476500` unpackGBObject/unpackGBMeta：
- 用 Float32Array 读取头部，第一值 s 为元数据 UTF-16 code unit 数，跳过第二值；元数据从byte8开始，UTF-16解码/回退String.fromCharCode，再JSON.parse。
- 元数据后4字节对齐；buffer记录读取 count/type（Float32数值头，不是整型magic）；type枚举 UINT16=0、FLOAT32=1、STRING=2、FLOAT32_COMPRESSED=3、UINT16_COMPRESSED=4。STRING仅列枚举，循环不支持该分支并抛错。
- 普通FLOAT32/UINT16建立原buffer视图；压缩段按字节长度取Uint8 slice，再 `unzipArray`（D≈739391）调用 inflate→Uint16Array。FLOAT32_COMPRESSED再 `unpackArray`（≈738000）。压缩对齐公式按原实现保留，离线解码不能自作简化。
- 量化头 Float32 length、range参数；每个分量还原 `q / 65535 * size + min` 到Float32Array。精度和退化range处理需以样本实测，不能宣称无损。
- buffer索引回填 positions/normals/weights/boneIndices/uvs/tangents、indices、morph targets、动画 times/values、bind/transform矩阵。不是仅“解gzip得到模型”。

D gbToOdieParser_SceneLibrary（`geometry-code.txt`）：_processPrimitive 为各属性建立 Pixi Buffer/addAttribute，indices→addIndex；补缺UV，处理骨骼/morph；getScene 创建节点、材质、骨骼、父子场景与动画。**CPU Buffer构造不等于 gl.bufferData**；GPU上传由 GeometrySystem bind/update的dirty/context路径决定，实际首次bufferData/绘制次数未测。

Worker反证：D constructor 按 hardwareConcurrency||4 建pool，但 F loader 将 useWorkers设为 `useWebWorkers && loadExtraAttempts===0`。默认本地任务；即使只开useWebWorkers且仍5也不走任务池。Worker队列pop为LIFO，Promise只resolve，无可见reject/error兜底；线程异常可能悬挂。fetch可并发不等于CPU inflate并行，createImageBitmap实现内部调度也不能据JS断言。

实测限制：工具两次拒绝 `.gb` 提取（reference-assets 与 reference-inputs 都不允许此类型），未成功写入任何GB样本、未跑其解码、未检查magic、未导出模型。列出的hoverboard为真实archive项（6344 bytes，compressed_size5120，SHA256 `888ac67ba6f2190f5f8ce0b1d7edafbbe09ec5d5d3e3f31ce50d45ae80c38983`），但不能由此编造其头部数据。README“gzip”只能作为待检假设，不能覆盖源码容器证据。

## 8. 图片、GL上传、shader 与首次呈现

D≈639646：JSON atlas解析→meta.image→await低层image→Spritesheet.parse callback。JSON响应完成、图片解码、atlas帧切分、纹理上传分别是不同阶段。

图片有createImageBitmap时：URL重写→fetch→blob→createImageBitmap→BaseTexture/Texture缓存；无该API时new Image.complete/onload resolve，但没有onerror reject，可永pending，失败key也因此无法自动重试。

D `resource-final.txt`：constructor 中 _uploadTexturesOnLoad=true，但 init 又用 `t.uploadTexturesOnLoad != null && t.uploadTexturesOnLoad` 覆盖；本包 ResourcePlugin 接收的该选项未设置，实际覆盖为 false。故默认路径不能认定会在资源完成前主动上传。反证分支：显式启用时注册Texture parser，等1个rAF再 texture.bind，可能关闭bitmap由preserve选项控制；每组结束又await bt()，通过system ticker每次最多20个baseTexture bind。首次实际GL上传也可能由已开始的渲染触发，必须逐纹理动态跟踪，不能单看constructor默认值。D TextureSystem≈398649按CONTEXT_UID建GLTexture，dirtyId update→resource.upload→texImage2D/texSubImage2D（≈316951）；group uploaded flag不能代替浏览器GL验证，更不等于整帧呈现。

D≈374249 Program constructor.extractData在testGL context compile/link取attribute/uniform再deleteProgram。实际 ShaderSystem.bind 复用 `glPrograms[renderer.CONTEXT_UID]` 或 generateShader再次compile/link（`final-probe.json` glPrograms条目）。失败helper读LINK_STATUS后可delete返回null，后续反射/绑定可能再报错。不能把全部shader编译归到第一draw，也不能保证所有material已预热。GPU context丢失/重新进入页面会改变缓存，驱动shader缓存不可从源码核实。

D StagePlugin≈1476500：update根据iOS delta/halfFPS条件调用renderer.render(stage)。requestAnimationFrame回调到达不证明该帧已composite/display；资源完成、canvas加入DOM、逻辑标题open均不足以证明玩家看见第一游戏帧。需要trace/截图/帧观测，未完成。

## 9. 音频解码与用户手势

F `_0x1b19e9`（`sound-wrapper.txt`）ready初始化就true；init异步被constructor调用但不await。loadGroup是同步注册匹配项；ensureRegister传src=[ogg,mp3]、preload=true、stream等并立刻registered=true，**ready/registered不是decode完成**。

D Howler≈1048782选择第一个支持codec的src；WebAudio load→decodeAudioData（≈1067196，Promise/callback兼容）→成功缓存AudioBuffer和loaded/loadQueue；失败发loaderror“Decoding audio data failed”。注册wrapper本身没有等待这些事件的启动栅栏。HTML5/stream与WebAudio的实际选择、Ogg支持、MP3缺候选后的行为需动态验证。

Howler _unlockAudio设置手势监听、恢复AudioContext并用静默源等解锁（owners/final-probe含定位）。已取回音频、已解码、ctx running、实际听到声音是不同口径；网络暖也不保证AudioBuffer暖，自动播放策略与用户手势可能推迟音频。没有真实解码耗时或听觉验收。

## 10. 标题→首次真实输入可玩

F Title `_0x52ede7`：onOpen注册document keydown；updateLoadingState查询game-basic loaded才显示btnPlay、开启tapArea.interactive；tapArea pointerdown或非repeat Space→startGame。startGame还检查prizeScreen/buyBoards/settings/screenBlocker，之后nav.toGame。

F nav.toGame（owners.json term=toGame）resetUi/showLoading→await loadSelectedFullCharacter（实际角色basic组）→hideLoading→非firstRun可await commercialBreak→判断game-basic/loading→runGame；因此“标题可点击”不代表跑酷立刻可控，角色存档也影响等待。firstRun初始化及各覆盖分支须动态复核。

F runWithIntro先gameplayStart/roundStart，再场景准备、await frame helper、播放intro/排tutorial/chunks；runFromIntro才触发onRun并置RUNNING。**gameplayStart不等于RUNNING。** keyboard owner `_0x618007` 使用window keydown/up、忽略repeat/disabled，广告break时关闭/恢复enabled；boot的preventDefault不是这个owner。真实角色控制/触摸方向输入的最终action门控尚未完全追到，列入未知项，不能写成已实际左右/跳/滚通过。

本轮运行终点应分：占位可见→真实标题帧→开始输入被接收→角色必要资源完成→intro结束/RUNNING→真实方向/跳/滚事件改变角色并出现在后续画面→音频可听。当前只有静态逻辑链，没有任一浏览器终点的计时或截图。

## 11. 本轮验证与下一步实验

恢复attempt=2重新执行了静态定位与浏览器能力探测脚本（Node v22.23.3）。`runtime-probe.json`：import playwright返回ERR_MODULE_NOT_FOUND；没有启动Chromium。本阶段是prototype范围的逆向分析，prepare_web_runtime仅开放代码/测试阶段，本轮没有越阶段安装，也没有把工具缺失伪装成自然验证失败。没有运行账号、支付或广告。

本轮会以 `scripts/validate-analysis.mjs` 重新执行全部分析脚本、核对输入SHA256、关键静态断言、报告/JSON/CSV与归档一致性，结果见 `evidence/analysis-validation.json`。这些验证只证明分析产物一致，不证明原游戏可运行。npm build/test/check 是游戏生产代码/测试阶段契约，本轮不创建游戏工程或package.json伪造通过，未执行该三条命令。

后续自然验证矩阵（计划，不当作已执行）：fresh browser profile+无既有SW/HTTPcache，localhost原包完整目录；桌面/手机视口；外壳无桥与真实宿主有桥分别跑；记录network/pageerror/requestfailed/控制台、首标题截图、自然点击与方向/跳/滚、点击后角色资源请求；同profile reload、同进程重开、全新进程分别复测暖缓存。冷暖不清存档时保留selected角色；清存档另列条件。模型magic和离线解码需先获得允许读取的真实二进制渠道。宿主下载/解包/WebView部分需APK/元数据/设备日志，不借本地网页替代。

详细缺口见 [unknowns-ledger.md](unknowns-ledger.md)，机器依赖表见 [cold_start_dependencies.json](cold_start_dependencies.json) / [CSV](cold_start_dependencies.csv)，所有本轮证据按目录打包供本地复核。
