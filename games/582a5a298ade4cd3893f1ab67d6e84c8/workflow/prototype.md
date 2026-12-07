# 当前阶段记录：原包冷启动逆向分析

## 范围与参考
用户已授权解析Subway Surfers Bali，gameId=88788。本轮仅冷启动技术链，不做新游戏原型、换皮、重建或发布，不推进美术/代码/测试阶段。
参考：ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip；根www.volcanoh5game.com/Subway_Surfers_Bali/。
已读取所选冻结逆向总集与hosted-minigame-harvest入口/流程资料、通用品类与原生Web资料；仅使用其证据纪律，不套生产流程或其它城市案例。

## 决策与原型定义要求的适用边界
这是分析交付，不设计玩法/成功失败条件或首版游戏。原版冷启动状态链为外壳/iframe→Poki init→Webpack entry栅栏→平台init→preload/font→idle/basic资源→逻辑标题→角色必要资源→intro→RUNNING→真实操作与后续呈现（未实测）。页面布局仅取证：外壳92%游戏+footer，bannerTest=yes可100%；内页splash/Loading覆盖，再canvas/title。保持原版lang=en及既有文案，不改资源/源码。
分析成功条件：逐层有证据定位、错误/重试/缓存边界、未知登记，可下载报告与依赖表；不以计划或静态结果冒充运行通过。

## 产物
08_cold_start_chain.md、README_ANALYSIS.md、unknowns-ledger.md、cold_start_dependencies.json/csv；evidence/字符切片与JSON；scripts/可重跑分析；reference-inputs/选定研究文本；releases/Subway_Surfers_Bali_88788_cold_start_analysis.zip（分析归档，非游戏发布）。

## 真实验证与限制
attempt=2已实际运行final-probe、owner-probe、targeted-evidence（exit0），输入未被改写；最后统一重验/打包见evidence/analysis-validation.json与release-verification.json。Node版本v22.23.3。import playwright实际ERR_MODULE_NOT_FOUND，未启动Chromium。GB/.js-bak提取被类型规则拒绝，无GB magic/解码和完整bak diff。
原包SHA256及185entries/38223750bytes为archive工具核实；ZIP大小/MD5未独立复算。没有AHA APK/设备/HAR/首帧/真实输入/听觉证据。npm build/test/check为代码/测试阶段契约，本分析prototype不创建工程伪装通过，未执行。
没有人工阶段确认，也没有编造用户回答；不推进下一阶段。详细结果以最终evidence实际记录为准。

---

# 09追加记录：运行内存与玩法配置分析（attempt=1）

## 参考与设计取舍
同一授权ZIP：ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip，gameId88788。承接08但仅分析、研究文本提取与归档，不修改原包、换皮、重建或推进生产阶段。已实际读取冻结逆向/harvest技能及选定通用/原生Web资料，只采用证据纪律；玩法取舍是描述原版而非设计新原型。保留原版英文/lang=en，不制作新的玩家界面。

## 原版玩法定义、状态与范围
核心循环：标题/intro→RUNNING自动前进→三轨换道、跳、滚、双击滑板→收集/积分/任务→碰撞绊倒、滑板一次保护或死亡→复活/结算/重开。IDLE0/RUNNING1/PAUSED2/GAMEOVER3；持续跑酷无固定终点胜利，存活/距离/分数是局内目标。真死非tutorial进gameover，tutorial可回checkpoint。UI布局只承接原包标题/主canvas、HUD、暂停/结算/收藏菜单取证，无自然呈现验收。首版范围与新游戏成功失败设计不适用本轮；分析验收要求是生命周期/预算/真实owner/配置有定位、未知不冒充运行值、原输入及08产物不变、ZIP全部条目回读可核验。

## 新产物与证据
09_runtime_memory_and_gameplay.md、09_unknowns-ledger.md、09_changes_and_checks.md、README_RUNTIME_ANALYSIS.md；file_manifest/resource_budget/resource_lifecycle JSON/CSV；memory_budget_summary.json、gameplay_index.json、gameplay_config_index.json/csv、chunk_index.csv、economy_and_missions.json、config_index.json、code_symbols.json；evidence/runtime-memory/原文切片与诊断；scripts/本轮分析与validate-runtime-analysis.mjs；releases/Subway_Surfers_Bali_88788_runtime_memory_gameplay_analysis.zip（分析资料，非游戏发布）。185项/38223750文件B/47GB容器，59纯内嵌JSON+7非纯参数未解析，38section/41顶层chunk，13层生命周期。

## 本轮真实验证与限制
本attempt已实际运行提取/探针/配置/表格Node脚本；最终统一执行node scripts/validate-runtime-analysis.mjs，真实结果写evidence/runtime-memory/analysis-validation.json，ZIP回读CRC/SHA写release-verification.json。没有复用08的attempt=2验收当成本轮成功，不调用旧validate-analysis、不重打旧ZIP。六个旧交付文件基线逐项SHA核对；本文件保留08内容后追加。
浏览器实际ERR_MODULE_NOT_FOUND、未启动Chromium；GB/.js-bak提取被拒绝，未绕类型限制；parser包缺失、全模块词法分析失败，坏fold不用于最终配置提取。没有RAM/GPU/FPS/首帧/长局/重开/真机/自然联网实测，静态风险不称泄漏。npm build/test/check不适用于本轮纯分析且未执行。原包不写入；不制造用户确认、不进入美术/代码/测试/发布阶段。本轮统一验证首次因验证器错误访问经济JSON层级失败；修正验证器后重新完整执行exit0：13项静态检查PASS、3子脚本exit0、102项新ZIP全部inflate/CRC32/SHA256与central/EOCD回读PASS，旧六文件SHA未变。报告追加真实结果后再次完整运行统一验证并重新归档，最终数值以本轮evidence记录为准。


---

# 10追加记录：R3 核心玩法/成长/配置增量分析（attempt=1）

## 参考、范围和决策
参考ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip，gameId88788，同原包SHA256。承接R2而不重复冷启动/内存，不改/重建/换皮/发布游戏，不推进生产。冻结逆向/harvest与通用/native-web资料已读，仅采用证据纪律。不设计新玩法；默认英文与原版config.language=en保持不变。

## 核心循环、状态与界面取证
原循环IDLE标题/intro→RUNNING三轨道跳滚滑板→收集分数/金币/任务→碰撞/追捕/死亡→复活或结算/重开；PAUSED为暂停态，GAMEOVER为失败态；持续跑酷无固定通关终点。教程死回checkpoint区别付费revive。布局仅取证：主Canvas/HUD/暂停结算、SaveMe、商店角色板、任务奖项、PrizeScreen；未自然呈现验收。新增12项业务状态和4664配置/语言原值项，不把树计数当活动实例、不声称全路可达。

## 分析验收与产物
10_gameplay_progression_economy.md、state_transition_index.json、progression_economy_config.json/csv、localization_contract.md、config_editable_boundaries.md、acceptance_matrix.md/json、10_unknowns-ledger.md、10_changes_and_checks.md、README_R3_ANALYSIS.md；evidence/r3/与scripts/r3-*研究脚本、validate-r3-analysis.mjs；releases/Subway_Surfers_Bali_88788_R3_gameplay_progression_economy_analysis.zip是独立分析包，非游戏发布。验收要求是原值/路径/owner/证据、9组待测边界、未知分级、原输入和历史不变、ZIP逐件CRC/SHA回读。

## 真实执行与限制
本attempt实际运行r3-probe/slices/focus/more/contract-probe/final-evidence/last-probe/tables/enrich/audit-detail/close-static/matrix等Node静态分析脚本，exit0。统一静态验证命令node scripts/validate-r3-analysis.mjs，最终真实结果及失败重试以evidence/r3/analysis-validation.json、validation-failure.json（若有）、release-verification.json为准；不引用前轮验证冒充本轮成功。语言11×260键、44占位符差异、es/fr/ph同字节；chance权重消费者明确但amount helper绑定保留未知；R17七动态parse分类静态关闭，不关闭运行异常。Playwright ERR_MODULE_NOT_FOUND，Chromium未启动；无自然输入/广告/支付/AHA/真机/HAR/RAM/FPS结果。GB/bak类型拒绝继续有效；不突破限制。npm build/test/check不适用本prototype纯分析，无生产工程或dist，不套模板伪装通过。没有人工阶段确认，不制造用户回答。

## 本attempt真实结果
统一分析核验首次因验证器语言类别前缀错误exit1，修正断言后全量exit0：12组静态检查通过，92项历史SHA不变；ZIP全部条目inflate/CRC32/SHA256与central/EOCD回读通过。独立ZIP真实展开并执行包内只读自检exit0：11组随包检查，缺未随包原输入/历史86项如实PARTIAL_INPUTS_MISSING，非浏览器通过。最后报告/脚本修改后再次全量统一核验并复核最终ZIP；最终大小/哈希/条目数与包外portable验收以evidence/r3实际记录为准。

## 历史保留
R1/R2报告/表/研究输入与旧ZIP严格SHA保护。本工作流仅行政追加R3段，旧内容逐字节前缀保持；原文件完整备份evidence/r3/workflow-before-R3.md，统一验证检查前缀不变。

---

# R4追加记录：美术全量资产依赖与换皮可行性（attempt=1）

## 参考、范围与取舍
参考ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip；gameId88788。本轮两页真实archive清单确认185项、38223750展开字节、原SHA256一致。只分析、资源工作台和来源建议，不生图、不改原包、不开发或发布，不推进下一阶段。已读取冻结逆向总集、hosted-minigame-harvest及所选通用/native-web资料，只用证据纪律。
玩法、状态、成功失败与布局承接R1–R3取证，不设计新原型或重复规则经济。本分析首版范围为逐文件/具体静态资产ID、动态表达式、原契约及未知清单；成功条件是清单可复核、原引用不丢、历史未改、独立归档完整。中文工作台是研发分析页，不是玩家界面；原游戏英文及lang=en不改。
二维AI适合A UI/独立像素素材；B贴图须有合法既有3D/UV/骨架/动画；C新几何、绑定、动作、碰撞、shader须人工/受托/程序化来源，不用二维图冒充3D。最小B路线只作条件建议，不补商业许可；全面C路线及D0–D8仅规划，未获生产批准。

## 产物
art_asset_bill_of_materials.json/csv（1426行，185文件/47GB/138frame，含658未映射manifest分支与66词法调用候选）；art_replacement_plan.md、art_source_options.md、replacement_validation_matrix.md、R4_unknowns-ledger.md、README_R4_ANALYSIS.md；asset_workbench.html离线搜索/分类/记录详情/JSON与CSV下载，不是模型viewer；evidence/r4及scripts/r4-*、validate-r4-analysis.mjs。独立releases/Subway_Surfers_Bali_88788_R4_art_dependency_analysis.zip是分析包，非试玩或游戏发布；不含原图片/GB/完整游戏源码。

## 真实验证与限制
本attempt实际运行r4-probe（首次ENOENT，修正空路径readdir后exit0）、r4-detail、r4-build-bom、r4-contracts、r4-code-assets、r4-workbench；最终统一命令node scripts/validate-r4-analysis.mjs已实际exit0，11组静态核验：JSON/CSV逐列一致、证据pointer与atlas原值、manifest原值及映射、原JS/研究文本SHA、S逐字重建、D/S切片、图片字节头、历史保护、离线HTML数据与D0–D8完整。257条冻结历史基线核对；本文件只在原字节前缀之后追加。最终再验和归档/portable结果以evidence/r4/analysis-validation.json、source-locations.json、release-verification.json、portable-package-check.json实际内容为准，不引用旧轮测试冒充本轮。
board-hoverboard.gb提取被类型限制拒绝，不改后缀绕过，GB头/几何/UV/动画未解码。三WebP样本真实逐字节提取并核验头尺寸与archive SHA；图片读取未获得可复核视觉回传，图案/标识/UV岛观察降为未验证。公开Odie链仅代码符号证据，未联网核验许可证或执行转换。浏览器、工作台按钮实际操作、游戏渲染、RAM/FPS/2GB真机均NOT_RUN；不把静态或转码当运行通过。npm build/test/check不适用于prototype纯分析，未创建游戏工程/dist且未执行。保留R1/R2/R3所有产物及三个旧ZIP，不重打旧归档，不编造用户确认。
最终补充逐行source-locations核验后统一exit0共12组静态检查；独立ZIP47项全部回读成功。实际展开并执行包内--verify-only，文件哈希/大小与1426行JSON-CSV一致性通过；246项未随包历史/原输入如实PARTIAL_INPUTS_MISSING，不声称全输入核验。报告最终修订后重新完整统一验证及portable检查，最终字节/SHA以包外release-verification.json为准。


---

# R5追加记录：宿主/SDK/存档与长线运营增量分析（attempt=2）

## 参考与决策
同一ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip，gameId88788；SHA/185条目/38223750展开B由archive实际核验。R1–R4与原资产299文件冻结SHA，保留本文件原字节前缀。读取冻结所选技能与general/web-common/native-web；只用证据纪律，不推进美术/代码/测试。
用户目标AHA、NG第一、PK/IN第二；优先合法新3D试点，失败回退合法现有几何/贴图/UI，只有2D AI不假称生成3D；正式SDK未提供只做mock禁外网设计。原版核心循环、IDLE/RUNNING/PAUSED/GAMEOVER、输入/失败/复活/重开及标题/HUD布局承接历史分析；本轮不设计首版游戏或改规则，验收为分析可追溯、历史不变及独立ZIP完整。未来独立候选保真后再迭代成长/经济/任务/广告/活动。分析中文不改变玩家默认英文，未制作界面。

## 产物与真实静态结果
host_sdk_storage_and_porting.md、storage_lifecycle_contract.md、monetization_reliability_plan.md、live_ops_config_and_events.md、README_R5_ANALYSIS.md、R5_unknowns-ledger.md、R5_changes_and_checks.md；17接口/41静态URL/9候选配置组/14候选事件/15未执行case JSON-CSV；host_adapter_contract.proposed.json；evidence/r5小切片/定位/哈希/历史保护；独立releases/Subway_Surfers_Bali_88788_R5_host_sdk_storage_ops_analysis.zip。
本次恢复重新执行r5-close-evidence/r5-reward-owner/r5-index/r5-ops-index（exit0），修正URL过滤/证据范围/UTF16与实际行号；FreeStuff两加款owner、可见性方向仅静态候选，不复现。最终真实结果由本次node scripts/validate-r5-analysis.mjs和node scripts/r5-portable-check.mjs产生的evidence/r5/analysis-validation.json、release-verification.json、portable-package-check.json记录；不引用历史通过当本次成功。

## 限制
本次Playwright import真实ERR_MODULE_NOT_FOUND、未启动Chromium；无AHA/2GB真机、HAR、RAM/FPS、自然完整局或真实广告支付账号证据。15验收case/14事件/9配置是PROPOSED_NOT_IMPLEMENTED，不是mock行为测试。GB/.js-bak历史类型拒绝未绕过。原ZIP大小/MD5是用户值未独立复算。ZIP只分析不包含完整游戏源码/GB/纹理/旧ZIP；包内verify-only只核对交付数据，缺上游记PARTIAL_INPUTS_MISSING。纯分析无package.json/dist，npm build/test/check生产契约不适用，不制造伪工程。没有攻击/绕过/漏洞复现或外部测试，也没有编造人工确认或推进下一阶段。

---

# R6追加记录：最终拆解总索引与交叉核验（attempt=1）

## 参考与决策
同一ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip，gameId=88788。本轮实际分页归档185非目录文件，SHA同原包，展开38223750B，压缩条目payload25813122B；boot和Bali manifest直接复读。已读取选定冻结逆向/hosted-harvest技能及general/web-common/native-web资料，采用证据纪律，不套游戏生产。R1–R5原文件/ZIP冻结，开工367文件SHA基线和本workflow字节备份保留。只分析、索引、勘误与交接，不开发/生图/换皮/采购/发布；解析授权不等于商业资产许可。

## 核心循环、范围和验收
描述原版而非设计新游戏：IDLE标题/intro→RUNNING自动三轨跑酷换道/跳/滚/滑板→距离积分/收集任务→碰撞保护或GAMEOVER→复活结算重开；PAUSED暂停，无固定终点胜利。布局仅静态取证标题/Canvas/HUD/暂停/SaveMe/商店角色板/任务奖项/PrizeScreen，不声称自然可见。保留默认英文/lang=en，中文分析文件不改变玩家语言。分析成功条件：历史不改、各事实有路径/SHA/定位和未知层、矩阵一致、独立归档逐件回读；不把文档或候选计划当运行通过。

## 产物与真实结果
README_FULL_ANALYSIS.md、evidence_coverage_matrix.csv/json（52行）、remaining_unknowns.md（23项）、dev_handoff_D0_D8.md（用户最新版九门禁，未来未启动）、prior_artifacts_index.json（367工作区SHA、五ZIP369条目）、R6_conflicts_and_corrections.md（16项）、evidence/r6/unknowns-crosswalk.json（84历史未知逐行来源）、scripts/r6-*与validate-r6-analysis.mjs，独立releases/Subway_Surfers_Bali_88788_R6_full_analysis_handoff.zip。
本attempt真实运行r6-audit、r6-crosscheck、r6-coverage、r6-unknowns、r6-inspect均exit0。五历史ZIP实查54/102/110/47/56，全部自身历史SHA/CRC匹配，客户端57/97/108/91/126口径未配对。10组静态重验：S逐字重建、59纯JSON/7动态parse、12角色9available/16板、48+21切片范围、workflow历史前缀、BOM1426/atlas138/813manifest、11×260语言44差异、三WebP头和17/41/9/14/15提案状态。R4“13角色”及R3表序号独立勘误，R2位置正确，不改历史。
首次最终统一node scripts/validate-r6-analysis.mjs exit0：6组分析检查、25项R6 ZIP全部inflate/CRC/SHA/local-central/EOCD回读；node scripts/r6-portable-check.mjs真实独立展开+只读自检exit0：6组包内检查、366缺上游如实PARTIAL_INPUTS_MISSING。此记录和README修改后再次执行两命令，以evidence/r6/analysis-validation.json、release-verification.json、portable-package-check.json最终时间/字节/SHA为准，不以首次包哈希代替最终包。

## 限制与停止线
本轮不重试已拒绝GB/bak、浏览器安装，不联网/启动Chromium、不执行原游戏或旧写入型验证器。自然完整局、UV/模型解码、AHA/正式SDK/真实广告支付账号、2GB设备/HAR/RAM/FPS全部未验；mock/事件/配置/case仍未实现。原ZIP整体size/MD5与客户端桌面实验未独立复核。npm build/test/check仅游戏代码/测试阶段契约，本prototype纯分析无package.json/dist，不造工程伪PASS。ZIP仅R6交接和必要证据/行政历史，不含完整原JS、GB、原图或旧ZIP；独立自检不代替完整上游。用户市场和新合法3D优先方向直接承接，D1效果图/D2真实样本等必要确认留未来真实记录；本轮不编造确认、不推进下一阶段。
