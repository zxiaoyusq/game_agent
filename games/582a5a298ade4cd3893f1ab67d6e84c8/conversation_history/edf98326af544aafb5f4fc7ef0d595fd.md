## Summarized at 2026-11-19T12:30:58.576462+00:00

Human: {"project": {"id": "582a5a298ade4cd3893f1ab67d6e84c8", "name": "Subway Surfers Bali 88788 · 原包充分解析", "brief": "任务：对已上传的 AHA H5 原包 Subway Surfers Bali 进行充分的逆向拆解和工程交接分析，交付中文报告与机器可读清单。本次只做分析、解压/解码、原版验证，不制作新游戏、不重建玩法、不换皮、不发布。用户已明确授权用游戏工厂解析此包。\n身份：gameId=88788，标题=Subway Surfers Bali。原 ZIP 25858646 字节，MD5=b33954542af328fcd66a9c2276a99488，SHA256=2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2，185 ZIP entries，38223750 解压字节。目录根 www.volcanoh5game.com/Subway_Surfers_Bali。index.html 是宿主 iframe 外壳，game.html 是游戏入口；存在 js/index.js、js/dependencies.bundle.js、js/boot.js、worker、自定义 .gb 模型、assets/data/chunks-*.json、bundles/1106-bali/manifest.json、Poki SDK。本地原包 README 提示 gb 可能是 gzip，须验证 magic 与实际解码，不以扩展名判断。\n必须基于上传的真实文件建立分析，不可套 Subway Surfers 官方原生 APK 或其他城市版本。每项结论标明证据文件、行号/格式化后行号/JSON 路径/字节偏移与可信等级；推断与未验证项明确区分。不要因本次只分析就进入生产游戏流程，不要求用户美术方向。\n充分解析至少覆盖：\n1 身份哈希、入口与加载时序、真实引擎/版本指纹、原始构建与可开发源码边界、原包与 index.js-bak 差异。\n2 全文件清单（大小、SHA256、类型、目录/资源组）、包体和解压体积、模型/贴图/UI 图集/字体/音频/文本/配置/worker 清单与依赖关系；manifest 引用存在性及 .gb 压缩容器、几何/动画/材质解码结果，有条件导出可查看资产。\n3 核心循环及状态机：输入、三轨道切换、跳跃/翻滚/滑板、碰撞/绊倒/追捕/死亡/复活、得分/距离/金币/倍率、暂停与重开；定位实际 owner 和关键参数。\n4 道路 chunks-basic/full/idle 的数据结构、分段选择/随机性、障碍生成、可达性与难度随进度的变化，给出可编辑配置位置及约束，禁止声称全关可解。\n5 成长与经济：角色/滑板解锁、价格/升级、任务/成就、道具持续时间、奖励、商店、语言配置。\n6 UI/场景/角色/动画/特效/音频资源映射和可替换边界，原始工程缺口、后续二开/换皮可行性与风险。\n7 宿主与联网：Poki/广告/埋点/外链/iframe postMessage/API/存档 localStorage 等接口、触发事件/回调/失败行为；静态 URL 不等于实际联网，不运行账号/支付。\n8 能运行则在隔离浏览器自然操作原版，保留截图/控制台/网络/存储证据，至少启动、进入跑酷、左右/跳/滚、暂停、失败、重开；不能运行则明确具体阻塞和尝试。不把脚本/VM/静态结果写成浏览器或 AHA/真机通过，不要求本次没有请求的真机或宿主验收。\n交付文件：README_ANALYSIS.md 总览；01_identity_engine_loading.md；02_code_gameplay.md；03_chunks_difficulty_economy.md；04_assets_ui_audio.md；05_sdk_storage_network.md；06_runtime_validation.md；07_secondary_development.md；unknowns-ledger.md；file_manifest.json/csv、asset_manifest.json/csv、code_symbols.json、config_index.json。按可用工具尽可能产出，缺项写入未知清单。若能做离线资源浏览页可附 asset_browser.html。报告不要空泛，不要只交策划稿；优先真实代码/配置/资产证据。禁止凭空补齐玩法数值。所有交付物须能下载回本地。", "workspace": "games/582a5a298ade4cd3893f1ab67d6e84c8", "model_provider": "api-key", "model_id": "gpt-6.1-sol", "references": ["mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip"], "created_at": "2026-11-17T08:55:32.358756+00:00", "stages": [{"id": "prototype", "label": "原型定义", "status": "queued", "run_id": "edf98326af544aafb5f4fc7ef0d595fd", "confirmed_at": null}, {"id": "art", "label": "美术资源", "status": "pending", "run_id": null, "confirmed_at": null}, {"id": "code", "label": "代码与集成", "status": "pending", "run_id": null, "confirmed_at": null}, {"id": "test", "label": "测试验收", "status": "pending", "run_id": null, "confirmed_at": null}], "submission": {"request_id": "subway-bali-88788-analysis-create-20261117-v1", "scope": "mcp:mac-codex", "sha256": "fe2449ad264a7dc285722f40637f5ae963e8d089979cad57545207e14f09ee71"}, "genre_id": "general", "framework_id": "native-web", "knowledge_paths": ["genre/docs/general.md", "framework/docs/web-common.md", "framework/docs/native-web.md"], "production_profile": {"version": "1.1.0", "genre": {"id": "general", "label": "通用 / 自定义休闲玩法", "description": "先定义核心循环和规则，再选择适用的验收方法。", "stage_guidance": {"prototype": "定义核心循环、状态转移、成功失败条件与首版范围，不预设排序或消除。", "test": "按原型中的规则不变量、完整循环和平台要求验证，不强制套用关卡求解。"}, "knowledge_paths": ["genre/docs/general.md"]}, "framework": {"id": "native-web", "label": "原生 Web · DOM / SVG / Canvas", "description": "按画面与交互选择浏览器原生表现，适合轻量棋盘和小包体 H5。", "status": "执行协议已适配，当前任务需独立验收", "instructions": "使用原生 HTML/CSS/ES模块，按需要选择 DOM、SVG 或 Canvas，不要求为棋盘引入引擎。规则、表现、输入与存档分离，构建使用相对资源路径；不得引用开发机绝对路径或把旧成品冒充本次生成。", "knowledge_paths": ["framework/docs/web-common.md", "framework/docs/native-web.md"], "recommended_skills": ["casual-game-production/SKILL.md"], "required_validations": ["npm run build", "npm test", "npm run check"], "preview_entry": "dist/index.html"}, "knowledge_paths": ["genre/docs/general.md", "framework/docs/web-common.md", "framework/docs/native-web.md"], "sha256": "0495ac623258488b646787375c2db992ec7aa52efb588068d0d23b29a39c1c3f"}}, "stage": "prototype", "request": "R5 同一 Subway Surfers Bali 88788 原包的宿主/SDK/存档/长线运营和维护方案增量分析。承接已完成R1-R4，不改原包、不制作游戏、不发布，不对外部服务执行攻击、漏洞利用、漏洞复现、越权、实际支付或账号操作。目标市场用户最新确认：传音AHA，尼日利亚第一优先、巴基斯坦和印度第二优先；仅有2D AI生图，优先验证合法新3D模型替换，失败回退合法现有几何/贴图/UI。重点：依据本包入口、iframe/Poki/桥接、原版实际公开配置、代码与R1-R3证据，梳理正常宿主集成和接口契约、生命周期、存储及恢复、广告类型/正常成功与取消失败语义、埋点事件归属、外部资源及离线加载，区分静态URL和实测网络；未获得正式目标AHA SDK时提出可配置适配和模拟测试、不得照搬旧项目ID、不得自行触发真实广告/支付。基于R3的正常业务数据流，对商业化正确性作防御性审阅：存档写入失败、交易提交/回退、奖励幂等、广告正常/取消/错误/超时/迟到/重复状态处理、任务和活动生命周期、版本迁移、离线行为；仅报告代码质量风险、受影响模块、正常功能预期、改进建议和防御验证标准，不生成漏洞利用/攻击步骤、漏洞复现脚本、绕过方案、作弊工具或外部攻击工作流；区分静态怀疑和实际验证。后续独立候选开发在核心手感保真后允许优化难度、成长、任务、角色/滑板、经济、广告节奏与运营活动，给版本化配置、字段验证、引用完整性、离线默认、回滚、存档迁移、配置/资源迭代工作台及最小必要事件字典和指标计划（曝光、冷启动、实际操作、教程、完整局、重开、留存、广告完成、奖励到账、错误；地区/语言/设备/网络/版本口径）；无真实数据不承诺增长或收益，分尼日利亚、巴基斯坦、印度实际需求和可验证假设；英语、乌尔都语RTL、印地语作为待验证候选，不擅称市场真实偏好。提出兼容原Odie/Pixi增量维护、真实首包/2GB手机/长局内存和完整自然对局验收方案，严格区分工厂静态/本地独立证据/真机待验。独立交付 host_sdk_storage_and_porting.md、host_interface_inventory.csv/json、storage_lifecycle_contract.md、monetization_reliability_plan.md（防御性修复与正常异常验收矩阵）、live_ops_config_and_events.md、运营事件/配置索引、R5_unknowns-ledger.md、差异/校验文件、独立R5分析ZIP。优先新增可复核定位证据，保留历次报告哈希与原始资产。仅通过允许工具，受限则如实登记，不尝试绕过。", "autonomous": false, "upstream_decisions": [], "selected_skills": ["game-reverse-engineering/SKILL.md", "game-reverse-engineering/modules/hosted-minigame-harvest/SKILL.md"], "skill_selection": {"version": "1.1.0", "mode": "manual", "context": {"stage": "prototype", "stage_label": "原型定义", "genre_id": "general", "genre_label": "通用 / 自定义休闲玩法", "framework_id": "native-web", "framework_label": "原生 Web · DOM / SVG / Canvas", "knowledge_paths": ["genre/docs/general.md", "framework/docs/web-common.md", "framework/docs/native-web.md"], "genre_guidance": "定义核心循环、状态转移、成功失败条件与首版范围，不预设排序或消除。"}, "recommended_paths": ["casual-game-production/SKILL.md", "game-reverse-engineering/modules/h5-canvas-reskin/SKILL.md", "azure-image2-generation/modules/casual-game-art-style/SKILL.md"], "selected_paths": ["game-reverse-engineering/SKILL.md", "game-reverse-engineering/modules/hosted-minigame-harvest/SKILL.md"], "items": [{"path": "game-reverse-engineering/SKILL.md", "name": "游戏逆向与二次开发总集", "reason": "用户为当前阶段明确选择，按实际适用范围使用", "source": "manual", "usage": "reference", "resource_paths": []}, {"path": "game-reverse-engineering/modules/hosted-minigame-harvest/SKILL.md", "name": "托管小游戏采集与持续迭代", "reason": "用户为当前阶段明确选择，按实际适用范围使用", "source": "manual", "usage": "reference", "resource_paths": ["game-reverse-engineering/modules/hosted-minigame-harvest/references/harvest-pipeline-and-gates.md"]}], "recommended_items": [{"path": "casual-game-production/SKILL.md", "name": "休闲游戏生产流程", "reason": "通用 / 自定义休闲玩法 · 原型定义：用当前品类的规则与技术配置定义原型和验收条件", "source": "auto", "usage": "workflow", "resource_paths": []}, {"path": "game-reverse-engineering/modules/h5-canvas-reskin/SKILL.md", "name": "H5 Canvas 游戏换皮", "reason": "通用 / 自定义休闲玩法 · 原型定义：当前为 H5 换皮任务，从方向与设计承接到资源生产、合入和运行验收", "source": "auto", "usage": "workflow", "resource_paths": ["game-reverse-engineering/modules/h5-canvas-reskin/references/intake-and-direction.md", "game-reverse-engineering/modules/h5-canvas-reskin/references/html-workbench.md"]}, {"path": "azure-image2-generation/modules/casual-game-art-style/SKILL.md", "name": "休闲游戏美术风格与视觉规范", "reason": "通用 / 自定义休闲玩法 · 原型定义：换皮立项先明确目标市场、风格与功能色，已有设计直接沿用", "source": "auto", "usage": "workflow", "resource_paths": []}], "warnings": ["游戏逆向与二次开发总集：该专项 Skill 可按需阅读；工具、平台和命令仍以当前工作流为准，不会自动执行包内脚本或启用外部服务。", "托管小游戏采集与持续迭代：当前四阶段没有托管小游戏下载、联网采集或 ADB 工具；采集 Skill 仅用于制定输入与校验要求，不会执行采集。"]}, "attempt": 1, "resume": false}
AI: [{'name': 'write_todos', 'args': {'todos': [{'content': '读取冻结资料、技能与R1–R4现有交付，定位原包及证据基线', 'status': 'in_progress'}, {'content': '增量核对宿主、SDK、存储、广告及运营代码，整理可复核证据与接口清单', 'status': 'pending'}, {'content': '交付R5中文报告、机器可读索引、差异校验与独立ZIP，登记验证限制', 'status': 'pending'}]}, 'id': 'call_F2rdcrqsZ7uZk3T7rbMgeeEU', 'type': 'tool_call'}]
Tool: Updated todo list to [{'content': '读取冻结资料、技能与R1–R4现有交付，定位原包及证据基线', 'status': 'in_progress'}, {'content': '增量核对宿主、SDK、存储、广告及运营代码，整理可复核证据与接口清单', 'status': 'pending'}, {'content': '交付R5中文报告、机器可读索引、差异校验与独立ZIP，登记验证限制', 'status': 'pending'}]
AI: [{'name': 'ls', 'args': {'path': '/'}, 'id': 'call_2YbdA7KH4idWu3JJiXTeg1RV', 'type': 'tool_call'}, {'name': 'read_skill', 'args': {'path': 'game-reverse-engineering/SKILL.md'}, 'id': 'call_JQITIJeidpinUIO6aa5SuZ8y', 'type': 'tool_call'}, {'name': 'read_skill', 'args': {'path': 'game-reverse-engineering/modules/hosted-minigame-harvest/SKILL.md'}, 'id': 'call_lWuPNBWCSw9C4a7GqJQyAazF', 'type': 'tool_call'}, {'name': 'read_game_knowledge', 'args': {'path': 'genre/docs/general.md', 'offset': 0, 'limit': 24000}, 'id': 'call_eBVBWLHHq5LFeKWVpj4zfAqJ', 'type': 'tool_call'}, {'name': 'read_game_knowledge', 'args': {'path': 'framework/docs/web-common.md', 'offset': 0, 'limit': 24000}, 'id': 'call_jWnZh4hVg8KWKSL3YKKoZRNN', 'type': 'tool_call'}, {'name': 'read_game_knowledge', 'args': {'path': 'framework/docs/native-web.md', 'offset': 0, 'limit': 24000}, 'id': 'call_MrhbQNOQqhuEYKqgxA2zL03Z', 'type': 'tool_call'}, {'name': 'read_reference', 'args': {'path': '', 'offset': 0, 'limit': 24000}, 'id': 'call_7e91HEa6MYtISXabbzNg0Xwr', 'type': 'tool_call'}]
Tool: ['/08_cold_start_chain.md', '/09_changes_and_checks.md', '/09_runtime_memory_and_gameplay.md', '/09_unknowns-ledger.md', '/10_changes_and_checks.md', '/10_gameplay_progression_economy.md', '/10_unknowns-ledger.md', '/R4_unknowns-ledger.md', '/README_ANALYSIS.md', '/README_R3_ANALYSIS.md', '/README_R4_ANALYSIS.md', '/README_RUNTIME_ANALYSIS.md', '/acceptance_matrix.json', '/acceptance_matrix.md', '/art_asset_bill_of_materials.csv', '/art_asset_bill_of_materials.json', '/art_replacement_plan.md', '/art_source_options.md', '/asset_workbench.html', '/chunk_index.csv', '/code_symbols.json', '/cold_start_dependencies.csv', '/cold_start_dependencies.json', '/config_editable_boundaries.md', '/config_index.json', '/conversation_history/', '/economy_and_missions.json', '/evidence/', '/file_manifest.csv', '/file_manifest.json', '/gameplay_config_index.csv', '/gameplay_config_index.json', '/gameplay_index.json', '/localization_contract.md', '/memory_budget_summary.json', '/progression_economy_config.csv', '/progression_economy_config.json', '/reference-assets/', '/reference-inputs/', '/releases/', '/replacement_validation_matrix.md', '/resource_budget.csv', '/resource_budget.json', '/resource_lifecycle.csv', '/resource_lifecycle.json', '/scripts/', '/state_transition_index.json', '/unknowns-ledger.md', '/workflow/']
Tool: ---
name: game-reverse-engineering
description: Use when 用户要识别、解包、逆向、恢复、修复、换皮、对标分析、二次开发（SDK/广告/玩法移植）、UI prefab 烘焙固化、构建出包或验收游戏，尤其涉及 Cocos Creator、Unity IL2CPP、Android APK、远程 bundle、玩法算法、Trait、材质/特效生命周期、DragonBones/Spine 转换、广告/埋点或真机网络/视觉验证时；或用 Unity/Cocos 提取物在 Godot 4.6.2 重建可开发工程、做引擎迁移/Godot 二开，以及任何"做游戏/立项/策划/美术管线/游戏工作室流程"需要路由到 Godot 与工作流技能时。也适用于 Mono/IL2CPP 方法体取证、JNI/运行时 DEX 恢复、原生地址映射、跨版本符号迁移与自定义协议还原。也适用于 Cocos MCP 编辑器通道、宿主 App 内嵌功能识别、Transsion SDK 与 Unity AB 报告。也适用于 H5 包体、加载与低内存优化，以及 Phaser/HTML5 web 游戏识别、Phaser 3→4 迁移与 Phaser Agent MCP 云构建路由。也适用于新建或规范一个 Cocos Creator 工程：工程架构设计、代码与命名规范、框架接口边界、Luban 配置链路、用户数据模块、UI 预制体生成、资源目录契约、多语言、引擎与构建、交付自检。
metadata:
  version: "10.5.0"
  updated: "2026-11-11"
  base_version: "8.5.0"
  distribution: "portable-local-merge"
  author: bai-lian
  tags: [reverse-engineering, game-engine, engine-detection, cocos, cocos-creator, unity, il2cpp, assetripper, jsc, xxtea, hek, spine, dragonbones, asset-extract, reskin, skinning, sprite-atlas, replace, rollback, diff, verify, qa, android, adb, screenshot, ocr, logcat, visual-regression, content-mapping, story-audit, level-editor, trait, gameplay, prefab, bake, wysiwyg, ui-bake, competitive-analysis, sdk, sdk-replacement, vendor-isolation, offline-seed, secondary-development, godot, godot-rebuild, godot-migration, migration, hub, external-skill-router, landing-log, game-dev, cocos-mcp, funplay, editor-automation, mcp-channel, transsion, hisavana, athena, ahapush, palm, host-app-embedded, kuikly, ergo, filament, gltf-preview, model-viewer, phaser, phaser3, phaser4, html5, web-game, phaser-mcp, game-agent, hosted-minigame-harvest, minigame, storefront, bulk-harvest, asset-catalog, index-page, zip-game, h5game, cocos-project-standards, project-standards, project-architecture, code-conventions, project-scaffold, luban, naming-conventions, resource-contract]
  triggers: [游戏逆向, 识别引擎, 反编译 cocos, 解包 cocos, 解密 jsc, xxtea, HEK, 重建 cocos 工程, unity il2cpp, assetripper, 提取游戏资源, 换皮, 图集重建, skin_map, 回滚, 差异报告, .fire 场景修复, dragonbones 转 spine, db2spine, 真机视觉回归, 截图验收, ocr, logcat, 关卡图片配文, 图片配文错位, 剧情错配, 内容映射, 关卡配置表, 关卡编辑器, 广告隔离, athena, hisavana, blockmaster, block blast, trait, 玩法算法, UI 烘焙, prefab 固化, 烘焙, WYSIWYG, 编辑器看不到新界面, 美术无法编辑, 对标分析, 竞品拆解, 功能移植, SDK 修改, 二开, SDK 替换, 完全替换 SDK, 完全切断联网, 断网离线内置, 断网版, 原厂隔离, 原厂联网隔离, 换成自己的 SDK, 自定义 SDK 接入, 游戏构建, 出包, godot, godot 重建, 还原 godot 工程, unity 转 godot, 迁移到 godot, godot 二开, 做游戏, 游戏立项, 游戏策划, GDD, 游戏工作室, 美术管线, 游戏代码评审, 技能迭代, landing-log, flver, ba2, forge, EZST, 提取3D模型, 辐射4, 黑魂3, 尼尔, 命运2, DMC5, cocos MCP, funplay, AI 操控 cocos, MCP 通道, MCP 实时驱动编辑器, 无人值守 Cocos 开发, 宿主内嵌, QQ宠物, 社交App内置, Kuikly, Ergo引擎, Filament, gltf 预览, 3D模型预览, model-viewer, phaser, phaser 3, phaser 4, phaser迁移, html5游戏, web游戏, phaser mcp, 美术差异复核, 差异报告回写, 运行态复测, 小游戏包体, 拉取包体, 内嵌小游戏, 即点即玩, 批量拉游戏, 小游戏素材, 游戏介绍页, 索引页, aha games, 宿主小游戏, 工程规范, 代码规范, 接口规范, 分层规范, 目录规范, 命名规范, 配置规范, 数据规范, 资源规范, 预制体规范, 新工程, 工程架构, 工程评审, 规范沉淀, 框架引用规范]
---

# 游戏研发·逆向与二开总集 (game-reverse-engineering)

这是游戏域的统一入口：**逆向**（识别/解包/恢复/换皮/对标）、**重建**（Unity→Godot 4.6.2 迁移、可开发工程还原）、**二开**（SDK/玩法/UI/发布）与**研发路由**（Godot 开发/立项/美术管线/工作室流程）。本文件是纯路由入口：**命中任务 → 查下方分发表定位模块 → 读模块 SKILL.md → 按需读 references**。全局证据规则、端到端流程、案例规则与版本史都在 references/，不在此展开。

路径约定：正文中反引号路径一律相对本总集根目录（如 `modules/skinning-pipeline/SKILL.md`）；markdown 链接 `[]()` 相对所在文件。

涉及 BlockMaster/Block Blast 离线体验恢复时，必须同时读取 [BlockMaster 案例规则](references/blockmaster-case-rules.md)（`CASE_ONLY_BLOCKMASTER`）与玩法逻辑模块及其最新生命周期回归参考。

## 适用范围标签

本技能所有内容按以下三层使用，完整索引见 `references/scope-map.md`：

| 标签 | 其他项目如何使用 |
|---|---|
| `GENERAL_DEFAULT` | 通用方法，默认可用于同类项目，但仍需验证当前工具和构建格式 |
| `GENERALIZED_PATTERN` | 从真实案例提炼的模式；可迁移判断方法，必须重新寻找当前项目的 owner、事件、资源和边界 |
| `FRAMEWORK_BOUND_CFW` | 绑定本团队自研框架 `driftsand-framework`（`framework_cfw_cocos`）的工程契约（门面、基类、生命周期语义）。**仅当体检确认目标工程使用同一框架时可用**；换框架即失效——只借鉴分层意图，API 必须重写。定义与使用约束见 `references/scope-map.md` |
| `CASE_ONLY_BLOCKMASTER` / `CASE_ONLY_BLOCKUDOKU` / `CASE_ONLY_SUDOKU` / `CASE_ONLY_JIGSAWCARD` / `CASE_ONLY_QQPET` | 项目专属证据，只在身份匹配或明确做案例对照时读取；禁止复制字面值 |

`DO_NOT_COPY_LITERAL_VALUES`：其他项目不得照搬包名、域名、appId、签名、版本号、路径、设备序列号、Trait 名、事件名、hook 偏移、资源数量和时间阈值。应复制"怎么证明"的方法，不复制"该案例证明出的具体值"。

## 执行协议（命中任务后先读这一节）

**不要通读本技能包。** 任何任务都按 [执行协议](references/execution-protocol.md) 的五步循环走：**定位 → 读模块执行卡 → 做第一步 → 按需读参考 → 收口**。

每个模块 `SKILL.md` 顶部都有一张「执行卡」，固定四块：**我管什么 / 第一步做什么 / 做完怎么算完成 / 红线**。读完执行卡就能开工，不需要先读完整模块正文。六条铁律（一次只走一个模块、没有证据不写结论、案例字面值不许复制、先备份再改动、交付必附未知清单、失败就报失败）在协议文件里，动手前读一遍。

## 任务意图快速分发（AI 先查这张表）

按用户任务措辞直达模块、首个动作和**做完标准**，避免全文扫描。一张任务常命中多行 → 按行序组合。表中「模块」列的第一个模块是必读模块；具体步骤、产出格式和红线在该模块的执行卡里。

**做完标准列是下限，不是上限。** 它回答「这一步做到什么样才算过」，不是整件事做完。

| 用户任务措辞（命中即走） | 模块 | 首个动作 | 做完标准（这一步过没过） |
|---|---|---|---|
| "这是什么引擎做的" / 拿到包先识别 | engine-identification | 跑引擎指纹检测 | 能写出引擎 + 版本 + 是否加密，并说清依据哪个文件/字段 |
| "Phaser 游戏 / HTML5 web 游戏 / Phaser 3→4 迁移 / Phaser Agent 云构建" | engine-identification（先识别 3/4 与打包壳）+ 外部技能注册表 → phaser4-gamedev / 官方 skills / Phaser Game Agent MCP | 跑引擎指纹检测（dist `VERSION` 字符串） | 引擎与主版本有决定性指纹证据；开发/迁移按被加载外部技能自身完成定义收口 |
| "解包/拆解/提取资源/反编译/解密 jsc" | cocos-reverse-engineering | detect-project.sh 检测构建 | 识别出真实构建类型与加密层，原始密文有备份，解出的资产能打开 |
| "拆 Unity 游戏 / 提取 IL2CPP 资产" | unity-extract | AssetRipper/UnityPy 提取 | 提取产物能反查回原文件，缺失项已列入未知清单 |
| "Mono / IL2CPP 方法体 / JNI / 加壳 / 运行时 DEX / native so / 反混淆" | 引擎对应模块 + [原生代码取证](references/native-code-evidence.md) | 先配对构建/ABI/哈希，确定执行层与地址基准 | 地址基准、执行层、构建配对三者一致，未配对前不写任何偏移结论 |
| "版本升级后重新定位 / 迁移符号 / 旧偏移失效" | 引擎对应模块 + [版本差分](references/binary-version-diff.md) | 两版输入哈希与目标函数证据配对 | 差值标为静态候选，并经运行或第二证据核对后才提交 |
| "分析这个游戏好玩在哪 / 对标分析 / 竞品设计拆解 / 策划分析" | unity-extract（策划分析模板）+ gameplay-logic-reverse | 先提取配置与玩法证据，再按"四问结构"交付 | 结论逐条挂在配置/玩法证据上，无证据的体验判断单独标记 |
| **"新功能 UI 开发 / 画效果图 / 拆 UI 控件 / 拼界面 / 视觉还原效果图 / UI 重构链路"** | **ui-feature-pipeline** | 从功能需求表开始走六阶段链路（生图效果图→控件拆分→重组→视觉QA→烘焙） | 效果图不是运行时资源；切分资产有清单，视觉 QA 有同状态对比 |
| **"新建 Cocos 工程 / 工程规范 / 代码规范 / 接口规范 / 目录与命名规范 / 配置表规范 / 数据规范 / 资源规范 / 工程评审 / 规范沉淀"** | **cocos-project-standards** | 先做工程体检（Creator 版本 / 框架层身份 / 现有逻辑层骨架），再按迁移等级筛选条目 | 体检表已落盘；差异清单逐项标注符合/偏离/不适用；`[DADA]` 条目未被套用，`[CFW]` 条目仅在框架匹配时采用 |
| "抄某个玩法 / 移植机制 / 出块算法 / Trait 开关" | gameplay-logic-reverse | 定位真实执行路径与 owner | 找到原版唯一 owner 与稳定提交边界，行为对照原版可复现 |
| "换皮 / 替换图片 / 图集重建" | skinning-pipeline | skinpipe manifest（默认 dry-run） | dry-run manifest 覆盖全部目标，可回滚，verify 通过 |
| **"AHA/H5 换皮方向未定 / 没有效果图 / 先选市场与风格 / 全程 HTML 评审"** | **h5-canvas-reskin** → `intake-and-direction.md` | 读取已有选择；缺方向先在 HTML 提问市场、用户与产品定位，复用 GPT 生图风格库 | 真实选择形成简报、具体概念图和实施范围；页面选择实际回传，不能缺图就直接进入全库生产 |
| **"H5/canvas 游戏换皮 / Phaser 换皮 / WebView 壳 APK 换皮 / 拼图没拼上 / 底板发暗 / 背景太花 / 卡死无法拖动"** | **h5-canvas-reskin** | 先承接已有状态/目标；方向不明走 HTML 预输入，设计明确后冻结原版并建轻索引 | 代表屏、批量资源、实际合入与约定平台自然 QA 有分层证据；HTML 明示有效进度与未解决项 |
| **"编辑器里看不到新界面 / prefab 还是旧的 / 美术没法编辑 / UI 烘焙 / 固化回 prefab / WYSIWYG"** | **prefab-bake** | 读运行时换肤函数 → 备份 prefab → dump | 编辑器可见且与运行画面一致，prefab 有备份，固化幂等 |
| **"AI 操控 Cocos 编辑器 / MCP 实时通道 / 无人值守 Cocos 开发 / 编辑器起不来 / 进程秒退 / 自动拉起编辑器 / 不用手点扩展面板 / 编辑器老崩溃要自愈续跑 / 批量截运行态画面比设计稿 / 美术差异报告复核 / 差异清单回写与回归复测"** | **cocos-mcp-channel** | 确认 Creator 版本；要自己拉壳先读第 9 节 + `modules/cocos-mcp-channel/references/autonomous-startup.md`，跑 `modules/cocos-mcp-channel/scripts/ensure_cocos_mcp.py`；再用 `get_editor_state` 或 `server_status` 核对工程 | 3.8.x 服务与工程归属有返回证据；最终构建与设备验收仍走 QA |
| "宿主 App 内嵌小游戏 / QQ 宠物 / Kuikly / Ergo / Filament" | engine-identification + [宿主内嵌案例](references/host-app-embedded-qqpet-case.md) | 按前台窗口与 Activity 归属过滤后识别 | 引擎与目标归属有证据，案例路径与开关重新取证 |
| **"拉小游戏包体 / 内嵌小游戏批量出库 / 小游戏素材+介绍页 / 按 gameId 拉游戏 / AHA Games 拉取"** | **hosted-minigame-harvest** | 先判形态 A/B/C（缓存里有没有每游戏元数据文件），再挖商店匿名接口拿 `bundles[]` 直链 | 原包体逐个 MD5 通过、素材 magic bytes 与后缀一致、索引页 0 缺失 0 乱码 |
| **"H5 包体优化 / 减少加载与下载 / 低内存手机优化，保持现有体验"** | **hosted-minigame-harvest** → [包体与运行优化](modules/hosted-minigame-harvest/references/h5-package-runtime-optimization.md) | 对账当前磁盘输入、Git、开发/预览入口和构建，再备份并建立前后测量 | 下载包、解包、HTTP、启动和运行内存口径分别有证据；资源可达性、输入与缓存回归通过，目标真机/宿主未覆盖则明确登记 |
| **"AHA 小游戏从采集、拆解到还原和持续迭代 / 已有宿主 H5 包需要二开"** | **hosted-minigame-harvest** → `hosted-game-lifecycle.md` | 先核对目标、原包与已有成果；缺包才做采集，再按实际引擎拆解和自然运行 | 可追溯的原版基线、路线实验、模块接口、可运行回归与未知清单；真实宿主/SDK 不由模拟替代 |
| "传音 SDK / Transsion / Hisavana / Athena / AhaPush / PalmUpdate" | sdk-replacement | 读供应商参考与素材索引，核对当前契约 | 接入与隔离分别验证，示例配置和密钥按当前项目复核 |
| "Unity AB / TextAsset / Spine 预览 / 完整 HTML 报告" | unity-extract | 提取原始字节并建资源清单 | 资源可反查、runtime 匹配、HTML 内嵌全文经浏览器检查 |
| "Spine 特效错色/错图/不播/遮挡 / 评价字或点赞异常" | cocos-qa + prefab-bake | 先做 Spine 数据/Atlas/动画名静态门禁，再做 fresh-profile Web + 真机分层验收 | 静态门禁全绿，且真机分层证据齐（无真机证据不判 PASS） |
| "每关图片和配文对不上 / 剧情错配 / 导出关卡配置表 / 做关卡编辑器" | cocos-qa | 读真实运行时映射，先分开结构审计与语义审计，再生成可回写三联表/本地编辑器 | 结构 PASS 与语义 PASS 分开给结论；有 SEMANTIC_PENDING 不许整体判过 |
| "构建 web / 出 APK / 打包 / 出包" | cocos-qa | CLI 构建（注意 EPIPE 与 configPath 坑） | 产物能装能起，包哈希与签名已记录 |
| "上模拟器/真机验收 / 截图 QA / 回归测试" | cocos-qa + vision-device-testing | 构建 → 安装 → 逐步截图证据包 | 每步有截图/日志，状态用 PASS/FAIL/BLOCKED/NEEDS_CONTEXT 四词标注 |
| "广告未接入 / 广告未准备好 / 广告按钮无反馈 / 广告失败提示 / 重复领奖" | sdk-replacement + [离线广告与奖励生命周期](modules/sdk-replacement/references/ad-fallback-and-reward-lifecycle.md) | 盘点真实调用者、失败消费者和领取单位，先测同步返回与跨场景结果 | 同步/异步、请求与领取幂等、终态和暂停归属逐项有结论 |
| "广告不弹 / SDK 接入 / 埋点 / 原厂隔离 / 二开修改" | cocos-reverse-engineering（JSB 边界）+ gameplay-logic-reverse | 先取证真实请求 owner，再最小补丁 | 补丁有前后证据，可回退到最后一个已知良好版本 |
| **"完全替换/切断 SDK 与联网 / 断网离线内置 / 原厂联网隔离 / 换成自己的 SDK"** | **sdk-replacement** | 先读 P0-P2（基线+表面+隔离配置），再按 A/B/C 档交付并跑真机三层证据 | 档位已钉死；blocked 三层 0 命中、Seed 三门禁 0、真机联网+断网冷启动均可玩 |
| "工程打不开 / 黑屏 / .fire 修复 / prefab 修不好" | cocos-creator-repair | check_fire_refs.py | 工程能在编辑器打开，场景可见，引用无悬空 |
| "DragonBones 转 Spine / 骨骼动画迁移" | dragonbones-spine-convert | db2spine.py 转换 + 三级 QA | 三级 QA 全过：结构健全 → runtime 全量加载 → viewer 实测 |
| "交付一份分析报告书 / 解析全书" | deliverable-book-template | md2book_template.py 生成 | 目录规范齐、证据标注齐、HTML 能在浏览器独立打开 |
| **"3D 游戏资产逆向 / 采买高模审计 / 官方去重工具渲染 / 怪猎 / 法环 / 燕云 / 辐射4 / 黑魂3 / 尼尔 / DMC5 / 刺客信条 / 彩虹六号 / 命运2 / RE Engine / NeoX / Messiah / FromSoftware / FLVER / BA2 / forge / 未知游戏容器格式"** | **3d-asset-extraction**（引擎路由卡 + 通用容器逆向方法论 + 交付规范）+ 外部技能 re-engine-asset-audit（深度章节+验收标准） | 先按引擎指纹查模块路由表选工具链；未见格式走 method-container-reversing 四步法 | 模型/贴图能独立打开，面数口径与提取质量自验证门禁过 |
| **"用 Godot 重建/还原这个游戏 / Unity 转 Godot / 迁移到 Godot / Godot 二开"** | **godot-migration-port**（按需叠加外部 godot-* 技能） | 先做 S0 资产盘点清单 | S0 覆盖矩阵建立，未知项已标记；之后按 S0–S7 逐阶段过门禁 |
| "做新游戏 / 立项 / 策划 / GDD / 游戏工作室 / 多位角色协作 / 游戏代码评审" | 外部技能注册表 → claude-code-game-studios / gstack-game / godot-brainstorming | 按注册表用 skill() 加载对应独立技能 | 按被加载技能自身的完成定义收口 |
| "Godot 开发（场景/UI/动画/粒子/本地化/导出/性能/调试/测试）" | 外部技能注册表 → using-godot-prompter 引导 + godot-* 技能 | 先加载引导技能，再按子任务加载 | 按被加载技能自身的完成定义收口 |
| "游戏美术管线 / 生图 / 概念图 / 美术规范" | 外部技能注册表 → ai-game-art-pipeline-skill / imagegen-* / vision-skills | 按注册表用 skill() 加载 | 按被加载技能自身的完成定义收口 |

## 路由表（模块全览）

| 用户意图 | 模块 | 入口 |
|---|---|---|
| 引擎未知 / 确认 Cocos、Unity 或其他 | engine-identification | `modules/engine-identification/SKILL.md` |
| Phaser（HTML5 web 引擎）识别、3/4 区分、打包壳与工具链路由 | engine-identification（Phaser 小节） | `modules/engine-identification/SKILL.md` |
| Cocos 2.x/3.x 解包、JSC/资源解密、资产恢复、Android JSB 重打包 | cocos-reverse-engineering | `modules/cocos-reverse-engineering/SKILL.md` |
| DragonBones 转 Spine 3.8 + 真实 Spine QA | dragonbones-spine-convert | `modules/dragonbones-spine-convert/SKILL.md` |
| Cocos 项目打不开、黑屏、`.fire`/引用/场景修复 | cocos-creator-repair | `modules/cocos-creator-repair/SKILL.md` |
| Unity（含 IL2CPP）资产提取和工程还原 | unity-extract | `modules/unity-extract/SKILL.md` |
| 游戏玩法、出块算法、泳道、远程 Trait/机制开关、本地快照恢复 | gameplay-logic-reverse | `modules/gameplay-logic-reverse/SKILL.md` |
| 完全替换/切断原厂 SDK 与联网、断网离线内置远程内容、接入新 SDK | sdk-replacement | `modules/sdk-replacement/SKILL.md` |
| 美术换皮、图集重建、替换/回滚/diff/verify | skinning-pipeline | `modules/skinning-pipeline/SKILL.md` |
| AHA/H5/canvas 换皮：HTML 方向引导与设计评审、GPT 生图、代表屏、批量替换合入、分层运行 QA；含平铺、功能辨识和停摆诊断 | h5-canvas-reskin | `modules/h5-canvas-reskin/SKILL.md` |
| 新功能 UI 全链路（效果图/控件拆分/重组/视觉还原/开发顺序） | ui-feature-pipeline | `modules/ui-feature-pipeline/SKILL.md` |
| 新建/规范 Cocos 工程：架构、代码、接口、引擎、资源配置规范与工程评审 | cocos-project-standards | `modules/cocos-project-standards/SKILL.md` |
| 运行时代码换肤回写 prefab、WYSIWYG、美术可编辑、控件拆分复用 | prefab-bake | `modules/prefab-bake/SKILL.md` |
| Cocos 3.8.x 编辑器 MCP 实时操作与中间验证（Funplay / harady 双实现） | cocos-mcp-channel | `modules/cocos-mcp-channel/SKILL.md` |
| Cocos 构建、模拟器/真机、截图和验收 | cocos-qa | `modules/cocos-qa/SKILL.md` |
| Android 真机视觉回归 / OCR / UI dump / Logcat 验收 | vision-device-testing | `modules/vision-device-testing/SKILL.md` |
| Unity/Cocos 提取物 → Godot 可开发工程、引擎迁移与重建 | godot-migration-port | `modules/godot-migration-port/SKILL.md` |
| PC 3A 游戏 3D 资产离线提取（NeoX/Messiah、RE Engine、FromSoftware、REDengine、Anvil、Creation、Tiger、CRIWARE、MT Framework、Source 2、UE pak、米哈游 blk；含未知容器格式逆向方法论） | 3d-asset-extraction | `modules/3d-asset-extraction/SKILL.md` |
| 逆向拆解结果整理成系列 md / 单文件 HTML 解析全书 | deliverable-book-template | `modules/deliverable-book-template/SKILL.md` |
| 宿主商店/分发 App 内嵌小游戏批量出库（原包体 + icon/hotgame/banner/theme/preview 素材 + 文案 + 索引页） | hosted-minigame-harvest | `modules/hosted-minigame-harvest/SKILL.md` |
| 宿主 H5 原码还原与持续迭代（从采集或现有包出发） | hosted-minigame-harvest | `modules/hosted-minigame-harvest/references/hosted-game-lifecycle.md` |

## 全局规则与流程（按需加载，不在本文件展开）

| 内容 | 位置 | 何时读 |
|---|---|---|
| **执行协议（五步循环 / 六条铁律 / 卡住怎么办 / 状态四词）** | [执行协议](references/execution-protocol.md) | **命中任何任务后第一份读**，之后才按分发表走 |
| 端到端总流程（识别→提取→修复→换皮→烘焙→构建QA→SDK→真机） | [端到端总流程](references/end-to-end-pipeline.md) | 首次走全链路，或不确定阶段顺序时 |
| 全局证据规则（10 条）、格式与解密边界、Android JSB 通用边界、工具环境表、仓库内脚本清单、最小交付门禁 | [全局规则](references/global-rules.md) | 任何取证/二开任务动手前 |
| 未知清单模板（交付必附） | [未知清单模板](references/unknowns-ledger-template.md) | 交付任何逆向/重建/换皮/二开报告前 |
| 采集负面清单（不采集什么） | [采集负面清单](modules/vision-device-testing/references/collection-boundaries.md) | 涉及截图、抓包或运行时采集的任务 |
| BlockMaster/Block Blast 案例专属规则 | [BlockMaster 案例规则](references/blockmaster-case-rules.md) | 仅 `CASE_ONLY_BLOCKMASTER` 匹配时 |
| 本机旧分支独有历史 | [本地分支历史](references/local-branch-history.md) | 追溯同号异义与本次旧能力来源时 |
| 完整版本说明与变更史 | [CHANGELOG](references/CHANGELOG.md) | 需要追溯行为变更时 |
| 三层范围标签、案例分类与模块范围全表 | [scope-map](references/scope-map.md) | 判断内容能否跨项目复用时 |

## 交付证据纪律（未知清单与义务清单）

任何逆向、重建、换皮、二开任务交付时，**必须附带[未知清单](references/unknowns-ledger-template.md)**。未解决问题、缺失的权限与环境、矛盾证据显式登记，不得沉默。「不宣称目标游戏动态恢复已验收」不是措辞习惯，而是清单里可勾选的条目。

三条主链路各自定义「什么算真正完成」，交付前逐条关闭义务清单：

| 链路 | 义务清单模板 |
|---|---|
| Godot 迁移/重建 | [义务清单模板](modules/godot-migration-port/references/obligation-ledger-template.md) |
| 美术换皮 | [义务清单模板](modules/skinning-pipeline/references/obligation-ledger-template.md) |
| SDK 替换 | [义务清单模板](modules/sdk-replacement/references/obligation-ledger-template.md) |

关闭一条义务需要：唯一 owner、规定证据类型、验证器通过、证据路径落盘。缺任一项即为未闭合；豁免需用户明确同意。跨版本差分的对应关系另按[证据等级](references/binary-version-diff.md)标注，静态候选不是因果证明。涉及采集的任务同时遵守[采集负面清单](modules/vision-device-testing/references/collection-boundaries.md)。

## 外部技能路由注册表（Godot 研发 / 工作流 / 美术）

本总集只持有"路由与迁移映射"，**不复制外部技能正文**。命中即用 skill("name") 按名加载；外部技能以各自仓库为版本源，更新与本地改动处理见 `references/external-game-skills.md`。

| 用户意图 | 加载技能（skill 工具按名加载） | 来源 |
|---|---|---|
| Godot 开发（场景/UI/动画/粒子/音频/本地化/存档/导出/性能/调试/测试） | using-godot-prompter 引导 + 对应 godot-* 技能（godot-ui / animation-system / tween-animation / particles-vfx / localization / save-load / export-pipeline / mobile-development / godot-optimization / godot-debugging / godot-testing ...） | jame581/GodotPrompter |
| 游戏立项/策划/设计评审/创意发散 | godot-brainstorming / gstack-game（/game-ideation 等）/ claude-code-game-studios（Producer/Game Designer 角色） | fagemx/gstack-game、Donchitos/Claude-Code-Game-Studios |
| 多角色游戏工作室协作 / 开发流程 | claude-code-game-studios（49 agents + 42 workflow skills） | Donchitos/Claude-Code-Game-Studios |
| 代码质量/测试/评审纪律 | superpowers 方法系（test-driven-development / systematic-debugging / verification-before-completion / requesting-code-review / receiving-code-review / writing-plans / executing-plans / subagent-driven-development） | obra/superpowers |
| 游戏美术管线 / 生图 / 美术规范 | ai-game-art-pipeline-skill / imagegen-frontend-mobile / gpt-image-2 / vision-skills | ybuild-ai 等 |
| 真机视觉验收（任何引擎） | vision-device-testing（本总集模块） | 本总集 |
| Phaser 4 开发 / 脚手架 / 玩法子系统 / v3→v4 迁移 / 无头 playtest / Agent 云构建 | 外部技能注册表 → phaser4-gamedev（26 个 phaser-* 技能，本机克隆）+ phaserjs/phaser 官方 skills 与迁移指南 + Phaser Game Agent MCP | Yakoub-ai/phaser4-gamedev、phaserjs/phaser、phaser.io/agent |

## 按需取证扩展

- 原生代码/JNI/Mono/IL2CPP 方法体：读 [执行层与地址模型](references/native-code-evidence.md)；加壳、匿名 inner、惰性 DEX 或反混淆再读 [运行时恢复](references/protected-runtime-recovery.md)。
- 游戏更新后迁移 owner/函数/字段：读 [跨版本差分门禁](references/binary-version-diff.md)，旧地址与模型候选不能直接提交。
- Cocos 本地算法复现：读 [基于运行观测的重放](modules/gameplay-logic-reverse/references/observed-runtime-replay.md)。非 JSON 的联网/离线契约：读 [自定义协议取证](modules/sdk-replacement/references/custom-protocol-evidence.md)。
- 本轮外部材料的吸收、排除与证据等级：见 [minimaxH3 合并记录](references/minimaxh3-absorption.md)。新文档与离线工具已校验，不宣称目标游戏动态恢复已验收。

## Godot 完整还原追加入口

涉及原切图、Spine、提示道具或可编辑场景时，在现有迁移流程中执行 [原生还原门禁](modules/godot-migration-port/references/native-restoration-gates.md)。导入成功、节点存在、截图相似都不能单独证明完成。

## 落地迭代协议（按实际效果持续更新）

本技能群的"缺失能力"不允许静态等待，必须由真实落地结果驱动更新：

1. **每次项目里程碑立即记录**：在对应模块目录下的 references/landing-log.md（例如 `modules/prefab-bake/references/landing-log.md`）追加一行（日期/阶段/实际结果/与预期偏差/回填动作/验证），不凭记忆补写；新模块自带模板。
2. **landing-log 轮转**：单个 landing-log.md 超过 20KB 时，把较早条目整体移入同目录 `landing-log-archive-<YYYYQn>.md`（只增不改），当前文件保留头部规则与最近条目。
3. **回填触发器**：技能描述的步骤在本项目失效、或发现缺失能力（如 shader 还原比例、godot-spine 版本矩阵、导入器成功率）→ 两周内回填到该模块 `SKILL.md` / `references/scope-map.md` / 门禁清单，并 bump 版本。
4. **版本规则**：行为级内容更新 → minor bump；新模块/路由重构/结构级变更 → major bump，同步更新 `references/CHANGELOG.md` 与 WorkBuddy 资料库在线副本。
5. **外部技能更新检查**：每次游戏项目开始前，按 `references/external-game-skills.md` 的更新命令 fetch 外部仓库（GodotPrompter / gstack-game / claude-code-game-studios / ai-game-art-pipeline / phaser4-gamedev）；有更新且工作树干净才 pull 并同步技能副本；本地有改动先 diff 再决定，禁止盲 pull 覆盖。
6. **多端一致性**：先解析实际目录联接；同一维护源的入口共享修改，无需复制。发现独立有效副本才对照合并并校验全树。缓存和孤儿目录不作为版本源。

## 取代关系

本 skill 总集取代以下独立 skill（新任务一律从本入口开始）。以下名称只用于识别被取代的历史入口；独立目录的归档位置须在当前电脑实查，需要追溯时从备份读取，不把旧独立入口当作版本源：

- `game-build-engine-identification` → engine-identification
- `cocos-reverse-engineering` → cocos-reverse-engineering（模块）
- `cocos-creator-project-repair` → cocos-creator-repair
- `assetripper-unity-extract` → unity-extract
- `game-skinning-pipeline` → skinning-pipeline
- `blockudoku-cocos-qa` → cocos-qa
- `db2spine-spine38-qa` → dragonbones-spine-convert
- `vision-device-testing`（独立真机视觉验收流程） → vision-device-testing（模块）

外部 Godot/工作室/美术技能**不在取代范围**：由本总集路由、外部技能自持内容与版本，见"外部技能路由注册表"。

## 技能发布与同步

本机维护源为 `D:\skills\game-reverse-engineering`。本次实际发现 11 个有效目录联接，替换维护源即可共享更新，保留现有联接。新机器按 `README-部署说明.md` 和 `env.example` 配置工具路径。文档 `${VAR}` 是路径约定；PowerShell 工具脚本读取 `$env:VAR`，不自动加载 `.env`。

| 当前有效入口 | 路径 |
|---|---|
| 共享 Agents | `%USERPROFILE%\.agents\skills` |
| Codex | `%USERPROFILE%\.codex\skills` |
| OpenCode C / D | `%USERPROFILE%\.config\opencode\skills` / `D:\Config\opencode\skills` |
| DSH | `%USERPROFILE%\.dsh\skills` |
| Trae / Trae CN | `%USERPROFILE%\.trae\skills` / `%USERPROFILE%\.trae-cn\skills` |
| Claude | `%USERPROFILE%\.claude\skills` |
| QwenWork CN | `%USERPROFILE%\.qwenworkcn\skills` |
| WorkBuddy / WorkBuddy AI | `%USERPROFILE%\.workbuddy\skills` / `%USERPROFILE%\.workbuddy-ai\skills` |

各入口的同名技能指向维护源。新机器或未安装的 harness 不属于已验证入口。独立副本先对照，再用 `scripts/validate_skill.ps1 -CompareRoots <各端路径>` 校验；外部资料库只在用户授权发布时更新。

Tool: ---
name: hosted-minigame-harvest
description: Use when 用户要从宿主商店/分发 App（AHA Games 类）采集内嵌小游戏原包体、美术素材和文案，或要从已有宿主 H5 包贯通采集、拆解、自然运行、原版还原与关卡/美术/埋点/广告持续迭代；也适用于现有 H5 游戏的包体、加载与低内存优化，以及小游戏目录化、包体直链发现及按 gameId 或名称批量出库。
metadata:
  version: "1.4.0"
  updated: "2026-11-10"
  created: "2026-10-20"
  author: bai-lian
  tags: [reverse-engineering, host-app-embedded, minigame, h5game, zipgame, storefront, api-contract, bulk-harvest, asset-catalog, adb, root, md5-verify, index-page, h5-restoration, lifecycle, live-ops, package-optimization, loading, low-memory]
  triggers: [小游戏包体, 拉取包体, 即点即玩, 内嵌小游戏, 宿主小游戏, 游戏商店拉取, 批量拉游戏, 小游戏素材, icon hotgame banner, 游戏介绍页, 索引页, 宿主H5还原, 小游戏全流程, 自然截图, 持续迭代, aha games, net.bat.store, watertube, zip game, 重置立项, 竞品调研, 优化方向报告, 关卡参考竞品, 传音用户画像, H5包体优化, 加载优化, 低内存手机]
---

# 宿主小游戏采集与全生命周期

## 执行卡（先用这张卡，再读正文）

**我管什么**：宿主小游戏从**采集、拆解、原版运行到后续迭代的路由与交付闭环**。批量采集仍是本模块的专门执行流程；引擎识别、各引擎解包、玩法和 H5 美术由对应模块负责，不把采集产物当成玩法分析。完整任务读 [端到端生命周期](references/hosted-game-lifecycle.md)；已有包的 H5 原码路线读 [原版还原与持续迭代](references/hosted-h5-restoration.md)。

包体、加载或低内存优化读 [H5 包体与运行优化](references/h5-package-runtime-optimization.md)：先保护当前有效修改并区分成本，再按引用证据裁剪、按目标平台复测；无需重复采集或套用 Cocos 构建。

**范围边界**：Cocos/Unity/Construct/Phaser 等依实际指纹路由；`gameplay-logic-reverse` 的 Cocos 专属方法不能原样套到其他引擎。

**第一步做什么**：先确认用户目标、交付路径、已有输入及授权。**已取得包体**或已有解包时先核验身份、版本、哈希、只读基线与引擎，不重复采集；从 [端到端生命周期](references/hosted-game-lifecycle.md) 的阶段 0/2 进入。缺包且需要采集时才执行采集 S0：确认宿主归属、下载解压/流式形态和包体落点，再按现有采集链路操作。

**做完怎么算完成**：完整任务按 [端到端生命周期](references/hosted-game-lifecycle.md) 各阶段和用户要求收口，区分静态、浏览器、模拟宿主及真实设备/SDK 证据。以下六条是**仅对采集阶段**的门禁（缺任一条按 `BLOCKED` / `NEEDS_CONTEXT` 报），不能反向套给用户已提供包体的任务：

- [ ] 按任务范围确认可用来源、目标身份/版本与形态；只有需要设备缓存或宿主验收时才要求对应设备证据
- [ ] 每个请求的包体已落盘、格式/完整性核查；来源提供官方散列时逐个比对，未提供时记录本地 SHA-256 并标明无法证明与上游一致
- [ ] 对本任务请求的素材按 magic bytes 核验真实格式及后缀；未请求的素材记 N/A
- [ ] 若请求索引页，引用的本地资源均存在且页面无乱码；未请求记 N/A
- [ ] 按目标范围记录清单，含可获得的身份、来源、散列和状态；仅在要求素材编目时提供对应清单，缺失字段如实标注
- [ ] 交付附未知清单（见 `references/unknowns-ledger-template.md`），写明未打通的接口与未覆盖的目标

**红线（不可违反）**

- **采集阶段区分 UI 运行与实际包体获取**：AHA 来源案例中点搜索结果只进流式 WebView、不落缓存；当前宿主先核验是否实际下载。接口或缓存可取时核验来源与散列；自然 UI 操作仍用于后续玩法取证。
- **不许用文件名当 MD5**：仅在可信来源明确提供对应版本的校验值时比对；没有来源校验值时只报告本地身份哈希，不声称与上游一致。
- **不许按 URL 后缀判图片格式**：必须读 magic bytes 定真实格式再决定后缀。
- **采集请求要节流**：按当前服务限制控制速率、观察并退避；AHA 来源案例用间隔 ≥1.2s，非其他接口通用阈值。
- **核对批量端点实际返回条数**：AHA 来源案例 `offline-home` 单次最多返回 20 条，曾采用 6 条/批；当前端点的上限与批量大小须重新验证，避免静默漏项。
- **不碰账号态与支付**：只用匿名可见的目录/详情接口；不提交登录态、不触发下单/支付路径。
- **不把案例字面值当通用**：域名、路径、字段名、gameId、磁贴尺寸一律重新取证（`DO_NOT_COPY_LITERAL_VALUES`）。

**卡住时按顺序读**：

- 全链路如何从现有包进入、按引擎衔接 → [hosted-game-lifecycle.md](references/hosted-game-lifecycle.md)
- H5 原码自然运行、路线验证、关卡/广告/埋点/美术迭代与交接 → [hosted-h5-restoration.md](references/hosted-h5-restoration.md)
- 迭代中建立关卡可视化编辑器、按用户授权委派 DSH 解码、阶段性将可复用经验写回技能 → [iteration-editor-and-delegation.md](references/iteration-editor-and-delegation.md)
- 重置立项要做平台/用户画像/竞品调研与分析报告（md + 带竞品图 HTML），或找可参考关卡的同玩法竞品 → [reboot-market-analysis.md](references/reboot-market-analysis.md)

- 包体减小却加载不快、动态资源能否删、图片/图集取舍、低 RAM 测量、触屏与异步就绪验证 → [h5-package-runtime-optimization.md](references/h5-package-runtime-optimization.md)
- 用户提供匹配 CombiMons SDK 模板或要求参照其 iframe 广告接入 → [combimons-host-sdk-template.md](references/combimons-host-sdk-template.md)；样本 API/参数须重新核验，模拟不等于真实广告
- 不知道接口有哪些端点 → [store-api-contract.md](references/store-api-contract.md) §1「静态挖端点」
- 端点通了但报参数错 → 同文件 §2「错误码驱动的参数爆破」
- 拿到直链但不确定包体/素材对不对 → [harvest-pipeline-and-gates.md](references/harvest-pipeline-and-gates.md)
- 脚本跑不通（中文乱码 / 报 `无法绑定参数"Id"` / 图片打不开）→ [powershell-harvest-pitfalls.md](references/powershell-harvest-pitfalls.md)
- 要判断"本地缓存版 vs 接口最新版" → 本文件「包体版本关系」

全局五步循环与六条铁律见 `references/execution-protocol.md`。

范围：`GENERAL_DEFAULT`（方法） + `CASE_ONLY_AHA`（AHA Games 实测字面值，见 [store-api-contract.md](references/store-api-contract.md) 附录）。

---

## 1. 适用形态判定

宿主 App 内嵌小游戏有三种形态，**先判形态再选路线**：

| 形态 | 判据 | 包体在哪 | 拉取路线 |
|---|---|---|---|
| **A. 下载解压型（zip 包体）** | `files/h5GameCache/`、`files/*Pool/`、MMKV 有 `local_zip_game_manager` / `statistics_zip_game`；缓存目录里每个游戏有 `gameInfo`（含 `pkgs[].uri`） | 宿主 data 目录 + CDN zip | **优先走接口**（见 §2）；接口不通再从 `gameInfo` 收集直链 |
| **B. WebView 流式型** | 当前观察为点播运行，未发现独立下载包 | 已观察到 WebView 资源与入口；是否有其他下发路径未定 | 记录观察范围，继续按可用来源核查；尚未取得独立包时如实记 `NEEDS_CONTEXT` |
| **C. 动态包 + dex 型** | 宿主下发 `*_dynamic.zip` → 内含 `*.apk` → `classes.dex`（Kotlin/Java，非 JS） | 宿主 `files/` + `cache/` | 走 `engine-identification` 的宿主内嵌章节 + jadx；**不是本模块的 zip 包体路线** |

> 形态 A 的关键证据：缓存目录里存在 `gameInfo` 一类的**每游戏元数据文件**，它通常已经写明 `gameId / 包体直链 / md5 / resourceId`。**先读它，再去挖接口** —— 它能直接给出 CDN 直链模板。

## 2. 两条拉取路线

**路线 1（首选）：商店接口直取**
匿名可用的目录/搜索/详情接口通常同时返回**元数据 + 包体直链**。一次请求即可拿到 `bundles[].url/.md5/.size`，不必进游戏、不必点 UI。优点：可枚举"未玩过"的游戏、可批量、与设备状态无关。

**路线 2（兜底）：设备缓存反查**
接口不可用时，遍历宿主 data 目录里的 `gameInfo`（`find <cache> -name gameInfo -exec cat {} \;`）收集 `gameId → 直链` 映射。缺点：只能拿到该设备已缓存的目标，版本代表缓存时取到的包；与当前接口版本的新旧关系需核验。

两条路线的字段含义与契约还原方法见 [store-api-contract.md](references/store-api-contract.md)。

## 3. 端到端阶段（S0–S5）

每一步的通过判据与门禁详见 [harvest-pipeline-and-gates.md](references/harvest-pipeline-and-gates.md)。

| 阶段 | 动作 | 通过判据 |
|---|---|---|
| **S0 目标确认** | 确认目标、请求范围、可用来源和版本；需要设备缓存时再检查设备权限 | 可定位目标和来源，未知形态单列；接口直取不要求设备/root |
| **S1 落点测绘（按需）** | 需要缓存取包或判断已玩状态时查相关落点与账本 | 在权限范围内记录路径与覆盖；接口或用户给定包无需强制设备取证 |
| **S2 契约发现（按需）** | 根据来源和目标查证端点与必要参数 | 已知 ID 仅需足以取目标的接口；需要搜索/枚举才要求发现端点 |
| **S3 发现集** | 关键字搜索 / 推荐流 / 分类 / ID 枚举，汇总目标 gameId 集合 | 目标集合有 ID 或可解析出 ID；"未玩过"有判据 |
| **S4 拉取** | 逐目标取请求范围内的包体、素材和文案；散列可用时比对 | 对适用项执行 G1–G3，来源无散列时保留身份哈希并标明无法上游对比 |
| **S5 编目交付** | 按需求生成清单、索引页、校验报告和未知清单 | 对请求项执行 G4–G6；未请求的素材/索引记 N/A |

**推荐输入优先级**：用户直接给 `gameId` > 给名称（需解析，有同名歧义风险）> 给分类/关键词（需枚举）。**拿到 ID 就不要用名称搜索**。

## 4. 关键判断

**"未玩过"的定义**：`gameId` 既不在宿主的包体缓存里（无对应 `gameInfo` / 缓存目录），也没有游玩账本记录（如 `game_statistics_kv` 的 `game.opened_<id>`、`game.loaded_<resourceId>`）。两个来源都要查，只查一个会漏。

**包体版本关系（容易搞错）**：
- 接口可能返回当前发布包，设备缓存对应设备下载时的包；以版本、元数据和实际哈希取证，不能未经核验断定哪个更新。
- 同一 gameId 在两处的哈希可能不同；差异要登记，不能直接视为损坏或忽略。
- 用户指定的原包/目标版本是基线，不因接口有新版本就替换；需要当前发布版时可与缓存版另作对照。

**素材字段分工**（不同端点给的字段不同，要拼）：

| 素材 | 通常来源 | 字段 |
|---|---|---|
| icon | 详情 / 批量接口 | `iconPictureLink` |
| **hotgame** | **批量接口（offline-home 类）** | `hotGameImageLink` |
| banner | 详情 / 轻量详情 | `banner` |
| theme | 详情 | `themePictureLink` |
| preview（动图） | 详情 | `imageLink` |
| 文案 | 详情 | `description`（一句话）/ `introduction`（详情）/ `tags` / `source`（开发商） |

> AHA 来源案例的 hotgame 在批量接口取得；仅在用户请求该素材且当前接口证据表明需要时查询对应端点。不要把案例端点或字段当成所有宿主的必经条件。

## 5. 交付物形态

```
<Root>\
  index.html              索引页（搜索 + 分类筛选，本地图片，无外链）
  manifest.csv/json        原包体清单（id/名称/直链/md5/大小/状态）
  art_manifest.csv         素材 + 文案清单（含开发商/评分/分类/标签）
  <gameId>_<安全名>\
     <安全名>.zip           原包体（未解压、未修改）
     gameInfo.json          该包元数据
     art\ icon.* hotgame.* banner.* theme.* preview.*
```

索引页每张卡片应含：**文件夹名**（原文要求，便于和磁盘对账）、icon、banner/hotgame/theme/preview、名称 + gameId、分类/评分/包体大小、开发商、`description` + `introduction`、标签、原包体文件名 + MD5 + 在线入口。

## 6. 本模块文件

| 文件 | 内容 |
|---|---|
| [hosted-game-lifecycle.md](references/hosted-game-lifecycle.md) | 采集、拆解、原版自然运行、路线决策、持续迭代到验收的端到端分阶段路由 |
| [hosted-h5-restoration.md](references/hosted-h5-restoration.md) | 现有 H5 包的原码开发、关卡/埋点/宿主接口、美术替换及证据交接；含 Construct 2 案例边界 |
| [h5-package-runtime-optimization.md](references/h5-package-runtime-optimization.md) | 可迁移的当前版本保护、资源可达性、发布裁剪、加载对照、低内存与生命周期证据；项目数值不作通用预算 |
| [reboot-market-analysis.md](references/reboot-market-analysis.md) | 宿主小游戏重置立项：平台/用户画像/竞品调研分析流程、报告输出规范、踩坑纠错与关卡参考竞品筛选法 |
| [combimons-host-sdk-template.md](references/combimons-host-sdk-template.md) | CombiMons 模板父页面/iframe 广告契约、适配、风险与分层验收；仅匹配模板时使用 |
| [store-api-contract.md](references/store-api-contract.md) | 端点静态挖掘法、错误码驱动的参数爆破、AHA 实测完整契约（`CASE_ONLY_AHA`） |
| [harvest-pipeline-and-gates.md](references/harvest-pipeline-and-gates.md) | S0–S5 细则、素材字段分工、六道门禁 G1–G6 与校验脚本行为 |
| [powershell-harvest-pitfalls.md](references/powershell-harvest-pitfalls.md) | 实测六坑：UTF-8 BOM、单字母函数名被别名抢占、Latin-1 乱码、批量上限、混合图片格式、CSV 转义 |
| [harvest_store_pull.ps1](scripts/harvest_store_pull.ps1) | 通用拉取器（按 ID 或名称，含 MD5 校验与分批复用） |
| [harvest_build_catalog.ps1](scripts/harvest_build_catalog.ps1) | 通用索引页生成器（按 `artFiles` 解析真实后缀） |
| [harvest_validate.ps1](scripts/harvest_validate.ps1) | 门禁校验器（G1 包体 magic / G2 MD5 / G3 素材格式 / G4 引用完整 / G5 乱码），非零退即失败 |
| [landing-log.md](references/landing-log.md) | 落地记录（每次里程碑追加一行） |

## 7. 与相邻模块的衔接

- **上游**：`engine-identification` 的「宿主 App 内嵌功能」章节 —— 用来确认前台归属、区分形态 A/B/C。
- **下游（包体到手后）**：
  - 已有 H5 包做原版自然取证、持续迭代与路线评估 → [hosted-h5-restoration.md](references/hosted-h5-restoration.md)；H5 美术换皮 → `h5-canvas-reskin`，按实际授权区分纯美术与代码/UI 修改
  - 解包/解密/资源恢复 → `cocos-reverse-engineering`（`cc.config.json`、`HEK:`、`.jsc`）或 `unity-extract`
  - 玩法/算法/远程开关 → `gameplay-logic-reverse`
  - 美术换皮 → `skinning-pipeline`（本模块的 `<id>_<名>/art/` 是天然输入）
  - 竞品/策划对标 → 交付物可直接作为对标素材库
- **并行**：`vision-device-testing` 的设备采集边界（本模块只拉取公开目录资源，不采集账号态与隐私数据）。

Tool: # 休闲游戏通用品类定义

状态：初始知识指南。它用于补齐尚无专门指南的品类，也用于混合玩法的共同约定；不代表这些玩法已经在本项目完成成品验证。

## 先把规则说清楚

- 用一句话定义玩家反复执行的动作、反馈和下一次行动的动机；区分一局内循环与跨局成长。
- 列出最小状态：局面、当前阶段、目标、计分或资源、随机状态，以及需要持久化的进度。表现节点和动画时间不充当唯一状态来源。
- 列出合法输入、每种输入造成的完整状态变化、结束条件和异常输入的处理。明确是否有失败、限时、步数、撤销或重开；没有这些机制就不附加相应要求。
- 混合玩法先确定主循环和各子系统的交接点，再按需要读取其他品类指南；避免同时照搬不同品类的胜负条件。

## 原型必须决策

目标平台与输入方式、单局时长目标、内容是固定关卡还是程序生成、随机公平性、暂停/离线规则、进度保存边界，以及本轮明确不做的功能。暂定值标为假设，并写明通过哪次试玩或测试决定是否保留。

## 通用不变量与内容

一次动作只提交一次结果；无效输入不破坏状态；结算和奖励不重复；切换局面后旧异步结果不生效。仅对实际存在的资源、道具或棋盘定义守恒、上下界和合法结构，不把排序的球数守恒用于所有游戏。

内容表记录目标、可用动作或资源、难点、预计时长和引入的新机制。教程、普通局和边界局至少各有可执行样例。用具体指标描述难度，不能只用关卡编号或随机种子表示难度。

## 最小验收证据

规则层覆盖一个完整循环、非法输入和结束边界；真实界面完成开始、核心动作、反馈、结算及再来一局。记录内容样例、实际命令、源码指纹和目标视口。存档、随机性、后台恢复、撤销等只在产品包含时测试，并写明未覆盖设备与主观体验。一个案例通过不能证明整个品类可交付。

Tool: # Web 交付共同约定

这是当前工作流的工程契约，适用于已启用的 Cocos Web 和 Canvas Web 配置。它统一交付接口，具体品类规则与渲染实现由项目决定。

## 工程边界

- 规则：用可独立执行的简单数据与函数描述动作和状态；随机行为可通过种子或注入随机源复现。
- 表现：根据已提交状态绘制；动画、音频和提示可以异步执行，但不能成为唯一事实来源。旧局回调和已销毁对象不能影响新局。
- 输入：把实际指针坐标转换到游戏坐标，明确拖拽取消、重复触发和动画期间允许的动作；触控目标在实际 CSS 像素下测量，检查相邻命中区重叠。
- 资源：路径相对于构建入口可解析，界面不依赖开发机绝对路径；记录来源、实际用途和文件哈希。使用引用素材不自动意味着拥有商业授权。
- 存档：仅持久化产品需要的状态，验证版本、结构和业务不变量。写失败应有持续可见反馈，只有后续真实写成功才清除；无存档需求的游戏不必引入存档系统。

## 固定的交付接口

工程提供 `npm run build`、`npm test`、`npm run check`：依次承担构建、规则/数据测试以及浏览器集成验收。`check` 应真实启动产物、执行交互并以非零退出码报告失败，不能只返回成功文字或复述单测。输出入口为 `dist/index.html`，相关脚本和资源随构建一起交付。

浏览器检查服务应在隔离端口启动并在结束后关闭，或者使用显式传入的预览地址；不依赖开发机上碰巧常驻的服务。锁定依赖并写出清洁安装/构建步骤；引擎源码、外部资源与构建缓存的获取方式必须可追溯。

## 四阶段文件契约

当前项目工作区的报告分别是 `workflow/prototype.md`、`workflow/art.md`、`workflow/code.md` 和 `workflow/test.md`。美术阶段生成 `workflow/art-manifest.json`，使用 `{"assets":[{"path":"…","sha256":"…","usage":"…","source":"…"}]}` 交接真实非空文件及其哈希、用途和来源。资源型方案至少包含一份图像、音频、字体、模型或动画资源。

程序化视觉方案在清单顶层设置 `"mode":"procedural"`，可交接实际的设计文档、配置或生成代码，例如 `.md`、`.json`、`.js` 文件；清单和所列文件均不能为空，无需人为制造一份 SVG 来满足交接。设计文件本身不证明画面已完成：下游必须按方案集成并真实运行，以实际呈现、截图和交互检查验证视觉结果，不能将不存在的截图或未执行的生成代码标为已完成画面。

下游读取已确认报告和清单，保持已确认资源内容一致；需要改变上游决策或资源时返回对应阶段重新确认。上游重跑后，原下游确认不能代替新的验证。

## 验收归属与范围

代码及测试阶段在最终源码/资源修改后真实执行三条命令；从检查点恢复后按当前尝试重新验证。记录命令、退出码、源码指纹、浏览器/视口和失败结果；只修改报告不等于重新执行。规则测试按品类决定，不能把 Ball Sort 的求解器、撤销和球数守恒强加给其他玩法。

区分模型写入、引用资源、构建输出和已存在文件；以真实工具事件与产物为依据。截图证明特定画面，自动化交互证明特定行为，均不能代替未执行的真机测试或真人体验评价。

Tool: # 原生 Web 技术配置

适用范围：使用 HTML、CSS、ES 模块、DOM/SVG/Canvas 的轻量 H5。选择配置只确定执行契约，不证明当前项目已经生成或通过验收。

## 选择最简单的表现方式

- 棋盘、标记、宝石与几何图案适合 SVG；文本、弹窗、设置与编号按钮优先 DOM 语义；需要持续重绘的场景再用 Canvas。
- 原型说明采用哪一种或怎样组合，不把 SVG 称为 Canvas，也不伪造 Cocos 运行时。
- 规则函数只处理可序列化状态与动作，随机源由外层传入。表现与音效只读已提交状态，不能决定胜负或重复扣除资源。
- 异步动画、AI等待、暂停与视图切换共享清楚的生命周期；新局不能继续执行旧局计时器。

## 工程和交付

遵循 `framework/docs/web-common.md`：提供 `npm run build`、`npm test`、`npm run check`，入口 `dist/index.html`，所有资源相对路径。简单工程可以用短 Node 脚本复制本次源文件，不必引入打包框架。

需要依赖时使用本工作流明确提供的准备工具；不要通过验证脚本绕过工具边界安装软件、读取其他项目或发布到外部目录。没有安装或浏览器能力时如实报告，不把模拟测试写成真实运行。

用户要求小于10MB时，同时计算部署静态目录和完整工程ZIP的压缩前/后字节；明确不包含可由锁文件重建的开发依赖缓存。`reference-inputs/` 仅用于研究，不进入 dist；不得为了节省包体把必需资源移到外部CDN后声称离线完整。

## 验证

- 浏览器真实加载构建，再通过鼠标/触摸/键盘完成开始、核心动作、结算与重开；不能注入胜利状态替代完整循环。
- 检查桌面与移动视窗、无横向溢出、足够大的主要触控目标、弹窗焦点与减少动态效果偏好。
- 检查无失败资源和错误MIME，嵌套部署路径仍能载入；在正式提交状态后存档，坏档与写失败要明确反馈。
- 规则单测与浏览器操作的覆盖范围分别记录；截图仅证明该画面，模拟手机不等于实体真机。

新图像、SVG、程序美术与音效均记录真实路径、来源、用途与SHA256；如果复用了已有资产，标为引用而非模型新生成。

Tool: BallSort工程拆解_2026-10-01/
BallSort竞品拆解_2026-10-01/
IAA选品HTML集/
mcp-inputs/
skills/
公司skill整合/
AI: [{'name': 'read_skill_resource', 'args': {'path': 'game-reverse-engineering/references/execution-protocol.md', 'offset': 0, 'limit': 14000}, 'id': 'call_uI1JrUQnECrLa20AtedsTsmQ', 'type': 'tool_call'}, {'name': 'read_skill_resource', 'args': {'path': 'game-reverse-engineering/references/global-rules.md', 'offset': 0, 'limit': 16000}, 'id': 'call_vGP8DyaPAABAkrTzXTobi7Y7', 'type': 'tool_call'}, {'name': 'read_skill_resource', 'args': {'path': 'game-reverse-engineering/modules/hosted-minigame-harvest/references/harvest-pipeline-and-gates.md', 'offset': 0, 'limit': 14000}, 'id': 'call_lWyMbo9oI5SnTKcniMkGe2qP', 'type': 'tool_call'}, {'name': 'ls', 'args': {'path': '/scripts'}, 'id': 'call_nyeObLVoyzmCada0eEWPSU8G', 'type': 'tool_call'}, {'name': 'ls', 'args': {'path': '/evidence'}, 'id': 'call_yrItXtqx5s0jN8L2PQCQJeFW', 'type': 'tool_call'}, {'name': 'ls', 'args': {'path': '/reference-inputs'}, 'id': 'call_iiSglohYfxU8Wq9uOF43Ajj2', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/README_R3_ANALYSIS.md', 'offset': 0, 'limit': 140}, 'id': 'call_6OoDpVAJZGyhDnE03mO2VzoP', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/README_R4_ANALYSIS.md', 'offset': 0, 'limit': 140}, 'id': 'call_hgL8IjO03V5mMiWufm9rwBD5', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/README_RUNTIME_ANALYSIS.md', 'offset': 0, 'limit': 140}, 'id': 'call_stWSMBYqOgJUuIgavW1mMagM', 'type': 'tool_call'}, {'name': 'ls', 'args': {'path': '/releases'}, 'id': 'call_uNtBAkFho9wskS1tjev7CyMn', 'type': 'tool_call'}]
Tool: # 执行协议（任何任务都按这五步走）

**这是本总集的唯一执行入口协议。** 命中任何游戏逆向 / 重建 / 二开任务，先走完下面五步，再去读模块正文。范围：`GENERAL_DEFAULT`。

不要通读整个技能包。按表定位，读一份，做一步，再决定下一步。

## 五步循环

| 步 | 动作 | 通过判据（做到才算进入下一步） |
|---|---|---|
| **1 定位** | 读根 `SKILL.md` 的「任务意图快速分发」表，按用户原话命中对应行 → 得到模块名与第一个动作 | 能用一句话说出：「任务是 X，走模块 Y，第一步是 Z」 |
| **2 读执行卡** | 打开 `modules/<模块名>/SKILL.md`，先只读顶部「执行卡」 | 能复述该卡里的「第一步」和「做完标准」 |
| **3 做第一步** | 只做执行卡写的第一个动作，不发散、不预读其他模块 | 产生了执行卡要求的第一份产出（清单 / 基线 / 证据 / 备份） |
| **4 按需读参考** | 从模块的「参考文件索引」里挑**当前卡点对应的那一行**，只打开那一份 | 卡点有解，且能指出具体做法在哪一节 |
| **5 收口** | 跑模块「做完标准」+ 全局交付门禁 | 完成判据全绿，且交付物含未知清单 |

## 铁律（违反即返工，无例外）

1. **一次只走一个模块。** 任务跨模块时，按第 1 步的表逐行叠加，不要「都看一眼再决定」。
2. **没有证据不写结论。** 包内字符串、桥接日志、模拟器画面都不是运行时证明；证据等级见 `references/global-rules.md`。
3. **案例字面值不许复制。** 包名、域名、appId、签名、版本号、路径、设备序列号、Trait/事件名、hook 偏移、资源数量、时间阈值一律重新取证，清单见 `references/scope-map.md` 的 `DO_NOT_COPY_LITERAL_VALUES`。
4. **先备份再改动。** 改文件前备份；动服务、配置、构建产物前先说副作用和风险。
5. **交付必附未知清单** `references/unknowns-ledger-template.md`；三条主链路（Godot 迁移 / 换皮 / SDK 替换）另附各自义务清单。
6. **失败就报失败。** 不确定写「不确定」，缺条件写「缺什么」，不写没有证据的「已完成」。

## 卡住时（按顺序试，别跳）

1. 回模块「执行卡」的**红线**，确认没踩线。
2. 读模块「参考文件索引」里标 `GENERALIZED_PATTERN` 的那一行（可迁移的判断方法）。
3. 读 `references/global-rules.md` 的对应边界：解密边界 / Android JSB 边界 / 采集负面清单 / 工具环境。
4. 还是无解 → 登记到未知清单，写明「缺什么才能继续」。**不要编答案。**

## 报告状态只用这四个词

| 状态 | 含义 |
|---|---|
| `PASS` | 有落盘证据，且证据等级达到该任务要求 |
| `FAIL` | 有证据证明不成立，并写清反例 |
| `BLOCKED` | 缺权限 / 环境 / 设备 / 素材，写明缺哪一项 |
| `NEEDS_CONTEXT` | 缺项目事实（owner、包身份、版本谱系），写明要重新取证什么 |

## 需要走全链路时

首次做完整逆向工程时按实际引擎和用户目标选择适用阶段：Cocos/Unity 相关完整链路参考 `references/end-to-end-pipeline.md`；宿主小游戏从采集到拆解、还原和持续迭代参考 `modules/hosted-minigame-harvest/references/hosted-game-lifecycle.md`，已有包从现有输入进入。并非所有游戏都需要 prefab、Cocos QA、SDK 替换或真机；用户要求的验收不可跳过。每阶段仍回到本文件的五步循环。

Tool: # 全局规则（证据 / 边界 / 环境 / 门禁）

> **何时读我**：任何取证、换皮、二开任务动手之前。
> **读完能做到**：按全局证据规则分清证据等级与版本角色、守住原版 owner 与稳定边界提交，并知道格式解密边界、环境实时发现要求和最小交付门禁。
> **范围**：`GENERAL_DEFAULT`

本文件从根 `SKILL.md` 拆出，属于 `GENERAL_DEFAULT`（BlockMaster 专属规则单独见 `references/blockmaster-case-rules.md`，属 `CASE_ONLY_BLOCKMASTER`）。任何取证、换皮、二开任务在动手前先读一遍本文件。

## 全局证据规则

1. **先找真实执行路径。** APK 中存在文件或字符串，不证明运行时使用它；桥接调用或 `dispatch` 日志，也不证明广告、埋点或远端平台成功。
2. **分清证据等级。** 静态结构、脚本测试、模拟器、真机画面/日志、网络抓包、平台后台确认是不同等级，报告不得互相替代。
3. **分清版本角色。** 当前工程的直接重打包基底优先决定行为；旧版 APK、历史抓包、AB 快照用于对照，不能混称当前原版。BlockMaster 的 10.4.7/9.5.0 关系属于 `CASE_ONLY_BLOCKMASTER`（见 `references/blockmaster-case-rules.md`），其他项目必须自己重建版本谱系。
4. **保留原版单一所有者（owner）。** 视觉、输入、广告结算等生命周期问题，先找到原版负责 show/hide/restore/commit 的唯一 owner 和事件顺序。禁止用全局扫节点、遍历所有 proxy、清空对象池、任意延迟回调等方式覆盖原逻辑。
5. **异步只准备，稳定边界才生效。** 代码、bundle、材质和 Trait 可以后台加载，但不得在拖拽、预消除、动画、广告回调等进行中途热启停。只在原代码证实的稳定边界提交（commit），例如 `new_game` 或对应动画结束。
6. **一个事件、一个 owner、一次提交。** 同一清屏 epoch 只能提交一次最终材质/颜色/效果组；特殊材质不得被后到的普通配色覆盖。
7. **不把体验修复变成流程阻塞。** Replay 第一条新局事件立即放行，后台准备不得成为 awaited gate；广告回调只结算一次并回到原游戏路径。
8. **保留可回退路径。** 先做最小补丁，维护最后已知良好版本和版本差异矩阵；出现新回归时先与原版 owner 和最后良好版本比对，不继续叠加补丁。
9. **保护器不得变成第二套玩法算法。** 可解性、越界或崩溃保护只在原版输出确实无效时做最小后验修复；判定语义必须与原版 solver 一致。除功能正确性外，还要比较保护器触发率、候选分布和极端形状频率，防止"零死局但玩法失真"。
10. **交付必附未知清单。** 未解决问题、缺失的权限与环境、矛盾证据按 `references/unknowns-ledger-template.md` 登记并在交付报告附带。三条主链路另按各自模块的义务清单模板逐条关闭义务（`modules/godot-migration-port/references/obligation-ledger-template.md`、`modules/skinning-pipeline/references/obligation-ledger-template.md`、`modules/sdk-replacement/references/obligation-ledger-template.md`）；静态候选与未验证的推断不得关闭义务。

BlockMaster V123/V124 的完整反例、根因和验收门禁见 `modules/gameplay-logic-reverse/references/blockmaster-v123-v124-lifecycle-regression.md`。

## 格式与解密边界

- Cocos/Unity 指纹只用于路由；外层 Java/Kotlin 壳不代表游戏本体引擎。
- `.jsc`、HEK、AFFA 是不同层。**先读头、版本字节和真实加载器，不得把所有 `HEK:` 文件都当作 v03 XOR。** 现有 `decrypt_v03_resources.py` 只适用于已确认的 v03；其他版本优先复用原生加载器或已验证的项目专用解密链，并保留原始密文副本。
- 资源"在包内"不等于运行时可达。还要验证索引、版本、依赖、Trait 映射、配置/handler、监听器、对象池和实际渲染层。
- 不重新分发无授权的原始游戏资产、密钥或用户数据；交付以脚本、映射、差异、验证报告和可复现步骤为主。采集行为同时遵守 `modules/vision-device-testing/references/collection-boundaries.md` 的负面清单：凭据、Cookie、授权头、原始网络体与用户隐私数据不采集、不留存、不入交付。

## Android Cocos JSB 通用边界（GENERAL_DEFAULT / GENERALIZED_PATTERN）

- 主 assets JS、Seed/remote patch、设备 `files/patch` 可能是不同执行副本；先用哈希和标记确认当前实际入口。
- 不粗暴禁用 `jsb.reflection.callStaticMethod`、全部远程加载或全局网络。只隔离已确认的原厂连接，并按调用契约返回 schema-compatible 本地结果。
- 引导状态优先读取原游戏持久化进度，残留 UI 节点只能辅助。任何"前 N 次不触发"都必须由当前项目代码或产品规则证明。
- 动态视觉资源启用必须同时满足主资源与配套配置/handler/pool 就绪。未就绪只能延期到下一稳定边界，不能本轮晚到覆盖。
- 低端机降级应减少粒子数量、并发、时长或分辨率；不得直接关闭整组 Trait，也不得把加载/启用放到触摸和清屏热路径。
- 广告供应商、Banner、奖励/插屏、埋点平台和原厂隔离分别取证。广告与埋点最终结论必须在真机网络环境验证。
- QA/debug 签名包仅用于验收，不等同正式发布包。安装后核对设备 APK 哈希、版本、ABI、签名与本地候选一致。

## 工具与环境规则

模块中记录的本机路径、版本号、设备序列号和历史检查数量都只是案例或默认值。每次任务开始先实时发现并验证：

- 可用 Python/Node/Java/Android SDK/Cocos Creator/adb 路径与版本；
- Godot 可执行文件与版本（重建场景基线：本机 `${GODOT}`，skills 声明 4.3+ 兼容）；
- 当前连接设备、ABI、Android 版本、包名和签名；
- 当前 Git 分支、HEAD、工作树脏改和实际构建基底；
- 当前 APK 的 SHA-256、zipalign、签名、versionName/versionCode。

不要把固定 Python 补丁版本、固定检查数量或模拟器固定端口等历史值写成通用前置条件。下表只是本机历史案例默认值，不是前置条件：

| 工具 | 案例路径 | 用途 |
|---|---|---|
| Cocos Creator 2.4.13 / 3.8.7 | `${COCOS_2X}\` / `${COCOS_3X}\` | 构建/QA |
| AssetRipper GUI Free | `${ASSETRIPPER}\` | Unity 提取 |
| Il2CppInspectorRedux / UnityPy | `${IL2CPP_INSPECTOR}\` / `${PYLIBS}\` | IL2CPP 反编译 / Unity 资产提取 |
| Android SDK / NDK / JDK 17 | `${ANDROID_SDK}` / `${ANDROID_NDK}` | Android 打包 |
| MuMu 12 | `F:\Program Files\Netease\MuMu Player 12\`（adb 端口以实测为准） | 模拟器 QA |
| Godot 4.6.2 stable | `${GODOT}` | Godot 重建/迁移目标引擎 |
| 逆向资产参考 | `E:\download\sudoku-re\`、`E:\Gameprogram\Sudux`、`E:\Gameprogram\Blockudoku` | 素材复用/回归 |

测试数据：合成夹具与全链路 QA 证据见 `modules/skinning-pipeline/references/test-fixtures.md`；生成合成夹具 `python modules/skinning-pipeline/scripts/skinpipe.py fixtures --output "<dir>"`；只读真实数据（不修改）`E:\download\sudoku-re\assets-export\`。

## 仓库内脚本清单

以下脚本/参考此前长期只存在于维护源（未随早期副本分发），现已全部纳入本仓库，按模块目录存放；任何旧副本缺失时从本仓库/Maintenance 源同步，不要凭空重写加密或解码逻辑：

- `modules/cocos-reverse-engineering/scripts/`：`decrypt_jsc.py`（XXTEA 解密 .jsc，与 xxtea-node 全缓冲+includeLength 语义一致）、`decrypt_v03_resources.py`、`pkm_to_png.py`（ETC1 PKM→PNG，ETC2 明确报错）、`restore_skeleton_data.py`、`verify_assets.py`。
- `modules/gameplay-logic-reverse/scripts/`：`extract_js_from_heap.py`、`extract_algo_traits.py`、`extract_decorator_registry.py`、`gen_remote_manifest.py`、`download_remote_trait_bundles.py`、`associate_trait_dirs.py`、`trait_dir_evidence.py`、`build_trait_acceptance.py`、`gen_acceptance_report.py`、`frida_capture_eval.py`。
- `modules/sdk-replacement/scripts/`：`capture_network_evidence.py`、`scan_original_sdk_surfaces.py`、`prepare_offline_seed.py`、`generate_seed_copier.py`、`verify_vendor_isolation.py`、`gen_sdk_acceptance_report.py`。
- 参考：`modules/cocos-reverse-engineering/references/android-jsb-reskin-pitfalls.md`（10.4.7 换皮+SDK 注入踩坑，V30-V35 案例的前置阅读，`CASE_ONLY_BLOCKMASTER`）。

## 最小交付门禁

- 变更前有失败证据；变更后有针对根因的自动测试或静态门禁。
- 交付报告附带未知清单；未闭合义务、已豁免项与矛盾证据逐条列出，不写无证据的"已完成"。
- 对高风险运行时改动执行冷启动、Replay、新局、普通消行、清屏、引导、特殊材质、广告前后恢复和长时稳定性矩阵。
- 网络类结果明确区分模拟器、真机日志、PCAP 和平台后台。
- Git 只纳入源码、生成器、测试、配置快照和报告；排除 APK、密钥、反编译树、缓存、临时文件、设备日志和截图，除非用户明确要求。

## 本地补充工具入口（8.5.1）

- `modules/cocos-mcp-channel/scripts/start_cocos_mcp.ps1`：Creator 3.8.x MCP 探测/启动，正式连通用 get_editor_state 核对。
- `modules/sdk-replacement/scripts/extract_transsion_sdk_pack.py`：传音素材脱敏回收，配套接口示例在该模块 assets/transsion。
- `modules/sdk-replacement/scripts/generate_seed_copier.py`：接口与完成标记合并，布局见 `modules/sdk-replacement/references/seed-copier-generation.md`。
- `scripts/resolve_environment.ps1`：工具路径读 `$env:VAR` 并验证；ANDROID_NDK 是版本目录，SPINE_VIEWER/ASSETRIPPER/GODOT 是完整文件；只设 .env 不生效。

Tool: # 拉取流水线与校验门禁（S0–S5 + G1–G6）
> **何时读我**：契约已经打通，需要按阶段把"包体 + 素材 + 文案 + 索引页"真正落地并验收时。
> **读完能做到**：按 S0–S5 推进，并用 G1–G6 六道门禁客观判定"这一批到底算不算拉全了"，把失败项定位到具体阶段而不是笼统说"失败了"。
> **范围**：以下完整 S0–S5 和 G1–G6 以“批量包体 + 素材 + 文案 + 索引”任务为例；对用户实际未请求或无法适用的项标记 N/A，不以未要求的素材、发现端点、设备 root 或上游未提供的哈希阻断单包采集。来源有官方哈希必须核对；没有时保留本地 SHA-256 并明确无法证明上游一致。AHA 端点名、字段、限流、批量上限和示例数值仅为案例，当前来源重新核实。

---

## S0 目标确认与形态判定

| 动作 | 命令 / 判据 |
|---|---|
| 宿主是谁 | 桌面图标名 → 点击 → `dumpsys window \| grep mCurrentFocus` 拿包名；`dumpsys package <包名>` 拿版本 |
| 形态 A/B/C | 见 `SKILL.md` §1 表；**A 型的决定性证据是"缓存目录里有每游戏元数据文件"** |
| 设备能力 | 模拟器/真机是否 root：`adb root` → `adb shell id` 看是否 `uid=0` |

`root` 只影响**路线 2（读 data 目录）**；路线 1（接口直取）**不需要 root、不需要设备**。

## S1 落点测绘

仅当任务需要设备缓存或判断“未玩过”时，按权限与实际宿主查相关落点；接口直取或用户已给包体不要求设备。来源案例曾检查以下位置：

```
/data/data/<宿主包名>/files/            # 包体缓存 + MMKV 配置
/data/data/<宿主包名>/databases/        # 有的宿主把账本放这
/sdcard/Android/data/<宿主包名>/files/  # 原生 APK / 大型资源落点
```

**仅在需要且可访问时查找的三类案例文件**：
1. **每游戏元数据**（案例名 `gameInfo`）：直接给 `gameId / 包体直链 / md5 / resourceId`。定位：`find <cache> -name gameInfo`
2. **游玩账本**：MMKV / DB 里的 `game.opened_<id>` 一类键。
3. **zip 游戏管理器状态**：MMKV 名常含 `zipGame` / `h5GameCache`。

> MMKV 不是文本，用 `strings <file>` 先看键名，够用；要读值再上 MMKV 解析或 protobuf walk。

## S2 契约发现

见 `store-api-contract.md`。已知 ID 时只需能取得目标的必要端点；只有需要搜索或枚举时才需相应发现接口。

## S3 发现集与"未玩过"判定

| 输入 | 处理 | 风险 |
|---|---|---|
| 用户给 `gameId` | **直接打详情**，不做名称解析 | 无 |
| 用户给名称 | 打搜索端点，按 归一化精确 → 双向包含 → 首位 三级降级 | **同名歧义**：案例中某名称全站不存在，只能落到最相似项 → 必须标注 `FUZZY` 并请用户确认 |
| 用户给分类/关键词 | 分类端点 + 搜索 + 推荐流多轮取并集 | 推荐流每次随机，需多轮；**并集 ≠ 全站目录** |

**"未玩过"判据（两个来源都要查）**：

```
未玩过 = 不在包体缓存里（无对应 gameInfo/缓存目录）
      且 不在游玩账本里（无 game.opened_<id> / game.loaded_<resourceId>）
```

只查缓存会漏"玩过但缓存被清"的游戏；只查账本会漏"下载了没玩"的游戏。

## S4 拉取

### 包体

```
对每个目标：
  url / 可用散列 / size ← 当前来源字段（例如 AHA 的 bundles）
  若本地已有文件且可与来源散列核对一致 → 可复用（CACHED）
  否则下载到独立临时文件 → 校验归档 → 来源散列可用时比对
  相等 → 来源散列一致；不等 → 保留诊断并标记 MD5_MISMATCH，不覆盖已有有效包；来源未提供散列时记录 SHA-256，不称上游一致
```

### 素材

五个位置各自独立取（缺就跳过，不报错中断）：

| 文件 | 字段 | 备注 |
|---|---|---|
| `icon.*` | `iconPictureLink` | 详情或批量接口 |
| `hotgame.*` | `hotGameImageLink`（案例） | AHA 案例中在批量接口取得、单次上限 20；当前来源的端点和限制需重新取证 |
| `banner.*` | `banner` | 详情接口 |
| `theme.*` | `themePictureLink` | 详情接口 |
| `preview.gif` | `imageLink` | 动图，可能是 `.gif` |

保留原始 URL 的 query，除非已确认当前字段是非必要提示；签名、鉴权或版本参数可能依赖 query。

### 文案

`description`（一句话）+ `introduction`（详情）+ `tags` + `source`（开发商）+ `category/rate/byteSize`。

## S5 编目交付

产出四件：`manifest.csv/json`、`art_manifest.csv`、`index.html`、校验报告（+ 未知清单）。

**索引页必须做到**：
- 每卡片含**文件夹名**（便于与磁盘对账）、icon、banner/hotgame/theme/preview、名称+id、分类/评分/大小、开发商、两段文案、标签、包体文件名 + MD5 + 在线入口
- **全部图片为相对路径本地引用**（`src="http..."` 计数必须为 0），离线可开
- 带搜索框 + 分类筛选（74 张卡片量级下人工翻页不可用）
- 图片后缀**从 `artFiles` 清单解析**，不硬编码 `.webp`

---

## 门禁 G1–G6（按请求和来源能力适用）

| 门禁 | 判据 | 不过说明什么 |
|---|---|---|
| **G1 包体可读** | 所请求的 ZIP 检查魔数、归档结构与解压/完整性；非 ZIP 按实际格式核查 | 排除错误页和可检测的截断；不能仅凭头两个字节证明完整 |
| **G2 包体一致** | 来源提供可信校验值时，对应算法逐个比对；没有时记 N/A 并单独记录本地 SHA-256 | 哈希不一致可能是版本或下载错误；未提供来源哈希无法证明一致 |
| **G3 素材真实** | 每张图按 magic bytes 属于其**后缀声明的格式**（webp=`RIFF..WEBP`、jpg=`FF D8 FF`、png=`89 50 4E 47`、gif=`GIF8`） | CDN 无视后缀返回了别的格式 → 必须改名 |
| **G4 引用完整** | 索引页 `src` 引用的每个本地文件都存在，缺失 = 0 | 清单与实际文件不同步 |
| **G5 无乱码** | 页内替换字符 `U+FFFD` = 0，且 Latin-1 乱码对 = 0 | 抓取时按 Latin-1 解了响应体 |
| **G6 编目齐全** | 所请求清单覆盖目标，记录可得身份、来源、状态和校验值；来源无官方哈希标“未提供” | 防止静默漏项；素材清单未请求时记 N/A |

**判定优先级**：有来源散列时 G2 不一致即未通过一致性校验；没有来源散列时 G2 为 N/A，只报告本地身份哈希，不能称来源校验通过。G3–G6 仅适用于请求了相应素材、页面和编目的任务；适用项失败必须如实报告，其他项不凭空增加。

### 现有校验脚本的能力边界（必须单独补验）

`modules/hosted-minigame-harvest/scripts/harvest_validate.ps1` 面向完整批量索引；它当前的 G1 只检查 ZIP 的 `PK` 文件头，**不验证 ZIP 中央目录、解压或 CRC**；G2 对空 `md5` 字段直接跳过，但总输出仍可能写 `ALL GATES PASS`。它还依赖批量 `manifest.csv` 和 `index.html`，不适合直接作为单包无索引任务的完整验收。

因此：通过该脚本只证明它执行了哪些具体检查，不能声称包体完整或上游哈希一致。另用适配当前格式的归档完整性检查，对来源提供的官方哈希逐个比对；未提供官方哈希时记录本地 SHA-256 并标明缺口。单包按请求范围编目，不为适配该脚本虚构素材、索引或 MD5。脚本报非零时保留日志与失败项。

## 失败分类与下一步

| 现象 | 通常是 | 下一步 |
|---|---|---|
| 详情端点 404 / `game not found` | gameId 不存在或已下架 | 核对 ID 来源；记为 `NOT_FOUND` |
| 对象没有 `bundles[]` | 可能是其他字段、下发路径、流式或原生形态 | 查当前契约和其他来源；证据不足时记未确定，不能直接排除目标 |
| 连续多请求失败 | 可能限流，也可能是网络或鉴权问题 | 先看状态码和实际证据，再按当前来源限流与退避；来源案例间隔 ≥1.2s |
| 批量接口返回数 < 请求数 | 可能存在静默上限或部分失败 | 核对当前服务与逐项状态；来源案例上限 20、曾用 6/批，不应直接照搬 |
| 图打不开 | 后缀与真实格式不符 | 跑 magic bytes 改名（G3） |
| 中文变 `ä¸æµ·` | 响应体按 Latin-1 解码 | 见 `powershell-harvest-pitfalls.md` 坑 3 |

## 交付时的未知清单模板项（本模块常用）

- 未打通的端点及其**影响面**（例：分类全量枚举不可用 → 目录覆盖不全）
- 本批是"抽样并集"还是"全量目录"，覆盖边界在哪
- 名称模糊匹配的目标（列出 target 与 apiName 的差异，请用户裁决）
- 未验证项：真机 vs 模拟器、登录态差异、CDN 限流长期阈值、`.zst` 容器是否已处理
- 合规：素材与包体版权归属，仅作研究留存

Tool: ['/scripts/build-runtime-tables.mjs', '/scripts/close-runtime-evidence.mjs', '/scripts/collect-chain.mjs', '/scripts/decode-static.mjs', '/scripts/deep-slices.mjs', '/scripts/deliver-analysis.mjs', '/scripts/extract-embedded-configs.mjs', '/scripts/extract-native-owners.mjs', '/scripts/final-probe.mjs', '/scripts/final-runtime-index.mjs', '/scripts/index-dependency-modules.mjs', '/scripts/index-runtime-config.mjs', '/scripts/owner-probe.mjs', '/scripts/probe-module-layout.mjs', '/scripts/probe-parser.mjs', '/scripts/r3-audit-detail.mjs', '/scripts/r3-close-static.mjs', '/scripts/r3-contract-probe.mjs', '/scripts/r3-enrich.mjs', '/scripts/r3-final-evidence.mjs', '/scripts/r3-focus.mjs', '/scripts/r3-last-probe.mjs', '/scripts/r3-matrix.mjs', '/scripts/r3-more.mjs', '/scripts/r3-portable-check.mjs', '/scripts/r3-probe.mjs', '/scripts/r3-slices.mjs', '/scripts/r3-tables.mjs', '/scripts/r3-workflow.mjs', '/scripts/r4-build-bom.mjs', '/scripts/r4-code-assets.mjs', '/scripts/r4-contracts.mjs', '/scripts/r4-detail.mjs', '/scripts/r4-portable-check.mjs', '/scripts/r4-probe.mjs', '/scripts/r4-source-locations.mjs', '/scripts/r4-workbench.mjs', '/scripts/runtime-evidence-v2.mjs', '/scripts/safe-fold-runtime.mjs', '/scripts/scan-cold-start.mjs', '/scripts/scan-runtime-memory.mjs', '/scripts/slice-evidence.mjs', '/scripts/slice-runtime-memory.mjs', '/scripts/summarize-runtime-config.mjs', '/scripts/target-runtime-owners.mjs', '/scripts/targeted-evidence.mjs', '/scripts/trace-gameplay.mjs', '/scripts/validate-analysis.mjs', '/scripts/validate-r3-analysis.mjs', '/scripts/validate-r4-analysis.mjs', '/scripts/validate-runtime-analysis.mjs']
Tool: ['/evidence/analysis-validation.json', '/evidence/bootstrap-code.txt', '/evidence/chain-snippets.json', '/evidence/core-init.txt', '/evidence/deep-hits.json', '/evidence/dependencies.bundle.js.scan.json', '/evidence/dependency-loader.txt', '/evidence/final-probe.json', '/evidence/gb-code.txt', '/evidence/gb-final.txt', '/evidence/gb-unpack.txt', '/evidence/geometry-code.txt', '/evidence/index.decoded-hits.json', '/evidence/index.folded.txt', '/evidence/index.js.scan.json', '/evidence/index.static-decoded.txt', '/evidence/input-controls.txt', '/evidence/loader-code.txt', '/evidence/low-level-loader.txt', '/evidence/main-entry.txt', '/evidence/owners.json', '/evidence/platform-final.txt', '/evidence/r3/', '/evidence/r4/', '/evidence/release-verification.json', '/evidence/resource-final.txt', '/evidence/resource-plugin.txt', '/evidence/runtime-memory/', '/evidence/runtime-probe.json', '/evidence/sound-wrapper.txt', '/evidence/string-map.json', '/evidence/targeted-locations.json', '/evidence/title-final.txt', '/evidence/webpack-bootstrap.txt']
Tool: ['/reference-inputs/data/', '/reference-inputs/game.html', '/reference-inputs/index.html', '/reference-inputs/js/', '/reference-inputs/poki-sdk-core-v2.234.2.js', '/reference-inputs/poki-sdk.js', '/reference-inputs/r3/']
Tool:      1	# Subway Surfers Bali 88788｜R3 增量分析交接
     2	
     3	本包仅中文逆向分析资料，不是游戏源码恢复、可玩重建、试玩或生产发布包。承接R2，仅补R13–R17与语言/配置消费者，不重做冷启动/内存，不修改游戏。
     4	
     5	## 阅读入口
     6	
     7	1. `10_gameplay_progression_economy.md`：路线/难度/教程、任务/奖项、购买/复活、chance与发奖、存档静态调用链。
     8	2. `state_transition_index.json`：12项业务状态细化，STATIC非运行记录。
     9	3. `progression_economy_config.json/csv`：4664项原值、JSON Pointer、来源SHA256、owner、复核/测试ID；1804经济/路线/目标组件项+2860语言键。JSON数组等复合原值不冒充独立标量参数。
    10	4. `localization_contract.md`：11份真实语言×260键、44占位符差异、es/fr/ph同字节、选择与无fallback契约。
    11	5. `config_editable_boundaries.md`、`acceptance_matrix.md/json`：9组边界，动态全未运行。
    12	6. `10_unknowns-ledger.md`、`10_changes_and_checks.md`：关闭范围/剩余风险与差异保护。
    13	7. `evidence/r3/analysis-validation.json`与包外`release-verification.json`：本attempt真实静态核验和ZIP回读，非浏览器验收。
    14	
    15	## 复现范围
    16	
    17	下载的独立R3 ZIP含新增报告/表/相关证据/脚本，以及必要R2配置表的只读副本与11语言原字节；不包含R1/R2旧ZIP、不包含整个参考游戏/GB/bak、不执行原包。完整源码位置复核仍需用户原授权ZIP或既有R2研究文件。校验器包内模式核对所有随包原值/语言哈希/证据及ZIP条目；完整工作区模式另核原JS与R1/R2历史基线。不存在的原输入不自动下载，不把缺失模式记为完整通过。
    18	
    19	- 工作区静态核验及独立打包：`node scripts/validate-r3-analysis.mjs`。
    20	- 下载ZIP展开后只读自检：`node scripts/validate-r3-analysis.mjs --verify-only`。不会重新生成R2或运行游戏；结果与缺失资源写入evidence/r3/portable-validation.json。
    21	- R3生成脚本为研究辅助，不执行旧`validate-runtime-analysis.mjs`；后者会重写R2产物。
    22	
    23	## 关键限定
    24	
    25	原包SHA/185entries/38,223,750 B由archive工具核实，ZIP大小/MD5未独立复算。静态原文与理论概率不等于频率、全路可达、广告成功、支付/存储异常或AHA/真机通过。Playwright实际ERR_MODULE_NOT_FOUND，Chromium未启动，原型分析阶段无允许的浏览器执行通道。没有生产package.json/dist，不运行npm build/test/check去伪装游戏验收；保留原缺省英文，不做新的玩家界面。不制造用户确认，不推进下一阶段。
Tool:      1	# Subway Surfers Bali 88788 · R4美术资产与换皮可行性
     2	
     3	只分析与工程交接，不生成美术、不改原包、不开发/发布。承接R1–R3，原产物及三个旧ZIP均保留。本轮仅制作分析表、研究切片与离线资源工作台；不是游戏试玩包。
     4	
     5	## 下载与入口
     6	- `releases/Subway_Surfers_Bali_88788_R4_art_dependency_analysis.zip`：独立R4分析下载包。
     7	- `art_asset_bill_of_materials.json` / `.csv`：1426行，185文件、47GB容器、138 atlas frame、68角色/服装/板逻辑项、202动画切片、106道路引用候选、3代码契约、66代码模型/场景引用候选。共享容器/引用不等于唯一模型数。
     8	- `art_replacement_plan.md`：逐组A/B/C边界、UV/UI/3D/动画/材质契约、最小及全面路线、预算风险。
     9	- `art_source_options.md`：只有二维AI时的可行来源与许可核验，不购买/采集/虚称可商用。
    10	- `replacement_validation_matrix.md`：D0–D8工件和证据门禁，全部后续动态步骤未执行。
    11	- `R4_unknowns-ledger.md`：19个增量缺口与下一合法补证步骤。
    12	- `asset_workbench.html`：离线自包含可搜索物料表、原frame坐标、来源/未知字段，支持JSON/CSV/契约检索；不是Pixi/Odie viewer。未浏览器验收。
    13	- `evidence/r4/`：本轮只读基线、manifest路径audit、原文切片/调用候选、三图片header、交付核验及ZIP回读。
    14	- `scripts/r4-*.mjs` / `scripts/validate-r4-analysis.mjs`：本轮自编只读研究/交付脚本；不执行包内JS，不安装外部工具。
    15	
    16	## 原包身份与证据
    17	ref路径：`mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`；根`www.volcanoh5game.com/Subway_Surfers_Bali`。本轮archive两页实查：SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`、185 entries、展开38,223,750 B。ZIP大小25,858,646 B、MD5 `b33954542af328fcd66a9c2276a99488`为用户来源值，本轮未独立复算。
    18	
    19	原Bali manifest与UI atlas全文本轮从真实ZIP读取，并以当前研究文本SHA复核；原dependencies/index研究文本哈希与archive元数据配对。嵌入manifest采用R2已提取`/entries/58/data`，本轮核验派生重现与来源哈希，不执行混淆JS。所有分支/动态表达式保留，不把未解出的模型编成“已导出”。代码STATIC、文件ARCHIVE_METADATA、三选定样本只确认BINARY_HEADER，视觉内容未验证。
    20	
    21	三图片真实提取到`reference-assets/r4/`：ui 1751×1748、Jake 512×512、environment 1024×1024，与archive SHA一致；无AI新图。下载ZIP只交分析和数据/小段研究证据，不重新分发这些原纹理或完整游戏源码。工作台本身没有外部请求或原图依赖；如需原图本地查看，已上传原ZIP与工作区样本是研究来源。3D复用许可、第三方工具许可证、GB实际内容仍未知。
    22	
    23	## 验证边界
    24	真实执行见 `evidence/r4/analysis-validation.json` 和 `release-verification.json`。命令 `node scripts/validate-r4-analysis.mjs`；静态清单/CSV一致、证据与原契约、研究输入/历史SHA、ZIP逐件inflate/CRC/SHA、中央目录/EOCD校验。最终12组静态检查通过，257条历史基线保护；47项独立ZIP逐件回读通过。真实展开执行包内`--verify-only`完成文件SHA/大小和JSON-CSV核验；246项未随包上游输入如实标为`PARTIAL_INPUTS_MISSING`，不是完整原游戏输入自检。不是浏览器、AHA或2GB真机通过。
    25	
    26	本轮GB样本取材被类型规则拒绝，未绕过、未改后缀，无原GB magic/解码/模型预览。公开Odie转换链仅从包内parser符号评估，未联网核验或执行。HTML工作台未启动浏览器。prototype纯分析不创建npm游戏工程、dist或试玩ZIP；npm build/test/check不适用且未执行。不推进美术/代码/测试阶段或编造用户确认。
Tool:      1	# Subway Surfers Bali / 88788：09分析下载包
     2	
     3	本轮主报告：[09_runtime_memory_and_gameplay.md](09_runtime_memory_and_gameplay.md)。承接同包08冷启动报告，不改原游戏、不换皮、不重建、不发布。
     4	
     5	## 内容导航
     6	- `09_runtime_memory_and_gameplay.md`：内存/生命周期、真实玩法owner、路线逻辑异常、道具与经济配置、渲染/后台边界。
     7	- `09_unknowns-ledger.md`：本轮21项未知/受限/研究失败登记。
     8	- `09_changes_and_checks.md`：相对08差异、保护基线和复核方法。
     9	- `file_manifest.json/csv`、`resource_budget.json/csv`、`memory_budget_summary.json`：185项原包元数据、29组静态文件预算、同SHA重复与理论公式；不是RAM测量。
    10	- `resource_lifecycle.json/csv`：13层驻留/释放/重开边界。
    11	- `gameplay_index.json`、`chunk_index.csv`、`code_symbols.json`：真实规则owner、38section、41顶层chunk与组件出现次数。
    12	- `gameplay_config_index.json/csv`、`economy_and_missions.json`：59份静态纯参数JSON、经济/角色/任务/动画映射，7处非纯参数错误保留。
    13	- `config_index.json`、`reference-inputs/data/`：六份外部JSON，原字节与SHA256。
    14	- `evidence/runtime-memory/`：原文切片、探针、研究诊断、实际验证、旧交付基线。
    15	- `scripts/`：只归档可复核的本轮分析脚本与独立验证器，不运行原包JS。
    16	- `workflow/prototype.md`：保留08记录、追加09范围/产物/真实验证/限制。
    17	
    18	## 验证与复现
    19	本轮Node脚本实际运行；统一复核命令为`node scripts/validate-runtime-analysis.mjs`，会检查输入哈希、185条总和、JSON/CSV、59份提取重现、关键D位置、旧交付基线，生成独立09分析ZIP，并对全部ZIP条目inflate/CRC/SHA256回读。没有调用旧`validate-analysis.mjs`，不会重打旧cold_start ZIP。
    20	
    21	本ZIP带选定研究JS/HTML/JSON，不包含全部原游戏素材，不能作为完整游戏运行包。独立验证器在完整工作区检查旧08交付；下载包没有旧cold_start ZIP时会明确记录基线文件不可复核，而非伪称完整工作区通过。ZIP回读清单置于外部`evidence/runtime-memory/release-verification.json`，避免自包含哈希循环。
    22	
    23	## 不可误读
    24	D字符/字节定位是原文；S定位是静态派生。F/G折叠损坏、全模块parser失败诊断只保留作研究记录，最终清单不依赖其执行结果。
    25	浏览器实际缺失、GB被类型规则拒绝，没有自然运行、首帧、长局/重开峰值、FPS、真机、HAR或模型导出。npm build/test/check不适用于本轮纯分析且未执行。静态核验PASS≠游戏/设备PASS。原包SHA来自archive工具，ZIP大小/MD5未独立复算。
Tool: ['/releases/Subway_Surfers_Bali_88788_R3_gameplay_progression_economy_analysis.zip', '/releases/Subway_Surfers_Bali_88788_R4_art_dependency_analysis.zip', '/releases/Subway_Surfers_Bali_88788_cold_start_analysis.zip', '/releases/Subway_Surfers_Bali_88788_runtime_memory_gameplay_analysis.zip', '/releases/r4-portable-check/']
AI: [{'name': 'list_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'offset': 0, 'limit': 100, 'query': ''}, 'id': 'call_rvOkxWncGKug9vdPsZr1bk0q', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/10_gameplay_progression_economy.md', 'offset': 0, 'limit': 240}, 'id': 'call_XB85hSvGQYP8nsQ0abOcEc2o', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/scripts/validate-r4-analysis.mjs', 'offset': 0, 'limit': 200}, 'id': 'call_ebWM5FVi4zHY5rA6EAhbz5n5', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/index.html', 'offset': 0, 'limit': 100}, 'id': 'call_rWPQ1lWrac3aZk9NneNyUhAP', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/game.html', 'offset': 0, 'limit': 100}, 'id': 'call_3uc69rTPeQHlmJpFL8hc7TK0', 'type': 'tool_call'}, {'name': 'ls', 'args': {'path': '/reference-inputs/js'}, 'id': 'call_f1rSPUt3WZeerP24oM3pERed', 'type': 'tool_call'}, {'name': 'ls', 'args': {'path': '/evidence/r3'}, 'id': 'call_6cA6Ivl6gEKqXMPAtFuHprIw', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/platform-final.txt', 'offset': 0, 'limit': 100}, 'id': 'call_0ahfvtD7LXTDGFQk6YgBJd4n', 'type': 'tool_call'}]
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "query": "", "matched_entries": 185, "offset": 0, "end": 100, "has_more": true, "next_offset": 100, "entries": [{"path": "www.volcanoh5game.com/Subway_Surfers_Bali/README.md", "size": 53, "compressed_size": 55, "is_directory": false, "sha256": "8a6c625f1c572cad9fec9e591f594ba778f27ef46c759e3af06cd379506683ee"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/guard-catch.ogg", "size": 14025, "compressed_size": 13364, "is_directory": false, "sha256": "19459e6960c77a4fcccafc2213ca6d1b462453ac4f62fc5cf83586d59a49f16e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/guard-proximity.ogg", "size": 41290, "compressed_size": 40581, "is_directory": false, "sha256": "90289f78a33c9694925eba07ff646b9b33abd25687665f8abb883c180737db82"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/guard-start.ogg", "size": 17486, "compressed_size": 16787, "is_directory": false, "sha256": "057f946798660ab79097c67b82e767a155942f38887a30478ab02000fbea766e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-death-hitcam.ogg", "size": 5504, "compressed_size": 4829, "is_directory": false, "sha256": "d945c5041264f19f2087663e4ba1fedf1d89000a061e7ab3d90fa55460b2b82b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-death.ogg", "size": 7215, "compressed_size": 6551, "is_directory": false, "sha256": "829b1ce1a5331805d48b5251bcca78e8abb0012272544b01199bc4c98d9a6330"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-dodge.ogg", "size": 4421, "compressed_size": 3715, "is_directory": false, "sha256": "fa9cd5e1efd88b69038afecc98c35e08c34aa948f006bb16571daff399782b5b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-foot-l.ogg", "size": 3646, "compressed_size": 2909, "is_directory": false, "sha256": "e75080a1e3dc904e3b860bd6016703cafd8c2c7789bc3a35562681b53c8cc0e4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-foot-r.ogg", "size": 3653, "compressed_size": 2912, "is_directory": false, "sha256": "0dd2d90115dffc11c583066b8a918a6b4098768d60301e516f92523178c55d18"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-hoverboard-crash.ogg", "size": 7524, "compressed_size": 6863, "is_directory": false, "sha256": "7434b82dc9cd0d9c20dc03bae13937e4e2a5b6525fc28f53c99b53a94762a3b8"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-jump.ogg", "size": 5622, "compressed_size": 4931, "is_directory": false, "sha256": "711982fce89518047febc9ed02a1be20e1198574da1a67a52d46f744079bff30"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-revive.ogg", "size": 16187, "compressed_size": 15411, "is_directory": false, "sha256": "8db54158616efcf7c3bb6af662986d5c686fd6705137367b6892c77ebf0a8f14"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-roll.ogg", "size": 4916, "compressed_size": 4218, "is_directory": false, "sha256": "e78eb2acbf23597c2eca44c91669b3a0f4bbe48c1b5c967930e01e74f6589485"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/hero-stumble.ogg", "size": 5214, "compressed_size": 4516, "is_directory": false, "sha256": "c9e481d1b7390874f1252ba8d913ba1ac7aaf2acb936060fc9d7e771f7ace3ac"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-basic/unlock.ogg", "size": 31868, "compressed_size": 30613, "is_directory": false, "sha256": "d7f1f5386e1201a99ac97dbe2d170c6aeae45b95b3fa94710f7d05c3eb93abc4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/hero-sneakers-foot-l.ogg", "size": 3926, "compressed_size": 3199, "is_directory": false, "sha256": "966a30fc98ac44849249066c6dbb4eaa529f22096c28c6bf8614fd9e6b603150"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/hero-sneakers-foot-r.ogg", "size": 3927, "compressed_size": 3197, "is_directory": false, "sha256": "e03a976602f54d68410ea06774564e1e9991cf11bd1aa2c87413e2a815737c5c"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/hero-sneakers-jump.ogg", "size": 4643, "compressed_size": 3915, "is_directory": false, "sha256": "de9df7195862f93cd382b5ff54381dfafedb28dc6b736397ff1d29472fb5e38f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/pickup-coin.ogg", "size": 4395, "compressed_size": 3590, "is_directory": false, "sha256": "03470e5346c51f03de9bd3cf58ffc265b24160af5ef975f82f7b976cae4594bd"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/pickup-powerdown.ogg", "size": 5246, "compressed_size": 4551, "is_directory": false, "sha256": "f62109d5761e7d7a1efaefb39153cc69a8ef6f04cc27464eb752e8d8aee056a4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/pickup-powerup.ogg", "size": 8524, "compressed_size": 7754, "is_directory": false, "sha256": "ac93cb54f3474bae2f6a32e91f8d9db7f62d9fe320bf1917f6adc2edab524bde"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/special-jetpack-start.ogg", "size": 12437, "compressed_size": 11696, "is_directory": false, "sha256": "76383da83d8671b128e8cdeec8c89bbc441614b7405ea08e8df08045890c6463"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/special-jetpack.ogg", "size": 17853, "compressed_size": 17166, "is_directory": false, "sha256": "6cc002a39f4e2ca7ec885c1f98d0bec8483922a3647ce9ee4a2a6079912c735f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-full/special-magnet.ogg", "size": 5831, "compressed_size": 4831, "is_directory": false, "sha256": "7d9a8bf1c29ea2603c1f9fc0abbab6a2294a50603bcf685ba1cd661ee2251a63"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-idle/gui-coin.ogg", "size": 5587, "compressed_size": 4856, "is_directory": false, "sha256": "97df2cbd3110196dbe7d5da2ddd29d7469afdf4e87dc57d70be7ac92d47aa2b8"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-idle/gui-tap.ogg", "size": 3930, "compressed_size": 3135, "is_directory": false, "sha256": "d20780abe1c20b652e9d8da64d624093eb136d4db7de0a4722736ec27157d2db"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-idle/mission-notification.ogg", "size": 13698, "compressed_size": 12915, "is_directory": false, "sha256": "28809eceaa3a302c1188fa689cfa05b563960dca8e7851a9e05a22303c003fa3"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-idle/open-prize.ogg", "size": 31090, "compressed_size": 30123, "is_directory": false, "sha256": "db52efe7f35b08966adca1de5e38a7319f7b952dc93fd04e336eb2ebe5876a70"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/audio-idle/ui-button.ogg", "size": 4924, "compressed_size": 4223, "is_directory": false, "sha256": "e6f2df37adda12968f37b49436c8ccbf88e59be1305b6bece7ed0f7f012c1655"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-bigkahuna-tex--2x.webp", "size": 258, "compressed_size": 263, "is_directory": false, "sha256": "8d51f729daf40965a08d5c12bc47739b843e53b9742e70a27b34e02945a919ff"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-bigkahuna.gb", "size": 6380, "compressed_size": 4590, "is_directory": false, "sha256": "4a7a567e06f13a8418a6668d4824110dea9a8328675f3550ad8ebddbf0e44635"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-bouncer-tex--2x.webp", "size": 190, "compressed_size": 195, "is_directory": false, "sha256": "888021f0f38a7af0cfd7b07cf3497acddb59f8c95647064cab07c3fd48cbe5a4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-bouncer.gb", "size": 6124, "compressed_size": 4930, "is_directory": false, "sha256": "b6e1bd52a44cd72eadbbbce74ffcdb4082970cc95c50d4c18e4a20fba3b54660"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-daredevil-tex--2x.webp", "size": 222, "compressed_size": 227, "is_directory": false, "sha256": "3ecd36b45845cb53564ade9af44d059a606c97860c2ad7a096c2f38e4f9a2785"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-daredevil.gb", "size": 12900, "compressed_size": 11055, "is_directory": false, "sha256": "cc10d5b1f98fe74109ce280f3ef57c5f3620df08471c5701949ae625dedec210"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-greatwhite-tex--2x.webp", "size": 226, "compressed_size": 231, "is_directory": false, "sha256": "c49e75ba68e622f326a37b749ba258e62a100607d0b6d649e2cac8d1e539352b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-greatwhite.gb", "size": 19424, "compressed_size": 14559, "is_directory": false, "sha256": "9544698586046c5cef83851b2fd57c36b100bcde7c76806101f267e3e85e6a28"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-hotrod-tex--2x.webp", "size": 330, "compressed_size": 335, "is_directory": false, "sha256": "a71651ebbd89baafc421ad9f180a6e0793a39e82f0ff30c14e146523d3e52901"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-hotrod.gb", "size": 18596, "compressed_size": 16805, "is_directory": false, "sha256": "3036a0f2309631c06e6f50d4cd8fa456821ad6977fa5d1faec098cf340f91179"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-hoverboard-tex--2x.webp", "size": 194, "compressed_size": 199, "is_directory": false, "sha256": "73c89cb61d2ceddedf12fd2491c6055266974820c955020d7651680770d944c8"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-hoverboard.gb", "size": 6344, "compressed_size": 5120, "is_directory": false, "sha256": "888ac67ba6f2190f5f8ce0b1d7edafbbe09ec5d5d3e3f31ce50d45ae80c38983"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-lowrider-tex--2x.webp", "size": 316, "compressed_size": 321, "is_directory": false, "sha256": "a0f84a8a3b027e88f275cda3ad75839f3ed1e101d5a8ef7a61c3bf0358b3a44e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-lowrider.gb", "size": 8324, "compressed_size": 7146, "is_directory": false, "sha256": "519b4c4187f6ed5fa6e32610217f441ef609d5eb7cae73c1ddb8b1973889ba67"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-lumberjack-tex--2x.webp", "size": 176, "compressed_size": 181, "is_directory": false, "sha256": "e007a2d5f34c41260e8519b44419d041a21016eb5855108d32a1d02f3dc0c24d"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-lumberjack.gb", "size": 21460, "compressed_size": 19064, "is_directory": false, "sha256": "0aaa563c3aa920db1c39ba5b690d656233f092f72441e4bad8ff854daac59652"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-monster-tex--2x.webp", "size": 238, "compressed_size": 243, "is_directory": false, "sha256": "531d61ef5b4eca59096ad5361d2fdd521f37b5c9069a94f4a020d512a0db6c5c"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-monster.gb", "size": 18392, "compressed_size": 15896, "is_directory": false, "sha256": "a7e652c8d2e4493259544ab6a957049799101e4e09a9eb782ca45c27e702ae41"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-scoot-tex--2x.webp", "size": 186, "compressed_size": 191, "is_directory": false, "sha256": "cedd1d6399068e1197d357d8bfb1427f1bc35e4ad68d0d528523661e6bf63bf1"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-scoot.gb", "size": 7960, "compressed_size": 6429, "is_directory": false, "sha256": "256d81285f34bc990dd7373acfc5aa59942613e7d59f81cc78089e54b29914b5"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-skullfire-tex--2x.webp", "size": 200, "compressed_size": 205, "is_directory": false, "sha256": "9c41e6517c40bbacce35726543461d735c4ae4a509fc8d2817127c393510c8d5"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-skullfire.gb", "size": 25408, "compressed_size": 21502, "is_directory": false, "sha256": "8055216ccd6dc8504f5c04e93d0a785ba147ce4217b92441d7284358af740fa4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-starboard-tex--2x.webp", "size": 382, "compressed_size": 387, "is_directory": false, "sha256": "fa95db4d704bdbbac010621f6f6945d22ffa471d7164ec962a3deab1411338c3"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-starboard.gb", "size": 14928, "compressed_size": 12456, "is_directory": false, "sha256": "d3956d3a3a214c5e20402c63bcab0f2aff9dbd683aff0873f22dc699475313b6"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-sunset-tex--2x.webp", "size": 198, "compressed_size": 203, "is_directory": false, "sha256": "d98c8be0a45c9b06d8539638b65d8841f3db55565d7ed76c7486415907c85e22"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-sunset.gb", "size": 27252, "compressed_size": 21471, "is_directory": false, "sha256": "3ff9ef6dc8e4cc7da1f0e7de7c93696b476104a42a0a4558165ffd2406a9ea5c"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-superhero-tex--2x.webp", "size": 222, "compressed_size": 227, "is_directory": false, "sha256": "2301514adc092d8cb57b8874277bb13802186064c63c0fd4eb74e81fb48e6f53"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-superhero.gb", "size": 15748, "compressed_size": 13187, "is_directory": false, "sha256": "f31103255d84b87ec875b614f1a094a1d0dd797ffa40ed8649381b0b4f6332cd"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-teleporter-tex--2x.webp", "size": 114, "compressed_size": 119, "is_directory": false, "sha256": "d72b267b6c0a9bf99fe4e5560fd70e993707aa3f56f267e3444ea9a035a53924"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-teleporter.gb", "size": 5116, "compressed_size": 3832, "is_directory": false, "sha256": "aa579bfabdf2146aba874d021437122e669e309299edda52861a81029f728c81"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-windglider-tex--2x.webp", "size": 168, "compressed_size": 173, "is_directory": false, "sha256": "b11d315d00baa5394081d54c9e88ce9f807ea11cb505a64fa18cefe890861b04"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/boards/board-windglider.gb", "size": 9720, "compressed_size": 6896, "is_directory": false, "sha256": "aefe8c2945ea784b04addea5b0638540ba4f6ad58865ad8b9e31f8180196a44f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/brody-game.gb", "size": 2850108, "compressed_size": 2044585, "is_directory": false, "sha256": "d36e23ed3d0a5578d451518c148ef3aa7bf6b1ef0557eae7bef49d92a5e1064d"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/jake-game.gb", "size": 2826888, "compressed_size": 2020339, "is_directory": false, "sha256": "8f30537c1eff50fd7cf22b56e65034c0f34d475557db83b3309b9f784dd36502"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/king-game.gb", "size": 1877412, "compressed_size": 1423855, "is_directory": false, "sha256": "a8914c91e61a01663634a51ac608900c4979044e3c0d785773d549b1f1d5d6fd"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/lucy-game.gb", "size": 2796332, "compressed_size": 1990662, "is_directory": false, "sha256": "f1eefb60fb6166d64ec2f077568d1650aa99d3672834898aa8d92c5a9ed08891"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/ninja-game.gb", "size": 2802376, "compressed_size": 1997522, "is_directory": false, "sha256": "d4b0a8cf44862fe06c0751e6c12f891449a696cc7197afb386026f4cf394ebde"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/tagbot-game.gb", "size": 2797408, "compressed_size": 1992454, "is_directory": false, "sha256": "f85e2b1b731b5cd2ac55e8ac9b49889b9be1c0670219808ca36c74c7712c8773"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/tasha-game.gb", "size": 2821328, "compressed_size": 2015730, "is_directory": false, "sha256": "8e780a748dd253284c61711c5be90d54c0810f8a74d8a95cd64aa8e6d08d5ed1"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/tricky-game.gb", "size": 2901288, "compressed_size": 2094220, "is_directory": false, "sha256": "c6a0cf8e30ad5a116f2506fde8a86a941f7a9fc3545c86bf7c16720dd40c3b98"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-basic/yutani-game.gb", "size": 2782900, "compressed_size": 1978595, "is_directory": false, "sha256": "92fa24baa748128dfaaf42f74bfb33c1e60c3cdbb1691a13c217e3bc1187b958"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/brody-idle.gb", "size": 312780, "compressed_size": 202536, "is_directory": false, "sha256": "172c1554868bee3ad00aa4c6174ff27d191a7597e1dc9f164992db8341989421"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/brody-tex--2x.webp", "size": 11316, "compressed_size": 11321, "is_directory": false, "sha256": "267c9c0545a4d6445cefc3a9c57c05bccddeb70bb1390397435cf43a24f79637"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/brody-tex-1--2x.webp", "size": 10692, "compressed_size": 10697, "is_directory": false, "sha256": "39be33e398954486c2e8aa401c0a27a85d0b55cca489c1d0794631dce8e33cf8"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/brody-tex-2--2x.webp", "size": 10780, "compressed_size": 10785, "is_directory": false, "sha256": "5cbcaceec2311266fcfdc9052a98053adfa9cc77f81ef7a1b2f625df33368ef9"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/jake-idle.gb", "size": 263132, "compressed_size": 179554, "is_directory": false, "sha256": "cc903cadc4a037bc945a83f03fbbda3c0a4ac2b0877d78bdfd06b2049a29634a"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/jake-tex--2x.webp", "size": 15688, "compressed_size": 15693, "is_directory": false, "sha256": "63b6ce326fee01466db1c126d5d4258b884c49ff8c0c401e9d5b5966cb695ad0"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/jake-tex-1--2x.webp", "size": 12822, "compressed_size": 12827, "is_directory": false, "sha256": "f82dca813b1f7c5845a39b7eecc657c3a9f51d330c3c46622a978841c1339367"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/jake-tex-2--2x.webp", "size": 15944, "compressed_size": 15949, "is_directory": false, "sha256": "7b57dc94a4506712609cc60b802244191ac0dc95690d52597294b37d73611b29"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/king-idle.gb", "size": 219856, "compressed_size": 153928, "is_directory": false, "sha256": "f4f1b409117f265a419daca1c3df4fdc1ce70ee71251baedf242019ecca007b6"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/king-tex--2x.webp", "size": 9944, "compressed_size": 9949, "is_directory": false, "sha256": "7e53a0e380d2240e70c2be67606a8b3e26dbdf232337c05ae0e71b80eafc4a2e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/king-tex-1--2x.webp", "size": 10164, "compressed_size": 10169, "is_directory": false, "sha256": "763638bdadd12fbd7be904cc202b4ff0c2d5ec4f8260ebf57ed7b834434e827d"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/king-tex-2--2x.webp", "size": 10086, "compressed_size": 10091, "is_directory": false, "sha256": "84b2e225aeb6312a936bdfe3e1bf0f9a2fa8e60edc06e3e736a9acfb5cc091f4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/lucy-idle.gb", "size": 239600, "compressed_size": 155141, "is_directory": false, "sha256": "14d5375861d92452f92c843d7db9bfbd6ac5e49664e4d88fd0b17318831e4c60"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/lucy-tex--2x.webp", "size": 10184, "compressed_size": 10189, "is_directory": false, "sha256": "d1caea8da7723554ebedd4be8dfcc37b2295c9393c99286aa219ffc0d6358716"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/lucy-tex-1--2x.webp", "size": 9886, "compressed_size": 9891, "is_directory": false, "sha256": "b07f544ea0c7b7868c3e5b66d7ae3b7cc4497b45984fe7cd19fef18309784e59"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/lucy-tex-2--2x.webp", "size": 11028, "compressed_size": 11033, "is_directory": false, "sha256": "66115ae09e8daab57f172058ad0f02ab76337e8382713590b5d23eb9fd94c1fd"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/ninja-idle.gb", "size": 247272, "compressed_size": 162259, "is_directory": false, "sha256": "69248cfab15cafe389fe5b8b9164ca27e555c6bd394f7c83600d89a8c625caa7"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/ninja-tex--2x.webp", "size": 6184, "compressed_size": 6189, "is_directory": false, "sha256": "89112c0246b866995b0122fae08dc45df1db6b5692af803083e8451bc59466d5"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/ninja-tex-1--2x.webp", "size": 7296, "compressed_size": 7301, "is_directory": false, "sha256": "b12df7ffc83d98b4515977ae03287f2ca5c6e9982b9a9e5322c20066e8aae97c"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/ninja-tex-2--2x.webp", "size": 8826, "compressed_size": 8831, "is_directory": false, "sha256": "7364b75634de13cd3dd4743feec5a4cea7f1e8e6374c7133383c4cd96b63a503"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tagbot-idle.gb", "size": 234700, "compressed_size": 151550, "is_directory": false, "sha256": "336f750489de4629f25996822cda852d8c21664723bfdbe56a52d10e76bfeae2"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tagbot-tex--2x.webp", "size": 12404, "compressed_size": 12409, "is_directory": false, "sha256": "cef2efdeba86bb7979dc3e32bdc62cc543407b95e6b2e1b2e41d1c90fa759018"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tagbot-tex-1--2x.webp", "size": 13318, "compressed_size": 13323, "is_directory": false, "sha256": "6c0b925c7ea17090809c8021864b3079b551deb3e96da1021aa7ae01f7e59518"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tagbot-tex-2--2x.webp", "size": 12576, "compressed_size": 12581, "is_directory": false, "sha256": "c2b650416180fe21ec0a4229d720ae8b8553795fbb7c8e9acf5d99141b3d223f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tasha-idle.gb", "size": 258744, "compressed_size": 174294, "is_directory": false, "sha256": "cffa64e69e28611bec8c4bd270dce9bf81c7e67719f6dd7bf4b80fbda67a7901"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tasha-tex--2x.webp", "size": 12010, "compressed_size": 12015, "is_directory": false, "sha256": "df02eddcffc9b847a31b799e7b4200c918399aeebaeb7bf6e25b2931ff3a2b41"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tasha-tex-1--2x.webp", "size": 12922, "compressed_size": 12927, "is_directory": false, "sha256": "0e6a0cedcd79b6e5686ca0458a20ea888d97bd7da2a9b4b8625b69469282a860"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tasha-tex-2--2x.webp", "size": 11540, "compressed_size": 11545, "is_directory": false, "sha256": "0b85e4c65c1c0c68f15844abdd6d72773f88e4fa477403ccfa81d9a8720c53a2"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tricky-idle.gb", "size": 337084, "compressed_size": 253093, "is_directory": false, "sha256": "c03a05d8da47dc719c9e876ea5ce62ff64f118d38072288d71800967093b3a8c"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tricky-tex--2x.webp", "size": 11446, "compressed_size": 11451, "is_directory": false, "sha256": "87aec5d34d5cb79e0ade6f7701c4207068f955cc518f07bbbec3773b3d6e8d11"}]}
Tool:      1	# 10｜R3 核心玩法、成长、经济与配置增量取证
     2	
     3	对象：Subway Surfers Bali / gameId **88788**。仅分析授权原包，不生产、修改、重建、换皮或发布游戏；不重复R2冷启动/内存章节，不推进生产阶段。
     4	
     5	## 1. 输入、证据等级与定位约定
     6	
     7	原参考：`ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`，包根 `www.volcanoh5game.com/Subway_Surfers_Bali/`。archive工具再次核实SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`、185条目、解压38,223,750 B。25,858,646 B与MD5 `b33954542af328fcd66a9c2276a99488`仍为用户提供，未独立复算。
     8	
     9	- **D**：`reference-inputs/js/dependencies.bundle.js`，SHA256 `4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4`。char为UTF-16字符位置，非字节。
    10	- **S**：`evidence/index.static-decoded.txt`，既有静态字符串替换派生，不是可开发源码或完整AST。原 `reference-inputs/js/index.js` SHA256 `2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35`。
    11	- `evidence/r3/source-locations.json`给有规范头的切片逐行位置与原JS字节映射；S替换内部只映射原lookup调用起点。其余切片用头部char范围/生成脚本定位，不假造行号。分号换行不是AST，头尾可能截断；文件名不保证其内容owner。
    12	- **STATIC**：原文机制/配置可复核；**DERIVED**：从原值计算的条件理论概率或机器审计；**UNKNOWN/BLOCKED**：未闭合或工具不允许。没有浏览器、AHA、广告、支付、存储故障或真机通过证据。
    13	
    14	真实技术仍为PixiJS 5.3.10 + Odie/3D Web构建，不套Unity/IL2CPP或官方移动版数值。R2的59份纯字面量JSON与7非纯参数只读复用，没有重写旧提取表。
    15	
    16	## 2. 核心循环与状态（只承接原版）
    17	
    18	标题/IDLE(0) → intro → RUNNING(1)自动前进 → 三轨切换、跳、滚、滑板 → 距离/积分/金币/任务 → 绊倒/追捕、滑板保护或死亡 → 教程checkpoint回退，或GAMEOVER(3)复活/结算 → 重开。PAUSED(2)为暂停。无固定终点胜利；局内目标是存活与分数/距离，真死结束本局。布局仅静态承接主canvas/HUD、暂停、Save Me、任务/奖项/角色/滑板/商店面板；未验证实际呈现。
    19	
    20	R3 `state_transition_index.json`为12项新增/细化业务状态，不是完整引擎状态机替代，也不是运行时间线。新游戏首版范围不适用；分析成功条件是owner、原值、路径、读写边界、未知与可下载归档均可核验。
    21	
    22	## 3. R13/R14：路线选择、难度和随机生成
    23	
    24	### 3.1 RouteBuilder的防重复覆盖
    25	
    26	D char1022510 `RouteBuilder`；`route-owner.txt:2–13`。原值 `minDistanceBetweenRepeats=2700`；隧道二种共享`distance + .75*2700`即2025。`getSectionByLevel`先复制available，删除picked，却随后执行：
    27	
    28	```js
    29	Object.keys(e).length || this.addAvailableSections(this.levels[this.level]),
    30	e = Object.assign({}, this.availableSections);
    31	```
    32	
    33	逗号右侧赋值无条件执行，因此传给`a.a.item(e)`的集合重新包含picked。**STATIC异常已确认；不把2700称为有效运行防重复保证，也不把它说成已测重复频率。** `sectionsMid`内5/10/20/30只在`addAvailableSection`作truthy准入，不是section抽样权重。
    34	
    35	S `_0xa12f47` Random helper约char466850–468200，`random-owner.txt`：array按`floor(Math.random()*length)`选索引；object先`Object.keys`均匀选键再取value；pick同样均匀索引，没有seed/可达性/picked过滤。D入口import见`random-import.txt`；跨构建同名helper对应是静态补证，不声称完成Webpack全模块AST绑定。
    36	
    37	### 3.2 难度和序列
    38	
    39	D `StatsSystem` char1027930，`stats-owner.txt`：level=`floor(time/20)`；Route clamp0..3，对应easy/normal/hard/expert逐档加入；hard额外bonus_short、bonus_long、pogostick_start。headstart增加stats.time，故不等价纯现实秒计时。跨档跳变和真实序列仍待运行。
    40	
    41	`route-owner.txt:13–27`：首次依据tutorial/full资源选择tutorial/default_start/basic_game；后续full-ready才用builder，未就绪用basic_game。section的start全部串联、mid只随机一项、end全部；debug route/chunk可覆盖；检测moving train `_speed>0`后插fallback。`progression_economy_config`的route-section行保留内嵌JSON Pointer及原chunk引用，不把section列表当独立可玩关卡。
    42	
    43	### 3.3 树到实体
    44	
    45	S `_0xf32eb8` Chunk char672500–679281，`tutorial-events.txt`实际是Chunk mount：Randomizer有children时仅选一个子树后return；RandomizeOffset读取left/mid/right，候选-20/0/20中均匀选；Mirror随机0/1。factory/实体生成先于其余children遍历。chunk长度来自`_blockCount * blockSize`。
    46	
    47	`chunk-component-contract.json`收录553处目标组件树节点及JSON Pointer，**不是553个同时实体**；TutorialEvent/CheckpointTrigger字段出现不等于对应事件真实执行，消费者还有节点name匹配。未对全路做可达性、碰撞求解或概率频率测量。
    48	
    49	### 3.4 教程与checkpoint
    50	
    51	D `TutorialSystem` char1032874，`tutorial.txt`：show启用时锁滑板；run/pause/resume控制view。enterTrigger只在enabled且distanceDelta非负时提示arrow/msg，hoverboard事件unlock；exitTrigger("finished")写`User.tutorial=true`并save。Game idle S503882附近读取`!user.tutorial || config.tutorial`，debug可以覆盖存档教程完成值。
    52	
    53	D Trigger char984621，`tutorial-trigger.txt`：name匹配`/Trigger_/`，type取name按`_`切分末段，tutorialTrigger=true、body60×30×1、trigger=true；Player转发enter/exit，见D1112454/1112727及`player-checkpoint.txt`。D Checkpoint约766xxx，`checkpoint-full.txt:13–17`：name匹配`/checkpoint_/`，Transform.position.x/z决定body位置，pool取实体，body2×20×2、deco=true。因此组件标签统计不替代name/factory匹配。
    54	
    55	教程真死延迟1000ms调用`goBackToLastCheckPoint`；当前chunk checkpoint倒序扫描`body.z > playerz`，否则第0项，不是排序后nearest算法。rewindDuration600参与frameTime回退，并非600秒；结束reset/run见`rewind.txt`和`player-checkpoint.txt`。真实reset/pause/移动列车交叠与可达性未测。
    56	
    57	复核：按上述源切片读方法，再由配置表的source/json_path回原树；自然测试T-ROUTE/T-TUTORIAL在验收矩阵，仅列步骤未执行。
    58	
    59	## 4. R15：任务事件→单局/累计→持久化与奖项
    60	
    61	### 4.1 任务事件与提交
    62	
    63	D `MissionSystem` char1013981，`mission.txt:3–9`是主要owner。事件调用者机器证据 `event-callers.json`：
    64	
    65	| 输入事件 | 实际顺序/边界 |
    66	|---|---|
    67	| Coin D527889 | stats.coins+=1后mission-pickup-coins增1；派生jetpack/air/magnet/pogo/onerun |
    68	| Pickup D532704 | turnOn后powerup任务和onPickupPowerup；Key D532887独立 |
    69	| Mystery pickup D536940 | draw并setPrizes，pickup任务；抽中coins还在draw阶段加mission-coins-mystery，不等于到账 |
    70	| Jump D1102326 / Roll D1123007 | 跳派生ground>7的trains与onerun；滚派生CENTRAL lane与onerun |
    71	| Bump/Dodge/Chaser | D1110668/1110732/1110806/1112590/1171354；get-caught在stats.time>10时增量改0 |
    72	| Hoverboard | 开启D1088290加1，到期D1087142记nocrash，cancel D1090426返库存并减1 |
    73	| Coins spent | User coins setter先派发旧值-新值的正差，再写currency，MissionSystem监听 |
    74	| HUD headstart/scoreBooster | S603720/603861 setStat(1)；未把它等同库存操作必成功 |
    75	
    76	`setStat(mission-score)`由Stats距离/分数链驱动；processScore在coins===0时更新nocoins，始终写onerun。任务progress=`min(data[id], params.amount)`；变化才写，完成时标completed、发onCompleteMission、可能先init下一组，再`User.progressMission(old id,n,set)`并save。无单项自动coins奖励代码证据；不要凭游戏常识补奖。
    77	
    78	`reset`先合并onerun默认0，再`initMissionTracking`从当前mission.progress恢复。因此不能宣称单局任务跨重开一定归零。数据组初始化与任务存档写入顺序可能影响刷新，未自然验证。
    79	
    80	S Data `_0x306838`约130000–136900：每3任务一组；按id恢复并clamp到amount；getMissionMultiplier计从头连续全完成组，getMissionSet=min(multiplier,last)。Stats.reset读取倍率，不保证组完成即刻改本局倍率。配置调试missionSet/missionProgress可覆盖存档。S User `_0x1fdad7` char445250按set/id更新或追加`{id,progress}`→save。原值位置 `/entries/18/data/...`，R3初始1164经济项包含任务/商品/奖项，最终表扩充了route/component/语言项；这些是本轮新增索引，不改R2历史表。
    81	
    82	跳任务UI `mission-ui.txt` S320500–321950：1700(`0x6a4`)coins；余额足够扣款，直接标completed并User.progressMission，不经MissionSystem.onCompleteMission，因此不保证和自然完成奖励事件等价。
    83	
    84	### 4.2 Awards阈值消费者
    85	
    86	`reference-inputs/data/awards.json` SHA256 `fd42ea4e7100c3268ce57673b608268d208e020b6229feaa7f11c5e8f141f904`，12组×bronze/silver/gold/diamond，reward keys分别3/5/8/10；阈值不改，表内原JSON Pointer精确到`/<award-id>/<tier>/goal`与reward。
    87	
    88	S `_0x170a70`映射12handler，`user-owner.txt`；基类 `_0xf604db`见`award-owner.txt:15–49`：末tier附Infinity/reward0，tier4完成；进度达当前goal即ready，ready/完成时不再累计；collect仅拒绝allTiersCompleted，**没有ready验证**。正常UI `award-button.txt` S256300–259200仅ratio===1显示领取，是UI门禁而非owner幂等保障。
    89	
    90	关键handler：
    91	- 单局金币 `_0x1c5914`在nav gameplayFinish且GAMEOVER且stats.coins **严格===goal**提交，不是>=。
    92	- 总任务 `_0x2fa0eb`监听onCompleteMission累计；单局任务 `_0xe8ca1e`在start清累计、completion增、finish检查再清。
    93	- 开盒 `_0x1a211b`监听PrizeScreen.onOpenPrize，只mystery/mini、不super。
    94	- boards/characters/outfits读purchased数组length-1；board powerup复合id也进数组，不能称唯一板数量。
    95	- powerup监听game.onPickupPowerup；no lanes/no coins/no jump按1000ms墙钟interval采样，教程完成才启动，各动作停计时，no jump还监听roll；sneakers每秒isOn增1/60，不能证明pause期间不计时。
    96	
    97	领取先awardPlayer展示，再立即value=0/tier++存Awards；**2000ms后**直接`GameSettings.currencies.keys += reward; GameSettings.save()`。tier和keys跨store/跨时点，非事务；关页丢奖励、重复调用等是静态风险待测，未声称复现漏洞。
    98	
    99	## 5. 购买、库存、解锁与付费复活
   100	
   101	Shop `_0x14ca28` S137000–142900，`economy.txt:19–75`：canBuy只验证cost<=user[currency]，boost另counter<maxUpgrade；不检查available/locked/purchased/cost>=0。UI额外门禁不能当owner完全验证，具体全部商品门禁仍未知。
   102	
   103	purchase可见async无await：canBuy→currency扣款→type handler→User.save→bool；无rollback。chars/outfits push id、purchased=true并解除outfit locked；boards push id或`boardId~powerupId`并解powerup锁，没有去重。普通消耗库存++；mysteryBox转领奖且记buy-mystery，不常驻box库存++。永久等级++，next cost=`levels[counter]?.cost || -1`；cost0会变-1是配置边界，满级还依赖counter<max。消耗maxUpgrade999，永久maxUpgrade=levels.length。
   104	
   105	本包Tricky **3coins**，Yutani500，hoverboard300；这些是该ZIP值，不用官方移动版token逻辑覆盖。表内boards/characters/consumables/permanents分别回 `/entries/0/15/16/17/data/...`，Character.updateScene D1138463读取Data.getCharData、outfit features/texture；Hoverboard D1086214读取board features/powerups、user.boardPowers选择模型能力。id/feature/texture引用是联动合同，价格字段可独立审议而非本轮编辑。
   106	
   107	滑板消耗D1091799 `spendHoverboard`减ShopSettings库存并shopSettings.save；`returnHoverboard`加同库存却调用gameSettings.save。**保存owner不匹配静态证据**；后续User.save是否补齐、立即关页是否丢返还仍待测。
   108	
   109	付费复活S Game `_0x3c3093` char507521：cost=`2 ** paidRevivals`；构造/实际reset把free与paid清0。SaveMe UI `revive-ui.txt` char365400–370600：6秒退出；keys>=cost才revive(debug1否则3,true)，不足开notEnoughCurrency；free显示由freeRevivals<config.freeRevivals。
   110	
   111	Game.revive倒计时递归至0才扣keys并clamp>=0、User.save，然后paidRevivals++；free仅free分支++，最终RUNNING/removeObstacles/reset控制并SDK start。**Game.revive本身无余额检查、无重复调用防护**；state!==RUNNING只影响player.reset而非整个return。计数是内存局内值，不是已证明的持久付款次数。广告debug走free1秒；rewardedBreak then true走free5秒，false退出，可见无catch；不调用真实广告/付费。
   112	
   113	## 6. R16：chance最终消费者、概率与发奖时点
   114	
   115	S `_0x5111cb` char578xxx，`data.txt:130–140`，import mini/module0xe8、normal/0xe9、super/0xea，原JSON `/entries/1/2/3/data`。先无条件抽normal，再mini/super另抽覆盖，因此非normal也额外消耗normal抽样（包括其amount抽样）；最终奖以目标表为准。
   116	
   117	D Chance.weighted char776993，`weighted.txt:17–27`：长度需相同、NaN报错、sum只加正权重，sum0报错；random()*sum后逐项累计并选中，末正项fallback；未传remove=true，有放回。当前三表均正，因此每项条件理论概率 **chance / sum(chance)**：
   118	
   119	| 表 | 项数 | 实际JS sum |
   120	|---|---:|---:|
   121	| mini | 13 | 100.02000000000001 |
   122	| normal | 17 | 100.00999999999998 |
   123	| super | 22 | 100.00999999999999 |
   124	
   125	chance是相对权重，近100是舍入现象，不是严格百分比。机器表保留raw chance、归一化概率、计算条件；不是蒙特卡洛频率或原版实测频率。不编辑负权重，算法虽只将正数计sum，累计循环仍受负值影响。
   126	
   127	amount为number原样使用；array调用`module0xbf.a(lo,hi+1,true)`。**未闭合模块0xbf最终绑定，不声称离散整数闭区间、不擅自floor或宣称浮点bug**。
   128	
   129	发奖链闭合：pickup或Shop把draw结果放进PrizeScreen；`prize-screen-owner.txt:15–32` setup shift→OPENING，pointertap才openPrize；该方法先User.openMysteryBox，再安排动画、onOpenPrize.dispatch(boxType)、清currentPrize。User char445664，`user-final.txt:92–99`按coins/keys setter或hoverboard/headstart/scoreBooster库存加amount，未知type throw，最后save。因此draw阶段coins任务先增，点击开盒时才入账，动画完成不是实际入账时点。正常OPENING状态门禁不等于异常重入/存档失败补偿已验收。旧误候选`prize-delivery.txt`为角色UI，**不作为该结论证据**。
   130	
   131	## 7. 存档边界与R17分类
   132	
   133	User.save依序GameSettings、ShopSettings、CharacterSettings、BoardSettings。GameSettings初coins0/keys1、tutorial=false、missions[]；ShopSettings默认Jake和hoverboard已购，hoverboard库存3，其余消耗0、永久级0。coins setter先dispatch花币后写值，keys setter无花币信号，直接currencies改写绕过setter。
   134	
   135	DeepStore `_0x5aaa08` S432000–436500，`store-full.txt`：许可localStorage→sessionStorage→cookie30天；无差异不写，有差异setItem→saved→onChange。write无catch，多个store非事务，load JSON错误吞掉并cleanSavedData补默认/类型/路径，不是完整非负/唯一性业务校验。Awards独立浅Store key "Awards"，progress `{tier:0,value:0}`，仅顶层过滤，不能套DeepStore全部清理行为。
   136	
   137	7非纯JSON.parse已分类（`nonliteral-classification.json`与`nonliteral.txt`）：S107832 Cookie.load动态cookie，111693 Store.load动态storage，111980 Store.getData深拷贝，127347 manifest helper深拷贝，434733 DeepStore.load，436363 DeepStore.getData，457821 URL数组文本。**可静态关闭“七处是否七份遗失配置”问题：不是七份内嵌配置。** 动态坏档、URL错误、抛错补偿不因此通过。
   138	
   139	## 8. 多语言及交接
   140	
   141	11份真实lang JSON已逐字节提取，260键/份，无相对en缺键或多键；占位符不一致为es3/fr3/ph3/sw34/ur1，其他0。es/fr/ph同SHA，样例法语；不按文件后缀保证语种正确。详见`localization_contract.md`与`localization-mismatches.json`，共44条语言×键差异。
   142	
   143	R3配置表**4664项**：1804经济/路线/目标组件行 + 2860语言键，source SHA、JSON Pointer、原值、读写owner、证据级、复核步骤/测试ID；不是4664独立可编辑游戏参数。边界与自然验收见`config_editable_boundaries.md`、`acceptance_matrix.md/json`。本轮没有修改任何游戏配置。
   144	
   145	最终静态核验、差异与ZIP回读只以`evidence/r3/analysis-validation.json`、`release-verification.json`为准；未知见`10_unknowns-ledger.md`。npm build/test/check是生产代码/测试契约，本prototype纯分析不创建伪工程，未执行；自然运行BLOCKED，未启动Chromium。
Tool:      1	import {execFileSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {deflateRawSync,inflateRawSync} from 'node:zlib';
     2	const dir='evidence/r4',sha=b=>crypto.createHash('sha256').update(b).digest('hex'),J=p=>JSON.parse(fs.readFileSync(p,'utf8')),checks=[];function check(name,fn){fn();checks.push({name,status:'PASS'});}function pointer(d,p){return p.split('/').slice(1).reduce((v,k)=>v[k.replaceAll('~1','/').replaceAll('~0','~')],d)}function csv(s){const out=[];let r=[],v='',q=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'){if(q&&s[i+1]==='"'){v+='"';i++;}else q=!q;}else if(c===','&&!q){r.push(v);v='';}else if(c==='\n'&&!q){r.push(v);out.push(r);r=[];v='';}else v+=c;}assert.equal(q,false);return out;}
     3	if(process.argv.includes('--verify-only')){const missing=Object.keys(J(dir+'/baseline.json')).filter(f=>!fs.existsSync(f));for(const x of J(dir+'/package-manifest.json').files){assert.equal(fs.statSync(x.path).size,x.size,x.path);assert.equal(sha(fs.readFileSync(x.path)),x.sha256,x.path);}const B=J('art_asset_bill_of_materials.json'),rows=csv(fs.readFileSync('art_asset_bill_of_materials.csv','utf8')),cols=rows.shift();assert.equal(B.items.length,1426);assert.equal(rows.length,B.items.length);for(const[i,x]of B.items.entries())for(const[j,k]of cols.entries())assert.equal(rows[i][j],x[k]===undefined?'':typeof x[k]==='string'?x[k]:JSON.stringify(x[k]));console.log(JSON.stringify({attempt:1,status:missing.length?'PARTIAL_INPUTS_MISSING':'PASS',scope:'包内文件SHA/大小及JSON-CSV只读一致性检查；不执行游戏，不声称原输入完整核验',files:J(dir+'/package-manifest.json').files.length,rows:B.items.length,missing_sources:missing,browser:'NOT_RUN'},null,2));process.exit(0);}
     4	try{const B=J('art_asset_bill_of_materials.json'),F=J('file_manifest.json'),base=J(dir+'/baseline.json'),E=J('evidence/runtime-memory/embedded-configs.json'),D=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),raw=fs.readFileSync('reference-inputs/js/index.js','utf8'),S=fs.readFileSync('evidence/index.static-decoded.txt','utf8');
     5	check('R1/R2/R3所有历史与研究输入SHA保护，workflow逐字前缀',()=>{for(const [f,h]of Object.entries(base)){if(f==='workflow/prototype.md')continue;assert.equal(sha(fs.readFileSync(f)),h,f);}const before=fs.readFileSync(dir+'/workflow-before-R4.md'),after=fs.readFileSync('workflow/prototype.md');assert.equal(sha(before),base['workflow/prototype.md']);assert.ok(after.subarray(0,before.length).equals(before));});
     6	check('原JS/外部atlas/Bali manifest与真实archive配对',()=>{for(const[p,h]of Object.entries({'reference-inputs/js/index.js':'2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35','reference-inputs/js/dependencies.bundle.js':'4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4','reference-inputs/data/ui.webp.json':'0f1830dfd9765229216cba464fdc6e06937a3b3e77dfced3a805f2b47ccdb2ef','reference-inputs/data/bali-manifest.json':'ea11c57fcf780ec77c1d2e789d9868d4e4b44dbea56b29d72991dba0059d94d0'}))assert.equal(sha(fs.readFileSync(p)),h,p);assert.equal(B.archive_sha256,'2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2');});
     7	check('S静态字符串替换逐字重建，不执行包内JS',()=>{const maps=J('evidence/string-map.json').maps.sort((a,b)=>a.original_char-b.original_char);let c=0,parts=[];for(const m of maps){assert.ok(m.original_char>=c);assert.equal(raw.slice(m.original_char,m.original_char+m.call.length),m.call);parts.push(raw.slice(c,m.original_char),JSON.stringify(m.value));c=m.original_char+m.call.length;}parts.push(raw.slice(c));assert.equal(parts.join(''),S);assert.deepEqual(J(dir+'/embedded-manifest.json'),E.entries[58].data);});
     8	check('185文件逐件大小SHA/47GB/内部未知不虚报',()=>{const files=B.items.filter(x=>x.row_kind==='file');assert.equal(files.length,185);assert.equal(files.reduce((s,x)=>s+x.bytes,0),38223750);for(const x of files){const f=F.entries.find(f=>f.relative_path===x.asset_id);assert.equal(f.sha256,x.sha256);assert.equal(f.size,x.bytes);if(f.type==='gb')assert.ok(x.geometry_budget.includes('未知'));}assert.equal(files.filter(x=>x.type==='gb').length,47);assert.equal(new Set(B.items.map(x=>x.id)).size,B.items.length);assert.equal(B.items.length,1426);});
     9	check('JSON Pointer证据及atlas138原契约完全相等',()=>{const cache={};for(const x of B.items){assert.ok(x.evidence?.length,x.id);for(const e of x.evidence){assert.ok(fs.existsSync(e.source),e.source);if(e.json_path)assert.notEqual(pointer(cache[e.source]??=J(e.source),e.json_path),undefined,x.id);}}const atlas=J('reference-inputs/data/ui.webp.json');const frames=B.items.filter(x=>x.row_kind==='atlas_frame');assert.equal(frames.length,138);for(const x of frames){const orig=atlas.frames[x.asset_id];assert.deepEqual(x.atlas_contract,orig);assert.ok(orig.frame.x+orig.frame.w<=1751&&orig.frame.y+orig.frame.h<=1748);assert.equal(orig.rotated,false);}assert.deepEqual(atlas.frames['icon-item-mysterybox.png'],atlas.frames['icon-item-mystery-box.png']);});
    10	check('CSV逐列与JSON完全一致（引号/换行/对象支持）',()=>{const rows=csv(fs.readFileSync('art_asset_bill_of_materials.csv','utf8')),cols=rows.shift();assert.equal(rows.length,B.items.length);for(const[i,x]of B.items.entries()){assert.equal(rows[i].length,cols.length);for(const[j,k]of cols.entries())assert.equal(rows[i][j],x[k]===undefined?'':typeof x[k]==='string'?x[k]:JSON.stringify(x[k]),x.id+k);}});
    11	check('813manifest分支/658未映射原值不丢，逻辑别名不当真实文件',()=>{const audit=J(dir+'/manifest-reference-audit.json');assert.equal(audit.items.length,813);assert.equal(audit.items.filter(x=>!x.resolved).length,658);for(const r of audit.items){assert.equal(pointer(J(r.source),r.json_path),r.value);if(r.resolved)assert.ok(F.entries.some(f=>f.relative_path===r.resolved));}assert.equal(B.items.filter(x=>x.row_kind==='manifest_reference').length,658);});
    12	check('三图真实字节SHA、尺寸、alpha头；GB拒绝保持无导出',()=>{const headers=J(dir+'/image-headers.json');for(const h of Object.values(headers)){const b=fs.readFileSync(h.path);assert.equal(sha(b),h.sha256);assert.ok(F.entries.some(f=>f.sha256===h.sha256&&f.size===b.length));assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');}assert.equal(headers['ui.webp'].width,1751);assert.equal(headers['jake-tex--2x.webp'].width,512);assert.equal(headers['environment-tex--2x.webp'].width,1024);assert.ok(!fs.existsSync('reference-assets/r4/board-hoverboard.gb'));});
    13	check('D/S取证切片与代码调用原文相等/UTF8字节不混用',()=>{for(const n of fs.readdirSync(dir).filter(n=>n.endsWith('.txt'))){const t=fs.readFileSync(dir+'/'+n,'utf8'),m=t.split('\n')[0].match(/(D|S) UTF16 char\[(\d+),(\d+)\)/);assert.ok(m,n);assert.equal(t.slice(t.indexOf('\n')+1),(m[1]==='D'?D:S).slice(+m[2],+m[3]).replaceAll(';',';\n'));}for(const x of J(dir+'/code-asset-references.json').items){const s=x.source.endsWith('.js')?D:S;assert.ok(s.slice(x.char,x.char+700).includes(x.method));if(x.byte!==null)assert.equal(x.byte,Buffer.byteLength(D.slice(0,x.char)));}assert.ok(J(dir+'/code-asset-references.json').items.some(x=>x.raw_arguments.includes('"board-"+t')));});
    14	check('工作台离线数据逐字一致；非浏览器运行声明',()=>{const h=fs.readFileSync('asset_workbench.html','utf8');const m=h.match(/<script id="bom" type="application\/json">([\s\S]*?)<\/script>/);assert.deepEqual(JSON.parse(m[1]),B);assert.ok(!/<(?:img|script|link)[^>]+(?:src|href)="https?:/.test(h));assert.ok(h.includes('未经过浏览器操作验收'));});
    15	const reports=['README_R4_ANALYSIS.md','art_replacement_plan.md','art_source_options.md','replacement_validation_matrix.md','R4_unknowns-ledger.md'];check('报告/未知账本非空、D0-D8齐、无游戏dist',()=>{for(const f of reports)assert.ok(fs.statSync(f).size>800,f);const t=fs.readFileSync('replacement_validation_matrix.md','utf8');for(let i=0;i<9;i++)assert.ok(t.includes('D'+i));assert.ok(!fs.existsSync('dist'));});
    16	check('原文切片逐行回原UTF16/UTF8定位',()=>{execFileSync(process.execPath,['scripts/r4-source-locations.mjs'],{stdio:'pipe'});assert.equal(J(dir+'/source-locations.json').items.length,8);});
    17	    fs.writeFileSync(dir+'/analysis-validation.json',JSON.stringify({attempt:1,status:'PASS_STATIC_DELIVERY',command:'node scripts/validate-r4-analysis.mjs',node:process.version,time:new Date().toISOString(),checks,baseline_files:Object.keys(base).length,rows:B.items.length,gb:'BLOCKED_TYPE_REJECTED_NOT_DECODED',browser:'NOT_RUN',device_2GB:'NOT_RUN',npm:'NOT_APPLICABLE_PROTOTYPE_ANALYSIS'},null,2));
    18	const packageFiles=[...reports,'art_asset_bill_of_materials.json','art_asset_bill_of_materials.csv','asset_workbench.html','file_manifest.json','file_manifest.csv','resource_budget.json','memory_budget_summary.json','workflow/prototype.md','reference-inputs/data/ui.webp.json','reference-inputs/data/bali-manifest.json','reference-inputs/data/chunks-basic.json','reference-inputs/data/chunks-full.json','reference-inputs/data/chunks-idle.json','evidence/runtime-memory/embedded-configs.json'];for(const n of fs.readdirSync(dir))if(!['release-verification.json','package-manifest.json','validation-failure.json','portable-package-check.json'].includes(n))packageFiles.push(dir+'/'+n);for(const n of fs.readdirSync('scripts'))if(n.startsWith('r4-')||n==='validate-r4-analysis.mjs')packageFiles.push('scripts/'+n);const files=[...new Set(packageFiles)].sort();const manifest=files.map(f=>({path:f,size:fs.statSync(f).size,sha256:sha(fs.readFileSync(f))}));fs.writeFileSync(dir+'/package-manifest.json',JSON.stringify({scope:'独立R4分析；不分发原图片/GB/完整游戏源码，原输入需用户既有ZIP；此清单不自包含',files:manifest},null,2));files.push(dir+'/package-manifest.json');
    19	const table=Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});function crc(b){let c=0xffffffff;for(const n of b)c=table[(c^n)&255]^(c>>>8);return(c^0xffffffff)>>>0;}let offset=0;const local=[],central=[],entries=[];for(const f of files){assert.ok(!f.startsWith('/')&&!f.split('/').includes('..'));const b=fs.readFileSync(f),z=deflateRawSync(b),name=Buffer.from(f),sum=crc(b),h=Buffer.alloc(30),c=Buffer.alloc(46);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE(sum,14);h.writeUInt32LE(z.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(name.length,26);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt16LE(33,14);c.writeUInt32LE(sum,16);c.writeUInt32LE(z.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);local.push(h,name,z);central.push(c,name);entries.push({path:f,size:b.length,compressed_size:z.length,sha256:sha(b),crc32:sum,offset});offset+=30+name.length+z.length;}const cen=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cen.length,12);end.writeUInt32LE(offset,16);const release='releases/Subway_Surfers_Bali_88788_R4_art_dependency_analysis.zip';fs.writeFileSync(release,Buffer.concat([...local,cen,end]));const zip=fs.readFileSync(release);let cp=offset;for(const e of entries){const p=e.offset,n=zip.readUInt16LE(p+26);assert.equal(zip.readUInt32LE(p),0x04034b50);assert.equal(zip.subarray(p+30,p+30+n).toString(),e.path);const b=inflateRawSync(zip.subarray(p+30+n,p+30+n+e.compressed_size));assert.equal(b.length,e.size);assert.equal(sha(b),e.sha256);assert.equal(crc(b),zip.readUInt32LE(p+14));assert.equal(zip.readUInt32LE(cp),0x02014b50);assert.equal(zip.readUInt32LE(cp+42),p);assert.equal(zip.readUInt32LE(cp+16),e.crc32);assert.equal(zip.readUInt32LE(cp+20),e.compressed_size);assert.equal(zip.readUInt32LE(cp+24),e.size);const cn=zip.readUInt16LE(cp+28);assert.equal(zip.subarray(cp+46,cp+46+cn).toString(),e.path);cp+=46+cn;}assert.equal(cp,zip.length-22);assert.equal(zip.readUInt32LE(cp),0x06054b50);assert.equal(zip.readUInt16LE(cp+10),entries.length);assert.equal(zip.readUInt32LE(cp+16),offset);assert.equal(zip.readUInt32LE(cp+12),cen.length);for(const[f,h]of Object.entries(base))if(f!=='workflow/prototype.md')assert.equal(sha(fs.readFileSync(f)),h,f);fs.writeFileSync(dir+'/release-verification.json',JSON.stringify({attempt:1,status:'PASS',release,bytes:zip.length,sha256:sha(zip),entries:entries.length,uncompressed_bytes:entries.reduce((s,e)=>s+e.size,0),checks:'全部inflate/CRC32/SHA256、local/central/EOCD回读与历史再次SHA保护',files:entries},null,2));console.log(JSON.stringify({status:'PASS_STATIC_DELIVERY',checks:checks.length,rows:B.items.length,baseline:Object.keys(base).length,release,bytes:zip.length,sha256:sha(zip),entries:entries.length,browser:'NOT_RUN',gb:'BLOCKED'},null,2));
    20	}catch(e){fs.writeFileSync(dir+'/validation-failure.json',JSON.stringify({attempt:1,status:'FAIL',error:String(e),checks},null,2));console.error('R4验证失败：'+e.stack);process.exitCode=1;}
Tool:      1	<!DOCTYPE html>
     2	<html style="height: 100%">
     3	  <head>
     4	    <meta charset="UTF-8" />
     5	    <title>Subway Surfers Bali</title>
     6	    <meta name="apple-mobile-web-app-capable" content="yes" />
     7	    <meta
     8	      name="viewport"
     9	      content="width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, shrink-to-fit=no"
    10	    />
    11	    <meta
    12	      name="keywords"
    13	      content="Subway parkour,Survive,Survival games,Survival,Sports"
    14	    />
    15	    <meta
    16	      name="description"
    17	      content="Dodge oncoming trains as fast as you can and choose your favorite character to surf the subway with a skateboard. Dodge the police and get high scores. The subway is about to leave, what are you waiting for?"
    18	    />
    19	    <style>
    20	      * {
    21	        padding: 0;
    22	        margin: 0;
    23	      }
    24	      html,
    25	      body {
    26	        width: 100%;
    27	        height: 100%;
    28	        /* overflow: hidden;
    29			width: 100%;
    30			height: 100%;
    31			min-height: 100%;
    32			max-height: 100%;
    33			position: absolute;
    34			top: 0;
    35			left: 0;
    36			margin: 0;
    37			padding: 0;
    38			-webkit-text-size-adjust: none;
    39			touch-action: pan-x pan-y; */
    40	        background-color: white;
    41	      }
    42	      .game {
    43	        width: 100vw;
    44	        height: 92%;
    45	        background-color: white;
    46	      }
    47	      .game iframe {
    48	        width: 100%;
    49	        height: 100%;
    50	        pointer-events: all;
    51	      }
    52	      .foot {
    53	        position: absolute;
    54	        top: 92%;
    55	        left: 0;
    56	        width: 100%;
    57	        height: 52px;
    58	        /* background-color: black; */
    59	      }
    60	    </style>
    61	  </head>
    62	  <body>
    63	    <div class="game">
    64	      <iframe
    65	        id="iframe"
    66	        frameborder="0"
    67	        oncontextmenu="event.preventDefault()"
    68	      ></iframe>
    69	    </div>
    70	    <div class="foot">
    71	      <ins
    72	        class="adsbygoogle"
    73	        style="display: inline-block; width: 100%; height: 50px"
    74	        data-ad-client="ca-pub-3214612466403714"
    75	        data-ad-slot="3680779967"
    76	      >
    77	      </ins>
    78	      <script>
    79	        (adsbygoogle = window.adsbygoogle || []).push({});
    80	      </script>
    81	    </div>
    82	  </body>
    83	  <script>
    84		function getQueryParams(url = window.location.href) {
    85			// 创建一个URL对象
    86			const urlObj = new URL(url);
    87	
    88			// 获取查询参数字符串
    89			const searchParams = urlObj.searchParams;
    90			const params = {};
    91	
    92			// 遍历所有参数并添加到对象中
    93			searchParams.forEach((value, key) => {
    94				// 如果参数名已存在，将其转换为数组
    95				if (params[key]) {
    96					if (Array.isArray(params[key])) {
    97						params[key].push(value);
    98					} else {
    99						params[key] = [params[key], value];
   100					}
Tool:      1	<!DOCTYPE html>
     2	<html lang="en">
     3	<head>
     4	<meta charset="UTF-8">
     5	<script src="poki-sdk.js"></script>
     6	<meta http-equiv="content-type" content="text/html; charset=UTF8">
     7	<meta http-equiv="X-UA-Compatible" content="IE=edge">
     8	<meta name="apple-mobile-web-app-capable" content="yes">
     9	<meta name="apple-mobile-web-app-status-bar-style" content="black">
    10	<meta name="viewport" content="height=device-height, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, minimal-ui, viewport-fit=cover" />
    11	<meta name="description" content>
    12	<link rel="manifest" href="subwaysurfers.webmanifest">
    13	<title>Subway Surfers Web</title>
    14	<style>
    15	        body, html { 
    16	            margin: 0;
    17	            height: 100%;
    18	            background-color: #0b316b;
    19	            overflow: hidden;
    20	            background-image: url('assets/preload/splash.png');
    21	            background-repeat: no-repeat;
    22	            background-position: center;
    23	            background-size: 90%;
    24	        }
    25	
    26	        #message {
    27	            text-align: center;
    28	            font-size: 8px;
    29	            z-index: 5;
    30	            font-family: "Verdana", sans-serif;
    31	            color: #fff;
    32	            position: fixed;
    33	            width: 100%;
    34	            z-index: 9999;
    35	        }
    36	
    37	        .dot {
    38	            display: inline;
    39	            margin-left: 0.2em;
    40	            margin-right: 0.2em;
    41	            position: relative;
    42	            top: -1em;
    43	            font-size: 3.5em;
    44	            opacity: 0;
    45	            animation: showHideDot 2.5s ease-in-out infinite;
    46	        }
    47	
    48	        .dot.one { animation-delay: 0.2s; }
    49	        .dot.two { animation-delay: 0.4s; }
    50	        .dot.three { animation-delay: 0.6s; }
    51	
    52	        @keyframes showHideDot {
    53	            0% { opacity: 0; }
    54	            50% { opacity: 1; }
    55	            60% { opacity: 1; }
    56	            100% { opacity: 0; }
    57	        }
    58	
    59	    </style>
    60	</head>
    61	<body>
    62	<script>
    63	        window.NOSW = true;
    64	        window.GAME_CONFIG = {
    65	            pokiSdkDebug: false,
    66	            leaderboard: 'mockup',
    67	            bundlesPath: 'bundles/',
    68	            quality: 'high'
    69	        }
    70	    </script>
    71	<div id="message">
    72	<h1>Loading</h1>
    73	<h1 class="dot one">.</h1><h1 class="dot two">.</h1><h1 class="dot three">.</h1>
    74	</div>
    75	<script src="js/loading.js"></script>
    76	<script src="js/boot.js"></script>
    77	<script>
    78	    window.open = ()=>{};
    79	    const createElementByHTML = html => {
    80	        const div = document.createElement("div");
    81	        div.innerHTML = html;
    82	        return div.firstChild;
    83	    };
    84	
    85	    function showMessage(str){
    86	        const dom=document.getElementById("msg2");
    87	        if (dom){
    88	            dom.innerHTML = str;
    89	            dom.style.display = 'flex';
    90	            setTimeout(()=>{
    91	                dom.style.display = 'none';
    92	                dom.innerHTML = '';
    93	            },2000);
    94	        } else {
    95	            const msg = createElementByHTML('<div id="msg2" style="position: fixed;top: 46vh;left: 23vw;width: 50vw;height: 6vh;z-index: 9999999;display: none;border-radius: 2vw;align-items: center;justify-content: center;color: white;background: rgba(0,0,0,0.6);padding:2vh 2vw;text-align:center;"></div>');
    96	            document.body.appendChild(msg);
    97	            setTimeout(()=>{
    98	                showMessage(str);
    99	            },100);
   100	        }
Tool: ['/reference-inputs/js/boot.js', '/reference-inputs/js/dependencies.bundle.js', '/reference-inputs/js/index.js', '/reference-inputs/js/loading.js']
Tool: ['/evidence/r3/analysis-validation.json', '/evidence/r3/award-button.txt', '/evidence/r3/award-collect-ui.txt', '/evidence/r3/award-owner.txt', '/evidence/r3/award-ui.txt', '/evidence/r3/awards.txt', '/evidence/r3/baseline.json', '/evidence/r3/checkpoint-full.txt', '/evidence/r3/chunk-component-contract.json', '/evidence/r3/contract-hits.json', '/evidence/r3/data.txt', '/evidence/r3/economy.txt', '/evidence/r3/event-callers.json', '/evidence/r3/focus-hits.json', '/evidence/r3/focus-index.json', '/evidence/r3/game-final-reset.txt', '/evidence/r3/game-reset.txt', '/evidence/r3/game.txt', '/evidence/r3/item.txt', '/evidence/r3/lang.txt', '/evidence/r3/language-plugin.txt', '/evidence/r3/last-hits.json', '/evidence/r3/locale-config.txt', '/evidence/r3/locale.txt', '/evidence/r3/localization-all.json', '/evidence/r3/localization-audit.json', '/evidence/r3/localization-mismatches.json', '/evidence/r3/mission-persist.txt', '/evidence/r3/mission-ui.txt', '/evidence/r3/mission.txt', '/evidence/r3/more-hits.json', '/evidence/r3/nonliteral-classification.json', '/evidence/r3/nonliteral.txt', '/evidence/r3/package-manifest.json', '/evidence/r3/player-checkpoint.txt', '/evidence/r3/portable-package-check.json', '/evidence/r3/prize-delivery.txt', '/evidence/r3/prize-nav-consumers.json', '/evidence/r3/prize-screen-owner.txt', '/evidence/r3/probes.json', '/evidence/r3/random-helper.txt', '/evidence/r3/random-import.txt', '/evidence/r3/random-owner.txt', '/evidence/r3/random.txt', '/evidence/r3/release-verification.json', '/evidence/r3/revive-ui.txt', '/evidence/r3/rewind.txt', '/evidence/r3/route-owner.txt', '/evidence/r3/runtime-capability.json', '/evidence/r3/slices.json', '/evidence/r3/source-locations.json', '/evidence/r3/stats-owner.txt', '/evidence/r3/storage.txt', '/evidence/r3/store-awards.txt', '/evidence/r3/store-full.txt', '/evidence/r3/translation.txt', '/evidence/r3/tutorial-checkpoint.txt', '/evidence/r3/tutorial-events.txt', '/evidence/r3/tutorial-trigger.txt', '/evidence/r3/tutorial-triggers.txt', '/evidence/r3/tutorial.txt', '/evidence/r3/user-final.txt', '/evidence/r3/user-owner.txt', '/evidence/r3/user-persist.txt', '/evidence/r3/validation-failure.json', '/evidence/r3/weighted.txt', '/evidence/r3/workflow-before-R3.md', '/evidence/r3/workflow-history-protection.json']
Tool:      1	,s=p++,c=p,d=0;d<n;d++)l=o===u[d]?s:s+1,s=h[d],c=h[d]=s>c?l>c?c+1:l:l>s?s+1:l;return c},c=({mobileTiers:t=[0,15,30,60],desktopTiers:e=[0,15,30,60],override:i={},glContext:h,failIfMajorPerformanceCaveat:u=!1,benchmarksURL:c="https://unpkg.com/detect-gpu@3.1.13/dist/benchmarks"}={})=>n(void 0,void 0,void 0,(function*(){const d={};if(a)return{tier:0,type:"SSR"};const{isIpad:p=!!(null==s?void 0:s.isIpad),isMobile:f=!!(null==s?void 0:s.isMobile),screenSize:m=window.screen,loadBenchmarks:g=(t=>n(void 0,void 0,void 0,(function*(){const e=yield fetch(c+"/"+t).then(t=>t.json());return e.shift(),e})))}=i;let{renderer:y}=i;const v=(t,e,i,n,r)=>({device:r,fps:n,gpu:i,isMobile:f,tier:t,type:e});let b,_="";if(y)y=o(y),b=[y];else{const t=h||((t,e=!1)=>{const i={alpha:!1,antialias:!1,depth:!1,failIfMajorPerformanceCaveat:e,powerPreference:"high-performance",stencil:!1};t&&delete i.powerPreference;const n=window.document.createElement("canvas"),r=n.getContext("webgl",i)||n.getContext("experimental-webgl",i);return null!=r?r:void 0})(null==s?void 0:s.isSafari12,u);if(!t)return v(0,"WEBGL_UNSUPPORTED");const e=t.getExtension("WEBGL_debug_renderer_info");if(e&&(y=t.getParameter(e.UNMASKED_RENDERER_WEBGL)),!y)return v(1,"FALLBACK");_=y,y=o(y),b=((t,e,i)=>"apple gpu"===e?((t,e,i)=>{let n=[e];if(i){const e="\n      precision highp float;\n      attribute vec3 aPosition;\n      varying float vvv;\n      void main() {\n        vvv = 0.31622776601683794;\n        gl_Position = vec4(aPosition, 1.0);\n      }\n    ",i="\n      precision highp float;\n      varying float vvv;\n      void main() {\n        vec4 enc = vec4(1.0, 255.0, 65025.0, 16581375.0) * vvv;\n        enc = fract(enc);\n        enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);\n        gl_FragColor = enc;\n      }\n    ",r=t.createShader(35633),o=t.createShader(35632),a=t.createProgram();if(o&&r&&a){t.shaderSource(r,e),t.shaderSource(o,i),t.compileShader(r),t.compileShader(o),t.attachShader(a,r),t.attachShader(a,o),t.linkProgram(a),t.detachShader(a,r),t.detachShader(a,o),t.deleteShader(r),t.deleteShader(o),t.useProgram(a);const h=t.createBuffer();t.bindBuffer(34962,h),t.bufferData(34962,new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),35044);const u=t.getAttribLocation(a,"aPosition");t.vertexAttribPointer(u,3,5126,!1,0,0),t.enableVertexAttribArray(u),t.clearColor(1,1,1,1),t.clear(16384),t.viewport(0,0,1,1),t.drawArrays(4,0,3);const l=new Uint8Array(4);t.readPixels(0,0,1,1,6408,5121,l),t.deleteProgram(a),t.deleteBuffer(h),n={801621810:(null==s?void 0:s.isIpad)?["apple a12x gpu"]:["apple a11 gpu","apple a12 gpu","apple a13 gpu","apple a14 gpu"],8016218135:(null==s?void 0:s.isIpad)?["apple a9x gpu","apple a10 gpu","apple a10x gpu"]:["apple a9 gpu","apple a10 gpu"]}[l.join("")]||n}}return n})(t,e,i):[e])(t,y,f)}const w=(yield Promise.all(b.map(t=>n(void 0,void 0,void 0,(function*(){const e=(t=>{const e=f?["adreno","apple","mali-t","mali","nvidia","powervr"]:["intel","amd","radeon","nvidia","geforce"];for(const i of e)if(t.includes(i))return i})(t);if(!e)return;const i=(f?"m":"d")+"-"+e+".json",n=d[i]=d[i]||g(i);let r;try{r=yield n}catch(e){return}const o=(t=>{var e;const i=(t=t.replace(/\([^)]+\)/,"")).match(/\d+/)||t.match(/(\W|^)([A-Za-z]{1,3})(\W|$)/g);return null!==(e=null==i?void 0:i.join("").replace(/\W|amd/g,""))&&void 0!==e?e:""})(t),a="apple"===e;let s=r.filter(([,t])=>t===o);s.length||(s=r.filter(([e])=>e.includes(t)));const h=s.length;if(0===h)return;let u,[c,,,y]=h>1?s.map(e=>[e,l(t,e[0])]).sort(([,t],[,e])=>t-e)[0][0]:s[0],v=Number.MAX_VALUE;const{devicePixelRatio:b}=window,_=m.width*b*(m.height*b);a&&f&&(y=y.filter(([,,,t])=>{var e;return(null!==(e=null==t?void 0:t.indexOf(p?"ipad":"iphone"))&&void 0!==e?e:-1)>-1}));for(const t of y){const[e,i]=t,n=e*i,r=Math.abs(_-n);r<v&&(v=r,u=t)}if(!u)return;const[,,w,x]=u;return[v,w,c,x]}))))).filter(t=>!!t);if(!w.length){const t=r.find(t=>y.includes(t));return t?v(0,"BLOCKLISTED",t):v(1,"FALLBACK",y+" ("+_+")")}const[,x,C,S]=w.sort(([t=Number.MAX_VALUE],[e=Number.MAX_VALUE])=>t-e)[0];if(-1===x)return v(0,"BLOCKLISTED",C,x,S);const T=f?t:e;let A=0;for(let t=0;t<T.length;t++)x>=T[t]&&(A=t);return v(A,"BENCHMARK",C,x,S)}));var d,p=i(223);function f(t){let e;try{e=t===d.LOCAL?window.localStorage:window.sessionStorage;const i="__storage_test__";return e.setItem(i,i),e.removeItem(i),!0}catch(t){return t instanceof DOMException&&(22===t.code||1014===t.code||"QuotaExceededError"===t.name||"NS_ERROR_DOM_QUOTA_REACHED"===t.name)&&e&&0!==e.length}}!function(t){t.LOCAL="local",t.SESSION="session"}(d||(d={}));var m=function(t,e,i,n){return new(i||(i=Promise))((function(r,o){function a(t){try{h(n.next(t))}catch(t){o(t)}}function s(t){try{h(n.throw(t))}catch(t){o(t)}}function h(t){var e;t.done?r(t.value):(e=t.value,e instanceof i?e:new i((function(t){t(e)}))).then(a,s)}h((n=n.apply(t,e||[])).next())}))};var g=function(t,e,i,n){return new(i||(i=Promise))((function(r,o){function a(t){try{h(n.next(t))}catch(t){o(t)}}function 
   1.1	s(t){try{h(n.throw(t))}catch(t){o(t)}}function h(t){var e;t.done?r(t.value):(e=t.value,e instanceof i?e:new i((function(t){t(e)}))).then(a,s)}h((n=n.apply(t,e||[])).next())}))};var y,v=function(t,e,i,n){return new(i||(i=Promise))((function(r,o){function a(t){try{h(n.next(t))}catch(t){o(t)}}function s(t){try{h(n.throw(t))}catch(t){o(t)}}function h(t){var e;t.done?r(t.value):(e=t.value,e instanceof i?e:new i((function(t){t(e)}))).then(a,s)}h((n=n.apply(t,e||[])).next())}))};!function(t){t[t.NONE=0]="NONE",t[t.LOW=1]="LOW",t[t.MEDIUM=2]="MEDIUM",t[t.HIGH=3]="HIGH"}(y||(y={}));const b=new class Device_DeviceClass{constructor(){this.supportedFileFormats={webp:!1,avif:!1},this.customQueries=[],this.caches={query:{},browser:{},os:{},device:{},custom:{}},this.uaData=(new p.UAParser).getResult(),this.isLocalStorageAllowed=f(d.LOCAL),this.isSessionStorageAllowed=f(d.SESSION),this._checkIPadPro()}get desktop(){return!("tablet"===this.uaData.device.type||"mobile"===this.uaData.device.type)}get mobile(){return this.isDevice("mobile")}get phone(){return this.isDevice("phone")}get tablet(){return this.isDevice("tablet")}get android(){return"Android"===this.uaData.os.name}get ios(){return"iOS"===this.uaData.os.name}get kindle(){return this.isDevice("kindle")}get ie(){return"IE"===this.uaData.browser.name}get gpu(){var t;return(null===(t=this.gpuData)||void 0===t?void 0:t.tier)?this.gpuData.tier:2}init(){return v(this,void 0,void 0,(function*(){this.gpuData||(this.supportedFileFormats.webp=yield function(){return g(this,void 0,void 0,(function*(){if(!self.createImageBitmap)return!1;const t=yield fetch("data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=").then(t=>t.blob());return createImageBitmap(t).then(()=>!0,()=>!1)}))}(),this.supportedFileFormats.avif=yield function(){return m(this,void 0,void 0,(function*(){if(!self.createImageBitmap)return!1;const t=yield fetch("data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=").then(t=>t.blob());return createImageBitmap(t).then(()=>!0,()=>!1)}))}(),this.gpuData=yield c())}))}addQuery(...t){this.customQueries.push(...t)}query(t){const e=this.checkCache(t,"query");if(null!==e)return e;const i=this.parseQuery(t);let n=!0;for(let t=0;t<i.length;t++){const e=i[t];switch(e.type){case"browser":n=this.isBrowser(e.value);break;case"os":n=this.isOS(e.value);break;case"device":n=this.isDevice(e.value);break;case"gpu":n=this.isGPU(e.value);break;default:n=this.checkCustom(e)}if(!n)break}return this.addToCache(t,n,"query"),n}isBrowser(t){const e=this.checkCache(t,"browser");if(null!==e)return e;const i=[()=>this.checkCustom({type:"browser",value:t}),()=>{const e=t.split(":");return e.length>1&&this.uaData.browser.version.split(".")[0]===e[1]},()=>{var e;return null!==(e=this.supportedFileFormats[t])&&void 0!==e&&e},()=>this.uaData.browser.name.toLowerCase().replace(" ","-")===t];return this.checkTests(i,t,"browser")}isOS(t){const e=this.checkCache(t,"os");if(null!==e)return e;const i=[()=>this.checkCustom({type:"os",value:t}),()=>{const e=t.split(":");return e.length>1&&this.uaData.os.version.split(".")[0]===e[1]},()=>("mobile"===t||"desktop"===t)&&("mobile"===t?!this.desktop:this.desktop),()=>this.uaData.os.name.toLowerCase().replace(" ","-")===t];return this.checkTests(i,t,"os")}isDevice(t){const e=this.checkCache(t,"device");if(null!==e)return e;const i=[()=>this.checkCustom({type:"device",value:t}),()=>"tablet"===t&&"tablet"===this.uaData.device.type,()=>"mobile"===t&&("tablet"===this.uaData.device.type||"mobile"===this.uaData.device.type),()=>"phone"===t&&"mobile"===this.uaData.device.type,()=>this.uaData.device.model===t];return this.checkTests(i,t,"device")}isGPU(t){return this.gpu===Number(t)}parseQuery(t){return t.split("--").map(t=>{const e=t.split(":").filter(t=>":"!==t);return{type:e.shift(),value:e.join(":")}})}checkCustom(t){const e=this.checkCache(JSON.stringify(t),"custom");if(null!==e)return e;for(let e=0;e<this.customQueries.length;e++){if((0,this.customQueries[e])(t))return this.addToCache(JSON.stringify(t),!0,"custom"),!0}return this.addToCache(JSON.stringify(t),!1,"custom"),!1}checkCache(t,e){return this.caches[e][t]?this.caches[e][t]:null}checkTests(t,e,i){let n=!1;for(let e=0;e<t.length&&(n=t[e](),!n);e++);return this.addToCache(e,n,i),n}addToCache(t,e,i){this.caches[i][t]=e}_checkIPadPro(){const t=this.uaData.ua,e=/Mac OS/.test(t)&&!/like Mac OS/.test(t),i="ontouchstart"in window;e&&i&&(this.uaData.device.type="tablet",this.uaData.device.vendor="apple",this.uaData.device.model="ipad-pro")}};b.addQuery((function(t){return"device"===t.type&&"iPhone6"===t.value&&!(!b.
   1.2	ios||667!==window.outerHeight||375!==window.outerWidth||3!==window.devicePixelRatio)}),(function(t){return"device"===t.type&&"s5"===t.value&&!(!b.android||560!==window.outerHeight||360!==window.outerWidth||3!==window.devicePixelRatio)}),(function(t){if("device"!==t.type||"kindle"!==t.value)return!1;const e=navigator.userAgent;return/Kindle|Silk|KFAPW|KFARWI|KFASWI|KFFOWI|KFJW|KFMEWI|KFOT|KFSAW|KFSOWI|KFTBW|KFTHW|KFTT|WFFOWI/i.test(e)}))},function(t,e,i){"use strict";i.d(e,"a",(function(){return CameraComponent_CameraComponent}));var n=i(37),r=i(146),o=i(69),a=i(16);class Vector4{constructor(t,e,i,n){this.isVector4=!0,this.x=t||0,this.y=e||0,this.z=i||0,this.w=void 0!==n?n:1}set(t,e,i,n){return this.x=t,this.y=e,this.z=i,this.w=n,this}setScalar(t){return this.x=t,this.y=t,this.z=t,this.w=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setZ(t){return this.z=t,this}setW(t){return this.w=t,this}clone(){return new Vector4(this.x,this.y,this.z,this.w)}copy(t){return this.x=t.x,this.y=t.y,this.z=t.z,this.w=void 0!==t.w?t.w:1,this}add(t){return this.x+=t.x,this.y+=t.y,this.z+=t.z,this.w+=t.w,this}addScalar(t){return this.x+=t,this.y+=t,this.z+=t,this.w+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this.z=t.z+e.z,this.w=t.w+e.w,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this.z+=t.z*e,this.w+=t.w*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this.z-=t.z,this.w-=t.w,this}subScalar(t){return this.x-=t,this.y-=t,this.z-=t,this.w-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this.z=t.z-e.z,this.w=t.w-e.w,this}multiplyScalar(t){return this.x*=t,this.y*=t,this.z*=t,this.w*=t,this}applyMatrix4(t){const e=this.x,i=this.y,n=this.z,r=this.w,o=t.elements;return this.x=o[0]*e+o[4]*i+o[8]*n+o[12]*r,this.y=o[1]*e+o[5]*i+o[9]*n+o[1
AI: 已找到R1–R4报告、研究输入和四份历史ZIP。R5将只新增分析证据与交接方案；历史记录未完成浏览器/AHA实测，本轮会继续区分原文事实、防御性建议和待验项，不触发真实广告或账号支付。[{'name': 'list_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'offset': 100, 'limit': 100, 'query': ''}, 'id': 'call_ayBeqcTSh6SC1cliU9pvHlmw', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/index.html', 'offset': 100, 'limit': 100}, 'id': 'call_MxUUxx44Z3DDbJa2v8q9Dzqz', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/game.html', 'offset': 100, 'limit': 160}, 'id': 'call_jbUlkKMfI31S12bcjKj5yYaZ', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/poki-sdk.js', 'offset': 0, 'limit': 30}, 'id': 'call_9UhecUV5qLorF4YXTiFaTNMa', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/workflow/prototype.md', 'offset': 0, 'limit': 140}, 'id': 'call_5wpkIvVxArgPqSgg6tdW6m13', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/store-full.txt', 'offset': 0, 'limit': 110}, 'id': 'call_zjJWQK85jYUnCNdp71ygKj2K', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/user-final.txt', 'offset': 0, 'limit': 130}, 'id': 'call_zx1mHikbmz6dagxz4T4i3MJj', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/09_runtime_memory_and_gameplay.md', 'offset': 0, 'limit': 130}, 'id': 'call_W7qhxqwJa7LeFSRIkLjvOsNz', 'type': 'tool_call'}]
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "query": "", "matched_entries": 185, "offset": 100, "end": 185, "has_more": false, "next_offset": null, "entries": [{"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tricky-tex-1--2x.webp", "size": 11262, "compressed_size": 11267, "is_directory": false, "sha256": "21d10f46170b621e6df5fadfff5ea9522e393b35ba0125be193b2b566e497a57"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/tricky-tex-2--2x.webp", "size": 12572, "compressed_size": 12577, "is_directory": false, "sha256": "2879ac02d870cadde3f8d246ad8329e6be20219ce9c7593d0120713a4585d0af"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/yutani-idle.gb", "size": 226836, "compressed_size": 143848, "is_directory": false, "sha256": "2069e0bcc8a06264c3b3d2e5bc0da9204c0c83df7309ec69b0b6c81cdc66d498"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/yutani-tex--2x.webp", "size": 8604, "compressed_size": 8609, "is_directory": false, "sha256": "972c05004f1d7c3a4b099ebaca670bb0ee33c3dc86341c25d58015622d99d728"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/yutani-tex-1--2x.webp", "size": 8604, "compressed_size": 8609, "is_directory": false, "sha256": "972c05004f1d7c3a4b099ebaca670bb0ee33c3dc86341c25d58015622d99d728"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/characters-idle/yutani-tex-2--2x.webp", "size": 8604, "compressed_size": 8609, "is_directory": false, "sha256": "972c05004f1d7c3a4b099ebaca670bb0ee33c3dc86341c25d58015622d99d728"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/awards.json", "size": 1890, "compressed_size": 310, "is_directory": false, "sha256": "fd42ea4e7100c3268ce57673b608268d208e020b6229feaa7f11c5e8f141f904"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/chunks-basic.json", "size": 35004, "compressed_size": 2822, "is_directory": false, "sha256": "b82fe8479f10763013ceaa52a38c00135f468b0dac0177446f93d0a7fb7aace0"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/chunks-full.json", "size": 1289575, "compressed_size": 62635, "is_directory": false, "sha256": "c41d3e0138a51308e5c3ba4e3bbaa1b49c30869428dacb1dbd815190397b59d1"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/chunks-idle.json", "size": 1296, "compressed_size": 231, "is_directory": false, "sha256": "f6c77ffeed4967654f066e2e8e33eb7e97679e443d5a9256ecafe5ec910358d7"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-ar.json", "size": 14071, "compressed_size": 4054, "is_directory": false, "sha256": "17956e36e190835de5ebade7d2882262cf300cba1210cabe00dcff35e09b90c9"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-en.json", "size": 10353, "compressed_size": 3320, "is_directory": false, "sha256": "1c5c459ae3d2c541a8d096622887550e0da07bac676545ba2870f0c8f875a6d4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-es.json", "size": 11629, "compressed_size": 3930, "is_directory": false, "sha256": "28d958284d4475c7bdf9ebebfc95b5601a57c1ff7cd3a3fb1e41257b67d7bdaf"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-fil.json", "size": 12203, "compressed_size": 3557, "is_directory": false, "sha256": "cb91523faf81634665c470ec4494c67a70a63765e0cd444a32692ff5c4a5e9bf"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-fr.json", "size": 11629, "compressed_size": 3930, "is_directory": false, "sha256": "28d958284d4475c7bdf9ebebfc95b5601a57c1ff7cd3a3fb1e41257b67d7bdaf"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-hi.json", "size": 17908, "compressed_size": 4327, "is_directory": false, "sha256": "aa146c4e7dfdc4edd3eea07d17ae237425f90a390d38d3b2d5689b12a4348a4c"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-id.json", "size": 11821, "compressed_size": 3529, "is_directory": false, "sha256": "6cc8196dd4418d2f73fa1078c90bc4281f5c90edee768f50b3243b7984fcca93"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-ph.json", "size": 11629, "compressed_size": 3930, "is_directory": false, "sha256": "28d958284d4475c7bdf9ebebfc95b5601a57c1ff7cd3a3fb1e41257b67d7bdaf"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-pt-br.json", "size": 10856, "compressed_size": 3622, "is_directory": false, "sha256": "15b08fc2010eab494a989a4187c82181147204a178f00fea01f5a26e1bda9c7f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-sw.json", "size": 10938, "compressed_size": 3635, "is_directory": false, "sha256": "fe1a751d737a53a88562d3d80602b01caa5ece33e002612fa1e8cae778880287"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/data/lang-ur.json", "size": 14144, "compressed_size": 4217, "is_directory": false, "sha256": "3dadd34df55067cb12a40491dce9f9e81673bbdc2918370571bfc2052c48a441"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/font/lilita-one.woff2", "size": 20104, "compressed_size": 20114, "is_directory": false, "sha256": "4e460286778f3b0f5be20fd98a7537e4d147327446781ab9c48d151fe0631a93"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/font/stencilia.woff2", "size": 22040, "compressed_size": 22050, "is_directory": false, "sha256": "51eb939965edafc857eeb2399a3ac0a2fbfc8ecd41afcd8e82be1ab3a4b5b4bf"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/font/titan-one.woff2", "size": 18360, "compressed_size": 18370, "is_directory": false, "sha256": "64556afb420ffb78bad1ac51bed82830a406d65bfd5473f85f2c8e442062bd98"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/atlanta-scroll--2x.webp", "size": 2096, "compressed_size": 1996, "is_directory": false, "sha256": "12a3e4f7d8fc1174934c2cbb9399b1818351c7eae4173f3843223c3336523994"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/effects-tex--2x.webp", "size": 656, "compressed_size": 661, "is_directory": false, "sha256": "29aac6a78d3a4107fb6974f71b7c35bd457db292eaedabaa6a9c07f8aabd31c7"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/enemies--2x.webp", "size": 10926, "compressed_size": 10931, "is_directory": false, "sha256": "930f390299b2ad932adf934628293662880a5196e237b36f34089c61fd8291ea"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/halo--2x.webp", "size": 1014, "compressed_size": 1019, "is_directory": false, "sha256": "415ccf8460e406de09a6a2b3ac36862bfaef6bc85909219926ed330c4151f722"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/jetpack-smoke--2x.webp", "size": 23056, "compressed_size": 23041, "is_directory": false, "sha256": "6afc177fb6ff14791aae063e4cbba97616963e6efc1c65c488ddf8a53d64a07f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/model-dog-catch.gb", "size": 125952, "compressed_size": 68137, "is_directory": false, "sha256": "87b874bf738ec6181ca5ea67319a19e38fc5f3b4e37b1f6ef1ef7dbc83de83c0"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/model-dog-movement.gb", "size": 82324, "compressed_size": 55051, "is_directory": false, "sha256": "e3b15c021c0d58383a96906fc002ac4e9a055d11e5d1431a3fc38eee5b34eeca"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/model-guard-catch.gb", "size": 163980, "compressed_size": 109433, "is_directory": false, "sha256": "2b228f2a5a15750bc47e5634925f1889f1691501c17ab9e30658481bbe45031a"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/model-guard-movement.gb", "size": 156452, "compressed_size": 101524, "is_directory": false, "sha256": "cc0204f20269fa056bc30cb40e57f4c45a576417683f4a64d333e27fd1de055f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/ocean--2x.webp", "size": 2928, "compressed_size": 2933, "is_directory": false, "sha256": "f7ba7b412bb17a9c9589495e87bfbb6646f9a3d6cae2b6f96f363db4472aacf3"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/shadow--2x.webp", "size": 8522, "compressed_size": 8469, "is_directory": false, "sha256": "7c83dd425f6c889df74b1b349822a20ce395605c2f936dd8ff55eba262c6a2e6"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/spray-splash--2x.webp", "size": 1976, "compressed_size": 1981, "is_directory": false, "sha256": "d2137eaf2912fde30e139b135cc0e0ba2bbb714815189bf4b5b4a1ce9bd9da33"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-basic/waterfall--2x.webp", "size": 296, "compressed_size": 301, "is_directory": false, "sha256": "a8c68d7be448eb317952d709873130e4fd367415cf4f3fb2cd2dc38b0f183f27"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-full/props.gb", "size": 620836, "compressed_size": 459828, "is_directory": false, "sha256": "9fd4deedea9d54e1247f94016f213360cd578f84a144835f40d7be50a30425f8"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-idle/mystery-box.gb", "size": 6500, "compressed_size": 3999, "is_directory": false, "sha256": "7d11c6b9bd745ff81d6e5742e5387b545ce537cb5b227367e3fa15ec36c8ea0f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-idle/props-start.gb", "size": 38240, "compressed_size": 35087, "is_directory": false, "sha256": "04a5b2d3213ac70f11b0fe2ce592bfdf85a2fba5026e6724bb93c5db2adaa432"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/game-idle/props-tex--2x.webp", "size": 17946, "compressed_size": 17956, "is_directory": false, "sha256": "3fd70b00ebb8e12bee43ea1a85c8886d01e6c58c2c31cbf90df2966f8f56d4f4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/app-icon-144.png", "size": 3338, "compressed_size": 3343, "is_directory": false, "sha256": "95e6e03126babd785a270813b7ad63e3dde3336daac31efdb219d4ea59eb32c7"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-00-brody.png", "size": 1460, "compressed_size": 1465, "is_directory": false, "sha256": "bcdf277643c62593adcc444151b1d89d1b558fa5f58788ea08bcb9c4d6a5267e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-01-tagbot.png", "size": 1478, "compressed_size": 1483, "is_directory": false, "sha256": "175ef9969bd3e9c2977facefba8ee05786231635a62155b86e1bc33930d7c0e0"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-02-tasha.png", "size": 1680, "compressed_size": 1685, "is_directory": false, "sha256": "74a015f076fb24f1f0bcf8beaaa8534218521277ca77a99e9698a6c76f251646"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-03-ninja.png", "size": 1118, "compressed_size": 1123, "is_directory": false, "sha256": "88d209ceb340f1cbc70a92e09abe6a628030d66cc52851efbcdf78f08110ea8b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-04-lucy.png", "size": 1760, "compressed_size": 1765, "is_directory": false, "sha256": "87cb4ec2e0e4d38df9079df1bef2071f6523c1768126c5127accc70e345ddb2b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-05-king.png", "size": 1514, "compressed_size": 1519, "is_directory": false, "sha256": "678d92cd17b6a3fd4206e4ff087a3843b8acf60849e26b9def56f0549b5cf1bb"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-07-yutani.png", "size": 1292, "compressed_size": 1297, "is_directory": false, "sha256": "ad39a7cc3ba3c1219eff4e6a8600ace9b80dcab49f36d79acfae301fbf12574e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-08-spike.png", "size": 1532, "compressed_size": 1537, "is_directory": false, "sha256": "020f623601ef6cc5da5f6c28678d2789fc41b230fa2e3209a3cba834f69b6bb1"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-09-fresh.png", "size": 1470, "compressed_size": 1475, "is_directory": false, "sha256": "d494f957209dd4581716da42a734434032c1f9672e22188863a74cb41cf02db5"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-11-tricky.png", "size": 1794, "compressed_size": 1799, "is_directory": false, "sha256": "2eda24e95d04e6dc0ae98d7ec9ec5a232108e082c503fe043433e7e9fc1e43e4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/images/icon-friend.png", "size": 336, "compressed_size": 341, "is_directory": false, "sha256": "b36290792d0d2fb6f005c1d6cd2a0468d066c53c057707aa3e69548dc0735fc5"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/preload/splash.png", "size": 13954, "compressed_size": 13959, "is_directory": false, "sha256": "9bfadc38851e7a5e70b6ec54e80e8d7806a7852d1f6ca217bc587077b3deeef4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/preload/splash.webp", "size": 14858, "compressed_size": 14863, "is_directory": false, "sha256": "456f1afa231edbb429f015b0a944a48bea6f9affcdc2318bec0ef46587b6a870"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/ui/ui.webp", "size": 250104, "compressed_size": 249516, "is_directory": false, "sha256": "58552fcdfd4f42a2b6c262afda6e52418d483efbadb65a27c6bba055ea6aa869"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/assets/ui/ui.webp.json", "size": 27945, "compressed_size": 3764, "is_directory": false, "sha256": "0f1830dfd9765229216cba464fdc6e06937a3b3e77dfced3a805f2b47ccdb2ef"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/audio-basic/theme.ogg", "size": 653810, "compressed_size": 651929, "is_directory": false, "sha256": "ac5bbeae83019348aacfdd0843777e0b4cf4e1b41c33725861e4791ce9523755"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-basic/environment-basic.gb", "size": 528212, "compressed_size": 504039, "is_directory": false, "sha256": "7a18e0f49fba8b22b5b792dea6677a6be0bb7e94f90cc8c0b21a8e3ec67431ad"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-basic/trains-basic.gb", "size": 24028, "compressed_size": 21613, "is_directory": false, "sha256": "d8d374279f46f4ee1c5233fa13fa7576fa9150d4f23d6c457fef33a719272335"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-full/environment-full.gb", "size": 2217456, "compressed_size": 2107157, "is_directory": false, "sha256": "b03a5002418b3b2225c6f1a3d19908afba874e61c5ed8e057705603e15f9c726"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-full/trains-full.gb", "size": 86796, "compressed_size": 76354, "is_directory": false, "sha256": "dde5c5931cd402b418367caac159cadfc5de13d496e249bb3a2236b67d41fe93"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/environment-idle.gb", "size": 44812, "compressed_size": 39976, "is_directory": false, "sha256": "c96f9aad8c569ce112be6c6a61ad7f61911f862090711c8df9f19b13afac35ac"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/environment-tex--2x.webp", "size": 23220, "compressed_size": 23057, "is_directory": false, "sha256": "96ce3e088df08cd65e139d4bd5e1e1f54abb4f4b4e4773889501e5480c6ad933"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/environment-tex@2x-62a3259516e1d.webp", "size": 23220, "compressed_size": 23057, "is_directory": false, "sha256": "96ce3e088df08cd65e139d4bd5e1e1f54abb4f4b4e4773889501e5480c6ad933"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/train-start-cc3e0b070cf68.webp", "size": 22912, "compressed_size": 22783, "is_directory": false, "sha256": "6ed1f29c278fd1026b710f7064ae43811496f35d467dd37a72a819421f106b9b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/train-start.webp", "size": 22912, "compressed_size": 22783, "is_directory": false, "sha256": "6ed1f29c278fd1026b710f7064ae43811496f35d467dd37a72a819421f106b9b"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/trains-idle.gb", "size": 39376, "compressed_size": 35293, "is_directory": false, "sha256": "c7221bb86917fb96e81563f255d92ee18324a899a5ff41cc223add202cb71efa"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/trains-tex--2x.webp", "size": 3414, "compressed_size": 3388, "is_directory": false, "sha256": "607b29ec1d1e0233525f5a73a5c97d4f15d91f2d8f9614abbe7b104d79c2b707"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/game-idle/trains-tex@2x-c90388cf3de24.webp", "size": 3414, "compressed_size": 3388, "is_directory": false, "sha256": "607b29ec1d1e0233525f5a73a5c97d4f15d91f2d8f9614abbe7b104d79c2b707"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/bundles/1106-bali/manifest.json", "size": 3914, "compressed_size": 454, "is_directory": false, "sha256": "ea11c57fcf780ec77c1d2e789d9868d4e4b44dbea56b29d72991dba0059d94d0"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/cdn-cgi/challenge-platform/h/b/scripts/jsd/7ff8d35b/main.js", "size": 7352, "compressed_size": 3295, "is_directory": false, "sha256": "95ae9980014ca79e2d38a0d1b76f58966f20a76b2829e8236c6eb794435f40ea"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/cdn-cgi/challenge-platform/scripts/jsd/main.js", "size": 7352, "compressed_size": 3295, "is_directory": false, "sha256": "95ae9980014ca79e2d38a0d1b76f58966f20a76b2829e8236c6eb794435f40ea"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/cdn-cgi/rum.html", "size": 48, "compressed_size": 50, "is_directory": false, "sha256": "90443f4f3756c9a7b79ec1fbc2c8d76775e8bb793d0752932301811ce01d94eb"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/game.html", "size": 3282, "compressed_size": 1274, "is_directory": false, "sha256": "11db21f1717f55be34b65a298031bdcaf70e85df8025da4bd75a80df8097aea0"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/index.html", "size": 5978, "compressed_size": 2257, "is_directory": false, "sha256": "39e788a059e2cad6ede182ebabbdef770aa47c39f7c5d2cb94c21a3a963d477e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/js/boot.js", "size": 2623, "compressed_size": 926, "is_directory": false, "sha256": "3b4f7afca494cd2cabe4a608055e3a1e814e23b20c95b641cabf5c309f9d9b3e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/js/dependencies.bundle.js", "size": 1572524, "compressed_size": 447561, "is_directory": false, "sha256": "4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/js/index.js", "size": 932222, "compressed_size": 239693, "is_directory": false, "sha256": "2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/js/index.js-bak", "size": 932237, "compressed_size": 239679, "is_directory": false, "sha256": "531ecba9b6af95ed105446a96ad20b205c6245b4278e2f29f682c79cdbefe550"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/js/loading.js", "size": 2824, "compressed_size": 845, "is_directory": false, "sha256": "c5e99f38b60ab00fe896fc7d60fcf034ce0698119ab0ec215b91946f6665552e"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/js/workers/worker.0a8b30d0071f04d38b17.js", "size": 109908, "compressed_size": 34890, "is_directory": false, "sha256": "1508c36e9d171e511b9a5eede15579500524195bfb30e73f721f4744b3f1d276"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk-core-v2.234.2.js", "size": 216066, "compressed_size": 37791, "is_directory": false, "sha256": "173829b2b5cdca5da416389bee476a860249f9c4ff2772baa5ec56fe2fde170d"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk.js", "size": 2454, "compressed_size": 1070, "is_directory": false, "sha256": "45c0d5b49fe4bff2372ccac7ab67870ce21a1da81ddaf3a108cb8efd7ba8c62f"}, {"path": "www.volcanoh5game.com/Subway_Surfers_Bali/subwaysurfers.webmanifest", "size": 1524, "compressed_size": 315, "is_directory": false, "sha256": "d3a82a6180be150cd666e9a6c714cc78c6061e004fbdb543dbf29c46d99b1de4"}]}
Tool:    101				} else {
   102					params[key] = value;
   103				}
   104			});
   105			return params;
   106		}
   107		const pm = getQueryParams();
   108		if (pm && pm.bannerTest === 'yes') {
   109			document.querySelector('body > div.foot')?.remove();
   110			// 修改class为"game"的div元素的height样式为100%
   111			const gameDiv = document.querySelector('body > div.game');
   112			if (gameDiv) {
   113				gameDiv.style.height = '100%';
   114			}
   115		}
   116	</script>
   117	  <script>
   118	    if (!window.a_bridge) {
   119	      document.getElementById("iframe").src = "game.html";
   120	    }
   121	  </script>
   122	  <script src="https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js"></script>
   123	  <script>
   124	    function gameInit() {
   125	      window.h5sdk.init(4915795, "", "", "", "", {
   126	        ga: {
   127	          id: "UA-217637538-6",
   128	        },
   129	        adsence: {
   130	          client: "ca-pub-3214612466403714",
   131	          "data-ad-frequency-hint": "45s",
   132	          // "data-adbreak-test": "on",
   133	          "data-ad-channel": "7110309969",
   134	          callback: () => {
   135	            window.h5sdk.athenaSend("game_start");
   136	            window.h5sdk.adConfig({
   137	              preloadAdBreaks: "on",
   138	              onReady: () => {
   139	                console.log("😋 ", "adconfig success");
   140	                window.h5sdk.adBreak({
   141	                  type: "preroll",
   142	                  name: "mypreroll",
   143	                  adBreakDone: () => {
   144	                    console.log("😋 adBreakDone outside");
   145	                  },
   146	                });
   147	              },
   148	            });
   149	          },
   150	        },
   151	      });
   152	      let isShowNext = true;
   153	      window.addEventListener("message", (evt) => {
   154	        console.log('listerner message: ' , evt.data);
   155	        if (evt && evt.data === "next" && isShowNext) {
   156	          console.log("🪧 show next Ad!!!!");
   157	          isShowNext = false;
   158	          window.h5sdk.adBreak({
   159	            type: "next",
   160	            name: "mynext",
   161	          });
   162	          setTimeout(() => {
   163	            isShowNext = true;
   164	          }, 500);
   165	          console.log("next");
   166	        } else if (evt && evt.data === "reward") {
   167	          console.log("🎁 show reward Ad!!!!");
   168	          window.h5sdk.adBreak({
   169	            type: "reward",
   170	            name: "myreward",
   171	            adDismissed: () => {
   172	              console.log("adDismissed");
   173	            },
   174	            adViewed: () => {
   175	              console.log("adViewed");
   176	            },
   177	            beforeReward: (showAdFn) => {
   178	              showAdFn();
   179	            },
   180	            adBreakDone: (info) => {
   181	              const iframe = document.getElementById("iframe").contentWindow;
   182	              if (info.breakStatus === "viewed") {
   183	                iframe.postMessage("rewardSuccess");
   184	              } else if (info.breakStatus === "dismissed") {
   185	                iframe.postMessage("rewardDismissed");
   186	              } else {
   187	                iframe.postMessage("rewardFailed");
   188	              }
   189	            },
   190	          });
   191	        } else if (
   192	          evt &&
   193	          evt.data &&
   194	          typeof evt.data === "object" &&
   195	          evt.data.command === "reportScore"
   196	        ) {
   197	            console.log("🏆 reportScore", evt.data.params);
   198	          	const { params } = evt.data;
   199	            window.h5sdk.reportGamePointsOrGameResult(params);
   200	        }
Tool:    101	    }
   102	</script>
   103	</body>
   104	</html>
Tool:      1	(()=>{var e=function(e){var n=RegExp("[?&]"+e+"=([^&]*)").exec(window.location.search);return n&&decodeURIComponent(n[1].replace(/\+/g," "))},n="kids"===e("tag"),o=new(function(){function e(){var e=this;this.queue=[],this.init=function(n){return void 0===n&&(n={}),new Promise((function(o,t){e.enqueue("init",n,o,t)}))},this.rewardedBreak=function(){return new Promise((function(e){e(!1)}))},this.noArguments=function(n){return function(){e.enqueue(n)}},this.oneArgument=function(n){return function(o){e.enqueue(n,o)}},this.handleAutoResolvePromise=function(){return new Promise((function(e){e()}))},this.handleAutoResolvePromiseObj=function(){return new Promise((function(e){e()}))},this.throwNotLoaded=function(){console.debug("PokiSDK is not loaded yet. Not all methods are available.")}}return e.prototype.enqueue=function(e,o,t,i){var r={fn:e,options:o,resolveFn:t,rejectFn:i};n?i&&i():this.queue.push(r)},e.prototype.dequeue=function(){for(var e=function(){var e=n.queue.shift(),o=e,t=o.fn,i=o.options;"function"==typeof window.PokiSDK[t]?(null==e?void 0:e.resolveFn)||(null==e?void 0:e.rejectFn)?window.PokiSDK[t](i).then((function(){for(var n=[],o=0;o<arguments.length;o++)n[o]=arguments[o];"function"==typeof e.resolveFn&&e.resolveFn.apply(e,n)})).catch((function(){for(var n=[],o=0;o<arguments.length;o++)n[o]=arguments[o];"function"==typeof e.rejectFn&&e.rejectFn.apply(e,n)})):void 0!==(null==e?void 0:e.fn)&&window.PokiSDK[t](i):console.error("Cannot execute "+e.fn)},n=this;this.queue.length>0;)e()},e}());window.PokiSDK={init:o.init,initWithVideoHB:o.init,customEvent:o.throwNotLoaded,destroyAd:o.throwNotLoaded,getLeaderboard:o.handleAutoResolvePromiseObj},["disableProgrammatic","gameLoadingStart","gameLoadingFinished","gameInteractive","roundStart","roundEnd","muteAd"].forEach((function(e){window.PokiSDK[e]=o.noArguments(e)})),["setDebug","gameplayStart","gameplayStop","gameLoadingProgress","happyTime","setPlayerAge","togglePlayerAdvertisingConsent","toggleNonPersonalized","setConsentString","logError","sendHighscore","setDebugTouchOverlayController"].forEach((function(e){window.PokiSDK[e]=o.oneArgument(e)}));var t,i=((t=window.pokiSDKVersion)||(t=e("ab")||"v2.234.2"),"poki-sdk-"+(n?"kids":"core")+"-"+t+".js"),r=document.createElement("script");r.setAttribute("src",i),r.setAttribute("type","text/javascript"),r.setAttribute("crossOrigin","anonymous"),r.onload=function(){return o.dequeue()},document.head.appendChild(r)})();
Tool:      1	# 当前阶段记录：原包冷启动逆向分析
     2	
     3	## 范围与参考
     4	用户已授权解析Subway Surfers Bali，gameId=88788。本轮仅冷启动技术链，不做新游戏原型、换皮、重建或发布，不推进美术/代码/测试阶段。
     5	参考：ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip；根www.volcanoh5game.com/Subway_Surfers_Bali/。
     6	已读取所选冻结逆向总集与hosted-minigame-harvest入口/流程资料、通用品类与原生Web资料；仅使用其证据纪律，不套生产流程或其它城市案例。
     7	
     8	## 决策与原型定义要求的适用边界
     9	这是分析交付，不设计玩法/成功失败条件或首版游戏。原版冷启动状态链为外壳/iframe→Poki init→Webpack entry栅栏→平台init→preload/font→idle/basic资源→逻辑标题→角色必要资源→intro→RUNNING→真实操作与后续呈现（未实测）。页面布局仅取证：外壳92%游戏+footer，bannerTest=yes可100%；内页splash/Loading覆盖，再canvas/title。保持原版lang=en及既有文案，不改资源/源码。
    10	分析成功条件：逐层有证据定位、错误/重试/缓存边界、未知登记，可下载报告与依赖表；不以计划或静态结果冒充运行通过。
    11	
    12	## 产物
    13	08_cold_start_chain.md、README_ANALYSIS.md、unknowns-ledger.md、cold_start_dependencies.json/csv；evidence/字符切片与JSON；scripts/可重跑分析；reference-inputs/选定研究文本；releases/Subway_Surfers_Bali_88788_cold_start_analysis.zip（分析归档，非游戏发布）。
    14	
    15	## 真实验证与限制
    16	attempt=2已实际运行final-probe、owner-probe、targeted-evidence（exit0），输入未被改写；最后统一重验/打包见evidence/analysis-validation.json与release-verification.json。Node版本v22.23.3。import playwright实际ERR_MODULE_NOT_FOUND，未启动Chromium。GB/.js-bak提取被类型规则拒绝，无GB magic/解码和完整bak diff。
    17	原包SHA256及185entries/38223750bytes为archive工具核实；ZIP大小/MD5未独立复算。没有AHA APK/设备/HAR/首帧/真实输入/听觉证据。npm build/test/check为代码/测试阶段契约，本分析prototype不创建工程伪装通过，未执行。
    18	没有人工阶段确认，也没有编造用户回答；不推进下一阶段。详细结果以最终evidence实际记录为准。
    19	
    20	---
    21	
    22	# 09追加记录：运行内存与玩法配置分析（attempt=1）
    23	
    24	## 参考与设计取舍
    25	同一授权ZIP：ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip，gameId88788。承接08但仅分析、研究文本提取与归档，不修改原包、换皮、重建或推进生产阶段。已实际读取冻结逆向/harvest技能及选定通用/原生Web资料，只采用证据纪律；玩法取舍是描述原版而非设计新原型。保留原版英文/lang=en，不制作新的玩家界面。
    26	
    27	## 原版玩法定义、状态与范围
    28	核心循环：标题/intro→RUNNING自动前进→三轨换道、跳、滚、双击滑板→收集/积分/任务→碰撞绊倒、滑板一次保护或死亡→复活/结算/重开。IDLE0/RUNNING1/PAUSED2/GAMEOVER3；持续跑酷无固定终点胜利，存活/距离/分数是局内目标。真死非tutorial进gameover，tutorial可回checkpoint。UI布局只承接原包标题/主canvas、HUD、暂停/结算/收藏菜单取证，无自然呈现验收。首版范围与新游戏成功失败设计不适用本轮；分析验收要求是生命周期/预算/真实owner/配置有定位、未知不冒充运行值、原输入及08产物不变、ZIP全部条目回读可核验。
    29	
    30	## 新产物与证据
    31	09_runtime_memory_and_gameplay.md、09_unknowns-ledger.md、09_changes_and_checks.md、README_RUNTIME_ANALYSIS.md；file_manifest/resource_budget/resource_lifecycle JSON/CSV；memory_budget_summary.json、gameplay_index.json、gameplay_config_index.json/csv、chunk_index.csv、economy_and_missions.json、config_index.json、code_symbols.json；evidence/runtime-memory/原文切片与诊断；scripts/本轮分析与validate-runtime-analysis.mjs；releases/Subway_Surfers_Bali_88788_runtime_memory_gameplay_analysis.zip（分析资料，非游戏发布）。185项/38223750文件B/47GB容器，59纯内嵌JSON+7非纯参数未解析，38section/41顶层chunk，13层生命周期。
    32	
    33	## 本轮真实验证与限制
    34	本attempt已实际运行提取/探针/配置/表格Node脚本；最终统一执行node scripts/validate-runtime-analysis.mjs，真实结果写evidence/runtime-memory/analysis-validation.json，ZIP回读CRC/SHA写release-verification.json。没有复用08的attempt=2验收当成本轮成功，不调用旧validate-analysis、不重打旧ZIP。六个旧交付文件基线逐项SHA核对；本文件保留08内容后追加。
    35	浏览器实际ERR_MODULE_NOT_FOUND、未启动Chromium；GB/.js-bak提取被拒绝，未绕类型限制；parser包缺失、全模块词法分析失败，坏fold不用于最终配置提取。没有RAM/GPU/FPS/首帧/长局/重开/真机/自然联网实测，静态风险不称泄漏。npm build/test/check不适用于本轮纯分析且未执行。原包不写入；不制造用户确认、不进入美术/代码/测试/发布阶段。本轮统一验证首次因验证器错误访问经济JSON层级失败；修正验证器后重新完整执行exit0：13项静态检查PASS、3子脚本exit0、102项新ZIP全部inflate/CRC32/SHA256与central/EOCD回读PASS，旧六文件SHA未变。报告追加真实结果后再次完整运行统一验证并重新归档，最终数值以本轮evidence记录为准。
    36	
    37	
    38	---
    39	
    40	# 10追加记录：R3 核心玩法/成长/配置增量分析（attempt=1）
    41	
    42	## 参考、范围和决策
    43	参考ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip，gameId88788，同原包SHA256。承接R2而不重复冷启动/内存，不改/重建/换皮/发布游戏，不推进生产。冻结逆向/harvest与通用/native-web资料已读，仅采用证据纪律。不设计新玩法；默认英文与原版config.language=en保持不变。
    44	
    45	## 核心循环、状态与界面取证
    46	原循环IDLE标题/intro→RUNNING三轨道跳滚滑板→收集分数/金币/任务→碰撞/追捕/死亡→复活或结算/重开；PAUSED为暂停态，GAMEOVER为失败态；持续跑酷无固定通关终点。教程死回checkpoint区别付费revive。布局仅取证：主Canvas/HUD/暂停结算、SaveMe、商店角色板、任务奖项、PrizeScreen；未自然呈现验收。新增12项业务状态和4664配置/语言原值项，不把树计数当活动实例、不声称全路可达。
    47	
    48	## 分析验收与产物
    49	10_gameplay_progression_economy.md、state_transition_index.json、progression_economy_config.json/csv、localization_contract.md、config_editable_boundaries.md、acceptance_matrix.md/json、10_unknowns-ledger.md、10_changes_and_checks.md、README_R3_ANALYSIS.md；evidence/r3/与scripts/r3-*研究脚本、validate-r3-analysis.mjs；releases/Subway_Surfers_Bali_88788_R3_gameplay_progression_economy_analysis.zip是独立分析包，非游戏发布。验收要求是原值/路径/owner/证据、9组待测边界、未知分级、原输入和历史不变、ZIP逐件CRC/SHA回读。
    50	
    51	## 真实执行与限制
    52	本attempt实际运行r3-probe/slices/focus/more/contract-probe/final-evidence/last-probe/tables/enrich/audit-detail/close-static/matrix等Node静态分析脚本，exit0。统一静态验证命令node scripts/validate-r3-analysis.mjs，最终真实结果及失败重试以evidence/r3/analysis-validation.json、validation-failure.json（若有）、release-verification.json为准；不引用前轮验证冒充本轮成功。语言11×260键、44占位符差异、es/fr/ph同字节；chance权重消费者明确但amount helper绑定保留未知；R17七动态parse分类静态关闭，不关闭运行异常。Playwright ERR_MODULE_NOT_FOUND，Chromium未启动；无自然输入/广告/支付/AHA/真机/HAR/RAM/FPS结果。GB/bak类型拒绝继续有效；不突破限制。npm build/test/check不适用本prototype纯分析，无生产工程或dist，不套模板伪装通过。没有人工阶段确认，不制造用户回答。
    53	
    54	## 本attempt真实结果
    55	统一分析核验首次因验证器语言类别前缀错误exit1，修正断言后全量exit0：12组静态检查通过，92项历史SHA不变；ZIP全部条目inflate/CRC32/SHA256与central/EOCD回读通过。独立ZIP真实展开并执行包内只读自检exit0：11组随包检查，缺未随包原输入/历史86项如实PARTIAL_INPUTS_MISSING，非浏览器通过。最后报告/脚本修改后再次全量统一核验并复核最终ZIP；最终大小/哈希/条目数与包外portable验收以evidence/r3实际记录为准。
    56	
    57	## 历史保留
    58	R1/R2报告/表/研究输入与旧ZIP严格SHA保护。本工作流仅行政追加R3段，旧内容逐字节前缀保持；原文件完整备份evidence/r3/workflow-before-R3.md，统一验证检查前缀不变。
    59	
    60	---
    61	
    62	# R4追加记录：美术全量资产依赖与换皮可行性（attempt=1）
    63	
    64	## 参考、范围与取舍
    65	参考ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip；gameId88788。本轮两页真实archive清单确认185项、38223750展开字节、原SHA256一致。只分析、资源工作台和来源建议，不生图、不改原包、不开发或发布，不推进下一阶段。已读取冻结逆向总集、hosted-minigame-harvest及所选通用/native-web资料，只用证据纪律。
    66	玩法、状态、成功失败与布局承接R1–R3取证，不设计新原型或重复规则经济。本分析首版范围为逐文件/具体静态资产ID、动态表达式、原契约及未知清单；成功条件是清单可复核、原引用不丢、历史未改、独立归档完整。中文工作台是研发分析页，不是玩家界面；原游戏英文及lang=en不改。
    67	二维AI适合A UI/独立像素素材；B贴图须有合法既有3D/UV/骨架/动画；C新几何、绑定、动作、碰撞、shader须人工/受托/程序化来源，不用二维图冒充3D。最小B路线只作条件建议，不补商业许可；全面C路线及D0–D8仅规划，未获生产批准。
    68	
    69	## 产物
    70	art_asset_bill_of_materials.json/csv（1426行，185文件/47GB/138frame，含658未映射manifest分支与66词法调用候选）；art_replacement_plan.md、art_source_options.md、replacement_validation_matrix.md、R4_unknowns-ledger.md、README_R4_ANALYSIS.md；asset_workbench.html离线搜索/分类/记录详情/JSON与CSV下载，不是模型viewer；evidence/r4及scripts/r4-*、validate-r4-analysis.mjs。独立releases/Subway_Surfers_Bali_88788_R4_art_dependency_analysis.zip是分析包，非试玩或游戏发布；不含原图片/GB/完整游戏源码。
    71	
    72	## 真实验证与限制
    73	本attempt实际运行r4-probe（首次ENOENT，修正空路径readdir后exit0）、r4-detail、r4-build-bom、r4-contracts、r4-code-assets、r4-workbench；最终统一命令node scripts/validate-r4-analysis.mjs已实际exit0，11组静态核验：JSON/CSV逐列一致、证据pointer与atlas原值、manifest原值及映射、原JS/研究文本SHA、S逐字重建、D/S切片、图片字节头、历史保护、离线HTML数据与D0–D8完整。257条冻结历史基线核对；本文件只在原字节前缀之后追加。最终再验和归档/portable结果以evidence/r4/analysis-validation.json、source-locations.json、release-verification.json、portable-package-check.json实际内容为准，不引用旧轮测试冒充本轮。
    74	board-hoverboard.gb提取被类型限制拒绝，不改后缀绕过，GB头/几何/UV/动画未解码。三WebP样本真实逐字节提取并核验头尺寸与archive SHA；图片读取未获得可复核视觉回传，图案/标识/UV岛观察降为未验证。公开Odie链仅代码符号证据，未联网核验许可证或执行转换。浏览器、工作台按钮实际操作、游戏渲染、RAM/FPS/2GB真机均NOT_RUN；不把静态或转码当运行通过。npm build/test/check不适用于prototype纯分析，未创建游戏工程/dist且未执行。保留R1/R2/R3所有产物及三个旧ZIP，不重打旧归档，不编造用户确认。
    75	最终补充逐行source-locations核验后统一exit0共12组静态检查；独立ZIP47项全部回读成功。实际展开并执行包内--verify-only，文件哈希/大小与1426行JSON-CSV一致性通过；246项未随包历史/原输入如实PARTIAL_INPUTS_MISSING，不声称全输入核验。报告最终修订后重新完整统一验证及portable检查，最终字节/SHA以包外release-verification.json为准。
Tool:      1	S UTF16 char[432000,436500)，原文仅分号换行，非AST
     2	,this["_musicPlay"+"ing"]=_0x57edf3,_0x180a8e['a']['playMusic'](_0x57edf3,_0x1f444b));
     3	}["stopMusic"](){const _0x329107=_0x9410d8;
     4	this['_musicPlay'+"ing"]='',_0x180a8e['a']["musicChann"+'el']['stop']();
     5	}get["muted"](){const _0x209ca4=_0x9410d8;
     6	return!!_0x180a8e['a']["muted"];
     7	}set["muted"](_0x4ef133){const _0x459c14=_0x9410d8;
     8	_0x180a8e['a']['muted']=_0x4ef133,_0x180a8e['a']["volume"]=_0x4ef133?0x0:this["_volume"],this["app"]["user"]["muted"]=_0x4ef133,this["app"]["user"]["save"](),this["onMutedCha"+"nge"]["dispatch"](_0x4ef133);
     9	}["toggleMute"+'d'](){const _0x2b30ab=_0x9410d8;
    10	this["muted"]=!this["muted"];
    11	}['stopAllFx'](){const _0x5140ae=_0x9410d8;
    12	_0x180a8e['a']["sfxChannel"]["stop"]();
    13	}async['musicFadeO'+'ut'](_0x4a016b){const _0x1bcb09=_0x9410d8;
    14	_0x180a8e['a']['musicChann'+'el']['fadeTo'](0x0,0.5),_0x4a016b&&(await Object(_0x44ff95['a'])(_0x4a016b),_0x180a8e['a']['musicChann'+'el']["fadeTo"](0x1,0.5));
    15	}['musicFadeI'+'n'](){const _0x4ccd91=_0x9410d8;
    16	_0x180a8e['a']['musicChann'+'el']["fadeTo"](0x1,0x1);
    17	}}function _0x1ed3fd(_0x46c496,_0x1cf04d,_0x1c6ad3){const _0x469209=_0x9410d8;
    18	return _0x1cf04d in _0x46c496?Object["defineProp"+'erty'](_0x46c496,_0x1cf04d,{'value':_0x1c6ad3,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x46c496[_0x1cf04d]=_0x1c6ad3,_0x46c496;
    19	}class _0x5aaa08{constructor(_0x47428d){const _0xd43058=_0x9410d8;
    20	if(_0x1ed3fd(this,"saved",{}),_0x1ed3fd(this,'onChange',new _0x54543b[("Signal")]()),_0x1ed3fd(this,"storage",void 0x0),_0x1ed3fd(this,'key',void 0x0),this["key"]=_0x47428d,'DeepStore'===this["constructo"+'r']['name'])throw new Error('This\x20class'+" is made t"+"o be exten"+'ded,\x20shoul'+"d work onl"+"y as subcl"+'ass.');
    21	_0x5a1038['a']['isLocalSto'+"rageAllowe"+'d']?this["storage"]=window["localStora"+'ge']:_0x5a1038['a']["isSessionS"+"torageAllo"+"wed"]?this['storage']=window["sessionSto"+'rage']:this["storage"]=new _0x149d0f(this["key"],0x1e),Object["defineProp"+"erty"](this,'key',{'enumerable':!0x1}),Object['defineProp'+"erty"](this,"onChange",{'enumerable':!0x1}),Object["defineProp"+"erty"](this,"saved",{'enumerable':!0x1}),Object["defineProp"+"erty"](this,"storage",{'enumerable':!0x1});
    22	}["save"](){const _0x2dbc14=_0x9410d8;
    23	if(!this["key"])throw new Error("[Store] Sa"+"ve failed:"+'\x20invalid\x20k'+'ey');
    24	const _0x116885=this["getData"]();
    25	if(_0x250b4f(_0x31ba6e(this["saved"],_0x116885)))return;
    26	const _0x233bf1=JSON["stringify"](_0x116885);
    27	this['storage']["setItem"](this["key"],_0x233bf1),this["saved"]=_0x116885,this['onChange']["dispatch"]();
    28	}["load"](){const _0x15dadc=_0x9410d8;
    29	if(!this["key"])throw new Error('[Store]\x20Lo'+"ad failed:"+" invalid k"+'ey');
    30	const _0xfaf572=this["storage"]['getItem'](this["key"]);
    31	let _0xa73167={};
    32	try{_0xa73167=_0xfaf572?JSON['parse'](_0xfaf572):{};
    33	}catch(_0x5eebac){}_0xa73167=this["cleanSaved"+"Data"](_0xa73167),Object["assign"](this,_0xa73167),this['saved']=_0xa73167;
    34	}["cleanSaved"+"Data"](_0x4aae75){const _0x9fc2d6=_0x9410d8,_0x4016b9=_0x54cbcb(this),_0x5b36c7=_0x54cbcb(_0x4aae75);
    35	for(const _0x14a33c in _0x5b36c7){const _0x2384b0=_0x14a33c["split"]('.')['pop']();
    36	let _0x14cdc8=!0x1;
    37	for(const _0x1ba5a4 in _0x4016b9){if(_0x14cdc8=_0x14cdc8||_0x1ba5a4===_0x14a33c,_0x14cdc8){const _0x1297c1=_0x4016b9[_0x1ba5a4],_0x3dcf94=_0x5b36c7[_0x14a33c];
    38	Array["isArray"](_0x1297c1)&&Array["isArray"](_0x3dcf94)&&(_0x3dcf94["push"](..._0x1297c1["filter"](_0x506b25=>!_0x3dcf94["includes"](_0x506b25))),_0x5b36c7[_0x1ba5a4]=_0x3dcf94),typeof _0x1297c1!=typeof _0x3dcf94&&(_0x5b36c7[_0x1ba5a4]=_0x1297c1);
    39	break;
    40	}_0x1ba5a4["split"]('.')['pop']()===_0x2384b0&&(_0x5b36c7[_0x1ba5a4]=_0x5b36c7[_0x14a33c],delete _0x5b36c7[_0x14a33c]);
    41	}_0x14cdc8||delete _0x5b36c7[_0x14a33c];
    42	}for(const _0x45df15 in _0x4016b9){let _0x49e52d=!0x1;
    43	for(const _0x1d58f4 in _0x5b36c7)_0x49e52d=_0x49e52d||_0x1d58f4===_0x45df15;
    44	_0x49e52d||(_0x5b36c7[_0x45df15]=_0x4016b9[_0x45df15]);
    45	}return function(_0x3984de){const _0x2a3928=_0x9fc2d6,_0x26d804={};
    46	for(const _0xb23698 in _0x3984de){const _0x5a56a5=_0xb23698["split"]('.');
    47	let _0x5079e6=_0x26d804;
    48	for(let _0x3d707a=0x0;
    49	_0x3d707a<_0x5a56a5["length"];
    50	_0x3d707a++){const _0x2fe641=_0x3d707a===_0x5a56a5["length"]-0x1;
    51	_0x5079e6[_0x5a56a5[_0x3d707a]]=_0x2fe641?_0x3984de[_0xb23698]:_0x5079e6[_0x5a56a5[_0x3d707a]]||{},_0x5079e6=_0x5079e6[_0x5a56a5[_0x3d707a]];
    52	}}return _0x26d804;
    53	}(_0x5b36c7);
    54	}["getData"](){const _0xe897ae=_0x9410d8;
    55	return JSON["parse"](JSON["stringify"](this));
    56	}}function _0x2ef999(_0x197707,_0x4b9156,_0x1ad6c5){const _0x19e68e=_0x9410d8;
    57	return _0x4b9156 in 
Tool:      1	S char[437000,446300)
     2	53a5,_0x18f7d0,{'value':_0x3762a2,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x1f53a5[_0x18f7d0]=_0x3762a2,_0x1f53a5;
     3	}class _0xa6ffd0 extends _0x5aaa08{constructor(){const _0xb022f4=_0x9410d8;
     4	super('CharacterS'+'ettings'),_0x18fe41(this,"name","jake"),_0x18fe41(this,'outfit',0x0),this["load"]();
     5	}}const _0x2080d8=["angry",'amazing','ultimate','mysterious','obscure',"fancy","funky","skiing","falling","super","sling","rodeo",'crazy','rooftop',"pointy",'rolling',"double","virtual","original",'total','triple','happy',"jelly","magic","interactiv"+'e',"talking","extreme",'grippy','loopy',"hidden","smart","pixel","real",'random',"charming","epic","fruity","sweet","mini","giant",'tiny',"bubbly","little"],_0x1d3b40=["android","boom","beach",'station',"wolf","glass",'banana','train',"road","snout","ham",'bob',"kong","town","subway","iron","slime","king","knight","survival",'princess','doctor',"hair","zoi","booze","piano","library","party","rogue",'chicken',"horse","penguin","sloth","geometry","burger",'cooking','factory',"town","cave","pants","judge","shoe","salon","money","candy","paint",'stickman',"master",'cookie',"story","helix",'piñata','dragon',"ball","picnic","bottle","tower","soda","bullet",'hero','sky',"guru","news","space",'fruit',"ninja","samurai",'shock',"lightning","cowboy","water","bubble",'palace',"skate",'coffee',"freeze","ice","vanilla",'summer',"business","elevator","guitar","room","plant","tree","zombie","pizza","fire",'marble',"tunnel","fish","snake",'desk',"phone"];
     6	function _0x4acad2(_0x11a60f,_0x1299ff,_0x584435){return _0x1299ff in _0x11a60f?Object['defineProp'+'erty'](_0x11a60f,_0x1299ff,{'value':_0x584435,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x11a60f[_0x1299ff]=_0x584435,_0x11a60f;
     7	}class _0x9cb8dd extends _0x5aaa08{constructor(){const _0x266281=_0x9410d8;
     8	super("GameSettin"+'gs'),_0x4acad2(this,'name',class _0x391eb6{static["generateNa"+'me'](){const _0x3003c9=_0x266281;
     9	return this["randomPick"](..._0x2080d8)+this["randomPick"](..._0x1d3b40);
    10	}static["randomPick"](..._0x60cb70){const _0x4010f8=_0x266281;
    11	return(_0x3500a7=_0x60cb70[Math["floor"](Math["random"]()*_0x60cb70["length"])])["charAt"](0x0)["toUpperCas"+'e']()+_0x3500a7["slice"](0x1);
    12	var _0x3500a7;
    13	}}["generateNa"+'me']()),_0x4acad2(this,'muted',!0x1),_0x4acad2(this,'tutorial',!0x1),_0x4acad2(this,"adConsent",!0x1),_0x4acad2(this,"wordHunt",{'word':'','currentLetter':'','completed':[]}),_0x4acad2(this,'currencies',{'coins':0x0,'keys':0x1}),_0x4acad2(this,"highscore",0x0),_0x4acad2(this,"missions",[]),_0x4acad2(this,'rewardedBr'+"eakPrize",0x0),this["load"]();
    14	}}class _0x1edc3b extends _0x5aaa08{constructor(){const _0xcccc32=_0x9410d8;
    15	var _0x71f446,_0x8b8e17,_0x1e8236;
    16	super("ShopSettin"+'gs'),_0x1e8236={'characters':['jake'],'outfits':[],'boards':["hoverboard"],'boosts':{'consumables':{'hoverboard':0x3,'mysteryBox':0x0,'scoreBooster':0x0,'headstart':0x0},'permanents':{'jetpack':0x0,'sneakers':0x0,'magnet':0x0,'multiplier':0x0}}},(_0x8b8e17='purchased')in(_0x71f446=this)?Object["defineProp"+"erty"](_0x71f446,_0x8b8e17,{'value':_0x1e8236,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x71f446[_0x8b8e17]=_0x1e8236,this["load"]();
    17	}}function _0x50b228(_0x476b24,_0x3d3cef,_0x1ec641){const _0x4bc2de=_0x9410d8;
    18	return _0x3d3cef in _0x476b24?Object["defineProp"+"erty"](_0x476b24,_0x3d3cef,{'value':_0x1ec641,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x476b24[_0x3d3cef]=_0x1ec641,_0x476b24;
    19	}class _0x1fdad7{constructor(){const _0x4a53f0=_0x9410d8;
    20	_0x50b228(this,"nameSetByU"+"ser",!0x1),_0x50b228(this,"_score",0x0),_0x50b228(this,'avatar',0x0),_0x50b228(this,"gameSettin"+'gs',new _0x9cb8dd()),_0x50b228(this,"characterS"+"ettings",new _0xa6ffd0()),_0x50b228(this,"boardSetti"+"ngs",new _0x292565()),_0x50b228(this,'shopSettin'+'gs',new _0x1edc3b()),_0x50b228(this,"onCoinsSpe"+'nt',new _0x54543b[("Signal")]()),_0x132a77['a']["reset"]&&(this["gameSettin"+'gs']["storage"]['clear'](),this["characterS"+"ettings"]['storage']['clear'](),this["shopSettin"+'gs']["storage"]["clear"](),this['gameSettin'+'gs']=new _0x9cb8dd(),this["characterS"+"ettings"]=new _0xa6ffd0(),this['shopSettin'+'gs']=new _0x1edc3b()),(_0x132a77['a']["modCoins"]||_0x132a77['a']["gdAwardKey"+'s'])&&(this["coins"]+=Math["round"](Number(_0x132a77['a']["modCoins"])),this["keys"]+=Math['round'](Number(_0x132a77['a']["gdAwardKey"+'s'])),this['coins']<0x0&&(this["coins"]=0x0),this['keys']<0x0&&(this['keys']=0x0),this["save"]());
    21	}["save"](){const _0x1c4993=_0x9410d8;
    22	this["gameSettin"+'gs']["save"](),this["shopSettin"+'gs']["save"](),this["characterS"+"ettings"]["save"](),this["boardSetti"+"ngs"]["save"]();
    23	}get['onGameSett'+"ingsChange"](){const _0x59a0f5=_0x9410d8;
    24	return this["gameSettin"+'gs']["onChange"];
    25	}get["onCharacte"+'rSettingsC'+"hange"](){const _0x44920d=_0x9410d8;
    26	return this["characterS"+"ettings"]["onChange"];
    27	}get['character'](){const _0x3d4339=_0x9410d8;
    28	return this["characterS"+"ettings"]["name"];
    29	}set["character"](_0x519f0c){const _0x3ba296=_0x9410d8;
    30	this["characterS"+"ettings"]["name"]=_0x519f0c;
    31	}get['outfit'](){const _0x3bc1a7=_0x9410d8;
    32	return this['characterS'+'ettings']["outfit"];
    33	}set["outfit"](_0x212b0d){const _0x35d47b=_0x9410d8;
    34	this["characterS"+'ettings']["outfit"]=_0x212b0d;
    35	}get["board"](){const _0x16795c=_0x9410d8;
    36	return this["boardSetti"+'ngs']["name"];
    37	}set["board"](_0x51c2cf){const _0x5a8a72=_0x9410d8;
    38	this["boardSetti"+"ngs"]['name']=_0x51c2cf;
    39	}get["boardPower"+'s'](){const _0x306336=_0x9410d8;
    40	return this["boardSetti"+'ngs']['powerups'];
    41	}set["boardPower"+'s'](_0x4f0483){const _0x2c37df=_0x9410d8;
    42	this["boardSetti"+"ngs"]["powerups"]=_0x4f0483;
    43	}get['score'](){const _0x5d7165=_0x9410d8;
    44	return this["_score"];
    45	}set["score"](_0xc34003){const _0x563922=_0x9410d8;
    46	_0xc34003!==this[_0x563922(6629)]&&(this._score=_0xc34003,_0xc34003>this.gameSettings.highscore&&(this[_0x563922(3743)+'gs'][_0x563922(5873)]=_0xc34003)),window.parent.postMessage({command:'reportScore',params:{points:_0xc34003,resultType:0}},'*');
    47	}get["highscore"](){const _0x25b48b=_0x9410d8;
    48	return this['gameSettin'+'gs']["highscore"];
    49	}set["highscore"](_0x5b727e){const _0x402b10=_0x9410d8;
    50	this['gameSettin'+'gs']["highscore"]=_0x5b727e;
    51	}get["name"](){const _0x58484c=_0x9410d8;
    52	return this["gameSettin"+'gs']["name"];
    53	}set["name"](_0x94b8fe){const _0x4ba40e=_0x9410d8;
    54	this["gameSettin"+'gs']["name"]=_0x94b8fe;
    55	}get["muted"](){const _0x1c8c36=_0x9410d8;
    56	return this["gameSettin"+'gs']["muted"];
    57	}set["muted"](_0x4cf7ca){const _0x449105=_0x9410d8;
    58	_0x4cf7ca!==this["muted"]&&(this["gameSettin"+'gs']['muted']=_0x4cf7ca);
    59	}get["tutorial"](){const _0x29e65f=_0x9410d8;
    60	return this["gameSettin"+'gs']["tutorial"];
    61	}set["tutorial"](_0x11d37b){const _0x17fdb0=_0x9410d8;
    62	_0x11d37b!==this["tutorial"]&&(this['gameSettin'+'gs']['tutorial']=_0x11d37b);
    63	}get['coins'](){const _0x323648=_0x9410d8;
    64	return this['gameSettin'+'gs']['currencies']["coins"];
    65	}set["coins"](_0x2dc917){const _0x497a02=_0x9410d8,_0x474517=this['gameSettin'+'gs']["currencies"]["coins"]-_0x2dc917;
    66	_0x474517>0x0&&this["onCoinsSpe"+'nt']["dispatch"](_0x474517),this["gameSettin"+'gs']["currencies"]["coins"]=_0x2dc917;
    67	}get["keys"](){const _0x503255=_0x9410d8;
    68	return this["gameSettin"+'gs']["currencies"]["keys"];
    69	}set["keys"](_0x526555){const _0x201ee0=_0x9410d8;
    70	this["gameSettin"+'gs']["currencies"]["keys"]=_0x526555;
    71	}get['boosts'](){const _0x4646ba=_0x9410d8;
    72	return this["shopSettin"+'gs']["purchased"]["boosts"];
    73	}set["currentLet"+"ter"](_0x417486){const _0x36f89c=_0x9410d8;
    74	this["gameSettin"+'gs']['wordHunt']['currentLet'+'ter']=_0x417486;
    75	}get['currentLet'+"ter"](){const _0xf5901c=_0x9410d8;
    76	return this['gameSettin'+'gs']["wordHunt"]["currentLet"+"ter"];
    77	}set["completedH"+"unts"](_0x44a892){const _0x1d3edd=_0x9410d8;
    78	this["gameSettin"+'gs']["wordHunt"]["completed"]=_0x44a892;
    79	}get["completedH"+"unts"](){const _0x72eb4d=_0x9410d8;
    80	return this['gameSettin'+'gs']["wordHunt"]['completed'];
    81	}set["huntWord"](_0x203c0a){const _0x49cde2=_0x9410d8;
    82	this["gameSettin"+'gs']['wordHunt']['word']=_0x203c0a;
    83	}get["huntWord"](){const _0x26dac0=_0x9410d8;
    84	return this["gameSettin"+'gs']["wordHunt"]["word"];
    85	}get["leaderboar"+"dEntry"](){const _0x5a224b=_0x9410d8;
    86	return{'score':this['score'],'date':0x0,'profile':{'name':this["name"],'image':this["avatar"]}};
    87	}["progressMi"+"ssion"](_0x53e6b1,_0x3da0ca,_0xbe1887){const _0x3dec27=_0x9410d8;
    88	let _0x25d6bc=this["gameSettin"+'gs']["missions"][_0xbe1887];
    89	_0x25d6bc||(_0x25d6bc=[],this["gameSettin"+'gs']["missions"][_0xbe1887]=_0x25d6bc);
    90	const _0x1a0dec=_0x25d6bc["find"](_0x563ae3=>_0x563ae3['id']===_0x53e6b1);
    91	_0x1a0dec?_0x1a0dec["progress"]=_0x3da0ca:_0x25d6bc["push"]({'id':_0x53e6b1,'progress':_0x3da0ca}),this["save"]();
    92	}['openMyster'+"yBox"]({type:_0x3d8c4c,amount:_0x711c06}){const _0x286a2e=_0x9410d8,_0x559e38=this["shopSettin"+'gs']['purchased']["boosts"]["consumable"+'s'];
    93	if("coins"===_0x3d8c4c)this["coins"]+=_0x711c06;
    94	else{if("keys"===_0x3d8c4c)this["keys"]+=_0x711c06;
    95	else{if("hoverboard"===_0x3d8c4c)_0x559e38["hoverboard"]+=_0x711c06;
    96	else{if("headstart"===_0x3d8c4c)_0x559e38["headstart"]+=_0x711c06;
    97	else{if("scoreBoost"+'er'!==_0x3d8c4c)throw new Error("Invalid pr"+"ize type: "+_0x3d8c4c);
    98	_0x559e38["scoreBoost"+'er']+=_0x711c06;
    99	}}}}this["save"]();
   100	}}function _0x410172(_0x33d00a,_0x1ee7cb,_0x129035){const _0x19467a=_0x9410d8;
   101	return _0x1ee7cb in
Tool:      1	# 09｜Subway Surfers Bali：运行内存、资源生命周期与玩法配置
     2	
     3	对象：gameId **88788**，与08报告同一授权H5原包。本轮仅静态解析、研究文本提取、验证和分析归档；没有改原包、换皮、重建、生成游戏工程或推进生产阶段。
     4	
     5	## 1. 结论与证据等级
     6	
     7	1. **玩法核心不只在混淆的index.js。** `dependencies.bundle.js`中有实际 `LevelSystem / RouteBuilder / ControllerSystem / PhysicsSystem / StatsSystem / Character_Character / Player_Player / PoolSystem`。它是PixiJS **5.3.10 + Odie/3D**的Web构建，不是Unity工程或IL2CPP运行时。
     8	2. **资源常驻有多个层级。** URL Promise缓存、成功CPU资源、manifest loaded、BaseTexture缓存、GPU GLTexture、几何/动画库、角色scene实例和实体池不是同一件事。`ResourceManager.unload`仅处理uploaded纹理，不清loaded或低层URL缓存；不能把“卸载纹理”写成“释放整组内存”。
     9	3. **长局保留候选已定位到真实owner。** Level会淘汰旧实体、移出场景并返池；但可见实现每次铺路都`chunks.push`，未见长局按距离移除旧chunk记录，主要在reset遍历所有chunks返还chunkPool。静态Pool无容量/trim；角色`anim.scenes`切换累加、reset未清；PoolSystem销毁信号Map键未见delete。均为需要堆快照验证的候选，**不是已证实的泄漏**。
    10	4. **道路防重复存在本包静态逻辑异常。** 删除picked后的候选集合，被逗号表达式无条件重新赋为完整availableSections；2700距离的记录存在，却不能据此声称抽选已经正确排除重复。sectionsMid的10/20/30在此owner只用作truthy准入，不是已证明的权重。
    11	5. **本轮没有RAM、FPS、首帧、长局峰值或死亡重开曲线。** Playwright实际导入失败，未启动Chromium；GB提取被工具拒绝，未获得真实typed arrays/骨数/模型导出。不把38,223,750文件字节或GB容器预算当作设备内存。
    12	
    13	证据标记：**D**=`reference-inputs/js/dependencies.bundle.js`原文；**S**=`evidence/index.static-decoded.txt`静态解混淆派生。D位置为0基UTF-16字符偏移，byte为原文UTF-8前缀字节数；S位置不是原包字节。原JSON使用`reference-inputs/data/`路径和哈希。格式化切片仅加换行，报告引用真实类/方法，不把整切片都归属前一类。
    14	
    15	> 旧`index.folded.txt`和本轮`index.safe-folded.txt`有括号损失等语法问题，不执行、不作为最终JSON提取依据。全模块词法解析两次失败（depth -1）；没有成功AST。早期classes/tag切片是候选检索，不是最终owner。
    16	
    17	## 2. 输入与可复核边界
    18	
    19	参考ZIP：`ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`。
    20	包根：`www.volcanoh5game.com/Subway_Surfers_Bali/`。
    21	
    22	| 项目 | 证据/结果 |
    23	|---|---|
    24	| 原包SHA256 | `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`，archive工具核实 |
    25	| 全清单 | 185 entries，解压文件合计 **38,223,750 B**；47份.gb |
    26	| ZIP条目压缩数据合计 | **25,813,122 B**，不含目录头等；不是HTTP transferSize |
    27	| 用户提供ZIP大小/MD5 | 25,858,646 B / `b33954542af328fcd66a9c2276a99488`，未独立复算 |
    28	| index原文SHA256 | `2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35` |
    29	| dependencies原文SHA256 | `4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4` |
    30	
    31	完整清单`file_manifest.json/csv`来自本轮archive分页返回的真实元数据；从已保存对话恢复落盘，不声称Node重新读取了全部原包字节。六份选定JSON逐字节提取、解析并校验，见`config_index.json`；GB与js-bak提取类型被拒绝后没有换路径绕过。
    32	
    33	承接08但不重复其冷启动全链：默认运行策略已核实为 **progressive-discrete/high**，构造器局部quality low不是最终默认；先selected角色必要资源，再full，随后未await全部available角色idle。worker开关本包默认false；上传纹理选项构造true会被未传init参数覆盖false；不能根据ResourcePlugin的extra参数写“五次自动重试”。
    34	
    35	## 3. 文件预算与内存预算分开
    36	
    37	`resource_budget.json/csv`为29个静态路径组，bundle目录部分按文件分组，**不是29个真实运行加载事务**。总和由完整185项清单重算。主要组：
    38	
    39	| 路径组 | 文件数 | 文件容器B | 其中GB |
    40	|---|---:|---:|---:|
    41	| characters-basic | 9 | 24,456,040 | 9份，共24,456,040 B |
    42	| characters-idle | 36 | 2,636,706 | 9份，共2,340,004 B |
    43	| boards | 32 | 227,696 | 16份，共224,076 B |
    44	| game-basic | 13 | 580,178 | 4份，共528,708 B |
    45	| game-full | 见机器表 | 620,836 | 见机器表 |
    46	| Bali environment-full | 选定模型文件 | 2,217,456 | 容器值 |
    47	| audio-basic | 14 | 168,571 | 不含theme独立文件 |
    48	| theme音频 | 独立文件 | 653,810 | 编码音频 |
    49	| audio-full / audio-idle | 9 / 5 | 66,782 / 59,229 | 编码音频 |
    50	
    51	characters-basic约占总文件容器的64%，可作为后续取证重点，但**并非默认启动同时解码九个角色**。allIdle集合按available而非purchased筛选；九个available角色与九组idle输入相符，仍不能推导实际并发峰值。
    52	
    53	### 3.1 只能给公式的部分
    54	
    55	- UI atlas meta **1751×1748、RGBA8888、138 frames**，理论未压缩单层RGBA为 **12,242,992 B（约11.68 MiB）**。不包含mip、对齐、CPU图像副本、子纹理对象、framebuffer，实际GPU格式/尺寸未测。
    56	- PCM若为Float32：`durationSeconds × sampleRate × channels × 4`。没有本轮真实音频时长/采样率/声道/解码数据，不能把OGG字节乘固定倍率称为PCM内存。
    57	- 骨纹理：`side=ceil(sqrt(4×boneCount))`，`Float32Array(side²×4)`，CPU字节为`16×side²`；骨矩阵视图占`16×boneCount`个float。GPU浮点纹理理论另计同量，不据此填真实骨数。
    58	- 几何CPU：实际attribute typed arrays及index `.byteLength`求和，另计GB对象、场景节点、clip轨道副本。GPU按已上传buffer容量求和；`bufferData`扩容、`bufferSubData`复用并非每帧重建全部buffer。
    59	- 单RGBA backing store：`ceil(cssWidth×resolution) × ceil(cssHeight×resolution) × 4`；深度、双缓冲、离屏目标、抗锯齿额外预算未知。
    60	
    61	同SHA的Bali环境/列车纹理、yutani纹理、部分语言/挑战文件重复见`memory_budget_summary.json.duplicates`。相同文件哈希不证明不同URL的Promise、CPU图片或GPU纹理共用对象；ZIP也不会跨entry自动做内容去重。
    62	
    63	## 4. 加载、驻留、释放、重开的真实边界
    64	
    65	机器版：`resource_lifecycle.json/csv`（13项）。
    66	
    67	| 层/owner | 驻留与释放机制 | 重开或风险边界 |
    68	|---|---|---|
    69	| 低层URL loader | `u[url]` Promise、`h[url]`成功对象；catch空，失败条目未见删 | unload不清该层；失败Promise可能后续复用，不能宣称成功重试 |
    70	| Character Loader（S409768） | group Promise去重；成功delete并push loaded；无finally | full后并发all available idle；失败group Promise保留候选 |
    71	| ResourceManager（D644557）、vt（D643303）、unload（D647764） | uploaded才卸载；vt搜BaseTextureCache，每系统tick最多20项`renderer.texture.destroyTexture(base,true)`，完成后uploaded=false | 不清loaded/URL/CPU cache；依赖system ticker完成；不是每tick20MB |
    72	| Pixi TextureGC（D397147） | postrender计数；默认maxIdle3600、check600，条件是`>`；排除framebuffer，处理GLTexture | 单位是render次数非秒；本包App资源调用未见禁GC参数，不能套disableGC=true |
    73	| GB/Scene构造（D634169） | geometryHash引用共享几何；getScene创建节点、Skeleton、Skinned与动画组件；低层Cache `_map`有get/add | disposeGL能力不能证明每局CPU库清空。无真实GB buffers |
    74	| Character_Character（D1135871） | `anim.scenes`按角色idle/game名增添，缺少才add；贴图按outfit切换 | reset关闭道具/发reset，但未见清scenes；多角色切换保留候选 |
    75	| Skeleton/Animation3D（D625630/699094） | 每render逐骨矩阵；lazy骨纹理dirty；分段times/values使用slice/map复制 | 骨数/轨数/clip实例数量未知；不要把scene共享和轨副本混算 |
    76	| Howler（D1042166/1046849） | codec与手势解锁；无播放WebAudio等待30秒suspend；有全局unload/ctx.close能力 | stop和suspend不清PCM；未追到每次死亡/重开全局unload |
    77	| 静态Pool（D603563）/PoolSystem（D1484489） | 按class pop或new；return防重复。PoolSystem reset+排队，postupdate返池；destroy信号延迟200ms | 无容量/trim；信号Map键未见delete。高水位对象保留候选，非泄漏实测 |
    78	| LevelSystem（D1006313） | 实体定期clean、移出数组/场景/返池；chunk每铺一次push | reset全遍历chunks返池；长局旧chunk记录未见淘汰，reset intro分支跳过；reshuffle也未清chunks |
    79	| UI atlas/面板 | 共享atlas和子纹理，菜单隐藏与UI池复用 | UI池≠游戏实体池；隐藏、detach、toggleRenderable≠释放共享纹理 |
    80	
    81	### 4.1 Level与池应怎样解释
    82	
    83	Level前铺到`stats.distance + visibleMaxDistance`，每轮最多guard16，超出throw。preupdate首次10计数随后20，postupdate20计数；不是已测的固定每333ms。实体淘汰依`!active`或相对z边界，tutorial分支例外。`_removeEntity`将z/body.z置99999、splice、removeChild、pool.return。
    84	
    85	reset非intro时physics.cleanup→遍历全部chunks reset/return→清chunks/sequence/queued/nextPosition→removeAllEntities→queue intro。**实体数量可以受视距清理，chunk记录却可能随总铺路量增长**；死亡瞬间不等于已reset，也不等于缓存清空。重开全量返池后，池本身仍可保留高水位实例。
    86	
    87	`removeObstacles(t=600)`只移除`removableOnCrash && body.back > stats.z-t`范围对象，用于复活/滑板保护，不是清空全世界。`reshuffle`清物理/实体、重置nextPosition并排两fallback，但可见方法未清旧chunks数组，须结合调用情景测。`safeLanding`铺到目标并加jetpack_landing。
    88	
    89	## 5. 规则owner、状态与玩家循环
    90	
    91	核心循环：标题/intro → RUNNING自动前进 → 左右换轨、跳、滚、双击滑板 → 收集coins/道具与累计分数/任务 → 碰撞绊倒、滑板保护或死亡 → 结算/复活/重开。它是持续跑酷，没有固定终点通关条件；局内目标是存活、距离和得分，局外目标是任务、奖励与收藏。未实测教程完成/结算UI可达性。
    92	
    93	| Owner | 原文D char / byte | 职责 |
    94	|---|---|---|
    95	| ControllerSystem | 991057 / 991492 | 指针、键盘、swipe与双击派发 |
    96	| LevelSystem | 1006313 / 1006748 | chunk排队/铺设、实体加入与回收 |
    97	| PhysicsSystem | 1017143 / 1017578 | 多子步、粗筛、触发、收集与碰撞 |
    98	| RouteBuilder/RouteSystem | 1022510 / 1022945 | 难度集合、section→chunk序列、fallback |
    99	| StatsSystem | 1027930 / 1028365 | distance/time/score/speed/level |
   100	| Lane | 674784 / 674796 | 三轨换道、边墙bump、queuedStep |
   101	| Player_Player | 1106385 / 1106820 | crash/stumble/die与保护判定 |
   102	| Character_Character | 1135871 / 1136306 | hero body/组件/动画scene |
   103	| PoolSystem | 1484489 / 1484934 | 游戏实体池，非leaderboard UI池 |
   104	
   105	Game在S class `_0x3c3093`（498167）实例化这些模块；进口上下文约S496423：controller254、level267、physics272、route274、stats275、hero288、pool498。来自真实导入与类实现交叉核对，不声称完整Webpack模块AST。
   106	
   107	状态：IDLE=0、RUNNING=1、PAUSED=2、GAMEOVER=3。Game PAUSED不super.update；run/resume重新启用输入；gameover停玩家/guard catch并记奖励，reset有幂等标记和onReset。paid revive代码成本`2 ** paidRevivals`并扣key下限clamp≥0；计数时机/支付入口与存档覆盖需实测，不保证每次成本序列。
   108	
   109	### 5.1 输入、运动、失败
   110	
   111	- Arrow/WASD、space；透明WHITE Sprite（alpha0）承接pointerdown/move/up。constructor未见绑定pointerCancel，不能因为方法存在就说取消事件完整接线。
   112	- swipe阈值 **>60坐标单位**，先水平再垂直识别；一次识别结束pressing并重置双击。RUNNING派发优先vertical→horizontal→action，每帧清输入；pointerdown双击窗300ms，space同action。
   113	- Lane -1/0/1；两侧越界bump。基础换道`0.2+0.1×(1-speedRatio)`秒，再按剩余距离缩放，最低0.1秒；jetpack乘0.7；远超单轨距离先queue。不能把60输入坐标当60CSS px或三轨宽。
   114	- hero box 4×11×4。跳高20，super30，上升0.41秒，sineOut后归一化gravity下降；Roll duration30为frameTime单位，碰撞高5，不写成各设备固定0.5秒。
   115	- Physics步数clamp(`ceil(game.delta)+physicsExtraSteps+ceil(abs(vz×physicsStepsPerSpeed))`,1,physicsMaxSteps)，子步h=delta/steps；每子步entities粗筛后hitTest，trigger/collect/ghost/ground/ramp分开。更快或更多entities意味着更多可能工作，不证明掉帧。
   116	- 正面/侧面、移动列车、变道高度等分支决定stumble/crash；dizzy时再绊可die，bumpCount20抑制部分重复。滑板开启时die先explode、清局部障碍、关闭滑板（含1ms异步回调），保护一次而非gameover。真死关组件/冻道具；tutorial延迟1秒回checkpoint，否则gameover。
   117	
   118	### 5.2 道具时间/距离不能混用
   119	
   120	Hoverboard30秒按stats.delta扣，消耗库存；无库存可开购买并pause/resume(3)。Magnet/Multiplier/Sneakers是`10+5×abs(permanentLevel)`秒；Multiplier同时将base与mission倍率乘2，结束除2。Sneakers show取两鞋实体，hide detach/toggleRenderable，不证明销毁共享几何。
   121	
   122	Jetpack按距离：普通`1000+200×abs(speed)+600×abs(upgrade)`；headstart`2000+1000×level`，safeLanding可对齐终点。ghost、禁jump/roll、暂停滑板。将这些统一写成“30秒所有道具”会失真。
   123	
   124	## 6. 难度、道路与配置索引
   125	
   126	Stats distance=-z；rawScore累计`distanceDelta×(multiplier+missionMultiplier)`，展示`floor(0.1×rawScore)`。无config速度覆盖时，time<180由110→220线性，再/60归一化；speedUp另增lerpTime，不能套完整现实米/秒曲线。level=`floor(time/20)`，0 easy、1 normal、2 hard、≥3 expert；Route clamp0..3，集合逐档加入，hard额外开放bonus短/长与pogostick。
   127	
   128	Route full未ready使用basic_game；首次tutorial或default_start。section.start全部→mid随机一项→end全部；移动列车树检测`_speed>0`后插fallback；route/chunk配置有调试覆盖。不声称所有配置都默认可达。
   129	
   130	**防重复异常的可复核原文**（`closing-owner-focus.txt`第50–55行）：
AI: [{'name': 'read_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'member': 'www.volcanoh5game.com/Subway_Surfers_Bali/index.html', 'offset': 0, 'limit': 10000}, 'id': 'call_2LVSoFGd7ldSMImupBYNiEj2', 'type': 'tool_call'}, {'name': 'read_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'member': 'www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk.js', 'offset': 0, 'limit': 6000}, 'id': 'call_Za1dglNi6NtVNZVKkX0UHfrN', 'type': 'tool_call'}, {'name': 'read_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'member': 'www.volcanoh5game.com/Subway_Surfers_Bali/game.html', 'offset': 0, 'limit': 6000}, 'id': 'call_AoudC9xUTlaTFxqEOQZynAV0', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/index.html', 'offset': 200, 'limit': 65}, 'id': 'call_vHSYVa5dZYlkWgokNMH3Zfuq', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/reference-inputs/js/boot.js', 'offset': 0, 'limit': 100}, 'id': 'call_a72TifbXLih9BHjqRsdoq0cL', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/runtime-capability.json', 'offset': 0, 'limit': 60}, 'id': 'call_dulT0DryI1ShhYjESYlq1hkD', 'type': 'tool_call'}]
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "member": "www.volcanoh5game.com/Subway_Surfers_Bali/index.html", "sha256": "39e788a059e2cad6ede182ebabbdef770aa47c39f7c5d2cb94c21a3a963d477e", "offset": 0, "end": 5855, "total_chars": 5855, "content": "<!DOCTYPE html>\n<html style=\"height: 100%\">\n  <head>\n    <meta charset=\"UTF-8\" />\n    <title>Subway Surfers Bali</title>\n    <meta name=\"apple-mobile-web-app-capable\" content=\"yes\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, shrink-to-fit=no\"\n    />\n    <meta\n      name=\"keywords\"\n      content=\"Subway parkour,Survive,Survival games,Survival,Sports\"\n    />\n    <meta\n      name=\"description\"\n      content=\"Dodge oncoming trains as fast as you can and choose your favorite character to surf the subway with a skateboard. Dodge the police and get high scores. The subway is about to leave, what are you waiting for?\"\n    />\n    <style>\n      * {\n        padding: 0;\n        margin: 0;\n      }\n      html,\n      body {\n        width: 100%;\n        height: 100%;\n        /* overflow: hidden;\n\t\twidth: 100%;\n\t\theight: 100%;\n\t\tmin-height: 100%;\n\t\tmax-height: 100%;\n\t\tposition: absolute;\n\t\ttop: 0;\n\t\tleft: 0;\n\t\tmargin: 0;\n\t\tpadding: 0;\n\t\t-webkit-text-size-adjust: none;\n\t\ttouch-action: pan-x pan-y; */\n        background-color: white;\n      }\n      .game {\n        width: 100vw;\n        height: 92%;\n        background-color: white;\n      }\n      .game iframe {\n        width: 100%;\n        height: 100%;\n        pointer-events: all;\n      }\n      .foot {\n        position: absolute;\n        top: 92%;\n        left: 0;\n        width: 100%;\n        height: 52px;\n        /* background-color: black; */\n      }\n    </style>\n  </head>\n  <body>\n    <div class=\"game\">\n      <iframe\n        id=\"iframe\"\n        frameborder=\"0\"\n        oncontextmenu=\"event.preventDefault()\"\n      ></iframe>\n    </div>\n    <div class=\"foot\">\n      <ins\n        class=\"adsbygoogle\"\n        style=\"display: inline-block; width: 100%; height: 50px\"\n        data-ad-client=\"ca-pub-3214612466403714\"\n        data-ad-slot=\"3680779967\"\n      >\n      </ins>\n      <script>\n        (adsbygoogle = window.adsbygoogle || []).push({});\n      </script>\n    </div>\n  </body>\n  <script>\n\tfunction getQueryParams(url = window.location.href) {\n\t\t// 创建一个URL对象\n\t\tconst urlObj = new URL(url);\n\n\t\t// 获取查询参数字符串\n\t\tconst searchParams = urlObj.searchParams;\n\t\tconst params = {};\n\n\t\t// 遍历所有参数并添加到对象中\n\t\tsearchParams.forEach((value, key) => {\n\t\t\t// 如果参数名已存在，将其转换为数组\n\t\t\tif (params[key]) {\n\t\t\t\tif (Array.isArray(params[key])) {\n\t\t\t\t\tparams[key].push(value);\n\t\t\t\t} else {\n\t\t\t\t\tparams[key] = [params[key], value];\n\t\t\t\t}\n\t\t\t} else {\n\t\t\t\tparams[key] = value;\n\t\t\t}\n\t\t});\n\t\treturn params;\n\t}\n\tconst pm = getQueryParams();\n\tif (pm && pm.bannerTest === 'yes') {\n\t\tdocument.querySelector('body > div.foot')?.remove();\n\t\t// 修改class为\"game\"的div元素的height样式为100%\n\t\tconst gameDiv = document.querySelector('body > div.game');\n\t\tif (gameDiv) {\n\t\t\tgameDiv.style.height = '100%';\n\t\t}\n\t}\n</script>\n  <script>\n    if (!window.a_bridge) {\n      document.getElementById(\"iframe\").src = \"game.html\";\n    }\n  </script>\n  <script src=\"https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js\"></script>\n  <script>\n    function gameInit() {\n      window.h5sdk.init(4915795, \"\", \"\", \"\", \"\", {\n        ga: {\n          id: \"UA-217637538-6\",\n        },\n        adsence: {\n          client: \"ca-pub-3214612466403714\",\n          \"data-ad-frequency-hint\": \"45s\",\n          // \"data-adbreak-test\": \"on\",\n          \"data-ad-channel\": \"7110309969\",\n          callback: () => {\n            window.h5sdk.athenaSend(\"game_start\");\n            window.h5sdk.adConfig({\n              preloadAdBreaks: \"on\",\n              onReady: () => {\n                console.log(\"😋 \", \"adconfig success\");\n                window.h5sdk.adBreak({\n                  type: \"preroll\",\n                  name: \"mypreroll\",\n                  adBreakDone: () => {\n                    console.log(\"😋 adBreakDone outside\");\n                  },\n                });\n              },\n            });\n          },\n        },\n      });\n      let isShowNext = true;\n      window.addEventListener(\"message\", (evt) => {\n        console.log('listerner message: ' , evt.data);\n        if (evt && evt.data === \"next\" && isShowNext) {\n          console.log(\"🪧 show next Ad!!!!\");\n          isShowNext = false;\n          window.h5sdk.adBreak({\n            type: \"next\",\n            name: \"mynext\",\n          });\n          setTimeout(() => {\n            isShowNext = true;\n          }, 500);\n          console.log(\"next\");\n        } else if (evt && evt.data === \"reward\") {\n          console.log(\"🎁 show reward Ad!!!!\");\n          window.h5sdk.adBreak({\n            type: \"reward\",\n            name: \"myreward\",\n            adDismissed: () => {\n              console.log(\"adDismissed\");\n            },\n            adViewed: () => {\n              console.log(\"adViewed\");\n            },\n            beforeReward: (showAdFn) => {\n              showAdFn();\n            },\n            adBreakDone: (info) => {\n              const iframe = document.getElementById(\"iframe\").contentWindow;\n              if (info.breakStatus === \"viewed\") {\n                iframe.postMessage(\"rewardSuccess\");\n              } else if (info.breakStatus === \"dismissed\") {\n                iframe.postMessage(\"rewardDismissed\");\n              } else {\n                iframe.postMessage(\"rewardFailed\");\n              }\n            },\n          });\n        } else if (\n          evt &&\n          evt.data &&\n          typeof evt.data === \"object\" &&\n          evt.data.command === \"reportScore\"\n        ) {\n            console.log(\"🏆 reportScore\", evt.data.params);\n          \tconst { params } = evt.data;\n            window.h5sdk.reportGamePointsOrGameResult(params);\n        }\n      });\n    }\n\n    if (window.a_bridge) {\n      window.addEventListener(\"load\", () => {\n        document.getElementById(\"iframe\").src = \"game.html\";\n        gameInit();\n      });\n    } else {\n      gameInit();\n    }\n  </script>\n</html>\n"}
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "member": "www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk.js", "sha256": "45c0d5b49fe4bff2372ccac7ab67870ce21a1da81ddaf3a108cb8efd7ba8c62f", "offset": 0, "end": 2454, "total_chars": 2454, "content": "(()=>{var e=function(e){var n=RegExp(\"[?&]\"+e+\"=([^&]*)\").exec(window.location.search);return n&&decodeURIComponent(n[1].replace(/\\+/g,\" \"))},n=\"kids\"===e(\"tag\"),o=new(function(){function e(){var e=this;this.queue=[],this.init=function(n){return void 0===n&&(n={}),new Promise((function(o,t){e.enqueue(\"init\",n,o,t)}))},this.rewardedBreak=function(){return new Promise((function(e){e(!1)}))},this.noArguments=function(n){return function(){e.enqueue(n)}},this.oneArgument=function(n){return function(o){e.enqueue(n,o)}},this.handleAutoResolvePromise=function(){return new Promise((function(e){e()}))},this.handleAutoResolvePromiseObj=function(){return new Promise((function(e){e()}))},this.throwNotLoaded=function(){console.debug(\"PokiSDK is not loaded yet. Not all methods are available.\")}}return e.prototype.enqueue=function(e,o,t,i){var r={fn:e,options:o,resolveFn:t,rejectFn:i};n?i&&i():this.queue.push(r)},e.prototype.dequeue=function(){for(var e=function(){var e=n.queue.shift(),o=e,t=o.fn,i=o.options;\"function\"==typeof window.PokiSDK[t]?(null==e?void 0:e.resolveFn)||(null==e?void 0:e.rejectFn)?window.PokiSDK[t](i).then((function(){for(var n=[],o=0;o<arguments.length;o++)n[o]=arguments[o];\"function\"==typeof e.resolveFn&&e.resolveFn.apply(e,n)})).catch((function(){for(var n=[],o=0;o<arguments.length;o++)n[o]=arguments[o];\"function\"==typeof e.rejectFn&&e.rejectFn.apply(e,n)})):void 0!==(null==e?void 0:e.fn)&&window.PokiSDK[t](i):console.error(\"Cannot execute \"+e.fn)},n=this;this.queue.length>0;)e()},e}());window.PokiSDK={init:o.init,initWithVideoHB:o.init,customEvent:o.throwNotLoaded,destroyAd:o.throwNotLoaded,getLeaderboard:o.handleAutoResolvePromiseObj},[\"disableProgrammatic\",\"gameLoadingStart\",\"gameLoadingFinished\",\"gameInteractive\",\"roundStart\",\"roundEnd\",\"muteAd\"].forEach((function(e){window.PokiSDK[e]=o.noArguments(e)})),[\"setDebug\",\"gameplayStart\",\"gameplayStop\",\"gameLoadingProgress\",\"happyTime\",\"setPlayerAge\",\"togglePlayerAdvertisingConsent\",\"toggleNonPersonalized\",\"setConsentString\",\"logError\",\"sendHighscore\",\"setDebugTouchOverlayController\"].forEach((function(e){window.PokiSDK[e]=o.oneArgument(e)}));var t,i=((t=window.pokiSDKVersion)||(t=e(\"ab\")||\"v2.234.2\"),\"poki-sdk-\"+(n?\"kids\":\"core\")+\"-\"+t+\".js\"),r=document.createElement(\"script\");r.setAttribute(\"src\",i),r.setAttribute(\"type\",\"text/javascript\"),r.setAttribute(\"crossOrigin\",\"anonymous\"),r.onload=function(){return o.dequeue()},document.head.appendChild(r)})();"}
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "member": "www.volcanoh5game.com/Subway_Surfers_Bali/game.html", "sha256": "11db21f1717f55be34b65a298031bdcaf70e85df8025da4bd75a80df8097aea0", "offset": 0, "end": 3282, "total_chars": 3282, "content": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"UTF-8\">\n<script src=\"poki-sdk.js\"></script>\n<meta http-equiv=\"content-type\" content=\"text/html; charset=UTF8\">\n<meta http-equiv=\"X-UA-Compatible\" content=\"IE=edge\">\n<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">\n<meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black\">\n<meta name=\"viewport\" content=\"height=device-height, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, minimal-ui, viewport-fit=cover\" />\n<meta name=\"description\" content>\n<link rel=\"manifest\" href=\"subwaysurfers.webmanifest\">\n<title>Subway Surfers Web</title>\n<style>\n        body, html { \n            margin: 0;\n            height: 100%;\n            background-color: #0b316b;\n            overflow: hidden;\n            background-image: url('assets/preload/splash.png');\n            background-repeat: no-repeat;\n            background-position: center;\n            background-size: 90%;\n        }\n\n        #message {\n            text-align: center;\n            font-size: 8px;\n            z-index: 5;\n            font-family: \"Verdana\", sans-serif;\n            color: #fff;\n            position: fixed;\n            width: 100%;\n            z-index: 9999;\n        }\n\n        .dot {\n            display: inline;\n            margin-left: 0.2em;\n            margin-right: 0.2em;\n            position: relative;\n            top: -1em;\n            font-size: 3.5em;\n            opacity: 0;\n            animation: showHideDot 2.5s ease-in-out infinite;\n        }\n\n        .dot.one { animation-delay: 0.2s; }\n        .dot.two { animation-delay: 0.4s; }\n        .dot.three { animation-delay: 0.6s; }\n\n        @keyframes showHideDot {\n            0% { opacity: 0; }\n            50% { opacity: 1; }\n            60% { opacity: 1; }\n            100% { opacity: 0; }\n        }\n\n    </style>\n</head>\n<body>\n<script>\n        window.NOSW = true;\n        window.GAME_CONFIG = {\n            pokiSdkDebug: false,\n            leaderboard: 'mockup',\n            bundlesPath: 'bundles/',\n            quality: 'high'\n        }\n    </script>\n<div id=\"message\">\n<h1>Loading</h1>\n<h1 class=\"dot one\">.</h1><h1 class=\"dot two\">.</h1><h1 class=\"dot three\">.</h1>\n</div>\n<script src=\"js/loading.js\"></script>\n<script src=\"js/boot.js\"></script>\n<script>\n    window.open = ()=>{};\n    const createElementByHTML = html => {\n        const div = document.createElement(\"div\");\n        div.innerHTML = html;\n        return div.firstChild;\n    };\n\n    function showMessage(str){\n        const dom=document.getElementById(\"msg2\");\n        if (dom){\n            dom.innerHTML = str;\n            dom.style.display = 'flex';\n            setTimeout(()=>{\n                dom.style.display = 'none';\n                dom.innerHTML = '';\n            },2000);\n        } else {\n            const msg = createElementByHTML('<div id=\"msg2\" style=\"position: fixed;top: 46vh;left: 23vw;width: 50vw;height: 6vh;z-index: 9999999;display: none;border-radius: 2vw;align-items: center;justify-content: center;color: white;background: rgba(0,0,0,0.6);padding:2vh 2vw;text-align:center;\"></div>');\n            document.body.appendChild(msg);\n            setTimeout(()=>{\n                showMessage(str);\n            },100);\n        }\n    }\n</script>\n</body>\n</html>\n"}
Tool:    201	      });
   202	    }
   203	
   204	    if (window.a_bridge) {
   205	      window.addEventListener("load", () => {
   206	        document.getElementById("iframe").src = "game.html";
   207	        gameInit();
   208	      });
   209	    } else {
   210	      gameInit();
   211	    }
   212	  </script>
   213	</html>
Tool:      1	/* eslint-disable func-names */
     2	/* eslint-disable no-var */
     3	/** Load script file */
     4	function loadScript(path, onComplete)
     5	{
     6	    var script = document.createElement('script');
     7	
     8	    if (onComplete) script.onload = onComplete;
     9	    script.src = path;
    10	    document.head.appendChild(script);
    11	}
    12	
    13	/** Start up Poki SDK */
    14	function initPokiSDK(onComplete)
    15	{
    16	    var PokiSDK = window.PokiSDK;
    17	
    18	    // No PokiSDK available, move on.
    19	    if (!PokiSDK) return onComplete();
    20	
    21	    // Promise callback, should be dispatched either way
    22	    function onInitComplete(adBlockerOn)
    23	    {
    24	        PokiSDK.adBlockerOn = adBlockerOn;
    25	        PokiSDK.gameLoadingStart();
    26	        if (onComplete) onComplete();
    27	    }
    28	
    29	    // Init the SDK and notify about loading start
    30	    return PokiSDK.init()
    31	        .then(function ()
    32	        {
    33	            onInitComplete(false);
    34	        })
    35	        .catch(function ()
    36	        {
    37	            onInitComplete(true);
    38	        });
    39	}
    40	
    41	/** Init app */
    42	function initApp()
    43	{
    44	    // Set SDK debug mode
    45	    if (window.PokiSDK && window.GAME_CONFIG && window.GAME_CONFIG.pokiSdkDebug !== undefined)
    46	    {
    47	        window.PokiSDK.setDebug(window.GAME_CONFIG.pokiSdkDebug);
    48	    }
    49	
    50	    loadScript('./js/dependencies.bundle.js');
    51	    loadScript(window.MAIN ? window.MAIN : './js/index.js');
    52	}
    53	
    54	/** Prevent arrows and space from scrolling browser */
    55	function preventDefaultKeyboardEvents()
    56	{
    57	    const keys = [
    58	        ' ',
    59	        'ArrowUp',
    60	        'ArrowDown',
    61	        'ArrowLeft',
    62	        'ArrowRight',
    63	    ];
    64	
    65	    function onKey(e)
    66	    {
    67	        if (keys.indexOf(e.key) < 0) return;
    68	        e.preventDefault();
    69	    }
    70	
    71	    window.addEventListener('keydown', onKey);
    72	    window.addEventListener('keyup', onKey);
    73	}
    74	
    75	function registerServiceWorker(onComplete)
    76	{
    77	    if (navigator.serviceWorker && !window.NOSW)
    78	    {
    79	        console.log('Service worker available');
    80	        navigator.serviceWorker.register('./sw.js', { scope: './' })
    81	            .then(function ()
    82	            {
    83	                console.log('Service worker registered');
    84	                if (onComplete) onComplete();
    85	            })
    86	            .catch(function (error)
    87	            {
    88	                // eslint-disable-next-line prefer-template
    89	                console.log('Service worker registration failed - ' + error);
    90	                if (onComplete) onComplete();
    91	            });
    92	    }
    93	    else if (onComplete)
    94	    {
    95	        onComplete();
    96	    }
    97	}
    98	
    99	/** Prevent default keyboard events */
   100	preventDefaultKeyboardEvents();
Tool:      1	{
     2	  "attempt": 1,
     3	  "playwright": "ERR_MODULE_NOT_FOUND",
     4	  "chromium": "not_launched",
     5	  "reason": "原型分析阶段prepare_web_runtime仅允许代码/测试阶段；无浏览器执行通道"
     6	}
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-probe.mjs', 'content': "import fs from 'node...(argument truncated)"}, 'id': 'call_fLPlcmWohIxj0NpkSWnndT7h', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-probe.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-probe.mjs', 'timeout_seconds': 180}, 'id': 'call_bUoBqrs6njhkAEwe5y4FrJ6L', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-probe.mjs", "exit_code": 0, "output": "{\n  \"baseline_files\": 299,\n  \"hits\": 326,\n  \"browser\": {\n    \"status\": \"BLOCKED\",\n    \"code\": \"ERR_MODULE_NOT_FOUND\",\n    \"reason\": \"原型纯分析阶段没有允许的浏览器依赖准备工具；未执行原包、未启动Chromium\"\n  }\n}\n", "attempt": 1, "source_before": "0b68b77a8800e633463f75361198d32396f9ddb542c3e0b2219efe1ec7a807b3", "source_after": "0b68b77a8800e633463f75361198d32396f9ddb542c3e0b2219efe1ec7a807b3", "changed_paths": ["evidence/r5/runtime-capability.json", "evidence/r5/workflow-before-R5.md", "evidence/r5/surface-hits.json", "evidence/r5/baseline.json"]}
AI: [{'name': 'write_todos', 'args': {'todos': [{'content': '读取冻结资料、技能与R1–R4现有交付，定位原包及证据基线', 'status': 'completed'}, {'content': '增量核对宿主、SDK、存储、广告及运营代码，整理可复核证据与接口清单', 'status': 'in_progress'}, {'content': '交付R5中文报告、机器可读索引、差异校验与独立ZIP，登记验证限制', 'status': 'pending'}]}, 'id': 'call_1CdyKqKlWXshYo6IM1650Yky', 'type': 'tool_call'}]
Tool: Updated todo list to [{'content': '读取冻结资料、技能与R1–R4现有交付，定位原包及证据基线', 'status': 'completed'}, {'content': '增量核对宿主、SDK、存储、广告及运营代码，整理可复核证据与接口清单', 'status': 'in_progress'}, {'content': '交付R5中文报告、机器可读索引、差异校验与独立ZIP，登记验证限制', 'status': 'pending'}]
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-focus.mjs', 'content': "import fs from 'node:fs';const h=JSON.parse(fs.readFileSync('evidence/r5/surface-hits.json')).hits;const terms=['rewardedBreak','commercialBreak','rewardSuccess','rewardDismissed','rewardFailed','postMessage','customEvent','gameplayStart','gameplayStop','gameLoadingFinished','happyTime','visibilitychange','pagehide','beforeunload','WordHunt','wordHunt','setConsent'];for(const tag of ['S','D','P']){console.log('\\n'+tag);for(const t of terms){const a=h.filter(x=>x.tag===tag&&x.term===t);for(const x of a.slice(0,12))console.log(t+' @'+x.char+' '+x.context);}}\n"}, 'id': 'call_0ZiWBSiYEJ3jPOEZ4unKOgnP', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-focus.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-focus.mjs', 'timeout_seconds': 180}, 'id': 'call_wFfBCuXensG6S2Nu81yM9y5b', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-focus.mjs", "exit_code": 0, "output": "m(n)])\n                            }\n                            e.length > 0 && t.contentWindow && t.contentWindow.postMessage({\n                                type: \"store\",\n                                data: e\n                            }, \"*\"), localStorage.setItem(\"pokiMigrated\", \"1\")\n                        }\n                    }, document.body.appendChild(t)\n                }\n            } else document.addEventListener(\"DOMContentLoaded\", _e)\n        }\n        var xe = [\"AT\", \"BE\", \"BG\", \"HR\", \"CY\", \"CZ\", \"DK\", \"EE\", \"FI\", \"FR\", \"DE\", \"GR\", \"HU\", \"IE\", \"IT\", \"LV\", \"LT\", \"LU\", \"MT\", \"NL\", \"PL\", \"PT\", \"RO\", \"SK\", \"SI\", \"ES\", \"SE\", \"IS\", \"LI\", \"NO\"],\n            Ce = [\"US\"],\n            Te = [\"ZZ\"];\n\n        function Be(e) {\n            return xe.includes(e)\n        }\n\n        function Pe(e) {\n            return Te.includes(e)\n        }\n        var De = function(e, t, i, n) {\n                return new(i || (i = Promise))((function(r, a) {\n \npostMessage @197957 nGameplayStop\"){\n                    window.aaa = true;\n                }\n                tt.gameId && tt.versionId && (a.pokifordevs = {\n                    game_id: tt.gameId,\n                    game_version_id: tt.versionId\n                }), i.postMessage({\n                    type: e,\n                    content: a\n                }, \"*\")\n            }, e\n        }();\n        var at = function(e) {\n            var t = new Array;\n            return Object.keys(e).forEach((function(i) {\n                \"object\" == typeof e[i] ? t = t.concat(at(e[i])) : t.push(e[i])\n            })), t\n        };\n        var ot = function() {\n                return ot = Object.assign || function(e) {\n                    for (var t, i = 1, n = arguments.length; i < n; i++)\n                        for (var r in t = arguments[i]) Object.prototype.hasOwnProperty.call(t, r) && (e[r] = t[r]);\n                    return e\n                }, ot.apply(this, arguments)\n            },\n            st = at(n.tracking);\n        const dt = function() {\n            function e() {}\n            return e.track = fun\npostMessage @212453 );\n                                    },\n                                    onStart: e\n                                })\n                            }\n                            // window.rewardResult();\n                            window.parent.postMessage('reward','*');\n                        }));\n                    }, this.happyTime = function(e) {\n                        void 0 === e && (e = 1), ((e = Number(e)) < 0 || e > 1) && (e = Math.max(0, Math.min(1, e)), t.warning(\"happyTime\", \"Intensity should be a value between 0 and 1, adjusted to \" + e)), dt.track(n.tracking.screen.happyTime, {\n                            intensity: e\n                        })\n                    }, this.muteAd = function() {\n                        t.SDK.muteAd()\n                    }, this.setPlayerAge = function(e) {\n                        e && t.SDK.setPlayerAge(e)\n                    }, this.togglePlayerAdvertisingConsent = function(e) {\n                        dt.track(n.tracking.togglePlayerAdvertisingConsent, {\n                            didConsent: e\n                        }), t.SDK\ncustomEvent @209641                 }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundEnd, {\n                            identifier: e\n                        })\n                    }, this.customEvent = function(e, i, r) {\n                        void 0 === r && (r = {}), e && i ? (e = String(e), i = String(i), r = ht({}, r), dt.track(n.tracking.custom, {\n                            eventNoun: e,\n                            eventVerb: i,\n                            eventData: r\n                        })) : t.error(\"customEvent\", \"customEvent needs at least a noun and a verb\")\n                    }, this.commercialBreak = function(e) {\n                        return new Promise((function(i) {\n                            var r = t.gameStarted ? n.ads.position.midroll : n.ads.position.preroll;\n                            o.clearAnnotations(), o.setDataAnnotations({\n                                opportunityId: Ke(),\n                                position: r\n                            }), dt.track(n.tracking.screen.commerc\ncustomEvent @209974  e && i ? (e = String(e), i = String(i), r = ht({}, r), dt.track(n.tracking.custom, {\n                            eventNoun: e,\n                            eventVerb: i,\n                            eventData: r\n                        })) : t.error(\"customEvent\", \"customEvent needs at least a noun and a verb\")\n                    }, this.commercialBreak = function(e) {\n                        return new Promise((function(i) {\n                            var r = t.gameStarted ? n.ads.position.midroll : n.ads.position.preroll;\n                            o.clearAnnotations(), o.setDataAnnotations({\n                                opportunityId: Ke(),\n                                position: r\n                            }), dt.track(n.tracking.screen.commercialBreak), t.SDK.requestAd({\n                                position: r,\n                                onFinish: i,\n                                onStart: e\n                            })\n                        }))\n                    }, this.rewardedBreak = function(e) {\n                        /*\n                        ret\ncustomEvent @209989 String(e), i = String(i), r = ht({}, r), dt.track(n.tracking.custom, {\n                            eventNoun: e,\n                            eventVerb: i,\n                            eventData: r\n                        })) : t.error(\"customEvent\", \"customEvent needs at least a noun and a verb\")\n                    }, this.commercialBreak = function(e) {\n                        return new Promise((function(i) {\n                            var r = t.gameStarted ? n.ads.position.midroll : n.ads.position.preroll;\n                            o.clearAnnotations(), o.setDataAnnotations({\n                                opportunityId: Ke(),\n                                position: r\n                            }), dt.track(n.tracking.screen.commercialBreak), t.SDK.requestAd({\n                                position: r,\n                                onFinish: i,\n                                onStart: e\n                            })\n                        }))\n                    }, this.rewardedBreak = function(e) {\n                        /*\n                        return new Promise\ngameplayStart @30102        custom: \"pokiTrackingCustom\",\n                togglePlayerAdvertisingConsent: \"pokiTrackingTogglePlayerAdvertisingConsent\",\n                debugTrueInProduction: \"pokiMessageDebugTrueProduction\",\n                screen: {\n                    gameplayStart: \"pokiTrackingScreenGameplayStart\",\n                    gameplayStop: \"pokiTrackingScreenGameplayStop\",\n                    gameLoadingStarted: \"pokiTrackingScreenGameLoadingStarted\",\n                    gameLoadingProgress: \"pokiTrackingScreenGameLoadingProgress\",\n                    gameLoadingFinished: \"pokiTrackingScreenGameLoadingFinished\",\n                    commercialBreak: \"pokiTrackingScreenCommercialBreak\",\n                    rewardedBreak: \"pokiTrackingScreenRewardedBreak\",\n                    happyTime: \"pokiTrackingScreenHappyTime\",\n                    firstRound: \"pokiTrackingScreenFirstRound\",\n                    roundStart: \"pokiTrackingScreenRoundStart\",\n                    roundEnd: \"pokiTrackingScreenRoundEnd\",\n                    gameInteractive: \"pokiTrackingScreenGameInteractive\",\n                    \ngameplayStart @201899 ror, t[n.ads.video.buffering] = n.tracking.ads.status.buffering, t[n.ads.video.progress] = n.tracking.ads.video.progress, t[n.ads.video.paused] = n.tracking.ads.video.paused, t[n.ads.video.resumed] = n.tracking.ads.video.resumed, t[n.tracking.screen.gameplayStart] = n.tracking.screen.gameplayStart, t[n.tracking.screen.gameplayStop] = n.tracking.screen.gameplayStop, t[n.tracking.screen.loadingProgress] = n.tracking.screen.loadingProgress, t[n.tracking.screen.commercialBreak] = n.tracking.screen.commercialBreak, t[n.tracking.screen.rewardedBreak] = n.tracking.screen.rewardedBreak, t[n.tracking.screen.happyTime] = n.tracking.screen.happyTime, t);\n                Object.keys(i).forEach((function(t) {\n                    o.addEventListener(t, (function(n) {\n                        e.track(i[t], n)\n                    }))\n                }))\n            }, e\n        }();\n\n        function At(e) {\n            switch (Object.prototype.toString.call(e)) {\n                case \"[object Error]\":\n                case \"[object Exception]\":\n                case \"[object DOMException]\":\n           \ngameplayStart @201934 racking.ads.status.buffering, t[n.ads.video.progress] = n.tracking.ads.video.progress, t[n.ads.video.paused] = n.tracking.ads.video.paused, t[n.ads.video.resumed] = n.tracking.ads.video.resumed, t[n.tracking.screen.gameplayStart] = n.tracking.screen.gameplayStart, t[n.tracking.screen.gameplayStop] = n.tracking.screen.gameplayStop, t[n.tracking.screen.loadingProgress] = n.tracking.screen.loadingProgress, t[n.tracking.screen.commercialBreak] = n.tracking.screen.commercialBreak, t[n.tracking.screen.rewardedBreak] = n.tracking.screen.rewardedBreak, t[n.tracking.screen.happyTime] = n.tracking.screen.happyTime, t);\n                Object.keys(i).forEach((function(t) {\n                    o.addEventListener(t, (function(n) {\n                        e.track(i[t], n)\n                    }))\n                }))\n            }, e\n        }();\n\n        function At(e) {\n            switch (Object.prototype.toString.call(e)) {\n                case \"[object Error]\":\n                case \"[object Exception]\":\n                case \"[object DOMException]\":\n                    return !0;\n               \ngameplayStart @205161                    return e\n                }, ht.apply(this, arguments)\n            },\n            mt = function() {\n                function t() {\n                    var t = this;\n                    this.gameStarted = !1, this.SDK = new nt, this.gameplayStartCounter = 0, this.gameplayStopCounter = 0, this.duringGameplay = !1, this.init = function(e) {\n                        return void 0 === e && (e = {}), new Promise((function(i, r) {\n                            t.SDK.init(ht({\n                                onReady: function() {\n                                    if (_(\"preroll\")) {\n                                        var e = t.SDK.adTimings.prerollPossible;\n                                        t.SDK.adTimings.prerollPossible = function() {\n                                            return !0\n                                        }, t.commercialBreak(), t.SDK.adTimings.prerollPossible = e\n                                    }\n                                    i()\n                                },\n                                onAdblocked: r\n                   \ngameplayStart @208338 ude\"), a).join(\",\"),\n                            now: Math.round(null === (t = null === (e = window.performance) || void 0 === e ? void 0 : e.now) || void 0 === t ? void 0 : t.call(e)) || void 0\n                        })\n                    }, this.gameplayStart = function(e) {\n                        t.gameplayStartCounter++, t.duringGameplay = !0, t.gameStarted || (t.gameStarted = !0, dt.track(n.tracking.screen.firstRound), t.SDK.startStartAdsAfterTimer()), dt.track(n.tracking.screen.gameplayStart, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter\n                        }))\n                    }, this.gameInteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.rou\ngameplayStart @208394 th.round(null === (t = null === (e = window.performance) || void 0 === e ? void 0 : e.now) || void 0 === t ? void 0 : t.call(e)) || void 0\n                        })\n                    }, this.gameplayStart = function(e) {\n                        t.gameplayStartCounter++, t.duringGameplay = !0, t.gameStarted || (t.gameStarted = !0, dt.track(n.tracking.screen.firstRound), t.SDK.startStartAdsAfterTimer()), dt.track(n.tracking.screen.gameplayStart, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter\n                        }))\n                    }, this.gameInteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 =\ngameplayStart @208580 }, this.gameplayStart = function(e) {\n                        t.gameplayStartCounter++, t.duringGameplay = !0, t.gameStarted || (t.gameStarted = !0, dt.track(n.tracking.screen.firstRound), t.SDK.startStartAdsAfterTimer()), dt.track(n.tracking.screen.gameplayStart, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter\n                        }))\n                    }, this.gameInteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = func\ngameplayStart @208649 layStartCounter++, t.duringGameplay = !0, t.gameStarted || (t.gameStarted = !0, dt.track(n.tracking.screen.firstRound), t.SDK.startStartAdsAfterTimer()), dt.track(n.tracking.screen.gameplayStart, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter\n                        }))\n                    }, this.gameInteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = Strin\ngameplayStart @209049 g.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundEnd, {\n                            identifier: e\n                        })\n                    }, this.customEvent = function(e, i, r) {\n                        void 0 === r && (r = {}), e && i ? (e = String(e), i = String(i), r = ht({}, r), dt.track(n.tracking.custom, {\n                            eventNoun: e,\n                            eventVerb: i,\n     \ngameplayStop @30172 tisingConsent: \"pokiTrackingTogglePlayerAdvertisingConsent\",\n                debugTrueInProduction: \"pokiMessageDebugTrueProduction\",\n                screen: {\n                    gameplayStart: \"pokiTrackingScreenGameplayStart\",\n                    gameplayStop: \"pokiTrackingScreenGameplayStop\",\n                    gameLoadingStarted: \"pokiTrackingScreenGameLoadingStarted\",\n                    gameLoadingProgress: \"pokiTrackingScreenGameLoadingProgress\",\n                    gameLoadingFinished: \"pokiTrackingScreenGameLoadingFinished\",\n                    commercialBreak: \"pokiTrackingScreenCommercialBreak\",\n                    rewardedBreak: \"pokiTrackingScreenRewardedBreak\",\n                    happyTime: \"pokiTrackingScreenHappyTime\",\n                    firstRound: \"pokiTrackingScreenFirstRound\",\n                    roundStart: \"pokiTrackingScreenRoundStart\",\n                    roundEnd: \"pokiTrackingScreenRoundEnd\",\n                    gameInteractive: \"pokiTrackingScreenGameInteractive\",\n                    displayAd: \"pokiTrackingScreenDisplayAdRequest\",\n                    d\ngameplayStop @201969 ds.video.progress] = n.tracking.ads.video.progress, t[n.ads.video.paused] = n.tracking.ads.video.paused, t[n.ads.video.resumed] = n.tracking.ads.video.resumed, t[n.tracking.screen.gameplayStart] = n.tracking.screen.gameplayStart, t[n.tracking.screen.gameplayStop] = n.tracking.screen.gameplayStop, t[n.tracking.screen.loadingProgress] = n.tracking.screen.loadingProgress, t[n.tracking.screen.commercialBreak] = n.tracking.screen.commercialBreak, t[n.tracking.screen.rewardedBreak] = n.tracking.screen.rewardedBreak, t[n.tracking.screen.happyTime] = n.tracking.screen.happyTime, t);\n                Object.keys(i).forEach((function(t) {\n                    o.addEventListener(t, (function(n) {\n                        e.track(i[t], n)\n                    }))\n                }))\n            }, e\n        }();\n\n        function At(e) {\n            switch (Object.prototype.toString.call(e)) {\n                case \"[object Error]\":\n                case \"[object Exception]\":\n                case \"[object DOMException]\":\n                    return !0;\n                default:\n                    retur\ngameplayStop @202003 s.video.progress, t[n.ads.video.paused] = n.tracking.ads.video.paused, t[n.ads.video.resumed] = n.tracking.ads.video.resumed, t[n.tracking.screen.gameplayStart] = n.tracking.screen.gameplayStart, t[n.tracking.screen.gameplayStop] = n.tracking.screen.gameplayStop, t[n.tracking.screen.loadingProgress] = n.tracking.screen.loadingProgress, t[n.tracking.screen.commercialBreak] = n.tracking.screen.commercialBreak, t[n.tracking.screen.rewardedBreak] = n.tracking.screen.rewardedBreak, t[n.tracking.screen.happyTime] = n.tracking.screen.happyTime, t);\n                Object.keys(i).forEach((function(t) {\n                    o.addEventListener(t, (function(n) {\n                        e.track(i[t], n)\n                    }))\n                }))\n            }, e\n        }();\n\n        function At(e) {\n            switch (Object.prototype.toString.call(e)) {\n                case \"[object Error]\":\n                case \"[object Exception]\":\n                case \"[object DOMException]\":\n                    return !0;\n                default:\n                    return e instanceof Error\n            }\ngameplayStop @205192              }, ht.apply(this, arguments)\n            },\n            mt = function() {\n                function t() {\n                    var t = this;\n                    this.gameStarted = !1, this.SDK = new nt, this.gameplayStartCounter = 0, this.gameplayStopCounter = 0, this.duringGameplay = !1, this.init = function(e) {\n                        return void 0 === e && (e = {}), new Promise((function(i, r) {\n                            t.SDK.init(ht({\n                                onReady: function() {\n                                    if (_(\"preroll\")) {\n                                        var e = t.SDK.adTimings.prerollPossible;\n                                        t.SDK.adTimings.prerollPossible = function() {\n                                            return !0\n                                        }, t.commercialBreak(), t.SDK.adTimings.prerollPossible = e\n                                    }\n                                    i()\n                                },\n                                onAdblocked: r\n                            }, e)), rt.sendMessage\ngameplayStop @208853 , e), {\n                            playId: t.gameplayStartCounter\n                        }))\n                    }, this.gameInteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundEnd, {\n                            identifier: e\n                        })\n                    }, this.customEvent = function(e, i, r) {\n                        void\ngameplayStop @208908 tartCounter\n                        }))\n                    }, this.gameInteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundEnd, {\n                            identifier: e\n                        })\n                    }, this.customEvent = function(e, i, r) {\n                        void 0 === r && (r = {}), e && i ? (e = String(e), i = Stri\ngameplayStop @208981 nteractive = function() {\n                        dt.track(n.tracking.screen.gameInteractive)\n                    }, this.gameplayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundEnd, {\n                            identifier: e\n                        })\n                    }, this.customEvent = function(e, i, r) {\n                        void 0 === r && (r = {}), e && i ? (e = String(e), i = String(i), r = ht({}, r), dt.track(n.tracking.custom, {\n                     \ngameplayStop @209109 ayStop = function(e) {\n                        t.gameplayStopCounter++, t.duringGameplay = !1, dt.track(n.tracking.screen.gameplayStop, ht(ht({}, e), {\n                            playId: t.gameplayStartCounter,\n                            stopId: t.gameplayStopCounter\n                        }))\n                    }, this.roundStart = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundStart, {\n                            identifier: e\n                        })\n                    }, this.roundEnd = function(e) {\n                        void 0 === e && (e = \"\"), e = String(e), dt.track(n.tracking.screen.roundEnd, {\n                            identifier: e\n                        })\n                    }, this.customEvent = function(e, i, r) {\n                        void 0 === r && (r = {}), e && i ? (e = String(e), i = String(i), r = ht({}, r), dt.track(n.tracking.custom, {\n                            eventNoun: e,\n                            eventVerb: i,\n                            eventData: r\n                        \ngameLoadingFinished @30402                     gameplayStop: \"pokiTrackingScreenGameplayStop\",\n                    gameLoadingStarted: \"pokiTrackingScreenGameLoadingStarted\",\n                    gameLoadingProgress: \"pokiTrackingScreenGameLoadingProgress\",\n                    gameLoadingFinished: \"pokiTrackingScreenGameLoadingFinished\",\n                    commercialBreak: \"pokiTrackingScreenCommercialBreak\",\n                    rewardedBreak: \"pokiTrackingScreenRewardedBreak\",\n                    happyTime: \"pokiTrackingScreenHappyTime\",\n                    firstRound: \"pokiTrackingScreenFirstRound\",\n                    roundStart: \"pokiTrackingScreenRoundStart\",\n                    roundEnd: \"pokiTrackingScreenRoundEnd\",\n                    gameInteractive: \"pokiTrackingScreenGameInteractive\",\n                    displayAd: \"pokiTrackingScreenDisplayAdRequest\",\n                    destroyAd: \"pokiTrackingScreenDisplayAdDestroy\"\n                },\n                sdk: {\n                    status: {\n                        initialized: \"pokiTrackingSdkStatusInitialized\",\n                        failed: \"pokiT\ngameLoadingFinished @207255 ameLoadingStarted, {\n                            now: Math.round(null === (t = null === (e = window.performance) || void 0 === e ? void 0 : e.now) || void 0 === t ? void 0 : t.call(e)) || void 0\n                        })\n                    }, this.gameLoadingFinished = function() {\n                        var e, t, i, r, a;\n                        try {\n                            i = performance.getEntriesByType(\"resource\").map((function(e) {\n                                return e.transferSize\n                            })).reduce((function(e, t) {\n                                return e + t\n                            })), i += performance.getEntriesByType(\"navigation\")[0].transferSize\n                        } catch (e) {}\n                        dt.track(n.tracking.screen.gameLoadingFinished, {\n                            transferSize: i,\n                            trackers: (r = window, a = [], \"function\" != typeof r.ga, r.mixpanel && \"function\" == typeof r.mixpanel.track && a.push(\"mixpanel\"), r.Countly && a.push(\"countly\"), r.amplitude && a.push(\"amplitude\"), a).join(\",\ngameLoadingFinished @207798 (function(e, t) {\n                                return e + t\n                            })), i += performance.getEntriesByType(\"navigation\")[0].transferSize\n                        } catch (e) {}\n                        dt.track(n.tracking.screen.gameLoadingFinished, {\n                            transferSize: i,\n                            trackers: (r = window, a = [], \"function\" != typeof r.ga, r.mixpanel && \"function\" == typeof r.mixpanel.track && a.push(\"mixpanel\"), r.Countly && a.push(\"countly\"), r.amplitude && a.push(\"amplitude\"), a).join(\",\"),\n                            now: Math.round(null === (t = null === (e = window.performance) || void 0 === e ? void 0 : e.now) || void 0 === t ? void 0 : t.call(e)) || void 0\n                        })\n                    }, this.gameplayStart = function(e) {\n                        t.gameplayStartCounter++, t.duringGameplay = !0, t.gameStarted || (t.gameStarted = !0, dt.track(n.tracking.screen.firstRound), t.SDK.startStartAdsAfterTimer()), dt.track(n.tracking.screen.gameplayStart, ht(ht({}, e), {\n                            playId: t\nhappyTime @30628 s\",\n                    gameLoadingFinished: \"pokiTrackingScreenGameLoadingFinished\",\n                    commercialBreak: \"pokiTrackingScreenCommercialBreak\",\n                    rewardedBreak: \"pokiTrackingScreenRewardedBreak\",\n                    happyTime: \"pokiTrackingScreenHappyTime\",\n                    firstRound: \"pokiTrackingScreenFirstRound\",\n                    roundStart: \"pokiTrackingScreenRoundStart\",\n                    roundEnd: \"pokiTrackingScreenRoundEnd\",\n                    gameInteractive: \"pokiTrackingScreenGameInteractive\",\n                    displayAd: \"pokiTrackingScreenDisplayAdRequest\",\n                    destroyAd: \"pokiTrackingScreenDisplayAdDestroy\"\n                },\n                sdk: {\n                    status: {\n                        initialized: \"pokiTrackingSdkStatusInitialized\",\n                        failed: \"pokiTrackingSdkStatusFailed\"\n                    }\n                },\n                ads: {\n                    status: {\n                        busy: \"pokiTrackingAdsStatusBusy\",\n                        completed: \"pokiTrackingA\nhappyTime @202255 meplayStop, t[n.tracking.screen.loadingProgress] = n.tracking.screen.loadingProgress, t[n.tracking.screen.commercialBreak] = n.tracking.screen.commercialBreak, t[n.tracking.screen.rewardedBreak] = n.tracking.screen.rewardedBreak, t[n.tracking.screen.happyTime] = n.tracking.screen.happyTime, t);\n                Object.keys(i).forEach((function(t) {\n                    o.addEventListener(t, (function(n) {\n                        e.track(i[t], n)\n                    }))\n                }))\n            }, e\n        }();\n\n        function At(e) {\n            switch (Object.prototype.toString.call(e)) {\n                case \"[object Error]\":\n                case \"[object Exception]\":\n                case \"[object DOMException]\":\n                    return !0;\n                default:\n                    return e instanceof Error\n            }\n        }\n        var ct = \"poki_erruid\",\n            lt = Date.now(),\n            pt = m(ct);\n\n        function ut(e) {\n            if (tt.gameId && tt.versionId) {\n                if (!(Date.now() < lt)) {\n                    pt || (pt = Math.random\nhappyTime @202286 .loadingProgress] = n.tracking.screen.loadingProgress, t[n.tracking.screen.commercialBreak] = n.tracking.screen.commercialBreak, t[n.tracking.screen.rewardedBreak] = n.tracking.screen.rewardedBreak, t[n.tracking.screen.happyTime] = n.tracking.screen.happyTime, t);\n                Object.keys(i).forEach((function(t) {\n                    o.addEventListener(t, (function(n) {\n                        e.track(i[t], n)\n                    }))\n                }))\n            }, e\n        }();\n\n        function At(e) {\n            switch (Object.prototype.toString.call(e)) {\n                case \"[object Error]\":\n                case \"[object Exception]\":\n                case \"[object DOMException]\":\n                    return !0;\n                default:\n                    return e instanceof Error\n            }\n        }\n        var ct = \"poki_erruid\",\n            lt = Date.now(),\n            pt = m(ct);\n\n        function ut(e) {\n            if (tt.gameId && tt.versionId) {\n                if (!(Date.now() < lt)) {\n                    pt || (pt = Math.random().toString(36).substr(2, 9), g\nhappyTime @212537 t: e\n                                })\n                            }\n                            // window.rewardResult();\n                            window.parent.postMessage('reward','*');\n                        }));\n                    }, this.happyTime = function(e) {\n                        void 0 === e && (e = 1), ((e = Number(e)) < 0 || e > 1) && (e = Math.max(0, Math.min(1, e)), t.warning(\"happyTime\", \"Intensity should be a value between 0 and 1, adjusted to \" + e)), dt.track(n.tracking.screen.happyTime, {\n                            intensity: e\n                        })\n                    }, this.muteAd = function() {\n                        t.SDK.muteAd()\n                    }, this.setPlayerAge = function(e) {\n                        e && t.SDK.setPlayerAge(e)\n                    }, this.togglePlayerAdvertisingConsent = function(e) {\n                        dt.track(n.tracking.togglePlayerAdvertisingConsent, {\n                            didConsent: e\n                        }), t.SDK.togglePlayerAdvertisingConsent(e), rt.sendMessage(n.message.toggleProgrammaticAds, \nhappyTime @212691 ndow.parent.postMessage('reward','*');\n                        }));\n                    }, this.happyTime = function(e) {\n                        void 0 === e && (e = 1), ((e = Number(e)) < 0 || e > 1) && (e = Math.max(0, Math.min(1, e)), t.warning(\"happyTime\", \"Intensity should be a value between 0 and 1, adjusted to \" + e)), dt.track(n.tracking.screen.happyTime, {\n                            intensity: e\n                        })\n                    }, this.muteAd = function() {\n                        t.SDK.muteAd()\n                    }, this.setPlayerAge = function(e) {\n                        e && t.SDK.setPlayerAge(e)\n                    }, this.togglePlayerAdvertisingConsent = function(e) {\n                        dt.track(n.tracking.togglePlayerAdvertisingConsent, {\n                            didConsent: e\n                        }), t.SDK.togglePlayerAdvertisingConsent(e), rt.sendMessage(n.message.toggleProgrammaticAds, {\n                            enabled: t.SDK.getProgrammaticAdsEnabled()\n                        })\n                    }, this.displayAd = function(e, i)\nhappyTime @212797 = function(e) {\n                        void 0 === e && (e = 1), ((e = Number(e)) < 0 || e > 1) && (e = Math.max(0, Math.min(1, e)), t.warning(\"happyTime\", \"Intensity should be a value between 0 and 1, adjusted to \" + e)), dt.track(n.tracking.screen.happyTime, {\n                            intensity: e\n                        })\n                    }, this.muteAd = function() {\n                        t.SDK.muteAd()\n                    }, this.setPlayerAge = function(e) {\n                        e && t.SDK.setPlayerAge(e)\n                    }, this.togglePlayerAdvertisingConsent = function(e) {\n                        dt.track(n.tracking.togglePlayerAdvertisingConsent, {\n                            didConsent: e\n                        }), t.SDK.togglePlayerAdvertisingConsent(e), rt.sendMessage(n.message.toggleProgrammaticAds, {\n                            enabled: t.SDK.getProgrammaticAdsEnabled()\n                        })\n                    }, this.displayAd = function(e, i) {\n                        o.clearAnnotations();\n                        var r = Ke();\n                   \nsetConsent @178134     Se = !1, Ee[e] = t\n                            } else Ee[e] = t\n                        }(\"playerAge\", e)\n                    }, this.toggleNonPersonalized = function(t) {\n                        e.nonPersonalized = t\n                    }, this.setConsentString = function(t) {\n                        e.consentString = t\n                    }, this.setLogging = function(e) {\n                        r.log = e\n                    }, this.sdkNotBootedButCalled = function() {\n                        console.error(\"The Poki SDK has not yet been initialized\")\n                    }, d() ? this.IGD = new Ye : this.IGD = new We;\n                    var t = _(\"pokiDebug\");\n                    \"\" !== t && (this.setDebug(\"true\" === t), this.debugIsOverwritten = !0), \"\" !== _(\"pokiLogging\") && this.setLogging(!0)\n                }\n                return e.prototype.init = function(e) {\n                    if (void 0 === e && (e = {}), \"undefined\" != typeof window) {\n                        var t = e.onReady,\n                            i = void 0 === t ? null : t,\n                            \nsetConsent @191737 .data.content || !e.data.content.nonPersonalized));\n                            break;\n                        case \"setPersonalizedADConsent\":\n                            this.toggleNonPersonalized(!(e.data.content && e.data.content.consent)), this.setConsentString(e.data.content ? e.data.content.consentString : \"\");\n                            break;\n                        case \"forceDisableCommercialBreak\":\n                            this.forceDisableCommercialBreak = !0\n                    }\n                }, e.prototype.startAd = function() {\n                    if (!this.sdkBooted) return this.sdkNotBootedButCalled();\n                    this.sdkImaError || (this.adReady ? (this.resize(), this.ima.startPlayback()) : o.dispatchEvent(n.ads.error, {\n                        message: \"No ads ready to start\"\n                    }))\n                }, e.prototype.startAdClicked = function() {\n                    \"undefined\" != typeof navigator && /(iPad|iPhone|iPod)/gi.test(navigator.userAgent) && this.startAdEnabled && (this.startAdEnabled = !1, this.playerSkin.hideStartAdButton()\nsetConsent @215301 tic = function() {\n                    this.SDK.disableProgrammatic()\n                }, t.prototype.toggleNonPersonalized = function(e) {\n                    void 0 === e && (e = !1), this.SDK.toggleNonPersonalized(e)\n                }, t.prototype.setConsentString = function(e) {\n                    this.SDK.setConsentString(e)\n                }, t.prototype.destroyAd = function(e) {\n                    this.SDK.destroyAd(e)\n                }, t.prototype.setVolume = function(e) {\n                    this.SDK.setVolume(e)\n                }, t\n            }();\n        var gt = new mt;\n        for (var vt in gt) window.PokiSDK[vt] = gt[vt]\n    })()\n})();\nwindow.addEventListener('message', (e)=>{\n\tif (e && e.data) {\n\t\tif (e.data === 'rewardSuccess') {\n\t\t\twindow.rewardResult(true)\n\t\t} else if (e.data === 'rewardDismissed') {\n\t\t\twindow.rewardResult(false)\n\t\t} else if (e.data === 'rewardFailed'){\n\t\t\tshowMessage('Failed to get the reward, please try again later.');\n\t\t\twindow.rewardResult(false)\n\t\t}\n\t}\n});\nsetConsent @215363 matic()\n                }, t.prototype.toggleNonPersonalized = function(e) {\n                    void 0 === e && (e = !1), this.SDK.toggleNonPersonalized(e)\n                }, t.prototype.setConsentString = function(e) {\n                    this.SDK.setConsentString(e)\n                }, t.prototype.destroyAd = function(e) {\n                    this.SDK.destroyAd(e)\n                }, t.prototype.setVolume = function(e) {\n                    this.SDK.setVolume(e)\n                }, t\n            }();\n        var gt = new mt;\n        for (var vt in gt) window.PokiSDK[vt] = gt[vt]\n    })()\n})();\nwindow.addEventListener('message', (e)=>{\n\tif (e && e.data) {\n\t\tif (e.data === 'rewardSuccess') {\n\t\t\twindow.rewardResult(true)\n\t\t} else if (e.data === 'rewardDismissed') {\n\t\t\twindow.rewardResult(false)\n\t\t} else if (e.data === 'rewardFailed'){\n\t\t\tshowMessage('Failed to get the reward, please try again later.');\n\t\t\twindow.rewardResult(false)\n\t\t}\n\t}\n});\n", "attempt": 1, "source_before": "4b05875d2b3566a0e3dded64ecd721b8b2a2d7172b091842daab57c7fd0db113", "source_after": "4b05875d2b3566a0e3dded64ecd721b8b2a2d7172b091842daab57c7fd0db113", "changed_paths": []}
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-slices.mjs', 'content': "import fs from 'node:fs';import crypto from 'node:crypto';const dir='evidence/r5',sha=b=>crypto.createHash('sha256').update(b).digest('hex');const inputs={S:'evidence/index.static-decoded.txt',D:'reference-inputs/js/dependencies.bundle.js',P:'reference-inputs/poki-sdk-core-v2.234.2.js'};const hits=JSON.parse(fs.readFileSync(dir+'/surface-hits.json')).hits;for(const tag of ['S','D'])for(const term of ['rewardedBreak','commercialBreak','postMessage','customEvent','gameplayStart','gameplayStop','gameLoadingFinished','visibilitychange','wordHunt']){const a=hits.filter(x=>x.tag===tag&&x.term===term);console.log(tag+' '+term+' '+a.map(x=>x.char).join(','));}\nconst plan=[['poki-reward','P',209980,212550],['poki-result','P',215700,216066],['poki-tracking','P',195500,198650],['poki-migration','P',71000,75300],['sdk-api','S',0,0],['storage','S',432650,437300]];const out=[];for(const [name,tag,start,end]of plan){if(!end)continue;const f=inputs[tag],s=fs.readFileSync(f,'utf8'),a=Math.min(start,s.length),b=Math.min(end,s.length),p=dir+'/'+name+'.txt';fs.writeFileSync(p,`${tag} UTF16 char[${a},${b}) 来源 ${f}；仅分号换行，非AST\\n`+s.slice(a,b).replaceAll(';',';\\n'));out.push({id:name,tag,source:f,source_sha256:sha(fs.readFileSync(f)),char_start:a,char_end:b,byte_start:Buffer.byteLength(s.slice(0,a)),byte_end:Buffer.byteLength(s.slice(0,b)),slice:p});}fs.writeFileSync(dir+'/slices.json',JSON.stringify({items:out},null,2));\n"}, 'id': 'call_7olHqwAfufZZafD2U5E3i93j', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-slices.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-slices.mjs', 'timeout_seconds': 180}, 'id': 'call_lDep0ZCHZvkW15L5iA2h8mRX', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-slices.mjs", "exit_code": 0, "output": "S rewardedBreak \nS commercialBreak \nS postMessage 442917\nS customEvent \nS gameplayStart \nS gameplayStop \nS gameLoadingFinished \nS visibilitychange \nS wordHunt 70542,439374,444503,444629,444748,444868,444971,445077\nD rewardedBreak \nD commercialBreak \nD postMessage 698967,1201413,1201505,1201647,1202163\nD customEvent \nD gameplayStart \nD gameplayStop \nD gameLoadingFinished \nD visibilitychange 1242291,1242356,1242422,1242496,1487873\nD wordHunt \n", "attempt": 1, "source_before": "443d1b4c474e82dd341946a9475582202339a9ee1c026fd23138156f09d41b64", "source_after": "443d1b4c474e82dd341946a9475582202339a9ee1c026fd23138156f09d41b64", "changed_paths": ["evidence/r5/poki-reward.txt", "evidence/r5/poki-result.txt", "evidence/r5/poki-migration.txt", "evidence/r5/slices.json", "evidence/r5/poki-tracking.txt", "evidence/r5/storage.txt"]}
AI: [{'name': 'read_file', 'args': {'file_path': '/evidence/r5/poki-reward.txt', 'offset': 0, 'limit': 110}, 'id': 'call_ic8Osixoy845aAlK35eSfXCZ', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/poki-result.txt', 'offset': 0, 'limit': 70}, 'id': 'call_sXp7bTqNaNRicdaXMcoNP3Ir', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/poki-tracking.txt', 'offset': 0, 'limit': 120}, 'id': 'call_AQfU1eFfW0Wm31ykSzd19sT5', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/poki-migration.txt', 'offset': 0, 'limit': 140}, 'id': 'call_xFJJmFBHJjIY2wahtGS0XuR3', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/core-init.txt', 'offset': 0, 'limit': 35}, 'id': 'call_rREwBr1OuwjFj0QxI7khy0a0', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/revive-ui.txt', 'offset': 0, 'limit': 90}, 'id': 'call_XnM9BKaTyorYpnv0ZiqiTjZZ', 'type': 'tool_call'}]
Tool:      1	P UTF16 char[209980,212550) 来源 reference-inputs/poki-sdk-core-v2.234.2.js；仅分号换行，非AST
     2	Event", "customEvent needs at least a noun and a verb")
     3	                    }, this.commercialBreak = function(e) {
     4	                        return new Promise((function(i) {
     5	                            var r = t.gameStarted ? n.ads.position.midroll : n.ads.position.preroll;
     6	
     7	                            o.clearAnnotations(), o.setDataAnnotations({
     8	                                opportunityId: Ke(),
     9	                                position: r
    10	                            }), dt.track(n.tracking.screen.commercialBreak), t.SDK.requestAd({
    11	                                position: r,
    12	                                onFinish: i,
    13	                                onStart: e
    14	                            })
    15	                        }))
    16	                    }, this.rewardedBreak = function(e) {
    17	                        /*
    18	                        return new Promise((function(i) {
    19	                            var r = n.ads.position.rewarded;
    20	
    21	                            o.clearAnnotations(), o.setDataAnnotations({
    22	                                opportunityId: Ke(),
    23	                                position: r
    24	                            }), dt.track(n.tracking.screen.rewardedBreak), t.SDK.requestAd({
    25	                                position: r,
    26	                                onFinish: function(e) {
    27	                                    e.length > 0 ? i(e[0].rewardAllowed) : i(!1)
    28	                                },
    29	                                onStart: e
    30	                            })
    31	                        }));
    32	
    33	                        */
    34	                        return new Promise((function(i) {
    35	                            window.rewardResult = (flag,callback)=>{
    36	                                callback=i;
    37	
    38	                                var r = n.ads.position.rewarded;
    39	
    40	                                o.clearAnnotations(), o.setDataAnnotations({
    41	                                    opportunityId: Ke(),
    42	                                    position: r
    43	                                }), dt.track(n.tracking.screen.rewardedBreak), t.SDK.requestAd({
    44	                                    position: r,
    45	                                    onFinish: function(e) {
    46	                                        callback(flag);
    47	
    48	                                    },
    49	                                    onStart: e
    50	                                })
    51	                            }
    52	                            // window.rewardResult();
    53	
    54	                            window.parent.postMessage('reward','*');
    55	
    56	                        }));
    57	
    58	                    }, this.happyTime = f
Tool:      1	P UTF16 char[215700,216066) 来源 reference-inputs/poki-sdk-core-v2.234.2.js；仅分号换行，非AST
     2	   })()
     3	})();
     4	
     5	window.addEventListener('message', (e)=>{
     6		if (e && e.data) {
     7			if (e.data === 'rewardSuccess') {
     8				window.rewardResult(true)
     9			} else if (e.data === 'rewardDismissed') {
    10				window.rewardResult(false)
    11			} else if (e.data === 'rewardFailed'){
    12				showMessage('Failed to get the reward, please try again later.');
    13	
    14				window.rewardResult(false)
    15			}
    16		}
    17	});
Tool:      1	P UTF16 char[195500,198650) 来源 reference-inputs/poki-sdk-core-v2.234.2.js；仅分号换行，非AST
     2	(n.ads.busy, (function() {
     3	                        e.callHandler("onFinish", {
     4	                            type: n.ads.busy,
     5	                            rewardAllowed: !1
     6	                        })
     7	                    })), o.addEventListener(n.ads.completed, (function(t) {
     8	                        e.callHandler("onFinish", {
     9	                            type: n.ads.completed,
    10	                            rewardAllowed: !!t.rewardAllowed
    11	                        })
    12	                    })), [n.ads.limit, n.ads.stopped, n.ads.error, n.ads.busy, n.ads.completed].forEach((function(t) {
    13	                        o.addEventListener(t, (function() {
    14	                            e.playerSkin && e.playerSkin.hide(), e.adReady = !1
    15	                        }))
    16	                    }))
    17	                }, e.prototype.genericCriteria = function() {
    18	                    var e = {},
    19	                        t = encodeURIComponent(_("tag") || ""),
    20	                        i = encodeURIComponent(_("site_id") || ""),
    21	                        n = encodeURIComponent(_("experiment") || ""),
    22	                        r = encodeURIComponent(_("categories") || "");
    23	
    24	                    return e.tag = t, e.tag_site = t + "|" + i, e.site_id = i, e.experiment = n, e.categories = r, this.programmaticAdsEnabled || (e.disable_programmatic = 1), e
    25	                }, e.prototype.setVolume = function(e) {
    26	                    this.ima && this.ima.setVolume(e)
    27	                }, e.GetIsPokiIFrame = function() {
    28	                    return (parseInt(_("site_id"), 10) || 0) > 0
    29	                }, e.childDirected = !1, e.nonPersonalized = !1, e.consentString = "", e
    30	            }();
    31	
    32	        const nt = it;
    33	
    34	        const rt = function() {
    35	            function e() {}
    36	            return e.sendMessage = function(e, t) {
    37	                var i = window.parent;
    38	
    39	                if (!s(e, n.message)) {
    40	                    var r = Object.keys(n.message).map((function(e) {
    41	                        return "poki.message." + e
    42	                    }));
    43	
    44	                    throw new TypeError("Argument 'type' must be one of " + r.join(", "))
    45	                }
    46	                var a = t || {};
    47	
    48	                if (a.event === "pokiTrackingScreenGameplayStop"){
    49	                    window.aaa = true;
    50	
    51	                }
    52	                tt.gameId && tt.versionId && (a.pokifordevs = {
    53	                    game_id: tt.gameId,
    54	                    game_version_id: tt.versionId
    55	                }), i.postMessage({
    56	                    type: e,
    57	                    content: a
    58	                }, "*")
    59	            }, e
    60	        }();
    61	
    62	        var at = function(e) {
    63	            var t = new Array;
    64	
    65	            return Object.keys(e).forEach((function(i) {
    66	                "object" == typeof e[i] ? t = t.concat(at(e[i])) : t.push(e[i])
    67	            })), t
    68	        };
    69	
    70	        var ot = function() {
    71	                return ot = Object.assign || function(e) {
    72	                    for (var t, i = 1, n = arguments.length;
    73	 i < n;
    74	 i++)
    75	                        for (var r in t = arguments[i]) Object.prototype.hasOwnProperty.call(t, r) && (e[r] = t[r]);
    76	
    77	                    return e
    78	                }, ot.apply(
Tool:      1	P UTF16 char[71000,75300) 来源 reference-inputs/poki-sdk-core-v2.234.2.js；仅分号换行，非AST
     2	              }, {
     3	                    bidder: "openx",
     4	                    params: {
     5	                        unit: "539859873",
     6	                        delDomain: "poki-d.openx.net"
     7	                    }
     8	                }, {
     9	                    bidder: "ix",
    10	                    params: {
    11	                        siteId: "268178",
    12	                        size: [300, 250]
    13	                    }
    14	                }, {
    15	                    bidder: "pubmatic",
    16	                    params: {
    17	                        publisherId: "156838",
    18	                        adSlot: "1374896@300x250"
    19	                    }
    20	                }, {
    21	                    bidder: "emx_digital",
    22	                    params: {
    23	                        tagid: "80118"
    24	                    }
    25	                }, {
    26	                    bidder: "conversant",
    27	                    params: {
    28	                        site_id: "117477",
    29	                        secure: 1,
    30	                        position: 1
    31	                    }
    32	                }, {
    33	                    bidder: "rubicon",
    34	                    params: {
    35	                        accountId: "18608",
    36	                        siteId: "204596",
    37	                        zoneId: "1008080"
    38	                    }
    39	                }, {
    40	                    bidder: "onetag",
    41	                    params: {
    42	                        pubId: "6da09f566a9dc06"
    43	                    }
    44	                }, {
    45	                    bidder: "richaudience",
    46	                    params: {
    47	                        pid: 15 === H ? "MP_gIE1VDieUi" : "pKqNt5LyvF",
    48	                        supplyType: "site"
    49	                    }
    50	                }]
    51	            }, {
    52	                code: K["970x250"],
    53	                mediaTypes: {
    54	                    banner: {
    55	                        sizes: [
    56	                            [970, 250]
    57	                        ]
    58	                    }
    59	                },
    60	                bids: [{
    61	                    bidder: "districtm",
    62	                    params: {
    63	                        placementId: "12906789"
    64	                    }
    65	                }, {
    66	                    bidder: "appnexus",
    67	                    params: {
    68	                        placementId: "20595278"
    69	                    }
    70	                }, {
    71	                    bidder: "openx",
    72	                    params: {
    73	                        unit: "543540497",
    74	                        delDomain: "poki-d.openx.net"
    75	                    }
    76	                }, {
    77	                    bidder: "ix",
    78	                    params: {
    79	                        siteId: "597527",
    80	                        size: [970, 250]
    81	                    }
    82	                }, {
    83	                    bidder: "pubmatic",
    84	                    params: {
    85	                        publisherId: "156838",
    86	                        adSlot: "3344351@970x250"
    87	                    }
    88	                }, {
    89	                    bidder: "emx_digital",
    90	                    params: {
    91	                        tagid: "123738"
    92	                    }
    93	                }, {
    94	                    bidder: "conversant",
    95	                    params: {
    96	                        site_id: "117477",
    97	                        secure: 1,
    98	                        position: 1
    99	                    }
   100	                }, {
   101	                    bidder: "onetag",
   102	                    params: {
   103	                        pubId: "6da09f566a9dc06"
   104	                    }
   105	                }, {
   106	                    bidder: "richaudience",
   107	                    params: {
   108	                        pid: 15 === H ? "MP_gIE1VDieUi" : "yYyae7vnIh",
   109	                        supplyType: "site"
   110	                    }
   111	                }]
   112	            }, {
   113	                code: K["160x600"],
   114	                mediaTypes: {
   115	                    banner: {
   116	                        sizes: [
   117	                            [160, 600]
   118	                        ]
   119	                    }
   120	                },
   121	                bids: [{
   122	                    bidder: "districtm",
   123	                    params: {
   124	                        placementId: "12906789"
   125	                    }
   126	                }, {
   127	                    bidder: "appnexus",
   128	                    params: {
   129	                        placementId: "12940425"
   130	                    }
   131	                }, {
   132	                    bidder: "openx",
   133	                    params: {
   134	           
Tool:      1	                }
     2	                return e.prototype.init = function(e) {
     3	                    if (void 0 === e && (e = {}), "undefined" != typeof window) {
     4	                        var t = e.onReady,
     5	                            i = void 0 === t ? null : t,
     6	                            n = e.onAdblocked,
     7	                            r = void 0 === n ? null : n;
     8	                        return this.initOptions = e, i && this.registerHandler("onReady", i), r && this.registerHandler("onAdblocked", r), this.isInitialized ? console.error("Poki SDK has already been initialized") : (this.initializingPromise || (this.initializingPromise = this.lazyLoadInit()), this.initializingPromise)
     9	                    }
    10	                }, e.prototype.lazyLoadInit = function() {
    11	                    var t = this,
    12	                        i = this.initOptions,
    13	                        a = i.debug,
    14	                        s = void 0 !== a && a,
    15	                        d = i.prebid,
    16	                        A = void 0 === d ? {} : d,
    17	                        c = i.a9,
    18	                        p = void 0 === c ? {} : c,
    19	                        u = i.volume,
    20	                        h = void 0 === u ? 1 : u,
    21	                        m = i.waterfallRetries,
    22	                        g = i.wrapper,
    23	                        v = void 0 === g ? document.body : g,
    24	                        f = parseInt(_("site_id"), 10) || 0;
    25	                    this.isBot = "1" === _("bot") || {
    26	                        
    27	                    }, this.setupDefaultEvents(), dt.setupDefaultEvents(), e.GetIsPokiIFrame() && _e(), setTimeout(w.trackSavegames, 1e4);
    28	                    var b = $e({}, l),
    29	                        y = Ge;
    30	                    r.debug && (y = function() {
    31	                        return Promise.resolve()
    32	                    });
    33	                    var k = Ne,
    34	                        I = _("ccpaApplies"),
    35	                        x = this.initOptions.country || _("country"),
Tool:      1	S UTF16 char[365400,370600)，原文仅分号换行，非AST
     2	x23c,'h':this["heightTall"]+0x18,'image':'box-border'+"-grey.png",'x':0x5,'y':0x6}),this['content']['addChild'](this["baseTall"]),this["baseTall"]["interactiv"+'e']=!0x0,this["baseTall"]['on']('pointertap',()=>this["exit"]()),this["baseShort"]=_0x3bcca3['a']["rectComp"]({'w':_0x3f86bf,'h':this['heightShor'+'t'],'color':0xeeeeee,'round':0x10},{'w':0x23c,'h':this["heightShor"+'t']+0x18,'image':'box-border'+"-grey.png",'x':0x5,'y':0x6}),this["content"]["addChild"](this['baseShort']),this["baseShort"]["interactiv"+'e']=!0x0,this["baseShort"]['on']('pointertap',()=>this["exit"]()),this["btnReviveW"+"atch"]=new _0x4a889c['a']({'base':_0x3bcca3['a']["rectComp"]({'w':0x13c,'h':0x78,'image':"box-border"+"-grey.png",'x':0x5,'y':0x6},{'w':0x12c,'h':0x64,'image':"box-fill-g"+"reen.png",'x':0x2,'y':0x2,'r':0x14,'b':0x14}),'icon':"icon-tv.pn"+'g','iconX':0x3c,'iconY':-0xa,'label':"free",'labelFont':"Lilita One",'labelSize':0x28,'labelX':-0x32,'labelY':0x0,'onTap':()=>this["reviveWith"+'Ad']()}),this["content"]["addChild"](this["btnReviveW"+"atch"]),this["btnReviveW"+"atch"]['y']=-0x14,this["btnReviveK"+"eys"]=new _0x4a889c['a']({'base':_0x3bcca3['a']["rectComp"]({'w':0x13c,'h':0x78,'image':"box-border"+"-grey.png",'x':0x5,'y':0x6},{'w':0x12c,'h':0x64,'image':"box-fill-b"+'lue.png','x':0x2,'y':0x2,'r':0x14,'b':0x14}),'icon':"icon-key.p"+'ng','iconX':0x1e,'iconY':0x0,'label':'keys','labelParams':{'num':0x0},'labelFont':'Lilita\x20One','labelSize':0x28,'labelX':-0x1e,'labelY':0x0,'onTap':()=>this["reviveWith"+"Keys"]()}),this["content"]['addChild'](this["btnReviveK"+"eys"]),this['btnReviveK'+"eys"]['y']=0x6e,this["title"]=new _0x49a734['a']("save_me",{'align':'center','fill':0x4a80,'fontSize':0x28,'fontFamily':"Titan One",'dropShadow':!0x1,'dropShadowDistance':0x1,'anchorX':0.5,'anchorY':0.5}),this["content"]["addChild"](this['title']),this['clock']=new _0x3815b6(),this['content']["addChild"](this["clock"]),this["clock"]['x']=-0xff,this["currencies"]=new _0x435e5a(),this["currencies"]["coinsTag"]["visible"]=!0x1,this["content"]['addChild'](this["currencies"]),this["currencies"]['onRefresh']["add"](()=>{const _0x1cd324=_0x4d00be;
     3	this["currencies"]['x']=0x113-this["currencies"]['width']/0x2-0x12;
     4	});
     5	}["onOpen"](){const _0x1401cb=_0x9410d8,_0x1de8a8=_0x1fffb9['game']["freeReviva"+'ls']<_0x132a77['a']["freeReviva"+'ls'],_0x39a8a0=_0x1de8a8?this['heightTall']:this['heightShor'+'t'];
     6	this["clock"]["run"](0x6,()=>this["exit"]()),this["btnReviveW"+'atch']['key']="Space",this["btnReviveK"+'eys']['key']='k',this["btnReviveK"+"eys"]["setup"]({'labelParams':{'num':_0x1fffb9["game"]["paidReviva"+"lCost"]()}}),this["currencies"]["keys"]=_0x1fffb9["user"]["keys"],this["baseShort"]["visible"]=!_0x1de8a8,this['baseTall']["visible"]=_0x1de8a8,_0x1de8a8?(this["btnReviveW"+'atch']["visible"]=!0x0,this["btnReviveW"+"atch"]['y']=-0x14,this["btnReviveK"+"eys"]['y']=0x6e):(this['btnReviveW'+"atch"]["visible"]=!0x1,this["btnReviveK"+"eys"]['y']=0x28),this["title"]['y']=-_0x39a8a0/0x2+0x3c,this['clock']['y']=-_0x39a8a0/0x2+0x14,this["currencies"]['y']=-_0x39a8a0/0x2+0x23;
     7	const _0x469aa6=_0x1fffb9["game"]["stats"]["getPrizes"]();
     8	this["onExitCall"+"back"]=_0x469aa6['length']?()=>_0x1fffb9['prizeScree'+'n']["open"]({'prizes':_0x469aa6,'onExitCallback':()=>_0x1fffb9["nav"]["toGameover"]()}):()=>_0x1fffb9["nav"]["toGameover"]();
     9	}["onClose"](){const _0x1afda5=_0x9410d8;
    10	this["clock"]["stop"](),this["btnReviveW"+"atch"]["key"]=null,this["btnReviveK"+"eys"]["key"]=null;
    11	}["onResize"](){const _0x332787=_0x9410d8,_0x442ba4=this["viewportWi"+'dth'],_0x1a5db9=this["viewportHe"+"ight"];
    12	this['x']=0.5*_0x442ba4,this['y']=0.5*_0x1a5db9,this['bg']["resize"](_0x442ba4,_0x1a5db9);
    13	}["exit"](){const _0x468849=_0x9410d8;
    14	this["close"](),this["onExitCall"+"back"]();
    15	}["reviveWith"+'Ad'](){const _0x9fa0e9=_0x9410d8;
    16	this["close"](),_0x132a77['a']['debug']?_0x1fffb9["game"]["revive"](0x1,!0x1):(_0x1fffb9["sound"]["volume"](0x0),this["btnReviveW"+'atch']['key']=null,this["btnReviveK"+"eys"]["key"]=null,_0x34f114['a']["SDK"]["rewardedBr"+"eak"]({'type':"saveMe"})["then"](_0x25027c=>{const _0x1c49cd=_0x9fa0e9;
    17	_0x1fffb9["sound"]['volume'](_0x132a77['a']['volume']),_0x25027c?_0x1fffb9["game"]["revive"](0x5,!0x1):(this["btnReviveW"+"atch"]["key"]="Space",this["btnReviveK"+'eys']["key"]='k',this['onExitCall'+"back"]());
    18	}));
    19	}['reviveWith'+'Keys'](){const _0x19b20d=_0x9410d8;
    20	this["close"](),_0x1fffb9["user"]["keys"]>=_0x1fffb9["game"]["paidReviva"+"lCost"]()?_0x1fffb9["game"]['revive'](_0x132a77['a']['debug']?0x1:0x3,!0x0):(_0x1fffb9["notEnoughC"+"urrency"]["setup"](_0x1fffb9['game']["paidReviva"+"lCost"](),this["onExitCall"+"back"],"keys"),_0x1fffb9["notEnoughC"+"urrency"]["open"]());
    21	}}function _0x23e516(_0x2e7831,_0x517f82,_0x2b4264){const _0x36b043=_0x9410d8;
    22	return _0x517f82 in _0x2e7831?Object["defineProp"+'erty'](_0x2e7831,_0x517f82,{'value':_0x2b4264,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x2e7831[_0x517f82]=_0x2b4264,_0x2e7831;
    23	}class _0x1bae52{constructor(){const _0xefd32e=_0x9410d8;
    24	_0x23e516(this,'w',0x0),_0x23e516(this,'h',0x0),_0x23e516(this,"app",void 0x0),_0x23e516(this,"blocker",void 0x0),this["app"]=_0x1fffb9,_0x1fffb9["resize"]["onResize"]["connect"](th
AI: [{'name': 'read_file', 'args': {'file_path': '/scripts/safe-fold-runtime.mjs', 'offset': 0, 'limit': 85}, 'id': 'call_fw8AKESEltr2s7WPpitep4V1', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/scripts/r3-final-evidence.mjs', 'offset': 0, 'limit': 80}, 'id': 'call_JQBiqlnnJFFGo1ExZbpgG2Yb', 'type': 'tool_call'}, {'name': 'grep', 'args': {'pattern': 'SDK', 'path': '/evidence/runtime-memory', 'glob': '*.txt', 'output_mode': 'files_with_matches'}, 'id': 'call_5p4dUIhTOkzVikK4wdhgNrIp', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/locale-config.txt', 'offset': 0, 'limit': 25}, 'id': 'call_YrnvGp7M7yo7Q8vGDelqd9Y3', 'type': 'tool_call'}]
Tool:      1	import fs from 'node:fs';
     2	const src=fs.readFileSync('evidence/index.static-decoded.txt','utf8');
     3	function value(t){return t.slice(1,-1).replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})|\\([\s\S])/gi,(_,a,b,c)=>a||b?String.fromCharCode(parseInt(a||b,16)):({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v','0':'\0'}[c]??c));}
     4	const lit=`(?:"(?:\\\\[\\s\\S]|[^"\\\\])*"|'(?:\\\\[\\s\\S]|[^'\\\\])*')`;
     5	let s=src,changes=0;for(let iter=0;iter<40;iter++){let n=0;s=s.replace(new RegExp(`(${lit})\\s*\\+\\s*(${lit})`,'g'),(_,a,b)=>{n++;return JSON.stringify(value(a)+value(b));});s=s.replace(new RegExp(`\\(\\s*(${lit})\\s*\\)`,'g'),(_,a)=>{n++;return a;});changes+=n;if(!n)break;}
     6	fs.writeFileSync('evidence/runtime-memory/index.safe-folded.txt',s);
     7	const jsons=[];const re=new RegExp(`JSON\\s*\\[\\s*["']parse["']\\s*\\]\\s*\\(\\s*(${lit})\\s*\\)`,'g');for(const m of s.matchAll(re)){try{const o=JSON.parse(value(m[1]));jsons.push({char_offset:m.index,data:o});}catch{}}
     8	fs.writeFileSync('evidence/runtime-memory/embedded-configs.json',JSON.stringify(jsons,null,2));
     9	let text='';for(const term of ['queueChunk','removeObstacles','speed','blockSize','useHalfFPS','quality','stumble','collide','swipe','bindKeyDown']){let p=-1,n=0;text+='\n## '+term+'\n';while((p=s.indexOf(term,p+1))>=0&&n<16){if(p<80000)continue;n++;text+=`G char=${p}\n${s.slice(Math.max(0,p-120),p+950)}\n`;}}
    10	fs.writeFileSync('evidence/runtime-memory/safe-hits.txt',text);console.log('安全字面量拼接 '+changes+'次；JSON字面量 '+jsons.length+'；派生字符 '+s.length);
Tool:      1	import fs from 'node:fs';const D=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),S=fs.readFileSync('evidence/index.static-decoded.txt','utf8');const ranges=[['route-owner','D',1022510,1027900],['stats-owner','D',1027930,1031400],['random-owner','S',466850,468200],['tutorial-events','S',672500,679281],['mission-ui','S',320500,321950],['award-ui','S',189000,191700]];for(const[id,l,a,b]of ranges)fs.writeFileSync('evidence/r3/'+id+'.txt',`${l} char[${a},${b})\n`+(l==='S'?S:D).slice(a,b).replaceAll(';',';\n'));const events=[];for(const [l,src]of [['D',D],['S',S]]){for(const m of src.matchAll(/(?:addStat|onCompleteMission|onGameplayFinish|onGameplayStart|onOpenPrize|onPickupPowerup)/g)){if(l==='S'&&m.index<100000)continue;events.push({source:l,char:m.index,term:m[0],snippet:src.slice(m.index-160,m.index+360)});}}fs.writeFileSync('evidence/r3/event-callers.json',JSON.stringify(events,null,2));const langs=['en','fr','es'].map(l=>{const p='reference-inputs/r3/lang-'+l+'.json',data=JSON.parse(fs.readFileSync(p));return{language:l,path:p,keys:Object.keys(data).length,samples:Object.fromEntries(['missions','mission-complete','save_me','keys','shop','tricky','hoverboard','mission-pickup-coins'].map(k=>[k,data[k]??null])),missing_vs_en:[]};});const en=JSON.parse(fs.readFileSync('reference-inputs/r3/lang-en.json'));for(const e of langs){const d=JSON.parse(fs.readFileSync(e.path));e.missing_vs_en=Object.keys(en).filter(k=>!(k in d));e.extra_vs_en=Object.keys(d).filter(k=>!(k in en));}fs.writeFileSync('evidence/r3/localization-audit.json',JSON.stringify(langs,null,2));console.log(JSON.stringify(langs,null,2));
Tool: /evidence/runtime-memory/game-unfolded.txt
/evidence/runtime-memory/game.txt
/evidence/runtime-memory/gameplay-tail.txt
/evidence/runtime-memory/index.safe-folded.txt
/evidence/runtime-memory/owner-_0x3c3093.txt
/evidence/runtime-memory/safe-hits.txt
/evidence/runtime-memory/selected.txt
Tool:      1	S UTF16 char[455800,457150)，原文仅分号换行，非AST
     2	'Distance',-0x1f4),_0x4359e0(this,'fog',!0x0),_0x4359e0(this,"bend",!0x0),_0x4359e0(this,"bendX",-0.00065),_0x4359e0(this,"bendY",-0.0003),_0x4359e0(this,'fillers',!0x0),_0x4359e0(this,"ground",!0x0),_0x4359e0(this,'prepopulat'+'e',!0x1),_0x4359e0(this,"speed",0x0),_0x4359e0(this,"gravity",0.055),_0x4359e0(this,"freeReviva"+'ls',0x1),_0x4359e0(this,"dizzyDurat"+'ion',0x3),_0x4359e0(this,"cameraFov",0x44),_0x4359e0(this,"cameraPosX",0x0),_0x4359e0(this,"cameraPosY",33.8),_0x4359e0(this,"cameraPosZ",0x21),_0x4359e0(this,"cameraModX",0.75),_0x4359e0(this,'cameraRotX',-0.375),_0x4359e0(this,'cameraRotY',0x0),_0x4359e0(this,"cameraRotZ",0x0),_0x4359e0(this,"mobile",!0x1),_0x4359e0(this,"bundlesPat"+'h','./bundles/'),_0x4359e0(this,"theme","1106-bali"),_0x4359e0(this,"background"+"UpperGradi"+'ent',"#0076FF"),_0x4359e0(this,"background"+"LowerGradi"+"ent","#D9FCFF"),_0x4359e0(this,"volume",0.25),_0x4359e0(this,"useDefault"+"Prompt",!0x1),_0x4359e0(this,'maxNicknam'+"eChars",0xf),_0x4359e0(this,'assetsPath',"assets/"),_0x4359e0(this,"language",'en'),_0x4359e0(this,"leaderboar"+'d','mockup'),_0x4359e0(this,"extra",''),_0x4359e0(this,'loadMode',"progressiv"+"e-discrete"),_0x4359e0(this,"cacheBust",!0x0),_0x4359e0(this,'loadingMbs',!0x0),_0x4359e0(this,"useWebWork"+"ers",!0x1),_0x4359e0(this,"loadExtraA"+"ttempts",0x5),_0x4359e0(this,'tok
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-owners.mjs', 'content': "import fs from 'node...(argument truncated)"}, 'id': 'call_BITMigVbO1i0WSiCOLwXKIdb', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-owners.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-owners.mjs', 'timeout_seconds': 180}, 'id': 'call_yToDw2OxUwmq10hZFNKIzSdm', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-owners.mjs", "exit_code": 0, "output": "x5167ba['stream'],'loop':_0x5167ba[\"loop\"],'volume':_0x5167ba[\"volume\"]}));}[\"load\nadConsent @439340 \"])])[\"charAt\"](0x0)[\"toUpperCas\"+'e']()+_0x3500a7[\"slice\"](0x1);var _0x3500a7;}}[\"generateNa\"+'me']()),_0x4acad2(this,'muted',!0x1),_0x4acad2(this,'tutorial',!0x1),_0x4acad2(this,\"adConsent\",!0x1),_0x4acad2(this,\"wordHunt\",{'word':'','currentLetter':'','completed':[]}),_0x4acad2(this,'currencies',{'coins':0x0,'keys':0x1}),_0x4acad2(this,\"highscore\",0x0),_0x4acad2(this,\"missions\",[]),_0x4acad2(this,'rewardedBr'+\"eakPrize\",0x0),this[\"load\"]();}}class _0x1edc3b extends _0x5aaa08{constructor(){const _0xcccc32=_0x9410d8;var _0x71f446,_0x8b8e17,_0x1e8236;super(\"ShopSettin\"+'gs'),_0x1e8236={'characters':['jake'],'outfits':[],'boards':[\"hoverboard\"],'boosts':{'consumables':{'hoverboard':0x3,'mysteryBox':0x0,'scoreBooster':0x0,'headstart':0x0},'permanents':{'jetpack':0x0,'sneakers':0x0,'magnet':0x0,'multiplier':0x0}}},(_0x8b8e\nwordHunt @439373 +'e']()+_0x3500a7[\"slice\"](0x1);var _0x3500a7;}}[\"generateNa\"+'me']()),_0x4acad2(this,'muted',!0x1),_0x4acad2(this,'tutorial',!0x1),_0x4acad2(this,\"adConsent\",!0x1),_0x4acad2(this,\"wordHunt\",{'word':'','currentLetter':'','completed':[]}),_0x4acad2(this,'currencies',{'coins':0x0,'keys':0x1}),_0x4acad2(this,\"highscore\",0x0),_0x4acad2(this,\"missions\",[]),_0x4acad2(this,'rewardedBr'+\"eakPrize\",0x0),this[\"load\"]();}}class _0x1edc3b extends _0x5aaa08{constructor(){const _0xcccc32=_0x9410d8;var _0x71f446,_0x8b8e17,_0x1e8236;super(\"ShopSettin\"+'gs'),_0x1e8236={'characters':['jake'],'outfits':[],'boards':[\"hoverboard\"],'boosts':{'consumables':{'hoverboard':0x3,'mysteryBox':0x0,'scoreBooster':0x0,'headstart':0x0},'permanents':{'jetpack':0x0,'sneakers':0x0,'magnet':0x0,'multiplier':0x0}}},(_0x8b8e17='purchased')in(_0x71f446=this)\nrewardedBreakPrize @439562 \",{'word':'','currentLetter':'','completed':[]}),_0x4acad2(this,'currencies',{'coins':0x0,'keys':0x1}),_0x4acad2(this,\"highscore\",0x0),_0x4acad2(this,\"missions\",[]),_0x4acad2(this,'rewardedBr'+\"eakPrize\",0x0),this[\"load\"]();}}class _0x1edc3b extends _0x5aaa08{constructor(){const _0xcccc32=_0x9410d8;var _0x71f446,_0x8b8e17,_0x1e8236;super(\"ShopSettin\"+'gs'),_0x1e8236={'characters':['jake'],'outfits':[],'boards':[\"hoverboard\"],'boosts':{'consumables':{'hoverboard':0x3,'mysteryBox':0x0,'scoreBooster':0x0,'headstart':0x0},'permanents':{'jetpack':0x0,'sneakers':0x0,'magnet':0x0,'multiplier':0x0}}},(_0x8b8e17='purchased')in(_0x71f446=this)?Object[\"defineProp\"+\"erty\"](_0x71f446,_0x8b8e17,{'value':_0x1e8236,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x71f446[_0x8b8e17]=_0x1e8236,this[\"load\"]();}}function _0x50b22\nwordHunt @444502 t['boosts'](){const _0x4646ba=_0x9410d8;return this[\"shopSettin\"+'gs'][\"purchased\"][\"boosts\"];}set[\"currentLet\"+\"ter\"](_0x417486){const _0x36f89c=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['currentLet'+'ter']=_0x417486;}get['currentLet'+\"ter\"](){const _0xf5901c=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"][\"currentLet\"+\"ter\"];}set[\"completedH\"+\"unts\"](_0x44a892){const _0x1d3edd=_0x9410d8;this[\"gameSettin\"+'gs'][\"wordHunt\"][\"completed\"]=_0x44a892;}get[\"completedH\"+\"unts\"](){const _0x72eb4d=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"]['completed'];}set[\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;\nwordHunt @444628 86){const _0x36f89c=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['currentLet'+'ter']=_0x417486;}get['currentLet'+\"ter\"](){const _0xf5901c=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"][\"currentLet\"+\"ter\"];}set[\"completedH\"+\"unts\"](_0x44a892){const _0x1d3edd=_0x9410d8;this[\"gameSettin\"+'gs'][\"wordHunt\"][\"completed\"]=_0x44a892;}get[\"completedH\"+\"unts\"](){const _0x72eb4d=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"]['completed'];}set[\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;return{'score':this['score'],'date':0x0,'profile':{'name':this[\"name\"],'image':this[\"avatar\"]}};}[\"progressMi\"+\"ssion\"](_0x53e\nwordHunt @444747 ](){const _0xf5901c=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"][\"currentLet\"+\"ter\"];}set[\"completedH\"+\"unts\"](_0x44a892){const _0x1d3edd=_0x9410d8;this[\"gameSettin\"+'gs'][\"wordHunt\"][\"completed\"]=_0x44a892;}get[\"completedH\"+\"unts\"](){const _0x72eb4d=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"]['completed'];}set[\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;return{'score':this['score'],'date':0x0,'profile':{'name':this[\"name\"],'image':this[\"avatar\"]}};}[\"progressMi\"+\"ssion\"](_0x53e6b1,_0x3da0ca,_0xbe1887){const _0x3dec27=_0x9410d8;let _0x25d6bc=this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887];_0x25d6\nwordHunt @444867 0x44a892){const _0x1d3edd=_0x9410d8;this[\"gameSettin\"+'gs'][\"wordHunt\"][\"completed\"]=_0x44a892;}get[\"completedH\"+\"unts\"](){const _0x72eb4d=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"]['completed'];}set[\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;return{'score':this['score'],'date':0x0,'profile':{'name':this[\"name\"],'image':this[\"avatar\"]}};}[\"progressMi\"+\"ssion\"](_0x53e6b1,_0x3da0ca,_0xbe1887){const _0x3dec27=_0x9410d8;let _0x25d6bc=this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887];_0x25d6bc||(_0x25d6bc=[],this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887]=_0x25d6bc);const _0x1a0dec=_0x25d6bc[\"find\"](_0x563ae3=\nwordHunt @444970 mpletedH\"+\"unts\"](){const _0x72eb4d=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"]['completed'];}set[\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;return{'score':this['score'],'date':0x0,'profile':{'name':this[\"name\"],'image':this[\"avatar\"]}};}[\"progressMi\"+\"ssion\"](_0x53e6b1,_0x3da0ca,_0xbe1887){const _0x3dec27=_0x9410d8;let _0x25d6bc=this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887];_0x25d6bc||(_0x25d6bc=[],this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887]=_0x25d6bc);const _0x1a0dec=_0x25d6bc[\"find\"](_0x563ae3=>_0x563ae3['id']===_0x53e6b1);_0x1a0dec?_0x1a0dec[\"progress\"]=_0x3da0ca:_0x25d6bc[\"push\"]({'id':_0x53e6\nwordHunt @445076 [\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;return{'score':this['score'],'date':0x0,'profile':{'name':this[\"name\"],'image':this[\"avatar\"]}};}[\"progressMi\"+\"ssion\"](_0x53e6b1,_0x3da0ca,_0xbe1887){const _0x3dec27=_0x9410d8;let _0x25d6bc=this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887];_0x25d6bc||(_0x25d6bc=[],this[\"gameSettin\"+'gs'][\"missions\"][_0xbe1887]=_0x25d6bc);const _0x1a0dec=_0x25d6bc[\"find\"](_0x563ae3=>_0x563ae3['id']===_0x53e6b1);_0x1a0dec?_0x1a0dec[\"progress\"]=_0x3da0ca:_0x25d6bc[\"push\"]({'id':_0x53e6b1,'progress':_0x3da0ca}),this[\"save\"]();}['openMyster'+\"yBox\"]({type:_0x3d8c4c,amount:_0x711c06}){const _\ngameLoadingFinished @483524 00b();}[\"gameLoadin\"+'gStart'](..._0x1fab32){const _0x24d323=_0xcb4ee9,_0x58c01f=_0x325703[\"PokiSDK\"];return _0x58c01f?_0x58c01f[\"gameLoadin\"+'gStart'](..._0x1fab32):_0x1e800b();}['gameLoadin'+\"gFinished\"](..._0x177bd9){const _0x1a43bd=_0x325703['PokiSDK'];return _0x1a43bd?_0x1a43bd['gameLoadin'+'gFinished'](..._0x177bd9):_0x1e800b();}['gameplaySt'+\"art\"](..._0x34fcb6){const _0x550bfa=_0xcb4ee9,_0x1d5e5a=_0x325703['PokiSDK'];return _0x1d5e5a?_0x1d5e5a['gameplaySt'+\"art\"](..._0x34fcb6):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);r\ngameLoadingFinished @483628 turn _0x58c01f?_0x58c01f[\"gameLoadin\"+'gStart'](..._0x1fab32):_0x1e800b();}['gameLoadin'+\"gFinished\"](..._0x177bd9){const _0x1a43bd=_0x325703['PokiSDK'];return _0x1a43bd?_0x1a43bd['gameLoadin'+'gFinished'](..._0x177bd9):_0x1e800b();}['gameplaySt'+\"art\"](..._0x34fcb6){const _0x550bfa=_0xcb4ee9,_0x1d5e5a=_0x325703['PokiSDK'];return _0x1d5e5a?_0x1d5e5a['gameplaySt'+\"art\"](..._0x34fcb6):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x\ngameplayStart @483682 1fab32):_0x1e800b();}['gameLoadin'+\"gFinished\"](..._0x177bd9){const _0x1a43bd=_0x325703['PokiSDK'];return _0x1a43bd?_0x1a43bd['gameLoadin'+'gFinished'](..._0x177bd9):_0x1e800b();}['gameplaySt'+\"art\"](..._0x34fcb6){const _0x550bfa=_0xcb4ee9,_0x1d5e5a=_0x325703['PokiSDK'];return _0x1d5e5a?_0x1d5e5a['gameplaySt'+\"art\"](..._0x34fcb6):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x230e30)),_0x3395e8[\"then\"](_0x1eeb99=>(this['onBreakCo\ngameplayStart @483800 x1a43bd['gameLoadin'+'gFinished'](..._0x177bd9):_0x1e800b();}['gameplaySt'+\"art\"](..._0x34fcb6){const _0x550bfa=_0xcb4ee9,_0x1d5e5a=_0x325703['PokiSDK'];return _0x1d5e5a?_0x1d5e5a['gameplaySt'+\"art\"](..._0x34fcb6):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x230e30)),_0x3395e8[\"then\"](_0x1eeb99=>(this['onBreakCom'+\"plete\"][\"dispatch\"](),_0x1eeb99));}[\"happyTime\"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703[\"Poki\ngameplayStop @483848 _0x1e800b();}['gameplaySt'+\"art\"](..._0x34fcb6){const _0x550bfa=_0xcb4ee9,_0x1d5e5a=_0x325703['PokiSDK'];return _0x1d5e5a?_0x1d5e5a['gameplaySt'+\"art\"](..._0x34fcb6):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x230e30)),_0x3395e8[\"then\"](_0x1eeb99=>(this['onBreakCom'+\"plete\"][\"dispatch\"](),_0x1eeb99));}[\"happyTime\"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703[\"PokiSDK\"];return _0x5f1f98?_0x5f1f98[\"happyTime\"](..\ngameplayStop @483965 5e5a?_0x1d5e5a['gameplaySt'+\"art\"](..._0x34fcb6):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x230e30)),_0x3395e8[\"then\"](_0x1eeb99=>(this['onBreakCom'+\"plete\"][\"dispatch\"](),_0x1eeb99));}[\"happyTime\"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703[\"PokiSDK\"];return _0x5f1f98?_0x5f1f98[\"happyTime\"](..._0x5dd8a2):_0x1e800b();}[\"customEven\"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];return _0x14e65d?_0x14\ncommercialBreak @484012 ):_0x1e800b();}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703[\"PokiSDK\"];return _0x38be1c?_0x38be1c[\"gameplaySt\"+'op'](..._0x471294):_0x1e800b();}['commercial'+\"Break\"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x230e30)),_0x3395e8[\"then\"](_0x1eeb99=>(this['onBreakCom'+\"plete\"][\"dispatch\"](),_0x1eeb99));}[\"happyTime\"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703[\"PokiSDK\"];return _0x5f1f98?_0x5f1f98[\"happyTime\"](..._0x5dd8a2):_0x1e800b();}[\"customEven\"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];return _0x14e65d?_0x14e65d['customEven'+'t'](..._0x2e072a):_0x1e800b(\ncommercialBreak @484250 ee9,_0x279162=_0x325703['PokiSDK'];if(_0x279162[\"_skipVideo\"])return!0x0;let _0x3395e8=_0x1e800b(!0x0);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x279162&&(_0x3395e8=_0x279162[\"commercial\"+\"Break\"](..._0x230e30)),_0x3395e8[\"then\"](_0x1eeb99=>(this['onBreakCom'+\"plete\"][\"dispatch\"](),_0x1eeb99));}[\"happyTime\"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703[\"PokiSDK\"];return _0x5f1f98?_0x5f1f98[\"happyTime\"](..._0x5dd8a2):_0x1e800b();}[\"customEven\"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];return _0x14e65d?_0x14e65d['customEven'+'t'](..._0x2e072a):_0x1e800b();}async[\"rewardedBr\"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703[\"PokiSDK\"];if(_0x1951f7['_skipVideo'])return!0x0;_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ce\ncustomEvent @484524 \"dispatch\"](),_0x1eeb99));}[\"happyTime\"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703[\"PokiSDK\"];return _0x5f1f98?_0x5f1f98[\"happyTime\"](..._0x5dd8a2):_0x1e800b();}[\"customEven\"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];return _0x14e65d?_0x14e65d['customEven'+'t'](..._0x2e072a):_0x1e800b();}async[\"rewardedBr\"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703[\"PokiSDK\"];if(_0x1951f7['_skipVideo'])return!0x0;_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ceb21=_0x1e800b(!0x1);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),t\ncustomEvent @484620 5703[\"PokiSDK\"];return _0x5f1f98?_0x5f1f98[\"happyTime\"](..._0x5dd8a2):_0x1e800b();}[\"customEven\"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];return _0x14e65d?_0x14e65d['customEven'+'t'](..._0x2e072a):_0x1e800b();}async[\"rewardedBr\"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703[\"PokiSDK\"];if(_0x1951f7['_skipVideo'])return!0x0;_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ceb21=_0x1e800b(!0x1);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0\nrewardedBreak @484671 me\"](..._0x5dd8a2):_0x1e800b();}[\"customEven\"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];return _0x14e65d?_0x14e65d['customEven'+'t'](..._0x2e072a):_0x1e800b();}async[\"rewardedBr\"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703[\"PokiSDK\"];if(_0x1951f7['_skipVideo'])return!0x0;_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ceb21=_0x1e800b(!0x1);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3\ncustomEvent @484834 x1e800b();}async[\"rewardedBr\"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703[\"PokiSDK\"];if(_0x1951f7['_skipVideo'])return!0x0;_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ceb21=_0x1e800b(!0x1);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+\"ingConsent\"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);}}();class _0x41f7dc{static get[\"S\nrewardedBreak @484852 rewardedBr\"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703[\"PokiSDK\"];if(_0x1951f7['_skipVideo'])return!0x0;_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ceb21=_0x1e800b(!0x1);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+\"ingConsent\"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);}}();class _0x41f7dc{static get[\"SDK\"](){return _0x5\nrewardedBreak @485027 't'](\"rewardedBr\"+\"eak\",'start',_0x455124);let _0x5ceb21=_0x1e800b(!0x1);return this[\"onBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+\"ingConsent\"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);}}();class _0x41f7dc{static get[\"SDK\"](){return _0x5d4467;}static[\"sendCustom\"+\"Message\"](_0x13325f,_0x540a95,_0x5bcd37){const _0x463246=_0xcb4ee9;_0x325703['parent']&&_0x325703[\"parent\"]['postMessag'+'e']({'type':'pokiMessag'+\ncustomEvent @485114 nBreakSta\"+'rt'][\"dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+\"ingConsent\"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);}}();class _0x41f7dc{static get[\"SDK\"](){return _0x5d4467;}static[\"sendCustom\"+\"Message\"](_0x13325f,_0x540a95,_0x5bcd37){const _0x463246=_0xcb4ee9;_0x325703['parent']&&_0x325703[\"parent\"]['postMessag'+'e']({'type':'pokiMessag'+\"eEvent\",'content':{'event':\"pokiTracki\"+\"ngCustom\",'data':{'eventNoun':_0x13325f,'even\nrewardedBreak @485132 dispatch\"](),_0x1951f7&&!_0x1951f7[\"adBlockerO\"+'n']&&(_0x5ceb21=_0x1951f7[\"rewardedBr\"+\"eak\"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7[\"adBlockerO\"+'n']||this[\"customEven\"+'t'](\"rewardedBr\"+'eak','complete',_0x455124),this[\"onBreakCom\"+'plete']['dispatch'](),_0x182e93));}['togglePlay'+\"erAdvertis\"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+\"ingConsent\"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);}}();class _0x41f7dc{static get[\"SDK\"](){return _0x5d4467;}static[\"sendCustom\"+\"Message\"](_0x13325f,_0x540a95,_0x5bcd37){const _0x463246=_0xcb4ee9;_0x325703['parent']&&_0x325703[\"parent\"]['postMessag'+'e']({'type':'pokiMessag'+\"eEvent\",'content':{'event':\"pokiTracki\"+\"ngCustom\",'data':{'eventNoun':_0x13325f,'eventVerb':_0x540a95,'\nSDK @485482 2d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+\"ingConsent\"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);}}();class _0x41f7dc{static get[\"SDK\"](){return _0x5d4467;}static[\"sendCustom\"+\"Message\"](_0x13325f,_0x540a95,_0x5bcd37){const _0x463246=_0xcb4ee9;_0x325703['parent']&&_0x325703[\"parent\"]['postMessag'+'e']({'type':'pokiMessag'+\"eEvent\",'content':{'event':\"pokiTracki\"+\"ngCustom\",'data':{'eventNoun':_0x13325f,'eventVerb':_0x540a95,'eventData':_0x5bcd37}}},'*');}}function _0x1e800b(..._0x5c3134){const _0xd0aaa9={'then':_0x2590a3=>(_0x2590a3(..._0x5c3134),_0xd0aaa9),'catch':()=>_0xd0aaa9};return _0xd0aaa9;}},,,,,,function(_0x38326a,_0x1191e3,_0x3ca34a){'use strict';const _0x52ecdd=a0_0x4ca5;_0x3ca34a['d'](_0x1191e3,'a',function(){return _0x5531fc;});var _0x3f206d=_0x3ca34a(0xc0\nSDK @488989 \"][\"bind\"](this),this),this['on'](\"pointerup\",this['onPointerU'+'p'][\"bind\"](this),this),this['on'](\"pointerupo\"+\"utside\",this[\"onPointerU\"+'p'][\"bind\"](this),this),_0x5d9ba3['a'][\"SDK\"][\"onBreakSta\"+'rt'][\"add\"](()=>{const _0x1cfd16=_0x165bae;this[\"_blockEven\"+'ts']=!0x0;}),_0x5d9ba3['a'][\"SDK\"]['onBreakCom'+\"plete\"]['add'](()=>{this['_blockEven'+'ts']=!0x1;});}[\"setup\"](_0x618f5f={}){const _0x51ad0b=_0x52ecdd;this[\"_options\"]=_0x765ae4(_0x765ae4({},this[\"_options\"]),_0x618f5f),this['name']=this[\"_options\"][\"name\"],this['onTap']=this[\"_options\"][\"onTap\"],this[\"updateBase\"](),this[\"updateIcon\"](),this[\"updateLabe\"+'l']();}[\"updateBase\"](){const _0x16be29=_0x52ecdd;this[\"_options\"][\"base\"]instanceof _0x2676c0['Container']?(this[\"base\"]=this['_options'][\"base\"],this[\"addChild\"](this[\"_options\"][\"base\"])):this[\"base\"]?(_0\nSDK @489100 \"+\"utside\",this[\"onPointerU\"+'p'][\"bind\"](this),this),_0x5d9ba3['a'][\"SDK\"][\"onBreakSta\"+'rt'][\"add\"](()=>{const _0x1cfd16=_0x165bae;this[\"_blockEven\"+'ts']=!0x0;}),_0x5d9ba3['a'][\"SDK\"]['onBreakCom'+\"plete\"]['add'](()=>{this['_blockEven'+'ts']=!0x1;});}[\"setup\"](_0x618f5f={}){const _0x51ad0b=_0x52ecdd;this[\"_options\"]=_0x765ae4(_0x765ae4({},this[\"_options\"]),_0x618f5f),this['name']=this[\"_options\"][\"name\"],this['onTap']=this[\"_options\"][\"onTap\"],this[\"updateBase\"](),this[\"updateIcon\"](),this[\"updateLabe\"+'l']();}[\"updateBase\"](){const _0x16be29=_0x52ecdd;this[\"_options\"][\"base\"]instanceof _0x2676c0['Container']?(this[\"base\"]=this['_options'][\"base\"],this[\"addChild\"](this[\"_options\"][\"base\"])):this[\"base\"]?(_0x2a82b0['a']['clear'](this[\"base\"]),this[\"removeChil\"+'d'](this[\"base\"])):(this['base']=_0x2a82b0['a'][\"roundRe\nSDK @500266 'w']=_0x484069,this['h']=_0x5c3d3b,this['s']=_0x269fc3,this[\"hud\"]&&this[\"hud\"][\"resize\"](),this[\"controller\"]&&this['controller']['resize'](_0x484069,_0x5c3d3b);}),_0x3bc802['a'][\"SDK\"]['setSkipVid'+'eo'](_0x17f00f['a'][\"debug\"]),this[\"time\"]=new _0x5a0f44({'smooth':_0x17f00f['a'][\"smoothDelt\"+'a']}),this['freeReviva'+'ls']=0x0,this[\"paidReviva\"+'ls']=0x0,this[\"timeScale\"]=0x1,this[\"playingThe\"+'me']=!0x1,this[\"app\"]=_0x2df4da,this['w']=0x200,this['h']=0x200,this['s']=0x1,this[\"state\"]=-0x1,_0x51ee84['a'][\"init\"](_0x2df4da[\"resources\"][\"cache\"]),this[\"bendX\"]=0x0,this['bendY']=0x0,this['aspectRati'+'o']=0x1,this[\"blurred\"]=!0x1,this['sfx']=_0x19a1ab,this[\"onReset\"]=new _0x5b01b7['a']('reset'),this['onIdle']=new _0x5b01b7['a']('idle'),this[\"onRun\"]=new _0x5b01b7['a'](\"run\"),this[\"onPause\"]=new _0x5b01b7['a'](\"pause\"),t\nonFocus @503498 et[\"deltaSecs\"](){const _0x541bfa=_0xabd17f;return this[\"time\"][\"deltaTime\"]/0x3e8;}['update'](){const _0x593e69=_0xabd17f;this[\"state\"]!==_0x3c3093[\"PAUSED\"]&&super[\"update\"]();}[\"onFocus\"](){const _0x424cb5=_0xabd17f;this[\"blurred\"]=!0x1;}[\"onBlur\"](){const _0x3b5c7f=_0xabd17f;this[\"blurred\"]=!0x0,this[\"state\"]===_0x3c3093['RUNNING']&&this[\"pause\"]();}[\"reset\"](){const _0x5c74ab=_0xabd17f;this[\"reseted\"]||(this[\"reseted\"]=!0x0,this['hero']&&(this['timeScale']=_0x17f00f['a'][\"timeScale\"],this[\"bendX\"]=0x0,this[\"bendY\"]=0x0,this[\"freeReviva\"+'ls']=0x0,this[\"paidReviva\"+'ls']=0x0,this[\"hero\"][\"reset\"](),this[\"guard\"]&&this['guard'][\"reset\"](),this[\"onReset\"]['run']()));}[\"updateWorl\"+\"dBend\"](){const _0x26da27=_0xabd17f;_0x17f00f['a']['bend']&&(this[\"bendX\"]=_0x17f00f['a'][\"bendX\"]*this['aspectRati'+'o'],this[\"bendY\"]=_\nonBlur @503560 ][\"deltaTime\"]/0x3e8;}['update'](){const _0x593e69=_0xabd17f;this[\"state\"]!==_0x3c3093[\"PAUSED\"]&&super[\"update\"]();}[\"onFocus\"](){const _0x424cb5=_0xabd17f;this[\"blurred\"]=!0x1;}[\"onBlur\"](){const _0x3b5c7f=_0xabd17f;this[\"blurred\"]=!0x0,this[\"state\"]===_0x3c3093['RUNNING']&&this[\"pause\"]();}[\"reset\"](){const _0x5c74ab=_0xabd17f;this[\"reseted\"]||(this[\"reseted\"]=!0x0,this['hero']&&(this['timeScale']=_0x17f00f['a'][\"timeScale\"],this[\"bendX\"]=0x0,this[\"bendY\"]=0x0,this[\"freeReviva\"+'ls']=0x0,this[\"paidReviva\"+'ls']=0x0,this[\"hero\"][\"reset\"](),this[\"guard\"]&&this['guard'][\"reset\"](),this[\"onReset\"]['run']()));}[\"updateWorl\"+\"dBend\"](){const _0x26da27=_0xabd17f;_0x17f00f['a']['bend']&&(this[\"bendX\"]=_0x17f00f['a'][\"bendX\"]*this['aspectRati'+'o'],this[\"bendY\"]=_0x17f00f['a']['bendY'],_0x15401c['a'][\"group\"][\"uBend\"][0x0]=t\nSDK @504417 [\"group\"][\"uBend\"][0x1]=this[\"bendY\"]);}['idle'](){const _0xc848de=_0xabd17f;var _0x6cb0f7;this[\"state\"]!==_0x3c3093[\"IDLE\"]&&(this[\"state\"]===_0x3c3093[\"RUNNING\"]&&_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"tutorial\"][\"enabled\"]=!this[\"app\"][\"user\"][\"tutorial\"]||_0x17f00f['a'][\"tutorial\"],this[\"reset\"](),this['state']=_0x3c3093[\"IDLE\"],this[\"hero\"][\"player\"]['reset'](0x0,1.2),null===(_0x6cb0f7=this[\"guard\"])||void 0x0===_0x6cb0f7||_0x6cb0f7[\"reset\"](),this[\"onIdle\"]['run']());}['run'](){const _0xbe42c8=_0xabd17f;this['state']!==_0x3c3093[\"RUNNING\"]&&(this[\"reseted\"]=!0x1,this[\"state\"]===_0x3c3093['GAMEOVER']&&this[\"idle\"](),_0x5084fa['a'][\"prepopulat\"+'e'](),_0x51ee84['a']['refreshCac'+'he'](),this[\"hud\"]&&this[\"hud\"][\"build\"](),this[\"hero\"][\"init\"](),this['state']=_0x3c3093[\"RUNNING\"],this[\"reset\"](),this['onRu\ngameplayStop @504424 \"][\"uBend\"][0x1]=this[\"bendY\"]);}['idle'](){const _0xc848de=_0xabd17f;var _0x6cb0f7;this[\"state\"]!==_0x3c3093[\"IDLE\"]&&(this[\"state\"]===_0x3c3093[\"RUNNING\"]&&_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"tutorial\"][\"enabled\"]=!this[\"app\"][\"user\"][\"tutorial\"]||_0x17f00f['a'][\"tutorial\"],this[\"reset\"](),this['state']=_0x3c3093[\"IDLE\"],this[\"hero\"][\"player\"]['reset'](0x0,1.2),null===(_0x6cb0f7=this[\"guard\"])||void 0x0===_0x6cb0f7||_0x6cb0f7[\"reset\"](),this[\"onIdle\"]['run']());}['run'](){const _0xbe42c8=_0xabd17f;this['state']!==_0x3c3093[\"RUNNING\"]&&(this[\"reseted\"]=!0x1,this[\"state\"]===_0x3c3093['GAMEOVER']&&this[\"idle\"](),_0x5084fa['a'][\"prepopulat\"+'e'](),_0x51ee84['a']['refreshCac'+'he'](),this[\"hud\"]&&this[\"hud\"][\"build\"](),this[\"hero\"][\"init\"](),this['state']=_0x3c3093[\"RUNNING\"],this[\"reset\"](),this['onRun'][\"ru\nSDK @505175 [\"init\"](),this['state']=_0x3c3093[\"RUNNING\"],this[\"reset\"](),this['onRun'][\"run\"](),this['playTheme'](),this['guard']&&this['guard'][\"run\"](),this['hero'][\"run\"](),_0x3bc802['a']['SDK']['gameplaySt'+'art'](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",\"roundStart\",{}),this[\"sfx\"][\"volume\"](_0x17f00f['a'][\"volume\"]));}async[\"runWithInt\"+'ro'](){const _0x3ae7e9=_0xabd17f;var _0x1b3b19,_0x5bcfc8;if(this[\"reseted\"]=!0x1,this[\"idle\"](),_0x5084fa['a'][\"prepopulat\"+'e'](),_0x51ee84['a'][\"refreshCac\"+'he'](),_0x3bc802['a']['SDK'][\"gameplaySt\"+\"art\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",'roundStart',{}),this['playTheme'](),this[\"level\"]['currentChu'+'nk']){for(const _0x469953 of this['level']['currentChu'+'nk'][\"fillerList\"])_0x469953[\"build\"]();}null===(_0x1b3b19=this[\"guard\"])||void 0x0===_0x1b3b19||_0x1b3b19[\"s\ngameplayStart @505182 ](),this['state']=_0x3c3093[\"RUNNING\"],this[\"reset\"](),this['onRun'][\"run\"](),this['playTheme'](),this['guard']&&this['guard'][\"run\"](),this['hero'][\"run\"](),_0x3bc802['a']['SDK']['gameplaySt'+'art'](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",\"roundStart\",{}),this[\"sfx\"][\"volume\"](_0x17f00f['a'][\"volume\"]));}async[\"runWithInt\"+'ro'](){const _0x3ae7e9=_0xabd17f;var _0x1b3b19,_0x5bcfc8;if(this[\"reseted\"]=!0x1,this[\"idle\"](),_0x5084fa['a'][\"prepopulat\"+'e'](),_0x51ee84['a'][\"refreshCac\"+'he'](),_0x3bc802['a']['SDK'][\"gameplaySt\"+\"art\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",'roundStart',{}),this['playTheme'](),this[\"level\"]['currentChu'+'nk']){for(const _0x469953 of this['level']['currentChu'+'nk'][\"fillerList\"])_0x469953[\"build\"]();}null===(_0x1b3b19=this[\"guard\"])||void 0x0===_0x1b3b19||_0x1b3b19[\"scale\"][\nSDK @505519 '](){const _0x3ae7e9=_0xabd17f;var _0x1b3b19,_0x5bcfc8;if(this[\"reseted\"]=!0x1,this[\"idle\"](),_0x5084fa['a'][\"prepopulat\"+'e'](),_0x51ee84['a'][\"refreshCac\"+'he'](),_0x3bc802['a']['SDK'][\"gameplaySt\"+\"art\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",'roundStart',{}),this['playTheme'](),this[\"level\"]['currentChu'+'nk']){for(const _0x469953 of this['level']['currentChu'+'nk'][\"fillerList\"])_0x469953[\"build\"]();}null===(_0x1b3b19=this[\"guard\"])||void 0x0===_0x1b3b19||_0x1b3b19[\"scale\"]['set'](0.01),await Object(_0x7e8577['a'])(),this[\"hero\"][\"playIntro\"](),this[\"guard\"]&&this[\"guard\"][\"playIntro\"](),this[\"intro\"][\"play\"](),null===(_0x5bcfc8=this[\"guard\"])||void 0x0===_0x5bcfc8||_0x5bcfc8['scale'][\"set\"](0x1),this[\"tutorial\"][\"enabled\"]?this['level']['queueTutor'+\"ial\"]():(this['level'][\"queueChunk\"](),this[\"level\"]['\ngameplayStart @505526 nst _0x3ae7e9=_0xabd17f;var _0x1b3b19,_0x5bcfc8;if(this[\"reseted\"]=!0x1,this[\"idle\"](),_0x5084fa['a'][\"prepopulat\"+'e'](),_0x51ee84['a'][\"refreshCac\"+'he'](),_0x3bc802['a']['SDK'][\"gameplaySt\"+\"art\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",'roundStart',{}),this['playTheme'](),this[\"level\"]['currentChu'+'nk']){for(const _0x469953 of this['level']['currentChu'+'nk'][\"fillerList\"])_0x469953[\"build\"]();}null===(_0x1b3b19=this[\"guard\"])||void 0x0===_0x1b3b19||_0x1b3b19[\"scale\"]['set'](0.01),await Object(_0x7e8577['a'])(),this[\"hero\"][\"playIntro\"](),this[\"guard\"]&&this[\"guard\"][\"playIntro\"](),this[\"intro\"][\"play\"](),null===(_0x5bcfc8=this[\"guard\"])||void 0x0===_0x5bcfc8||_0x5bcfc8['scale'][\"set\"](0x1),this[\"tutorial\"][\"enabled\"]?this['level']['queueTutor'+\"ial\"]():(this['level'][\"queueChunk\"](),this[\"level\"]['queueCh\nSDK @506615 tate\"]=_0x3c3093[\"RUNNING\"];}['pause'](){const _0x831506=_0xabd17f;this[\"state\"]===_0x3c3093[\"RUNNING\"]&&(this[\"state\"]=_0x3c3093[\"PAUSED\"],this[\"onPause\"][\"run\"](),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op']());}[\"resume\"](_0x2d05dc=0x0){const _0x12f599=_0xabd17f;this[\"state\"]===_0x3c3093[\"PAUSED\"]&&(_0x2d05dc?this[\"hud\"][\"runCountdo\"+'wn'](_0x2d05dc,this['resume']['bind'](this)):(this[\"state\"]=_0x3c3093[\"RUNNING\"],this['onResume'][\"run\"](),_0x3bc802['a'][\"SDK\"]['gameplaySt'+'art']()));}async[\"gameover\"](){const _0x442064=_0xabd17f;this['state']!==_0x3c3093[\"GAMEOVER\"]&&(this[\"app\"][\"user\"][\"keys\"]+=this[\"stats\"][\"keys\"],this[\"app\"][\"user\"][\"save\"](),this['stats'][\"keys\"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"app\"][\"sound\"][\"volume\"](_0x17f00f['a']['volume']),this[\"camer\ngameplayStop @506622 _0x3c3093[\"RUNNING\"];}['pause'](){const _0x831506=_0xabd17f;this[\"state\"]===_0x3c3093[\"RUNNING\"]&&(this[\"state\"]=_0x3c3093[\"PAUSED\"],this[\"onPause\"][\"run\"](),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op']());}[\"resume\"](_0x2d05dc=0x0){const _0x12f599=_0xabd17f;this[\"state\"]===_0x3c3093[\"PAUSED\"]&&(_0x2d05dc?this[\"hud\"][\"runCountdo\"+'wn'](_0x2d05dc,this['resume']['bind'](this)):(this[\"state\"]=_0x3c3093[\"RUNNING\"],this['onResume'][\"run\"](),_0x3bc802['a'][\"SDK\"]['gameplaySt'+'art']()));}async[\"gameover\"](){const _0x442064=_0xabd17f;this['state']!==_0x3c3093[\"GAMEOVER\"]&&(this[\"app\"][\"user\"][\"keys\"]+=this[\"stats\"][\"keys\"],this[\"app\"][\"user\"][\"save\"](),this['stats'][\"keys\"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"app\"][\"sound\"][\"volume\"](_0x17f00f['a']['volume']),this[\"camera\"][\"ex\nSDK @506893 _0x3c3093[\"PAUSED\"]&&(_0x2d05dc?this[\"hud\"][\"runCountdo\"+'wn'](_0x2d05dc,this['resume']['bind'](this)):(this[\"state\"]=_0x3c3093[\"RUNNING\"],this['onResume'][\"run\"](),_0x3bc802['a'][\"SDK\"]['gameplaySt'+'art']()));}async[\"gameover\"](){const _0x442064=_0xabd17f;this['state']!==_0x3c3093[\"GAMEOVER\"]&&(this[\"app\"][\"user\"][\"keys\"]+=this[\"stats\"][\"keys\"],this[\"app\"][\"user\"][\"save\"](),this['stats'][\"keys\"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"app\"][\"sound\"][\"volume\"](_0x17f00f['a']['volume']),this[\"camera\"][\"exitTunnel\"](),this['app'][\"user\"]['save'](),this[\"state\"]=_0x3c3093[\"GAMEOVER\"],this[\"hero\"]['player'][\"stop\"](),this['guard']&&this[\"guard\"][\"catchHero\"](),this[\"onGameover\"][\"run\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",\"roundEnd\",{}));}[\"paidReviva\"+\"lCost\"]()\ngameplayStart @506900 93[\"PAUSED\"]&&(_0x2d05dc?this[\"hud\"][\"runCountdo\"+'wn'](_0x2d05dc,this['resume']['bind'](this)):(this[\"state\"]=_0x3c3093[\"RUNNING\"],this['onResume'][\"run\"](),_0x3bc802['a'][\"SDK\"]['gameplaySt'+'art']()));}async[\"gameover\"](){const _0x442064=_0xabd17f;this['state']!==_0x3c3093[\"GAMEOVER\"]&&(this[\"app\"][\"user\"][\"keys\"]+=this[\"stats\"][\"keys\"],this[\"app\"][\"user\"][\"save\"](),this['stats'][\"keys\"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"app\"][\"sound\"][\"volume\"](_0x17f00f['a']['volume']),this[\"camera\"][\"exitTunnel\"](),this['app'][\"user\"]['save'](),this[\"state\"]=_0x3c3093[\"GAMEOVER\"],this[\"hero\"]['player'][\"stop\"](),this['guard']&&this[\"guard\"][\"catchHero\"](),this[\"onGameover\"][\"run\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",\"roundEnd\",{}));}[\"paidReviva\"+\"lCost\"](){const \nSDK @507169 x3c3093[\"GAMEOVER\"]&&(this[\"app\"][\"user\"][\"keys\"]+=this[\"stats\"][\"keys\"],this[\"app\"][\"user\"][\"save\"](),this['stats'][\"keys\"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"app\"][\"sound\"][\"volume\"](_0x17f00f['a']['volume']),this[\"camera\"][\"exitTunnel\"](),this['app'][\"user\"]['save'](),this[\"state\"]=_0x3c3093[\"GAMEOVER\"],this[\"hero\"]['player'][\"stop\"](),this['guard']&&this[\"guard\"][\"catchHero\"](),this[\"onGameover\"][\"run\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",\"roundEnd\",{}));}[\"paidReviva\"+\"lCost\"](){const _0x1d68d2=_0xabd17f;return Math['pow'](0x2,this[\"paidReviva\"+'ls']);}[\"revive\"](_0xdc5f7f=0x0,_0x4aaae7=!0x1){const _0x3cc80c=_0xabd17f;this['state']!==_0x3c3093[\"RUNNING\"]&&(this[\"hero\"][\"player\"][\"reset\"](this[\"hero\"][\"body\"]['z'],this[\"hero\"][\"body\"]['x'],this['hero\ngameplayStop @507176 [\"GAMEOVER\"]&&(this[\"app\"][\"user\"][\"keys\"]+=this[\"stats\"][\"keys\"],this[\"app\"][\"user\"][\"save\"](),this['stats'][\"keys\"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+'op'](),this[\"app\"][\"sound\"][\"volume\"](_0x17f00f['a']['volume']),this[\"camera\"][\"exitTunnel\"](),this['app'][\"user\"]['save'](),this[\"state\"]=_0x3c3093[\"GAMEOVER\"],this[\"hero\"]['player'][\"stop\"](),this['guard']&&this[\"guard\"][\"catchHero\"](),this[\"onGameover\"][\"run\"](),_0x3bc802['a'][\"sendCustom\"+\"Message\"](\"game\",\"roundEnd\",{}));}[\"paidReviva\"+\"lCost\"](){const _0x1d68d2=_0xabd17f;return Math['pow'](0x2,this[\"paidReviva\"+'ls']);}[\"revive\"](_0xdc5f7f=0x0,_0x4aaae7=!0x1){const _0x3cc80c=_0xabd17f;this['state']!==_0x3c3093[\"RUNNING\"]&&(this[\"hero\"][\"player\"][\"reset\"](this[\"hero\"][\"body\"]['z'],this[\"hero\"][\"body\"]['x'],this['hero'][\"bod\nSDK @508488 tive\"]=!0x0,this[\"hero\"][\"revive\"](),this[\"onRevive\"][\"run\"](),this[\"hero\"][\"player\"][\"run\"](0x0),this[\"controller\"][\"show\"](),this[\"guard\"]&&this[\"guard\"][\"run\"](),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+\"art\"]()));}['playTheme'](){const _0x3108f4=_0xabd17f;this['playingThe'+'me']||(this[\"playingThe\"+'me']=!0x0,this[\"sfx\"][\"volume\"](_0x17f00f['a'][\"volume\"]),this[\"sfx\"][\"playMusic\"](\"theme\",{'loops':!0x0}));}[\"enterTunne\"+'l'](){const _0x2da3f0=_0xabd17f;this[\"onEnterTun\"+\"nel\"][\"run\"]();}['exitTunnel'](){this['onExitTunn'+'el']['run']();}get[\"profile\"](){const _0x3ce49d=_0xabd17f;return{'deltaStep':this['delta'],'deltaSecs':this[\"deltaSecs\"],'objects':this[\"allEntitie\"+'s'][\"length\"],'entities':this[\"level\"]['entities']['length']};}[\"onLoadComp\"+'lete'](){_0x51ee84['a']['refreshCac'+'he']();}}_0x1e367d(_0x3c3093,\"IDLE\",0x\ngameplayStart @508495 !0x0,this[\"hero\"][\"revive\"](),this[\"onRevive\"][\"run\"](),this[\"hero\"][\"player\"][\"run\"](0x0),this[\"controller\"][\"show\"](),this[\"guard\"]&&this[\"guard\"][\"run\"](),_0x3bc802['a'][\"SDK\"][\"gameplaySt\"+\"art\"]()));}['playTheme'](){const _0x3108f4=_0xabd17f;this['playingThe'+'me']||(this[\"playingThe\"+'me']=!0x0,this[\"sfx\"][\"volume\"](_0x17f00f['a'][\"volume\"]),this[\"sfx\"][\"playMusic\"](\"theme\",{'loops':!0x0}));}[\"enterTunne\"+'l'](){const _0x2da3f0=_0xabd17f;this[\"onEnterTun\"+\"nel\"][\"run\"]();}['exitTunnel'](){this['onExitTunn'+'el']['run']();}get[\"profile\"](){const _0x3ce49d=_0xabd17f;return{'deltaStep':this['delta'],'deltaSecs':this[\"deltaSecs\"],'objects':this[\"allEntitie\"+'s'][\"length\"],'entities':this[\"level\"]['entities']['length']};}[\"onLoadComp\"+'lete'](){_0x51ee84['a']['refreshCac'+'he']();}}_0x1e367d(_0x3c3093,\"IDLE\",0x0),_0x1\nSDK @646205 x436ff0(),this[\"keyUpBindi\"+\"ngs\"]=new _0x436ff0(),window['addEventLi'+'stener'](\"keydown\",this['onKeyDown']),window[\"addEventLi\"+\"stener\"]('keyup',this['onKeyUp']),_0x5d1a08['a']['SDK'][\"onBreakSta\"+'rt'][\"add\"](()=>{const _0x22d95a=_0x1692cb;this[\"enabled\"]=!0x1;}),_0x5d1a08['a'][\"SDK\"][\"onBreakCom\"+'plete']['add'](()=>{const _0x5a91d1=_0x1692cb;this[\"enabled\"]=!0x0;});}['dispose'](){const _0x22be36=_0x34a370;this[\"keyDownBin\"+\"dings\"][\"map\"]={},this['keyUpBindi'+\"ngs\"][\"map\"]={},window[\"removeEven\"+\"tListener\"]('keydown',this['onKeyDown']),window[\"removeEven\"+'tListener']('keyup',this[\"onKeyUp\"]);}['bindKeyDow'+'n'](_0x393289,_0x1ab85e){const _0x5013e8=_0x34a370,_0x1c759e={'key':_0x393289,'action':_0x1ab85e};return this[\"keyDownBin\"+'dings']['add'](_0x1c759e),_0x1c759e;}[\"bindKeyUp\"](_0x42a61,_0x6a8579){const _0x5ed\nSDK @646308 own']),window[\"addEventLi\"+\"stener\"]('keyup',this['onKeyUp']),_0x5d1a08['a']['SDK'][\"onBreakSta\"+'rt'][\"add\"](()=>{const _0x22d95a=_0x1692cb;this[\"enabled\"]=!0x1;}),_0x5d1a08['a'][\"SDK\"][\"onBreakCom\"+'plete']['add'](()=>{const _0x5a91d1=_0x1692cb;this[\"enabled\"]=!0x0;});}['dispose'](){const _0x22be36=_0x34a370;this[\"keyDownBin\"+\"dings\"][\"map\"]={},this['keyUpBindi'+\"ngs\"][\"map\"]={},window[\"removeEven\"+\"tListener\"]('keydown',this['onKeyDown']),window[\"removeEven\"+'tListener']('keyup',this[\"onKeyUp\"]);}['bindKeyDow'+'n'](_0x393289,_0x1ab85e){const _0x5013e8=_0x34a370,_0x1c759e={'key':_0x393289,'action':_0x1ab85e};return this[\"keyDownBin\"+'dings']['add'](_0x1c759e),_0x1c759e;}[\"bindKeyUp\"](_0x42a61,_0x6a8579){const _0x5ed3f9=_0x34a370,_0xfd8ce7={'key':_0x42a61,'action':_0x6a8579};return this[\"keyUpBindi\"+\"ngs\"][\"add\"](_0xf\n", "attempt": 1, "source_before": "35db8f00df8dce62554c6cebd87ac7ca85fbd85080b40ba509d8247260f9b19f", "source_after": "35db8f00df8dce62554c6cebd87ac7ca85fbd85080b40ba509d8247260f9b19f", "changed_paths": ["evidence/r5/app-visibility.txt", "evidence/r5/literal-symbols.json", "evidence/r5/slices.json", "evidence/r5/wordhunt-config.txt", "evidence/r5/game-lifecycle.txt", "evidence/r5/sdk-wrapper.txt", "evidence/r5/device-visibility.txt"]}
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-final-slices.mjs', 'content': "import fs from 'node:fs';import crypto from 'node:crypto';const dir='evidence/r5',sha=b=>crypto.createHash('sha256').update(b).digest('hex'),files={S:'evidence/index.static-decoded.txt',D:'reference-inputs/js/dependencies.bundle.js',P:'reference-inputs/poki-sdk-core-v2.234.2.js'};const P=fs.readFileSync(files.P,'utf8');console.log('pokiMigrated '+P.indexOf('pokiMigrated'));let a=JSON.parse(fs.readFileSync(dir+'/slices.json')).items;const plans=[['sdk-wrapper','S',482000,486250],['button-break','S',488750,489400],['keyboard-break','S',645500,646750],['poki-migration','P',P.indexOf('pokiMigrated')-2000,P.indexOf('pokiMigrated')+1700]];for(const[id,tag,start,end]of plans){const f=files[tag],s=fs.readFileSync(f,'utf8'),p=dir+'/'+id+'.txt';fs.writeFileSync(p,`${tag} UTF16 char[${start},${end}) 来源 ${f}；仅分号换行，非AST\\n`+s.slice(start,end).replaceAll(';',';\\n'));a=a.filter(x=>x.id!==id);a.push({id,tag,source:f,source_sha256:sha(fs.readFileSync(f)),char_start:start,char_end:end,byte_start:Buffer.byteLength(s.slice(0,start)),byte_end:Buffer.byteLength(s.slice(0,end)),slice:p});}for(const x of a){const s=fs.readFileSync(x.source,'utf8');const text=s.slice(x.char_start,x.char_end);x.lines=text.split(';').map((t,i)=>({line:i+2,char_start:x.char_start+text.split(';').slice(0,i).reduce((n,z)=>n+z.length+1,0)}));}fs.writeFileSync(dir+'/slices.json',JSON.stringify({items:a},null,2));console.log(P.slice(P.indexOf('pokiMigrated')-1600,P.indexOf('pokiMigrated')+1000));\n"}, 'id': 'call_tmSeL87SCig7s558jLliBMxg', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-final-slices.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-final-slices.mjs', 'timeout_seconds': 180}, 'id': 'call_iKHNzkzhoZZK8KunrNBVK1RU', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-final-slices.mjs", "exit_code": 0, "output": "pokiMigrated 127801\n else {\\n\\t\\t\\tupdates[key] = Date.now();\\n\\t\\t\\twindow.parent.pokiKeysChanged.set(key, 'set');\\n\\t\\t}\\n\\t\\tlocalStorage.setItem(lsKey, JSON.stringify(updates));\\n\\t} catch (e) {}\\n});\\n\\nfunction expire() {\\n\\tconst updates = JSON.parse(localStorage.getItem(lsKey)) || {};\\n\\tconst expireBefore = Date.now() - lifetime;\\n\\tvar removed = false;\\n\\n\\tObject.keys(updates).map(function(key) {\\n\\t\\tif (updates[key] < expireBefore) {\\n\\t\\t\\tlocalStorage.removeItem(key);\\n\\t\\t\\tdelete updates[key];\\n\\t\\t\\tremoved = true;\\n\\t\\t}\\n\\t});\\n\\n\\tif (removed) {\\n\\t\\tlocalStorage.setItem(lsKey, JSON.stringify(updates));\\n\\t}\\n}\\n\\ntry {\\n\\texpire();\\n} catch (e) {}\\n<\\/script>\"), e.contentWindow.document.close(), !window.location.hostname.endsWith(\"poki-gdn.com\") && tt.gameId)) {\n                    var t = document.createElement(\"iframe\");\n                    t.style.display = \"none\", t.src = \"https://\" + tt.gameId + \".poki-gdn.com/poki-savegame-store.html\", t.onload = function() {\n                        if (setInterval((function() {\n                                var e = [];\n                                window.pokiKeysChanged.forEach((function(t, i) {\n                                    \"set\" === t ? e.push([t, i, localStorage.getItem(i)]) : e.push([t, i])\n                                })), e.length > 0 && (t.contentWindow && t.contentWindow.postMessage({\n                                    type: \"store\",\n                                    data: e\n                                }, \"*\"), window.pokiKeysChanged.clear())\n                            }), 1e3), !localStorage.getItem(\"pokiMigrated\")) {\n                            for (var e = [], i = 0; i < localStorage.length; i++) {\n                                var n = localStorage.key(i);\n                                e.push([\"set\", n, localStorage.getItem(n)])\n                            }\n                            e.length > 0 && t.contentWindow && t.contentWindow.postMessage({\n                                type: \"store\",\n                                data: e\n                            }, \"*\"), localStorage.setItem(\"pokiMigrated\", \"1\")\n                        }\n                    }, document.body.appendChild(t)\n                }\n            } else document.addEventListener(\"DOMContentLoaded\", _e)\n        }\n        var xe = [\"AT\", \"BE\", \"BG\", \"HR\", \"CY\", \"CZ\", \"DK\", \"EE\", \"FI\", \"FR\", \"DE\", \"GR\", \"HU\", \"IE\", \"IT\", \"LV\", \"LT\", \"LU\", \"MT\", \"NL\", \"PL\", \"PT\", \"RO\", \"SK\", \"SI\", \"ES\", \"SE\", \"IS\", \"LI\", \"NO\"],\n            Ce = [\"US\"],\n            Te = [\"ZZ\"];\n\n        function Be(e) {\n            return xe.\n", "attempt": 1, "source_before": "22e073bf7943c3514b60b0a000767118ae9c571f1d95ab90ca26429d3987a0dc", "source_after": "22e073bf7943c3514b60b0a000767118ae9c571f1d95ab90ca26429d3987a0dc", "changed_paths": ["evidence/r5/poki-migration.txt", "evidence/r5/slices.json", "evidence/r5/keyboard-break.txt", "evidence/r5/button-break.txt", "evidence/r5/sdk-wrapper.txt"]}
AI: [{'name': 'read_file', 'args': {'file_path': '/evidence/r5/sdk-wrapper.txt', 'offset': 0, 'limit': 95}, 'id': 'call_N4gpe31Efa8LIt182DEjrZz2', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/app-visibility.txt', 'offset': 0, 'limit': 70}, 'id': 'call_uKkzlWYVK9oDcnQRBsnGxHoG', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/device-visibility.txt', 'offset': 0, 'limit': 65}, 'id': 'call_aNtTnsv82CQluoHWknc7z5Sw', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/wordhunt-config.txt', 'offset': 0, 'limit': 15}, 'id': 'call_zam5jqR9k1o3oTBOkK3Gvn13', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/game-lifecycle.txt', 'offset': 85, 'limit': 95}, 'id': 'call_l9fPMCup0eYD5vGUxJDgZwJr', 'type': 'tool_call'}]
Tool:      1	S UTF16 char[482000,486250) 来源 evidence/index.static-decoded.txt；仅分号换行，非AST
     2	s,'entity',void 0x0),_0x5c72f5(this,"data",void 0x0),this["entity"]=_0x420eb0,this['data']=_0x2e50b2;
     3	}["reset"](){}["respawn"](){}}},,function(_0x46c29a,_0x5ec6ae,_0x370bec){'use strict';
     4	const _0xcb4ee9=a0_0x4ca5;
     5	_0x370bec['d'](_0x5ec6ae,'a',function(){return _0x41f7dc;
     6	}),_0x370bec(0x9);
     7	var _0x51be85=_0x370bec(0x18);
     8	function _0x590560(_0x391c33,_0x461917,_0x1d240e){const _0x37ed1a=a0_0x4ca5;
     9	return _0x461917 in _0x391c33?Object["defineProp"+'erty'](_0x391c33,_0x461917,{'value':_0x1d240e,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x391c33[_0x461917]=_0x1d240e,_0x391c33;
    10	}const _0x325703=window,_0x5d4467=new class _0x2a0b17{constructor(){const _0x80eba0=a0_0x4ca5;
    11	_0x590560(this,"onBreakSta"+'rt',new _0x51be85[("Signal")]()),_0x590560(this,"onBreakCom"+"plete",new _0x51be85[("Signal")]());
    12	}async["getScores"](_0x24f804){const _0x502fad=_0xcb4ee9;
    13	throw new Error('Method\x20not'+" implement"+"ed.");
    14	}["init"](..._0x1da58a){const _0x5ba77f=_0xcb4ee9,_0x4938f9=_0x325703["PokiSDK"];
    15	return _0x4938f9?_0x4938f9["init"](..._0x1da58a):_0x1e800b(!0x1);
    16	}["setSkipVid"+'eo'](_0x4296dc){const _0xff5def=_0xcb4ee9,_0x35b996=_0x325703['PokiSDK'];
    17	_0x35b996&&(_0x35b996["_skipVideo"]=_0x4296dc);
    18	}["setDebug"](..._0xb23219){const _0x2ed0b0=_0xcb4ee9,_0x544762=_0x325703["PokiSDK"];
    19	return _0x544762?_0x544762["setDebug"](..._0xb23219):_0x1e800b();
    20	}["gameLoadin"+'gStart'](..._0x1fab32){const _0x24d323=_0xcb4ee9,_0x58c01f=_0x325703["PokiSDK"];
    21	return _0x58c01f?_0x58c01f["gameLoadin"+'gStart'](..._0x1fab32):_0x1e800b();
    22	}['gameLoadin'+"gFinished"](..._0x177bd9){const _0x1a43bd=_0x325703['PokiSDK'];
    23	return _0x1a43bd?_0x1a43bd['gameLoadin'+'gFinished'](..._0x177bd9):_0x1e800b();
    24	}['gameplaySt'+"art"](..._0x34fcb6){const _0x550bfa=_0xcb4ee9,_0x1d5e5a=_0x325703['PokiSDK'];
    25	return _0x1d5e5a?_0x1d5e5a['gameplaySt'+"art"](..._0x34fcb6):_0x1e800b();
    26	}['gameplaySt'+'op'](..._0x471294){const _0x1550be=_0xcb4ee9,_0x38be1c=_0x325703["PokiSDK"];
    27	return _0x38be1c?_0x38be1c["gameplaySt"+'op'](..._0x471294):_0x1e800b();
    28	}['commercial'+"Break"](..._0x230e30){const _0x45f712=_0xcb4ee9,_0x279162=_0x325703['PokiSDK'];
    29	if(_0x279162["_skipVideo"])return!0x0;
    30	let _0x3395e8=_0x1e800b(!0x0);
    31	return this["onBreakSta"+'rt']["dispatch"](),_0x279162&&(_0x3395e8=_0x279162["commercial"+"Break"](..._0x230e30)),_0x3395e8["then"](_0x1eeb99=>(this['onBreakCom'+"plete"]["dispatch"](),_0x1eeb99));
    32	}["happyTime"](..._0x5dd8a2){const _0xcdd07f=_0xcb4ee9,_0x5f1f98=_0x325703["PokiSDK"];
    33	return _0x5f1f98?_0x5f1f98["happyTime"](..._0x5dd8a2):_0x1e800b();
    34	}["customEven"+'t'](..._0x2e072a){const _0x14e65d=_0x325703['PokiSDK'];
    35	return _0x14e65d?_0x14e65d['customEven'+'t'](..._0x2e072a):_0x1e800b();
    36	}async["rewardedBr"+'eak'](_0x455124={}){const _0x522c35=_0xcb4ee9,_0x1951f7=_0x325703["PokiSDK"];
    37	if(_0x1951f7['_skipVideo'])return!0x0;
    38	_0x1951f7["adBlockerO"+'n']||this["customEven"+'t']("rewardedBr"+"eak",'start',_0x455124);
    39	let _0x5ceb21=_0x1e800b(!0x1);
    40	return this["onBreakSta"+'rt']["dispatch"](),_0x1951f7&&!_0x1951f7["adBlockerO"+'n']&&(_0x5ceb21=_0x1951f7["rewardedBr"+"eak"]()),_0x5ceb21['then'](_0x182e93=>(_0x1951f7["adBlockerO"+'n']||this["customEven"+'t']("rewardedBr"+'eak','complete',_0x455124),this["onBreakCom"+'plete']['dispatch'](),_0x182e93));
    41	}['togglePlay'+"erAdvertis"+'ingConsent'](_0x31e5fa,_0x4427eb){const _0x4ee92d=_0xcb4ee9,_0x5f3de0=_0x325703['PokiSDK'];
    42	return _0x5f3de0?_0x5f3de0['togglePlay'+'erAdvertis'+"ingConsent"](_0x31e5fa,_0x4427eb):_0x1e800b(!0x0);
    43	}}();
    44	class _0x41f7dc{static get["SDK"](){return _0x5d4467;
    45	}static["sendCustom"+"Message"](_0x13325f,_0x540a95,_0x5bcd37){const _0x463246=_0xcb4ee9;
    46	_0x325703['parent']&&_0x325703["parent"]['postMessag'+'e']({'type':'pokiMessag'+"eEvent",'content':{'event':"pokiTracki"+"ngCustom",'data':{'eventNoun':_0x13325f,'eventVerb':_0x540a95,'eventData':_0x5bcd37}}},'*');
    47	}}function _0x1e800b(..._0x5c3134){const _0xd0aaa9={'then':_0x2590a3=>(_0x2590a3(..._0x5c3134),_0xd0aaa9),'catch':()=>_0xd0aaa9};
    48	return _0xd0aaa9;
    49	}},,,,,,function(_0x38326a,_0x1191e3,_0x3ca34a){'use strict';
    50	const _0x52ecdd=a0_0x4ca5;
    51	_0x3ca34a['d'](_0x1191e3,'a',function(){return _0x5531fc;
    52	});
    53	var _0x3f206d=_0x3ca34a(0xc0),_0x2676c0=_0x3ca34a(0x0),_0x4004a7=_0x3ca34a(0x1),_0x5d9ba3=_0x3ca34a(0x14),_0x3f8352=_0x3ca34a(0x93),_0x2a82b0=_0x3
Tool:      1	D UTF16 char[1487000,1489100) 来源 reference-inputs/js/dependencies.bundle.js；仅分号换行，非AST
     2	tor(t,e={}){var i;
     3	this.app=t,this.options=Object.assign(Object.assign({},a),e),null!==(i=this.options.entryDefaults)&&void 0!==i||Object.assign(r.a.defaultEntry,this.options.entryDefaults)}init(){return o(this,void 0,void 0,(function*(){this.app.get(n.a).manager.onLoadComplete.connect(this.refresh.bind(this))}))}refresh(){const t=this.app.get(n.a);
     4	for(const e in t.cache){const i=this.options.fileNameFormat.replace("*","(.+)"),n=e.match(new RegExp(i));
     5	if(n){const i=t.cache[e],o=n[1];
     6	r.b.appendDictionary(o,i)}}}}},function(t,e,i){"use strict";
     7	i.d(e,"a",(function(){return VisibilityPlugin}));
     8	i(9);
     9	var n=i(38),r=i(298);
    10	class VisibilityPlugin extends r.a{constructor(){super(...arguments),this.onVisibilityChange=new n.Signal}_handleVisibilityChange(){document.hidden?this.onVisibilityChange.emit(!1):this.onVisibilityChange.emit(!0)}prepare(){document.addEventListener("visibilitychange",()=>{this._handleVisibilityChange()})}start(){this._handleVisibilityChange()}}},function(t,e,i){"use strict";
    11	i.d(e,"a",(function(){return Scene3D_Scene3D}));
    12	var n=i(89);
    13	const r=[];
    14	class GroupSystem_GroupSystem{constructor(t,e){this.groups={},(null==e?void 0:e.groups)&&this.initGroups(e.groups)}entityAddedToScene(t){for(let e=0;
    15	e<t.groups.length;
    16	e++){const i=t.groups[e];
    17	let r=this.groups[i];
    18	r||(r=this.groups[i]=new n.a),r.add(t)}}entityRemovedFromScene(t){for(let e=0;
    19	e<t.groups.length;
    20	e++){const i=t.groups[e];
    21	this.groups[i].remove(t)}}initGroups(t){for(let e=0;
    22	e<t.length;
    23	e++){const i=t[e];
    24	let r=this.groups[i];
    25	r||(r=this.groups[i]=new n.a)}}find(t,e){const i=this.groups;
    26	if(e){if(i[e]){const n=i[e].children;
    27	for(let e=0;
    28	e<n.length;
    29	e++)if(n[e].name===t)return n[e]}}else{const e=this.scene.allEntities.children;
    30	for(let i=0;
    31	i<e.length;
    32	i++)if(e[i].name===t)return e[i]}return null}findAll(t,e){const i=this.groups;
    33	if(!i[e])return null;
    34	const n=i[e].children;
    35	r.length=0;
    36	for(let e=0;
    37	e<n.length;
    38	e++)n[e].name===t&&r.push(n[e]);
    39	return r}reset(){const t=this.groups;
    40	for(const e in t)t[e].empty()}empty(){this.reset()}}GroupSystem_GroupSystem.DEFAULT_NAME="group";
    41	var o=i(38);
    42	var a=i(40),s=i(139),h=i(277),u=i(138
Tool:      1	D UTF16 char[1241800,1243900) 来源 reference-inputs/js/dependencies.bundle.js；仅分号换行，非AST
     2	rPrefix_+"has a key path longer than 768 bytes ("+t.byteLength_+").");
     3	if(t.parts_.length>32)throw new Error(t.errorPrefix_+"path specified exceeds the maximum depth that can be written (32) or object contains a cycle "+St(t))}function St(t){return 0===t.parts_.length?"":"in property '"+t.parts_.join(".")+"'"}var Tt,At,Et=function(t){function e(){var e,i,n=t.call(this,["visible"])||this;
     4	return"undefined"!=typeof document&&void 0!==document.addEventListener&&(void 0!==document.hidden?(i="visibilitychange",e="hidden"):void 0!==document.mozHidden?(i="mozvisibilitychange",e="mozHidden"):void 0!==document.msHidden?(i="msvisibilitychange",e="msHidden"):void 0!==document.webkitHidden&&(i="webkitvisibilitychange",e="webkitHidden")),n.visible_=!0,i&&document.addEventListener(i,(function(){var t=!document[e];
     5	t!==n.visible_&&(n.visible_=t,n.trigger("visible",t))}),!1),n}return Object(a.c)(e,t),e.getInstance=function(){return new e},e.prototype.getInitialEvent=function(t){return Object(o.d)("visible"===t,"Unknown event type: "+t),[this.visible_]},e}(at),Pt=function(t){function e(i,n,r,a,s,h,u,l){var c=t.call(this)||this;
     6	if(c.repoInfo_=i,c.applicationId_=n,c.onDataUpdate_=r,c.onConnectStatus_=a,c.onServerInfoUpdate_=s,c.authTokenProvider_=h,c.appCheckTokenProvider_=u,c.authOverride_=l,c.id=e.nextPersistentConnectionId_++,c.log_=S("p:"+c.id+":"),c.interruptReasons_={},c.listens=new Map,c.outstandingPuts_=[],c.outstandingGets_=[],c.outstandingPutCount_=0,c.outstandingGetCount_=0,c.onDisconnectRequestQueue_=[],c.connected_=!1,c.reconnectDelay_=1e3,c.maxReconnectDelay_=3e5,c.securityDebugCallback_=null,c.lastSessionId=null,c.establishConnectionTimer_=null,c.visible_=!1,c.requestCBHash_={},c.requestNumber_=0,c.realtime_=null,c.authToken_=null,c.appCheckToken_=null,c.forceTokenRefresh_=!1,c.invalidAuthTokenCount_=0,c.invalidAppCheckTokenCount_=0,c.firstConnection_=!0,c.lastConnectionAttemptTime_=null,c.lastConnectionEstablishedTime_=null,l&&!Object(o.t)())throw new Error("Auth override specified in options, but not supported on non Node.js platforms");
     7	return Et.getInstance().on("visi
Tool:      1	S UTF16 char[69800,71900) 来源 evidence/index.static-decoded.txt；仅分号换行，非AST
     2	la','d-lowrider','outfit1_sh','magnet','ault_start','png\x22,\x22defa','\x20\x20\x20\x20\x20\x20\x20\x20fl','rt3\x22],\x22cos',',{\x22id\x22:\x22mu','\x22routeChun','sRatio','0000,\x22chan','s-idle/tag','mount','lSpeed','rames\x22:[17','zzy-tex-2@','animate','/king-tex@','dary','\x22:\x22board-s','ollect','jump11_fs_','\x0a}\x0a\x0afloat\x20','loat\x20dy\x20=\x20','_1_track\x22,','dBend','.0;
     3	\x0a\x20\x20\x20\x20\x20\x20','/tricky-te','ers','magnet.ogg','progressCo','delete','circOut','xl-navigat','/jake-tex-','fromTo','i-tex-1@2x','rank','tex-2\x22,\x22fe','#3a8bbf','SCALE_MODE','maxFPS','ter-tex@0.','t\x22:[],\x22mid','icon-outfi','\x22assets/pr','nction()\x20',',\x22death_bo','common','50\x22],\x22text','t_Leg\x22:{\x22f','room','wordHunt','musicFadeI','ruster\x22],\x22','e-basic/at','-tex@2x.pn','surfer','\x22mission-d','setProgres','pause','bp\x22,\x22low\x22:','clock-fill','\x22:[156,168','ount\x22:3,\x22c','check','d@0.5x.png','ers-idle/t','p-barriers','\x20\x20\x20\x20vFogFa','calculateJ','WebGL.','lor;
     4	\x0avaryi','-06-frizzy','ins-magnet','mble.ogg\x22}','h-outfit-1','0_flip',':false,\x22pu','fault_b-s-','\x22keys\x22,\x22av','overboard_','ard-tex@0.','pointertap',':[0,565]},','dle/tasha-','startGame','rjack-tex@','ex-1\x22,\x22fea','15,3100]},','e\x22:\x22coins\x22','x\x22,\x22root\x22:','tani-tex\x22,','cut\x22:\x22gui-','r.rgb,\x20ref','unter','/spike-gam','addChild','x\x20=\x20uBend.','p_Jump\x22:{\x22','erhero_bas','focusChara','ic.fbx\x22,\x22d','nce,\x200.0,\x20','-idle','killTweens','ght','e-tex-2@2x','-idle/trai','\x20uvs)\x20*\x20uO','-tex-1@0.5','route','geLeft\x22:{\x22','odel-dog-c','ewMatrix\x20*','left',':\x22icon-07-','nt/stencil','gSphere','ition,\x201.0','onNameChan','VoCKxTS-rI','s/board-su','LJJIRKLYDC','\x22:500},{\x22c','tLength','KalMs.cYQa','m_Teleport','Triple_Hea','der_Jump_3','\x22type\x22:\x22ho','front-icon','Brody','tfit1_shad',':[711,720]','icon-key-l','\x22:0,\x22color','uteChunk_d','error','h(worldCam','selectChar','blocker','e\x20negative','\x22:\x22guard-s','ltiplier','headstart\x22','\x22lucy-tex\x22','00,830]}}','issions
Tool: Error: Line offset 85 exceeds file length (78 lines)
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-callers.mjs', 'content': "import fs from 'node:fs';const a=JSON.parse(fs.readFileSync('evidence/r5/literal-symbols.json')).items;for(const x of a)if(['rewardedBreak','commercialBreak','customEvent','gameLoadingFinished','onBlur','onFocus'].includes(x.value)&&x.char<482000)console.log(x.value+' '+x.char+' '+x.context);const S=fs.readFileSync('evidence/index.static-decoded.txt','utf8'),P=fs.readFileSync('reference-inputs/poki-sdk-core-v2.234.2.js','utf8');for(const t of ['onVisibility','onBlur','onFocus','next','huntWord','completedHunts','rewardedBr']){const i=S.indexOf(t,100000);console.log(t+' '+i+' '+S.slice(Math.max(0,i-150),i+400));}console.log('save tracker '+P.indexOf('trackSavegames')+' '+P.slice(P.indexOf('trackSavegames')-1200,P.indexOf('trackSavegames')+1500));\n"}, 'id': 'call_TGFRFCPlrNMEeL1FadcS32OH', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-callers.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-callers.mjs', 'timeout_seconds': 180}, 'id': 'call_iCdEC2yHqrPoezArvhM7e74v', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-callers.mjs", "exit_code": 0, "output": "rewardedBreak 199608 this[\"addChild\"](new _0x4a889c['a']({'base':_0x406496[\"Sprite\"]['from']('freestuff-'+'module-pan'+\"el.png\"),'onTap':async()=>{const _0x2ecc6f=_0x2b8b21;await _0x34f114['a'][\"SDK\"]['rewardedBr'+'eak']({'type':\"freeStuffS\"+\"hop\",'prize':_0x248315})&&(_0x1fffb9[\"user\"][\"boosts\"][\"consumable\"+'s'][_0x248315]+=_0x59e5c0[\"amount\"],_0x1fffb9[\"user\"][\"save\"]());}})),{width:_0x170c72,height:_0x41c71a}=_0x122911['base'],_0x3f9788=_0x122911[\"addChild\"](_0x406496['Sprite'][\"from\"](\"base-item.\"+\"png\")),_0x4c70a1=_0x3f9788[\"addChild\"](_0x406496['Sprite'][\"from\"](\"icon-item-\"+_0x248315[\"toLowerCas\"+'e']()+\".png\"));_0x3f9788[\"anchor\"][\"set\"](0.5),_0x4c70a1[\"anchor\"][\"set\"](0.5),_0x3f9788[\"scale\"][\"set\"](1.15),_0x4c70a1['scale']['set'](0.9),_0x3f9788['x']=_0x3f9788[\"width\"]/0x2+0x14,_0x3f9788['y']=_0x41c71a/0x2;const _0x1201b2={'align'\nrewardedBreak 234235 \"]=this['addChild'](new _0x5d98cf()),this['doubleUpBu'+\"tton\"]['onTap']=async()=>{const _0x105701=_0x1ab4b5;this[\"btnPlay\"][\"key\"]=null;const _0x2d5271=await _0x34f114['a'][\"SDK\"][\"rewardedBr\"+'eak']({'type':\"doubleUp\"});if(this[\"btnPlay\"][\"key\"]=0x20,_0x2d5271){const {user:_0x536f50,game:_0x47a997}=_0x1fffb9;this[\"scoreboard\"][\"update\"]({'score':_0x47a997[\"stats\"]['score'],'coins':0x2*this[\"doubleUpBu\"+'tton'][\"coins\"]}),_0x536f50[\"coins\"]+=this[\"doubleUpBu\"+\"tton\"][\"coins\"],_0x536f50[\"save\"](),this['doubleUpBu'+\"tton\"]['visible']=!0x1,this[\"updateLead\"+\"erboardAre\"+'a']();}},this[\"doubleUpBu\"+\"tton\"]['y']=-0x14,null===(_0xbe2f4d=this[\"doubleUpBu\"+\"tton\"]['base'])||void 0x0===_0xbe2f4d||_0xbe2f4d[\"anchor\"][\"set\"](0.5),this[\"scoreboard\"]=this[\"addChild\"](new _0x47a826()),this[\"scoreboard\"]['x']=0x82,this[\"scoreboard\"][\nrewardedBreak 369424 ['debug']?_0x1fffb9[\"game\"][\"revive\"](0x1,!0x1):(_0x1fffb9[\"sound\"][\"volume\"](0x0),this[\"btnReviveW\"+'atch']['key']=null,this[\"btnReviveK\"+\"eys\"][\"key\"]=null,_0x34f114['a'][\"SDK\"][\"rewardedBr\"+\"eak\"]({'type':\"saveMe\"})[\"then\"](_0x25027c=>{const _0x1c49cd=_0x9fa0e9;_0x1fffb9[\"sound\"]['volume'](_0x132a77['a']['volume']),_0x25027c?_0x1fffb9[\"game\"][\"revive\"](0x5,!0x1):(this[\"btnReviveW\"+\"atch\"][\"key\"]=\"Space\",this[\"btnReviveK\"+'eys'][\"key\"]='k',this['onExitCall'+\"back\"]());}));}['reviveWith'+'Keys'](){const _0x19b20d=_0x9410d8;this[\"close\"](),_0x1fffb9[\"user\"][\"keys\"]>=_0x1fffb9[\"game\"][\"paidReviva\"+\"lCost\"]()?_0x1fffb9[\"game\"]['revive'](_0x132a77['a']['debug']?0x1:0x3,!0x0):(_0x1fffb9[\"notEnoughC\"+\"urrency\"][\"setup\"](_0x1fffb9['game'][\"paidReviva\"+\"lCost\"](),this[\"onExitCall\"+\"back\"],\"keys\"),_0x1fffb9[\"notEnoughC\"+\"urren\nrewardedBreak 388769 cf87,this[\"timeline\"]=new _0x1ba025['f']({'repeat':-0x1}),this['onTap']=async()=>{const _0x1cc2c8=_0x43e9d6,_0x31c66e=_0x4e1e41[this[\"prizeNumbe\"+'r']];await _0x34f114['a']['SDK']['rewardedBr'+\"eak\"]({'type':\"freeStuff\",'prize':_0x31c66e[\"type\"]})&&(_0x31c66e[\"type\"][\"includes\"]('mystery-bo'+'x')?_0x1fffb9['nav'][\"toPrizeScr\"+\"een\"](_0x31c66e[\"type\"]):(_0x1fffb9[\"prizeScree\"+'n'][\"open\"]({'prizes':[_0x31c66e]}),_0x1fffb9[\"user\"][_0x31c66e['type']]+=_0x31c66e[\"amount\"]||0x0),this[\"prizeNumbe\"+'r']++,this[\"prizeNumbe\"+'r']%=_0x4e1e41[\"length\"],_0x1fffb9[\"user\"][\"gameSettin\"+'gs'][\"rewardedBr\"+'eakPrize']=this[\"prizeNumbe\"+'r'],this['setPrize'](),_0x1fffb9['user'][\"save\"]());},this[\"prizeNumbe\"+'r']=_0x1fffb9[\"user\"][\"gameSettin\"+'gs'][\"rewardedBr\"+'eakPrize'],this[\"setPrize\"]();}['setPrize'](){const _0x597cbd=_0x9410d8;t\ncommercialBreak 393760 w _0x1f8680()),_0x1fffb9['resources'][\"manager\"][\"onLoadComp\"+'lete']['connect'](this[\"updateLoad\"+'ingState']['bind'](this)),this['updateLoad'+\"ingState\"](),_0x34f114['a'][\"SDK\"][\"commercial\"+'Break'](!0x0);}[\"buildBotto\"+'mBtns'](){const _0x52c114=_0x9410d8;this[\"bottomMenu\"]=new _0x1cf1da['a']({'spacing':0x28}),this[\"addChild\"](this[\"bottomMenu\"]),\"none\"!==_0x132a77['a']['leaderboar'+'d']&&(this['btnTopRun']=new _0x4a889c['a']({'w':0xf0,'h':0x5a,'iconY':-0xa,'color':0x502b8b,'icon':'front-icon'+\"-top-run.p\"+'ng'}),this[\"btnTopRun\"][\"onTap\"]=()=>_0x1fffb9['nav'][\"toIdleScre\"+'en']('topRun'),this[\"bottomMenu\"]['addButton'](this[\"btnTopRun\"])),this['btnMe']=new _0x4a889c['a']({'w':0x82,'h':0x5a,'color':0x6501,'icon':\"front-icon\"+\"-me.png\"}),this[\"btnMe\"][\"onTap\"]=()=>_0x1fffb9[\"nav\"][\"toMePanel\"](),this[\"bottomMenu\"][\"\ngameLoadingFinished 411712 ['sound'][\"loadGroup\"]('audio-basi'+'c'),this['app']['sound'][\"loadGroup\"](\"audio-full\"),this[\"app\"]['createGame'](),this[\"app\"][\"nav\"][\"toTitleScr\"+\"een\"](),_0x34f114['a'][\"SDK\"]['gameLoadin'+\"gFinished\"](),this['app'][\"hideLoadin\"+\"gMessage\"]();}async[\"loadSimple\"](){const _0x510298=_0x9410d8;await this[\"loadGroups\"](\"preload\",\"font\"),await this[\"loadGroups\"](\"chunks-idl\"+'e',\"game-idle\",\"data\",'ui',\"character-\"+this[\"app\"]['user']['character']+\"-idle\"),_0x162211['b'][\"language\"]=_0x132a77['a']['language'],this[\"app\"]['createGame'](),this[\"app\"][\"nav\"]['toTitleScr'+\"een\"](),_0x132a77['a'][\"loadDelay\"]&&await Object(_0x44ff95['a'])(_0x132a77['a'][\"loadDelay\"]),this[\"loadGroups\"](\"chunks-bas\"+'ic',\"chunks-ful\"+'l',\"game-basic\",'game-full',\"character-\"+this[\"app\"]['user'][\"character\"]+'-basic'),this[\"app\"][\"sound\"]['loa\ngameLoadingFinished 412507 '-basic'),this[\"app\"][\"sound\"]['loadGroup'](\"audio-idle\"),this[\"app\"][\"sound\"][\"loadGroup\"](\"audio-basi\"+'c'),this[\"app\"][\"sound\"]['loadGroup'](\"audio-full\"),_0x34f114['a'][\"SDK\"][\"gameLoadin\"+\"gFinished\"](),this['app'][\"hideLoadin\"+\"gMessage\"]();}async[\"loadProgre\"+\"ssive\"](){const _0x9be51a=_0x9410d8;await this[\"loadGroups\"](\"preload\",\"font\"),await this[\"loadGroups\"](\"chunks-idl\"+'e',\"game-idle\",\"data\",'ui',\"character-\"+this['app']['user'][\"character\"]+\"-idle\"),_0x162211['b'][\"language\"]=_0x132a77['a'][\"language\"],this[\"app\"][\"sound\"][\"loadGroup\"](\"audio-idle\"),this['app'][\"createGame\"](),this['app'][\"hideLoadin\"+\"gMessage\"](),this['app'][\"nav\"][\"toTitleScr\"+\"een\"](),_0x132a77['a']['loadDelay']&&await Object(_0x44ff95['a'])(_0x132a77['a'][\"loadDelay\"]),await this['loadGroups'](\"chunks-bas\"+'ic',\"game-basic\",\"characte\ngameLoadingFinished 413278 this['loadGroups'](\"chunks-bas\"+'ic',\"game-basic\",\"character-\"+this['app'][\"user\"][\"character\"]+'-basic'),this[\"app\"][\"sound\"][\"loadGroup\"](\"audio-basi\"+'c'),_0x34f114['a'][\"SDK\"]['gameLoadin'+\"gFinished\"](),_0x132a77['a'][\"loadDelay\"]&&await Object(_0x44ff95['a'])(_0x132a77['a'][\"loadDelay\"]),await this[\"loadGroups\"](\"chunks-ful\"+'l',\"game-full\"),this[\"app\"][\"sound\"][\"loadGroup\"]('audio-full'),_0x132a77['a']['loadDelay']&&await Object(_0x44ff95['a'])(_0x132a77['a'][\"loadDelay\"]),this[\"loadAllIdl\"+\"eCharacter\"+'s']();}async[\"loadProgre\"+'ssiveDiscr'+\"ete\"](){const _0x308c92=_0x9410d8;await this['loadGroups'](\"preload\",\"font\"),await this[\"loadGroups\"](\"chunks-idl\"+'e','game-idle','chunks-bas'+'ic','game-basic',\"data\",'ui','character-'+this[\"app\"][\"user\"][\"character\"]+\"-idle\",'character-'+this['app'][\"user\"][\"character\"]\ngameLoadingFinished 414232 62211['b']['language']=_0x132a77['a'][\"language\"],this[\"app\"][\"createGame\"](),this[\"app\"]['hideLoadin'+\"gMessage\"](),this[\"app\"][\"nav\"][\"toTitleScr\"+\"een\"](),_0x34f114['a'][\"SDK\"][\"gameLoadin\"+\"gFinished\"](),_0x132a77['a'][\"loadDelay\"]&&await Object(_0x44ff95['a'])(_0x132a77['a'][\"loadDelay\"]),await this[\"loadGroups\"](\"chunks-ful\"+'l',\"game-full\"),this['app'][\"sound\"][\"loadGroup\"](\"audio-full\"),_0x132a77['a'][\"loadDelay\"]&&await Object(_0x44ff95['a'])(_0x132a77['a'][\"loadDelay\"]),this[\"loadAllIdl\"+\"eCharacter\"+'s']();}async[\"loadCharac\"+\"ter\"](_0x1117a4,_0x36dc8b=!0x1){const _0x40b50a=_0x9410d8;_0x36dc8b&&await this[\"loadCharac\"+\"ter\"](_0x1117a4,!0x1);const _0x199d9e=_0x36dc8b?\"basic\":\"idle\",_0x130beb=_0x36dc8b?this[\"fullCharac\"+\"tersLoaded\"]:this[\"idleCharac\"+'tersLoaded'],_0x1084a8='character-'+_0x1117a4+'-'+_0x199d9\ncommercialBreak 426910 1fffb9[\"showLoadin\"+\"gMessage\"](),await _0x1fffb9[\"loader\"][\"loadSelect\"+'edFullChar'+'acter'](),_0x1fffb9[\"hideLoadin\"+\"gMessage\"](),this[\"firstRun\"]||await _0x34f114['a'][\"SDK\"][\"commercial\"+'Break'](!0x0),_0x1fffb9[\"resources\"]['manager'][\"areManifes\"+'tsLoaded']([\"game-basic\"])?this[\"runGame\"]():_0x1fffb9[\"resources\"]['loading']?_0x1fffb9[\"resources\"][\"manager\"][\"onLoadComp\"+'lete'][\"connect\"](this[\"runGame\"]):this[\"runGame\"](),this[\"firstRun\"]=!0x1;}[\"toPrizeScr\"+\"een\"](_0x227afb=\"mystery-bo\"+'x'){const _0x4a2dc8=_0x9410d8,_0x1bfe88=Object(_0x3d251e['a'])(_0x227afb);_0x1fffb9[\"prizeScree\"+'n'][\"open\"]({'prizes':[_0x1bfe88]});}async[\"toGameover\"](_0x549481=!0x1){const _0x132ff1=_0x9410d8;this[\"resetUi\"](),_0x1fffb9[\"game\"][\"onGameover\"][\"remove\"](this),this['onGameplay'+\"Finish\"][\"dispatch\"](),_0x1fffb9['game'][\"st\nonVisibility -1 const a0_0x14ed=['\\x20defined(\\x20','y@0.5x.web','uniforms','ntities','party','rs-idle/yu','s\\x22:[\\x22eye_s','smart','s/game-bas','png\\x22:{\\x22sho','spike-tex-','nt\\x22:2000}}','showBadge','h_roll','pot-coins','x.webp\\x22,\\x22d','9-fresh@2x','UeXC.UcoMm','envEmpty','un_Small\\x22:','geometryGr','heme.ogg\\x22}','BOTTOM','labelOverl','setTime','greatWhite','map',':1.56},{\\x22t',',\\x201.0,\\x201.0',\nonBlur 503561 ](){const _0x593e69=_0xabd17f;this[\"state\"]!==_0x3c3093[\"PAUSED\"]&&super[\"update\"]();}[\"onFocus\"](){const _0x424cb5=_0xabd17f;this[\"blurred\"]=!0x1;}[\"onBlur\"](){const _0x3b5c7f=_0xabd17f;this[\"blurred\"]=!0x0,this[\"state\"]===_0x3c3093['RUNNING']&&this[\"pause\"]();}[\"reset\"](){const _0x5c74ab=_0xabd17f;this[\"reseted\"]||(this[\"reseted\"]=!0x0,this['hero']&&(this['timeScale']=_0x17f00f['a'][\"timeScale\"],this[\"bendX\"]=0x0,this[\"bendY\"]=0x0,this[\"freeReviva\"+'ls']=0x0,this[\"paidReviva\"+'ls']=0x0,this[\"hero\"][\"reset\"](),this[\"guard\"]&&this['guard'][\"res\nonFocus 503499 fa=_0xabd17f;return this[\"time\"][\"deltaTime\"]/0x3e8;}['update'](){const _0x593e69=_0xabd17f;this[\"state\"]!==_0x3c3093[\"PAUSED\"]&&super[\"update\"]();}[\"onFocus\"](){const _0x424cb5=_0xabd17f;this[\"blurred\"]=!0x1;}[\"onBlur\"](){const _0x3b5c7f=_0xabd17f;this[\"blurred\"]=!0x0,this[\"state\"]===_0x3c3093['RUNNING']&&this[\"pause\"]();}[\"reset\"](){const _0x5c74ab=_0xabd17f;this[\"reseted\"]||(this[\"reseted\"]=!0x0,this['hero']&&(this['timeScale']=_0x17f00f['a'][\"timeScale\"],this[\"bendX\"]=0x0,this[\"bendY\"]=0x0,this[\"freeReviva\"+'ls']=0x0,this[\"paidReviva\"+'ls']\nnext 497524 7,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x1c9fd5[_0x4d7ac3]=_0x2ea6b7,_0xb1a123['smooth']&&(this['smooth']=_0xb1a123[\"smooth\"]);}[\"nextUpdate\"](){const _0x1327c2=_0xabd17f,_0x36cd2=performance[\"now\"](),_0x458f39=Math['min'](_0x36cd2-this[\"_lastTime\"],this[\"maxDeltaTi\"+'me']);this[\"smooth\"]>0x0&&this['smooth']<0x1?this[\"_deltaTime\"]-=(this[\"_deltaTime\"]-_0x458f39)*this[\"smooth\"]:this[\"_deltaTime\"]=_0x458f39,this['_frameTime']=this[\"_deltaTime\"]/this[\"_frameDura\"+'tion'],this['_lastTime']=_0x36cd2;}}function _0x1e367d(_0x222000\nhuntWord 444898 wordHunt\"][\"completed\"]=_0x44a892;}get[\"completedH\"+\"unts\"](){const _0x72eb4d=_0x9410d8;return this['gameSettin'+'gs'][\"wordHunt\"]['completed'];}set[\"huntWord\"](_0x203c0a){const _0x49cde2=_0x9410d8;this[\"gameSettin\"+'gs']['wordHunt']['word']=_0x203c0a;}get[\"huntWord\"](){const _0x26dac0=_0x9410d8;return this[\"gameSettin\"+'gs'][\"wordHunt\"][\"word\"];}get[\"leaderboar\"+\"dEntry\"](){const _0x5a224b=_0x9410d8;return{'score':this['score'],'date':0x0,'profile':{'name':this[\"name\"],'image':this[\"avatar\"]}};}[\"progressMi\"+\"ssion\"](_0x53e6b1,_0x3da0ca,_0xbe1\ncompletedHunts -1 const a0_0x14ed=['\\x20defined(\\x20','y@0.5x.web','uniforms','ntities','party','rs-idle/yu','s\\x22:[\\x22eye_s','smart','s/game-bas','png\\x22:{\\x22sho','spike-tex-','nt\\x22:2000}}','showBadge','h_roll','pot-coins','x.webp\\x22,\\x22d','9-fresh@2x','UeXC.UcoMm','envEmpty','un_Small\\x22:','geometryGr','heme.ogg\\x22}','BOTTOM','labelOverl','setTime','greatWhite','map',':1.56},{\\x22t',',\\x201.0,\\x201.0',\nrewardedBr 199609 'a']({'base':_0x406496[\"Sprite\"]['from']('freestuff-'+'module-pan'+\"el.png\"),'onTap':async()=>{const _0x2ecc6f=_0x2b8b21;await _0x34f114['a'][\"SDK\"]['rewardedBr'+'eak']({'type':\"freeStuffS\"+\"hop\",'prize':_0x248315})&&(_0x1fffb9[\"user\"][\"boosts\"][\"consumable\"+'s'][_0x248315]+=_0x59e5c0[\"amount\"],_0x1fffb9[\"user\"][\"save\"]());}})),{width:_0x170c72,height:_0x41c71a}=_0x122911['base'],_0x3f9788=_0x122911[\"addChild\"](_0x406496['Sprite'][\"from\"](\"base-item.\"+\"png\")),_0x4c70a1=_0x3f9788[\"addChild\"](_0x406496['Sprite'][\"from\"](\"icon-item-\"+_0x248315[\"to\nsave tracker 54561                             type: \"localStorage\"\n                                        }\n                                    })), !0), t.map((function(e) {\n                                        return {\n                                            name: e.name,\n                                            expire_seconds: 0,\n                                            type: \"idb\"\n                                        }\n                                    })), !0), r = {\n                                        cookies: n,\n                                        p4d_game_id: tt.gameId,\n                                        user_id: k\n                                    }, window.fetch(\"https://t.poki.io/game-cookies\", {\n                                        method: \"post\",\n                                        body: JSON.stringify(r)\n                                    }).catch(), [3, 6];\n                                case 5:\n                                    return a.sent(), [3, 6];\n                                case 6:\n                                    return [2]\n                            }\n                        }))\n                    }))\n                }, e.trackSavegames = function() {\n                    window.cookieStore && window.cookieStore.getAll && tt.gameId && (Math.random() > .01 || (k || (k = Math.random().toString(36).substr(2, 9), g(y, k)), e.collectAndLog(), setInterval(e.collectAndLog, 12e4)))\n                }, e\n            }(),\n            I = function() {\n                return window.location.href\n            },\n            S = function() {\n                return \"undefined\" != typeof navigator && /(?:phone|windows\\s+phone|ipod|blackberry|(?:android|bb\\d+|meego|silk|googlebot) .+? mobile|palm|windows\\s+ce|opera\\smini|avantgo|mobilesafari|docomo)/i.test(navigator.userAgent)\n            },\n            E = function() {\n                return \"undefined\" != typeof navigator && /(?:ipad|playbook|(?:android|bb\\d+|meego|silk)(?! .+? mobile))/i.test(navigator.userAgent)\n            },\n            _ = function(e, t) {\n                var i;\n                if (\"undefined\" == typeof window && !t) return \"\";\n                e = e.replace(/[\\[]/, \"\\\\[\").replace(/[\\]]/, \"\\\\]\");\n                var n = new RegExp(\"(?:[\\\\?&]|^)\" + e + \"=([^&#]*)\").exec(t || (null === (i = null === window || void 0 === window ? void 0 : window.location) || void 0 === i ? void 0 : i.search) || \"\");\n                return null === n ? \"\" : decodeURIComponent(n[1].replace(/\\+/g, \" \"))\n            },\n            x = function() {\n                return \"undefined\" != typeof navigator && /MSIE \\\\d|Trident.*rv:/i.test(navigator.userAgent)\n         \n", "attempt": 1, "source_before": "ece5e09308b1082019710d7a44e9b4419cc131c979cddc82d87b1ac8ad69725e", "source_after": "ece5e09308b1082019710d7a44e9b4419cc131c979cddc82d87b1ac8ad69725e", "changed_paths": []}
AI: [{'name': 'read_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'member': 'www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk-core-v2.234.2.js', 'offset': 209980, 'limit': 6500}, 'id': 'call_cvncLnGa2ZPkA7btqqPJhYpR', 'type': 'tool_call'}, {'name': 'read_reference_archive', 'args': {'path': 'mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip', 'member': 'www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk-core-v2.234.2.js', 'offset': 125000, 'limit': 5000}, 'id': 'call_JRxocXVUIH35mOvW3cFFOAGl', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/game-lifecycle.txt', 'offset': 35, 'limit': 45}, 'id': 'call_cqkeH8yU0iqZSrM0kVw57LX5', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/economy.txt', 'offset': 15, 'limit': 65}, 'id': 'call_m4b3NE5rL4ozrLBtxftphIip', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r3/award-owner.txt', 'offset': 15, 'limit': 45}, 'id': 'call_Mwlx5pfjK2yVNmYHY3MKIRmg', 'type': 'tool_call'}]
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "member": "www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk-core-v2.234.2.js", "sha256": "173829b2b5cdca5da416389bee476a860249f9c4ff2772baa5ec56fe2fde170d", "offset": 209980, "end": 216066, "total_chars": 216066, "content": "Event\", \"customEvent needs at least a noun and a verb\")\n                    }, this.commercialBreak = function(e) {\n                        return new Promise((function(i) {\n                            var r = t.gameStarted ? n.ads.position.midroll : n.ads.position.preroll;\n                            o.clearAnnotations(), o.setDataAnnotations({\n                                opportunityId: Ke(),\n                                position: r\n                            }), dt.track(n.tracking.screen.commercialBreak), t.SDK.requestAd({\n                                position: r,\n                                onFinish: i,\n                                onStart: e\n                            })\n                        }))\n                    }, this.rewardedBreak = function(e) {\n                        /*\n                        return new Promise((function(i) {\n                            var r = n.ads.position.rewarded;\n                            o.clearAnnotations(), o.setDataAnnotations({\n                                opportunityId: Ke(),\n                                position: r\n                            }), dt.track(n.tracking.screen.rewardedBreak), t.SDK.requestAd({\n                                position: r,\n                                onFinish: function(e) {\n                                    e.length > 0 ? i(e[0].rewardAllowed) : i(!1)\n                                },\n                                onStart: e\n                            })\n                        }));\n                        */\n                        return new Promise((function(i) {\n                            window.rewardResult = (flag,callback)=>{\n                                callback=i;\n                                var r = n.ads.position.rewarded;\n                                o.clearAnnotations(), o.setDataAnnotations({\n                                    opportunityId: Ke(),\n                                    position: r\n                                }), dt.track(n.tracking.screen.rewardedBreak), t.SDK.requestAd({\n                                    position: r,\n                                    onFinish: function(e) {\n                                        callback(flag);\n                                    },\n                                    onStart: e\n                                })\n                            }\n                            // window.rewardResult();\n                            window.parent.postMessage('reward','*');\n                        }));\n                    }, this.happyTime = function(e) {\n                        void 0 === e && (e = 1), ((e = Number(e)) < 0 || e > 1) && (e = Math.max(0, Math.min(1, e)), t.warning(\"happyTime\", \"Intensity should be a value between 0 and 1, adjusted to \" + e)), dt.track(n.tracking.screen.happyTime, {\n                            intensity: e\n                        })\n                    }, this.muteAd = function() {\n                        t.SDK.muteAd()\n                    }, this.setPlayerAge = function(e) {\n                        e && t.SDK.setPlayerAge(e)\n                    }, this.togglePlayerAdvertisingConsent = function(e) {\n                        dt.track(n.tracking.togglePlayerAdvertisingConsent, {\n                            didConsent: e\n                        }), t.SDK.togglePlayerAdvertisingConsent(e), rt.sendMessage(n.message.toggleProgrammaticAds, {\n                            enabled: t.SDK.getProgrammaticAdsEnabled()\n                        })\n                    }, this.displayAd = function(e, i) {\n                        o.clearAnnotations();\n                        var r = Ke();\n                        dt.track(n.tracking.screen.displayAd, {\n                            size: i,\n                            opportunityId: r,\n                            duringGameplay: t.duringGameplay\n                        }), t.SDK.displayAd(e, i, r, (function() {\n                            return t.duringGameplay\n                        }))\n                    }, this.logError = function(t) {\n                        At(t) ? e.report(t) : ut({\n                            name: \"logError\",\n                            message: JSON.stringify(t)\n                        })\n                    }, this.sendHighscore = function() {}, this.setDebugTouchOverlayController = function(e) {\n                        t.SDK.debugTouchOverlayController = e\n                    }, this.getLeaderboard = function() {\n                        return Promise.resolve([])\n                    }, this.getIsoLanguage = function() {\n                        return _(\"iso_lang\")\n                    }, this.warning = function(e, t) {\n                        console.warn(\"PokiSDK.\" + e + \": \" + t)\n                    }, this.error = function(e, t) {\n                        console.error(\"PokiSDK.\" + e + \": \" + t)\n                    }\n                }\n                return t.prototype.setDebug = function(e) {\n                    void 0 === e && (e = !0), this.SDK.setDebug(e)\n                }, t.prototype.disableProgrammatic = function() {\n                    this.SDK.disableProgrammatic()\n                }, t.prototype.toggleNonPersonalized = function(e) {\n                    void 0 === e && (e = !1), this.SDK.toggleNonPersonalized(e)\n                }, t.prototype.setConsentString = function(e) {\n                    this.SDK.setConsentString(e)\n                }, t.prototype.destroyAd = function(e) {\n                    this.SDK.destroyAd(e)\n                }, t.prototype.setVolume = function(e) {\n                    this.SDK.setVolume(e)\n                }, t\n            }();\n        var gt = new mt;\n        for (var vt in gt) window.PokiSDK[vt] = gt[vt]\n    })()\n})();\nwindow.addEventListener('message', (e)=>{\n\tif (e && e.data) {\n\t\tif (e.data === 'rewardSuccess') {\n\t\t\twindow.rewardResult(true)\n\t\t} else if (e.data === 'rewardDismissed') {\n\t\t\twindow.rewardResult(false)\n\t\t} else if (e.data === 'rewardFailed'){\n\t\t\tshowMessage('Failed to get the reward, please try again later.');\n\t\t\twindow.rewardResult(false)\n\t\t}\n\t}\n});"}
Tool: {"archive": "mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip", "archive_sha256": "2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2", "total_entries": 185, "total_uncompressed_bytes": 38223750, "member": "www.volcanoh5game.com/Subway_Surfers_Bali/poki-sdk-core-v2.234.2.js", "sha256": "173829b2b5cdca5da416389bee476a860249f9c4ff2772baa5ec56fe2fde170d", "offset": 125000, "end": 130000, "total_chars": 216066, "content": "e = !0,\n            Ee = {};\n\n        function _e() {\n            if (document.body && document.body.appendChild) {\n                var e = document.createElement(\"iframe\");\n                if (e.style.display = \"none\", document.body.appendChild(e), e.contentWindow && (window.pokiKeysChanged = new Map, e.contentWindow.document.open(), e.contentWindow.document.write(\"<script>\\nconst lsKey = 'poki_lsexpire';\\nconst lifetime = 1000*60*60*24*30*6;\\n\\nwindow.addEventListener('storage', function(event) {\\n\\ttry {\\n\\t\\tconst key = event.key;\\n\\n\\t\\t// key is null when localStorage.clear() is called.\\n\\t\\tif (key === null) {\\n\\t\\t\\tlocalStorage.removeItem(lsKey);\\n\\t\\t\\treturn;\\n\\t\\t}\\n\\n\\t\\tif (key === lsKey) return;\\n\\n\\t\\tconst updates = JSON.parse(localStorage.getItem(lsKey)) || {};\\n\\n\\t\\t// newValue is null when localStorage.removeItem() is called.\\n\\t\\tif (event.newValue === null) {\\n\\t\\t\\tdelete updates[key];\\n\\n\\t\\t\\t// window.parent is the game itself. This code is executed in\\n\\t\\t\\t// an iframe without src which makes it the same context as it's parent\\n\\t\\t\\t// which makes it save to access the parent's properties.\\n\\t\\t\\twindow.parent.pokiKeysChanged.set(key, 'remove');\\n\\t\\t} else {\\n\\t\\t\\tupdates[key] = Date.now();\\n\\t\\t\\twindow.parent.pokiKeysChanged.set(key, 'set');\\n\\t\\t}\\n\\t\\tlocalStorage.setItem(lsKey, JSON.stringify(updates));\\n\\t} catch (e) {}\\n});\\n\\nfunction expire() {\\n\\tconst updates = JSON.parse(localStorage.getItem(lsKey)) || {};\\n\\tconst expireBefore = Date.now() - lifetime;\\n\\tvar removed = false;\\n\\n\\tObject.keys(updates).map(function(key) {\\n\\t\\tif (updates[key] < expireBefore) {\\n\\t\\t\\tlocalStorage.removeItem(key);\\n\\t\\t\\tdelete updates[key];\\n\\t\\t\\tremoved = true;\\n\\t\\t}\\n\\t});\\n\\n\\tif (removed) {\\n\\t\\tlocalStorage.setItem(lsKey, JSON.stringify(updates));\\n\\t}\\n}\\n\\ntry {\\n\\texpire();\\n} catch (e) {}\\n<\\/script>\"), e.contentWindow.document.close(), !window.location.hostname.endsWith(\"poki-gdn.com\") && tt.gameId)) {\n                    var t = document.createElement(\"iframe\");\n                    t.style.display = \"none\", t.src = \"https://\" + tt.gameId + \".poki-gdn.com/poki-savegame-store.html\", t.onload = function() {\n                        if (setInterval((function() {\n                                var e = [];\n                                window.pokiKeysChanged.forEach((function(t, i) {\n                                    \"set\" === t ? e.push([t, i, localStorage.getItem(i)]) : e.push([t, i])\n                                })), e.length > 0 && (t.contentWindow && t.contentWindow.postMessage({\n                                    type: \"store\",\n                                    data: e\n                                }, \"*\"), window.pokiKeysChanged.clear())\n                            }), 1e3), !localStorage.getItem(\"pokiMigrated\")) {\n                            for (var e = [], i = 0; i < localStorage.length; i++) {\n                                var n = localStorage.key(i);\n                                e.push([\"set\", n, localStorage.getItem(n)])\n                            }\n                            e.length > 0 && t.contentWindow && t.contentWindow.postMessage({\n                                type: \"store\",\n                                data: e\n                            }, \"*\"), localStorage.setItem(\"pokiMigrated\", \"1\")\n                        }\n                    }, document.body.appendChild(t)\n                }\n            } else document.addEventListener(\"DOMContentLoaded\", _e)\n        }\n        var xe = [\"AT\", \"BE\", \"BG\", \"HR\", \"CY\", \"CZ\", \"DK\", \"EE\", \"FI\", \"FR\", \"DE\", \"GR\", \"HU\", \"IE\", \"IT\", \"LV\", \"LT\", \"LU\", \"MT\", \"NL\", \"PL\", \"PT\", \"RO\", \"SK\", \"SI\", \"ES\", \"SE\", \"IS\", \"LI\", \"NO\"],\n            Ce = [\"US\"],\n            Te = [\"ZZ\"];\n\n        function Be(e) {\n            return xe.includes(e)\n        }\n\n        function Pe(e) {\n            return Te.includes(e)\n        }\n        var De = function(e, t, i, n) {\n                return new(i || (i = Promise))((function(r, a) {\n                    function o(e) {\n                        try {\n                            d(n.next(e))\n                        } catch (e) {\n                            a(e)\n                        }\n                    }\n\n                    function s(e) {\n                        try {\n                            d(n.throw(e))\n                        } catch (e) {\n                            a(e)\n                        }\n                    }\n\n                    function d(e) {\n                        var t;\n                        e.done ? r(e.value) : (t = e.value, t instanceof i ? t : new i((function(e) {\n                            e(t)\n                        }))).then(o, s)\n                    }\n                    d((n = n.apply(e, t || [])).next())\n                }))\n            },\n            Me = function(e, t) {\n                var i, n, r, a, o = {\n                    label: 0,\n                    sent: function() {\n                        if (1 & r[0]) throw r[1];\n "}
Tool:     36	this['state']!==_0x3c3093["RUNNING"]&&(this["reseted"]=!0x1,this["state"]===_0x3c3093['GAMEOVER']&&this["idle"](),_0x5084fa['a']["prepopulat"+'e'](),_0x51ee84['a']['refreshCac'+'he'](),this["hud"]&&this["hud"]["build"](),this["hero"]["init"](),this['state']=_0x3c3093["RUNNING"],this["reset"](),this['onRun']["run"](),this['playTheme'](),this['guard']&&this['guard']["run"](),this['hero']["run"](),_0x3bc802['a']['SDK']['gameplaySt'+'art'](),_0x3bc802['a']["sendCustom"+"Message"]("game","roundStart",{}),this["sfx"]["volume"](_0x17f00f['a']["volume"]));
    37	}async["runWithInt"+'ro'](){const _0x3ae7e9=_0xabd17f;
    38	var _0x1b3b19,_0x5bcfc8;
    39	if(this["reseted"]=!0x1,this["idle"](),_0x5084fa['a']["prepopulat"+'e'](),_0x51ee84['a']["refreshCac"+'he'](),_0x3bc802['a']['SDK']["gameplaySt"+"art"](),_0x3bc802['a']["sendCustom"+"Message"]("game",'roundStart',{}),this['playTheme'](),this["level"]['currentChu'+'nk']){for(const _0x469953 of this['level']['currentChu'+'nk']["fillerList"])_0x469953["build"]();
    40	}null===(_0x1b3b19=this["guard"])||void 0x0===_0x1b3b19||_0x1b3b19["scale"]['set'](0.01),await Object(_0x7e8577['a'])(),this["hero"]["playIntro"](),this["guard"]&&this["guard"]["playIntro"](),this["intro"]["play"](),null===(_0x5bcfc8=this["guard"])||void 0x0===_0x5bcfc8||_0x5bcfc8['scale']["set"](0x1),this["tutorial"]["enabled"]?this['level']['queueTutor'+"ial"]():(this['level']["queueChunk"](),this["level"]['queueChunk'](),this["level"]["queueChunk"]());
    41	}["runFromInt"+'ro'](){const _0x3ed014=_0xabd17f;
    42	this["reseted"]=!0x1,this["hud"]&&this["hud"]["build"](),this['guard']&&this['guard']["run"](),this["hero"]['run'](),this["camera"]["run"](),this['onRun']['run'](),this["state"]=_0x3c3093["RUNNING"];
    43	}['pause'](){const _0x831506=_0xabd17f;
    44	this["state"]===_0x3c3093["RUNNING"]&&(this["state"]=_0x3c3093["PAUSED"],this["onPause"]["run"](),_0x3bc802['a']["SDK"]["gameplaySt"+'op']());
    45	}["resume"](_0x2d05dc=0x0){const _0x12f599=_0xabd17f;
    46	this["state"]===_0x3c3093["PAUSED"]&&(_0x2d05dc?this["hud"]["runCountdo"+'wn'](_0x2d05dc,this['resume']['bind'](this)):(this["state"]=_0x3c3093["RUNNING"],this['onResume']["run"](),_0x3bc802['a']["SDK"]['gameplaySt'+'art']()));
    47	}async["gameover"](){const _0x442064=_0xabd17f;
    48	this['state']!==_0x3c3093["GAMEOVER"]&&(this["app"]["user"]["keys"]+=this["stats"]["keys"],this["app"]["user"]["save"](),this['stats']["keys"]=0x0,this['app']['sound']['volume'](0x0),_0x3bc802['a']["SDK"]["gameplaySt"+'op'](),this["app"]["sound"]["volume"](_0x17f00f['a']['volume']),this["camera"]["exitTunnel"](),this['app']["user"]['save'](),this["state"]=_0x3c3093["GAMEOVER"],this["hero"]['player']["stop"](),this['guard']&&this["guard"]["catchHero"](),this["onGameover"]["run"](),_0x3bc802['a']["sendCustom"+"Message"]("game","roundEnd",{}));
    49	}["paidReviva"+"lCost"](){const _0x1d68d2=_0xabd17f;
    50	return Math['pow'](0x2,this["paidReviva"+'ls']);
    51	}["revive"](_0xdc5f7f=0x0,_0x4aaae7=!0x1){const _0x3cc80c=_0xabd17f;
    52	this['state']!==_0x3c3093["RUNNING"]&&(this["hero"]["player"]["reset"](this["hero"]["body"]['z'],this["hero"]["body"]['x'],this['hero']["body"]['lane']),this["hero"]["active"]=!0x1,this["guard"]&&this["guard"]['reset'](),_0xdc5f7f?this["hud"]["runCountdo"+'wn'](_0xdc5f7f,()=>this["revive"](0x0,_0x4aaae7)):(_0x4aaae7?(this["app"]["user"]["keys"]-=this["paidReviva"+"lCost"](),this["app"]["user"]['keys']<0x0&&(this["app"]["user"]["keys"]=0x0),this["app"]["user"]["save"](),this["paidReviva"+'ls']+=0x1):this["freeReviva"+'ls']+=0x1,this['state']=_0x3c3093['RUNNING'],this['level']["removeObst"+"acles"](),this["hero"]["active"]=!0x0,this["hero"]["revive"](),this["onRevive"]["run"](),this["hero"]["player"]["run"](0x0),this["controller"]["show"](),this["guard"]&&this["guard"]["run"](),_0x3bc802['a']["SDK"]["gameplaySt"+"art"]()));
    53	}['playTheme'](){const _0x3108f4=_0xabd17f;
    54	this['playingThe'+'me']||(this["playingThe"+'me']=!0x0,this["sfx"]["volume"](_0x17f00f['a']["volume"]),this["sfx"]["playMusic"]("theme",{'loops':!0x0}));
    55	}["enterTunne"+'l'](){const _0x2da3f0=_0xabd17f;
    56	this["onEnterTun"+"nel"]["run"]();
    57	}['exitTunnel'](){this['onExitTunn'+'el']['run']();
    58	}get["profile"](){const _0x3ce49d=_0xabd17f;
    59	return{'deltaStep':this['delta'],'deltaSecs':this["deltaSecs"],'objects':this["allEntitie"+'s']["length"],'entities':this["level"]['entities']['length']};
    60	}["onLoadComp"+'lete'](){_0x51ee84['a']['refreshCac'+'he']();
    61	}}_0x1e367d(_0x3c3093,"IDLE",0x0),_0x1e367d(_0x3c3093,'RUNNING',0x1),_0x1e367d(_0x3c3093,"PAUSED",0x2),_0x1e367d(_0x3c3093,'GAMEOVER',0x3);
    62	},,,function(_0x48c425,_0x567ce0,_0x3026e7){'use strict';
    63	const _0x4d43f2=a0_0x4ca5;
    64	_0x3026e7['d'](_0x567ce0,'a',function(){return _0x1e03ac;
    65	}),_0x3026e7(0x9);
    66	var _0x10441d=_0x3026e7(0x4c);
    67	class _0x1e03ac{static["scaleGeome"+'try'](_0x63dc80,_0x1d0394=0x64){const _0x1c3052=_0x4d43f2,_0x4d5502=_0x63dc80["geometry"]?_0x63dc80["geometry"]['buffers'][0x0]:_0x63dc80['buffers'][0x0];
    68	if(!_0x4d5502["__scaled"]){_0x4d5502["__scaled"]=!0x0;
    69	for(const _0x2a2348 in _0x4d5502["data"])_0x4d5502['data'][_0x2a2348]*=_0x1d0394;
    70	}}static["entityChil"+"dren"](_0x4f7126){const _0x4d476e=_0x4d43f2;
    71	return(_0x4f7126['container']&&_0x4f7126['container']["children"]?_0x4f7126["container"]['children']:[])['slice'](0x0);
    72	}static["applyMap"](_0x3afc29,_0x266935,_0x451288){const _0x215ec5=_0x4d43f2;
    73	_0x3afc29["view3d"]&&_0x3afc29["view3d"]['material']&&(_0x3afc29["view3d"]["material"]["diffuseMap"]=_0x451288);
    74	const _0x544990=_0x1e03ac['entityChil'+"dren"](_0x3afc29);
    75	let _0x140380=_0x544990["length"];
    76	for(;
    77	_0x140380--;
    78	)_0x1e03ac['applyMap'](_0x544990[_0x140380],_0x266935,_0
Tool:     16	_0x1e099e["locked"]=!0x1;
    17	});
    18	};
    19	this["onPurchase"+"Functions"]={'characters':_0x26829a,'outfits':_0x26829a,'boosts':_0x208b0b=>{const _0x3356ff=_0x33c5d7,_0x223447=_0x1fffb9["user"]["shopSettin"+'gs']["purchased"]["boosts"],_0x5e0c64=_0x208b0b["subType"];
    20	if(_0x208b0b['upgradeCou'+'nter']++,"consumable"+'s'===_0x5e0c64){const _0x435f67=_0x208b0b;
    21	"mysteryBox"===_0x435f67['id']?(_0x1fffb9['game']["missions"]['addStat'](0x1,"mission-bu"+"y-mystery"),_0x1fffb9['nav']["toPrizeScr"+"een"]()):_0x223447["consumable"+'s'][_0x435f67['id']]++;
    22	}else{var _0x458db6;
    23	const _0x347eba=_0x208b0b;
    24	_0x347eba["cost"]=(null===(_0x458db6=_0x347eba["levels"][_0x208b0b["upgradeCou"+"nter"]])||void 0x0===_0x458db6?void 0x0:_0x458db6["cost"])||-0x1,_0x223447["permanents"][_0x347eba['id']]++;
    25	}},'boards':_0x1d4e87=>{const _0x25b735=_0x33c5d7;
    26	var _0x547d65;
    27	const _0x380ef0=_0x1fffb9["user"]["shopSettin"+'gs']["purchased"]["boards"];
    28	_0x1d4e87["purchased"]=!0x0,null===(_0x547d65=_0x1d4e87["powerups"])||void 0x0===_0x547d65||_0x547d65['forEach'](_0x4e65ff=>{const _0x3ba02d=_0x25b735;
    29	_0x4e65ff["locked"]=!0x1;
    30	});
    31	const _0x3891b0=_0x1d4e87['boardId']?_0x1d4e87["boardId"]+'~'+_0x1d4e87['id']:_0x1d4e87['id'];
    32	_0x380ef0["push"](_0x3891b0);
    33	}};
    34	}['init'](){const _0x59c42d=_0x9410d8;
    35	this['setupChara'+"cterData"](),this["setupBoard"+'Data'](),this["setupBoost"+"Data"]();
    36	}["setupChara"+"cterData"](){const _0x54f6b4=_0x9410d8,_0x4647c9=_0x1fffb9["data"]['getAvailab'+"leCharacte"+'rs'](),{characters:_0x545c42,outfits:_0x38582d}=_0x1fffb9['user']["shopSettin"+'gs']["purchased"];
    37	_0x4647c9['forEach'](_0x29b576=>{const _0x1d51de=_0x54f6b4,_0x49e89c=this['extractCha'+"racterData"](_0x29b576,"characters");
    38	_0x49e89c["outfits"]=[];
    39	const _0x4c825f=_0x545c42["indexOf"](_0x49e89c['id'])>=0x0;
    40	_0x49e89c['purchased']=_0x4c825f;
    41	for(let _0x52081a=0x0;
    42	_0x52081a<_0x29b576["outfits"]["length"];
    43	_0x52081a++){const _0x268801=_0x29b576["outfits"][_0x52081a],_0x2f26e1=this["extractCha"+'racterData'](_0x268801,"outfits");
    44	if(!_0x268801["available"])continue;
    45	_0x2f26e1["locked"]=!_0x4c825f;
    46	const _0x237f05=_0x2f26e1;
    47	_0x237f05['purchased']=_0x38582d['indexOf'](_0x237f05['id'])>=0x0,_0x49e89c["outfits"]["push"](_0x237f05);
    48	}this['characters']['push'](_0x49e89c);
    49	});
    50	}["setupBoard"+"Data"](){const _0x30c723=_0x9410d8,_0x24eadf=_0x1fffb9["data"]["getAvailab"+'leBoards'](),_0x44af7c=_0x1fffb9["user"]["shopSettin"+'gs']['purchased']["boards"];
    51	_0x24eadf["forEach"](_0x3f12ba=>{const _0x2e0bd1=_0x30c723,_0x18ae63=_0x44af7c["indexOf"](_0x3f12ba['id'])>=0x0;
    52	_0x3f12ba["purchased"]=_0x18ae63,_0x3f12ba["type"]="boards";
    53	for(let _0x2d4e00=0x0;
    54	_0x2d4e00<_0x3f12ba['powerups']["length"];
    55	_0x2d4e00++){const _0x303261=_0x3f12ba["powerups"][_0x2d4e00];
    56	_0x303261["available"]&&(_0x303261["locked"]=!_0x18ae63,_0x303261["boardId"]=_0x3f12ba['id'],_0x303261["purchased"]=_0x44af7c["indexOf"](_0x3f12ba['id']+'~'+_0x303261['id'])>=0x0,_0x303261["type"]="boards");
    57	}this["boards"]['push'](_0x3f12ba);
    58	});
    59	}["extractCha"+"racterData"]({id:_0xe58525,cost:_0x2b1b4e,currency:_0x28be76,purchased:_0x5aab7b},_0x2d0548){return{'id':_0xe58525,'currency':_0x28be76,'cost':_0x2b1b4e,'type':_0x2d0548,'purchased':_0x5aab7b};
    60	}["setupBoost"+"Data"](){const _0x5c4702=_0x9410d8,_0x215beb=_0x1fffb9["data"]["getAvailab"+"leBoostsDa"+'ta'](),_0xd948d2=_0x215beb["permanents"],_0x540b94=_0x215beb["consumable"+'s'];
    61	this["boosts"]={'consumables':_0x540b94["map"](_0x27a821=>(_0x27a821["upgradeCou"+"nter"]=_0x1fffb9['user']["boosts"]['consumable'+'s'][_0x27a821['id']],_0x27a821["maxUpgrade"]=0x3e7,_0x27a821['type']='boosts',_0x27a821["subType"]='consumable'+'s',_0x27a821["descriptio"+'n']='mysteryBox'===_0x27a821['id']?'':_0x27a821['id']+('-descripti'+'on'),_0x27a821)),'permanents':_0xd948d2["map"](_0x3dbd32=>{const _0x282b41=_0x5c4702;
    62	var _0x5b1b9c;
    63	const _0x4ce9d4=_0x1fffb9["user"]["boosts"]["permanents"][_0x3dbd32['id']];
    64	return _0x3dbd32["upgradeCou"+'nter']=_0x4ce9d4,_0x3dbd32["cost"]=(null===(_0x5b1b9c=_0x3dbd32["levels"][_0x4ce9d4])||void 0x0===_0x5b1b9c?void 0x0:_0x5b1b9c["cost"])||-0x1,_0x3dbd32["maxUpgrade"]=_0x3dbd32["levels"]["length"],_0x3dbd32["type"]="boosts",_0x3dbd32["subType"]='permanents',_0x3dbd32["descriptio"+'n']=_0x3dbd32['id']+('-descripti'+'on'),_0x3dbd32;
    65	})};
    66	}async["purchase"](_0x393006){const _0x1752fa=_0x9410d8,_0x1f9237=this['canBuy'](_0x393006);
    67	if(_0x1f9237){var _0x280dc7,_0x4e9867;
    68	const _0x5c69aa=_0x393006["type"];
    69	_0x1fffb9["user"][_0x393006["currency"]]-=_0x393006["cost"],null===(_0x280dc7=(_0x4e9867=this['onPurchase'+"Functions"])[_0x5c69aa])||void 0x0===_0x280dc7||_0x280dc7["call"](_0x4e9867,_0x393006),_0x1fffb9["user"]['save']();
    70	}return _0x1f9237;
    71	}["canBuy"](_0x101b8c){const _0x13503c=_0x9410d8;
    72	let _0x1c5c68=!0x0;
    73	if("boosts"===_0x101b8c["type"]){const _0x3e4643=_0x101b8c;
    74	_0x1c5c68=_0x3e4643['upgradeCou'+"nter"]<_0x3e4643["maxUpgrade"];
    75	}return _0x101b8c["cost"]<=_0x1fffb9["user"][_0x101b8c["currency"]]&&_0x1c5c68;
    76	}}var _0x49a734=_0x2193f6(0xc0),_0x2f2564=_0x2193f6(0x3f),_0x67cd99=_0x2193f6(0x2b),_0x3bcca3=_0x2193f6(0xb),_0x1ba025=_0x2193f6(0x6);
    77	function _0x5a84d1(_0x5aee51,_0x33b59c,_0x2ad4a5){const _0x375e66=_0x9410d8;
    78	return _0x
Tool:     16	_0x556f90(this,'id',void 0x0),_0x556f90(this,"tiers",void 0x0),this['id']=_0x33b314;
    17	const _0xd67214={'goal':0x1/0x0,'reward':0x0};
    18	this["tiers"]=[_0x4e66ad["bronze"],_0x4e66ad['silver'],_0x4e66ad['gold'],_0x4e66ad["diamond"],_0xd67214];
    19	}["setup"](){}['afterColle'+'ct'](){}["getCurrent"+"Goal"](){const _0x3c9120=_0x9410d8,_0x26e251=this['getProgres'+'sData']();
    20	return this["tiers"][_0x26e251["tier"]]["goal"];
    21	}["getCurrent"+"Reward"](){const _0xda1cb2=_0x9410d8,_0x408d72=this['getProgres'+"sData"]();
    22	return this['tiers'][_0x408d72["tier"]]["reward"];
    23	}['getCurrent'+"Tier"](){const _0x16d1b9=_0x9410d8;
    24	return this["getProgres"+"sData"]()["tier"];
    25	}["getProgres"+"sData"](){const _0x4a2623=_0x9410d8;
    26	return _0x1fffb9["awards"]['store']["getProgres"+'s'](this['id']);
    27	}['getProgres'+"sRatio"](){const _0x45e4b5=_0x9410d8;
    28	if(this['allTiersCo'+"mpleted"]())return 0x1;
    29	const _0x3a02ec=this['getProgres'+"sData"](),_0x567d26=this["tiers"][_0x3a02ec['tier']];
    30	return Math["min"](_0x3a02ec["value"],_0x567d26["goal"])/_0x567d26["goal"];
    31	}["getProgres"+"sValue"](){const _0xc641d=_0x9410d8;
    32	return this["getProgres"+"sData"]()["value"];
    33	}["setProgres"+"Value"](_0x233315){const _0x5168dc=_0x9410d8;
    34	if(this["isReadyToC"+"ollect"]()||this["allTiersCo"+"mpleted"]())return;
    35	const _0x1e963a=this["getProgres"+"sData"](),_0x4a2c38=this["tiers"][_0x1e963a['tier']];
    36	_0x233315=Math["min"](_0x233315,_0x4a2c38["goal"]),_0x1e963a["value"]!==_0x233315&&(_0x1e963a['value']=_0x233315,_0x1fffb9['awards']["store"]["save"](),_0x233315&&this["isReadyToC"+"ollect"]()&&!this["allTiersCo"+"mpleted"]()&&this["showNotifi"+'cation']());
    37	}["addProgres"+'Value'](_0x54b669){const _0x200dcc=_0x9410d8;
    38	this["setProgres"+"Value"](this["getProgres"+"sValue"]()+_0x54b669);
    39	}["isReadyToC"+"ollect"](){const _0x1cc129=_0x9410d8;
    40	return!this["allTiersCo"+"mpleted"]()&&this["getProgres"+"sRatio"]()>=0x1;
    41	}["collect"](){const _0x519366=_0x9410d8;
    42	if(this["allTiersCo"+"mpleted"]())return;
    43	_0x1fffb9['awards']["awardPlaye"+'r'](this["getCurrent"+"Reward"]());
    44	const _0x45b5b3=this['getProgres'+"sData"]();
    45	_0x45b5b3["value"]=0x0,_0x45b5b3["tier"]+=0x1,_0x1fffb9["awards"]["store"]["save"](),this["afterColle"+'ct']();
    46	}['allTiersCo'+"mpleted"](){const _0x47f5c1=_0x9410d8;
    47	return this['getProgres'+"sData"]()["tier"]===_0x2dc611['COMPLETED'];
    48	}["showNotifi"+'cation'](){const _0x4d5301=_0x9410d8;
    49	_0x1fffb9["notificati"+'on']['append']({'text':_0x162211['b']["translate"](this['id'])+'\x0a'+_0x162211['b']["translate"]("award-comp"+"lete"),'icon':"spraycan-b"+'ig-'+_0x464bfb[this['getCurrent'+'Tier']()]+'.png'});
    50	}}class _0x1c5914 extends _0xf604db{["setup"](){const _0x2fd536=_0x9410d8;
    51	_0x1fffb9["nav"]["onGameplay"+"Finish"]["add"](this["onGameplay"+"Finish"],this);
    52	}["onGameplay"+"Finish"](){const _0x5f165d=_0x9410d8,_0x5f2441=this["getProgres"+"sData"](),_0x5060bc=this["tiers"][_0x5f2441["tier"]];
    53	_0x1fffb9['game']['state']===_0x5727f4['a']['GAMEOVER']&&_0x1fffb9["game"]["stats"]['coins']===_0x5060bc["goal"]&&this["setProgres"+"Value"](_0x5060bc["goal"]);
    54	}}class _0x2fa0eb extends _0xf604db{["setup"](){const _0x1255c9=_0x9410d8;
    55	_0x1fffb9['game']["missions"]["onComplete"+"Mission"]["add"](this["onComplete"+"Mission"],this);
    56	}["onComplete"+"Mission"](){const _0x40ffdc=_0x9410d8;
    57	this["addProgres"+'Value'](0x1);
    58	}}class _0xe8ca1e extends _0xf604db{constructor(..._0x5079b8){const _0x2a47aa=_0x9410d8;
    59	var _0x2c4640,_0xac23bc,_0x19b79f;
    60	super(..._0x5079b8),_0x19b79f=0x0,(_0xac23bc='accumulate'+'d')in(_0x2c4640=this)?Object['defineProp'+"erty"](_0x2c4640,_0xac23bc,{'value':_0x19b79f,'enumerable':!0x0,'configurable':!0x0,'writable':!0x0}):_0x2c4640[_0xac23bc]=_0x19b79f;
AI: 新增原文证据显示：奖励广告先发给父iframe，父页结果返回后仍调用一次Poki内部广告请求，业务Promise要等其完成；“complete”埋点也不等于奖励已到账。另已定位多store顺序保存、Poki条件性存档同步和暂停/恢复计数，正在整理接口契约与正常异常验收矩阵。[{'name': 'write_file', 'args': {'file_path': '/scripts/r5-index.mjs', 'content': "import fs from 'node...(argument truncated)"}, 'id': 'call_zZGo3Y9MRPNGzW7EpLlmKSF9', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-index.mjs
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-index.mjs', 'timeout_seconds': 180}, 'id': 'call_zGJNxilzJbZ2rDBpEKYt8hQL', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-index.mjs", "exit_code": 1, "output": "file:///root/dev/game-agent/game_agent/games/582a5a298ade4cd3893f1ab67d6e84c8/scripts/r5-index.mjs:1\nimport fs from 'node...(argument truncated)\n               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^\n\nSyntaxError: Invalid or unexpected token\n    at compileSourceTextModule (node:internal/modules/esm/utils:346:16)\n    at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:110:18)\n    at #translate (node:internal/modules/esm/loader:559:20)\n    at afterLoad (node:internal/modules/esm/loader:612:29)\n    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:617:12)\n    at #createModuleJob (node:internal/modules/esm/loader:640:36)\n    at #getJobFromResolveResult (node:internal/modules/esm/loader:353:34)\n    at ModuleLoader.getModuleJobForImport (node:internal/modules/esm/loader:321:41)\n    at async onImport.tracePromise.__proto__ (node:internal/modules/esm/loader:680:25)\n\nNode.js v22.23.3\n", "attempt": 1, "source_before": "4103db03f916b7ffc854ce20b466d96bebf5aa8fe699c94f95603e1cc573ba11", "source_after": "4103db03f916b7ffc854ce20b466d96bebf5aa8fe699c94f95603e1cc573ba11", "changed_paths": []}
AI: [{'name': 'read_file', 'args': {'file_path': '/scripts/r5-index.mjs', 'offset': 0, 'limit': 10}, 'id': 'call_zNYFKhMnOqLdIh8zn2ZbQOY0', 'type': 'tool_call'}]
Tool:      1	import fs from 'node...(argument truncated)
AI: [{'name': 'edit_file', 'args': {'file_path': '/scripts/r5-index.mjs', 'old_string': "import fs from 'node...(argument truncated)", 'new_string': 'import fs from \'node:fs\';import crypto from \'node:crypto\';const dir=\'evidence/r5\',J=p=>JSON.parse(fs.readFileSync(p,\'utf8\')),sha=b=>crypto.createHash(\'sha256\').update(b).digest(\'hex\');function save(p,o){fs.writeFileSync(p,JSON.stringify(o,null,2));}function table(p,items){save(p+\'.json\',{scope:\'R5静态取证或候选设计，非运行验证\',items});const keys=[...new Set(items.flatMap(Object.keys))];fs.writeFileSync(p+\'.csv\',keys.join(\',\')+\'\\n\'+items.map(x=>keys.map(k=>\'"\'+String(typeof x[k]===\'object\'?JSON.stringify(x[k]):x[k]??\'\').replaceAll(\'"\',\'""\')+\'"\').join(\',\')).join(\'\\n\')+\'\\n\');}const slices=J(dir+\'/slices.json\').items;function E(id){const x=slices.find(x=>x.id===id);return {source:x.source,sha256:x.source_sha256,char_start:x.char_start,char_end:x.char_end,slice:x.slice,level:x.tag===\'S\'?\'STATIC_DERIVED\':\'STATIC_ORIGINAL\'};}const rows=[];function add(id,owner,direction,input,output,evidence,risk){rows.push({id,owner,direction,input,output,evidence,risk,status:\'STATIC_NOT_RUNTIME\'});}\nadd(\'H01\',\'index/gameInit\',\'host→h5sdk\',\'init(旧业务ID,空字符串×4,ga/adsence)\',\'callback→athenaSend/adConfig/preroll\',{source:\'reference-inputs/index.html\',lines:\'124–151\'},\'旧ID仅取证不可复制；正式AHA SDK未提供\');\nadd(\'H02\',\'index bootstrap\',\'parent→iframe\',\'a_bridge存在性、window.load\',\'iframe.src=game.html\',{source:\'reference-inputs/index.html\',lines:\'118–122,204–211\'},\'不是AHA桥版本或握手证明；h5sdk缺失无catch\');\nadd(\'H03\',\'index message next\',\'iframe→h5sdk\',\'字符串next\',\'adBreak type next；500ms解除gate\',{source:\'reference-inputs/index.html\',lines:\'152–165\'},\'无终态回传，500ms不是真实广告间隔\');\nadd(\'H04\',\'index message reward\',\'iframe→h5sdk→iframe\',\'reward\',\'viewed→rewardSuccess；dismissed→rewardDismissed；其他→rewardFailed\',{source:\'reference-inputs/index.html\',lines:\'166–189\'},\'未见requestId/source/origin校验及超时；仅代码质量审阅\');\nadd(\'H05\',\'User.score/index\',\'game→host\',\'reportScore params={points,resultType:0}\',\'reportGamePointsOrGameResult(params)\',E(\'game-lifecycle\'),\'setter由R3 user-final.txt:43–46补证；不是远端接收证明\');\nadd(\'H06\',\'Poki stub\',\'boot→Poki\',\'init/setDebug/加载事件队列\',\'script.onload dequeue\',{source:\'reference-inputs/poki-sdk.js\',lines:\'1\'},\'无script.onerror；默认core版本v2.234.2，kids变体包内缺失\');\nadd(\'H07\',\'initPokiSDK\',\'boot→game\',\'init Promise成功或reject\',\'adBlockerOn=false/true；两种终态都initApp\',{source:\'reference-inputs/js/boot.js\',lines:\'14–51\'},\'Promise不终结时无超时；缺SDK直接放行\');\nadd(\'H08\',\'SDK wrapper _0x2a0b17\',\'game→Poki\',\'commercialBreak/rewardedBreak\',\'onBreakStart、resolved后onBreakComplete\',E(\'sdk-wrapper\'),\'无catch/finally；fallback thenable同步，不是原生Promise\');\nadd(\'H09\',\'patched Poki rewardedBreak\',\'game→parent→Poki\',\'reward；结果flag\',\'rewardResult设置回调，内部requestAd onFinish才resolve(flag)\',E(\'poki-reward\'),\'父页结果不是业务最终完成；单全局resolver；内部完成不校验rewardAllowed\');\nadd(\'H10\',\'Poki result listener\',\'parent→game\',\'rewardSuccess/rewardDismissed/rewardFailed\',\'true/false/false+英文showMessage\',E(\'poki-result\'),\'无resolver存在检查、来源校验、请求关联\');\nadd(\'H11\',\'SDK customEvent/sendCustomMessage\',\'game→Poki/parent\',\'noun/verb/data\',\'pokiMessageEvent/pokiTrackingCustom\',E(\'sdk-wrapper\'),\'rewardedBreak complete表示then解决，不表示true或保存成功\');\nadd(\'H12\',\'Game lifecycle\',\'game→Poki\',\'run/intro/resume/revive；pause/gameover\',\'gameplayStart/Stop、game roundStart/End\',E(\'game-lifecycle\'),\'intro与resume均计start，不能当独立完整局数\');\nadd(\'H13\',\'VisibilityPlugin/Game\',\'document→game\',\'visibilitychange；onBlur/onFocus\',\'plugin Signal；Game blur暂停，focus只清标记\',E(\'app-visibility\'),\'完整订阅接线未闭合；宿主返回不应强制自动跑\');\nadd(\'H14\',\'Button/Keyboard\',\'SDK→input\',\'onBreakStart/Complete\',\'blockEvents/enabled切换\',E(\'button-break\'),\'拒绝或挂起会阻止恢复候选；keyboard-break补证\');\nadd(\'H15\',\'Poki store migration\',\'local→remote iframe\',\'site_id判定→_e；gameId条件\',\'store data；1秒批量；pokiMigrated\',E(\'poki-migration\'),\'全origin键候选，postMessage后清队列/标迁移，无服务端ACK证据\');\nadd(\'H16\',\'DeepStore/User\',\'game→storage\',\'Game/Shop/Character/BoardSettings\',\'localStorage→sessionStorage→cookie30天\',E(\'storage\'),\'saved/onChange在setItem后；多个store非事务\');\nadd(\'H17\',\'Poki leaderboard\',\'game→Poki\',\'getLeaderboard/sendHighscore\',\'Promise.resolve([])/空函数\',{source:\'reference-inputs/poki-sdk-core-v2.234.2.js\',char_start:213900,char_end:214900},\'game.html leaderboard=mockup；不是线上排名\');table(\'host_interface_inventory\',rows);\nconst callers=J(dir+\'/literal-symbols.json\').items.filter(x=>[\'rewardedBreak\',\'commercialBreak\',\'gameLoadingFinished\',\'customEvent\',\'gameplayStart\',\'gameplayStop\'].includes(x.value)&&x.char>100000&&x.char<482000);save(dir+\'/business-callers.json\',{items:callers});const F=J(\'file_manifest.json\').entries;const urls=J(dir+\'/surface-hits.json\').hits.filter(x=>x.term===\'URL\');table(\'external_resource_index\',urls.map((x,i)=>({id:\'URL\'+i,source:x.source,char:x.char,line:x.line,level:x.level,value:x.value,network:\'NOT_OBSERVED\',context:x.context})));save(dir+\'/original-identity.json\',{archive_sha256:\'2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2\',entries:F.length,uncompressed_bytes:F.reduce((n,x)=>n+x.size,0),zip_bytes_source:\'用户提供25858646，未复算\',md5_source:\'用户提供b33954542af328fcd66a9c2276a99488，未复算\'});console.log(JSON.stringify({interfaces:rows.length,urls:urls.length,callers:callers.length}));', 'replace_all': False}, 'id': 'call_DjL1oOLlEPA8X8E91Evj2zOh', 'type': 'tool_call'}]
Tool: Successfully replaced 1 instance(s) of the string in '/scripts/r5-index.mjs'
AI: [{'name': 'run_validation', 'args': {'command': 'node scripts/r5-index.mjs', 'timeout_seconds': 180}, 'id': 'call_qm8a5UuNV8LPKMrnOKcnl1oB', 'type': 'tool_call'}]
Tool: {"command": "node scripts/r5-index.mjs", "exit_code": 0, "output": "{\"interfaces\":17,\"urls\":0,\"callers\":10}\n", "attempt": 1, "source_before": "799e02919d08458fd7d121b09c418469180c7a0b87797d5ba0eff43ec439232c", "source_after": "3c5348f5b2749c289c56bc310596cd17f3c68e6793d806d1d345eef00656ab9c", "changed_paths": ["host_interface_inventory.csv", "external_resource_index.csv", "host_interface_inventory.json", "external_resource_index.json", "evidence/r5/business-callers.json", "evidence/r5/original-identity.json"]}
AI: [{'name': 'read_file', 'args': {'file_path': '/scripts/r5-probe.mjs', 'offset': 0, 'limit': 40}, 'id': 'call_IWRS1MRZas5PJvjjRV833zNv', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/evidence/r5/surface-hits.json', 'offset': 0, 'limit': 15}, 'id': 'call_4D9sBeMiimBMIMEk7m4sBuBI', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/progression_economy_config.json', 'offset': 0, 'limit': 60}, 'id': 'call_IL2leaENDUXgPWT5rYNh6u4a', 'type': 'tool_call'}, {'name': 'read_file', 'args': {'file_path': '/gameplay_config_index.json', 'offset': 0, 'limit': 40}, 'id': 'call_XBZVi7f00FCNnvgtSgFneCvb', 'type': 'tool_call'}]
Tool:      1	import fs from 'node:fs';import crypto from 'node:crypto';
     2	const dir='evidence/r5';fs.mkdirSync(dir,{recursive:true});const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
     3	function walk(p=''){return fs.readdirSync(p||'.',{withFileTypes:true}).flatMap(e=>{const f=p?p+'/'+e.name:e.name;if(e.isDirectory())return ['conversation_history','evidence/r5','releases/r4-portable-check'].includes(f)?[]:walk(f);return f.startsWith('scripts/r5-')||f==='scripts/validate-r5-analysis.mjs'?[]:[f];});}
     4	if(!fs.existsSync(dir+'/baseline.json')){fs.writeFileSync(dir+'/baseline.json',JSON.stringify(Object.fromEntries(walk().map(f=>[f,sha(fs.readFileSync(f))])),null,2));fs.copyFileSync('workflow/prototype.md',dir+'/workflow-before-R5.md');}
     5	const files={S:'evidence/index.static-decoded.txt',D:'reference-inputs/js/dependencies.bundle.js',P:'reference-inputs/poki-sdk-core-v2.234.2.js',H:'reference-inputs/index.html',B:'reference-inputs/js/boot.js',L:'reference-inputs/js/loading.js'};
     6	const terms=['rewardedBreak','commercialBreak','rewardSuccess','rewardDismissed','rewardFailed','postMessage','addEventListener','customEvent','gameplayStart','gameplayStop','gameLoadingFinished','happyTime','adConsent','rewardedBr','visibilitychange','pagehide','beforeunload','WordHunt','wordHunt','Leaderboard','setConsent','localStorage','sessionStorage','sendBeacon','XMLHttpRequest','fetch(','https://','http://'];const hits=[];
     7	for(const [tag,f]of Object.entries(files)){const s=fs.readFileSync(f,'utf8');for(const term of terms){let p=-1,count=0;while((p=s.indexOf(term,p+1))>=0){count++;if(count<=100)hits.push({tag,source:f,source_sha256:sha(fs.readFileSync(f)),term,char:p,byte:Buffer.byteLength(s.slice(0,p)),line:s.slice(0,p).split('\n').length,context:s.slice(Math.max(0,p-250),p+850)});}if(count>100)hits.push({tag,term,total:count,truncated:true});}}
     8	fs.writeFileSync(dir+'/surface-hits.json',JSON.stringify({scope:'只读字面检索，非AST和动态调用证明',hits},null,2));
     9	let browser;try{await import('playwright');browser={status:'AVAILABLE_NOT_LAUNCHED'};}catch(e){browser={status:'BLOCKED',code:e.code,reason:'原型纯分析阶段没有允许的浏览器依赖准备工具；未执行原包、未启动Chromium'};}fs.writeFileSync(dir+'/runtime-capability.json',JSON.stringify({attempt:1,node:process.version,browser,aha_sdk:'NOT_PROVIDED',external_requests:'NONE',payment_account_ads:'NOT_EXECUTED'},null,2));
    10	console.log(JSON.stringify({baseline_files:Object.keys(JSON.parse(fs.readFileSync(dir+'/baseline.json'))).length,hits:hits.length,browser},null,2));
Tool:      1	{
     2	  "scope": "只读字面检索，非AST和动态调用证明",
     3	  "hits": [
     4	    {
     5	      "tag": "S",
     6	      "source": "evidence/index.static-decoded.txt",
     7	      "source_sha256": "f7b1e9e4cb22cdbf2bd8700aa2da18eb020155ebb436910c195099e2d63d321f",
     8	      "term": "postMessage",
     9	      "char": 442917,
    10	      "byte": 442918,
    11	      "line": 1,
    12	      "context": "0x9410d8;return this[\"_score\"];}set[\"score\"](_0xc34003){const _0x563922=_0x9410d8;_0xc34003!==this[_0x563922(6629)]&&(this._score=_0xc34003,_0xc34003>this.gameSettings.highscore&&(this[_0x563922(3743)+'gs'][_0x563922(5873)]=_0xc34003)),window.parent.postMessage({command:'reportScore',params:{points:_0xc34003,resultType:0}},'*');}get[\"highscore\"](){const _0x25b48b=_0x9410d8;return this['gameSettin'+'gs'][\"highscore\"];}set[\"highscore\"](_0x5b727e){const _0x402b10=_0x9410d8;this['gameSettin'+'gs'][\"highscore\"]=_0x5b727e;}get[\"name\"](){const _0x58484c=_0x9410d8;return this[\"gameSettin\"+'gs'][\"name\"];}set[\"name\"](_0x94b8fe){const _0x4ba40e=_0x9410d8;this[\"gameSettin\"+'gs'][\"name\"]=_0x94b8fe;}get[\"muted\"](){const _0x1c8c36=_0x9410d8;return this[\"gameSettin\"+'gs'][\"muted\"];}set[\"muted\"](_0x4cf7ca){const _0x449105=_0x9410d8;_0x4cf7ca!==this[\"muted\"]&&(this[\"gameSettin\"+'gs']['muted']=_0x4cf7ca);}get[\"tutorial\"](){const _0x29e65f=_0x9410d8;return this[\"gameSettin\"+'gs'][\"tutorial\"];}set[\"tutorial\"](_0x11d37b){const _0x17fdb0=_0x9410d8;_0x11d37b!==this[\"tutorial\"]&&(this['gameSettin'+'gs']['tut"
    13	    },
    14	    {
    15	      "tag": "S",
Tool:      1	{
     2	  "scope": "88788 R3静态配置与实际消费者；不改游戏",
     3	  "chance_tables": [
     4	    {
     5	      "type": "mini-mystery-box",
     6	      "entry": 1,
     7	      "count": 13,
     8	      "sum_weights": 100.02000000000001,
     9	      "source_char": 622366,
    10	      "consumer": "_0x5111cb S578530..579800 -> Chance.weighted D776993",
    11	      "rows": [
    12	        {
    13	          "type": "hoverboard",
    14	          "amount": 1,
    15	          "chance": 10.67,
    16	          "index": 0,
    17	          "probability": 0.10667866426714656,
    18	          "probability_kind": "静态条件分布，正权重且均匀random假设；不是观测频率"
    19	        },
    20	        {
    21	          "type": "hoverboard",
    22	          "amount": 2,
    23	          "chance": 9.33,
    24	          "index": 1,
    25	          "probability": 0.09328134373125374,
    26	          "probability_kind": "静态条件分布，正权重且均匀random假设；不是观测频率"
    27	        },
    28	        {
    29	          "type": "hoverboard",
    30	          "amount": 3,
    31	          "chance": 8,
    32	          "index": 2,
    33	          "probability": 0.07998400319936012,
    34	          "probability_kind": "静态条件分布，正权重且均匀random假设；不是观测频率"
    35	        },
    36	        {
    37	          "type": "keys",
    38	          "amount": 1,
    39	          "chance": 2.4,
    40	          "index": 3,
    41	          "probability": 0.023995200959808036,
    42	          "probability_kind": "静态条件分布，正权重且均匀random假设；不是观测频率"
    43	        },
    44	        {
    45	          "type": "keys",
    46	          "amount": 2,
    47	          "chance": 0.27,
    48	          "index": 4,
    49	          "probability": 0.0026994601079784043,
    50	          "probability_kind": "静态条件分布，正权重且均匀random假设；不是观测频率"
    51	        },
    52	        {
    53	          "type": "headstart",
    54	          "amount": 1,
    55	          "chance": 0.67,
    56	          "index": 5,
    57	          "probability": 0.00669866026794641,
    58	          "probability_kind": "静态条件分布，正权重且均匀random假设；不是观测频率"
    59	        },
    60	        {
Tool:      1	{
     2	  "source": "evidence/runtime-memory/embedded-configs.json",
     3	  "items": [
     4	    {
     5	      "index": 0,
     6	      "char_offset": 611668,
     7	      "kind": "array",
     8	      "count": 16,
     9	      "keys": [
    10	        "0",
    11	        "1",
    12	        "2",
    13	        "3",
    14	        "4",
    15	        "5",
    16	        "6",
    17	        "7",
    18	        "8",
    19	        "9",
    20	        "10",
    21	        "11",
    22	        "12",
    23	        "13",
    24	        "14",
    25	        "15"
    26	      ],
    27	      "data": [
    28	        {
    29	          "id": "hoverboard",
    30	          "colors": [
    31	            "#3689be",
    32	            "#0e3650"
    33	          ],
    34	          "texture": "board-hoverboard-tex",
    35	          "root": "board_default",
    36	          "features": [
    37	            "board_default_base"
    38	          ],
    39	          "available": true,
    40	          "purchased": false,
AI: [{'name': 'edit_file', 'args': {'file_path': '/scripts/r5-index.mjs', 'old_string': "const urls=J(dir+'/surface-hits.json').hits.filter(x=>x.term==='URL');", 'new_string': 'const urls=J(dir+\'/surface-hits.json\').hits.filter(x=>[\'https://\',\'http://\'].includes(x.term)).map(x=>({...x,value:x.context.slice(250).match(/^https?:\\/\\/[^\\s"\'<>\\\\]+/)?.[0]??x.context.match(/https?:\\/\\/[^\\s"\'<>\\\\]+/)?.[0]??x.term,level:x.tag===\'S\'?\'STATIC_DERIVED\':\'STATIC_ORIGINAL\'}));', 'replace_all': False}, 'id': 'call_lkYyXsxVpS7QeEAYb5LRN96c', 'type': 'tool_call'}]
Tool: Successfully replaced 1 instance(s) of the string in '/scripts/r5-index.mjs'
AI: [{'name': 'write_file', 'args': {'file_path': '/scripts/r5-ops-index.mjs', 'content': 'import fs from \'node:fs\';const J=p=>JSON.parse(fs.readFileSync(p,\'utf8\')),save=(p,o)=>fs.writeFileSync(p,JSON.stringify(o,null,2));function table(p,items){save(p+\'.json\',{scope:\'独立候选开发设计，不是原包已实现配置/事件\',items});const keys=[...new Set(items.flatMap(Object.keys))];fs.writeFileSync(p+\'.csv\',keys.join(\',\')+\'\\n\'+items.map(x=>keys.map(k=>\'"\'+String(typeof x[k]===\'object\'?JSON.stringify(x[k]):x[k]??\'\').replaceAll(\'"\',\'""\')+\'"\').join(\',\')).join(\'\\n\')+\'\\n\');}const events=[[\'host_exposure\',\'宿主\',\'可见磁贴曝光\',\'exposureId\',\'仅正式宿主提供，不以iframe加载推算\'],[\'cold_start\',\'入口\',\'新会话启动\',\'sessionId\',\'cacheState/startMode\'],[\'load_ready\',\'资源/界面\',\'可交互首屏\',\'sessionId\',\'非全部资源完成\'],[\'first_action\',\'输入\',\'首个接受的真实输入\',\'sessionId\',\'inputType，非程序回调\'],[\'tutorial_step\',\'教程\',\'提示/接受动作/完成\',\'sessionId+stepId+phase\',\'stepId/phase\'],[\'run_start\',\'Game\',\'新局RUNNING\',\'runId\',\'intro/resume不重复新局\'],[\'run_end\',\'结算\',\'失败且最终结算提交\',\'runId\',\'distance/score/coins/durationActive\'],[\'restart\',\'导航\',\'新局由再来一次进入\',\'newRunId\',\'previousRunId\'],[\'return_session\',\'入口\',\'已存在本地进度后回访\',\'sessionId\',\'不是D1留存最终值\'],[\'ad_request\',\'适配器\',\'用户接受奖励或合法插屏时机\',\'requestId\',\'placement/format\'],[\'ad_outcome\',\'适配器\',\'完成/取消/错误/超时/无填充\',\'requestId\',\'outcome/providerCode\'],[\'reward_commit\',\'存档owner\',\'奖励实际durable提交\',\'receiptId\',\'requestId/rewardType/amount/saveVersion\'],[\'config_activate\',\'配置owner\',\'稳定边界生效\',\'activationId\',\'configVersion/resourceVersion\'],[\'error\',\'对应owner\',\'加载/存储/SDK功能错误\',\'errorId\',\'module/code/retryable，不采原始个人数据\']].map((x,i)=>({id:\'EV\'+(i+1),name:x[0],owner:x[1],trigger:x[2],dedupe:x[3],fields:x[4],common:\'countrySource/country/locale/deviceTier/networkClass/buildVersion/configVersion/resourceVersion/sessionId；可未知\',status:\'PROPOSED_NOT_IMPLEMENTED\'}));table(\'live_ops_event_index\',events);\nconst groups=[[\'difficulty\',\'Route/Stats\',\'gameplay_config_index.json；R3 route/stats-owner\',\'速度/难度/route段\',\'保留原手感基线；非负有界；chunk/section引用；不许据表声称全路可解\'],[\'economy\',\'Shop/User\',\'progression_economy_config.json；R3 economy.txt\',\'货币/价格/升级/道具\',\'有限数/非负价格/库存整数/等级界；角色板feature texture引用完整\'],[\'missions\',\'MissionSystem\',\'evidence/r3/mission.txt；progression_economy_config.json\',\'任务id/amount/组\',\'id稳定且唯一；amount正；onerun/cumulative口径；迁移不得按新顺序错配\'],[\'awards\',\'Awards\',\'reference-inputs/data/awards.json；R3 award-owner\',\'tier目标/奖励\',\'单调目标/已领receipt稳定/变更不重复发放\'],[\'ad_policy\',\'HostAdapter候选\',\'host_interface_inventory.json H03–H10\',\'format/placement/频控/超时\',\'正式SDK能力门禁；无SDK默认关闭；不复制旧项目ID或45s/500ms\'],[\'activities\',\'LiveOps候选\',\'本包wordHunt字段，不证明活动调度存在\',\'activityId/revision/start/end/时区/reward\',\'UTC窗口/可信时间来源/离线默认关闭限时额外奖/claim幂等\'],[\'locales\',\'Language/UI\',\'localization_contract.md；11语言原JSON\',\'en/ur RTL/hi候选\',\'260键基线及占位符审计；字体shaping/双向布局；无自动市场偏好推断\'],[\'assets\',\'Odie/Pixi loader\',\'art_asset_bill_of_materials.json；R4报告\',\'资源版本/模型/贴图/UI\',\'许可先验；新合法3D试点优先，失败回退合法现有资源，不把2D生图当3D\'],[\'host\',\'HostAdapter候选\',\'index/boot/Poki实际代码\',\'协议/供应商/存档能力\',\'environment/provider/gameId由正式授权注入；默认mock且外部网络关闭\']].map((x,i)=>({id:\'CFG\'+(i+1),group:x[0],owner:x[1],original_evidence:x[2],fields:x[3],validation:x[4],versioning:\'schemaVersion/configVersion/minBuild/saveSchemaVersion/resourceVersion/previousVersion/contentHash\',activation:\'下载验证后在标题/新局稳定边界激活，局内固定快照\',offline:\'使用随包已验证默认或lastKnownGood；不等待远程才能跑\',status:\'PROPOSED_NOT_IMPLEMENTED\'}));table(\'live_ops_config_index\',groups);\nconst original=J(\'progression_economy_config.json\');console.log(\'R3 keys \'+Object.keys(original));const matrices=[[\'M01\',\'存储\',\'正常setItem\',\'提交后saved/onChange，重启一致\'],[\'M02\',\'存储\',\'quota/security/write错误\',\'保留已确认版本和dirty，持续可见反馈，不宣称已到账；真正写成功清错\'],[\'M03\',\'交易\',\'正常买商品/消耗keys\',\'扣款+权益+receipt同提交，成功一次\'],[\'M04\',\'交易\',\'业务校验或保存失败\',\'失败不扣款不解锁；pending可恢复；任务不重复计算\'],[\'M05\',\'广告\',\'供应商正常completed\',\'一request一receipt，奖励到账事件在durable提交后\'],[\'M06\',\'广告\',\'取消/无填充/error/reject\',\'无奖励无扣款；输入音频暂停恢复一次；明确提示\'],[\'M07\',\'广告\',\'超时/迟到/重复回调\',\'终态只一次；旧epoch不改新局；迟到记录不自动新授奖\'],[\'M08\',\'广告\',\'切后台/返回/退出\',\'独立pause reason，手动暂停不被恢复；pending依正式SDK规则关闭\'],[\'M09\',\'奖励\',\'双倍/免费物品/复活正常路径\',\'同局或offer receipt唯一；库存/轮转/coins一致\'],[\'M10\',\'Awards\',\'达标领取与关页恢复\',\'tier与奖励同提交，动画延迟不决定到账\'],[\'M11\',\'任务/活动\',\'重开/跨UTC窗口/离线\',\'onerun重置与累计保留有契约；无时间证据不开放额外限时奖\'],[\'M12\',\'版本\',\'旧档/坏档/配置回滚\',\'备份迁移、按id映射；不可逆存档变更不靠回滚配置降级\'],[\'M13\',\'宿主\',\'mock握手/能力缺失/bridge未准备\',\'schema校验与超时，游戏可跑；禁止真实广告外链支付\'],[\'M14\',\'资源\',\'离线首次/缓存/缺动态变体\',\'本地默认资源引用齐；缺必需资源可见失败；不声称SW完整离线\'],[\'M15\',\'事件\',\'取消广告与恢复多次\',\'完整局/广告完成/奖励到账分离去重；无虚假增长统计\']].map(x=>({id:x[0],module:x[1],normal_or_abnormal_case:x[2],expected:x[3],evidence_required:\'独立候选mock单测+浏览器自然流程；正式AHA/2GB真机另验\',result:\'NOT_RUN_PLAN_ONLY\'}));table(\'monetization_acceptance_matrix\',matrices);\nsave(\'host_adapter_contract.proposed.json\',{status:\'PROPOSED_NOT_IMPLEMENTED\',environment:\'mock\',externalNetworkEnabled:false,realAdsEnabled:false,paymentEnabled:false,providerId:null,authorizedGameId:null,protocol:{version:1,envelope:[\'type\',\'requestId\',\'sessionId\',\'runId\',\'epoch\',\'payload\'],receiveValidation:[\'expected origin\',\'expected source\',\'known schema\',\'active request\',\'matching epoch\'],handshake:[\'init\',\'ready\',\'capabilities\',\'timeout\']},ad:{formats:[\'rewarded\',\'interstitial\',\'banner\'],states:[\'idle\',\'requested\',\'showing\',\'completed\',\'cancelled\',\'no_fill\',\'error\',\'timeout\'],terminalOnce:true,rewardCommit:\'业务owner持久receipt成功后\',timeoutMs:\'由正式SDK SLA和产品试验确定，不照搬原包\'},lifecycle:{pauseReasons:[\'manual\',\'host_hidden\',\'ad\',\'loading\'],resume:\'仅移除自己原因，不跨局、不强制自动resume\'},storage:{namespace:\'候选独立产品/环境命名空间\',versionedSnapshot:true,dirtyUntilDurable:true},events:events.map(x=>x.name)});console.log(JSON.stringify({events:events.length,configs:groups.length,cases:matrices.length}));\n'}, 'id': 'call_V5hFlyCFaKhoQOBSum3Ip01M', 'type': 'tool_call'}]
Tool: Updated file /scripts/r5-ops-index.mjs

