# R5｜商业化正确性：防御性维护与正常异常验收

本报告只给代码质量风险、模块、正常预期与防御验证标准，不提供攻击、绕过、作弊、漏洞利用或原版漏洞复现脚本。所有代码影响为STATIC_RISK，未确认运行缺陷。广告/支付/账号本轮均未调用；纯游戏虚拟货币购买不能写成真实支付系统。

## 1. 原版正常链与责任
Game/UI提出placement → SDK wrapper dispatch breakStart → Poki奖励请求parent → H5广告回调viewed/dismissed/其他 → Poki rewardResult(flag)内部requestAd完成 → wrapper then complete → UI业务处理 → User/Shop存档。证据R5 poki-reward:16–56、poki-result:5–17、sdk-wrapper:36–40；H index:166–189。

广告展示/终态owner在供应商和适配器；权益提交owner在业务/存储；音频和输入恢复分别有既有owner。不能用“complete”埋点、adViewed日志、Promise resolve(true)、面板关闭任一单项证明reward到账。正常取消应不领奖且回到可操作路径，不是一律弹失败；错误/无填充/超时要区分可重试程度。

## 2. 风险账（全部静态，未经故障验证）

| ID | 受影响模块/定位 | 代码质量事实及潜在影响 | 防御性改进 |
|---|---|---|---|
| Q01 | H index:152–189 | next固定500ms解除gate；reward无requestId/epoch，回调未见关联 | 序列化同placement请求；明确busy；当前epoch终态只一次；不复制500ms当频控 |
| Q02 | P poki-reward:34–56 | 单window.rewardResult可覆盖；父结果后内部请求；结果flag与内部rewardAllowed分离 | 正式SDK单一广告owner和明确结果schema，关联请求，消除未经契约确认的双阶段 |
| Q03 | P poki-result:5–17 | resolver无存在/来源/类型检查 | 验证预期source/origin及schema、active request；异常忽略并记录，非攻击测试 |
| Q04 | S sdk-wrapper:28–40 | 判空前读_skipVideo；then恢复无catch/finally；部分fallback同步 | 一律Promise契约，缺SDK标准unavailable，所有终态finally释放本owner token |
| Q05 | SaveMe/R3 revive-ui:15–18 | 关闭/静音后只then恢复，拒绝/挂起无消费者 | catch与timeout显式失败UI；manual/hidden/ad暂停归属；旧run不得revive新run |
| Q06 | doubleUp/freeStuff/freeStuffShop，S234235/388769/199608；R5 prize-screen及R3 user-final:92–99 | true后无durable receipt；FreeStuff普通分支直接加款，同时PrizeScreen无boxType自动openPrize→User再加，存在双owner静态候选，未运行复现 | 正常候选流程核对一份奖励账；run/offer唯一receipt，显示层不再次加款；库存/轮转/coins同提交 |
| Q07 | DeepStore/R3 store-full:22–33 | write无catch，getItem在parse try外；多key顺序save | 业务完整快照或事务日志；dirty持续反馈，读取失败单独处理 |
| Q08 | Shop/R3 economy:66–75 | 先扣款再handler/save，无回退；门禁不完整 | owner端价格有限非负、状态/等级/唯一引用校验；扣款权益原子提交 |
| Q09 | Awards/R3 award-owner:41–47/10报告97 | tier与延迟keys跨key/时点；collect owner缺ready检查 | ready/已领receipt owner校验；tier和奖励同时持久化，动画只表现 |
| Q10 | Hoverboard/R3报告107 | return库存变化保存另store | 同库存owner提交，关闭/重启正常恢复验收 |
| Q11 | Game/R5 lifecycle:47–52 | gameover先keys/save，稍后GAMEOVER；revive余额UI保护不等于owner幂等 | 结算/复活transactionId，状态前置保护；重复正常回调只一次 |
| Q12 | Mission/Awards/R3报告76–97 | completed→init新组→progressMission，onerun恢复/墙钟timer边界 | mission runId/cumulative分别定义；后台暂停timer，事件在提交后派发 |
| Q13 | P迁移char125000–130000 | store发送后清queue/标迁移，未见durable ACK | 新产品不复制全origin同步；正式ACK/冲突版本/白名单与失败保留 |
| Q14 | 游戏活动 | wordHunt存档字段，不证明调度owner或可信时间 | 独立activity revision/window/claim schema；离线默认和明确过期处理 |

无证据证明这些风险已被玩家触发，不能以此下收益损失、作弊率或平台处罚结论。

## 3. 候选统一终态合同
PROPOSED：idle→requested→showing→completed/cancelled/no_fill/error/timeout。是否有showing、completed实际含义须正式AHA SDK能力文档确认。一次request只允许一个terminal；不把所有供应商“关闭”映射为完成。completed且满足正式奖励授权才准备receipt；receipt durable commit后发reward_commit；广告完成与奖励存储失败可并存，不能记录已到账。

正常取消/无填充/error不扣虚拟currency；恢复按钮、音频、暂停一次。timeout是本地等待结束，不伪称供应商失败；迟到只审计，在旧run/已终结请求不重新奖励。重复SDK回调、重复正常UI tap、页面切换后回调仅在独立候选mock端口测试，不对原版发送构造消息或真实广告。

transaction prepared→validated→pending durable→committed或failed。若存档不可写，保持未确认状态且给Retry；不能先宣称成功再暗中扣回。已durable receipt重复请求返回相同确认结果，不二次发奖、不二次花币任务。用requestId/runId/offerRevision/receiptId作为不同身份，不让receipt关联可变UI索引。

## 4. 正常异常验收矩阵
机器版monetization_acceptance_matrix.json/csv共15项，**每项NOT_RUN_PLAN_ONLY**。

| 组 | 必须覆盖 | 判定标准 |
|---|---|---|
| M01/M02 | 正常存档、容量/权限/读取/写入异常 | durable快照准确，dirty和提示持续，成功才清错；重启一致 |
| M03/M04 | 正常商品/虚拟keys复活、校验及提交失败 | 余额权益任务receipt同一事务；失败不确认扣款 |
| M05/M06 | 广告完成、取消、无填充、error/reject | 完成一次授奖；其他零授奖；输入音频恢复有归属 |
| M07/M08 | 超时、迟到、重复、后台/返回 | terminal一次；旧epoch不影响新局；手动暂停保留 |
| M09/M10 | 免费库存、双倍、复活、Awards正常领取后关闭恢复 | 唯一receipt、轮转一致，tier奖励不因动画延迟分裂 |
| M11/M12 | 任务/限时/离线、旧档/坏档/回滚 | 组/id稳定，跨局口径正确，可信时钟未知关闭限时额外奖 |
| M13/M14/M15 | mock握手、资源缺失、事件正确性 | 无外部真实调用；核心加载非SDK等待；结果/到账/局数分离 |

独立候选单测记录合成输入和结果→构建浏览器自然流程→正式AHA沙箱/允许测试设备→2GB真机长局。正式生产广告/真实支付/账号不在本任务授权中；未经单独授权不得测试。付款能力未提供，计划仅包含虚拟经济及广告奖励可靠性。

## 5. 优先级与发布前门禁（仅方案）
P0：正式契约/缺SDK不阻塞、完整终态恢复、存档提示/事务、receipt、禁止旧ID。P1：任务/Awards计时与迁移、事件字典、配置引用/回滚。P2：保真后广告节奏/经济/活动实验。

零真实数据不承诺收益；频控不填未经验证“最佳秒数”。默认mock、realAds=false、payment=false、externalNetwork=false。每个placement需用户主动选择或正式平台许可时机，教程/正在跑酷不被广告任意打断；频控/每日上限通过地区试验与合同约束后确定。回滚只切候选版本，不修改授权原包或历史报告。
