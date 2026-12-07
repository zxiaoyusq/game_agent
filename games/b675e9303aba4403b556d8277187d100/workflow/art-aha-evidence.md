# AHA 静态证据与缺项 · 非宿主验收

仅核对冻结 `aha-game-integration/references/sources/aha-bridge-api.md`（上传版本的 AHA JS Bridge 原文）、`api-contract.md`、`workflow.md` 和本工程 `index.html`、`game/{sdk.js,core.js,harvest-host-locale.js,__game-scripts.js}`。未接外部生产、测试账号、发行或广告工具；没有任何实际调用或后台回执。用户提供的 Bali 监督席已核摘要只借流程，不是账号或服务合同；不去查其他会话和项目。

|能力 / 用于状态|文档与代码事实|必须补的授权测试证据 / 拦截|
|---|---|---|
|93047 与宿主版本/安装版本|官方原文 `/gameInfo/info`（6.1.42.0+）描述 `gameId/installZipUpdatedAt/newUpdatedAt`；`/api/headers` 是网关头与版本。工程语言桥只消费 `X-Language`，父壳的广告 SDK init ID 不是 catalog id/周赛 appId。|指定测试宿主（版本、容器、授权配置），核对 gameId=93047、业务环境、安装包版本与 SHA 的独立对账；未有凭据不调用。日志禁止记录设备标识或令牌。|
|网络/服务器资格，W14/G00–03/T01–03|`/listener/net`、`/listener/netSync` 文档仅网型信号。`/session/env` 曝光/暂停；`/auth/authCode` 只返回需后端兑换的 authCode，不等于本轮服务授权。广告、`navigator.onLine`、缓存、无关 HTTP 均不能触发资格。|正式资格查询/签发与失效、测试凭据/站点允许列表，身份绑定、环境/版本/时间窗、拒绝权限与重连实际验签回执。没有就留未开/不可用，不启动发奖。|
|榜分写与签收，W01–03/W06/W12/W15|`core.js:3151,3153` 的 getLeaderboard 空数组、sendHighscore 空实现；`sdk.js` 为 stub，甚至可 resolve `undefined`。原文 `/gameAbility/reportGamePointsOrGameResult` 为通用上报，状态例 0 与说明 1/2 冲突，既不是贡献签收，也没有读榜。`__game-scripts.js:113–119` 给真实卸空累计位置，现有销售广告门槛不等于周赛计分配置。|签发业务 sale receipt/唯一 ID、实际合同阈值及每日 cap、批量确认/拒绝/过期、挑战周归属、重连重复同回执、跨周及并发去重。前端只保存未确认，不显示本地排名，不能从现金差或模拟输入入分。|
|榜读/W02–05、地区与头像|`/business/basicInfo` 文档给昵称/头像字段，不是可公开排名授权；`X-Country` 也不等于地区榜规则或同意。PVP 房间不是异步周榜。|服务端榜首/邻近、个人项、已确认最佳交货、可核验空榜与不可用区别、签入者隐私、平分用服务记录达成时间再稳定身份顺序。无验证用统一榜设计，国别/头像按隐私与合同留空。|
|W08–11/W16–17、G04–09、T04–12 奖励|域内 KV、游戏存档 read/write、积分兑换待发布占位、广告 `adViewed` 都不是该奖励账本或退款授权。打开面板不发奖也不清待领。|权威服务器周边界及冻结、历史和过期、真实权益类型及经济审批、领取幂等/可查询回执及错误、退款与失败恢复定义、同日并发/重启重试、断网结果未知须查状态，真实合约签收后才显示已领。|
|前后台与时长 T06–08|原文 `/lifecycle/activity`、`/game/registerCallback` 可表达宿主暂停；`/db/searchGamePlayDur` 或埋点计时不证明玩家实际前台驾驶/采收/卸货、网络资格或到账。|真宿主按设备与版本验 pause、visibility、广告暂停集合；恢复先验资格，丢后台 delta。3/8 分钟草案用已确认的有效前台活动，停止计时条件以及分段去重由服务合同验证。|

部署边界：不猜域名或业务接口路径，不呼叫真实广告，不访问生产发奖，不使用发布工具。授权隔离联调时按 `镜像假桥 / 浏览器 / 真实 AHA 测试容器 / 服务回执` 分层；假桥不等于证实真人排行。缺设备的 2–3 GB Android、真实广告库存与两项 A/B 结果各自保留。