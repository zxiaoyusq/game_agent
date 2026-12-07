# R5｜存储生命周期与恢复契约

## 1. 原版事实（STATIC，不是故障复现）
来源 S=evidence/index.static-decoded.txt；原index SHA见R5身份/哈希清单。R5 storage.txt char432650–437300与R3 store-full.txt:19–55交叉：DeepStore _0x5aaa08构造根据Device许可选择localStorage→sessionStorage→cookie(key,30天)。Device quota探测见D平台库，许可测试成功不保证将来容量足够。session只保证该会话，cookie容量/策略/实际保存成功未测；不能把fallback称无损长期存储。

DeepStore.save：key验证→getData→与saved差异比较，无变更不写→JSON.stringify→storage.setItem→saved新快照→onChange。**saved/onChange在真实写后更新**是原文正向证据；write没有catch。load中getItem在JSON parse try之前，读取权限异常不在parse catch内；parse错误吞掉后cleanSavedData/default，再assign和saved。cleanSavedData按默认路径/类型修复、数组补默认，非完整有限数/非负/唯一id/等级/引用校验，也不是显式schema版本迁移。浅Store/Awards不可套DeepStore所有规则。

R3 user-final.txt:3–22给实际key及保存次序：

| key/owner | 内容与正常保存边界 | 已知边界 |
|---|---|---|
| GameSettings _0x9cb8dd | currencies coins/keys、highscore、missions、tutorial、muted、adConsent、wordHunt、rewardedBreakPrize | 初coins0/keys1；User.save第1项 |
| ShopSettings _0x1edc3b | purchased characters/outfits/boards，consumables/permanents | 初Jake/hoverboard，hoverboard库存3；User.save第2项 |
| CharacterSettings _0xa6ffd0 | name jake/outfit0 | 第3项；资源引用另查 |
| BoardSettings _0x292565 | selected name/powerups | 第4项；不能把compound boardId~powerupId当唯一板数 |
| Awards（独立Store） | 每id tier/value | 与GameSettings keys不同key/时点，不在User.save四项事务中 |
| Poki SDK键 | pokiMigrated、poki_lsexpire等 | 条件性远程同步/过期，与业务key隔离缺口待审 |

coins setter先onCoinsSpent(old-new正差)后写currencies，keys setter直接写；某些直接currencies改写不发花币任务。多key顺序save不是原子提交：第n个setItem失败可能留下前n-1项，而内存各项已变。不能仅凭函数名save称“交易成功”。R3 progressMission按set/id更新并User.save；教程finished设置tutorial再save；openMysteryBox按type加coins/keys或库存后save；真实到账时点是打开调用而非动画。

## 2. 正常业务边界与风险
- Shop purchase（R3 economy:66–75）：余额与boost等级门禁→扣currency→权益handler→User.save→bool，无回退。UI available/locked不替代owner验证；字段错误或存储故障需正常异常验收，不生成异常利用路径。
- paid revive（R5 game-lifecycle:49–52）：倒计时结束扣2^paidRevivals，clamp keys≥0，User.save后增paid；free计数局内。余额UI门禁存在，但owner和跨回调状态要补防御检查。pending倒计时不宜解释为已扣款。
- Awards（R3 award-owner:41–47、10报告:97）：tier先存，展示reward，keys延迟2000ms另一key保存；关页/失败有跨key一致性风险，未实测丢奖。receipt应绑定awardId/tier，而不是按钮是否隐藏。
- Hoverboard库存 spend保存ShopSettings，而return保存GameSettings（R3原owner）。后续User.save可能补齐，但即时关页一致性未知；应同唯一库存owner写。
- FreeStuff S388769普通奖励分支同时调用PrizeScreen.open及直接加user[type]。本轮静态闭合PrizeScreen.setup无boxType自动进入openPrize，进而User.openMysteryBox按coins/keys再加并save（R5 prize-screen；R3 user-final:92–99）。存在两处加款owner，是正常流账目需优先核验的静态候选；未验证扩展open实际顺序和配置分支，未复现双发奖。候选修复应只留一次业务提交，PrizeScreen只表现已确认receipt。轮转与奖励同提交。doubleUp true加coins再save；UI隐藏不是durable领取凭证。

## 3. 原Poki跨origin候选
P原文125000–130000已直接archive读取。仅在site_id判为Poki iframe等条件下进入_e；同origin隐藏iframe监听storage并记录poki_lsexpire，lifetime=180天；非poki-gdn.com且gameId存在时远程savegame iframe，onload后1秒批量store变更，首次枚举localStorage并pokiMigrated=1。代码未见消息ACK后才清队列或标迁移。此为发送静态行为，不证明远端真正保存、读回、跨域授予权限或当前AHA行为。origin变化/分区存储、WebView清理、拒绝第三方存储都需要正式环境验证，不尝试跨域越权。

## 4. 独立候选契约（PROPOSED，未实现）
使用独立产品/环境命名空间，不迁入SDK/其他origin键。持久单快照包含saveSchemaVersion、revision、configVersion、账户无关本地进度、稳定id库存/任务、receipts和pendingOperations。对每种业务先完整验证有限整数、非负货币、升级界、唯一id、合法引用，再准备不可变nextSnapshot。

一次业务提交单位包含扣款+权益+任务影响+receipt。先验证、准备、durable写，再发布UI/onChange/reward_commit；写失败不显示确认到账，保留旧确认快照和dirty/pending，并持续显示英文“Progress could not be saved. Retry.”。真正写成功才清错。若浏览器持久化策略不满足事务需求，使用可用的事务性存储或日志/恢复协议；备份和单key并不能保证设备级断电durability，需要明确产品承诺。SDK方若有存档能力，必须正式确认ACK、冲突/修订号/离线合并，不凭postMessage自行假定云成功。

奖励receipt绑定requestId+placement+offer/run/tier身份，提交唯一。迟到/重复回调只能补审计、不再发奖；同一pending在存档失败后只允许恢复原提交，不再次请求广告来代替失落结果。局已结束的revive不跨run；通用奖励能否后续补发须产品和正式SDK契约确定。

## 5. 后台、加载和迁移
pause reason区分manual/host_hidden/ad/loading；只释放自己持有的token。focus不自动清手动暂停。会话结束保存是补充而非唯一提交点；不能依赖beforeunload/pagehide一定运行。每次正常交易稳定边界持久化，重复save仅差异写。恢复后清未确认的动作输入/倒计时，不能从DOM/动画残留恢复支付或奖励资格。

迁移前保留旧原字节快照与schema，按稳定角色/任务/award id映射，不能按数组顺序。完成迁移及验证之后才切active版本；坏档保留诊断但不存个人原文，安全默认+可见告知；未知未来版本禁止覆盖。配置回滚不自动降级已升级存档，提供兼容读层或显式向前修复。旧角色/板移除须保留持有记录或合法映射，并使默认资产可达。

限时活动目前只见wordHunt字段/访问器，没有闭合活动调度、可信服务器时钟或正式奖励生命周期；不得把字段存在写成每日活动正常运行。候选activityId/revision/UTC start/end/claim receipts要显式验证，离线使用默认普通玩法，可信时间未知不开放新限时额外奖励。

## 6. 防御验证标准
见monetization_acceptance_matrix M01–M12：正常写入/读取、quota与权限拒绝、parse失败、跨store中途写失败、任务重开、奖励保存后重启、动画前关闭、旧schema迁移与配置回滚。仅设计隔离候选存储端口的合成故障，**本轮未执行模拟测试、未改原包、未生成原版漏洞复现脚本**。验收须逐项记录confirmed snapshot、dirty、receipt、UI提示、事件顺序和重启结果；正式AHA进程杀死/存储分区/低容量需真机补验。
