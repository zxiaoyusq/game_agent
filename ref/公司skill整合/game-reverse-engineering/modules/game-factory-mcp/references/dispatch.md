# 派工前选择正确入口

先读[执行卡](../SKILL.md)。每个新操作生成并保存唯一 `request_id`，使用 1–128 个字母、数字、下划线、点、冒号或短横线。超时重试保留完整参数及标识。项目 ID、运行 ID、上传 ID、附件路径和控制目标各有用途，不互换。下列 JSON 是参数示例，不直接提交。

## 按意图分流

| 目标 | 工具与边界 |
|---|---|
| 已有项目单做策划、美术、代码、测试或改版 | `start_standalone_task` 在独立副本工作，传 `project_id`、`request_id`、原话 `prompt`。默认让工厂路由。明确单阶段时选 `prototype/art/code/test` 之一。副本不自动合入、发布 |
| 只读试玩已导入静态原包 | 核导入为 `static-web`，独立 `stage:"test"` 配 `runtime_only:true`。写测试用例走普通测试 |
| 明确要求在正式工作区手动推进当前阶段 | `start_stage` 传项目、阶段、原话、请求标识。重做上游会使下游确认失效。不可携带 `runtime_only` 或旧 `execution_mode` |
| 已授权完整制作 | 先用 `query_catalog` 查 `templates`，再以 `kind:"templates"` 和模板 `id` 取完整配置。按当前 Schema 组装 `create_project`，不用目录元数据作参数。核计划、各阶段与发布开关。计划获确认且尚未启动才调用 `start_pipeline` |
| 修改有权使用的原游戏链接 | 用 `create_project`，填 `name`、`request_id`、原始 `brief` 与 HTTPS `source_url`。仅参考链接只放 `brief`。原链接只换皮或加关也走创建入口，换皮兼玩法调整默认省略 `production_plan`。创建可能已启动任务，先读返回值 |
| 一张图生成或编辑 | 查 `single_image.configured`、`project_required` 和图片能力。用 `start_image_job`，按需提供项目号和至多 4 个已上传的 `reference_paths`，凭返回 `id` 调 `get_image_job(job_id)`，完成后[直取原图](supervision.md#原图与临时下载) |

不因模板默认值扩大授权。无发布授权显式计划应设 `auto_publish:false`，无法确保时不要启动含发布的流程。已指定只读、审稿、模型或分工时先核实际流程能遵守。未审的 AHA UI 不进可自动实装的任务。单做分析或仅导出素材时保留原话中的交付物要求。

**示例一**　已有项目选择独立测试副本，仅在确认是静态原包时使用。

```json
{"project_id":"EXAMPLE","request_id":"review-001","stage":"test","runtime_only":true,"prompt":"只读试玩，核对外层入口与游戏页能否进入首关，仅交付报告。"}
```

**示例二**　用户已明确连续版本，仅在最后一版完整测试。清单文件须随授权工程提供。

```json
{
  "project_id":"EXAMPLE",
  "request_id":"versions-001",
  "prompt":"按已批准的两个版本连续开发，只在最终版完整测试。",
  "execution":{
    "baseline_path":"docs/baseline.md",
    "verification":"full",
    "intermediate_verification":"none",
    "milestones":[
      {"name":"R1","request":"优化加载","requirements":["保留原始 SDK 与入口"]},
      {"name":"R2","request":"修复进度恢复","requirements":["核验重进和旧档"]}
    ]
  }
}
```

3.2 的独立任务可在同一 `run_id` 自动接力。最多 12 版、每版 50 条，空 `milestones:[]` 关闭自动拆版。中间版本默认只构建。仅用户明确降低验证范围时选 `basic`（只构建）或 `none`（免测）。正式四阶段按完整验收，不能将 `build_only`、`unverified` 或 `partial` 写成全部通过。不把用户没有选择的例子、版本、模型和测试范围追加进原话。

## 本机工程和附件

1. 仅上传用户授权的文件。排除凭据、安装目录、无关工程、个人资料与整套技能池。工程 ZIP 用 `kind:"project"`，图、文档及其他参考附件用 `kind:"reference"`。核对实际权限与限制。仅上传到回执即止，明确要检查导入才做导入检查，创建前另核 `can_create_projects`。
2. 在文件所在设备计算原始字节数及 SHA-256。服务支持 `workflow_features.temporary_upload` 时，调用 `get_upload_info` 传 `kind`、`temporary_upload:true`、`filename`（仅文件名）、`size_bytes`（整数）、`sha256`（64 位十六进制）。此处可省略 `request_id` 由服务稳定生成。已有 `matched_upload` 先核回执，匹配则直接复用。未支持时先查当前指南，不用个人文件兜底。
   - 新授权只向工厂同源的 `url` POST 原始字节。对返回的 `filename` 和 `request_id` 做查询参数编码，使用本次 `upload_headers` 的 `X-MCP-Upload` 及 `Content-Type: application/octet-stream`。禁止附加 Bearer 或跟随重定向。链接和临时头不进聊天、日志、命令行或第三方。
   - 终端 TLS 重置或不能直传时，仅在文件所在设备的浏览器打开工厂本次返回的 `browser_upload_url`，选择同一文件，不填 Token。浏览器提交、断线、过期或服务重启后，用同一身份和原参数重查回执，避免重复上传。按 `expires_in_seconds` 在有效期内开始上传，3.3.0 为 900 秒，成功后失效。文件变化须重算大小、摘要并换请求标识。
   - 核对实际回执 `bytes`、`sha256` 和相应的 `upload_id` 或 `reference_path`，不一致即停止，不把临时地址当交付回执。
3. 工程得到 `upload_id` 后先调 `inspect_project_import`。若 `needs_root` 为真，按 `candidates` 核根目录并带 `project_root` 复查。创建时用 `source_import`，和 `source_url` 二选一。仅用户要求跨引擎重做时选 `target_engine`。附件回执的 `reference_path` 用于 `create_project.references` 或图片引用，不能当工程导入。
4. 链接回执为 `acquiring_source` 时按 `poll_after_seconds` 重查原请求。出现 `needs_source_selection` 先分清原游戏和参考资料。`awaiting_source` 按回执登记匹配的工程并按原参数和请求标识重试。若检测到宿主依赖，先核 `runtime_package`。支持的 Defold v5 可由工厂自动恢复，按回执查 `editable_package`，改版走四阶段且不自动发布。宿主运行包、可编辑基线和改版交付包分别保存。缺同版源码或恢复失败时说明缺件，不能用运行包冒充源码。
5. 对已有 Unity WebGL 原生贴图交接包，先查能力 `import_runtime.unity_writeback.available`、项目 `unity_writeback` 和清单目标。仅获准回写时向指定隔离项目调用 `apply_unity_web_replacements`，`plan_reference` 填最终清单的附件回执路径。下载报告、启动证据、游戏和回滚包。`applied` 只证明回写和启动检查，玩法及存档另验。

## 模型与技能核对

- `get_capabilities` 的 `default_model_selection` 和 `model_runtime` 给出当前选择与能力。已有项目沿用项目配置。服务器 `api-key` 与 `codex-login` 不能混用，调用方不提供模型密钥。指定模型时核各阶段实际 `model_id`、`model_provider`。图片工具字段是 `model`，不要把代码模型名传入。
- 调整 Skill 必须指定阶段。用 `query_catalog({"kind":"skills"})` 查服务端路径，`auto` 可补充 `skill_paths` 或设置 `excluded_skill_paths`，`manual` 使用明确列表。预览独立任务时 `preview_skill_selection` 带同项目、阶段、需求和 `execution_mode:"standalone"`。实际执行查 `get_run(include_details:true)` 的冻结版本、读取和导入记录。仅预览不证明实际读取。
- 本地绝对路径、其他会话与新改的 Skill 不会自动传给服务器。授权后提供必要资料，派工前说明适用范围，取回后按本地规范复验。批量资源清点可核 `readonly_code_interpreter` 能力和 `interpreter_read`、`interpreter_completed` 事件。统计结果不能替代换图、构建及浏览器验收。
