# D0私有导出与复核入口

本阶段交付是**未改原包的研究候选及文档**，不是作者可复现开发源工程、功能改造版本、正式发布或商业许可。原样ZIP没有由Agent重新生成，平台导出由平台处理；不要把已有.game-agent/build复制说成新生成且验收通过。

## 交接正清单

- `development_scope.md`：D0范围、核心循环、R4 A/B/C与D1–D8依赖。
- `working_file_map.csv`：原185项逐文件路径、bytes、SHA256、角色与只读策略；同时作为原包清单。每行完整archive member=`www.volcanoh5game.com/Subway_Surfers_Bali/`+path。
- `source_import_receipt.json`：官方上传记录、实际archive核验、引擎证据限制、真实继续答复、ready=false。
- `baseline_report.md`、`runtime_test_matrix.csv`、`unknowns_and_rights.md`：分层证据与未关闭项。
- `safe_reverification.md`：客户端安全复验及平台404诊断。
- `workflow/prototype.md`：本阶段实际记录，未确认阶段。
- `evidence/import-browser.json`、`import-desktop.png`、`import-mobile.png`：平台真实失败，不覆盖。
- `reference-inputs/d0-client/`：5个外部证据/说明/脚本文本，未在工厂执行；`reference-assets/d0-client/`：5张代表截图原字节副本，用途仅交叉证据，不作美术资源。

原ZIP在只读ref：`mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`；真实SHA256=2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2。客户端总证据ZIP在对应4b2c...目录，68项、同名D0-client-evidence-20261120.zip。以上ref路径不是网页下载链接，不保证平台导出自动包含ref；接收方应另保存合法原ZIP/客户端ZIP。R6仅嵌套ZIP条目可见，未把其报告并入本阶段，需要客户端平铺技术交接。

## 接收方只读复核

1. 对原ZIP计算SHA256；检查185项都以指定根前缀开头，不接受目录穿越/新增执行脚本；解压到新私有目录。不要覆盖独立分析项目582a5a298ade4cd3893f1ab67d6e84c8。
2. 从CSV读每个path，计算该工作区文件bytes与SHA256，与CSV和原ZIP对应条目逐一比对；原正清单185项、总bytes38,223,750。CSV是工具结果整理的静态清单，本阶段未执行独立CSV parser/自动合计测试，客户端应再自动复核，不能因手工清单格式存在就PASS。
3. 研究证据副本hash见工具及baseline证据表；若导出整个工作区，新增文档/证据与原185项分开。只运行基底应按CSV正清单，不把.game-agent/browser依赖、研究文本或截图打入游戏。
4. 服务根为实际游戏目录，原index→game；先设置非本地网络禁止，再按safe_reverification.md自然复验。不能双击file://当HTTP验收，不打开生产域名或SDK，不用stub/状态注入。
5. 回传原值/截图/环境与未完成矩阵。当前自然整局、结算重开、左右轨/收集、性能、AHA/设备和商业权利仍未闭合。

## 回退

D0没有原文件补丁或新增功能可回滚。原件只通过合法原ZIP/CSV正清单恢复到新目录。新文档/交叉证据为独立研究材料，不删除原测试/资源来“恢复”。平台最终build/test/check和正式发布仍未执行/确认；本报告不能替代后续合法测试或人工审批。
