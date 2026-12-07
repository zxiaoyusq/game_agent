# 补充授权后的正式项目构建能力核查

## 真实用户答复

用户在本run第一次request_user_input后确认：优先检查工程自身正式支持的项目级配置/常规自定义构建命令，若支持允许最小新增构建元数据/脚本，仅一比一复制185原项，原SHA不变；不改.game-agent/权限/防火墙或平台规则；不擅建新项目。此是技术授权，不是D0通过或D1许可。

## 实际检查与结果

- 重新ls工作区根，glob `**/package.json`：只有`.game-agent/browser/package.json`及其Playwright依赖两项，没有原项目package。glob `**/*config*`未返回项目配置候选。原README仅volcano/gzip gb/ogg等注记，没有工厂配置规范。
- 已读当前正式暴露工具schema：prepare_project_environment无参数，不能设置build_command/output_dir/include或force；get_project_changes只比较；文件工具不能更新服务端source_import元数据。现有run_validation和prepare_web_runtime在已有工程明确禁用。当前未暴露validate_imported_project、项目配置更新、重新导入/新候选创建或官方构建契约查询接口。
- 用户提交的当前source_import（原值）：engine=static-web、build_command=null、test_command=null、output_dir=""、entry=index.html、preserve_paths=[]。不能把本地改收据当更新这些服务端字段。
- 已实际调用一次prepare取得新失败，但此次新增授权后**未再次盲跑**：没有已确认配置变更机制，也没有合法执行自定义脚本的工具。没有新增package.json、可执行构建脚本或猜测命名的平台配置，没有手动补build。prepare失败前置仍有效，项目元数据变更还需正式接口证据。

**结论：本次检查未发现可用的项目级构建配置/常规构建执行入口。仅限当前暴露接口，不声称工厂全产品绝不支持。** 不能实施或验证用户条件式授权的方案，缺少的是官方配置契约与执行接口，而非缺少复制算法。

## 新附件实际读取

ref：`mcp-inputs/mac-codex/43109f057fd00ec9d2fe95322cf66a2bc626068769f78c2cb43e3bf122c85b6b/D0-GB-copy-diagnostic-20261120.zip`。

archive工具核实SHA256=43109f057fd00ec9d2fe95322cf66a2bc626068769f78c2cb43e3bf122c85b6b，3项，展开30,645B；全部3项正文已读取，无脚本执行。

| member | SHA256 | 采用范围 |
|---|---|---|
| gb-source-manifest.json | 2187a667daed165d1f177ba724bf78e87b2604a39fd4865530701445fea68c2c | 外部客户端47/47大小SHA逐项一致，合计31,155,084B；路径/hash与本run源工具清单一致，不代build或HTTP验证 |
| rebaseline-events-page2.json | 920bffbaa1eeb6fc3042303592bea365a236c0ec2f56c641c3dc2102dbf2a4e9 | 外部导出的同run事件，seq61 import_baseline_checked时间2026-11-20T06:56:46.008632+00:00；可定位基线事件时间，不是工厂工具直接给出的调用起止时间 |
| 平台管理员排查单.md | d35febb2bc78d9cb93f642eac73fcef2f6592dc6800e7fd6e42c4d94f0a309f6 | 外部移交建议，与当前缺GB/404一致；不是正式平台配置API说明 |

旧environment_check中started_at/finished_at仍null，不用事件时间冒充准确起止。新证据补充在本独立报告，保全先前结论与时间缺口。

## 请求的准确正式能力（不能猜名称/参数）

1. **当前项目配置查询/更新接口**：读取现值并记录回滚，给允许的engine、build_command、output_dir、entry、资源包含配置契约，说明prototype失败基线下是否允许新增构建工具元数据而不改原185项。
2. **正常隔离构建接口**：能按上述受支持配置执行可审计最小脚本；保持原输出目录不变，平台将候选产物纳入.game-agent/build；给调用名/参数、支持命令和失败日志。Agent不能用禁用run_validation代替。
3. **正常基线重验/真实浏览器接口**：从未改index开始，非本地页面/iframe/worker等请求阻断，不fulfill SDK；核对47/47及185/185实际候选hash，再验证两视口本地GB HTTP200、首页和自然输入，继续整局。单build成功不能直接通过D0。
4. 若现项目不能配置，提供**正式重新导入/独立候选路径契约**：API/项目UI入口与权限、原输入185项的根映射、新构建元数据放置位置、命令及输出目录、完整资源字节保留策略、原工作区/历史证据隔离保全方法。收到可验证说明和实际用户审批后才准备兼容工作包，不先擅建新项目。
5. 若以上均不暴露，管理员按unknowns_and_admin_handoff.md通过正常平台复制能力修复，返回47GB遗漏原因/HTTP根/安全日志与独立重验，不要求Agent绕过。

## 最小构建意图（未实施，非已确认命令）

从既有working_file_map.csv的185项正清单逐字节复制至**待平台确认的普通项目输出目录**；拒绝路径穿越、哈希/尺寸不符、原项缺失；输出只含185原项，研究材料/新脚本/平台依赖不混入，生成独立验证报告列47GB与185原项匹配。不改扩展名、压缩、SDK、存档或语义。具体命令、目录名称与平台打包行为尚未获官方合同，因此不写可执行脚本或伪配置。

当前状态仍BLOCKED；没有这次补充授权后的新build或浏览器PASS。请求补齐正式能力后继续。
