# Subway Surfers Bali 88788｜R5增量分析下载说明

## 交付范围
这是独立中文分析资料包，不是游戏试玩、还原源码或已接入AHA的构建。承接R1–R4，只读原参考和历史资产，新增宿主/SDK/广告/存档/长线运营维护分析。NG第一、PK/IN第二；后续优先验证合法新3D，失败回退合法现有几何/贴图/UI。没有正式目标SDK，适配仅为关闭外网的mock设计。

## 文件导航
- `host_sdk_storage_and_porting.md`：两层宿主、接口链、双阶段奖励、加载及Pixi/Odie维护路线。
- `host_interface_inventory.json/csv`：17条静态接口，来源/偏移及风险。
- `storage_lifecycle_contract.md`：DeepStore、四份User store、Awards、存档迁移、事务/dirty/receipt候选。
- `monetization_reliability_plan.md`、`monetization_acceptance_matrix.json/csv`：防御性商业化审阅及15项正常异常验收计划（NOT_RUN）。
- `live_ops_config_and_events.md`、`live_ops_config_index.json/csv`、`live_ops_event_index.json/csv`：9配置组/14候选事件及指标、迁移/回滚/市场试验口径。
- `host_adapter_contract.proposed.json`：PROPOSED契约，mock/外网关闭/真实广告关闭/支付关闭，未实现。
- `external_resource_index.json/csv`：41静态URL线索，全部NOT_OBSERVED，不是网络实测。
- `R5_unknowns-ledger.md`、`R5_changes_and_checks.md`：未知与差异纪律。
- `evidence/r5/`：切片范围/哈希/真实行映射、闭合owner结果、历史基线、分析校验/包内SHA。
- `workflow/prototype.md`：保留历史逐字前缀后追加本次记录。
- `scripts/validate-r5-analysis.mjs`：当前工作区完整静态检查；下载包可运行 `node scripts/validate-r5-analysis.mjs --verify-only` 只读核对文件SHA及表格，不执行游戏。

## 本次验证与下载限制
最终真实结果见工作区 `evidence/r5/analysis-validation.json`、`release-verification.json`、`portable-package-check.json`，本次attempt=2重新执行，旧日志不代替本轮通过。ZIP全条目inflate/CRC32/SHA256及local/central/EOCD回读；下载包独立解出后只读校验。

299个历史文件SHA受保护（workflow仅追加），原HTML/JS/Poki配对、S静态替换重建、原文切片/UTF16-UTF8和实际换行映射、JSON/CSV一致性均有门禁。没有改原游戏、没有dist。包内不包含完整游戏JS、GB、原纹理、旧ZIP；完整上游输入依赖用户已有原包和R1–R4，portable检查会明确PARTIAL_INPUTS_MISSING，不能号称完整原包自检或可开发还原。

本次Playwright导入真实失败ERR_MODULE_NOT_FOUND，未启动Chromium。AHA/2GB真机、网络、RAM/FPS、完整自然局、真实广告/支付/账号均未验。SDK complete不等于奖励到账，Poki start不等于完整新局。静态候选不等于已确认缺陷。仅报告可下载，不承诺上线或收益增长。
