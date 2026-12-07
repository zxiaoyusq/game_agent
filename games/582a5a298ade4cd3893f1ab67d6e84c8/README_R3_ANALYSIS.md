# Subway Surfers Bali 88788｜R3 增量分析交接

本包仅中文逆向分析资料，不是游戏源码恢复、可玩重建、试玩或生产发布包。承接R2，仅补R13–R17与语言/配置消费者，不重做冷启动/内存，不修改游戏。

## 阅读入口

1. `10_gameplay_progression_economy.md`：路线/难度/教程、任务/奖项、购买/复活、chance与发奖、存档静态调用链。
2. `state_transition_index.json`：12项业务状态细化，STATIC非运行记录。
3. `progression_economy_config.json/csv`：4664项原值、JSON Pointer、来源SHA256、owner、复核/测试ID；1804经济/路线/目标组件项+2860语言键。JSON数组等复合原值不冒充独立标量参数。
4. `localization_contract.md`：11份真实语言×260键、44占位符差异、es/fr/ph同字节、选择与无fallback契约。
5. `config_editable_boundaries.md`、`acceptance_matrix.md/json`：9组边界，动态全未运行。
6. `10_unknowns-ledger.md`、`10_changes_and_checks.md`：关闭范围/剩余风险与差异保护。
7. `evidence/r3/analysis-validation.json`与包外`release-verification.json`：本attempt真实静态核验和ZIP回读，非浏览器验收。

## 复现范围

下载的独立R3 ZIP含新增报告/表/相关证据/脚本，以及必要R2配置表的只读副本与11语言原字节；不包含R1/R2旧ZIP、不包含整个参考游戏/GB/bak、不执行原包。完整源码位置复核仍需用户原授权ZIP或既有R2研究文件。校验器包内模式核对所有随包原值/语言哈希/证据及ZIP条目；完整工作区模式另核原JS与R1/R2历史基线。不存在的原输入不自动下载，不把缺失模式记为完整通过。

- 工作区静态核验及独立打包：`node scripts/validate-r3-analysis.mjs`。
- 下载ZIP展开后只读自检：`node scripts/validate-r3-analysis.mjs --verify-only`。不会重新生成R2或运行游戏；结果与缺失资源写入evidence/r3/portable-validation.json。
- R3生成脚本为研究辅助，不执行旧`validate-runtime-analysis.mjs`；后者会重写R2产物。

## 关键限定

原包SHA/185entries/38,223,750 B由archive工具核实，ZIP大小/MD5未独立复算。静态原文与理论概率不等于频率、全路可达、广告成功、支付/存储异常或AHA/真机通过。Playwright实际ERR_MODULE_NOT_FOUND，Chromium未启动，原型分析阶段无允许的浏览器执行通道。没有生产package.json/dist，不运行npm build/test/check去伪装游戏验收；保留原缺省英文，不做新的玩家界面。不制造用户确认，不推进下一阶段。
