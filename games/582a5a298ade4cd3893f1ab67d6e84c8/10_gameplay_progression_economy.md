# 10｜R3 核心玩法、成长、经济与配置增量取证

对象：Subway Surfers Bali / gameId **88788**。仅分析授权原包，不生产、修改、重建、换皮或发布游戏；不重复R2冷启动/内存章节，不推进生产阶段。

## 1. 输入、证据等级与定位约定

原参考：`ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`，包根 `www.volcanoh5game.com/Subway_Surfers_Bali/`。archive工具再次核实SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`、185条目、解压38,223,750 B。25,858,646 B与MD5 `b33954542af328fcd66a9c2276a99488`仍为用户提供，未独立复算。

- **D**：`reference-inputs/js/dependencies.bundle.js`，SHA256 `4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4`。char为UTF-16字符位置，非字节。
- **S**：`evidence/index.static-decoded.txt`，既有静态字符串替换派生，不是可开发源码或完整AST。原 `reference-inputs/js/index.js` SHA256 `2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35`。
- `evidence/r3/source-locations.json`给有规范头的切片逐行位置与原JS字节映射；S替换内部只映射原lookup调用起点。其余切片用头部char范围/生成脚本定位，不假造行号。分号换行不是AST，头尾可能截断；文件名不保证其内容owner。
- **STATIC**：原文机制/配置可复核；**DERIVED**：从原值计算的条件理论概率或机器审计；**UNKNOWN/BLOCKED**：未闭合或工具不允许。没有浏览器、AHA、广告、支付、存储故障或真机通过证据。

真实技术仍为PixiJS 5.3.10 + Odie/3D Web构建，不套Unity/IL2CPP或官方移动版数值。R2的59份纯字面量JSON与7非纯参数只读复用，没有重写旧提取表。

## 2. 核心循环与状态（只承接原版）

标题/IDLE(0) → intro → RUNNING(1)自动前进 → 三轨切换、跳、滚、滑板 → 距离/积分/金币/任务 → 绊倒/追捕、滑板保护或死亡 → 教程checkpoint回退，或GAMEOVER(3)复活/结算 → 重开。PAUSED(2)为暂停。无固定终点胜利；局内目标是存活与分数/距离，真死结束本局。布局仅静态承接主canvas/HUD、暂停、Save Me、任务/奖项/角色/滑板/商店面板；未验证实际呈现。

R3 `state_transition_index.json`为12项新增/细化业务状态，不是完整引擎状态机替代，也不是运行时间线。新游戏首版范围不适用；分析成功条件是owner、原值、路径、读写边界、未知与可下载归档均可核验。

## 3. R13/R14：路线选择、难度和随机生成

### 3.1 RouteBuilder的防重复覆盖

D char1022510 `RouteBuilder`；`route-owner.txt:2–13`。原值 `minDistanceBetweenRepeats=2700`；隧道二种共享`distance + .75*2700`即2025。`getSectionByLevel`先复制available，删除picked，却随后执行：

```js
Object.keys(e).length || this.addAvailableSections(this.levels[this.level]),
e = Object.assign({}, this.availableSections);
```

逗号右侧赋值无条件执行，因此传给`a.a.item(e)`的集合重新包含picked。**STATIC异常已确认；不把2700称为有效运行防重复保证，也不把它说成已测重复频率。** `sectionsMid`内5/10/20/30只在`addAvailableSection`作truthy准入，不是section抽样权重。

S `_0xa12f47` Random helper约char466850–468200，`random-owner.txt`：array按`floor(Math.random()*length)`选索引；object先`Object.keys`均匀选键再取value；pick同样均匀索引，没有seed/可达性/picked过滤。D入口import见`random-import.txt`；跨构建同名helper对应是静态补证，不声称完成Webpack全模块AST绑定。

### 3.2 难度和序列

D `StatsSystem` char1027930，`stats-owner.txt`：level=`floor(time/20)`；Route clamp0..3，对应easy/normal/hard/expert逐档加入；hard额外bonus_short、bonus_long、pogostick_start。headstart增加stats.time，故不等价纯现实秒计时。跨档跳变和真实序列仍待运行。

`route-owner.txt:13–27`：首次依据tutorial/full资源选择tutorial/default_start/basic_game；后续full-ready才用builder，未就绪用basic_game。section的start全部串联、mid只随机一项、end全部；debug route/chunk可覆盖；检测moving train `_speed>0`后插fallback。`progression_economy_config`的route-section行保留内嵌JSON Pointer及原chunk引用，不把section列表当独立可玩关卡。

### 3.3 树到实体

S `_0xf32eb8` Chunk char672500–679281，`tutorial-events.txt`实际是Chunk mount：Randomizer有children时仅选一个子树后return；RandomizeOffset读取left/mid/right，候选-20/0/20中均匀选；Mirror随机0/1。factory/实体生成先于其余children遍历。chunk长度来自`_blockCount * blockSize`。

`chunk-component-contract.json`收录553处目标组件树节点及JSON Pointer，**不是553个同时实体**；TutorialEvent/CheckpointTrigger字段出现不等于对应事件真实执行，消费者还有节点name匹配。未对全路做可达性、碰撞求解或概率频率测量。

### 3.4 教程与checkpoint

D `TutorialSystem` char1032874，`tutorial.txt`：show启用时锁滑板；run/pause/resume控制view。enterTrigger只在enabled且distanceDelta非负时提示arrow/msg，hoverboard事件unlock；exitTrigger("finished")写`User.tutorial=true`并save。Game idle S503882附近读取`!user.tutorial || config.tutorial`，debug可以覆盖存档教程完成值。

D Trigger char984621，`tutorial-trigger.txt`：name匹配`/Trigger_/`，type取name按`_`切分末段，tutorialTrigger=true、body60×30×1、trigger=true；Player转发enter/exit，见D1112454/1112727及`player-checkpoint.txt`。D Checkpoint约766xxx，`checkpoint-full.txt:13–17`：name匹配`/checkpoint_/`，Transform.position.x/z决定body位置，pool取实体，body2×20×2、deco=true。因此组件标签统计不替代name/factory匹配。

教程真死延迟1000ms调用`goBackToLastCheckPoint`；当前chunk checkpoint倒序扫描`body.z > playerz`，否则第0项，不是排序后nearest算法。rewindDuration600参与frameTime回退，并非600秒；结束reset/run见`rewind.txt`和`player-checkpoint.txt`。真实reset/pause/移动列车交叠与可达性未测。

复核：按上述源切片读方法，再由配置表的source/json_path回原树；自然测试T-ROUTE/T-TUTORIAL在验收矩阵，仅列步骤未执行。

## 4. R15：任务事件→单局/累计→持久化与奖项

### 4.1 任务事件与提交

D `MissionSystem` char1013981，`mission.txt:3–9`是主要owner。事件调用者机器证据 `event-callers.json`：

| 输入事件 | 实际顺序/边界 |
|---|---|
| Coin D527889 | stats.coins+=1后mission-pickup-coins增1；派生jetpack/air/magnet/pogo/onerun |
| Pickup D532704 | turnOn后powerup任务和onPickupPowerup；Key D532887独立 |
| Mystery pickup D536940 | draw并setPrizes，pickup任务；抽中coins还在draw阶段加mission-coins-mystery，不等于到账 |
| Jump D1102326 / Roll D1123007 | 跳派生ground>7的trains与onerun；滚派生CENTRAL lane与onerun |
| Bump/Dodge/Chaser | D1110668/1110732/1110806/1112590/1171354；get-caught在stats.time>10时增量改0 |
| Hoverboard | 开启D1088290加1，到期D1087142记nocrash，cancel D1090426返库存并减1 |
| Coins spent | User coins setter先派发旧值-新值的正差，再写currency，MissionSystem监听 |
| HUD headstart/scoreBooster | S603720/603861 setStat(1)；未把它等同库存操作必成功 |

`setStat(mission-score)`由Stats距离/分数链驱动；processScore在coins===0时更新nocoins，始终写onerun。任务progress=`min(data[id], params.amount)`；变化才写，完成时标completed、发onCompleteMission、可能先init下一组，再`User.progressMission(old id,n,set)`并save。无单项自动coins奖励代码证据；不要凭游戏常识补奖。

`reset`先合并onerun默认0，再`initMissionTracking`从当前mission.progress恢复。因此不能宣称单局任务跨重开一定归零。数据组初始化与任务存档写入顺序可能影响刷新，未自然验证。

S Data `_0x306838`约130000–136900：每3任务一组；按id恢复并clamp到amount；getMissionMultiplier计从头连续全完成组，getMissionSet=min(multiplier,last)。Stats.reset读取倍率，不保证组完成即刻改本局倍率。配置调试missionSet/missionProgress可覆盖存档。S User `_0x1fdad7` char445250按set/id更新或追加`{id,progress}`→save。原值位置 `/entries/18/data/...`，R3初始1164经济项包含任务/商品/奖项，最终表扩充了route/component/语言项；这些是本轮新增索引，不改R2历史表。

跳任务UI `mission-ui.txt` S320500–321950：1700(`0x6a4`)coins；余额足够扣款，直接标completed并User.progressMission，不经MissionSystem.onCompleteMission，因此不保证和自然完成奖励事件等价。

### 4.2 Awards阈值消费者

`reference-inputs/data/awards.json` SHA256 `fd42ea4e7100c3268ce57673b608268d208e020b6229feaa7f11c5e8f141f904`，12组×bronze/silver/gold/diamond，reward keys分别3/5/8/10；阈值不改，表内原JSON Pointer精确到`/<award-id>/<tier>/goal`与reward。

S `_0x170a70`映射12handler，`user-owner.txt`；基类 `_0xf604db`见`award-owner.txt:15–49`：末tier附Infinity/reward0，tier4完成；进度达当前goal即ready，ready/完成时不再累计；collect仅拒绝allTiersCompleted，**没有ready验证**。正常UI `award-button.txt` S256300–259200仅ratio===1显示领取，是UI门禁而非owner幂等保障。

关键handler：
- 单局金币 `_0x1c5914`在nav gameplayFinish且GAMEOVER且stats.coins **严格===goal**提交，不是>=。
- 总任务 `_0x2fa0eb`监听onCompleteMission累计；单局任务 `_0xe8ca1e`在start清累计、completion增、finish检查再清。
- 开盒 `_0x1a211b`监听PrizeScreen.onOpenPrize，只mystery/mini、不super。
- boards/characters/outfits读purchased数组length-1；board powerup复合id也进数组，不能称唯一板数量。
- powerup监听game.onPickupPowerup；no lanes/no coins/no jump按1000ms墙钟interval采样，教程完成才启动，各动作停计时，no jump还监听roll；sneakers每秒isOn增1/60，不能证明pause期间不计时。

领取先awardPlayer展示，再立即value=0/tier++存Awards；**2000ms后**直接`GameSettings.currencies.keys += reward; GameSettings.save()`。tier和keys跨store/跨时点，非事务；关页丢奖励、重复调用等是静态风险待测，未声称复现漏洞。

## 5. 购买、库存、解锁与付费复活

Shop `_0x14ca28` S137000–142900，`economy.txt:19–75`：canBuy只验证cost<=user[currency]，boost另counter<maxUpgrade；不检查available/locked/purchased/cost>=0。UI额外门禁不能当owner完全验证，具体全部商品门禁仍未知。

purchase可见async无await：canBuy→currency扣款→type handler→User.save→bool；无rollback。chars/outfits push id、purchased=true并解除outfit locked；boards push id或`boardId~powerupId`并解powerup锁，没有去重。普通消耗库存++；mysteryBox转领奖且记buy-mystery，不常驻box库存++。永久等级++，next cost=`levels[counter]?.cost || -1`；cost0会变-1是配置边界，满级还依赖counter<max。消耗maxUpgrade999，永久maxUpgrade=levels.length。

本包Tricky **3coins**，Yutani500，hoverboard300；这些是该ZIP值，不用官方移动版token逻辑覆盖。表内boards/characters/consumables/permanents分别回 `/entries/0/15/16/17/data/...`，Character.updateScene D1138463读取Data.getCharData、outfit features/texture；Hoverboard D1086214读取board features/powerups、user.boardPowers选择模型能力。id/feature/texture引用是联动合同，价格字段可独立审议而非本轮编辑。

滑板消耗D1091799 `spendHoverboard`减ShopSettings库存并shopSettings.save；`returnHoverboard`加同库存却调用gameSettings.save。**保存owner不匹配静态证据**；后续User.save是否补齐、立即关页是否丢返还仍待测。

付费复活S Game `_0x3c3093` char507521：cost=`2 ** paidRevivals`；构造/实际reset把free与paid清0。SaveMe UI `revive-ui.txt` char365400–370600：6秒退出；keys>=cost才revive(debug1否则3,true)，不足开notEnoughCurrency；free显示由freeRevivals<config.freeRevivals。

Game.revive倒计时递归至0才扣keys并clamp>=0、User.save，然后paidRevivals++；free仅free分支++，最终RUNNING/removeObstacles/reset控制并SDK start。**Game.revive本身无余额检查、无重复调用防护**；state!==RUNNING只影响player.reset而非整个return。计数是内存局内值，不是已证明的持久付款次数。广告debug走free1秒；rewardedBreak then true走free5秒，false退出，可见无catch；不调用真实广告/付费。

## 6. R16：chance最终消费者、概率与发奖时点

S `_0x5111cb` char578xxx，`data.txt:130–140`，import mini/module0xe8、normal/0xe9、super/0xea，原JSON `/entries/1/2/3/data`。先无条件抽normal，再mini/super另抽覆盖，因此非normal也额外消耗normal抽样（包括其amount抽样）；最终奖以目标表为准。

D Chance.weighted char776993，`weighted.txt:17–27`：长度需相同、NaN报错、sum只加正权重，sum0报错；random()*sum后逐项累计并选中，末正项fallback；未传remove=true，有放回。当前三表均正，因此每项条件理论概率 **chance / sum(chance)**：

| 表 | 项数 | 实际JS sum |
|---|---:|---:|
| mini | 13 | 100.02000000000001 |
| normal | 17 | 100.00999999999998 |
| super | 22 | 100.00999999999999 |

chance是相对权重，近100是舍入现象，不是严格百分比。机器表保留raw chance、归一化概率、计算条件；不是蒙特卡洛频率或原版实测频率。不编辑负权重，算法虽只将正数计sum，累计循环仍受负值影响。

amount为number原样使用；array调用`module0xbf.a(lo,hi+1,true)`。**未闭合模块0xbf最终绑定，不声称离散整数闭区间、不擅自floor或宣称浮点bug**。

发奖链闭合：pickup或Shop把draw结果放进PrizeScreen；`prize-screen-owner.txt:15–32` setup shift→OPENING，pointertap才openPrize；该方法先User.openMysteryBox，再安排动画、onOpenPrize.dispatch(boxType)、清currentPrize。User char445664，`user-final.txt:92–99`按coins/keys setter或hoverboard/headstart/scoreBooster库存加amount，未知type throw，最后save。因此draw阶段coins任务先增，点击开盒时才入账，动画完成不是实际入账时点。正常OPENING状态门禁不等于异常重入/存档失败补偿已验收。旧误候选`prize-delivery.txt`为角色UI，**不作为该结论证据**。

## 7. 存档边界与R17分类

User.save依序GameSettings、ShopSettings、CharacterSettings、BoardSettings。GameSettings初coins0/keys1、tutorial=false、missions[]；ShopSettings默认Jake和hoverboard已购，hoverboard库存3，其余消耗0、永久级0。coins setter先dispatch花币后写值，keys setter无花币信号，直接currencies改写绕过setter。

DeepStore `_0x5aaa08` S432000–436500，`store-full.txt`：许可localStorage→sessionStorage→cookie30天；无差异不写，有差异setItem→saved→onChange。write无catch，多个store非事务，load JSON错误吞掉并cleanSavedData补默认/类型/路径，不是完整非负/唯一性业务校验。Awards独立浅Store key "Awards"，progress `{tier:0,value:0}`，仅顶层过滤，不能套DeepStore全部清理行为。

7非纯JSON.parse已分类（`nonliteral-classification.json`与`nonliteral.txt`）：S107832 Cookie.load动态cookie，111693 Store.load动态storage，111980 Store.getData深拷贝，127347 manifest helper深拷贝，434733 DeepStore.load，436363 DeepStore.getData，457821 URL数组文本。**可静态关闭“七处是否七份遗失配置”问题：不是七份内嵌配置。** 动态坏档、URL错误、抛错补偿不因此通过。

## 8. 多语言及交接

11份真实lang JSON已逐字节提取，260键/份，无相对en缺键或多键；占位符不一致为es3/fr3/ph3/sw34/ur1，其他0。es/fr/ph同SHA，样例法语；不按文件后缀保证语种正确。详见`localization_contract.md`与`localization-mismatches.json`，共44条语言×键差异。

R3配置表**4664项**：1804经济/路线/目标组件行 + 2860语言键，source SHA、JSON Pointer、原值、读写owner、证据级、复核步骤/测试ID；不是4664独立可编辑游戏参数。边界与自然验收见`config_editable_boundaries.md`、`acceptance_matrix.md/json`。本轮没有修改任何游戏配置。

最终静态核验、差异与ZIP回读只以`evidence/r3/analysis-validation.json`、`release-verification.json`为准；未知见`10_unknowns-ledger.md`。npm build/test/check是生产代码/测试契约，本prototype纯分析不创建伪工程，未执行；自然运行BLOCKED，未启动Chromium。
