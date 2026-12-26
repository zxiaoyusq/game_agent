# 游戏研发 MCP 运维手册

正式入口为 `https://pagent.ahagamecenter.com/mcp/`，使用 Streamable HTTP 和团队分配的 Bearer 凭据。客户端接入请转发[跨平台配置说明](MCP_MAC_CODEX.md)和[操作指南](MCP_CLIENT_GUIDE.md)。本文供维护人员配置服务、核对权限、定位故障。

## 4.0 升级检查

本版统一了游戏任务入口。网页的 `POST /api/workflow/tasks` 与 MCP 的 `submit_task` 进入同一任务队列，支持新建、链接取包、工程 ZIP、项目续做、策划、美术、开发和测试。已接入的客户端要刷新工具目录，并让自动化脚本按新参数提交。旧入口没有转发层。仅升级接口时不需要重发有效令牌或重新上传已签收的文件。

- 先用 `get_capabilities` 确认 `server_version` 为 `4.0.0`，`workflow_features.unified_task` 和 `project_versions` 均为真。客户端应能发现 `submit_task` 与 `get_task`。检查 `query_catalog({"kind":"guide"})` 是否返回当前指南。
- 新任务只需 `request_id` 和原话 `prompt`。原项目用 `project_id`，新链接用 `source_url`，原工程上传回执用 `source_import`。仅建档或取包设 `prepare_only=true`。不要把模板对象或分阶段指令直接当作工具参数。
- 保存受理回执的 `task_id`，用 `get_task` 观察准备过程。获得 `run_id` 后用 `get_run` 查询执行和产物。旧运行可直接用原 `run_id` 查询。公开发布需要独立授权及当前已验收版本。
- 诊断入口、工具与状态时只记录编号、执行步骤、状态及必要的错误摘要。不要在工单写入 Bearer、临时头或临时授权链接。

使用 FastMCP 4.1.4。MCP 与 REST 同进程运行，共用 `workflow.engine`、PostgreSQL 中的运行记录和 LangGraph 检查点，以及磁盘上的产物快照。
没有配置 `GAME_MCP_CONFIG` 时不挂载 MCP；已有工作台保持原有访问方式。

仓库的 MCP 连接检查脚本使用直连。图片服务等外部依赖的网络配置见[服务器配置](README.md)。MCP 握手使用 Bearer。本机工程 ZIP 和参考资料优先通过[单文件临时授权](#2-上传调用方本地文件)上传，无需在终端或浏览器重新填写长期令牌。

**正式站与本地开发分开管理。** 本仓库下的 `data/mcp` 不会自动同步到隔离站点。为正式站增发身份，先核对[正式站的只读挂载和恢复步骤](../docs/正式站安全运行.md#隔离站点的-mcp-与模型网关)。不要在开发目录签发后直接交付，或启动第二个 API。

下文的回环地址仅用于服务器本机检查或同机代理转发。

## 模型上下文与按需加载

新运行以 `context_version=2` 组织上下文。根据任务目标、实际工程、用户禁止事项与服务端能力提供工具。默认推荐至多 3 个 Skill，Agent 可以继续按分类查找并按需读取。推荐数量不会限制工具授权。已冻结的资料在恢复时沿用。知识库页显示的入口和全文 Token 是估算值，实际用量以模型返回的运行记录为准。

历史去重和旧图精简只作用于发给模型的输入，保留检查点及原始证据。素材清点、哈希去重和报告汇总可按任务使用只读解释器，详见[依赖、开关和写入范围](README.md#批量分析与原生工具)。排查成本时区分意图理解、执行模型、图像服务和独立画面复核。

## 本机启动与连接验证

启动前先在服务环境或 `backend/.env` 设置 `GAME_DATABASE_URL`，详见[后端存储说明](README.md#postgresql-存储)。在 `backend/` 目录执行以下命令。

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

脚本完成真实 HTTP 握手和工具发现，调用 `get_capabilities`、`query_catalog` 读取权限、当前接入指南和模板首页。有创建项目权限时还会调用 `get_upload_info({"kind":"project"})` 核对上传参数。全程只读。

同机客户端可填 `http://127.0.0.1:8003/mcp/`，其他机器使用 `https://pagent.ahagamecenter.com/mcp/`。通过各客户端支持的密钥配置发送
`Authorization: Bearer <客户端令牌>`。环境变量是否自动展开取决于客户端，不能把
`${GAME_AGENT_MCP_TOKEN}` 当作所有客户端都支持的配置语法。

MCP 能连通不代表模型已就绪。实际执行依赖所选来源下的服务器 API Key 或 Codex 登录、
指定模型可用，以及项目工具环境；模型不可用时运行如实进入 `failed`，不切换身份。

客户端连接时只需管理员分配的 **MCP Bearer Token**，用于识别调用方和校验项目权限。
选择 `model_provider="api-key"` 时，工厂从服务器的安全配置中读取模型 API Key。部署环境的 `LLM_API_KEY_FILE` 和开发环境的 `backend/.env` 说明见[模型网关配置](README.md#远程-mcp-接入)。客户端无需配置个人模型密钥，也不要向用户索取或随工具参数发送模型 API Key。

MCP 新提交默认使用 `api-key` 和 `gpt-6.2-sol`。以 `get_capabilities.default_model_selection` 和 `model_runtime.models` 核对当前配置，`model_runtime.upstream_model` 对应实际网关型号。只有显式选择 `model_provider="codex-login"` 才使用服务器 Codex 登录。恢复时默认沿用原模型，可在 `resume_task` 显式指定新的来源和型号。`get_capabilities` 对 API Key 的配置检查不发起计费推理。

生图使用服务器的图片 API Key。`model_runtime.capabilities.image_service` 返回图片网关、配置状态、默认型号和可选型号列表。图片型号用于美术工具，`model_id` 用于 DeepAgents 文本推理。

同一运行内，同轮互不依赖的 `generate_art_image` 最多两张并行请求图片服务。目标文件名必须不同。后图引用前图时会等待前图落盘，文件写入、加工和验收保持串行。工作流的美术阶段按图片内容合并重复的模型输入，保留原始快照。没有实质进展时，同图跨三轮重复读取会暂停对应读取工具一轮，随后可按需再核对。

任务推理型号使用 `model_id`，单独指定任务生图型号使用 `image_model`，只表达偏好可保留在用户原话里。`image_budget` 默认 20 次请求，设为 0 可禁止本任务生图。额度按请求计，失败的上游调用也占用次数。主 Agent、子任务和恢复共用计数，裁切压缩不计。达到正数上限后需用户同意再追加一次，自主决策也不能自行追加。

## 单图与美术预览

**只要图片，不改工程**：调用 `start_image_job`，例如：

```json
{"request_id":"icon-001","prompt":"青绿色切面宝石图标，浅灰背景","size":"1024x1024","quality":"medium"}
```

将返回的 `id` 作为实际作业 ID，用 `get_image_job({"job_id":"example-job"})` 查询。只在 `completed` 时用原调用方的 Bearer 令牌访问 `download_url`；文件是 PNG，不会返回模型上下文或要求再生成一次。正在处理时按 `poll_after_seconds` 查询。同一次提交超时或断线，复用相同 `request_id` 和参数；不要每次轮询都换标识。服务重启不会自动重发未完成的图片请求。

新作业省略 `model` 时使用 `get_capabilities().model_runtime.capabilities.image_service.default_model`。在 `start_image_job` 和 `get_image_job` 回执的 `model` 字段核对作业型号。按原参数重试相同 `request_id` 时沿用原作业和原型号。客户端无需配置生图代理。

单图默认 `1024x1024`、`medium`。尺寸和质量枚举可从工具输入定义或 `get_capabilities().single_image` 查看。编辑参考图时先按[本地文件上传步骤](#2-上传调用方本地文件)上传参考图，再把本调用方的 1 至 4 个图片 `reference_path` 放入 `reference_paths`，不接受本机路径或远程 URL。有建项目权限的客户端无需先建项目。受项目白名单限制的客户端必须指定已授权的 `project_id`。即使两个客户端都能访问该项目，也不能读对方的单图作业。

涉及游戏工程的换皮走 `submit_task`。在 `get_run` 增量事件中看到 `image_generated` 后，可通过 `query_artifacts` 取得预览。预览保留当次生成的图片，最终交付以实际归档的文件和摘要为准。

### 通过 MCP 直接接收原图

传 `get_image_job({"job_id":"example-job","inline_image":true})` 或 `query_artifacts({"run_id":"example-run","artifact_id":"example-id","inline_image":true})`。原图在工具响应的 `ImageContent` 中传输。客户端解码后核对结构化回执中的大小和 SHA-256，无需访问文件下载链接。图片会进入客户端的图片处理路径，普通轮询默认不返回图片。每次只允许一张，最大 8 MiB，不与临时下载头混用。

见[本地保存脚本](../frontend/public/tools/game-download/mcp_save_images.py)和[客户端指南](MCP_CLIENT_GUIDE.md)。服务只负责传输，客户端负责写入本地目录。

### 另走 HTTP 且终端没有长期令牌时取件

已登录的 MCP 会话可调用 `query_artifacts({"run_id":"example-run","generated_images_only":true,"temporary_download":true})`。过滤按归档来源进行，包含生成图的各版预览，排除参考图。每页保留筛选参数并按 `next_offset` 续查。下载指定工件时传 `artifact_id` 和 `temporary_download:true`。单图作业由原提交方在 `get_image_job` 中传 `temporary_download:true`。默认查询和重放均不签发下载头。

原样使用每项 `download_headers` 对本工厂的 `download_url` 发 GET，不附加 Authorization，不重定向，不记录下载头。仅限对应文件和 SHA-256，仍会校验项目权限、单图归属和实际文件。下载头不用于 MCP 登录、上传、原包、Unity 回执或其他文件。

每个 API 实例独立保存最多 4096 个临时凭据摘要，5 分钟内允许对同一文件续传。超时、容量淘汰或实例重启后重新查询即可。代理须透传 `X-MCP-Download` 请求头并避免记录其内容。若服务有多个实例，查询和下载须路由至同一实例。

失败任务的 `artifact_access` 提示可取件数和查询方式，不计为正式交付。若 `activity.phase=model_inference` 且 `http_status=503`，查模型网关。取件时根据文件 GET 的 HTTP 状态和摘要定位，避免为取回已有产物而要求重新生图。

### 终端连接重置时取回原图

MCP 工具与终端下载可能使用不同的网络路径。终端在 TLS 握手时断开，且未收到 HTTP 响应时，刷新下载头不能修复连接。优先直接用 MCP 取图片块。需要批量领取工单图片时，可以将运行 ID 填入[浏览器取件页](https://pagent.ahagamecenter.com/tools/game-download/index.html)，或给链接附加 `#运行ID` 预填编号。链接本身没有访问权限。

工单使用工作台登录态或本人主动填写的 MCP 令牌。令牌方式只接受任务接口已完整返回的清单，产物超过 50 件请用工作台登录。独立单图可用 `#jobs=作业ID1,作业ID2` 预填最多 20 个编号，由原提交方在正式页面输入本人的 MCP 令牌。页面依次查 `GET /api/tasks/{job_id}?kind=image` 和 `GET /mcp/image-jobs/{job_id}/image`，工作台登录不能代替原提交身份。

取件页只向本站发送请求，按大小和 SHA-256 逐一核验原图，在浏览器中生成 ZIP 和校验清单。单次打包上限为 200 MiB。前端正常执行 `npm run build` 后一并部署 `dist/tools/game-download/` 及其引用的静态资源。

“只检查连接”和 Windows 脚本 `check_connection.ps1` 均不带工作台或 MCP 凭据。预期健康检查返回 200，MCP POST 与单图 GET 均返回 401。排查时在普通终端和发生错误的客户端终端分别执行，比较代理 CONNECT、TCP 和 TLS 耗时。HTTP 000 仅说明没有收到 HTTP 响应。已通过握手并提交有效令牌后，单图查询返回 403 或 404 时再核对作业编号与提交身份。

## 网页监控

管理员登录后，从首页「系统级模块 → MCP 监控」进入。可查看近 1 小时、24 小时或 7 天的调用量、成功率和处理耗时。在接口目录展开工具可查看参数，也可直接查看该接口的调用记录。

客户端通过 `POST /mcp/` 发送 MCP 消息；POST 响应本身可以是 SSE。当前使用无状态 Streamable HTTP，不提供可选的独立 GET 事件流。`GET /mcp/` 即使带有效 Bearer 和 `Accept: text/event-stream` 也会返回 `405`；`Allow` 列出 `POST`、`DELETE`（顺序不固定）。这只说明 GET 不受支持，不能据此判断令牌或握手是否有效。

- `GET /api/health` 只检查后端是否存活；即使未挂载 MCP，也可返回 `{"status":"ok"}`。
- 「检测连通性」并行做两件事：对外入口的匿名 POST 应返回 `401` 和 `WWW-Authenticate: Bearer`；进程内客户端应能协商协议并列出工具。自检不使用外部客户端令牌，不创建项目或调用模型。
- 「客户端握手」显示最近一次通过 Bearer 认证的成功协商（新版 `server/discover`，旧版 `initialize`）及时间。验证实际接入时，可用客户端自己的令牌运行 `app.mcp.check`，通过对外地址确认握手、工具目录、当前权限、模板读取及有创建权限时的工程上传方式。

「已上传游戏」汇总 MCP 工程上传和参考资料上传中可识别的游戏，包含监控启用前的历史收据。游戏按标题归并，文件包按内容去重。展开游戏可查看各次上传的文件名、来源、客户端、大小和时间。

调用记录保存在 PostgreSQL 的 `game_mcp.calls` 表，仅保留接口名、认证客户端标识、时间、结果和耗时等元数据。从启用监控时开始采集，可查询最近 7 天。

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
只合并 MCP 及其两个上传入口的规则，保留原站点路由，并单独检查原 `/api/` 的访问控制。
代理不在后端所在主机时，将转发目标改为代理能够访问的后端内网地址。

```nginx
# 放在已经配置证书的 HTTPS server 块内。
location = /mcp {
    return 307 /mcp/;
}

# 文件原始字节上传单独放宽限制；其余 MCP 消息保持小正文上限。
location = /mcp/projects/upload {
    proxy_pass http://127.0.0.1:8003;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_set_header X-MCP-Upload $http_x_mcp_upload;
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_cache off;
    client_max_body_size 500m;
    client_body_timeout 180s;
    proxy_read_timeout 180s;
    proxy_send_timeout 180s;
}

location = /mcp/references/upload {
    proxy_pass http://127.0.0.1:8003;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_set_header X-MCP-Upload $http_x_mcp_upload;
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
    proxy_set_header X-MCP-Download $http_x_mcp_download;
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

**MCP Bearer 不等于网站登录。** 正式站还支持经授权的 `GET /api/tasks/{task_id}` 查询。持有创建权限时可以调用 [H5 入口预检](README.md#用脚本检查-h5-入口) `POST /api/tasks/prepare`，已有游戏返回原任务 ID 和实际状态，只有新游戏通过检查后才会登记为准备生成。不要将 Bearer 转发给其他网页接口，或放开后端整个端口。
两个上传入口都要透传 `X-MCP-Upload`，保留旧版 `Authorization` 支持，并避免记录凭据和响应正文。代理默认转发原请求头时无需新增规则。内外层均需单独放宽上传正文和超时，普通 MCP 消息的 `256k` 上限不适用于上传。业务限制以 `get_upload_info` 为准，HTTP 413 时先核对文件大小和网关限制。
现有工作台应放在可信网络或已有访问控制之后。项目白名单限制的是 MCP 调用权限，
实际执行仍是现有可信服务账户，不能当作不可信多租户进程沙箱使用。

`public_url` 是返回产物下载链接的固定地址，不会修改服务监听地址或申请 TLS 证书。
远程 URL 必须是 HTTPS，只有 localhost／回环地址允许 HTTP。

## 身份配置

`server.json` 的结构如下。示例使用虚构项目和全零摘要。实际配置使用生成命令产生的摘要和已授权项目的真实 ID。

```json
{
  "public_url": "https://pagent.ahagamecenter.com/mcp",
  "clients": [
    {
      "client_id": "team-planner",
      "token_sha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "project_ids": ["example-project"],
      "can_create_projects": false
    }
  ]
}
```

完整 MCP 项目权限要求 `project_ids: ["*"]` 且 `can_create_projects: true`，后者同时允许上传资料和工程。去掉创建权限不等于只读。普通运行产物和 Unity 回执按项目授权；单图还要求原提交身份，下载原包和恢复基线还要求原提交身份及创建权限。

每人使用独立的 `client_id`。增发时保留其他客户端，仅部署令牌的 SHA-256 摘要和权限。明文凭据通过受限临时文件单独交付，不入库、不随文档发送。服务端加载新配置前先核对活动作业，加载后用新身份经实际 HTTPS 入口运行 `tools/list`、`get_capabilities({})` 和 `query_catalog({"kind":"guide"})`。确认版本、权限及 `content`，不要为验收发起模型调用。撤销时从有效配置移除对应身份并重新加载，复查旧令牌已被拒绝。

所有已认证客户端可查看共同的模板、参考游戏、品类、框架与 Skill 索引；这些索引不是按项目隔离的知识库。

上传和提交时校验调用身份。待派发任务的 `task_id` 只允许原提交身份查询和取消，派发后的答复、控制和发布还要核对项目访问范围。MCP 工具不提供修改服务器密钥或发布 Skill 的接口。

## 工具与调用流程

### 1. 发现和检查

工具定义和可选字段以实时 `tools/list` 为准。具体调用例子见[客户端指南](MCP_CLIENT_GUIDE.md)。

| 维护场景 | 工具 |
| --- | --- |
| 能力、模型、模板与 Skill 目录 | `get_capabilities`、`query_catalog` |
| 项目范围、当前版本与来源 | `list_projects`、`get_project` |
| 文件传输与引擎识别 | `get_upload_info`、`inspect_project_import` |
| 游戏任务签收和进度 | `submit_task`、`get_task`、`get_run` |
| 回答、取消与恢复 | `answer_questions`、`cancel_task`、`resume_task` |
| 交付、下载与授权发布 | `query_artifacts`、`publish_project` |
| 独立图片作业 | `start_image_job`、`get_image_job` |
| 已核验的 Unity 交接包 | `apply_unity_web_replacements` |

### 2. 上传调用方本地文件

有 `can_create_projects:true` 权限的客户端可直接接收「把 game.zip 当工程上传，检查入口」或「上传 cover.png 作为参考图」等要求。文件须在客户端可读的位置。本机路径、模型 API Key 和长期 MCP Token 都不用传给工具。

1. 在本机读取文件名、字节数和 SHA-256。每个文件调用一次 `get_upload_info`，传 `kind`、`temporary_upload:true`、`filename`（纯文件名）、`size_bytes`（整数）和 `sha256`（64 位十六进制）。可选 `request_id`，省略后服务器根据文件信息稳定生成。命中 `matched_upload` 时直接复用回执。
2. 若没有回执，仅向已配置工厂同源的 `url` 发送原始文件字节。使用响应提供的 `filename`、`request_id` 和 `upload_headers`，对两个查询参数做 URL 编码。不要将临时头与 Bearer 混用或跟随重定向。下例展示线上参考资料请求的结构。

   ```text
   POST https://pagent.ahagamecenter.com/mcp/references/upload?filename=<编码后文件名>&request_id=<编码后上传标识>
   X-MCP-Upload: <由客户端从 upload_headers 读取>
   Content-Type: application/octet-stream

   <原始文件字节>
   ```

3. 核对回执 `bytes`、`sha256`。工程 ZIP 用 `kind:"project"`，取 `upload_id` 做[工程检查与导入](PROJECT_IMPORT.md#直接上传-zip)。参考资料用 `kind:"reference"`，取 `reference_path` 加入 `submit_task.references` 等字段。仅上传不会创建项目或启动模型。
4. 终端 TLS 重置时，直接由客户端在本机浏览器打开本次授权的 `browser_upload_url`，选择同一文件并上传。仅正式站提供该交接页。浏览器完成后、连接中断、授权过期或服务重启时，用同一身份和原参数重新查询。已有回执便结束，未命中才使用新授权重试。

临时授权绑定客户端、文件用途、文件名、请求标识、字节数与内容摘要。签发后 15 分钟内开始传输，成功后立即失效。服务进程仅缓存授权摘要和绑定信息，支持最多 4096 份。禁止记录授权头、完整响应或带授权的浏览器链接，也不要将这些内容放入聊天、命令行参数、环境变量或工单。详见[跨平台上传脚本与示例](MCP_MAC_CODEX.md)。

也可仅用 `kind` 查询规则，再携带相同 Bearer 上传。仅传 `kind:"project"` 和 `sha256` 可在同一身份下按内容查找工程回执。工程 ZIP 最多 500 MB，参考文件最多 64 MiB，其中 UTF-8 文本最多 2 MiB，图片最多 10 MiB。两类分别累计，每个客户端各 10 GiB。返回的 `max_client_bytes` 为该类额度。引用文件不会自动变成 Skill，上传 ZIP 也不会执行其中的程序。

### 3. 任务受理与工程版本

`submit_task` 签收后先持久化再分派。`get_task` 中的 `phase` 区分理解、工程准备和派发，`understanding` 及 `goals` 用于核对理解。`status=completed` 且 `started=false` 可能是仅准备工程的正常结果。检查 `project_id` 和 `message`，无需等待运行编号。

| 观察到的情况 | 处理 |
| --- | --- |
| `queued` 或 `running`，尚无 `run_id` | 按 `poll_after_seconds` 查询同一个 `task_id`。日志查受理回执及取包进度 |
| `needs_clarification` 或 `needs_source_selection` | 按 `message` 确认目标或原工程，修改参数后用新 `request_id` 提交 |
| `awaiting_source` | 核对 `source_check` 和补件提示。按 `source_upload` 提供的标识上传指定材料后原参重试 |
| 已有 `run_id` | 按运行查看最新动作、问题、文件和交付，不重复派工 |
| 工程已交付后要改下一版 | `submit_task` 用原 `project_id` 续做，默认读取 `current_version`。指定历史起点时再加 `base_run_id` |

### 4. 轮询与 human-in-the-loop

从 `get_run({"run_id":"example-run","after_event":0})` 开始，按 `next_event_cursor` 续读。需要核对技能、资料与工程证据再传 `include_details=true`。`work_progress` 显示最近实际工作、阻塞和停滞标记，`activity` 显示当前动作与耗时。图步数和模型调用次数不是交付百分比。

遇到 `awaiting_input`，读取 `interrupts`，按 `next_question_offset` 逐页取齐。使用真实问题编号和用户答复，一次调用 `answer_questions`。答复超时复用原标识与原答案，避免把旧答复交给后续问题。

```json
{"run_id":"example-run","request_id":"answer-001","answers":{"example-question":"只使用已上传的主角图，保留动画。"}}
```

### 5. 交付、发布、取消与恢复

`get_run.delivery.items` 是快捷下载清单，`delivery.has_more=true` 时通过 `query_artifacts` 按 `next_offset` 取齐。按每个文件的 `size` 和 `sha256` 核验。运行失败时仍可检查 `artifact_access` 与已归档的候选文件。

- 游戏交付通常包含 `releases/modified-project.zip` 和 `releases/game-h5.zip`，对应源码工程与可静态托管的运行版本。技术检查结果看 `delivery_check.verification`，`none` 表示免测。`visual_review` 的逐项目标结论用于独立复核，缺少证据的项目不能据此报告为已达成。
- 发布前核对 `get_project.current_version.run_id`、`verification="browser"` 和用户授权。`publish_project` 需要 `project_id`、`run_id`、`slug`、`request_id`，公开地址为本站 `/games/<slug>/index.html`。下载或登录预览不需要公开发布。
- `cancel_task` 传最新查询发回的 `control_target` 作为 `target`，并传 `request_id`。`kind="task"` 只停止尚未派发的请求，`kind="run"` 仅控制指定 `attempt`。若派发刚好完成，重新查询并确认目标。
- `resume_task` 只接受 `kind="run"`，针对失败、中断或取消的原运行。需要换模型时可传 `model_provider` 和 `model_id`。完成后新增需求应在原项目上提交新任务。

### 恢复工程的验收与返修

先核对来源和当前可修改基线，再确认本次运行的构建、预览与证据。缺少可编辑工程或版本不一致时按回执补齐。详见[恢复工程的基线与交付](PROJECT_IMPORT.md#恢复工程的基线与交付)。

### 将已备妥的贴图写入 Unity WebGL 隔离项目

可以对 Agent 说“把已经上传的最终换皮交接清单应用到这个隔离项目，检查游戏能否启动，给我回执和回滚包”。客户端先用 `get_capabilities().import_runtime.unity_writeback.available` 查询服务能力，再用 `get_project(project_id).unity_writeback` 查看当前项目最近一次回执。已有相同清单的成功回执时可直接领取交付。

1. 用同一个 MCP 身份通过参考资料入口上传各候选 ZIP，保存每个 `reference_path` 和 SHA-256。按这些收据编制最终交接 ZIP，再上传并取得它自己的 `reference_path`。已有已签收的整套资料可直接复用。
2. 调用 `apply_unity_web_replacements`，传入隔离项目 ID、最终交接 ZIP 的引用和本次唯一的 `request_id`。多个数据入口时，`data_path` 可填导入检查确认的 Unity 数据文件相对路径。断线重试沿用相同参数和 `request_id`。
3. 从调用结果或项目详情的 `unity_writeback` 字段 读取 `status`、`replaced_count`、`changed_files` 和 `download_urls`。使用有权访问该项目的 MCP Bearer 令牌下载试玩运行包 `game.zip`、逐项报告 `report.json`、浏览器证据 `verification.zip` 和原件备份 `rollback.zip`。解压 `game.zip` 后用本地静态 HTTP 服务打开其中入口即可试玩。

```json
{
  "project_id": "example-project",
  "plan_reference": "mcp-inputs/example-client/0000000000000000000000000000000000000000000000000000000000000000/final-plan.zip",
  "request_id": "apply-reviewed-skin-01"
}
```

交接 ZIP 的 `apply-plan.json` 指向包内最终贴图处置索引，列出 `existingIsolatedProject`、源 ZIP 与各层 Unity 数据哈希、`canonicalApplyPackets` 和 `webLayerChanges`。每份候选包带 `manifest.json`。原生贴图按容器和 Texture2D ID 定位，核对原始字节、尺寸、像素格式和 mip 数。执行器只处理标有 `verified-native-candidate` 的条目。网页层按清单覆盖或新增，覆盖前必须命中原文件哈希。

当前支持可唯一识别的单个内层 UnityFS，以及完整内嵌的 RGBA32、DXT1Crunched 和 DXT5Crunched 贴图。程序会回读重包后的原生资源。部分 Crunch 候选需要沿用原件的 Unity Player 标记，实际调整数见 `adjusted_crunch_count`，原始候选、最终写入字节与纹理块的校验值见报告。

`applied` 表示指定隔离项目已换入候选，并通过桌面和手机视口的离线启动检查。原生文件与网页验收细节在报告中。关卡操作、支付和存档恢复应按报告里的实际测试范围分别判读，公开发布仍使用项目的发布流程。

## 重试、恢复与单进程边界

- `request_id` 对应一次业务操作。提交结果不明时，以同一身份、原标识、原参数重试。新需求或修改后的参数使用新标识。补件后沿用原任务参数，查询本身不会触发重新派发。
- 网络断线后后台继续执行。服务启动会恢复未完成派发的提交。已经派发的活动运行重启后可能为 `interrupted`，先查原运行再按需恢复。`awaiting_input` 应先答复，重新发起运行会丢失原问题对应关系。
- 后端以单进程持有工作目录锁和 PostgreSQL 会话锁。不要为同一存储启动多个 Uvicorn 工作进程。相同恢复请求不会重复增加 `attempt`，但崩溃时正在执行的模型或工具调用可能重试。

## 代码边界与验证

| 模块 | 职责 |
| --- | --- |
| `app/mcp/server.py`、`auth.py`、`configure.py`、`check.py` | 注册、身份、凭据生成和只读连接检查 |
| `app/mcp/catalog_tools.py`、`tool_contracts.py` | 能力、目录和字段约束 |
| `app/mcp/task_entry.py`、`app/models/game_task.py` | 提交和受理查询，共用任务输入 |
| `app/services/workflow/task_intake.py`、`task_routing.py` | 建档、请求复用、恢复派发、理解需求和准备工程 |
| `app/mcp/project_tools.py`、`task_tools.py` | 项目、运行、单图、控制与产物 |
| `app/mcp/uploads.py`、`downloads.py`、`transport.py` | 单文件临时授权、上传和下载 |
| `app/services/workflow/engine.py`、`game_delivery.py` | 执行、检查点、版本和交付 |

在开发环境的 `backend/` 目录运行以下回归。真实模型、部署和数据库验证见[后端测试说明](README.md)。

```bash
conda activate base
python -m pytest -q tests/test_mcp_registration.py tests/test_mcp_uploads.py tests/test_mcp_downloads.py tests/test_mcp_project_import.py tests/test_task_query.py
```
