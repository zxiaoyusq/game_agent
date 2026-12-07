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
