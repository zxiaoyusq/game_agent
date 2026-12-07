# G0 关键证据索引

所有包内路径相对 www.excellenth5game.com/Harvest_Simulator/；参考ZIP路径见 g0-archive.json。研究副本仅用于阅读，排除审阅ZIP。

| ID | 实际来源与定位 | 落盘证据/证据层 |
|---|---|---|
| E01 | 本輪list_reference_archive完整30条及SHA256 | evidence/g0-archive.json、zip_entries.csv；工具归档元数据 |
| E02 | game/playcanvas-stable.min.js开头0–1600字符 | 库头PlayCanvas1.77.0 f90da0d；hash见清单 |
| E03 | game/index.html、__settings__、__modules__、__start__、__loading__全文 | G0第3节；工具静态读取，非启动结果 |
| E04 | game/config.json、2277227.json完整JSON.parse | g0-static-summary、assets、nodes、script-bindings、model-contracts |
| E05 | game/__game-scripts.js完整文本扫描 | registrations.csv、methods.csv、asset_consumers.csv；符号/字符偏移 |
| E06 | core.js字符103000–105900；sdk.js全文 | 广告实际owner、本地core与127.0.0捷径；G0第3节 |
| E07 | game/index.js全文714字符/986字节 | 未引用广告示例；不再称未知入口 |
| E08 | Node本轮环境探查 | g0-environment.json；旧environment.json只保留历史 |
| E09 | 本机用户自然驾驶/售卖/刷新money/菜单陈述 | 用户层，未见原截图日志，不提升工厂PASS |
| E10 | GLB extract_reference_asset工具拒绝.glb | 未落盘；内部结构BLOCKED，原条目尺寸/hash见E01 |
| E11 | 只读取证exit1→修脚本→exit0、owner probe exit0、交付检查 | ../evidence/g0-validation-record.json、g0-delivery-check.json |
| E12 | 旧CSV/HTML实存缺失、敏感标识剔除 | redaction-log.json与history/g0-before（脱敏历史） |

知识与Skill实际读取范围、版本差见G0第2.1节。静态、用户报告、真实浏览器、真实宿主/设备四层不互相替代；未知闭合要求见G0清单。
