# R3｜配置可编辑边界（只读交接）

本轮未编辑游戏。以下为后续授权二开的约束，不代表原owner已做完整安全校验。精确原值/source/JSON Pointer/read_owner/write_owner在`progression_economy_config.json/csv`；派生内嵌JSON source不是原bundle可直接写回的独立配置文件。

| 组 / 原值位置 | 可审议字段 | 必须保留/约束 | reader / 持久化writer | 验收 |
|---|---|---|---|---|
| boards `/entries/0/data` | cost/currency、能力解锁价格 | id、boardId~powerupId、features、纹理/动画引用联动；purchased/locked是派生状态，不作配置真值覆盖 | Data/Shop/Hoverboard → ShopSettings、BoardSettings | T-SHOP |
| characters `/entries/17/data` | cost；Tricky3、Yutani500是本包原值 | id/outfits/features/texture联动；不凭移动版资料改token规则；数组push无去重 | Data/Shop/Character.updateScene → ShopSettings、CharacterSettings | T-SHOP |
| consumables `/entries/15/data` | 成本/升级duration | currency/type保持可识别；金额非负有限；counter999边界；mysteryBox不是常驻库存 | Shop/hero powerups → ShopSettings；开盒User.save | T-SHOP/T-CHANCE |
| permanents `/entries/16/data` | levels.cost/duration | levels.length决定max；零cost被`|| -1`覆盖；不得单改max与数组 | Shop/setupBoostData → ShopSettings等级 | T-SHOP |
| missions `/entries/18/data` | params.amount、任务排序需存档迁移设计 | id需MissionSystem已支持事件；每3成组；amount正有限；调试覆盖与旧存档独立审；单局恢复不直接假定归零 | MissionSystem/Data → User.progressMission/GameSettings | T-MISSION |
| awards `awards.json /<id>/<tier>/goal,reward` | 阈值和key奖 | bronze/silver/gold/diamond完整，goal正有限；collect仅tier门禁、UI ready门禁；延迟2秒跨store非事务 | Award handlers → Awards.store；awardPlayer延迟写GameSettings.keys | T-AWARD |
| chance `/entries/1,2,3/data/*` | chance、amount、支持type | 权重有限非负且总和>0；不要当严格百分比；array amount helper未闭合；type只支持coins/keys/hoverboard/headstart/scoreBooster | _0x5111cb/Chance.weighted → PrizeScreen/User发奖 | T-CHANCE |
| route-section与chunks-basic/full/idle | section引用、分支/位置需联动 | start/end全串、mid单抽；blockCount/blockSize/Transform/name/factory联动；Randomizer非全子实例；不保证可达 | RouteBuilder/RouteSystem/Chunk.mount → runtime实体 | T-ROUTE/T-TUTORIAL |
| RouteBuilder代码2700/sectionsMid/difficulty | 非独立JSON字段 | 防重复过滤已被覆盖；5/10/20/30不是权重；time/20和headstart联动；修改需代码阶段授权 | Stats/RouteBuilder → 内存picked/level | T-ROUTE |
| 付费复活`2 ** paidRevivals` | 非独立JSON配置 | UI余额门禁不在Game.revive；扣款时点倒数结束；计数save后++、局reset清0 | SaveMe/Game.revive → User.save+内存计数 | T-REVIVE |
| 11语言 `lang-*.json /<key>` | text/fontName/scale/offset等 | key和占位符不翻译；缺语言/键/参数throw，无en自动fallback；es/fr/ph同字节风险 | I18nPlugin/I18n/UI → 只读字典 | T-LOCALE |
| 动态存档/URL七JSON.parse | 不是七份遗失配置 | 不把parse输入设成静态可编辑模板；DeepStore与Awards浅Store清理合同不同 | Cookie/Store/DeepStore/config → 浏览器存储 | T-STORE |

所有静态配置“writer”栏明确本轮不变；运行状态writer不是允许写入原包的授权。购买available/locked/purchased、余额、负成本、满级、库存、唯一性以及事务补偿需要同时验证UI与owner，不能只依赖配置检查。

验收条件与证据状态见`acceptance_matrix.md/json`。没有生产源码、dist或试玩包；分析ZIP不受游戏构建10MB契约冒充验收。
