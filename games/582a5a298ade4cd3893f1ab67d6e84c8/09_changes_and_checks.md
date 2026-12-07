# 09｜相对08的差异与校验清单

## 新增及纠正

| 08已有 | 09新增 |
|---|---|
| 冷启动、iframe/boot/Poki/entry栅栏 | 真实D玩法owner与RUNNING/PAUSED/GAMEOVER/重开分支 |
| URL Promise/GB加载概况 | 13层生命周期、GPU卸载与CPU缓存分界、GC按render计数 |
| 必要角色→full→allIdle链 | available非purchased、角色scene缓存/池高水位/长局chunks保留候选 |
| 局部资源缺项/manifest线索 | 185项清单、29组文件预算、同SHA重复、UI/骨纹理/PCM预算公式 |
| 混淆配置候选 | 59纯JSON静态提取、7动态参数未解析、六份外部JSON、38section/41根chunk |
| 无自然运行限制 | 明确帧clamp/halfFPS/DPR覆盖/后台反常、无RAM/FPS实測 |

修正研究候选：scene-pool是leaderboard UI池，stats是boost UI，level是Chunk mount，hero是暂停面板；实际Game imports与D owner见09。`grep`长行无命中不能否认queueChunk（D1007385）。坏fold文本弃用为提取依据。全模块parser未成功，不冒充AST。Route picked存在但候选集赋回覆盖，sectionsMid数值未用于本owner加权。

## 不变范围与保护
- 同一原ZIP、gameId88788；原包不写入、不改代码/素材，不替换SDK。
- 保留`08_cold_start_chain.md`、`README_ANALYSIS.md`、`unknowns-ledger.md`、`cold_start_dependencies.json/csv`与旧cold_start ZIP。
- 基线`evidence/runtime-memory/previous-delivery-baseline.json`保存六个旧交付文件SHA256；本轮验收再次读取对照，旧ZIP期望SHA256为`4e0d5cedff4151d75dc4d23db42a1fabb3e9f9ca40e4bbf9ab7a82bfa5ff2092`。
- workflow采用追加，不将08上轮attempt=2结果说成本轮attempt=1成功。

## 复核清单
1. 检查D与index原字节SHA、六JSON与archive entry哈希一致，解析JSON有效。
2. 完整185项路径唯一，文件字节总和38,223,750、ZIP条目压缩字节25,813,122、47GB；29组同总和；JSON/CSV行数一致。
3. 59embedded entries可由S纯字面量重现，7errors保留；38sections、41roots、13生命周期条目非空。
4. D类名/方法位置由Node indexOf核对char及UTF-8 byte；S不冒充原字节，坏fold/失败parser不作为验收依赖。
5. 旧六文件SHA未变，不运行旧验收脚本；新ZIP写入releases/独立runtime_memory_gameplay名称。
6. ZIP每项inflate回读，长度、CRC32、SHA256与文件清单一致；校验central/EOCD与条目数量。验证结果与ZIP哈希清单位于evidence/runtime-memory/。
7. 浏览器/GB/真机明确BLOCKED；无自然启动、长局/重开峰值或帧率实测。不创建npm工程伪装build/test/check。

真实执行结果以`analysis-validation.json`和外部`release-verification.json`为准；这里是复核要求，不预填运行通过。错误路径、工具拒绝与失败诊断不会当PASS计数。
