# R3｜增量差异与SHA256核验

## 输入与范围

原参考 `ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`，SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`。archive工具本轮核实185条/38,223,750展开B；25,858,646 ZIP B与MD5 `b33954542af328fcd66a9c2276a99488`仍用户提供，未独立复算。

原研究JS必须保持：
- index.js：`2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35`
- dependencies.bundle.js：`4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4`

## 本轮差异

只新增10报告、R3 README、本地化契约、边界/验收矩阵、未知账本、两张机器配置/状态表、evidence/r3、r3研究和独立校验脚本、11份选定语言研究原字节和新分析ZIP。已有R2 59纯JSON只读复用，不重提取/重写旧表，不执行旧R2验证器。新增4664配置/语言行、12状态细化、9测试合同；R17分类静态关闭，R13–R16仅按补证范围局部关闭。

历史SHA基线完整见 `evidence/r3/baseline.json`：覆盖R1/R2根报告/表、R2证据、原研究输入和两个旧ZIP。统一验证逐项核对，失败即停，不忽略缺失。本工作流文件仅追加R3行政记录，完整旧文件备份 `evidence/r3/workflow-before-R3.md`，前缀逐字节对比，保护记录见 `workflow-history-protection.json`；R1/R2报告/旧ZIP本身不修改。

## 核验方法与真实结果位置

本attempt分析脚本真实运行记录来自工具返回，能力阻塞写 `runtime-capability.json`；原游戏未执行。统一命令 `node scripts/validate-r3-analysis.mjs` 对最终分析资料核对：
1. 所有历史/原JS SHA256；原archive元数据185条与展开尺寸，不冒充MD5复算。
2. 4664行JSON Pointer原值/source SHA/owner/复核/测试ID；CSV逐列逐行解析（内嵌换行不误计为新行）。
3. 3表13/17/22项权重/归一化概率；12状态/9验收合同/7动态parse位置。
4. 11语言archive哈希、260键与44占位符差异。
5. 不执行原JS地逐字重建R2字符串派生；切片原文与UTF16到原UTF8字节映射，内部lookup位置明确标记。
6. 工作流历史前缀；ZIP逐件inflate/CRC32/SHA256、local/central/EOCD回读；结束再核历史哈希。

最终实际exit/检查数由 `evidence/r3/analysis-validation.json` 与本平台run_validation输出确定。若首次核验失败，保留 `validation-failure.json` 并记录修正后全量重跑，不把旧日志当成功。ZIP最终大小/SHA256/逐件清单在包外 `evidence/r3/release-verification.json`；不把ZIP自身hash塞入包内形成自包含。包内 `package-manifest.json`校验其它条目，不校验自身，自身由ZIP回读清单保护。

独立ZIP不是整个游戏包：含新增资料及必要研究配置只读副本，不含旧ZIP、GB/bak、完整原JS或开发机绝对路径。下载展开可执行 `node scripts/validate-r3-analysis.mjs --verify-only`，缺完整原输入/历史时明确PARTIAL_INPUTS_MISSING；不自动下载、不执行原游戏，不宣称完整工作区复核。

## 本attempt已完成验证

统一核验首次exit1：验证器把语言类别`localization`误写为前缀`localization:`，语言计数得到0而非2860。配置原值无须修正；只修正本轮验证器断言，再全量运行exit0，12组静态检查通过、92项历史基线SHA256不变。保留失败证据，不删失败记录。

独立包已真实展开到releases下临时验收目录，用Node执行包内`--verify-only`并自动清理：exit0、11组随包检查通过；86项完整原输入/历史不随R3小包交付，按预期记录PARTIAL_INPUTS_MISSING，不冒充完整原包验证。最终归档后再次运行该只读包自检，准确ZIP SHA绑定写在包外`evidence/r3/portable-package-check.json`，不将它自包含或混同自然游戏运行。最终ZIP逐件回读结果与SHA以`release-verification.json`为准；所有脚本/报告修改后重新全量运行统一核验。

## 限制

Chromium not_launched/Playwright ERR_MODULE_NOT_FOUND；没有自然浏览器/AHA/广告/付费/真机、RAM/HAR/FPS证据。完整AST与amount helper模块绑定仍未知；静态UI门禁不等于owner安全校验，理论概率不等于实测频率，全路可达没有证明。纯分析prototype无新package.json/dist；npm build/test/check不适用且未执行。仅报告行政追加，无游戏修改/重建/换皮/发布或阶段推进。
