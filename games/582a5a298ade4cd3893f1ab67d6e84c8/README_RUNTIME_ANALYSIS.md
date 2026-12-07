# Subway Surfers Bali / 88788：09分析下载包

本轮主报告：[09_runtime_memory_and_gameplay.md](09_runtime_memory_and_gameplay.md)。承接同包08冷启动报告，不改原游戏、不换皮、不重建、不发布。

## 内容导航
- `09_runtime_memory_and_gameplay.md`：内存/生命周期、真实玩法owner、路线逻辑异常、道具与经济配置、渲染/后台边界。
- `09_unknowns-ledger.md`：本轮21项未知/受限/研究失败登记。
- `09_changes_and_checks.md`：相对08差异、保护基线和复核方法。
- `file_manifest.json/csv`、`resource_budget.json/csv`、`memory_budget_summary.json`：185项原包元数据、29组静态文件预算、同SHA重复与理论公式；不是RAM测量。
- `resource_lifecycle.json/csv`：13层驻留/释放/重开边界。
- `gameplay_index.json`、`chunk_index.csv`、`code_symbols.json`：真实规则owner、38section、41顶层chunk与组件出现次数。
- `gameplay_config_index.json/csv`、`economy_and_missions.json`：59份静态纯参数JSON、经济/角色/任务/动画映射，7处非纯参数错误保留。
- `config_index.json`、`reference-inputs/data/`：六份外部JSON，原字节与SHA256。
- `evidence/runtime-memory/`：原文切片、探针、研究诊断、实际验证、旧交付基线。
- `scripts/`：只归档可复核的本轮分析脚本与独立验证器，不运行原包JS。
- `workflow/prototype.md`：保留08记录、追加09范围/产物/真实验证/限制。

## 验证与复现
本轮Node脚本实际运行；统一复核命令为`node scripts/validate-runtime-analysis.mjs`，会检查输入哈希、185条总和、JSON/CSV、59份提取重现、关键D位置、旧交付基线，生成独立09分析ZIP，并对全部ZIP条目inflate/CRC/SHA256回读。没有调用旧`validate-analysis.mjs`，不会重打旧cold_start ZIP。

本ZIP带选定研究JS/HTML/JSON，不包含全部原游戏素材，不能作为完整游戏运行包。独立验证器在完整工作区检查旧08交付；下载包没有旧cold_start ZIP时会明确记录基线文件不可复核，而非伪称完整工作区通过。ZIP回读清单置于外部`evidence/runtime-memory/release-verification.json`，避免自包含哈希循环。

## 不可误读
D字符/字节定位是原文；S定位是静态派生。F/G折叠损坏、全模块parser失败诊断只保留作研究记录，最终清单不依赖其执行结果。
浏览器实际缺失、GB被类型规则拒绝，没有自然运行、首帧、长局/重开峰值、FPS、真机、HAR或模型导出。npm build/test/check不适用于本轮纯分析且未执行。静态核验PASS≠游戏/设备PASS。原包SHA来自archive工具，ZIP大小/MD5未独立复算。
