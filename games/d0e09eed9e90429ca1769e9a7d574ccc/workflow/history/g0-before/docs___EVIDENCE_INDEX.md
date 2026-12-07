# 证据索引

本任务仅分析 Harvest_Simulator.zip，不开发、换皮、发布。报告中文；原包英文文案保留为分析对象。

## 输入与证据
- E01：参考 ZIP：`mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip`。参考工具实测 SHA-256 与用户值一致，30 条、展开 5259444 字节。MD5 尚无本轮计算证据。
- E02：`game/playcanvas-stable.min.js` 库头 L1–8：PlayCanvas 1.77.0 revision f90da0d RELEASE，MIT 声明。
- E03：`game/__settings__.js`、`game/__modules__.js`、`game/__start__.js`：入口与 Ammo 加载契约。
- E04：`game/__game-scripts.js`：业务符号，原包压缩行以稳定符号与字符偏移定位；不输出全文。
- E05：`game/config.json`、`game/2277227.json`：配置 ID 与实体路径；使用 JSON Pointer 辅助定位。
- E06：`docs/evidence/environment.json`：本轮真实 Node 环境探查结果。
- E07：用户补充：继续工厂静态拆解，由 Windows 本机补浏览器验证。工厂侧浏览器 BLOCKED，不转开发阶段。

## 约定
`[证据]` 为实际文件/符号/指针支持；`[推断]` 不等于事实；未知按 PASS/FAIL/BLOCKED/NEEDS_CONTEXT 分层登记。研究副本仅在 reference-inputs 和 reference-assets，不纳入交付 ZIP。不得输出原始资产、完整原始脚本、密钥、用户标识值或网络正文。

## 方法来源
已读取本轮全部选定技能与三份冻结框架/品类资料，以及根执行协议、全局规则、范围地图、未知清单、宿主生命周期/原码还原和采集负面清单。采用 owner、真实加载链、证据分级、只读编目与单文件全书方法；不套用 Cocos/BlockMaster 特定代码或案例数值。框架标签不是原包引擎。
