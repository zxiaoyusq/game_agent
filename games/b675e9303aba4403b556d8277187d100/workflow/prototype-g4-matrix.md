# G4 38 项适用性审计（v171 当前源码）

以 `handoff/roadmap-10.8.md` 的 38 项顺序复核。开发＝运营代码阶段在美术准入后增量接入；复用＝以现有功能为准、只补缺/对接；延后＝不进运营合入。A1–A6 对应 [触发与奖励合同](prototype-ops-contract.md)。这里的 G4 指 Harvest 运营候选，不是采集 Skill 的 G4 门禁。下表依据为源码静查，验收动作不是已运行结论。

|#|候选|决定|当前实现、范围与验证入口|
|--:|---|---|---|
|1|daily-gift|复用 A5|`HarvestG4.dailyGift` 同一事务保存总章/天数/最后日，默认 +1，`harvest-g4-ui` 礼物入口/面板保留；新增可领、成功消息，不叠奖。|
|2|streak-checkin|复用 A5|`dailyGift` 的 `lastDay === today-1` 条件已计算连续签到，不建签到图标和账本；复测间断、回拨。|
|3|return-gift|复用 A5|长期回归自然看到同一日礼；G4 只证明上次领取，不能证明缺席。无二次礼包、无假回流资格。|
|4|theme-collection|开发 A3|`GameManager.crops/seed_inventory`、原车库 4 皮肤及 v171 作物图可复用；增加 11 槽图鉴与车库进度，非新皮肤/新商店。|
|5|session-reward|开发 A4|`CarMovement`/`Controls` 提供实际位移/输入，`AdsManager` 提供广告锁；新增有效前台时间，非启动或停留时长。|
|6|onboarding-missions|开发 A6|真实首割/第一次完整售卖/首播/首升级里程碑，同任务入口；回放说明不重复生产事件。|
|7|random-missions|开发 A1|旧固定 300/1 由 `sample` 推断；将计数改挂真实事件，用本地日号确定模板、仅一槽；免费甘蔗/基础驾驶路线实证后才启用模板，不抽皮肤或广告。|
|8|character-equipment|复用 A3|`UpgradeScreen.handleUpgrade`、`updateSkin`；三升级档、四皮肤已存在，不造角色/装备/额外解锁条款。|
|9|achievements|开发 A3|`Harvest.harvestCell`、`Trunk.removeCargo`、`PlantScreen.onPlantClick` 映射永久计数；非现金徽章。|
|10|feature-unlock|复用 A3/A6|原种子采购与皮肤解锁保持；新周目标只有真实首售前后两态，不锁核心或其他新增面板。|
|11|guided-onboarding|开发 A6|`Arrow.showToBarn` 已有；`showToUpgrades` 当前为空，不重开强制箭头；加可跳过且可重读的短提示。|
|12|idle-assist|复用 A6|复用现有位置提示与满仓箭头；只在手动打开新手页给帮助，不加挂机、自动导航、阻塞提示。|
|13|state-feedback|开发 A5|满仓、卖出、播种、升级现有 PlayCanvas 视觉音效保留；新增仅里程碑/达标/到账播报，去重及让位。|
|14|settings-help|复用 A6|沿用 `MuteButton`、`ChangeCamera`、日礼语言和原返回；帮助放农事，不新建设置入口。|
|15|analytics|暂缓外发|外层 SDK 有历史 `athenaSend` 调用，未授权新增采集/上报；A1–A6 共用的内部事件仅用于业务和本地验证。|
|16|host-adapter|复用|外层首驾门、`isGameMessage`、`configureAds`、`harvest-host-locale` 保持，不增加桥方法；区分 mock 与真实。|
|17|market-localization|复用并扩展|`HarvestG4I18n`、扩展字典、宿主语言及英文回退照用；新 DOM 文案/ARIA 覆盖 14 语含阿语/乌尔都语。|
|18|runtime-budget|延后至运营合入后|保留历史基线及拟复验协议；本次不重跑、不改包体或性能。|
|19|release-cycle|复用流程|记录构建哈希和回滚；性能专项结束后仅监督席用独立 `game_release` MCP 核对 AHA 测试版与可读链接，不提前最终 QA。|
|20|online-gift|暂缓|无正式资格合同；`navigator.onLine` 不是资格，日礼保持本地。|
|21|online-time|暂缓|无可信在线时钟；A4 只标本地有效游戏时间，不叫在线奖励。|
|22|daily-challenge|开发 A1/A5|与 #7 同一单槽、同一代币奖励，实际卸空且已售 ≥200 才纳入合格售载，不等于满仓。任务仅消费已确认主线事件。|
|23|weekly-race|开发 A2 本地版|用周目标，奖励沿用农事代币；无伪排名、无对手、无地区榜。真人排名部分暂缓，依赖排行榜/身份合同。|
|24|seasonal-event|暂缓|无档期、市场素材及独立目标；先交自然周期，不复制周目标。|
|25|history-challenge|暂缓玩法|无独立可重放配置或存档隔离；跨期待领保留不等于历史重玩。|
|26|level-progression|复用|`GameManager.spawnLevel` / `advanceLevel` 和 `PlotField.onComplete` 不同；自然路径待确证，里程碑不冒充通关。|
|27|dynamic-visuals|暂缓|保留现有作物生长、残渣与轮尘；不加场景主题，需性能和美术另验。|
|28|rewarded-supply|复用保护|原生种植等待、现金升级和现有视频入口保留；不加广告位，不把离线奖励绑定视频。|
|29|reward-multiplier|暂缓|保留现有销售/升级经济，无授权新倍增或供应商回执；代币激活只作用于特定新苗的成长速度。|
|30|interstitial-policy|复用保护|外层首次驾驶保护及 `Trunk.removeCargo` 售完触发、`requestSaleAd` 不改；假桥验取消/拒绝等分支，真投放未验。|
|31|banner-refresh|复用保护|外层 50px 现有布局、按下不重排、全屏隐藏及超时回退不变；禁引入新刷新或分档策略。|
|32|ad-preload|复用保护|`startAdsAfterDriving` 同时要求 provider/SDK/首驾，仅一次；不改预载时机和调用次数。|
|33|level-chest|暂缓|没有已证自然通关宝箱事务；里程碑不另设宝箱叠奖。|
|34|win-streak|暂缓|无自然胜败判据，签到不是连胜。|
|35|dynamic-avatar|暂缓|无角色头像 owner；车皮肤不当账号头像。|
|36|first-touch-timer|暂缓|无倒计时关卡；首驾广告门保持与有效游戏计时解耦。|
|37|stars-evaluation|暂缓|种子星是稀有度，非技术评定；不借用。|
|38|rewarded-revive|暂缓|无死亡/重生状态和失败快照；不添加。|

合计：开发 9 项、复用 15 项、延后 14 项；同一功能可覆盖多条候选，不因条目数重复建入口或领奖槽。账号、联机同步、真实地区榜、支付及外部权益均缺正式授权/合同，不做模拟成功或线上变更。缺条件不阻塞本地活动。
