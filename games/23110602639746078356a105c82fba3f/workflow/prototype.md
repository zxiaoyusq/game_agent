# prototype / D0 实际工作记录

项目：23110602639746078356a105c82fba3f；本轮run：25931b84d439423e98e16f846134fb6a。原输入/冻结技能不变。当前阶段仍prototype，**D0总体BLOCKED，未人工确认、未进入art/code/test，未发布。**

## 已执行

1. 完整读取冻结existing-game-iteration入口；读取已选reverse总集与hosted-minigame-harvest入口，并实际读取execution-protocol、global-rules、unknowns模板、hosted-game-lifecycle与推荐harvest-pipeline-and-gates正文。采用已有包身份核验、证据分层与失败如实报告；未执行采集/技能包脚本、未扩充未选入口。
2. 首次写文件之前prepare_project_environment：bubblewrap依赖安装exit0、浏览器检查exit1、ready=false。读取evidence/import-browser.json与真实桌面失败截图，未改原件解决错误。
3. 按失败暂停调用request_user_input，真实获得2026-11-20「继续/方案二」补充：客户端补证仅作外部交叉证据，继续只读D0文档；不代替D0验收或设计/商用/SDK/发布确认。
4. 实际查到ref原ZIP与客户端附件；archive工具确认原包SHA256、185项、38,223,750B及逐文件hash；inspect_assets对原文件实际哈希清点，get_project_changes初始185项无差异。原ZIP/工作区board-bigkahuna.gb均6380B且与客户端hash一致，记录404矛盾不猜根因。
5. 读取实际index/game/boot/Poki/README/bundle manifest及成品头；确认入口相对链、webpack/混淆成品与GB逻辑模型映射。精确Pixi 5.3.10/Odie仍缺独立指纹，未冒充已确认；未改native-web元数据对应技术栈。
6. 客户端68项ZIP可读，查看2轮说明、原脚本文本和请求JSON部分，原字节提取5文本到reference-inputs及5截图到reference-assets并实际查看5截图。保留来源hash和运行轮次，不执行外部脚本、不将截图写入游戏或D1素材。第二轮不完整HAR未采纳；R6仅嵌套ZIP身份可见，正文待平铺交接。
7. 实际新增development_scope.md、working_file_map.csv、source_import_receipt.json、baseline_report.md、runtime_test_matrix.csv、unknowns_and_rights.md、safe_reverification.md、EXPORT_AND_REVERIFY.md与本记录。CSV原清单185数据行（总行186），未自动执行CSV合计验证，客户端复核方案已明确。

## 行为改动与保留

D0行为改动清单为空。源码、HTML、SDK、资源、图集、模型、骨骼/动画、语言、原备份/存档与原功能全部保护；不另建替代游戏，不采购/生图/模型替换/玩法配置实现，不主动生产广告、登录或支付。本轮新增的是研究文档与独立交叉证据，不引用到运行时；原包未被当只读替代模板重写。

完整核心循环与不变量见development_scope.md；30项运行矩阵分别列工厂/客户端结果。工厂仅入口200，首页加载失败；客户端能自然首页/开局、部分跳滚和暂停恢复，不证明左右三轨成功、收集、完整教程、自然局失败结算重开。冷暖/首屏首输入、内存/帧间隔/长局/重开没有可用測量，不能用elapsedMs或no-store推断性能PASS。PC390×844不是手机/AHA/2GB设备。

## 环境与权限

失败前置未得到ready成功，因此没有修改工程源码/资源或实施功能。获得实际继续答复后只整理研究交接。当前未暴露独立浏览器/HTTP控制或validate_imported_project；没有使用run_validation、prepare_web_runtime或上传脚本绕过限制。没有最后成功build/test/check、真实全循环或新候选ZIP生成；.game-agent/build仅平台准备过程副本。平台网络策略缺少日志，不能声称工厂生产SDK请求0，未盲目重试。

## 变更与复核

写本记录前及写后get_project_changes均返回18项新增（8文档/清单与10外部交叉证据），modified=[]、deleted=[]、unchanged_count=185。workflow/prototype.md由read_file和inspect_assets另行证实真实存在，但未被该差异工具列出；可能属平台排除路径，具体规则未核验，不能把工具新增数冒称包含全部研究材料。实际本轮新增9份文档/清单和10份交叉证据。所有185原文件无修改/删除；不删除测试或功能通过验收。证据来源、原hash/原件、继续答复、R6缺口与权利清单已单列。

## 未完成义务与下一接力

- 平台诊断已有GB的HTTP404、资源服务根/复制策略/拦截与非本地网络隔离；不修改原包。
- 客户端补完整自然教程/左右轨/收集/局终结算/重开，两视口与触屏/目标设备分层，独立动作JSON/有效网络日志。不得拼接不同运行HAR。
- 提供精确引擎版本/Odie可定位证据、GB加载/导出器合同与平铺R6。
- 来源/资产商业衍生和AHA分发权利尚未证明。R4 A/B/C与D1–D8只作依赖草案，首选合法新3D样本，失败才向用户审批授权已有几何+贴图/UI；2D生图不等同可用3D，不直接进入D1。

## attempt=2 / resume=true 恢复复核

本次恢复重新完整读取冻结existing-game-iteration入口，实查根目录与workflow，读取原阶段记录、范围、基线、导出入口和未知清单；没有把旧报告的存在当作新增运行验收。get_project_changes仍为185个原文件未变、零修改/删除；重新inspect_assets核对index.html、game.html及board-bigkahuna.gb的尺寸与hash均与收据相同，working_file_map.csv与source_import_receipt.json也保持原交接散列。本次实际修订本阶段记录，未写回原游戏。

最新输入未提供新的平台404/网络隔离诊断、完整自然局证据、精确引擎指纹或平铺R6。继续沿用真实human_answers中的方案二授权，不将重复提交解释为D0验收或美术/商业确认。既有prepare_project_environment的ready=false仍是有效失败检查点；本次没有再次执行网络策略未明的检查，以免盲重试或触发外部SDK，也没有调用其他执行工具。此处是恢复后的静态复核，不是本次重新Chromium运行。

导出接力从EXPORT_AND_REVERIFY.md进入。**停于D0人工确认；本记录不是确认、发布或商业许可。**

## 新受控重验 / run=8efdc8548de442beb991c308bd5da62d / attempt=1 / resume=false

以上全部为历史记录，本节是用户新授权的D0环境重新基线，不是重复resume。已重新读取冻结三个选定Skill完整入口及execution-protocol/global-rules/推荐harvest门禁正文，实读历史prototype、baseline、全部CSV、收据、安全复验、导出与未知资料。原ZIP本次两页核验185项SHA，默认资源inspect加显式47GB/15其他原项覆盖185项；人工与CSV/ZIP工具值核对，多次changes均185unchanged、零modified/deleted，无独立自动CSV合计测试。

**实际调用prepare_project_environment一次**，ready=false，bubblewrap依赖exit0、浏览器exit1，Node v22.23.3。工具无UTC起止时间/缓存字段，实际时间待平台审计，未编造。调用后报告端口39139→42253、SHA35ee1ab7…→ccd58be7…，部分错误顺序变化，取得本轮新环境失败证据，不复用旧失败快照冒充重新实测。两视口1280×800/390×844入口HTTP200，各28GB404记录、init错误与network problems，实际读两张截图都是加载失败；截图前后同SHA，无生成时标，不能当新动作时间证据。

新增关键静态诊断：源/assets41GB与/bundles6GB存在且同原hash；当前.game-agent/build的GB glob为空，board目录仅16WebP、idle bundle仅6WebP，样本build/board-bigkahuna.gb read实际not found。证实源/build物理不一致，不猜定HTTP根或过滤规则的最终根因。build还混入研究输入/截图/收据，未当作干净原版产物。未修改.game-agent、复制缺项、删除证据或安全策略；prepare自行刷新同名报告，调用前已read全文/hash，旧语义与hash另记，旧原字节需平台历史归档，不伪造字节备份。

版本化本轮交接位于`workflow/d0-rebaseline-8efdc8548de442beb991c308bd5da62d/`：environment_check.json（工具完整返回/新旧hash/28路径/未知时间）、baseline_report.md、runtime_test_matrix.csv（28项、当前与外部历史分列）、unknowns_and_admin_handoff.md。历史根报告/收据/CSV不改写。外部68项ZIP本次再次查证身份，现存证据hash重读；仍只交叉参考旧客户端部分自然行为，不执行其脚本、不采用不完整HAR或未读R6正文。

当前无独立HTTP/Chromium动作、validate_imported_project或force重新准备接口，未调用禁用run_validation/prepare_web_runtime。自然全循环未到达，性能/实机/AHA/权利均未关闭。**本轮D0仍BLOCKED，不说已修复、不进D1、不请求阶段PASS、不发布。** 管理员需给静态复制清单/47GB遗漏原因、实际HTTP根映射/headers、非本地阻断日志、UTC及证据归档，并用正常平台工具修复与重新验证机制；通过request_user_input提出具体需求后等待真实答复，不自行确认。

### 本run补充答复：优先正式项目级构建路径

第一次request_user_input已收到真实用户技术授权：不先静待管理员，优先核查正式项目级构建元数据/命令；只有平台确实支持才实施一比一185项复制，不改原项/.game-agent/权限，不擅建新候选。已按此实际重新ls、glob项目package/config、读原README与当前工具schema，结果仅有平台浏览器package，无暴露的source_import配置更新/自定义构建执行/重导入或独立重验工具。prepare无参数，不能设置命令/输出；不能用本地收据伪装更新服务端配置，也不执行禁用run_validation。未猜写package/平台配置或新增未执行脚本，未再盲跑。

实际查证并完整读取新3项GB诊断ZIP，SHA43109f05…；外部47/47源GB清单31,155,084B与本run源工具值一致；外部导出的同run事件seq61在2026-11-20T06:56:46.008632+00:00，补足可定位事件时间，但不是调用起止精确时间。新增project_build_capability_review.md，记录原配置值、检索证据、条件式技术授权、未实施原因、所需正式配置/隔离构建/重验接口，以及重新导入兼容包只能在官方契约和用户审批后准备的边界。仍BLOCKED，继续通过request_user_input准确索取缺失的正式入口，不声称该工厂整体无此功能。

### 最终真实补充：客户端正式npm-web重导入接力

第二次request_user_input真实答复：客户端已上传188项零依赖适配包，正式inspect识别npm-web/build/dist supported=true；选择客户端创建独立正常候选接续同一D0，原项目保留，不要求Agent自行创建或当前系统修改。实际读取proof ZIP五项清单/散列及4篇正文，核验upload_id=c0ce7cc9e012404b964308e86d127a9f、适配ZIP SHA=c57fffee337b38303c3417bd17f7a5bd201c073dca0dc4d475e69da5a116c5df；外部本机185/185、47/47静态PASS与官方预检均不代替远端通过。

提取4份proof文本到reference-inputs/d0-build-adapter只供阅读，未执行或新增为当前根package；source-file-map.csv取材被工具拒绝类型，未成功、不改名绕规则，ref内原件与working_file_map.csv同hash可交接。新增CLIENT_REIMPORT_HANDOFF.md最终入口：真实配置source_import={upload_id,project_root:"",entry:"index.html",output_dir:"dist"}，不传接口不支持的build_command；客户端创建后回读实际服务器构建配置，下一run必须正常构建dist及最终build均185/185 SHA和47/47GB，真实两视口/网络隔离与自然完整循环通过才请求用户确认。原185项未改未删；当前仍BLOCKED，未发布、未生成下载ZIP/链接，实际交接文件可由平台/客户端正常导出。
