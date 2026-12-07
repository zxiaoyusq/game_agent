# R3｜配置与业务边界验收矩阵

静态统一核验见evidence/r3/analysis-validation.json；以下自然测试全部BLOCKED_NOT_RUN，不是测试通过或已复现漏洞。源文件位置和原值还可由配置表逐行回查。运行环境需授权且隔离账号/存储；不执行真实广告、支付或宿主操作。

## T-ROUTE · R13/R14

- owner：RouteBuilder/Stats/RouteSystem/Chunk.mount
- 证据：evidence/r3/route-owner.txt；evidence/r3/stats-owner.txt；evidence/r3/random-owner.txt；evidence/r3/tutorial-events.txt
- 原值/合同：2700/2025；time/20，level clamp0..3；sectionsMid truthy
- 复现：隔离原版，记录可用section/picked和抽样序列；time档前后/headstart/资源未就绪/调试覆盖各采样；统计重复、单子树和偏移镜像实际实例
- 验收：当前STATIC覆盖异常为预期观察，不设“绝不重复”通过；不能把树节点当活动实例或证明全路可达
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-TUTORIAL · R14

- owner：TutorialSystem/Trigger/Checkpoint/Player
- 证据：evidence/r3/tutorial.txt；evidence/r3/tutorial-trigger.txt；evidence/r3/checkpoint-full.txt；evidence/r3/player-checkpoint.txt；evidence/r3/rewind.txt
- 原值/合同：Trigger_末段type；checkpoint_；1000ms延迟；rewindDuration600
- 复现：新档/已完成档/debug教程；逐触发提示、滑板解锁、finished保存；教程死亡、pause交叠、回退checkpoint与重开
- 验收：按name和实际factory确认事件，不将TutorialEvent标签直接当消费者；600非600秒
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-MISSION · R15

- owner：MissionSystem/Data/User
- 证据：evidence/r3/mission.txt；evidence/r3/mission-persist.txt；evidence/r3/event-callers.json；evidence/r3/mission-ui.txt
- 原值/合同：每3组；min(data,amount)；get-caught time>10；skip1700coins
- 复现：拾币/道具/跳滚/花币；onerun跨重开和reload；三组边界记录init/保存/倍率刷新；1700余额等值/不足及skip对奖项影响
- 验收：自然完成一次onCompleteMission；skip直接progress不是同事件；不自动填金币奖
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-AWARD · R15

- owner：12handlers/_0xf604db/Awards/UI
- 证据：evidence/r3/award-owner.txt；evidence/r3/user-owner.txt；evidence/r3/award-button.txt
- 原值/合同：goal/reward JSON逐tier；keys3/5/8/10；延迟2000ms
- 复现：逐handler达阈值（单局coins=goal与goal+1）；ready停止累积；UI领取及异常重复调用；领取后立即关页/等待2秒/reload
- 验收：区分UI ratio门禁与collect只检查tier；tier和keys时点分开观测，非事务不得冒充通过
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-SHOP · R15

- owner：Shop/User/Data/Character/Hoverboard
- 证据：evidence/r3/economy.txt；evidence/r3/user-final.txt；evidence/r3/prize-nav-consumers.json
- 原值/合同：Tricky3coins/Yutani500/hoverboard300；max999或levels.length；next cost||-1
- 复现：余额不足/等值/重复已购/locked/满级/0和负成本研究副本；记录币→库存→解锁→save顺序；滑板开启/取消即reload
- 验收：测试UI和owner两层，不断言canBuy验证available/唯一性；返还save错store是否被后续save补齐独立记录
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-REVIVE · R15

- owner：SaveMe UI/Game.revive
- 证据：evidence/r3/revive-ui.txt；evidence/r3/game.txt；evidence/r3/game-final-reset.txt
- 原值/合同：keys cost=2**paidRevivals；倒数debug1或3；UI退出6秒
- 复现：隔离原版，key足够/不足/边界；倒数结束前后keys/counter；重复点击、reset/reload；广告仅获授权沙箱回调成功/失败/reject
- 验收：扣款在倒数结束，save后counter++，局reset清0；无真实广告/账号/支付操作
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-CHANCE · R16

- owner：_0x5111cb/Chance.weighted/PrizeScreen/User
- 证据：evidence/r3/data.txt；evidence/r3/weighted.txt；evidence/r3/prize-screen-owner.txt；evidence/r3/user-final.txt
- 原值/合同：13/17/22项；sum100.02/100.01/100.01；array helper(lo,hi+1,true)
- 复现：先静态核对权重与最终覆盖；允许工具环境中记录抽样、amount与PRNG消耗；draw/OPENING点击/动画/存档中断分开采样
- 验收：理论p=w/sum非频率；amount模块未闭合前不预设整数；开盒onOpenPrize只mini/normal触发Award
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-LOCALE · R3-L01

- owner：I18nPlugin/I18n/UI/config
- 证据：evidence/r3/translation.txt；evidence/r3/language-plugin.txt；evidence/r3/locale-config.txt；evidence/r3/localization-all.json；evidence/r3/localization-mismatches.json
- 原值/合同：11×260键；44占位符差异；es/fr/ph同SHA；default en
- 复现：zh-CN浏览器缺省en；逐已注册语言打开任务/成本/键提示/滑板帮助/奖项/商店/Save Me/PrizeScreen；未知语言/缺键/缺参；RTL和字体截图
- 验收：无en fallback；保留占位符原名；键审计PASS不等于语义/字体/自然显示PASS
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。

## T-STORE · R17/R15

- owner：DeepStore/浅Store/Cookie/User
- 证据：evidence/r3/store-full.txt；evidence/r3/store-awards.txt；evidence/r3/nonliteral.txt；evidence/r3/nonliteral-classification.json
- 原值/合同：local→session→cookie30天；Awards tier/value；7动态parse
- 复现：在隔离存储测试JSON坏串/类型/缺字段/负币/重复id；许可拒绝/配额满/多store中断/reload；URL数组错误
- 验收：七表达式分类可静态关闭；load清理非完整业务验证，write无catch和多store非事务须如实记录
- 状态：BLOCKED_NOT_RUN；需要自然操作控制台/状态/存储前后/截图；概率测量需样本/随机接口/次数；本轮未产生。
