# D0 正式客户端重导入接力 / 最终交接入口

## 结论与实际用户决定

当前项目23110602639746078356a105c82fba3f、run8efdc8548de442beb991c308bd5da62d仍 **BLOCKED**。本run一次实际prepare失败，原185项未改未删，不进行当前项目系统修改、另建游戏、D1或发布。

本run两次request_user_input均有真实答复：先优先核查正式项目级构建，后用户已取得客户端正式预检能力并选择独立正常导入候选接续**同一D0**。客户端自行create_project；Agent不调用创建、不删除原项目。此决定不是D0验收、权利许可或D1确认。先前能力核查“当前工具未暴露”的结论仍正确；新增事实是客户端已取得另一路径，不冒称Agent拥有该接口。

## 1. 当前工厂真实事实必须随交接保留

- 原ZIP SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`；原根www.volcanoh5game.com/Subway_Surfers_Bali，185项38,223,750B。
- 本runprepare：bubblewrap依赖exit0、Chromium检查exit1、ready=false。新端口42253，JSON SHA `ccd58be74bab4ff168c655bd8395e10692aaa4cef21d8d49b9f78b85d06d6f2d`，不是旧39139快照。
- 两视口1280×800/390×844入口200，各28条GB404错误、init undefined、加载失败；没有本run真实首页、自然输入或全局结算重开证据。
- 源47GB显式工具哈希一致；当前.game-agent/build glob0GB、样本read not found。实际HTTP根/复制过滤owner/网络政策未知，不把推测当最终根因。
- 当前完整运行报告与两截图在evidence/。prepare自动刷新同名报告；调用前旧报告全文/hash已读，旧JSON SHA35ee1ab73b19661771d0ad8f47d507926a7d6e28a42cb014a5e1f900484192b9，仅本轮语义摘要保留，旧原字节从平台历史run归档保存，不能伪造。
- 外部导出平台事件seq61：2026-11-20T06:56:46.008632+00:00，属补证附件事件时刻，非独立直接查询的调用起止时间。

## 2. 已实际读取的正式适配器补证

参考ZIP：`mcp-inputs/mac-codex/bea0ce71264ea648d49fe1b330e0ae37a88b86fc0ad87b4cee473f1bec4caedc/SSB-D0-build-adapter-proof.zip`。本runarchive工具核验SHA与5项，完整读取build.cjs、package.json、官方预检收据及说明；清单成员SHA与已有working_file_map.csv相同。

| 成员 | SHA256 | 本run处理 |
|---|---|---|
| build.cjs | 609e4ba92b96349cb32752add17998a967d2d68afa7cd379bd84ff80f8a409d3 | 原字节提取reference-inputs/d0-build-adapter/build.cjs，只阅读未执行 |
| package.json | 069d6323476853653a90c3e35193b9fa8286852806e689fef23aa4bd1c30717a | 原字节提取同目录，仅参考，不是当前工程package |
| source-file-map.csv | 714c0964391026a915f603f3b8fb3d6416a0bc01a35575808f3cf0323882d353 | 提取被工具拒绝CSV类型；未声称成功、未改后缀绕规则；ref原件与根working_file_map.csv同hash可供交接 |
| import-inspection-receipt.json | f4a41a7173c1fe9d6fe605539095a4fb965eacd3facc18fdecfc6e4e3c463a6a | 原字节提取仅参考 |
| 构建适配器预检.md | 4181d23bbbd2517537525c612c66d5eee9c608f49a568d59b6ac8b84d0eaa141 | 原字节提取仅参考 |

外部收据实际正文：upload_id=c0ce7cc9e012404b964308e86d127a9f，filename=SSB-D0-build-adapter.zip，bytes=25,988,675，sha256=c57fffee337b38303c3417bd17f7a5bd201c073dca0dc4d475e69da5a116c5df，expanded_bytes=38,250,724，file_count=188，skipped_count=0，project_root=""，needs_root=false，engine=npm-web，scripts=[build]，suggested_output_dir=dist，supported=true，has_lock=false。这是用户提供的正式接口收据，本run验证附件身份和正文，**没有直接调用inspect_project_import或核验适配器全185原件ZIP**。

脚本静态阅读：0依赖；scripts.build=node build.cjs。185唯一正清单；先查源全部size/hash再写普通dist；逐项copyFile并校验；拒绝意外输出文件；断言47GB与31,155,084B；不执行游戏、SDK或网络。不删除既存dist、不覆盖不符文件，脏输出会FAIL；因此新候选使用干净普通输出，勿删旧有效目录“通过”。已读脚本不等于远端实际运行/安全审计通过。

客户端说明本机Node22.15.0/npm10.9.2运行静态PASS：dist185/185全hash、47/47GB、总38,223,750B。仅外部静态证据；说明不含独立本run远端构建日志，不升级为工厂或浏览器PASS。

## 3. 客户端正式导入契约（按真实用户提供，不猜字段）

由客户端在官方create_project通道提交：

```json
{"source_import":{"upload_id":"c0ce7cc9e012404b964308e86d127a9f","project_root":"","entry":"index.html","output_dir":"dist"}}
```

不添加该接口不接收的build_command；用户报告服务器npm-web自动识别build。`entry=index.html`按接口输入契约，实际输出为dist/index.html，不猜改entry字段成dist/index.html。创建后必须回读新project_id/source_import/engine/实际build_command/output_dir/entry与原件185项hash；如果未采用npm run build或dist立即登记BLOCKED，不凭supported=true判通过。

候选输入188项=原185+三个适配器文件；不含dist、旧报告、截图、参考代码、browser依赖或版权模型重复包。旧项目与本run所有材料独立保存，不把本工作区完整导出当作188项候选输入。候选不迁移原游戏运行时，仍原成品Pixi系列/Odie待独立指纹；npm-web只是新增构建入口标识。

## 4. 下一候选D0门槛（未执行）

1. 按冻结已有游戏迭代Skill，先获准prepare建立本候选真实原版基线；不能复用本run失败或本机PASS。
2. 正常npm-web构建实际退出码0。普通dist与平台最终.game-agent/build分别核查原185/185路径、size/SHA、47/47GB、31,155,084B与38,223,750B；不只验证dist而忽略平台最终复制。普通原输出保持dist，Agent不写隐藏build。
3. 获准隔离本地服务从未改index自然iframe进入，启动前非本地所有上下文网络阻断；不fulfill SDK、不账号付款或生产广告。记录实际HTTP根/GB请求path和headers、response/requestfailed、pageerror堆栈、浏览器/OS/GPU/UTC；若仍init错误保留并区分是否阻塞。
4. 桌面1280×800、小视口390×844：首页→自然开跑→左右三轨/跳滚→金币增量→自然非教程失败→结算→重开，逐动作时间线、真实截图与网络摘要；动作发送/分数增长不单独证明轨道/收集；教程倒地不算整局失败。
5. 原185项最后不变性复核。性能冷暖、首屏首输入、长局/内存、真机AHA/2GB另列未证，PC不能代替。环境及原版要求实质通过后才请求真正用户阶段确认，未通过不进入D1。
6. 后续代码/测试阶段获准的build/test/check与实际浏览器仍需执行，不删除原功能/测试、旧证据或资源求PASS。不生产发布，权利与商业/SDK门槛独立保持。

## 5. 导出材料正清单与限制

本run版本化目录含：environment_check.json、baseline_report.md、runtime_test_matrix.csv、unknowns_and_admin_handoff.md、project_build_capability_review.md、本文件。另保全workflow/prototype.md、根历史八份文档/清单、evidence/当前三证据、reference-inputs/assets历史交叉证据、reference-inputs/d0-build-adapter四原字节文本。新GB诊断和proof附件仍在ref，接收方另保留，不保证平台导出包含ref。原185游戏正清单在working_file_map.csv，适配器source-file-map同hash。原/客户端ZIP按合法私有输入另保存，不公开资产。

**没有Agent生成可下载ZIP、URL或发布快照。** 上述文件真实落盘，平台/客户端正常导出；勿说已经生成下载包。当前差异工具通常排除workflow/evidence，需另ls/inspect保存，工具新增数不是全部交接文件数。
