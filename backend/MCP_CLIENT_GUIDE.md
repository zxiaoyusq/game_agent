# 游戏研发 MCP 客户端操作指南

## 已接入的客户端怎样更新

服务地址和权限未变时，沿用原 Streamable HTTP 地址及 Bearer 令牌，重连并刷新 `tools/list`。脚本、定时任务及提示词中的旧接口见下表。已有项目、运行和单图作业继续用原 ID 查询。

1. 服务版本见握手的 `serverInfo.version` 或 `get_capabilities().server_version`。以当前工具 Schema 为准。
2. 调用 `get_capabilities({})` 查看 `project_ids`、`can_create_projects`、`workflow_features`、`default_model_selection` 和 `model_runtime`。当前新项目默认使用服务器 API Key 和 `gpt-6.2-sol`。可以显式指定模型，阶段运行默认继承项目的选择。默认只检查配置。客户端只持有 MCP 令牌，模型密钥由服务器管理。
3. 用 `query_catalog({"kind":"guide"})` 读本指南，支持 Resources 时也可读取 `game://guide/client`。这些入口可在 `get_capabilities().client_guide` 中发现。用 `list_projects({})` 查当前身份可访问的项目。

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

示例 ID 均替换为实际回执值。每次新操作生成并保存 `request_id`（1–128 位，字母、数字或 `_.:-`）。超时重试复用原标识与完整参数，跨版本沿用原模型选择。

**单图生成或编辑。** `start_image_job({"request_id":"icon-01","prompt":"生成一张透明底的海洋主题游戏按钮图标"})`。先看能力里的 `single_image.configured` 与 `project_required`，后者为真时传入有权访问的 `project_id`。编辑已有图时在 `reference_paths` 中传最多四个已上传的图片引用。返回作业 `id` 后用 `get_image_job({"job_id":"example-job"})` 轮询，`completed` 后用回执里的 `download_url` 取 PNG。图片工具参数 `model` 指图片型号。

**单做一项工作。** 在已有项目的副本做策划、换皮、开发或测试，用 `start_standalone_task` 传用户原话：

```json
{"project_id":"example-project","request_id":"skin-01","prompt":"给这个项目换海洋主题，保留原玩法和动画。"}
```

省略 `stage` 时由工厂从原话选择阶段和 Skill。回执为 `routing` 时按 `poll_after_seconds` 用原参数重查同一工具；`started:true` 后以返回的 `id` 查询 `get_run`。若为 `needs_clarification`，向用户转达实际问题，得到补充后用新标识提交完整需求。`requires_pipeline` 表示应核对用户对全流程或发布的要求，再转相应入口。`routing_failed` 时先看具体错误，排除原因后用新标识重新分派。

已经知道阶段时，显式传 `stage` 就会直接启动。四个值为 `prototype`（策划）、`art`（美术）、`code`（开发）、`test`（测试）。调整 Skill 时须指定阶段；`skill_mode:"auto"` 可用 `skill_paths` 补充、`excluded_skill_paths` 排除，`manual` 采用显式列表。用 `query_catalog({"kind":"skills"})` 获取路径。预览独立任务时，给 `preview_skill_selection` 传入相同的 `stage`、`prompt` 和 `execution_mode:"standalone"`。例如“比较三款 H5，只交付竞品分析报告”会按竞品分析选择 Skill，手选的额外 Skill 仍会冻结并核验读取记录。

**只读试玩已导入的静态原包。** 导入记录为 `static-web` 且只要浏览器运行报告时，用独立任务 `stage:"test"` 配 `runtime_only:true`。也可只描述试玩需求让工厂判断。编写回归用例走普通测试。

```json
{"project_id":"example-project","request_id":"playtest-01","stage":"test","runtime_only":true,"prompt":"只读试玩外层入口和游戏页，验证能否进入关卡，交付报告。"}
```

**正式工程手动推进。** `start_stage({"project_id":"example-project","stage":"prototype","request_id":"stage-01","prompt":"确定首关目标和胜负条件。"})` 在正式工程执行。按原型、美术、代码、测试的顺序推进。重做上游阶段会使下游确认失效。仅在 `get_run.requires_confirmation=true` 时将产物交给用户核对，再调用 `confirm_stage({"project_id":"example-project","stage":"prototype","run_id":"example-run","request_id":"confirm-01"})`。独立任务直接领取产物；全流程的阶段交接由调度器处理。

**完整制作。** 用 `query_catalog({"kind":"templates"})` 选模板，按 `id` 获取完整配置。将 `brief`、模型、参考与知识路径、`production_plan` 等创建参数复制到 `create_project`，填入项目名、请求标识与用户需求。模板顶层 `id`、`schema_version` 和 `description` 仅用于目录。保留四阶段、美术要求和发布方式，用户确认计划后调用 `start_pipeline({"project_id":"example-project","request_id":"pipeline-01"})`。通过 `get_project` 读取 `pipeline.status` 和 `pipeline.run_id`，再用 `get_run` 看步骤细节。

**根据游戏链接修改原作。** 明确要对链接指向的原游戏动手时，将其 HTTPS 链接作为 `create_project.source_url`，保留原始 `brief`。例如同一需求里明确要求给该游戏换皮、增加关卡并测试，省略 `production_plan` 时，支持的链接会触发取包并运行四阶段，完成后交付 ZIP，自动发布关闭。回执为 `acquiring_source` 时按建议间隔用原创建参数重查，取得项目 ID 后只需查项目进度。出现 `needs_source_selection` 时澄清目标或链接用途；`awaiting_source` 时按回执取得并登记原工程，再用原参数和原标识重试。链接仅作设计参考时写进 `brief`。上传的原工程使用下节的 `source_import`，与 `source_url` 二选一。

## 发送本机文件

上传前查看 `can_create_projects`。同样是 ZIP，要按用户要求它发挥的作用选择入口：

| 想用文件做什么 | 获取上传参数 | 上传回执怎样用 |
| --- | --- | --- |
| 在已有工程上继续开发 | `get_upload_info({"kind":"project"})` | 得到 `upload_id`，先调用 `inspect_project_import({"upload_id":"00000000000000000000000000000001"})`。如 `needs_root:true`，从 `candidates` 选包内根并复查。在 `create_project.source_import` 传 `upload_id` 和选定的 `project_root`，`brief` 写明基于上传工程做什么。 |
| 提供说明、参考图、素材或交接包 | `get_upload_info({"kind":"reference"})` | 得到 `reference_path`。项目参考收进 `create_project.references`；单图编辑用 `start_image_job.reference_paths`；最终 Unity 交接清单用 `plan_reference`。 |

按返回的 `url`、类型与大小限制发送 HTTP POST。查询参数为 URL 编码的 `filename` 和 `request_id`，正文为文件原始字节，类型 `application/octet-stream`。Authorization 头用同一 Bearer。重试复用标识、文件名和原始字节。工程 ZIP 可给 `get_upload_info` 传 `kind:"project"` 和 `sha256`，找回已有回执。

Unity WebGL 最终交接包上传后，查 `get_capabilities().import_runtime.unity_writeback.available`，在清单指定的隔离项目上调用 `apply_unity_web_replacements(project_id, plan_reference, request_id)`。从回执 `download_urls` 取游戏、报告、启动证据和回滚包。`applied` 表示已回写并通过启动检查。

## 接收进度、回答问题和取结果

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
- **发布。** 用户授权发布且验收已通过时，使用计划的自动发布，或显式调用 `publish_project({"project_id":"example-project","slug":"orchard-run","request_id":"publish-01"})`。用 `get_project.publication.url` 交付实际试玩地址。

## 停止、恢复与重复请求

用户要求停下时，对单个运行先查 `get_run`，整条计划先查 `get_project`。使用最新返回的顶层 `control_target`。其中 `kind:"run"` 影响该次运行，`kind:"pipeline"` 影响整条计划。即使从运行查询取得，如果该阶段由流水线接管，目标也可能是 `pipeline` 并绑定当前步骤。`null` 表示当前没有可控制的目标。

若目标为 `{"kind":"run","run_id":"example-run","attempt":1}`，则调用 `cancel_task({"target":{"kind":"run","run_id":"example-run","attempt":1},"request_id":"stop-01"})`。恢复时重新查询目标，原样传给 `resume_task`，使用新标识。服务重启后的 `interrupted` 运行可显式恢复。客户端断线期间后台仍可继续，先查状态。

**用另一个模型接手。** 例如“把刚才 Claude 画到一半的换皮任务交给 GPT 6.2 Sol，沿用已有素材”。先找到持有这些素材的那次运行，查询 `get_run`。如果其 `control_target` 为下例的目标，就调用 `resume_task`：

```json
{"target":{"kind":"run","run_id":"example-run","attempt":3},"request_id":"resume-art-gpt-01","model_provider":"api-key","model_id":"gpt-6.2-sol"}
```

省略两个模型参数就沿用上次选择；只给 `model_id` 会沿用该运行的来源。`api-key` 使用服务器的密钥。新模型在相同运行 ID、检查点、工程副本和已落盘素材上继续，无需重新上传。多轮独立任务各自保存工程副本，请选择拥有所需素材的运行。流水线只有当前可恢复的阶段会换模型，后续新阶段按项目配置执行。待回答时使用 `answer_questions`。

同一次控制请求重发时复用原 `target`、模型参数和 `request_id`。`affected_target` 表示实际目标，`replayed:true` 表示命中旧收据。同标识改参数会冲突。恢复后用 `get_run` 核对 `attempt`、`model_provider` 和 `model_id`。
