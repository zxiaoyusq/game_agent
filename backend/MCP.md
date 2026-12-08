# 游戏研发 MCP 接入

> **已有工程开发**：仅在用户明确要求“基于上传工程来开发”时，使用专用 ZIP 上传入口（最大 500 MB）。详见 [工程导入、网页操作与 MCP 完整流程](PROJECT_IMPORT.md)。普通参考资料入口保持原限制。

使用 FastMCP 4.1.4，通过 Streamable HTTP 将四阶段工作流开放给可信内部客户端。
MCP 与 REST 同进程运行，共用 `workflow.engine`、JSON 运行记录、SQLite 检查点和产物快照。
没有配置 `GAME_MCP_CONFIG` 时不挂载 MCP；已有工作台保持原有访问方式。

服务端、模型 SDK 及仓库自带的 MCP 连接和上传工具均直接连接目标，不使用 Mihomo 或系统出站代理，失败时不切换代理。公网入口的 HTTPS 反向代理和 Bearer 鉴权保持不变。

只需要一张图时用 `start_image_job`。针对现有项目的一项工程需求，使用 `start_standalone_task` 传入用户原话。将已准备的 Unity 资源写入指定验收项目时，使用 `apply_unity_web_replacements`。完整制作使用 `start_pipeline`。

同事接入请从可直接转发的 [MCP 1 分钟接入速查](MCP_MAC_CODEX.md#1-分钟接入速查) 开始，无需执行下文的服务器启动步骤。
该文件保留历史名称，已包含 Codex、Claude Code、Cursor、VS Code 与自建 MCP 客户端示例。
本工程对外目标地址为 `https://pagent.ahagamecenter.com/mcp/`；下文的回环地址
仅用于服务器本机检查或同机代理转发。

## 本机启动与连接验证

在 `backend/` 目录操作：

```bash
conda activate base
python app/direct_network.py python -m pip install -r requirements.txt

# 初次生成客户端。'*' 表示所有项目，--allow-create 另行授予创建权限。
python -m app.mcp.configure --client-id local-harness --project-id '*' --allow-create

# 单后端进程启动；不要同时启动另一个共享同一数据目录的执行器。
GAME_MCP_CONFIG=data/mcp/server.json uvicorn app.main:app --host 127.0.0.1 --port 8003
```

生成命令将服务端摘要配置写入 `data/mcp/server.json`，将客户端明文令牌写入
`data/mcp/local-harness.env`。两个文件权限均为 `0600`，目录已加入 `.gitignore`。
终端仅输出文件位置，不输出令牌。重复客户端标识或已有凭据文件会报错，不覆盖旧凭据。

在另一终端运行只读连接检查：

```bash
conda activate base
cd /root/dev/game-agent/game_agent/backend
set -a
source data/mcp/local-harness.env
set +a
python -m app.mcp.check
```

脚本完成真实 HTTP 握手和工具发现，调用 `get_capabilities`、`query_catalog` 读取权限和模板首页。有创建项目权限时还会调用 `get_upload_info({"kind":"project"})` 核对上传参数。全程只读。
其他 Harness 填写 URL `http://127.0.0.1:8003/mcp/`，并通过它支持的密钥配置方式发送
`Authorization: Bearer <客户端令牌>`。环境变量是否自动展开取决于客户端，不能把
`${GAME_AGENT_MCP_TOKEN}` 当作所有客户端都支持的配置语法。

MCP 能连通不代表模型已就绪。实际执行依赖所选来源下的服务器 API Key 或 Codex 登录、
指定模型可用，以及项目工具环境；模型不可用时运行如实进入 `failed`，不切换身份。

客户端连接时只需管理员分配的 **MCP Bearer Token**，用于识别调用方和校验项目权限。
选择 `model_provider="api-key"` 时，工厂使用服务器 `backend/.env` 中的模型 API Key 调用模型。客户端无需配置个人模型密钥，也不要向用户索取或随工具参数发送模型 API Key。

MCP 和网页新项目默认使用服务器 API Key：`create_project` 省略模型参数等同于
`model_provider="api-key"`、`model_id="gpt-6.1-sol"`；选择其他模型时再显式传入参数。
`get_capabilities` 的 `model_runtime.models` 列出 API Key 来源的可选模型，包括 `gpt-6.2-sol` 和 `gpt-6.2-astra`。
`start_stage` 省略模型参数会继承项目设置，也可显式指定本次运行。
新项目只有显式选择 `model_provider="codex-login"` 才使用服务器 Codex 登录。
已有项目和恢复旧运行保留原来源；重试升级前的项目创建请求时，应显式传入原模型来源，
否则同一 `request_id` 会因参数不同被拒绝，不会重复创建项目或切换原任务身份。
`get_capabilities` 默认只检查 API 配置，不发计费推理、不修改项目设置。
生图使用服务器的图片 API Key。`model_runtime.capabilities.image_service` 返回图片网关、配置状态、默认型号和可选型号列表。图片型号用于美术工具，`model_id` 用于 DeepAgents 文本推理。

换皮可直接提交「只换皮，保留玩法和动画，使用工厂的 HiModels 生图」。客户端按用户原话派工，让工厂选择图片型号。「优先用 `gpt-image-2.5-flare`」表示偏好，网关明确拒绝该型号时可尝试同一网关的其他型号。「只用 `gpt-image-2.5-flare`」或在全流程中指定 `production_plan.image_model` 才锁定型号。省略该字段代表自动选择。实际使用的型号和生成文件哈希记录在美术产物及运行事件中。

服务器配置与完整操作见 [API Key 全流程说明](../docs/agent-production/deepagents-api-workflow.md)。

## 单图与美术预览

**只要图片，不改工程**：调用 `start_image_job`，例如：

```json
{"request_id":"icon-001","prompt":"青绿色切面宝石图标，浅灰背景","model":"gpt-image-2.5-flare","size":"1024x1024","quality":"medium"}
```

保存返回的 `id`，用 `get_image_job({"job_id":"<id>"})` 查询。只在 `completed` 时用原调用方的 Bearer 令牌访问 `download_url`；文件是 PNG，不会返回模型上下文或要求再生成一次。正在处理时按 `poll_after_seconds` 查询。同一次提交超时或断线，复用相同 `request_id` 和参数；不要每次轮询都换标识。服务重启不会自动重发未完成的图片请求。

省略 `model` 使用服务器默认图片型号；单图默认 `1024x1024`、`medium`，没有改变完整美术流程的质量设置。尺寸和质量枚举可从工具输入定义或 `get_capabilities().single_image` 查看。编辑参考图时先通过 `get_upload_info({"kind":"reference"})` 返回的地址上传，再把本调用方的 1 至 4 个图片 `reference_path` 放入 `reference_paths`，不接受本机路径或远程 URL。有建项目权限的客户端无需先建项目；受项目白名单限制的客户端必须指定已授权的 `project_id`。即使两个客户端都能访问该项目，也不能读对方的单图作业。

**改游戏美术**：仍用独立任务或完整流程；从 `get_run_events` 看到 `image_generated` 后，就能用 `list_artifacts` 获取带认证的图片预览，不必等整个运行结束。预览是当时生成字节的快照，不代表工程已验收，也不代替最终 ZIP 或阶段报告。

## 网页监控

管理员登录后，从首页「系统级模块 → MCP 监控」进入。可查看近 1 小时、24 小时或 7 天的调用量、成功率和处理耗时。在接口目录展开工具可查看参数，也可直接查看该接口的调用记录。

客户端通过 `POST /mcp/` 发送 MCP 消息；POST 响应本身可以是 SSE。当前使用无状态 Streamable HTTP，不提供可选的独立 GET 事件流。`GET /mcp/` 即使带有效 Bearer 和 `Accept: text/event-stream` 也会返回 `405`；`Allow` 列出 `POST`、`DELETE`（顺序不固定）。这只说明 GET 不受支持，不能据此判断令牌或握手是否有效。

- `GET /api/health` 只检查后端是否存活；即使未挂载 MCP，也可返回 `{"status":"ok"}`。
- 「检测连通性」并行做两件事：对外入口的匿名 POST 应返回 `401` 和 `WWW-Authenticate: Bearer`；进程内客户端应能协商协议并列出工具。自检不使用外部客户端令牌，不创建项目或调用模型。
- 「客户端握手」显示最近一次通过 Bearer 认证的成功协商（新版 `server/discover`，旧版 `initialize`）及时间。验证实际接入时，可用客户端自己的令牌运行 `app.mcp.check`，通过对外地址确认握手、工具目录、当前权限、模板读取及有创建权限时的工程上传方式。

「已上传游戏」汇总 MCP 工程上传和参考资料上传中可识别的游戏，包含监控启用前的历史收据。游戏按标题归并，文件包按内容去重。展开游戏可查看各次上传的文件名、来源、客户端、大小和时间。

调用记录保存在 `backend/data/mcp/activity.sqlite3`，仅保留接口名、认证客户端标识、时间、结果和耗时等元数据。从启用监控时开始采集，可查询最近 7 天。

## 远程部署

生成配置时指定实际 HTTPS 入口，例如：

```bash
python -m app.mcp.configure --client-id team-planner \
  --project-id '<已有项目ID>' --public-url https://pagent.ahagamecenter.com/mcp
```

将项目 ID 替换为实际值。一个服务端配置内所有客户端使用同一 `public_url`；
如已生成本机配置，先显式编辑 `server.json` 的 `public_url`，并同步各客户端地址。
可以重复执行命令添加不同 `client_id`，或编辑配置后重启以撤销令牌和调整项目权限。
令牌属于内部 Bearer 认证，不提供浏览器 OAuth 登录或动态客户端注册。

后端继续绑定 `127.0.0.1`，在已有 TLS 反向代理的专用虚拟主机内仅转发 `/mcp`：

下面的独立入口示例包含根路径拒绝规则。若使用现有工作台的同一个域名，
只合并 `/mcp` 两条规则，保留原站点路由，并单独检查原 `/api/` 的访问控制。
代理不在后端所在主机时，将转发目标改为代理能够访问的后端内网地址。

```nginx
# 放在已经配置证书的 HTTPS server 块内。
location = /mcp {
    return 307 /mcp/;
}

# 文件原始字节上传单独放宽限制；其余 MCP 消息保持小正文上限。
location = /mcp/references/upload {
    proxy_pass http://127.0.0.1:8003;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_cache off;
    client_max_body_size 64m;
    client_body_timeout 180s;
    proxy_read_timeout 180s;
    proxy_send_timeout 180s;
}

location /mcp/ {
    proxy_pass http://127.0.0.1:8003;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 60s;
    client_max_body_size 256k;
}

# 专用 MCP 域名不转发旧工作台 REST 接口。
location / {
    return 404;
}
```

**MCP 鉴权只保护 `/mcp/`、参考文件上传及产物下载路由，不会给旧 `/api/` 增加登录功能。**
不要通过同一公网入口放开后端整个端口或 `/api/`，否则可以绕过 MCP 的项目限制。
现有工作台应放在可信网络或已有访问控制之后。项目白名单限制的是 MCP 调用权限，
实际执行仍是现有可信服务账户，不能当作不可信多租户进程沙箱使用。

`public_url` 是返回产物下载链接的固定地址，不会修改服务监听地址或申请 TLS 证书。
远程 URL 必须是 HTTPS，只有 localhost／回环地址允许 HTTP。

## 身份配置

`server.json` 的结构如下；摘要必须来自真实高熵随机令牌，建议通过配置命令生成：

```json
{
  "public_url": "https://pagent.ahagamecenter.com/mcp",
  "clients": [
    {
      "client_id": "team-planner",
      "token_sha256": "替换为生成命令产生的64位摘要",
      "project_ids": ["替换为已有项目ID"],
      "can_create_projects": false
    }
  ]
}
```

每次工具调用、事件读取和文件下载都会核对运行所属项目。受限客户端不能创建新项目；
创建权限要求 `project_ids: ["*"]` 且 `can_create_projects: true`。
所有已认证客户端可查看共同的模板、参考游戏、品类、框架与 Skill 索引；这些索引不是按项目隔离的知识库。
客户端上传资料按客户端身份存储，创建项目时会校验引用权限。阶段确认、补充回答、
全流程启停和发布同样受项目白名单约束；没有通过 MCP 修改服务器密钥或发布 Skill 的接口。

## 工具与调用流程

服务版本 2.0.1 在同一 `/mcp/` 地址提供 26 个工具，参数以 `tools/list` 返回为准。已接入 2.0.0 的客户端可用原地址和令牌重新连接、刷新工具。更早的客户端可按六项对照更新自动化。远程调用复用网页的执行器、DeepAgents 图和持久检查点。[旧调用迁移表](MCP_MAC_CODEX.md#已接入客户端怎样更新)

| 工具 | 用途与关键参数 |
| --- | --- |
| `get_capabilities` | 查询阶段、品类、框架、模型来源及当前令牌权限；可传 `model_provider`、`model_id` 检查选定来源 |
| `query_catalog` | `kind` 取 `templates`、`skills` 或 `references`，可按 `query` 搜索、分页。传 `kind="templates"` 和 `id` 返回完整模板，`query` 须省略或为空字符串。此时可沿用合法的分页参数（`offset ≥ 0`、`1 ≤ limit ≤ 50`），详情不分页。 |
| `get_upload_info` | `kind="project"` 查询工程 ZIP 上传要求，可传 `sha256` 查回执。`kind="reference"` 查询参考资料上传要求。文件字节发往返回的认证 HTTP 地址。 |
| `inspect_project_import` | 传 `upload_id` 检查上传工程的根目录、引擎和可编辑范围。有多个候选时再传 `project_root`。 |
| `preview_skill_selection` | 按项目、阶段、任务及人工增减只读预览 Skill 和能力限制 |
| `list_projects` / `get_project` | 查询授权项目；项目详情包含 `production_plan` 摘要、`pipeline` 与 `publication` |
| `create_project` | 保存需求、`references`、模型设置和可选 `production_plan`，创建独立工作区；要求创建权限和 `request_id` |
| `start_pipeline` | 按已确认的完整计划连续执行四阶段；参数 `project_id`、`request_id` |
| `get_run` / `get_run_events` | 查询阶段状态、待答问题和增量活动记录 |
| `get_pending_questions` | 按 `run_id` 分页读取全部待答问题，参数 `offset`、`limit` |
| `answer_questions` | 用 `run_id`、`answers`、`request_id` 回答当前问题并恢复同一运行 |
| `cancel_pipeline` / `resume_pipeline` | 用 `project_id`、`request_id` 取消或恢复整个流程 |
| `start_image_job` / `get_image_job` | 独立生成或编辑一张图片；提交后按作业 ID 查询并认证下载，不启动工程阶段 |
| `list_artifacts` / `read_artifact` | 查询产物、运行中的美术预览、文本或需要认证的下载链接 |
| `start_standalone_task` | 用用户原话提交独立任务，服务端按交付目标选择阶段和 Skill，在当前工程副本上执行 |
| `start_stage` | 提交一个阶段。默认按生产顺序，`execution_mode="standalone"` 可直接在副本中运行专项任务 |
| `confirm_stage` | 验收 `get_run.requires_confirmation=true` 的手动正式阶段，要求 `project_id`、`stage`、`run_id`、`request_id`，可传 `note`。 |
| `cancel_run` / `resume_run` | 取消指定运行或从检查点恢复独立、手动阶段。取消可传 `request_id` 和 `expected_attempt`，恢复后的新取消必须指定当前轮次。恢复要求 `request_id`。取消流水线当前活动的运行会联动整条流水线。 |
| `publish_project` | 发布通过验收的构建；要求 `project_id`、`slug`、`request_id` |
| `apply_unity_web_replacements` | 将备妥的 Unity 原生贴图和网页文件写入清单指定的隔离项目，返回技术验收与回滚包 |

### 1. 准备模板、资料与模型设置

按需调用 `get_capabilities` 查看当前权限，`query_catalog({"kind":"templates"})` 查看可用模板。通用 H5 的完整需求及四阶段计划可用 `query_catalog({"kind":"templates","id":"web-game"})` 读取。要保留原游戏表现可选模板 `ludo-classic`，并用 `query_catalog({"kind":"references","query":"LUDO"})` 核对可用参考包。

支持 MCP Resources 的客户端可从 `game://catalog/templates` 和 `game://catalog/skills` 读取模板、Skill 的目录首页，或用 `game://catalog/templates/{template_id}` 读取一个完整模板。列表返回 `has_more=true` 时，用 `query_catalog` 和 `next_offset` 翻页。所有目录操作也都可以直接调用工具完成。

从模板中只取 `name`、`brief`、`genre_id`、`framework_id`、`knowledge_paths`、
`references`、`model_provider`、`model_id`、`production_plan`，补充用户需求和新的
`request_id` 后调用 `create_project`。不要将模板顶层的 `id`、`schema_version`、
`description` 当作创建参数。`production_plan.template_id` 可以保留，顶层没有
“传一个 template_id 自动合并模板”的快捷参数；重试应使用之前保存的完整提交内容。
`get_project.production_plan` 提供配置摘要。需要完整阶段提示词时，从 `query_catalog` 读取模板详情，或使用调用方保存的原始创建参数。

`brief` 既兼容文本，也接受对象。对象使用 `name`、`genre`、`platform`、`engine`、
`audience`、`cycle`、`idea`、`scope` 字段。统一美术需求写进
`production_plan.art_requirements`，各阶段提示词在 `production_plan.stages` 一次填好。
优先保留模板的交付、构建、测试与美术证据要求，只修改用户需要的范围。

输入的用途不同：

| 输入 | 内容与取得方式 |
| --- | --- |
| `references` | 参考游戏、图片、说明或素材包的服务器引用路径，由 `query_catalog({"kind":"references"})` 或上传结果返回 |
| `knowledge_paths` | 服务器公开知识库中的有效路径；可保留模板提供的值，不能传 Mac 绝对路径 |
| `production_plan.stages.<阶段>.skill_paths` | `query_catalog({"kind":"skills"})` 返回的服务器 Skill 路径。`auto` 模式为补充，`manual` 模式只采用显式列表。 |
| `model_provider` / `model_id` | 本任务模型来源与模型 ID，与 MCP 令牌分开管理 |

创建项目默认使用用户在 `backend/.env` 配置的模型，也可显式传入
`"model_provider":"api-key","model_id":"gpt-6.1-sol"`。不要把 API Key 放进 MCP
参数、需求文本或上传资料；服务器自行读取 Key。实际运行可通过 `get_run.model_provider`
和 `get_run.model_id` 核对；恢复保持原来源，不会降级切换到其他身份。

### 2. 上传调用方本地文件

调用方的 `/Users/...`、`/home/...` 或 `C:\Users\...` 路径对服务器不可见。先调用 `get_upload_info({"kind":"reference"})`，然后用
相同 Bearer 令牌向返回的 HTTPS 上传地址发送普通 HTTP POST；这是配套的文件传输接口，
无需把二进制或 Base64 塞进模型上下文。

```text
POST https://pagent.ahagamecenter.com/mcp/references/upload?filename=<URL编码文件名>&request_id=<本次上传标识>
Authorization: Bearer <与 MCP 相同的客户端令牌>
Content-Type: application/octet-stream

<原始文件字节；不是 multipart 表单，也不是 JSON>
```

上传需创建项目权限（`can_create_projects:true`）。上传成功后，将结果中的 `reference_path` 添加到 `create_project.references`。
保存原文件、上传标识和结果；网络中断重试使用同一个标识、文件名与原始字节。
多个文件分别上传并分别记录引用。文件大小、类型等限制以 `get_upload_info({"kind":"reference"})`
返回值为准。目前单文件总上限 64 MiB，UTF-8 文本上限 2 MiB，图片上限 10 MiB，
每个客户端已提交的参考资料累计上限为 10 GiB，支持 ZIP、指定文本后缀和 PNG/JPEG/WebP/GIF。
工程 ZIP 单独累计，每个客户端同样有 10 GiB。`get_upload_info` 根据所传的 `kind` 通过 `max_client_bytes` 返回该类额度。
ZIP 会在保存前检查条目、尺寸、压缩比例与可读性；不接受任意二进制后缀。
上传完成不代表其中所有文件都会进入模型上下文。
引用文件不会自动变成 Skill，上传压缩包也不会立即执行其中的程序。

令牌由本地程序从凭据文件读取，不写入 URL、聊天或命令行参数。若客户端有
`curl --data-binary @本机文件` 的能力，认证信息应通过权限受限的配置文件传入，
不要把真实 Bearer 放进 `curl -H` 参数。完整无明文回显示例见
[跨平台文件上传步骤](MCP_MAC_CODEX.md#上传本机参考文件)。

代理需给 `/mcp/references/upload` 单独设置满足上传限制的 `client_max_body_size`
与上传超时；上文普通 MCP 请求的 `256k` 限制不能直接用于游戏参考包。
外层 HTTPS 代理和内层转发都要允许该大小，并保留 Authorization。
`413` 表示上传大小被服务端或某一层代理拒绝，不能靠重复提交解决。

### 3. 创建并开始全流程

创建前整理好完整需求、参考资料、美术要求、模型来源和发布选项。用户已经授权
“按这个需求完成全流程并部署”时，沿用该授权，不因使用 MCP 再增加一次审批弹窗。
只有需求真的缺失或相互冲突时才补充询问。

计划要求同时包含 `prototype`、`art`、`code`、`test` 四个阶段，每阶段有非空 `prompt`。
下列字段决定执行方式，需与用户授权一致：

```json
{
  "autonomous": false,
  "auto_publish": true,
  "publish_slug": ""
}
```

这些字段放在 `production_plan` 内。`autonomous:false` 保留需要补充时暂停提问的行为；
四阶段仍会自动衔接。`autonomous:true` 是用户授权 Agent 对执行中的问题自行决策，
不是“启用自动四阶段”的开关；不要因其他 Agent 正在调用就自动打开。
`auto_publish:true` 在验收通过后发布网页构建；`publish_slug` 留空会用独立项目 ID，
也可指定 3–64 位小写字母、数字、连字符构成的独立路径名，首尾不能是连字符。

`create_project` 返回真实 `id`，记录为 `project_id`。创建只保存项目与草稿计划，
不会立即调用模型。随后调用：

```json
{
  "project_id": "替换为真实项目ID",
  "request_id": "start-project-001"
}
```

以上是 `start_pipeline` 的参数。启动后按 `get_project.pipeline.current_stage` 和
`pipeline.run_id` 定位当前阶段运行，再调用 `get_run`。启动瞬间 `run_id` 可能尚未写入，
稍后重新读取项目即可；不要因为暂时没有 `run_id` 再次创建或手动启动阶段。

### 4. 轮询与 human-in-the-loop

`get_run` 在 `queued` / `running` 时返回 `poll_after_seconds` 建议值；按此间隔查询。
用 `get_run_events` 的 `next_cursor` 作为下一次 `after` 增量取回活动记录。
全流程还需持续读 `get_project`，因为一个阶段结束后会生成下一个阶段的不同 `run_id`。

| 状态 | 外部 Agent 的处理 |
| --- | --- |
| `queued` / `running` | 后台执行中，保存标识并继续轮询 |
| `awaiting_input` | 任何模式都要读取真实待答问题，按用户已给的信息回答或请用户补充，再用 `answer_questions` 提交。 |
| `awaiting_confirmation` | 只有 `requires_confirmation=true` 的手动正式阶段需要人工验收并调用 `confirm_stage`。由 `start_pipeline` 启动的阶段由工厂自动验收，按 `poll_after_seconds` 回查 `get_project` 即可。 |
| `completed` | 当前运行已完成。全流程是否结束以项目的 `pipeline.status` 为准。 |
| `failed` / `interrupted` / `cancelled` | 查询错误、修复原因；需要继续时按归属恢复，不能当作验收通过 |

待答问题位于 `get_run.interrupts`，每项有 `id` 和
`value:{kind,question,context,options}`。`get_run` 最多带前 20 项；
`has_more_interrupts:true` 时调用 `get_pending_questions(run_id,offset,limit)`，
根据 `next_offset`、`has_more` 读取全部问题，不能漏答后续页。

用问题的原始 `id` 作为 `answers` 的键，用用户回答或其已明确授权的答案作为字符串值：

```json
{
  "run_id": "替换为当前等待输入的运行ID",
  "request_id": "answers-project-001",
  "answers": {
    "替换为第一个真实interrupt.id": "保留原棋盘和棋子造型，仅替换指定贴图，保留移动和掷骰子动画。",
    "替换为第二个真实interrupt.id": "手机与电脑都支持，单人对战三名电脑玩家。"
  }
}
```

以上调用 `answer_questions`。必须一次覆盖当前全部待答 ID，不多传、不少传；
每个答案非空且不超过 12000 字。没有第二个问题时不要携带第二项。若网页已回答，
先刷新状态，不要再次用旧 ID 提交新的回答。网络不确定时用原 `request_id` 和完整答案重试。

服务端将答案写入原 DeepAgents 检查点，通过 `Command(resume=...)` 继续同一个运行；
全流程也继续自动衔接，不需要另调 `start_stage`、`resume_run` 或重新创建项目。
浏览器和 MCP 使用同一份待答状态。`get_capabilities` 返回 `requires_human_confirmation=false`，表示平台没有全局的逐阶段人工验收要求。各模式的验收规则见同一响应的 `stage_confirmation`。独立任务执行成功后直接读取产物。

### 5. 交付、发布、取消与恢复

全流程 `pipeline.status:completed` 后检查 `get_project.publication`。
`auto_publish:true` 时使用实际返回的 `publication.url` 作为试玩地址；若返回相对路径，
用 `https://pagent.ahagamecenter.com` 补全，并从用户设备验证打开。
发布位置是本服务的 `/games/<slug>/index.html`，不是应用商店、代码仓库或其他平台。
`auto_publish:false` 的流程完成后可在用户授权发布时调用：

```json
{
  "project_id": "替换为真实项目ID",
  "slug": "my-game-demo",
  "request_id": "publish-project-001"
}
```

以上为 `publish_project` 参数。发布仍校验四阶段确认、最终源码、资源、构建与测试证据；
它不会绕过已经失效的验收，也不会覆盖其他项目占用的路径。

通过 `list_artifacts` / `read_artifact` 交付报告、素材、源码包和证据。
文本 `offset`、`next_offset` 按字符计数，一次最多 16000 字；二进制按 `download_url`
下载并核对 `sha256`。下载仍需相同 Bearer 令牌，公开试玩地址与受保护产物链接用途不同。
服务器绝对路径不是可交给 Mac 或手机访问的下载链接。

用户要求停止整个项目时调用 `cancel_pipeline(project_id,request_id)`，包括暂停等回答的流程。
修复失败原因后，使用 `resume_pipeline(project_id,request_id)`；它保留已经完成阶段，
从失败、取消或中断位置继续。等待回答时应调用 `answer_questions`，不要用恢复绕过提问。
外层客户端或 Multica 任务关闭不会自动取消服务器任务。

### 用一句话执行独立任务

对已接入的 Agent 说“这个项目只换皮，保留原玩法和动画”即可。客户端从对话或 `list_projects` 找到目标项目，自行生成 `request_id`，调用 `start_standalone_task`。有多个同名候选时先请用户选项目。可用阶段及示例见 `get_capabilities().standalone_tasks.stages`。

```json
{"project_id":"<项目 ID>","request_id":"skin-01","prompt":"这个项目只换皮，保留原玩法和动画。"}
```

| 同事的需求 | 独立阶段 |
| --- | --- |
| 给前三关出一份难度与奖励设计稿 | 原型定义 `prototype` |
| 把作物贴图换成甘蔗，沿用原动画 | 美术资源 `art` |
| 在结算页加一个领取双倍金币的按钮，接入激励广告 | 代码与集成 `code` |
| 验证换皮后的动画是否掉帧，给我复现报告 | 测试验收 `test` |

分派与执行共用项目模型设置，可按次覆盖 `model_provider`、`model_id`。服务端从已安装技能中选择并冻结本次使用的版本。客户端按回执处理后续动作。

已导入静态游戏只需浏览器运行报告时，可请求“只读试玩原包”。自然语言入口支持 `runtime_only=true` 的独立测试，进阶客户端也可在 `start_stage` 显式选择。平台浏览器可加载多个入口，即使原包没有项目测试脚本也会产出运行证据。正式测试和发布沿用原验收条件。

对已导入的 Unity WebGL 项目，可以直接说“把原包里的美术资产拆出来，给我素材 ZIP，并说明怎么在 Three.js 中复用”。客户端用 `start_standalone_task` 原样提交。工厂在独立的 `prototype` 阶段调用 `export_unity_web_assets`，从 `list_artifacts` 下载 `unity-assets-*.zip` 和阶段报告。ZIP 中的 PNG、静态 OBJ 可分别通过 TextureLoader 和 OBJLoader 加载。材质、蒙皮、动画等原生 JSON 用于适配，逐项结果、未导出原因和资源标识均在 `manifest.json`。服务是否已安装解析器可查 `get_capabilities().import_runtime.unity_asset_export.available`。

| 回执 | 客户端动作 |
| --- | --- |
| `status=routing` | 按 `poll_after_seconds` 等待，用原请求标识和相同参数再次调用本工具 |
| `started=true` | 从 `stage`、`routing_reason` 和 `skill_paths` 查看实际选择，取 `id` 作为 `run_id` 查询 `get_run` |
| `status=needs_clarification` | 将 `message` 中的问题转给用户。把用户补充与原需求合并，用新标识提交 |
| `status=requires_pipeline` | 核对用户要求的交付，完整制作用正式流程，已验收项目可按需发布 |
| `status=routing_failed` | 将失败原因告知用户，修正后用新标识重新分派。原标识可查回本次结果 |

独立任务在当前工程副本上工作，可在原项目旧验收未通过时开始。运行中遇到 `awaiting_input` 用 `answer_questions` 回答，`completed` 后用 `list_artifacts` 领取交付件。导入工程的独立美术、代码和常规测试还会交付改后工程 ZIP。只读试玩交付报告。合入原工程和正式发布需单独操作。

### 将已备妥的贴图写入 Unity WebGL 隔离项目

可以对 Agent 说“把已经上传的最终换皮交接清单应用到这个隔离项目，检查游戏能否启动，给我回执和回滚包”。客户端先用 `get_capabilities().import_runtime.unity_writeback.available` 查询服务能力，再用 `get_project(project_id).unity_writeback` 查看当前项目最近一次回执。已有相同清单的成功回执时可直接领取交付。

1. 用同一个 MCP 身份通过参考资料入口上传各候选 ZIP，保存每个 `reference_path` 和 SHA-256。按这些收据编制最终交接 ZIP，再上传并取得它自己的 `reference_path`。已有已签收的整套资料可直接复用。
2. 调用 `apply_unity_web_replacements`，传入隔离项目 ID、最终交接 ZIP 的引用和本次唯一的 `request_id`。多个数据入口时，`data_path` 可填导入检查确认的 Unity 数据文件相对路径。断线重试沿用相同参数和 `request_id`。
3. 从调用结果或 `get_project().unity_writeback` 读取 `status`、`replaced_count`、`changed_files` 和 `download_urls`。使用有权访问该项目的 MCP Bearer 令牌下载试玩运行包 `game.zip`、逐项报告 `report.json`、浏览器证据 `verification.zip` 和原件备份 `rollback.zip`。解压 `game.zip` 后用本地静态 HTTP 服务打开其中入口即可试玩。

```json
{
  "project_id": "<隔离项目 ID>",
  "plan_reference": "<最终交接 ZIP 上传回执中的 reference_path>",
  "request_id": "apply-reviewed-skin-01"
}
```

交接 ZIP 的 `apply-plan.json` 指向包内最终贴图处置索引，列出 `existingIsolatedProject`、源 ZIP 与各层 Unity 数据哈希、`canonicalApplyPackets` 和 `webLayerChanges`。每份候选包带 `manifest.json`。原生贴图按容器和 Texture2D ID 定位，核对原始字节、尺寸、像素格式和 mip 数。执行器只处理标有 `verified-native-candidate` 的条目。网页层按清单覆盖或新增，覆盖前必须命中原文件哈希。

当前支持可唯一识别的单个内层 UnityFS，以及完整内嵌的 RGBA32、DXT1Crunched 和 DXT5Crunched 贴图。程序会回读重包后的原生资源。部分 Crunch 候选需要沿用原件的 Unity Player 标记，实际调整数见 `adjusted_crunch_count`，原始候选、最终写入字节与纹理块的校验值见报告。

`applied` 表示指定隔离项目已换入候选，并通过桌面和手机视口的离线启动检查。原生文件与网页验收细节在报告中。关卡操作、支付和存档恢复应按报告里的实际测试范围分别判读，公开发布仍使用项目的发布流程。

### 手动指定阶段

调用方要精确指定阶段、增减 Skill 时，仍可用 `start_stage` 并传 `execution_mode="standalone"`。

手动推进正式阶段时，用默认模式调用 `start_stage`，轮询并回答实际问题。仅当 `get_run.requires_confirmation=true` 时，核对产物并调用 `confirm_stage`，再启动下一阶段。阶段固定为 `prototype`、`art`、`code`、`test`。
`confirm_stage` 必须指向当前待验收的手动正式阶段 `run_id`，
代表根据用户已有授权对这一份产物确认，不能替代测试证据。
重跑上游会使下游确认失效。

取消独立或手动运行前，先读 `get_run.attempt`，作为 `expected_attempt`，并为这次取消生成 `request_id`。例如当前轮次为 2 时调用 `cancel_run({"run_id":"<运行ID>","expected_attempt":2,"request_id":"cancel-art-002"})`。网络超时后用同一标识和原参数重试。若原请求已受理，重放返回当前运行状态。首次执行仍兼容只传 `run_id`。

用 `resume_run` 从检查点恢复后，若旧取消首次到达，或客户端重发只含 `run_id` 的旧请求，服务会拒绝取消当前轮次。用户再次要求停止时，重新读当前 `attempt`，为这次意图创建新的取消标识。全流程启停使用 `cancel_pipeline`、`resume_pipeline`。
`start_stage` 省略模型参数会继承项目；显式 `model_provider`、`model_id` 只选择本次运行。
`skill_mode:auto` 下 `skill_paths` 是补充，`excluded_skill_paths` 是排除项；
`manual` 只采用显式列表，空列表保持为空。

两种模式都在启动时冻结 Skill 入口、配套文本和版本。`get_run` 返回 `skill_selection`、
`skill_snapshot`、精简 `skill_reads`，可核对实际读取的哈希，但不包含技能正文。
恢复沿用原输入，不重新路由或升级版本。选中 Skill 不会自动安装其联网、图片生成、
Creator 编辑器或设备工具，需检查能力限制与服务器环境。

## 重试、恢复与单进程边界

- 创建、阶段启动、全流程控制、答复、确认、发布和上传的 `request_id` 标识一次业务操作。
  同一次操作遇到超时，复用原标识和参数；不要生成新标识来“重试”。
  新需求、修改后的回答或修复后再次恢复属于新操作，使用新标识。
- 标识允许字母、数字与 `_ . : -`，最长 128 位。标识按客户端和操作归属隔离，
  同一标识、相同参数返回原操作对应的当前结果，不同参数返回错误；普通重启后仍有效。
- 恢复同一 `run_id` 时，同一次恢复重试只增加一次 `attempt`；复用已处理标识不会发起新恢复。
  HITL 答复也须保存并复用原标识，防止网络重试被错误应用到后续新问题。
- HTTP 超时或客户端断线不终止后台执行。服务关闭会停止实际任务，重启后活动运行标为
  `interrupted`，等待回答的运行保留问题；需要恢复时显式操作，不会替用户回滚已执行命令。
- 当前是单进程 JSON 状态与 SQLite 检查点；提交去重不是多副本分布式事务，
  不保证模型工具副作用在崩溃恢复时恰好执行一次。不要设置多个 Uvicorn worker，
  或让多个后端实例共享同一数据／工作区目录。

## 代码边界与验证

| 模块 | 职责 |
| --- | --- |
| `app/mcp/auth.py` | 配置校验、令牌验证和客户端身份 |
| `app/mcp/server.py` | 工具 Schema、协议错误与受保护下载路由 |
| `app/mcp/configure.py` / `check.py` | 凭据生成与真实 HTTP 只读检查 |
| `app/services/workflow/remote.py` | 项目授权、有限结果视图与文本分页，不依赖 MCP |
| `app/services/workflow/submissions.py` | 请求指纹和持久记录查重，不执行任务 |
| `app/services/workflow/remote_actions.py` | 全流程启停、手动确认及发布的持久操作去重 |
| `app/services/workflow/reference_inputs.py` | 公共参考索引、客户端上传与引用校验 |
| `app/services/workflow/pipeline.py` | 四阶段调度、HITL 答复与原检查点恢复 |
| `app/services/workflow/engine.py` | 唯一执行器及任务状态；REST／MCP 共用提交去重 |
| `app/main.py` | 合并 MCP 生命周期与原有初始化、任务清理 |

```bash
conda activate base
python -m unittest tests.test_mcp tests.test_mcp_pipeline tests.test_mcp_human_input \
  tests.test_reference_inputs tests.test_workflow_pipeline tests.test_workflow tests.test_workflow_tools \
  tests.test_production_library tests.test_skill_library -q
```

测试使用临时目录和真实 MCP HTTP 协议，覆盖 TCP 连接、身份与项目授权、提交重试、
模板与结构化计划、上传隔离与重试、HITL 分页与答复、全流程取消恢复、手动确认与发布门禁，
以及断线重连、分页、快照篡改和文件下载。闭环测试实际执行 DeepAgents 建图、
文件工具、SQLite 检查点与归档，仅替换模型答复及登录检查，不产生真实模型费用。
这些测试不等于某个实际 Harness／Multica 部署环境已经通过验收。

实现参考：[FastMCP FastAPI 集成](https://gofastmcp.com/integrations/fastapi)、
[令牌验证](https://gofastmcp.com/servers/auth/token-verification)、
[工具定义](https://gofastmcp.com/servers/tools)。
