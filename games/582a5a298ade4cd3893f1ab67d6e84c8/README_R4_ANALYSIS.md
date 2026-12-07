# Subway Surfers Bali 88788 · R4美术资产与换皮可行性

只分析与工程交接，不生成美术、不改原包、不开发/发布。承接R1–R3，原产物及三个旧ZIP均保留。本轮仅制作分析表、研究切片与离线资源工作台；不是游戏试玩包。

## 下载与入口
- `releases/Subway_Surfers_Bali_88788_R4_art_dependency_analysis.zip`：独立R4分析下载包。
- `art_asset_bill_of_materials.json` / `.csv`：1426行，185文件、47GB容器、138 atlas frame、68角色/服装/板逻辑项、202动画切片、106道路引用候选、3代码契约、66代码模型/场景引用候选。共享容器/引用不等于唯一模型数。
- `art_replacement_plan.md`：逐组A/B/C边界、UV/UI/3D/动画/材质契约、最小及全面路线、预算风险。
- `art_source_options.md`：只有二维AI时的可行来源与许可核验，不购买/采集/虚称可商用。
- `replacement_validation_matrix.md`：D0–D8工件和证据门禁，全部后续动态步骤未执行。
- `R4_unknowns-ledger.md`：19个增量缺口与下一合法补证步骤。
- `asset_workbench.html`：离线自包含可搜索物料表、原frame坐标、来源/未知字段，支持JSON/CSV/契约检索；不是Pixi/Odie viewer。未浏览器验收。
- `evidence/r4/`：本轮只读基线、manifest路径audit、原文切片/调用候选、三图片header、交付核验及ZIP回读。
- `scripts/r4-*.mjs` / `scripts/validate-r4-analysis.mjs`：本轮自编只读研究/交付脚本；不执行包内JS，不安装外部工具。

## 原包身份与证据
ref路径：`mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`；根`www.volcanoh5game.com/Subway_Surfers_Bali`。本轮archive两页实查：SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`、185 entries、展开38,223,750 B。ZIP大小25,858,646 B、MD5 `b33954542af328fcd66a9c2276a99488`为用户来源值，本轮未独立复算。

原Bali manifest与UI atlas全文本轮从真实ZIP读取，并以当前研究文本SHA复核；原dependencies/index研究文本哈希与archive元数据配对。嵌入manifest采用R2已提取`/entries/58/data`，本轮核验派生重现与来源哈希，不执行混淆JS。所有分支/动态表达式保留，不把未解出的模型编成“已导出”。代码STATIC、文件ARCHIVE_METADATA、三选定样本只确认BINARY_HEADER，视觉内容未验证。

三图片真实提取到`reference-assets/r4/`：ui 1751×1748、Jake 512×512、environment 1024×1024，与archive SHA一致；无AI新图。下载ZIP只交分析和数据/小段研究证据，不重新分发这些原纹理或完整游戏源码。工作台本身没有外部请求或原图依赖；如需原图本地查看，已上传原ZIP与工作区样本是研究来源。3D复用许可、第三方工具许可证、GB实际内容仍未知。

## 验证边界
真实执行见 `evidence/r4/analysis-validation.json` 和 `release-verification.json`。命令 `node scripts/validate-r4-analysis.mjs`；静态清单/CSV一致、证据与原契约、研究输入/历史SHA、ZIP逐件inflate/CRC/SHA、中央目录/EOCD校验。最终12组静态检查通过，257条历史基线保护；47项独立ZIP逐件回读通过。真实展开执行包内`--verify-only`完成文件SHA/大小和JSON-CSV核验；246项未随包上游输入如实标为`PARTIAL_INPUTS_MISSING`，不是完整原游戏输入自检。不是浏览器、AHA或2GB真机通过。

本轮GB样本取材被类型规则拒绝，未绕过、未改后缀，无原GB magic/解码/模型预览。公开Odie转换链仅从包内parser符号评估，未联网核验或执行。HTML工作台未启动浏览器。prototype纯分析不创建npm游戏工程、dist或试玩ZIP；npm build/test/check不适用且未执行。不推进美术/代码/测试阶段或编造用户确认。
