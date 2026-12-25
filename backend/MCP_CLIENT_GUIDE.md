# 游戏研发 MCP 客户端操作指南

**3.4.0 保留原有 21 个工具和入参。** 已接入 3.3.0 的客户端可继续用原地址、凭据和脚本。工厂按本次任务选择工具、精简上下文并按需展开 Skill。无需重新上传、重建项目或手动选择 Skill。

**新游戏链接指向本次操作对象时，优先调用 `create_project`。** 将原链接填入 `source_url`，`brief` 保留用户原话，省略 `production_plan`。例如“把这个游戏换成非洲主题，名字和 Logo 都改下”是一次工程任务。未取得工程时按回执说明原因并等待补件，禁止拆成 `start_image_job` 或改用空白项目。详见[新链接的处理顺序](#新链接的处理顺序)。

**免填 Token 上传。** 按[发送本机文件](#发送本机文件)用 `get_upload_info` 为工程 ZIP、图片或其他参考资料申请临时授权。只要当前 MCP 已连接且有上传权限，就不要再索取长期 Token 或翻找历史附件。

**下载图片、审图或终端遇到 TLS 重置和 curl 000 时，优先直接通过 MCP 取原图。** 普通轮询不带图片。3.2.1 起，`get_capabilities().workflow_features.inline_image` 为真时，请使用以下调用，每次取一张，无需另发 HTTP GET，无需终端令牌。

- 单图作业使用原提交身份调用 `get_image_job({"job_id":"完整作业ID","inline_image":true})`。
- 工单先用 `query_artifacts({"run_id":"运行ID","generated_images_only":true})` 取得清单，再逐张调用 `query_artifacts({"run_id":"运行ID","artifact_id":"产物ID","inline_image":true})`。已保存的失败工单图片也能领取。

工具返回原图的 MCP 图片块。需要存盘时，让客户端程序直接解码 `content` 中 `type=image` 的 `data`，用结构化回执核对 `sha256` 和字节数（单图 `bytes`，工单 `size`）。支持代码模式的客户端可在同一段代码中把原始结果交给本地文件工具。不要让模型转抄编码，不要把聊天预览或缩略图当成已保存的原图。只有本机文件写入并校验通过才能报告下载成功。

已配置工厂 MCP 的 Codex CLI 也可用[原图保存脚本](https://pagent.ahagamecenter.com/tools/game-download/mcp_save_images.py)，例如 `py -3 mcp_save_images.py --out "D:\GameArt" --jobs 完整作业ID1 完整作业ID2`。下载整批工单生成图时把 `--jobs ...` 换成 `--run 运行ID`。服务别名不同可加 `--server 别名`。脚本使用本地 Codex 的 MCP 配置，无需自行查找密钥。不会发起模型对话。

单图与工单编号不可互换。直接取图限每张 8 MiB，支持 PNG、JPEG、WebP 和 GIF，与 `temporary_download` 互斥。普通下载链接仍可用。

**终端显示 TLS 重置时**，先在当前客户端直接调用 `get_capabilities({})`，再用上面的 `inline_image` 调用检查原图。拿到 `transfer=mcp_image` 和图片块后无需再访问下载链接。桌面 MCP、终端脚本启动的 Codex CLI 和浏览器可能使用不同的网络设置。终端没有收到 HTTP 响应时，不要反复换令牌或重跑作业。需要手动存盘时可在普通浏览器打开[生成图取件页](https://pagent.ahagamecenter.com/tools/game-download/index.html)，选择“工单生成图”或“MCP 单图作业”。

## 已接入的客户端怎样更新

使用本人当前有效的 Bearer 令牌连接 Streamable HTTP 服务。换发后更新实际客户端中的凭据，重连并刷新 `tools/list`。脚本、定时任务及提示词中的旧接口见下表。已有项目和运行用原 ID 查询。

1. 服务版本见握手的 `serverInfo.version` 或 `get_capabilities().server_version`。以当前工具 Schema 为准。
2. 调用 `get_capabilities({})` 查看 `project_ids`、`can_create_projects`、`workflow_features`、`default_model_selection` 和 `model_runtime`。当前新项目默认使用服务器 API Key 和 `gpt-6.2-sol`。可以显式指定模型，阶段运行默认继承项目的选择。默认只检查配置。客户端只持有 MCP 令牌，模型密钥由服务器管理。
3. 从 `query_catalog({"kind":"guide"})` 返回的 `content` 读取本指南，支持 Resources 时也可读取 `game://guide/client`。只需上述只读检查即可验收连接，无须提交任务。按需用 `list_projects({})` 查当前身份可访问的项目。

**权限核对。** `project_ids: ["*"]` 表示全部项目，`can_create_projects: true` 表示允许创建项目及上传资料。两项同时满足即为完整 MCP 项目权限。关闭创建权限不等于只读。新身份不能代领其他身份的单图作业、上传原包或恢复基线；后两者还要求保有创建权限。网站登录和模型密钥不通过 MCP 令牌授予。不要在消息或 URL 中传递长期令牌。

## 从 2.x 升级到 3.x

| 旧调用或用途 | 当前调用 |
| --- | --- |
| `start_stage(execution_mode="standalone", …)` | 改用 `start_standalone_task`。已有显式阶段请求保留原 `stage`、需求、Skill、模型和请求标识，移除 `execution_mode`。 |
| 正式工程的 `start_stage` | 继续用 `start_stage`，传 `stage`，移除 `execution_mode`、`runtime_only`。 |
| `cancel_run` / `cancel_pipeline`、`resume_run` / `resume_pipeline` | 合并为 `cancel_task`、`resume_task`。把查询结果的 `control_target` 整个对象作为 `target`，附上本次操作的 `request_id`。 |
| `get_run_events(run_id, after, limit)` | `get_run(run_id, after_event=after, event_limit=limit)`，下页传 `next_event_cursor`。 |
| `get_pending_questions(run_id, offset, limit)` | `get_run(run_id, question_offset=offset, question_limit=limit)`，从 `interrupts` 取问题。 |
| `list_artifacts` / `read_artifact` | 均用 `query_artifacts`。列表用 `offset/limit`，取文件加 `artifact_id`，正文用 `text_offset/text_limit`。 |
| 旧脚本用 `get_run` 检查 Skill 或导入证据 | 加 `include_details:true` 获取 Skill 选择、冻结版本、实际读取记录和已产生的导入基线。 |
| `list_templates`、`get_template`、`list_skills`、`list_references` | 改用 `query_catalog` 的 `templates`、`skills`、`references`。读取完整模板传 `{"kind":"templates","id":"web-game"}`。 |
| `get_project_upload_info` / `get_reference_upload_info` | 改用 `get_upload_info`，分别传 `kind:"project"` 或 `kind:"reference"`。 |

## 选哪个入口

示例 ID 均替换为实际回执值。每次新操作生成并保存 `request_id`（1–128 位，字母、数字或 `_.:-`）。临时上传可省略该参数，由服务器生成。超时重试复用原标识与完整参数，跨版本沿用原模型选择。

### 新链接的处理顺序

Poki 新链接使用用户原始要求，不附加来源核对模板。示例为 `{"name":"原包核对","request_id":"poki-import-01","source_url":"https://poki.com/zh/g/example","brief":"仅获取原包"}`。仅取包不启动制作。用户明确指定完整计划时，找包成功后保留计划草稿。

MCP 会在路由前清理旧版来源说明。清理后只剩一条游戏链接时仅取包，仍有换皮、改名、Logo 等需求时按剩余内容分派。明确的“禁止联网”“不要下载运行包”“只查已登记工程”仍有效。已提交的历史任务不会自动重跑，旧的只读核对任务改为取包时使用新 `request_id`。

收到 `awaiting_source` 先读 `source_check`。Poki 的 `mode` 为 `registered_only` 时只查团队登记，为 `metadata_only` 时允许核对详情页身份和同版登记，为 `capture` 时允许继续取包。`listing` 仅表示详情页检查结果，只有 `capture_attempted=true` 才能报告已尝试采集运行包。已有 `runtime_package` 时先说明已取得运行包和实际验证状态。

Unity WebGL 的普通链接保持默认。若 `source_check.recovery_route=unity-webgl`，沿用 `source_upload` 接收开发者同版 ZIP。只有明确要求用开发者上传件恢复 Poki 游戏时才传 `unity_upload=true`。此时 `mode=user_upload`，页面只用于核对身份。补件后原参重试，传错版本以新回执的上传标识补正。工厂核对程序和资源后自动进入四阶段，断网双端实操通过才交付，不自动发布。禁止把仅有启动页、Logo 或上传回执当作完整换皮。

1. 用户要求在新链接指向的游戏上取包、试玩、修改界面、改名、加关卡等，均先通过 `create_project` 确认来源。无创建权限时说明权限缺失。Yandex Games 按应用 ID 核对来源，包括团队登记的工程、已提交的同版工程和开发方授权的发布来源。公开详情页本身不保证可取得工程。
2. `acquiring_source` 按 `poll_after_seconds` 原参重查。收到 `needs_source_selection` 时确认目标或用途。收到 `awaiting_source` 时转达 `message`，登记来源后按原参数重试。若回执含 `source_upload` 且用户已提供可修改的原包，调用 `get_upload_info` 时沿用其中的 `kind`、`temporary_upload`、`request_id`，补充本机文件名、字节数和摘要。上传后用最初的建项参数和建项请求 ID 重试。自有站点修复缺件后等一分钟再试。
3. 已启动的独立任务按 `standalone_run.id` 查 `get_run`，管线按项目 ID 查 `get_project`。可编辑静态 H5 的换皮加改名、Logo 走一个含美术的编码任务，直接交付可运行版本。换皮加关卡默认运行四阶段，自动发布关闭。已启动的任务无需再次派工。
4. 只有导入结果时，按用户原始授权决定后续操作。仅取包就交付可用原包。只读试玩已导入静态 H5 用 `stage="test"`、`runtime_only=true`。创建项目本身不授权额外制作、修改或发布。
5. 已交付的独立 H5 任务如有 `get_run.delivery.play_url`，把它和下载结果一起返回。浏览器需先登录 Game Agent。链接按当前登录会话获取本次副本的试玩入口，不会发布游戏。

创作参考仅写入 `brief`。单纯咨询、分析建议、明确暂缓或仅贴外部门户页面时不自动取包或生产。只贴授权目录内的单个自有 H5 链接可以直接取包，不启动制作。已有项目上的任务沿用原项目 ID。

### Three.js 独立重构

Three.js 独立重构按需求与静态 H5 工程内容识别。链接传 `source_url` 和原始需求，已取得的采集包和登记包可直接参与识别，无需重复上传。匹配自动改版时用 `get_project` 跟踪已启动的 `three-web-recovery` 管线。已有工程回执传 `source_import.upload_id`，保留指定素材用 `preserve_paths`。省略 `production_plan`，仅在返回草稿且用户已要求执行时调用 `start_pipeline`。纯取包、明确排除重构或测试、普通单图和自定义计划保持原范围。

要沿用现成品牌图、场景材质，在需求中明确复用，把有唯一用途的上传图片回执放入 `references`。文件名带 `logo` 表示品牌图，`tile`、`texture` 或 `ground` 表示局内材质。原型自动清点，图片齐全时脚本直接交接，代码阶段使用包内 Three.js 和现有素材。最后只对同一份构建做一次桌面及手机断网实操，测试失败可能触发返修。验收成功用测试阶段 `get_run.delivery` 取登录预览和两个 ZIP，默认不发布。

### 已有项目与单图

**单图生成或编辑。** `start_image_job({"request_id":"icon-01","prompt":"生成一张透明底的海洋主题游戏按钮图标"})`。先看能力里的 `single_image.configured` 与 `project_required`，后者为真时传入有权访问的 `project_id`。编辑已有图时在 `reference_paths` 中传最多四个已上传的图片引用。返回作业 `id` 后用 `get_image_job({"job_id":"example-job"})` 轮询，`completed` 后加 `inline_image:true` 从工具响应取 PNG。

新作业省略 `model` 就会跟随服务器默认图片型号，客户端无需配置生图代理。仅在用户要求固定型号时传 `model`。从提交和查询回执的 `model` 核对本次选择。复用原 `request_id` 和参数会取回原作业，保留当时的型号。

**同一工单制作多张图。** 说明哪些素材互相独立、哪些需要先确认前一张。工作流可在同一轮并行生成两张不同路径的独立图片。需要确认效果后再继续时，请写清楚确认节点。无需拆成多份工单。可用 `get_capabilities` 查看 `model_runtime.capabilities.image_service.default_model`，每张图实际使用的型号以运行回执为准。

**单做一项工作。** 在已有项目的副本做策划、换皮、开发或测试，用 `start_standalone_task` 传用户原话：

```json
{"project_id":"example-project","request_id":"skin-01","prompt":"给这个项目换海洋主题，保留原玩法和动画。"}
```

省略 `stage` 时由工厂从原话选择阶段和 Skill。回执为 `routing` 时按 `poll_after_seconds` 用原参数重查同一工具；`started:true` 后以返回的 `id` 查询 `get_run`。若为 `needs_clarification`，向用户转达实际问题，得到补充后用新标识提交完整需求。`requires_pipeline` 表示应核对用户对全流程或发布的要求，再转相应入口。`routing_failed` 时先看具体错误，排除原因后用新标识重新分派。

已经知道阶段时，显式传 `stage` 就会直接启动。四个值为 `prototype`（策划）、`art`（美术）、`code`（开发）、`test`（测试）。调整 Skill 时须指定阶段；`skill_mode:"auto"` 可用 `skill_paths` 补充、`excluded_skill_paths` 排除，`manual` 采用显式列表。用 `query_catalog({"kind":"skills"})` 获取路径。预览独立任务时，给 `preview_skill_selection` 传入相同的 `project_id`、`stage`、`prompt` 和 `execution_mode:"standalone"`。例如“比较三款 H5，只交付竞品分析报告”会按竞品分析选择 Skill，手选的额外 Skill 仍会冻结并核验读取记录。

**空项目补充静态 H5 工程。** 只有用户明确授权基于导出包开发时，才给 `start_standalone_task` 传 `stage:"code"` 和 `h5_export`。填本人项目上传的 `upload_id` 或参考 ZIP 上传回执的 `reference_path`（二选一），`project_root` 是包内含外层 `index.html` 的目录，顶层填空字符串。确认 HTML 使用 GBK/GB18030 时可加 `html_encoding:"gb18030"`，只转码副本中无法按 UTF-8 读取的网页。原工程、上传原件不变，普通参考附件不会自动当作工程。已导入的工程直接用原副本，不传此参数。

```json
{"project_id":"example-project","request_id":"export-code-01","stage":"code","prompt":"在导出包副本里修改首关玩法，保留原入口。","h5_export":{"upload_id":"0123456789abcdef0123456789abcdef","project_root":"site"}}
```

静态 H5 和已导出的 Cocos 网页直接暂存可运行入口和资源，无需补 npm 构建脚本或测试记录。旧任务若只收到参考附件，`answer_questions` 和 `resume_task` 都不会替换已冻结的工作区。先确认原任务已停止，再在同一项目用新请求标识提交；不要同时运行两份。

**只读试玩已导入的静态原包。** 导入记录为 `static-web` 且只要浏览器运行报告时，用独立任务 `stage:"test"` 配 `runtime_only:true`。也可只描述试玩需求让工厂判断。编写回归用例走普通测试。

```json
{"project_id":"example-project","request_id":"playtest-01","stage":"test","runtime_only":true,"prompt":"只读试玩外层入口和游戏页，验证能否进入关卡，交付报告。"}
```

**正式工程手动推进。** `start_stage({"project_id":"example-project","stage":"prototype","request_id":"stage-01","prompt":"确定首关目标和胜负条件。"})` 在正式工程执行。按原型、美术、代码、测试的顺序推进。重做上游阶段会使下游确认失效。仅在 `get_run.requires_confirmation=true` 时将产物交给用户核对，再调用 `confirm_stage({"project_id":"example-project","stage":"prototype","run_id":"example-run","request_id":"confirm-01"})`。独立任务直接领取产物；全流程的阶段交接由调度器处理。

**完整制作。** 用 `query_catalog({"kind":"templates"})` 选模板，按 `id` 获取完整配置。将 `brief`、模型、参考与知识路径、`production_plan` 等创建参数复制到 `create_project`，填入项目名、请求标识与用户需求。模板顶层 `id`、`schema_version` 和 `description` 仅用于目录。保留四阶段、美术要求和发布方式，用户确认计划后调用 `start_pipeline({"project_id":"example-project","request_id":"pipeline-01"})`。通过 `get_project` 读取 `pipeline.status` 和 `pipeline.run_id`，再用 `get_run` 看步骤细节。

## 广告处理范围

默认保留现有广告、SDK 和官方模板，不新增广告。只读检查不授权修改。按原话提交本轮需求，保留用户指定的范围和例外。工厂按需选择 `game-ads`。在 `get_capabilities` 返回的 `workflow_features` 中，`h5_ads_opt_in` 表示广告处理由用户明确指定，`h5_ad_placeholders` 表示支持广告占位。

| 用户需求 | 处理范围 |
|---|---|
| 新增排行榜、换皮或优化包体 | 保留原广告接入和 AHA 官方模板，无需清除 SDK 或补交广告位清单。 |
| 仅去掉插屏广告 | 只移除插屏，保留其他点位和共享 SDK，不要求空位清单。 |
| 移除全部旧广告并保留空广告位 | 按要求清理投放接入，保留业务触发点和 `ad-slots.json` 清单。 |
| 接入 AHA 激励广告 | 仅处理指定接入，不顺带新增插屏或横幅。 |
| 调整插屏频控 | 只改指定策略，保留其他广告和 SDK。 |
| 核对官方广告 SDK 是否正常 | 只检查并报告问题，保留工程原样。 |

构建失败时报告具体原因，不擅自删除 SDK。发布仍需用户授权。

## 同一工程上组合需求

普通编码任务默认只构建可运行版本，普通全流程的自动 `test` 阶段归档已有构建。独立测试用 `stage:"test"`。Three.js 与 Unity 恢复项目自带断网双端简测。Three.js 已交付或双端简测明确退回后，可传 `start_pipeline.revision_brief` 仅返修开发与验收，复用原型和美术。

例如同事说“原玩法加一关，换海洋风格的皮肤，只用现有素材，不用测试并打包”。对已有项目，客户端只需提交一次 `start_standalone_task`，在 `prompt` 中保留原话和限制。

```json
{"project_id":"example-project","request_id":"ocean-01","prompt":"原玩法加一关，换海洋风格的皮肤，只用现有素材，不用测试并打包。"}
```

- 同一副本上改玩法并换皮按独立编码处理，保留图像处理能力。明确要求只用已有素材或禁止生图时，本次不提供生图工具。明确整项免测的交付须标为未验收。只排除某个测试、询问能否免测或明确要求完整验收时，不能按整项免测处理。
- 只换皮、保留原玩法和动画用独立美术。只检查换皮后游戏是否正常用独立测试。仅供查阅的 Skill 不授予额外操作权限。显式指定阶段时保留该阶段。
- 对新任务，`get_run` 返回 `context_version: 2`。使用 `include_details:true` 查看 `skill_selection`、`skill_snapshot` 与 `skill_reads`。自动选中的部分内置 Skill 使用精简入口，`sha256` 是本次入口摘要，`source_sha256` 是完整原文摘要。工厂可按需读取原文及配套资料。显式指定的 Skill、用户修改过的版本和旧运行保留完整入口。
- 查看请求规模时，给 `get_run` 传 `after_event`，在 `model_started` 的 `data` 查看 `estimated_system_tokens`、`estimated_user_tokens`、`estimated_history_tokens`、`estimated_tool_tokens` 和 `context_tool_count`。这些是按文本长度估算的分项，图片单列，适配器缺少工具信息时省略相关字段。费用核对仍采用供应商实际返回的用量。

## 3.2 分版本开发和验收范围

**已有项目直接改版**可以调用 `start_standalone_task`，把用户原话传给 `prompt`。例如「改游戏玩法并换皮，不用验证测试」会选择编码副本，按改版范围选用美术工具。原工程保留，不发布。只要求换皮并保留原玩法时仍可单做美术。给普通可编辑游戏链接同时要求换皮和加关卡时，明确免测也会转入独立编码。无法独立运行、必须专门恢复的原包不能用免测代替恢复。

**连续开发**可以说「按工程内的计划先做 R1.1，再按计划推进到 R6」。明确的连续编号会展开成 R1.1、R2、R3、R4、R5、R6。要逐条核对或指定非连续版本，请直接传清单。以下示例适用于已导入且包含 `docs/baseline.md` 的工程。没有清单时去掉 `baseline_path`。

```json
{
  "project_id": "example-project",
  "request_id": "levels-01",
  "prompt": "按已审清单继续开发，保留原动画和存档。",
  "execution": {
    "baseline_path": "docs/baseline.md",
    "milestones": [
      {"name": "R1.1", "request": "换皮", "requirements": ["替换地图贴图", "更新关卡图标"]},
      {"name": "R2", "request": "丰富关卡", "requirements": ["增加奖励关", "增加新关卡计分规则"]}
    ]
  }
}
```

- 一次最多 12 版，每版最多 50 条。省略 `requirements` 时按整版目标开发。空数组 `milestones:[]` 关闭自动拆版。工厂逐版保留源码快照，无需逐项提交证据或补写验收报告。相同请求重试请保持原参数和 `request_id`。
- 编码各版默认使用 `execution.verification="basic"`。旧客户端传 `full` 或续做旧编码工单也只构建，已交付的版本保持原样。用户明确要求连构建也跳过时，独立编码可传 `none`。不要把 `acceptance=build_only` 或 `unverified` 当作测试通过。
- 普通导入工程的原型阶段默认用 `minimal` 检查构建入口。独立副本没有前置原型复测。复用已审清单时传工程 ZIP 内的相对路径 `baseline_path`，工厂会核对首次输入与导入原件，并持续校验清单摘要。其他会话、本机文件路径和未上传的清单不会自动传入。
- 一个 `run_id` 贯穿所有版本。断开聊天后工厂继续工作。用 `get_run` 看 `milestone_progress` 和 `delivery_state`，`partial` 表示只交付了部分版本。已完成版本的 `milestones[].artifact_id` 可随时交给 `query_artifacts` 下载该版源码 ZIP。有历史证据时可用 `include_details:true` 查看。待答时用 `answer_questions`，失败时用最新 `control_target` 调 `resume_task`，不要另开任务重做第一版。
- 普通任务每段 1000 个图步。每个阶段或版本在一次尝试内最多 3 段，只有近期有新写入或验证证据、且检查点可继续才自动续跑。专用恢复沿用其单段额度。查看 `activity.segment`、`step_limit`、`remaining_steps`，图步数不能当作完成百分比。若连续 15 分钟没有有效进展且反复执行相同操作，或达到时间、用量预算，工厂会保留检查点并说明原因。无需每隔几分钟自行重复启动。

## 批量素材与配置分析

继续用现有的 `start_standalone_task`、`start_stage` 或 `start_pipeline`。无需在客户端安装 JavaScript 运行库、填写新参数或切换模型。可以直接说「基于已导入的游戏，批量清点贴图、按哈希去重，再按映射换皮，保留玩法和动画」。

- `get_capabilities().workflow_features.readonly_code_interpreter` 表示服务器已支持自动选用只读分析。单图作业、简单改动和原包只读试玩沿用原流程。
- `get_run.interpreter_reason` 说明当前任务具备分析能力的原因。实际执行要看 `get_run` 传入 `after_event` 后返回的 `interpreter_read` 和 `interpreter_completed` 事件。前者记录调用的只读工具，后者记录读取次数、耗时及是否成功。没有这些事件时，不要断言调用了解释器。
- 参考包分析只读项目明确引用的 ZIP。程序仅负责汇总、对比和计算映射。实际换图、写配置和构建各有独立回执，分析成功不代表已经替换。原有 Skill 和脚本照常使用。
- 加入该能力之前创建的运行在恢复时保留原有工具集合。现有工具仍可完成任务，无需为此重开运行。

## 发送本机文件

用户可以直接说「把下载目录里的 game.zip 作为工程上传，只检查能否导入」或「把 cover.png 和 style.md 上传为参考资料，给我两个引用路径」。按用户要求逐文件处理。仅上传时不要启动开发、调用模型或发布。

| 文件用途 | `kind` | 回执怎样用 |
| --- | --- | --- |
| 已有游戏工程 ZIP，最多 500 MB | `project` | 拿 `upload_id` 调 `inspect_project_import`。如 `needs_root:true`，从 `candidates` 选根并复查。新项目用 `create_project.source_import`，原空项目接静态 H5 用上文的 `h5_export`。 |
| 说明、参考图、素材或交接包 | `reference` | 拿 `reference_path` 填入 `create_project.references`、`start_image_job.reference_paths` 或 Unity 交接清单的 `plan_reference`。 |

1. 确认 `can_create_projects:true`。在能读取原件的客户端计算原始字节数和 SHA-256。若当前会话读不到文件，请在文件所在设备的已接入客户端执行。服务器无法读取另一台电脑上的本地路径。
2. 调 `get_upload_info`，传 `kind`、`temporary_upload:true`、`filename`（仅文件名）、`size_bytes`（整数）和 `sha256`（64 位十六进制）。可省略 `request_id`，服务端按同一文件稳定生成。若返回 `matched_upload` 对象，核对后直接复用回执。
3. 需要传文件时，只向已配置工厂同源的 `url` 发送 HTTP POST。将响应的 `filename` 和 `request_id` 编码为查询参数，带 `upload_headers` 中的 `X-MCP-Upload`，设 `Content-Type: application/octet-stream`，正文直接发送文件字节。禁止附加 Bearer 或跟随重定向。核对回执的 `bytes`、`sha256` 和对应的 `upload_id` 或 `reference_path` 后再报告成功。
4. 终端 TLS 连接重置或无法直传时，在同一设备的浏览器直接打开正式站本次返回的 `browser_upload_url`，选择同一文件并上传，无需填写 Token。完成后用同一身份和原参数重查 `get_upload_info` 取回执。只在本机使用临时链接，不要将链接或授权头贴入聊天、命令行或日志。

授权仅限当前身份、用途、文件名、请求标识、字节数及摘要，须在 15 分钟内开始上传（`expires_in_seconds:900`），成功后失效。断线、过期或服务重启后按原参数重查。命中回执就结束，否则用新授权上传。文件变化时重新计算大小和摘要并换用新标识。

可选用[上传脚本](https://pagent.ahagamecenter.com/tools/game-upload/factory_curl.py)。`python factory_curl.py --prepare "game.zip" --kind project` 输出工具入参。参考资料用 `--kind reference`。由客户端将工具返回的完整 JSON 对象通过标准输入传给 `python factory_curl.py --upload "game.zip"`。旧程序仍可用原 Bearer 上传，工程也可仅传 `kind:"project"` 和 `sha256` 查已有回执。

Unity WebGL 最终交接包上传后，查 `get_capabilities().import_runtime.unity_writeback.available`。获准回写后，在清单指定的隔离项目上调用 `apply_unity_web_replacements({"project_id":"example-project","request_id":"writeback-01","plan_reference":"<上传回执的 reference_path>"})`。从回执 `download_urls` 取游戏、报告、启动证据和回滚包。`applied` 表示已回写并通过启动检查。

## 接收进度、回答问题和取结果

独立任务不主动推送。按 `poll_after_seconds` 调用 `get_run`，即使事件页为空，也要读取顶层状态和 `work_progress`。汇报 `last_work`、`last_work_at`（最近可核实的工作与时间）、`current_action`（当前操作）和 `blocked_reason`（阻塞或近期失败原因）。时间为空表示尚无可核实记录，不能以推理次数估算完成百分比。

重复操作且持续 15 分钟无新增产出或有效验证，或连续 30 分钟没有新产出、有效验证或新证据，会在安全的调用边界触发保护。看到 `status:"interrupted"` 且 `work_progress.stalled:true` 时告知用户具体原因，先处理阻塞，经确认再用最新 `control_target` 调用 `resume_task`，不得定时自动重试。`awaiting_input` 则按 `interrupts` 提问并使用 `answer_questions`。

**只取已有文件时，直接查原任务。** 如果 `activity.phase=model_inference` 且 `http_status=503`，失败发生在模型调用。看 `artifact_count` 和 `artifact_access.generated_image_count`，有预览即可下载，仍要区分预览与最终验收。无需恢复任务、重新生图或换令牌。

需要另走 HTTP 且终端没有长期令牌时，可按需请求 5 分钟的单文件下载头。只取本次任务的生成图（排除参考图）可调用

```json
{"run_id":"example-run","generated_images_only":true,"temporary_download":true,"limit":20}
```

以上为 `query_artifacts` 参数。按 `next_offset` 续查时保留两个选项。单件下载用 `query_artifacts({"run_id":"example-run","artifact_id":"example-id","temporary_download":true})`。独立单图完成后用 `get_image_job({"job_id":"example-job","temporary_download":true})`。

每份文件仅向已配置工厂同源的 `download_url` 发 GET，原样使用本项 `download_headers`，不要附加 Bearer 或跟随重定向。核对 `sha256` 和 `size`（单图用 `bytes`）。临时头不要写进 URL、命令行、日志或回复。过期或服务重启后重新查原文件，403 时核对项目权限或单图提交身份。客户端仍须正常连接 MCP。

在[浏览器取件页](https://pagent.ahagamecenter.com/tools/game-download/index.html)选择图片来源。浏览器逐张核对大小和 SHA-256 后在本机生成 ZIP，原图合计上限为 200 MiB。链接只可预填编号，不能包含凭据。

- 工单生成图使用运行 ID，可在页址结尾加 `#运行ID`。优先使用工作台登录，自动排除参考图。MCP 令牌方式最多读取 50 件产物。
- 独立单图选择“MCP 单图作业”，每行填一个完整作业 ID，最多 20 个。可在页址结尾加 `#jobs=作业ID1,作业ID2`。仅原提交方可在正式站输入本人的 MCP 令牌领取。不要在聊天中发送令牌，只有客户端持有令牌时用上面的 MCP 直接取图。

在取件页展开“终端提示 TLS 重置？”并点击“只检查连接”，无需令牌。Windows 上也可下载[连接检测脚本](https://pagent.ahagamecenter.com/tools/game-download/check_connection.ps1)，在系统 PowerShell 和出错的 Codex 或 DSH 终端各运行一次 `powershell.exe -NoProfile -File .\check_connection.ps1`。无凭据时健康检查、MCP 入口和单图接口应分别返回 200、401、401。只有内置终端失败时检查该进程的代理与联网权限。两边都失败但浏览器成功时，核对终端与浏览器所用的代理和证书信任设置。保留证书校验和网络访问策略。

浏览器也无法访问时，由有权限的同事在能连接工厂的设备上下载并通过团队认可的渠道转交 ZIP 文件。收到后按包内 `SHA256SUMS.txt` 核对原图，再继续用本地文件工作。

- 汇报当前操作时读取 `get_run.activity.phase`、`started_at`、`elapsed_seconds`、`last_activity_at`。例如可显示正在执行 `import:check` 及耗时。运行中 `progress` 可为 `null`，失败时查看 `error_kind` 和相关命令。
- 净化过的历史工程包使用新产物 ID 和 SHA-256。旧链接返回 404 时，在同一运行调用 `query_artifacts`，根据 `replaces_artifact_id` 对上原回执，下载新版并校验。使用该工程再次导入时选新版 ZIP。
- **状态与日志。** `get_run({"run_id":"example-run","after_event":0})` 从头取事件。用 `next_event_cursor` 续读；`has_more_events` 为真时继续翻页。各运行保留游标，按建议间隔轮询。各阶段记录见 `stages[].run_id`。
- **大量贴图的运行。** 工厂会自动缩减模型请求里的历史读图，保留当前检查需要的图片和可回读的原文件。历史引用保留路径和 SHA-256。同一文件哈希相同时，可以沿用已经核实的观察结果。需要同时比较几张图时，可把它们放在同一批读取。用 `get_run` 查看 `visual_context_compacted` 事件，`before_bytes`、`after_bytes` 表示图片编码的字节数。恢复旧任务时使用原运行的 `control_target`，已有素材可直接复用。
- **图片调用遇到连接故障。** 已经压缩过的调用在同一图步恢复时，可使用原分辨率的高画质 WebP 副本完成传输。查看事件中的 `retry_graph_step` 和 `full_resolution_preview_images` 即可核对。模型后续可重读原图，继续写代码等纯文本操作时会自动缩减历史图片。
- **连续出现图片传输故障。** 同一运行的同一模型在两个不同图步成功用小体积副本恢复后，工厂会提前缩减后续批量查图的请求。看到 `reduced_batch_uploads=1` 就表示这一批用了高画质副本。需要原始像素时让模型单独读一张图即可。
- **等待输入。** 当 `requires_input:true` 时，读取 `interrupts` 里的原始问题和 ID。若 `has_more_interrupts:true`，用 `question_offset=next_question_offset` 取全。按用户实际回答一次提交所有当前问题，例如 `answer_questions({"run_id":"example-run","request_id":"answers-01","answers":{"example-question":"保留棋子原动画。"}})`。提交后从原检查点继续。
- **在网页试玩。** 登录工作台，打开项目并选择对应的独立运行。有可玩构建时，右侧会自动加载该次运行的游戏。独立试玩页的浏览器存储只在本次打开期间有效，刷新会清空。只交付报告的运行会直接展示可下载的任务产物。
- **独立任务交付。** 完成后从 `get_run` 的 `delivery.items` 选文件，用当前 MCP Bearer 直接 HTTP GET 其 `download_url`，核对 `size` 和 `sha256`。以原标识和参数重试 `start_standalone_task` 也能取得清单。最多 8 项，依次优先列主工程 ZIP、其他交付 ZIP、阶段报告或美术清单、常规文件。
- **完整目录与预览。** `delivery.has_more:true` 或服务未提供 `delivery` 时，从 `query_artifacts(run_id, offset=0)` 开始，按目录的 `next_offset` 翻页。目录也含运行中预览；文本按 `artifact_id`、`next_text_offset` 续读。
- **发布。** 用户授权发布且当前可运行构建已确认时，使用计划的自动发布，或显式调用 `publish_project({"project_id":"example-project","slug":"orchard-run","request_id":"publish-01"})`。用 `get_project.publication.url` 交付实际试玩地址。

## 停止、恢复与重复请求

用户要求停下时，对单个运行先查 `get_run`，整条计划先查 `get_project`。使用最新返回的顶层 `control_target`。其中 `kind:"run"` 影响该次运行，`kind:"pipeline"` 影响整条计划。即使从运行查询取得，如果该阶段由流水线接管，目标也可能是 `pipeline` 并绑定当前步骤。`null` 表示当前没有可控制的目标。

若目标为 `{"kind":"run","run_id":"example-run","attempt":1}`，则调用 `cancel_task({"target":{"kind":"run","run_id":"example-run","attempt":1},"request_id":"stop-01"})`。恢复时重新查询目标，原样传给 `resume_task`，使用新标识。服务重启后的 `interrupted` 运行可显式恢复。客户端断线期间后台仍可继续，先查状态。

**用另一个模型接手。** 例如“把刚才 Claude 画到一半的换皮任务交给 GPT 6.2 Sol，沿用已有素材”。先找到持有这些素材的那次运行，查询 `get_run`。如果其 `control_target` 为下例的目标，就调用 `resume_task`：

```json
{"target":{"kind":"run","run_id":"example-run","attempt":3},"request_id":"resume-art-gpt-01","model_provider":"api-key","model_id":"gpt-6.2-sol"}
```

省略两个模型参数就沿用上次选择；只给 `model_id` 会沿用该运行的来源。`api-key` 使用服务器的密钥。新模型在相同运行 ID、检查点、工程副本和已落盘素材上继续，无需重新上传。多轮独立任务各自保存工程副本，请选择拥有所需素材的运行。流水线只有当前可恢复的阶段会换模型，后续新阶段按项目配置执行。待回答时使用 `answer_questions`。

同一次控制请求重发时复用原 `target`、模型参数和 `request_id`。`affected_target` 表示实际目标，`replayed:true` 表示命中旧收据。同标识改参数会冲突。恢复后用 `get_run` 核对 `attempt`、`model_provider` 和 `model_id`。
