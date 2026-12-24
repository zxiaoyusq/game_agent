# 监督、续跑与交付

## 先认领正确的运行

保存项目 ID、用户原需求、已授权范围、源包哈希、阶段、请求标识、运行 ID、上次事件游标、工作副本、验收清单和下一步。不得记录凭据。若有多个独立副本，按目标版本和已交付文件选运行，不能只取最近一次。工厂客户端掉线时后台可能仍在执行。

- 已有项目先 `get_project`，完整流水线查 `pipeline.status` 与 `pipeline.run_id`。阶段详情查相应 `stages[].run_id`。独立任务使用启动回执 `id`，原链接改版若返回 `standalone_run.id` 就用该值。
- 尚在 `routing` 时按 `poll_after_seconds` 原参数重查，`started:true` 后只轮询 `get_run`。若 `needs_clarification`，取实际问题，补全后以新标识提交。若 `requires_pipeline`，核全流程与发布意图。若 `routing_failed`，先排错，修正后用新标识重新分派。
- 只查现状用 `get_run({"run_id":"EXAMPLE"})`。首轮取日志可加 `after_event:0`，分页沿用 `next_event_cursor`，每个运行单独存。看 `activity.phase`、`elapsed_seconds`、`last_activity_at` 和最近有效写入或验证。运行中 `progress:null`、图步数及剩余额度不能换算成百分比。

## 每次审核的决定

| 看到的状态 | 本轮操作 |
|---|---|
| 正在工作或等待自动接力 | 保存进度，不重复启动、不覆盖产物。按服务建议间隔或约定的下一轮复查 |
| `requires_input:true` | 取 `interrupts` 的原问题和 ID。有下一页用 `question_offset=next_question_offset` 取全。已有明确用户决定按原意转达，其余询问用户。用 `answer_questions` 传 `run_id`、新 `request_id` 和按问题 ID 映射的 `answers`，回读同一运行 |
| `requires_confirmation:true` | 仅手动阶段将该版本产物交用户核对。确认后用 `confirm_stage` 传项目、阶段、运行和新请求标识。自动阶段交接不得冒充用户确认设计稿 |
| `interrupted`、失败或卡住 | 查 `error_kind`、最近事件和检查点，区分断连、待答、服务故障与工程问题。按下节处理，勿重开第一版 |
| 版本或阶段完成 | 按计划逐条比对产物及证据。看 `milestone_progress`、`delivery_state` 和 `include_details:true`，`partial` 只勾已有证据的版本。确认没有流水线或多版本计划自动接力，且用户已授权逐步派工，才派尚未完成的下一步 |

一次审核只作当前必要动作。用户只要求查进度时不派工，未授权不重启、不取消、不启用自动发布或创建定时任务。若另有持续监督授权，逐次更新同一进度表，写当前版本、已验、未验、阻塞和下一次判断依据。

## 取消、恢复和换模

重新查原运行或项目，将顶层 `control_target` **原样**作为 `cancel_task` 或 `resume_task` 的 `target`，附新 `request_id`。空目标不可控制。`kind:"run"` 针对一次运行，`kind:"pipeline"` 影响整条计划，即便目标来自 `get_run` 也要核范围。操作超时重发保留原目标、参数、标识。按 `affected_target` 和 `replayed` 识别实际结果。

恢复时省略模型参数沿用原选择。用户要求模型接手再传 `model_provider` 或 `model_id`，恢复后查 `attempt` 及实际模型。流水线换模只影响当前恢复阶段。待答用答题接口。图片传输故障先看 `retry_graph_step`、`visual_context_compacted` 和 `reduced_batch_uploads`，回查已有素材，避免重复生成。

## 原图与临时下载

- 普通进度轮询不带图。取原图、审图或终端 TLS 重置时，先确认 `workflow_features.inline_image`。单图作业由原提交身份用 `get_image_job({"job_id":"完整作业ID","inline_image":true})`。工单先用 `query_artifacts({"run_id":"运行ID","generated_images_only":true})` 列图，再逐张用 `query_artifacts({"run_id":"运行ID","artifact_id":"产物ID","inline_image":true})`。失败工单也可取已保存产物，无需重跑。
- 每次一张 PNG、JPEG、WebP 或 GIF，单张不超过 8 MiB。核对 `transfer=mcp_image` 和 MCP 图片块，客户端直接解码 `content` 中 `type=image` 的 `data`，无需另发 GET。核对本地文件 SHA-256 和字节数（单图 `bytes`、工单 `size`）再报保存成功。禁止模型转抄编码或用缩略图充原件。
- 超限、无法内联或需要 HTTP 且终端没有令牌时，在支持的 `query_artifacts` 或 `get_image_job` 请求中单独设 `temporary_download:true`，与 `inline_image` 互斥。只向工厂同源的 `download_url` 发 GET，逐项用其 `download_headers`，禁止附加 Bearer、重定向及回显临时凭据。临时下载头在 3.3.0 有效期为 5 分钟，过期重查原文件，下载后同样核大小及摘要。

## 交付与发布分开

1. 优先查看已完成独立任务的 `delivery.items`。原图与临时下载按[上节](#原图与临时下载)处理。普通交付链接仅在安全客户端已具备原身份认证时用同一 MCP Bearer 向工厂同源 `download_url` 发 GET，禁止跟随重定向，核文件名、`size`、`sha256` 和解包内容。保留项目、运行、版本和产物 ID。下载不需要重跑或发布。
2. `delivery.has_more` 或无交付摘要时，`query_artifacts` 以 `run_id` 和 `offset:0` 开始，按 `next_offset` 翻页。用 `artifact_id` 定位文件，正文按 `next_text_offset` 续读。多版本包按 `milestones[].artifact_id` 取件。旧链接 404 查同一运行的 `replaces_artifact_id`，校验新版哈希。
3. 区分分析报告、源码 ZIP、运行包和测试证据。运行中预览不算最终交付，独立试玩页刷新可能清空存储。验连续多局、读档和设备表现要用对应的持久化环境。
4. 仅授权且已验收才按计划发布或用 `publish_project`，以 `get_project.publication.url` 核对工厂试玩链接。AHA 的 Git、测试站覆盖和正式发布另走[发布与回读](../../hosted-minigame-harvest/references/hosted-game-lifecycle.md#原测试链接覆盖与站点验收)。

## 旧接口迁移

| 旧脚本调用 | 3.x 改用 |
|---|---|
| `start_stage(execution_mode="standalone")` | `start_standalone_task`，保留原阶段和原请求，删 execution_mode。正式 start_stage 不传 execution_mode、runtime_only |
| `cancel_run`、`cancel_pipeline`、`resume_run`、`resume_pipeline` | `cancel_task`、`resume_task`，使用当前 control_target |
| `get_run_events`、`get_pending_questions` | `get_run` 的事件和问题分页 |
| `list_artifacts`、`read_artifact` | `query_artifacts` |
| `list_templates`、`get_template`、`list_skills`、`list_references` | `query_catalog` 按 kind、id 查 |
| `get_project_upload_info`、`get_reference_upload_info` | `get_upload_info` 按 project / reference 选择 |
