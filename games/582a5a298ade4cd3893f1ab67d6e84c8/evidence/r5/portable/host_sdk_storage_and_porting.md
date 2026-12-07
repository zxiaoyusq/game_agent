# R5｜宿主、SDK、存档与增量维护

## 1. 范围、身份和证据规则
只分析同一授权Subway Surfers Bali 88788原包，承接R1–R4；不改原包、不制作游戏、不发布。目标为传音AHA，尼日利亚第一优先、巴基斯坦/印度第二优先，是用户本次明确输入，不是市场调研结论。只有2D AI生图：后续独立候选先验证合法新3D模型替换，失败回退合法现有几何/贴图/UI；本轮不购买、转换或集成模型。

参考 `ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`。本轮archive两页再次确认SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`、185条目、38,223,750展开字节；ZIP 25,858,646 B/MD5为用户来源值，未独立复算。原包不是可开发源码工程；Pixi 5.3.10/Odie依据R1–R3原文指纹，不套其他城市/APK。

定位：H=`reference-inputs/index.html`，B=`reference-inputs/js/boot.js`，P=`reference-inputs/poki-sdk-core-v2.234.2.js`，D=`reference-inputs/js/dependencies.bundle.js`为原文；S=`evidence/index.static-decoded.txt`为既有静态字符串替换，不是AST或可执行恢复。char为0基UTF16，byte为UTF8前缀；S偏移不能写成原包字节。`evidence/r5/slices.json`记录原文切片范围、哈希；分号换行非AST。原包HTML/Poki片段已本轮直接archive读取并哈希配对。所有接口事实为STATIC；潜在影响为静态风险；候选接口/修复/验收为PROPOSED，不是已经接入或复现。

## 2. 两层宿主，不是“Poki即AHA”
H:43–81是92% iframe+footer（52px），banner素材位50px，bannerTest=yes仅移除footer并改高度（107–114），不能当广告隔离。H:118–122无a_bridge立即设置game.html；204–211有bridge在window.load后设置iframe并gameInit。仅判断对象存在，没有bridge版本、身份、ready handshake证据。

H:122加载外部hippoobox adsdk_1.8.0.0.js，不在185条目中。H:124–151调用h5sdk.init，带旧业务ID4915795、GA/AdSense旧公开配置，callback中athenaSend(game_start)→adConfig preload→onReady→preroll。**这些是原包公开历史参数，不是目标AHA当前SDK授权或初始化契约。不得复制任何旧ID/域名配置进入候选产品。** 未取得远端脚本文本，init内部行为、同步/异步错误、实际广告策略未知；H没有缺h5sdk catch或onerror。

内页game.html:5加载本地Poki stub；63–69 NOSW=true、pokiSdkDebug=false、leaderboard=mockup、quality=high、bundlesPath=bundles/。B:14–38 Poki.init成功/拒绝都继续initApp，设置adBlockerOn并gameLoadingStart；缺SDK直接继续。**Promise永不终结与reject不同**，无超时。B:50–51动态插入dependencies/index，script.onerror未见；不是串行显式等待。

Poki stub原文第1行用window.pokiSDKVersion或ab或v2.234.2选择本地core/kids脚本，onload才dequeue；缺onerror。包内有默认core而无kids变体，不能笼统称所有URL变体离线完整。stub构造器的rewardedBreak=false并未在初始window.PokiSDK对象中导出，不能据此证明加载前奖励调用总会安全false。

## 3. 正常接口与广告语义
机器表 `host_interface_inventory.json/csv` 17条。以下关键新增定位：

- H:152–165，字符串next→h5sdk.adBreak(type=next)，500ms重开gate；无完成回传，500ms不是平台保证频控。S词法查找未闭合next发送owner，不能把接收存在当实际发送。
- H:166–189，reward→reward广告，beforeReward(showAdFn)立即调用；adBreakDone info.breakStatus viewed/dismissed/其他→rewardSuccess/rewardDismissed/rewardFailed。adViewed/adDismissed只日志，非发奖提交。
- P char209980–212550（`poki-reward.txt:16–56`）：原奖励onFinish读取rewardAllowed的实现被注释；实际先覆盖全局window.rewardResult，发parent reward。父页结果回来后rewardResult(flag) **仍调用Poki SDK.requestAd**，直到其onFinish才resolve(flag)，flag并非来自该内部请求rewardAllowed。这是双阶段正常业务链，不能把父页viewed当最终到账，也不能预测确实弹两次广告。
- P末尾215700–216066（poki-result.txt）：success=true、dismissed=false、failed先英文提示再false；没有resolver存在校验、requestId、epoch、来源关联。H结果发送未显式targetOrigin；浏览器版本及嵌入origin影响交付，未运行确认。
- S char482000–486250（sdk-wrapper.txt:28–48），wrapper onBreakStart先dispatch，resolved then才onBreakComplete；无catch/finally。奖励customEvent(start/complete,type)在非adBlocker路径，complete对false同样发送。缺SDK时commercial/rewarded方法在判空前读_skipVideo，不能称所有缺SDK路径均安全fallback。fallback thenable同步调用，不等于原生Promise；debug绕广告值只是原文事实，本轮不调用。

输入恢复owner见button-break、keyboard-break：breakStart阻止按钮/键盘，complete解除。SaveMe S369424/R3 revive-ui:15–18关闭面板、静音，then恢复音量，true复活5秒、false结算；没有catch。免费商店S199608、doubleUp S234235、freeStuff S388769新增词法定位见business-callers。正常奖励到账由User/Shop提交，不由广告统计owner决定。

## 4. 生命周期和事件归属
S503300–510000/game-lifecycle.txt：onBlur只在RUNNING pause；onFocus清blurred，不自动resume。pause/idle/gameover发送gameplayStop；run、intro、resume、revive发送gameplayStart；game roundStart/roundEnd是另一路parent custom message。P208338后有playId/stopId计数，所以start数不是独立完整局数、stop也不是失败数。intro事件早于真实RUNNING、resume可重复start，独立候选必须以runId区分局和片段。

D1487000–1489100的VisibilityPlugin在hidden发false、visible发true。Game构造已闭合订阅app.visibility.onVisibilityChange（game-lifecycle.txt:5），其handler仅参数truthy且RUNNING才pause（:8–9）。这形成可见时暂停的静态方向候选，仍须核对App注册和自然事件，不能宣称后台隐藏正确暂停。D1241800切片属于Firebase持久连接可见性监视，不是Game暂停owner；不得把库中visibility字符串当游戏后台恢复已接线。长局/后台/广告重叠按独立pause reasons设计（建议）而非每个回调强制resume。

User.score S442917/R3 user-final:43–46发送{command:reportScore,params:{points,resultType:0}}，H:191–199转reportGamePointsOrGameResult，不证明AHA收分或后台处理。P中sendHighscore空函数/getLeaderboard=[]，game.html mockup不是正式榜单。H athenaSend仅确认旧外壳game_start字符串；Poki内部tracking与游戏customEvent是不同owner，不自动变成目标AHA事件。详见运营事件计划。

## 5. 存储、网络和离线
DeepStore、Awards、业务保存详见storage_lifecycle_contract.md。重要新增：P char125000–130000存档迁移helper（本轮archive直接读）创建同origin隐藏iframe监听storage，poki_lsexpire lifetime=180天（固定30天×6），过期删已登记key；若hostname不以poki-gdn.com结束且tt.gameId存在，创建远程`https://<gameId>.poki-gdn.com/poki-savegame-store.html`，每1秒批量store消息，首次枚举整个localStorage。发送即清变更/写pokiMigrated，无确认持久ACK证据。调用还受GetIsPokiIFrame/site_id条件，不能称默认AHA一定上传或云存档已恢复。

P trackSavegames字面约54561：cookieStore能力+gameId+随机采样，collectAndLog静态有t.poki.io/game-cookies POST，12e4 interval；这是SDK遥测候选，不是业务存档restore，也未采任何实际cookie/账户数据。`external_resource_index`仅静态URL线索，包含库/示例/动态模板，不是HAR。hippoobox脚本、Poki广告/遥测/存档iframe、detect-gpu unpkg benchmarks、Firebase库地址分别取证，不声称都发生网络请求。

NOSW=true且包内无sw.js；浏览器缓存≠完整离线保障。候选独立运行必须本地首包资源默认/lastKnownGood、SDK缺失不阻塞核心玩法、断网不发奖励成功、失败资源可重试且清理失败Promise。原默认加载progressive-discrete、角色选择及加载缓存风险承接R1/R2，不把构造quality low写成最终默认。没有授权SDK时只设计关闭外网的mock，不使用旧ID，不自行调用广告/支付/账户。

## 6. 增量维护路线与验收分层
1. 冻结R1–R4哈希与原资产；先获取合法可开发权利/正式目标AHA SDK、bridge文档、存档origin策略和广告终态协议。无此资料先mock设计而非声称接入。
2. 优先保留Pixi/Odie表现、输入、Stats/Physics/Lane唯一owner；新增HostAdapter/存储提交/配置快照门面应独立、可撤回。构建压缩文件缺source map/工程/测试，维护不宜在minified bundle大面积编辑。
3. 核心手感保真后再优化难度、成长、任务、角色板、经济/广告/活动。每次一组配置，基线对比；不得以降低障碍或跳过教程“通过”核心手感。
4. 合法新3D小试点验证geometry属性/索引、坐标尺度、骨架命名、动画clip/root、材质UV、碰撞、idle/basic/full组引用。R4 GB实际解码受限，不能承诺标准glTF可直接加载。失败回退合法现有几何/贴图/UI；原包授权解析不等于取得商业复用许可。
5. 首包测量分ZIP 25.86MB来源值、展开38.22MB已核、HTTP实际transfer、解码CPU/GPU、首帧/首操作，各自记录；不强迫把原包当<10MB新游戏发布。九个basic角色24,456,040B仅静态容器成本，未证明首屏同时解码。
6. 后续自然验收：桌面/手机浏览器启动标题→进入RUNNING→左右/跳/滚/滑板→暂停→自然失败→结算→重开，保留截图、console、资源状态及匿名网络分类。mock广告正常/取消/错误/timeout只在候选适配层；不运行账号支付/真实广告。
7. 正式AHA真机另验：2GB RAM的实际机型/SoC/GPU/WebView/分辨率、电池与网络条件记录；冷/暖缓存、离线、20–30分钟连续自然对局和多次重开、后台/音频/context loss。RSS/PSS、JS heap、GPU可得项、p50/p95 frame time、输入延迟与内存斜率，不用文件字节代替RAM。R2 chunk数组/池/anim.scenes只是静态保留候选，需要堆快照及retainer闭合。

当前工厂静态核验有真实Node证据；独立浏览器本轮Playwright导入ERR_MODULE_NOT_FOUND，Chromium未启动；AHA/2GB/网络/完整自然局均待验。没有增长、收益或真实市场偏好承诺。
