# R5｜长线配置运营与最小事件体系

## 1. 产品边界与继承
本轮仅分析与方案。原包证据为PixiJS 5.3.10/Odie构建、三轨自动跑酷、道具保护、失败后复活/结算/重开；没有固定终点胜利。保真目标应以原版自然对局的输入响应、换轨/跳滚窗口、碰撞边界、速度曲线、滑板保护、教程checkpoint和复活恢复为对照；本轮无自然试玩，不给主观手感分数。

R3实际原值索引4664行（1804经济/路线/组件+2860语言键），并非4664个已支持的运营开关。59纯内嵌JSON、7非纯参数分类、38section/41顶层chunk来自历史静态证据，本轮通过历史SHA保护继承，不用另一个城市值替代。原游戏wordHunt仅明确默认/访问器（S439374、444503–445077），未闭合活动排期、每日重置或可信时间owner；此前字符串表切片不作证据。

用户优先级：传音AHA，NG第一，PK/IN第二。英语、乌尔都语RTL、印地语是待验证候选；本分析中文不改变游戏语言。未来独立候选默认英文，界面可采用 Play、Pause、Resume、Retry、Progress could not be saved. Retry.、Ad unavailable. Please try again later.，英文页lang=en；中文浏览器不自动切中文。ur/hi需要正式需求和翻译/字体验证后作为明确可选locale，不把地区标签直接等于语言偏好。

## 2. 配置分组与可编辑边界
机器索引 `live_ops_config_index.json/csv` 共9个PROPOSED组，不是新增远端系统：

| 组 | 真实证据/owner | 独立候选编辑范围与门禁 |
|---|---|---|
| difficulty | Route/Stats、R3 route/stats-owner及gameplay_config_index | 速度/段落权重/障碍编排；有限正值和曲线连续，引用chunk/section齐；不能凭合法JSON证明全路可玩 |
| economy | Shop/User、progression_economy_config | 价格、等级、消耗品、角色/滑板；非负有限整数/库存界/唯一id；UI锁定必须由owner复核 |
| missions | MissionSystem、R3 mission | 目标amount、组、稳定id；onerun与累计分开，禁止把数组重排当id迁移 |
| awards | Awards及awards.json | 单调tier目标与奖励receipt，已领tier不会随配置变更再次发放 |
| ad_policy | R5宿主接口事实，新HostAdapter设计 | placement/能力门禁/频控/超时；授权前关闭，不复制45s、500ms或旧广告位ID |
| activities | 新候选LiveOps；原wordHunt仅字段 | activityId/revision/start/end/claim；离线无可信时间不开放额外限时奖 |
| locales | R3 11×260键、44占位符差异 | 键覆盖/参数一致，RTL排版、数字与双向隔离、字体shaping、图片英文文字另审 |
| assets | R4 BOM 1426行/47GB/138frame | 资源版本与依赖；新合法3D小试点优先，失败回退合法现有几何/贴图/UI；不把AI平面图当可用骨骼模型 |
| host | index/boot/Poki原契约，新适配门面 | 正式provider/build/gameId、origin/source与握手；默认mock/关闭外网 |

策划工作台第一版建议只做导入→差异预览→字段/引用验证→试验集→签署版本清单→导出；资源工作台列id、使用场景、idle/basic/full依赖、许可/源文件、哈希与替换回退映射。R4 asset_workbench.html已有离线物料检索，但不是3D viewer、可运行关卡编辑器或安全回写工具。此处不新增执行页，不宣称工作台行为通过浏览器验收。

## 3. 版本、验证与稳定激活
候选schemaVersion定义结构；configVersion定义内容；minBuild约束客户端能力；saveSchemaVersion定义持久结构；resourceVersion定义几何/纹理/字体；contentHash约束完整字节；previousVersion指向可回退版本。区分这六类身份，不能用一个数字同时代表所有更新。

候选流水线：下载到staging → 验证hash/来源许可与schema → 字段数值/唯一id → 跨表引用（商品→角色/board/feature、任务→事件、route→section/chunk、UI→atlas frame、语言→参数）→ 构建兼容/资源可达 → 在标题或新局稳定边界激活。单局使用不可变config snapshot，不在跑酷、交易、广告回调或动画中切规则。已开始的offer绑定revision，晚到配置不能改变已确认奖励数量。

随包带已验证离线default、lastKnownGood和回滚索引，远端pending/错误不阻塞普通局。若资源不齐，保留旧整套config+resource配对，而非只回滚一半。更新失败需英文反馈且可重试；缓存失败Promise应可清理/重建，但此为未来实现要求。

存档迁移先备份旧字节，逐schema向前迁移，按稳定id映射任务、板/角色和award tier，验证余额/库存/receipt和默认资源引用。未知未来schema只读保护不覆盖；坏档保留最少非个人诊断并明示默认恢复。不可逆存档升级不靠配置回滚自动降级，需兼容读取/向前修复。活动结束时pending领取按正式合同结算或明确过期；动画结束不是receipt提交条件。

## 4. 最小事件字典与原版口径纠偏
`live_ops_event_index.json/csv` 14个候选事件全部未实现：host_exposure、cold_start、load_ready、first_action、tutorial_step、run_start、run_end、restart、return_session、ad_request、ad_outcome、reward_commit、config_activate、error。每行定义owner、触发点、dedupe和字段；广告与存档采用不同身份。

原版 H athenaSend(game_start)在SDK init callback，是旧外壳启动事件，不是曝光或首操作。S default progressive-discrete的gameLoadingFinished在标题/basic准备后、full前；并非全资源下载。Poki gameplayStart在intro/resume/revive也发，不能直接当新局。wrapper rewardedBreak complete在true/false的then都发；不是观看成功、奖励保存或收入。User.score setter报告不以差值为必要条件，且无平台接收确认。Poki库存迁移/遥测字符串不等于业务运营后台。

公共字段建议：sessionId、runId（适用时）、buildVersion/configVersion/resourceVersion、country及countrySource、locale、deviceTier、networkClass（无法获得时unknown）。只收最小非个人事件；不采凭据、cookies、原始存档/账户或支付数据。不用IP定位或默认locale伪造地区；正式宿主提供曝光才可计算曝光漏斗。

| 指标 | 可复核口径 |
|---|---|
| 启动成功率 | distinct load_ready session / cold_start session；明确超时、缓存状态、缺事件排除，不用SDK loadingFinished盲替 |
| 首操作转化 | 接受真实first_action的ready session / ready session；不是程序intro |
| 首局完成/重开 | run_end去重runId / run_start去重runId；失联局单列，不当失败；restart关联previousRunId |
| 教程完成 | 同教程版本完成session / 进入教程session；step接受动作与展示分离 |
| D1/D7回访 | 合法去标识本地或宿主标识的安装/首次会话cohort，对约定时区日窗计distinct回访；return_session单条不是留存率，存储清理偏差单列 |
| 奖励请求完成 | completed ad_outcome request / ad_request request；取消/no_fill/error/timeout分项，timeout迟到审计不改重复终态 |
| 到账一致性 | durable reward_commit receipt对应的合格完成request比例，保存失败单列；complete不等于commit |
| 收入/ARPDAU | 必须正式平台结算及授权去重活跃分母；本包没有真实收入证据，不估造收入 |
| 体验/稳定性 | p50/p95首可操作、帧时间、输入延迟、长局内存斜率及崩溃会话比例，设备/WebView/网络分层 |

## 5. 市场验证与运营顺序
先NG小规模合法目标研究，再PK/IN补验；地区优先只用于安排资源，不声称偏好/广告填充/付费能力。待验证假设：低带宽是否影响首操作转化；2GB设备是否因角色组解码/长期缓存导致退出；英文默认是否足够理解教程；ur RTL/hi shaping是否减少误操作；难度/成长/角色解锁是否改善回访。分别用实际设备/译者/匿名允许指标验证，零数据不承诺提升。

保真后，依次少量试验难度曲线→任务成长→经济与角色/滑板→广告节奏→活动。每次明确主要指标及guardrail（帧时间、存档错误、取消率、教程退出、奖励一致性），一局一配置版本，预先约定停止/回滚条件。不能因增长实验放宽权益校验或把广告等待当玩法内容。地区样本量、时长、频控/价格最优值留待正式合同与数据，不能复制案例数值。

## 6. 工程维护与验收分工
优先保留Odie/Pixi核心owner，引入独立ConfigRepository、HostAdapter、StorageRepository和EventSink设计，避免在minified bundle撒补丁；缺源工程/source map需评估取得合法开发工程或重建成本。规则、表现、输入、持久化分离是未来架构建议，本轮未重建。

静态工厂：字段/引用/哈希/配置差异/迁移夹具。候选浏览器：构建入口启动→完整自然局→广告mock/存档故障→离线默认/重开/后台，保留截图console。正式AHA：官方SDK契约、允许沙箱、存储origin及权限、正式广告终态/平台数据。2GB真机：记录真实机型/SoC/GPU/WebView/网络，冷暖缓存、自然长局及重开、后台与context loss，测PSS/heap/可得GPU项和帧时间。静态文件B不是RAM，模拟视口不是设备，mock不是真实AHA。本轮上述动态层全部未运行，仅完成分析资料校验。
