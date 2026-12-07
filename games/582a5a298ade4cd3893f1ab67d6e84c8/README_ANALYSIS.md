# Subway Surfers Bali · 冷启动分析交付

本轮范围：gameId=88788、同一上传ZIP的冷启动全技术链。中文报告；不重建、不换皮、不发布。

- [主报告：08_cold_start_chain.md](08_cold_start_chain.md)
- [未知清单](unknowns-ledger.md)
- [机器依赖表 JSON](cold_start_dependencies.json) / [CSV](cold_start_dependencies.csv)
- `evidence/`：字符串表映射、源码字符偏移/切片、浏览器能力探测、分析验证结果。
- `reference-inputs/`：选定原始研究文本，非本轮游戏代码产物；全部保留原字节。
- `scripts/`：可重复运行的纯静态分析及交付核验脚本。只运行自编脚本，不执行包内游戏JS。
- `workflow/prototype.md`：当前阶段范围、设计/取舍、验证与限制记录，不是新游戏原型。
- `releases/Subway_Surfers_Bali_88788_cold_start_analysis.zip`：报告/清单/证据/选定研究文本下载包，不是试玩或发布包。
- `evidence/analysis-validation.json`、`evidence/release-verification.json`：attempt=2实际静态核验与ZIP回读结果。

定位：D=原dependencies.bundle.js，F=派生index.folded.txt，字符偏移从0开始，绝非字节偏移。具体symbol见owners/final-probe/targeted-locations JSON。静态解码非AST，主报告注明可信边界。

已证明：外壳两分支、Poki/boot/Webpack栅栏、默认分阶段加载、URL Promise缓存及吞错、默认任务不走Worker、GB解码器结构、GL/音频/输入逻辑终点区别。

未证明：宿主下载/解包/WebView实现、GB样本magic与实际解码、浏览器首帧/真实可控动作/实际缓存性能。浏览器探测缺Playwright；GB提取被类型规则拒绝。任何静态PASS都不表示原游戏、AHA或真机通过。

复核命令：`node scripts/validate-analysis.mjs`。不依赖npm游戏工程，不生成dist。
