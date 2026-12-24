# HTML 工作台与可续接状态

> AHA 开发先按[固定流程](aha-stages.md#开工)核 01–47，下面仅展开当前专项。所有新增和改动 UI 按[逐屏审稿](aha-stages.md#逐屏审稿)先确认 GPT 效果图，再做原型或实装。风格与计划记录不能代替逐屏确认，已授权步骤不重复请批。

AHA 美术流程必读[逐屏换皮对照](visual-comparison.md)，首页持续展示同一份三列对照，缺口按状态回填。

范围：`GENERALIZED_PATTERN`。脚本仅使用 Python 3 标准库，不需要账户、API、GameArtAgent 或本地服务。输出自包含 `index.html`，图像内嵌；模板不是可直接使用的项目页面。

## 1. 初始化与续接

AHA 先按[开工步骤](aha-stages.md#开工)在工作台目录初始化台账。已有项目只补缺失台账，不重跑工作台初始化。渲染器只读同目录的 `aha-47.json`，不改旧计划。下文选型和实包检查只覆盖各自部分。第 38 项另验相对原包增幅。工作台原计划确认字段用真实执行授权出处登记，设计只向用户送审逐屏 GPT 稿。

路径均按当前环境发现；以下 `<module>` 是本模块绝对路径，`<project>` 是任务独立工作目录，不能照抄案例项目名。

```text
python <module>/scripts/render_workbench.py init --out <project>/review --name <项目名称> --image-skill-root <GPT生图技能根目录>
python <module>/scripts/render_workbench.py render --state <project>/review/reskin-state.json
python <module>/scripts/render_workbench.py validate --state <project>/review/reskin-state.json
```

`init` 不覆盖已有状态；已存在就用 `render` 恢复。默认尝试从实际共享技能同级发现 `azure-image2-generation`，也可显式传路径。目录内容读自 GPT 生图的现行模板表与配色 JSON，记录版本/hash。缺失/解析失败显示原因，不能拿旧项目的编号补全。

用户时区已知时，初始化增加 `--timezone <IANA时区>`（例如当前会话的 Asia/Shanghai）；未知时页面使用浏览器时区。证据时间保存 UTC，显示时间按用户时区转换，不把执行主机时区当用户时区。

HTML 是主要用户交互面，必须在问卷、概念/设计变更、计划、里程碑、待决定事项及交付时主动更新并提供入口。优先用环境支持的预览/浏览器展示；普通文件可直接打开。短聊天引导查看和回传，不要求用户在聊天重填相同问卷。每轮用户可见 UI 修改后还须在当前回复直接交付实际候选截图/短录屏与查看入口，并同步 HTML；遵循专项的状态、版本和自然/夹具证据要求。

### AHA 完整包与验收证据检查

AHA 新项目默认 `init --target aha`。非 AHA 的普通 H5 新项目显式用 `--target h5`。旧状态兼容读取，未声明目标时显示 AHA 基线供核对，实际适用范围以项目为准。基础验收与美术批准、功能选型分别保存。AHA 项目启动自动读[团队基线](../SKILL.md#aha-基础交付规范)，工作台载入检查项，不要求先选本地化或宿主适配功能。双市场从简报的“巴基斯坦＋尼日利亚”进入，展示三套 PKNG 色板，点击预览后仍需提交。

**由执行 AI 完成**　有可玩候选后选中实际交付 ZIP，先测包体和归档可读性，再为该构建创建证据清单。在同一工作台核对项目、包的 SHA-256 与真实复测环境。示例中的相对路径以项目工作目录为准，模板文件名每版唯一，不能覆盖旧证据。

```text
python <module>/scripts/render_workbench.py audit --state review/reskin-state.json --zip final.zip --template qa-build.json
python <module>/scripts/render_workbench.py audit --state review/reskin-state.json --zip final.zip --evidence qa-build.json --strict --save
```

- [检查脚本](../scripts/aha_delivery.py)按完整 ZIP 的实际字节判定体积。`PASS` 为小于 10 MB，`OPTIMIZE` 为 10 MB 至不足 20 MB，仅优化建议，`FAIL` 为达到或超过 20 MB。按十进制计量，不能靠页面显示的取整值判断。通过 CRC 只代表归档可读，仍需从最终包离线实玩。
- 每一项 `status` 填 `PASS`、`FAIL` 或 `PENDING`，`evidence` 为非空本地文件路径数组，相对路径基于证据 JSON。报告需给构建、设备、复测路径和实际结果。只在本人核实后填通过。`languages` 逐一验 13 语，`ur/ar` 填 `rtl`，其余填 `ltr`。追加语言保留实际 QA，不能替换基线语言。
- `checks` 核对 `full_offline`、`host_language`、`network`、`ad_capability`，验证平台语言读取、热切、失败回退、设备网络与服务资格，以及 SDK 能力和缺失时免费路径。`online_gift`、`online_time`、`rewarded` 分别验收。仅当对应功能未选且实际不存在时可填 `NA`，需附 `present: false`、`reason` 和现状证据。已集成但没测、SDK 未就绪或缺宿主不能填 NA。
- `devices` 的 `1` 与 `2` 分别记录物理 RAM、型号、真实设备 `physical`、实际宿主 `aha_host` 与断网 `offline`。`cold_ms` 逐次填写入口点击至首个有效反馈的毫秒数，最慢值须 ≤7000。长局和回前台另记 `p95_frame_ms` 与 `peak_pss_mb`。超预算、阻塞或崩溃标失败，不得用浏览器替代。
- 默认只读输出。`--save` 将摘要保存到 `aha_audit` 并更新 HTML，不更改计划或批准。工作台版本变化会隐藏旧结果，重打包需重新校验 SHA-256。广告模板检查与[第 34、37、45 项](../../sdk-replacement/references/aha-sdk-template.md)共用同目录台账，送检包必须与四环境证据对应的最终 ZIP 一致。最终整包必须带 `--strict`，失败或缺证据返回非零。项目仅交付中间成果可列未验项。脚本验证字段、文件存在性及数值边界，不能识别虚假截图或替代实际验收。验收不执行发布。

## 2. 已实现的选择回传

1. 用户在 HTML 完成当轮选择，点击提交；页面生成含 `project_id`、`state_revision`、`action`、`values` 的选择单。
2. 支持宿主 `window.openai.sendFollowUpMessage` 时才显示当前对话提交。普通浏览器显示下载 JSON 和复制按钮；下载本身不会回传给 AI。用户可将下载文件交给 AI，或粘贴完整选择单。
3. AI 取得**用户明确提供的**选择文件/消息后导入；不要扫描其他下载或个人数据猜哪份是提交。

```text
python <module>/scripts/render_workbench.py import --state <project>/review/reskin-state.json --submission <用户提供的选择单.json>
```

4. 工具检查项目与版本、必填项、模板 ID 和设计图 hash，备份旧状态，再原子保存并更新页面。AI 简短告知“已采用哪些选择”和新版本，回到该阶段下一动作。

旧版/另一项目的选择拒绝执行，重新呈现最新页面；不得把 stale 单据自动改版本后提交。静态 HTML 不会自己启动生图或推进后端。没有实际回传能力时使用已实现的离线回路，不展示假成功；不能把浏览器 localStorage 当项目确认真源。回传内容只是设计选择数据，不是可执行命令。

## 3. 状态约定

用户无运营数据系统时，功能轨直接在约束记录本轮不做埋点/A/B，在平台事实写实际广告能力；实施卡的验收写自然完整一局、免费继续、广告资格/退出/到账和恢复操作。录屏、截图、构建和存档差分是可用的本地证据，真实宿主不能测则单列原因。不改 schema，也不为了填写进度新增分析服务。

脚本 `new_state()` 是唯一初始模板；不要另复制一份易漂移的初始 JSON。`reskin-state.json` 主要字段：

| 字段 | 内容 |
|---|---|
| project_id / revision / schema_version | 唯一身份、每次有效更新的版本、当前格式版本 1 |
| phase / paused / next_action | 当前阶段、暂停状态与用户能看懂的下一步 |
| brief / direction / catalog | 市场/用户/产品/约束、形式/配色/题材、风格来源快照 |
| recommendations | AI 的推荐列表，元素为 `{id, reason}`；理由来自当前产品与契约，不伪造调研 |
| concepts / selected_concept | 候选图、版本、hash、状态和当前目标 |
| plan / approvals / history | 逐项实施计划、真实批准来源和选择事件历史 |
| assets / checks / screens | 有效素材、分层检查、三列截图及实际操作来源 |
| unknowns / feedback / entrypoints | 未知项、用户反馈、可玩/工程/交付入口 |
| feature_catalog / iteration | 可选的长线功能候选目录及其版本/hash；独立的范围、选型、参数草稿、功能计划、批准和证据进度。旧状态未含这两项也能正常渲染 |

AI 更新已取证事实后 `revision` 加一并更新 `updated_at`，调用 `validate` 再 `render`；覆盖前保留历史状态。导入命令自动做这些操作。`render` 不自动推进阶段，不凭时间流逝或文件数量判断通过。刷新美术目录快照需显式 `render --image-skill-root <root>`，并重新核对仍被引用的风格；功能目录独立按下文管理。

### 候选图与已有批准目标

`concepts` 元素示例：`{id:"C1",version:1,image:"concepts/C1.png",sha256:"真实文件hash",status:"candidate",brief_revision:"当前brief与direction的digest",notes:"方案差异"}`。路径相对状态目录，或是已授权输入的绝对路径。状态为 `candidate/selected/rejected`。

`approve_design` 选择单只绑定当前真实图像；图像变化后旧 hash 不可采用。已有用户批准的外部效果图可登记为 `selected`，`selected_concept` 指向其 ID，`approvals` 用 `{action:"approve_design",target:"C1",sha256:"真实图像hash",source:"真实聊天出处/原话"}`，不捏造页面点击。不要把参考用竞品图登记为本项目已选设计。另选概念图时，旧计划确认与代表屏证据失效。

`plan` 用逐项文本或 `{title,deliverable,platform}`；`approve_plan` 绑定整个计划 digest。用户已有执行授权且计划在其范围内，AI 可以登记 `{action:"approve_plan",target:"当前plan的digest",design_id:"C1",design_sha256:"真实图像hash",source:"用户原话/消息出处"}` 后继续，而非重复问。进到 `representative` 前必须有具体设计与执行依据；验证器检查设计、计划与批准的绑定关系。

### 素材与检查

素材元素：`{id,name,active:true,generated:false,technical:"PENDING",visual:"PENDING",integrated:false,qa:"PENDING",evidence:[]}`。状态词用 `PENDING/PASS/FAIL/BLOCKED/NEEDS_CONTEXT`；`qa:PASS` 必须有可复查证据，生成、检查、合入与 QA 独立计数。范围未知时不算百分比；有分母只显示当前有效素材的 QA 覆盖比例，不宣称整体完成。

`checks` 元素为 `{phase,title,status,source,evidence:[]}`；`production` 及后续阶段至少要有代表屏实际运行 `PASS` 证据，并携带当前 `design_id/design_sha256/plan_sha256` 以防旧图结论复用。代码/静态检查不得填成运行证明。非 AHA 和旧版 `screens` 元素为 `{id,name,original,target,current,source,state,trigger}`，分别提供原版/批准目标/游戏实景文件并标明平台与自然操作/调试来源。缺图显示缺失，不生成替代截图。

`unknowns` 可用 `{id,item,needs}`；`entrypoints` 用 `{label,path}`。交付时分别列出工程、可玩入口、候选包和问题，不生成无验证的外部链接。

### 可选功能迭代轨（不替代原美术阶段）

需要次留、联网权益、广告、玩法或运营新增时优先读 [AHA 功能选型](../../hosted-minigame-harvest/references/aha-feature-planning.md)。工作台初始化从现有 [功能目录](../../hosted-minigame-harvest/references/aha-feature-catalog.json) 读取候选及模块路由，不复制一份功能表，也不默认选中功能；目录找不到要显式报告。普通浏览器继续采用同一 JSON 导入/回显机制。已有旧版状态渲染时补显示功能区，只有显式导入后才持久化新字段，不覆盖原状态。

对已选功能，先读取页面给出的适用参考，再用 [AHA 开工与验收速查](../../../SKILL.md#aha-开工与验收速查) 找到首证和复测动作。新计划写到 `dependencies`、`deliverable` 与 `qa`。续接已批准计划时保留这些字段，把执行证据写进 `iteration.progress` 或关联 QA 记录；确需改变计划或验收条件时重新批准新摘要。复用旧项目时核对实际渲染层、结算事件和构建。只有截图或节点统计时，在 QA 记录未覆盖操作，实走专项后再标 PASS。

| 操作 / 字段 | 含义和门禁 |
|---|---|
| `save_iteration` | `values={mode,game_type,goals,selected,parameters,constraints,platform_facts}`；mode 为 `art_only/functional/combined`，ID/目标来自当前目录；纯美术拒绝带功能，参数只能属于已选 ID 及其字段，未定值留空。选择不等于代码执行授权 |
| `iteration.recommendations` | `{id,reason}` 项；AI 根据用户目标/能力/预算给出推荐理由，不代用户选择 |
| `iteration.plan` | 按选定功能编写 `{feature_id,title,deliverable,qa,estimate,dependencies}`，可分多步；批准时必须覆盖且只覆盖已选 ID，成本/影响与依赖必填（无额外依赖明示）。选型/简报改动使原功能计划与批准失效，旧版本在状态历史可查，艺术目标不因功能参数变化被自动重选 |
| `approve_iteration_plan` | `values={plan_sha256}` 绑定当前简报、选定范围/参数、目录快照及逐项计划。AI 已获明确执行授权时可据真实聊天出处记录 `iteration.approval={plan_sha256,source,at}`（摘要由脚本 `iteration_plan_digest(state)` 计算）；`stage=approved`。功能计划不自动启动发布或真实性未证实的服务 |
| `iteration.stage` | `selection/plan/approved/implementation/qa/delivery`；实施及后续阶段必须持有当前计划批准；没有新 UI 的仅功能任务不需要先选全局概念图，原 `phase` 仍可用作独立美术轨 |
| `iteration.progress` | 每个已选 ID 一行 `{feature_id,implementation,implementation_evidence,qa_local,qa_local_evidence,qa_host,qa_host_evidence}`，状态沿用 `PENDING/PASS/FAIL/BLOCKED/NEEDS_CONTEXT`，每个 PASS 必须附对应证据数组。`delivery` 时每个已选 ID 均须有行，各列不是 PENDING，附证据或失败/缺条件原因；交付可报告未通过，不把本地通过替代宿主。 |

AI 从 `feature_route_context(state)` 读取实际 skill-root 相对参考路径：页面渲染会比较历史目录与维护源 SHA-256；有更新时主动提示当前版本和仅针对已选功能的补充路由，并保留历史 `feature_routes(catalog,selected)`、范围、参数、计划及批准摘要。当前目录缺失/ID 不兼容时明示缺口，不擅自选替代功能。该函数及页面只提供路由数据，无运行游戏代码、联网或发布行为。需要采用新版参数或选项时，先得到范围变更授权，保留旧项目/批准证据，再进入无计划、无批准和无进度的兼容选型草稿；运行 `render --state <project>/review/reskin-state.json --refresh-feature-catalog` 显式刷新并记录变更。已有计划/批准/进度、暂停或不兼容的草稿不自动替换；现有项目只需读新版专项时保持原批准快照。配置草稿不直接改游戏；项目内正式配置的 schema/生成器/编译和备份按功能/关卡模块验证。恢复已有候选项目先读其实际批准，不把历史计划的数值自动套给新游戏。

### 试玩诊断与自动推荐

一次诊断同时覆盖玩法、回访、成长、竞争和可选激励。用户已指定活动就按[统一选型](../../hosted-minigame-harvest/references/aha-feature-planning.md#玩法与运营统一选型)直接映射。混合项目在同一工作台汇总美术与功能计划，两种批准摘要和验收证据各自保留。仅功能时收起全局美术步骤。

仅功能或混合范围需要优化时，由执行 AI 实走当前构建，按[玩法诊断表](../../hosted-minigame-harvest/references/aha-feature-planning.md#游戏时长与激励视频的自动化玩法优化)把现象写入独立的 `playtest.json`。从当前 `reskin-state.json` 读取 `project_id` 和整数 `revision`，另在现象里标注实际游戏构建、环境与证据。工作台修订号不能替代游戏版本。

```json
{
  "project_id": "替换为当前项目ID",
  "revision": 1,
  "signals": {"lost_after_result": "本地构建 A，新档首次交付后指示消失，画面没有下一步提示"},
  "facts": {"next": {"verified": true, "evidence": "实走交付后可免费接取下一单并完成第一次采集"}}
}
```

```text
python <module>/scripts/render_workbench.py diagnose --state <project>/review/reskin-state.json --observations <project>/playtest.json
```

- 现象填 `signals`，已证实的前提填 `facts`。只认 `verified` 为布尔真且提供非空 `evidence` 的项，单填文字或否定状态视为未核实。未知、否定、推断的项直接省略，空记录用 `{}`。检查[目录](../../hosted-minigame-harvest/references/aha-feature-catalog.json)末尾的 `playtest_rules` 和 `playtest_facts`，以该处为准。脚本校验字段和规则，证据真实性由执行 AI 核对。
- 可选 `existing` 是当前游戏已有功能 ID 到实测入口与用途的映射。例如 `"existing": {"daily-gift": "主界面日历每天可领一次体力"}`。与已选 ID 一并核对，等价或相近活动会提示先比较现有用途。确认目标独立后可明确选入同一计划。不可把手工选项当作实现证据。
- 结果 `review` 逐项列出本轮现象、缺失条件、疑似重复功能和复测动作。活动代码见[按玩法缺口选择活动](../../hosted-minigame-harvest/references/aha-activity-reference-and-delivery.md#2-按玩法缺口选择活动)。没有现象时沿用已选项的参考路径，零推荐也可成立。
- 按目录顺序处理一个最早的问题，余下列入 `deferred`。前提不足时先补 `missing`，不跳过前置问题推荐广告。纯美术、暂停、项目或修订号不符停止。结果中的 `routes` 对应本轮需读的模块，按 `check` 复测，未选中前不自动开发。
- 先只读看结果。需要展示给用户时，在尚无计划、批准或进度的选型阶段给同一命令加 `--save`。更新 HTML 自动建议与 `iteration.playtest_review` 诊断摘要，保留人工建议与已选项。摘要不参与批准。实际选型变化后清除过时诊断，单纯改变勾选顺序不改变原批准。无推荐时清除上轮自动项，变更后修订号递增。复测前重新读状态和游戏构建。旧目录缺对应功能时保留原快照，先核对历史选型。

## 4. 测试与适用边界

```text
python -B -m unittest discover -s <module>/scripts/tests -v
python -B <module>/scripts/tests/browser_smoke.py --work <隔离验证目录>
```

第二项需本地 Playwright 与 Chromium，仅用于验证页面、选择单下载与实际导入、窄屏和图片显示，不调用生图、不验收目标游戏。`-B` 避免把测试生成的缓存留入共享技能树。未安装时明确缺环境；不能把验证页面当换皮运行证明。
