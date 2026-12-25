# 游戏研发 MCP 接入

**3.4.0** 继续提供 21 个工具。工程 ZIP 和参考资料可通过 `get_upload_info` 取得临时上传授权。已有工程的换皮加玩法、按版本接力、复用已审清单与验收范围都在 `start_standalone_task` 配置。用 `get_run` 查看版本进度和分段预算，用 `query_artifacts` 下载已交付版本。详见[调用示例与恢复方法](MCP_CLIENT_GUIDE.md#32-分版本开发和验收范围)。

> **新游戏链接**　用户要在链接指向的游戏上执行操作时，优先调用 `create_project`。传 `source_url` 和用户原话 `brief`，省略 `production_plan`。取包、试玩、改名、换皮和开发都先查来源。换皮时同时改游戏名与 Logo 属于同一工程任务。收到 `awaiting_source` 时说明缺件并等待，不改做 `start_image_job`。Yandex Games 按应用 ID 核对工程来源，具体操作见[新链接的处理顺序](MCP_CLIENT_GUIDE.md#新链接的处理顺序)。

> **H5 自动取包**　提交一条授权目录中的 H5 链接，团队库没有登记时，工厂会采集、检查动态关卡、尝试补件并断网复验。仅取包不启动制作。按原参数轮询 `acquiring_source`，原提交者可用同一 MCP 身份下载 `captured_package.download_url`。详见[使用范围和回执](PROJECT_IMPORT.md#一句话取包或执行链接改版)。

> **Poki 来源**　提交原始需求。MCP 会清理旧版来源说明，清理后只剩一条游戏链接时仅取包。指定完整计划时可以先取得工程并保存草稿。等待补源时通过 `source_check.mode` 和 `capture_attempted` 区分查库、仅核对身份和采集尝试。

> **按授权继续**　只读试玩保持原工程不变。明确改版时，可直接修改的工程按单项或四阶段执行，需要恢复的运行包取得同版可编辑工程后走四阶段。链接自动改版均关闭自动发布。也可用专用 ZIP 入口上传工程（最大 500 MB）。[工程导入与示例](PROJECT_IMPORT.md)

使用 FastMCP 4.1.4，通过 Streamable HTTP 将四阶段工作流开放给可信内部客户端。
MCP 与 REST 同进程运行，共用 `workflow.engine`、PostgreSQL 中的运行记录和 LangGraph 检查点，以及磁盘上的产物快照。
没有配置 `GAME_MCP_CONFIG` 时不挂载 MCP；已有工作台保持原有访问方式。

服务端、模型 SDK 及仓库自带的 MCP 连接和上传工具均直接连接目标，不使用 Mihomo 或系统出站代理，失败时不切换代理。MCP 握手使用 Bearer。本机工程 ZIP 和参考资料优先通过[单文件临时授权](#2-上传调用方本地文件)上传，无需在终端或浏览器重新填写长期令牌。

只需要一张图时用 `start_image_job`。已有项目 ID，单做策划、换皮、编码或测试时，用 `start_standalone_task` 把用户原话交给工厂，或在同一工具指定 `stage`。这些任务在工程副本上执行。手动推进正式工程用 `start_stage`，完整制作用 `start_pipeline`。将已准备的 Unity 资源写入指定验收项目时，使用 `apply_unity_web_replacements`。

同事接入请从可直接转发的 [MCP 1 分钟接入速查](MCP_MAC_CODEX.md#1-分钟接入速查) 开始，无需执行下文的服务器启动步骤。

**正式站与本地开发分开管理。** 本仓库下的 `data/mcp` 不会自动同步到隔离站点。为正式站增发身份，先核对[正式站的只读挂载和恢复步骤](../docs/正式站安全运行.md#隔离站点的-mcp-与模型网关)。不要在开发目录签发后直接交付，或启动第二个 API。
该文件保留历史名称，已包含 Codex、Claude Code、Cursor、VS Code 与自建 MCP 客户端示例。
本工程对外目标地址为 `https://pagent.ahagamecenter.com/mcp/`；下文的回环地址
仅用于服务器本机检查或同机代理转发。

## 3.4 上下文与分派

原有 21 个 MCP 工具的名称和输入结构保持一致。新版调整的是工厂内部 DeepAgents 每轮可见的工具和资料。已连接的客户端可以继续使用原来的请求。通过 `get_capabilities().workflow_features` 检查 `scoped_context`、`progressive_skills`、`context_estimates`。参见[组合需求、限制与诊断](MCP_CLIENT_GUIDE.md#同一工程上组合需求)。

仅新运行启用 `context_version=2`。旧运行恢复保留原工具和冻结资料，新运行按阶段、原包类型、附件、实际服务和验收范围绑定工具。长历史合并相同的成功读取，对超过预算的旧文件回执保留可重读的路径和节选。简化只作用于发送给模型的消息，检查点与验收原件保留。大批量 `inspect_assets` 默认摘要只显示部分路径，模型可点名 `paths` 获取完整细节。

维护人员可在开发环境的 `backend` 运行 `python -m scripts.measure_workflow_context`，使用同一知识库和 `o200k_base` 离线比较分派请求以及各场景的前两次模型输入。脚本使用临时目录和测试替身，不发起真实模型调用。首次使用前需准备好 tiktoken 词表。详见[测量方法与结果](CONTEXT_BENCHMARK.md)。

## 批量分析

工厂内部按任务选择只读解释器。客户端继续使用原来的 21 个 MCP 工具，直接在需求里描述素材清点、哈希去重、配置批改或报告汇总。查看[使用示例和事件含义](MCP_CLIENT_GUIDE.md#批量素材与配置分析)及[依赖、开关和写入范围](README.md#批量分析与原生工具)。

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
其他 Harness 填写 URL `http://127.0.0.1:8003/mcp/`，并通过它支持的密钥配置方式发送
`Authorization: Bearer <客户端令牌>`。环境变量是否自动展开取决于客户端，不能把
`${GAME_AGENT_MCP_TOKEN}` 当作所有客户端都支持的配置语法。

MCP 能连通不代表模型已就绪。实际执行依赖所选来源下的服务器 API Key 或 Codex 登录、
指定模型可用，以及项目工具环境；模型不可用时运行如实进入 `failed`，不切换身份。

客户端连接时只需管理员分配的 **MCP Bearer Token**，用于识别调用方和校验项目权限。
选择 `model_provider="api-key"` 时，工厂使用服务器 `backend/.env` 中的模型 API Key 调用模型。客户端无需配置个人模型密钥，也不要向用户索取或随工具参数发送模型 API Key。

MCP 和网页新项目默认使用服务器 API Key：`create_project` 省略模型参数等同于
`model_provider="api-key"`、`model_id="gpt-6.2-sol"`；选择其他模型时再显式传入参数。
`get_capabilities` 的 `model_runtime.models` 列出 API Key 来源的可选模型，包括 `gpt-6.2-sol` 和 `gpt-6.3-astra`。
选择 GPT 6.3 Astra 时仍传 `model_id="gpt-6.3-astra"`，由服务器映射到网关型号 `gpt-6.3-astra-20260820`。用该标识查询 `get_capabilities`，可在 `model_runtime.upstream_model` 核对实际映射。
`start_stage` 省略模型参数会继承项目设置，也可显式指定本次运行。
新项目只有显式选择 `model_provider="codex-login"` 才使用服务器 Codex 登录。
恢复旧运行默认沿用上次来源与模型，也可在 `resume_task` 中显式指定新的 `model_provider`、`model_id`。跨版本重试创建项目时，复用原 `request_id` 和已保存的模型选择。
`get_capabilities` 默认只检查 API 配置，不发计费推理、不修改项目设置。
生图使用服务器的图片 API Key。`model_runtime.capabilities.image_service` 返回图片网关、配置状态、默认型号和可选型号列表。图片型号用于美术工具，`model_id` 用于 DeepAgents 文本推理。

同一运行内，同轮互不依赖的 `generate_art_image` 最多两张并行请求图片服务。目标文件名必须不同。后图引用前图时会等待前图落盘，文件写入、加工和验收保持串行。工作流的美术阶段按图片内容合并重复的模型输入，保留原始快照。没有实质进展时，同图跨三轮重复读取会暂停对应读取工具一轮，随后可按需再核对。

换皮可直接提交「只换皮，保留玩法和动画，使用工厂的 HiModels 生图」。客户端按用户原话派工，让工厂选择图片型号。「优先用 `gpt-image-2.6-flare`」表示偏好，网关明确拒绝该型号时可尝试同一网关的其他型号。「只用 `gpt-image-2.6-flare`」或在全流程中指定 `production_plan.image_model` 才锁定型号。省略该字段代表自动选择。实际使用的型号和生成文件哈希记录在美术产物及运行事件中。

服务器配置与完整操作见 [API Key 全流程说明](../docs/agent-production/deepagents-api-workflow.md)。

## 单图与美术预览

**只要图片，不改工程**：调用 `start_image_job`，例如：

```json
{"request_id":"icon-001","prompt":"青绿色切面宝石图标，浅灰背景","size":"1024x1024","quality":"medium"}
```

将返回的 `id` 作为实际作业 ID，用 `get_image_job({"job_id":"example-job"})` 查询。只在 `completed` 时用原调用方的 Bearer 令牌访问 `download_url`；文件是 PNG，不会返回模型上下文或要求再生成一次。正在处理时按 `poll_after_seconds` 查询。同一次提交超时或断线，复用相同 `request_id` 和参数；不要每次轮询都换标识。服务重启不会自动重发未完成的图片请求。

新作业省略 `model` 时使用 `get_capabilities().model_runtime.capabilities.image_service.default_model`。在 `start_image_job` 和 `get_image_job` 回执的 `model` 字段核对作业型号。按原参数重试相同 `request_id` 时沿用原作业和原型号。客户端无需配置生图代理。

单图默认 `1024x1024`、`medium`，完整美术流程的质量设置保持不变。尺寸和质量枚举可从工具输入定义或 `get_capabilities().single_image` 查看。编辑参考图时先按[本地文件上传步骤](#2-上传调用方本地文件)上传参考图，再把本调用方的 1 至 4 个图片 `reference_path` 放入 `reference_paths`，不接受本机路径或远程 URL。有建项目权限的客户端无需先建项目。受项目白名单限制的客户端必须指定已授权的 `project_id`。即使两个客户端都能访问该项目，也不能读对方的单图作业。

**改游戏美术**可用独立任务或完整流程。在 `get_run` 的增量事件中看到 `image_generated` 后，可用 `query_artifacts` 取得带认证下载链接的图片预览。预览保存当时生成的图片，最终 ZIP 和阶段报告在相应阶段完成后交付。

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
客户端上传资料按客户端身份存储，创建项目时会校验引用权限。阶段确认、补充回答、
全流程启停和发布同样受项目白名单约束；没有通过 MCP 修改服务器密钥或发布 Skill 的接口。

## 工具与调用流程

服务版本 3.4.0 在原 `/mcp/` 地址提供 21 个工具。已有客户端用原地址和令牌重连后刷新 `tools/list`，调用 `query_catalog({"kind":"guide"})` 可读接入指南、旧接口映射和当前调用示例。支持 Resources 的客户端也可直接读取 `game://guide/client`。两处返回同一份 Markdown，`get_capabilities` 提供 `server_version` 和 `client_guide` 供客户端发现。原项目、运行 ID 和已有检查点可继续使用。脚本和定时任务中写死的旧调用需按指南更新。[旧调用迁移表](MCP_MAC_CODEX.md#已接入客户端怎样更新)

下文示例的 `example-project`、`example-run` 等标识请替换为真实回执中的值。

| 工具 | 用途与关键参数 |
| --- | --- |
| `get_capabilities` | 查询阶段、品类、框架、模型来源及当前令牌权限；可传 `model_provider`、`model_id` 检查选定来源 |
| `query_catalog` | `kind="guide"` 返回对象，`content` 为指南 Markdown。`templates`、`skills` 或 `references` 可搜索和分页。传 `kind="templates"` 和 `id` 返回完整模板，`query` 须省略或为空字符串。指南和模板详情忽略合法分页参数。 |
| `get_upload_info` | 用 `kind="project"` 传工程 ZIP，`kind="reference"` 传参考资料。加 `temporary_upload=true` 和文件信息签发单文件授权或查回执。 |
| `inspect_project_import` | 传 `upload_id` 检查上传工程的根目录、引擎和可编辑范围。有多个候选时再传 `project_root`。 |
| `preview_skill_selection` | 按项目、阶段、任务及人工增减只读预览 Skill 和能力限制。独立任务传 `execution_mode="standalone"`，默认预览正式阶段。 |
| `list_projects` / `get_project` | 查询授权项目；项目详情包含 `production_plan` 摘要、`pipeline` 与 `publication` |
| `create_project` | 传 `name`、`request_id` 和原始 `brief`。操作新游戏链接时传 `source_url`，省略 `production_plan`。创作参考链接只写入 `brief`。按返回的 `standalone_run.id` 或 `pipeline.run_id` 查进度。`acquiring_source` 同参重查，`awaiting_source` 按提示补件，`needs_source_selection` 需澄清来源或用途。 |
| `start_pipeline` | 传 `project_id`、`request_id` 启动已确认的计划。恢复工程可传 `validation_mode` 和 `motion_review`，明确返修时传 `revision_brief`。 |
| `get_run` | 用 `run_id` 查询状态和待答问题，独立任务完成后在 `delivery` 返回可直接下载的文件。可传 `after_event`、`event_limit` 读事件，`question_offset`、`question_limit` 读问题。传 `include_details=true` 读 Skill 和导入基线证据。 |
| `answer_questions` | 用 `run_id`、`answers`、`request_id` 回答当前问题并恢复同一运行 |
| `cancel_task` / `resume_task` | 将查询响应的 `control_target` 作为 `target`，附上 `request_id`。恢复可选 `model_id` 和 `model_provider`，在原运行切换模型。 |
| `start_image_job` / `get_image_job` | 独立生成或编辑一张图片；提交后按作业 ID 查询并认证下载，不启动工程阶段 |
| `query_artifacts` | 用 `run_id` 分页列出产物和美术预览。再传 `artifact_id` 读取单项，文本可分段，文件有认证下载链接。 |
| `start_standalone_task` | 在副本执行独立任务。省略 `stage` 时根据用户原话选阶段和 Skill，指定 `stage` 时直接启动，可调整 Skill。 |
| `start_stage` | 按正式阶段顺序手动执行，必填 `project_id`、`stage`、`request_id`。重跑上游会使下游确认失效。 |
| `confirm_stage` | 验收 `get_run.requires_confirmation=true` 的手动正式阶段，要求 `project_id`、`stage`、`run_id`、`request_id`，可传 `note`。 |
| `publish_project` | 发布已确认的可运行构建；要求 `project_id`、`slug`、`request_id` |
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
只修改用户指定的范围。编码任务默认只交付可运行构建，包括续做旧工单和旧客户端传入 `verification=full` 的情况。模板里的额外测试、报告或逐项证据不作为交付条件。用户明确要求测试时另开 `test`。

输入的用途不同：

| 输入 | 内容与取得方式 |
| --- | --- |
| `references` | 参考游戏、图片、说明或素材包的服务器引用路径，由 `query_catalog({"kind":"references"})` 或上传结果返回 |
| `knowledge_paths` | 服务器公开知识库中的有效路径；可保留模板提供的值，不能传 Mac 绝对路径 |
| `production_plan.stages.<阶段>.skill_paths` | `query_catalog({"kind":"skills"})` 返回的服务器 Skill 路径。`auto` 模式为补充，`manual` 模式只采用显式列表。 |
| `model_provider` / `model_id` | 本任务模型来源与模型 ID，与 MCP 令牌分开管理 |

新建项目默认用服务器 API Key 调用 `gpt-6.2-sol`，也可显式传入
`"model_provider":"api-key","model_id":"gpt-6.2-sol"`。不要把 API Key 放进 MCP
参数、需求文本或上传资料；服务器自行读取 Key。实际运行可通过 `get_run.model_provider`
和 `get_run.model_id` 核对。恢复时省略模型参数会沿用上一轮，显式指定才能更改。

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

3. 核对回执 `bytes`、`sha256`。工程 ZIP 用 `kind:"project"`，取 `upload_id` 做[工程检查与导入](PROJECT_IMPORT.md#直接上传-zip)。参考资料用 `kind:"reference"`，取 `reference_path` 加入 `create_project.references` 等字段。仅上传不会创建项目或启动模型。
4. 终端 TLS 重置时，直接由客户端在本机浏览器打开本次授权的 `browser_upload_url`，选择同一文件并上传。仅正式站提供该交接页。浏览器完成后、连接中断、授权过期或服务重启时，用同一身份和原参数重新查询。已有回执便结束，未命中才使用新授权重试。

临时授权绑定客户端、文件用途、文件名、请求标识、字节数与内容摘要。签发后 15 分钟内开始传输，成功后立即失效。服务进程仅缓存授权摘要和绑定信息，支持最多 4096 份。禁止记录授权头、完整响应或带授权的浏览器链接，也不要将这些内容放入聊天、命令行参数、环境变量或工单。详见[跨平台上传脚本与示例](MCP_MAC_CODEX.md#上传本机参考文件)。

旧客户端可继续仅用 `kind` 查询规则，再携带相同 Bearer 上传。仅传 `kind:"project"` 和 `sha256` 可在同一身份下按内容查找工程回执。工程 ZIP 最多 500 MB，参考文件最多 64 MiB，其中 UTF-8 文本最多 2 MiB，图片最多 10 MiB。两类分别累计，每个客户端各 10 GiB。返回的 `max_client_bytes` 为该类额度。引用文件不会自动变成 Skill，上传 ZIP 也不会执行其中的程序。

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
`auto_publish:true` 在完成已授权流程后发布网页构建；`publish_slug` 留空会用独立项目 ID，
也可指定 3–64 位小写字母、数字、连字符构成的独立路径名，首尾不能是连字符。

显式传 `production_plan` 时，`create_project` 保存草稿。将返回的 `id` 用作 `project_id` 启动计划。省略计划且链接改版已自动启动时，直接查询进度。

```json
{
  "project_id": "example-project",
  "request_id": "start-project-001"
}
```

以上是 `start_pipeline` 的参数。启动后按 `get_project.pipeline.current_stage` 和
`pipeline.run_id` 定位当前阶段运行，再调用 `get_run`。启动瞬间 `run_id` 可能尚未写入，
稍后重新读取项目即可；不要因为暂时没有 `run_id` 再次创建或手动启动阶段。

### 恢复工程的验收与返修

Unity WebGL 可查 `get_capabilities().import_runtime.unity_recovery`。常规链接由工厂自动判断。明确使用开发者上传的 WebGL 构建恢复 Poki 项目时，可在 `create_project` 中附加 `unity_upload=true`，保留原始需求和 `source_url`，省略 `production_plan`。收到 `awaiting_source` 后沿用 `source_upload` 的标识上传，并用原建项参数重试。改版通过四阶段后，用最后一阶段的 `get_run.delivery.play_url` 登录预览，用 `delivery.items` 下载。详见 [Unity WebGL 上传恢复](PROJECT_IMPORT.md#unity-webgl-上传恢复)。

Defold 可查 `get_capabilities().import_runtime.defold_recovery`。该分支的恢复工程和返修只要求可运行构建。在已交付或独立验收明确退回的恢复工程上，按用户授权调用 `start_pipeline`。

```json
{
  "project_id": "<已完成恢复项目的 ID>",
  "request_id": "revision-001",
  "revision_brief": "修复首次教学手势指错目标的问题，保留其余表现。"
}
```

返修沿用原工作区、模型和已确认的原型、美术，只跑开发与归档交付，关闭自动发布。相同请求重试复用原参数和请求 ID。失败后用 `resume_task` 继续。上次成功交付的运行 ID 在 `get_project.previous_delivery`。

旧客户端的 `validation_mode`、`motion_review` 和 `motion_samples` 参数继续兼容。开发与自动交付不要求额外测试或动效对照。已保存的历史报告可继续读取。

从 `get_project.stages` 取 `test` 阶段的 `run_id`，调用 `query_artifacts` 领取交付包。两个 ZIP 的用途见[恢复工程的交付说明](PROJECT_IMPORT.md#恢复工程的基线与交付)。


### 4. 轮询与 human-in-the-loop

运行中可直接向同事转述 `get_run.activity`。例如 `phase=model_inference` 表示正在等待模型调用返回，`phase=validation` 时可结合 `command` 显示正在执行的验证。`started_at`、`elapsed_seconds` 和 `last_activity_at` 分别表示这项操作的开始时间、耗时和最近一次活动时间。失败时可读取 `error_kind`，结合事件中的 `call_id` 定位模型调用。执行中 `progress` 可以为 `null`，完成以 `status` 为准。恢复任务时按新的 `attempt` 追踪。

独立任务和全流程共用历史读图压缩。视觉模型当前请求含有大量工程图片时，工厂可保留原图、生成历史缩略图或引用经哈希核对的文件。各轮的 `visual_context_compacted` 记录压缩前后的图片编码字节。API 的 `model_started` 可读 `inline_image_count`、`inline_image_base64_bytes`。这些指标只计算内联图片。失败时若有实际记录，可用 `http_status`、`upstream_request_id` 和 `error_cause_types` 排查上游连接。

模型已经看过图，接下来只列目录、写代码或执行其他文本工具时，工厂会缩减后续请求里的大图。若一次已压缩的图片请求仍遇到连接故障，使用原目标调用 `resume_task` 时，工厂可在同一失败图步改用原分辨率的高画质 WebP 副本。`retry_graph_step` 和 `full_resolution_preview_images` 标明这项处理实际发生的图步与张数。模型需要核对精细像素时可单独重读原文件，交付包使用工作区中的素材。

同一运行、同一模型在两个不同图步用这种方式成功恢复后，工厂会主动缩减后续并行工具调用中的大图。事件中 `reduced_batch_uploads=1` 表示该批实际采用过原分辨率 WebP 传输副本。需要逐像素核对时可单独调用一次 `read_file`。这项优化自动生效，MCP 调用参数保持原样。

导入工程在编码收尾时补做缺失或过期的构建。静态网页直接暂存入口和资源。用户单独启动的测试和只读试玩仍按所选方式执行。历史工程包若有经核验的私有框架文件，取同一次运行的最新 `query_artifacts` 清单。净化包带有新 ID、新哈希、`replaces_artifact_id` 和 `replaces_sha256`，原链接已经撤回。用户自己的同名资源按文件内容识别和保留。

`get_run({"run_id":"example-run"})` 默认返回状态、当前轮次和第一页待答问题。实时跟进时可按 `poll_after_seconds` 建议的间隔查询。要从头读取执行记录，首次传 `after_event=0`，之后用 `next_event_cursor` 作为下次的 `after_event`。遇到 `has_more_events=true` 立即翻页。`event_cursor` 表示这次查询时的最新事件序号，直接用它续读会跳过尚未读完的页。需要核对 Skill 或导入证据时再传 `include_details=true`。

用户要求“每 15 分钟检查产出”时，由调用方设置定时任务。全流程每次读 `get_project`，跟踪各阶段的 `stages[].run_id`，这样一个周期内已经结束的阶段也能查到。为每个运行分别保存已读的 `next_event_cursor`，新运行从 0 开始。每轮从第一页用 `query_artifacts` 检查产物，按运行 ID、产物 ID 和 `sha256` 识别新增或更新的文件。最后一次也取完事件和产物，再按运行或流水线终态结束轮询。轮询只读，无需重发启动请求。

| 状态 | 外部 Agent 的处理 |
| --- | --- |
| `queued` / `running` | 后台执行中，保存标识并继续轮询 |
| `awaiting_input` | 任何模式都要读取真实待答问题，按用户已给的信息回答或请用户补充，再用 `answer_questions` 提交。 |
| `awaiting_confirmation` | 只有 `requires_confirmation=true` 的手动正式阶段需要人工验收并调用 `confirm_stage`。`start_pipeline` 启动后各阶段自动衔接，按 `poll_after_seconds` 回查 `get_project` 即可。 |
| `completed` | 当前运行已完成。全流程是否结束以项目的 `pipeline.status` 为准。 |
| `failed` / `interrupted` / `cancelled` | 核对错误及当前归属，处理阻塞后按 `control_target` 调用 `resume_task`。 |

待答问题位于 `get_run.interrupts`，每项有 `id` 和 `value`，其中包含 `kind`、`question`、`context`、`options`。默认每页 20 项。若 `has_more_interrupts=true`，用同一工具传 `question_offset=next_question_offset`，读取全部待答 ID。问题和事件分别分页，`question_limit` 与 `event_limit` 都可填 1 至 50。

用问题的原始 `id` 作为 `answers` 的键，用用户回答或其已明确授权的答案作为字符串值：

```json
{
  "run_id": "example-run",
  "request_id": "answers-project-001",
  "answers": {
    "example-question-1": "保留原棋盘和棋子造型，仅替换指定贴图，保留移动和掷骰子动画。",
    "example-question-2": "手机与电脑都支持，单人对战三名电脑玩家。"
  }
}
```

以上调用 `answer_questions`。必须一次覆盖当前全部待答 ID，不多传、不少传；
每个答案非空且不超过 12000 字。没有第二个问题时不要携带第二项。若网页已回答，
先刷新状态，不要再次用旧 ID 提交新的回答。网络不确定时用原 `request_id` 和完整答案重试。

服务端将答案写入原 DeepAgents 检查点，通过 `Command(resume=...)` 继续同一个运行；
完整流程随后自动衔接下一阶段。
浏览器和 MCP 使用同一份待答状态。`get_capabilities` 返回 `requires_human_confirmation=false`，表示平台没有全局的逐阶段人工验收要求。各模式的验收规则见同一响应的 `stage_confirmation`。独立任务执行成功后直接读取产物。

### 5. 交付、发布、取消与恢复

已导入的静态 H5 根工程支持包体优化。通过 `get_capabilities.workflow_features.static_h5_package_optimization` 判断。独立减包调用 `start_standalone_task`，阶段选 `code`，需求中明确保留原件、精简运行包和验证范围。四阶段任务通过 `start_pipeline` 启动，无发布需求时在制作计划中设置 `auto_publish=false`。内部工具由 Game Agent 按阶段选用。

在已完成的独立任务或全流程的自动交付运行中读取 `get_run.delivery.items`，也可以使用 `query_artifacts`。优先取 `releases/game-h5.zip` 试玩，继续编辑用 `releases/modified-project.zip`。通过 `releases/delivery.json` 核对 SHA-256，查看 `releases/package-report.json` 了解压缩效果、排除文件和增长提醒。`delivery.verification` 为 `art-preview` 时只表示独立美术预览。详见[静态包体优化说明](PROJECT_IMPORT.md#静态-h5-包体优化)。

全流程 `pipeline.status:completed` 后检查 `get_project.publication`。
`auto_publish:true` 时使用实际返回的 `publication.url` 作为试玩地址；若返回相对路径，
用 `https://pagent.ahagamecenter.com` 补全，并从用户设备验证打开。
发布位置是本服务的 `/games/<slug>/index.html`，不是应用商店、代码仓库或其他平台。
`auto_publish:false` 的流程完成后可在用户授权发布时调用：

```json
{
  "project_id": "example-project",
  "slug": "my-game-demo",
  "request_id": "publish-project-001"
}
```

以上为 `publish_project` 参数。发布仍核对权限、阶段确认、最终源码、资源和构建，不能覆盖其他项目占用的路径。

已完成的独立任务可直接下载。调用 `get_run({"run_id":"example-run"})`，响应的 `delivery` 含 `method:"GET"`、`items` 和 `has_more`。按 `items[].authentication` 的要求，使用本次 MCP 连接的 Bearer 直接 GET 所选项的 `download_url`，保存后核对 `size` 和 `sha256`。这个步骤只需运行 ID。若客户端丢失了启动回执，使用原参数及原 `request_id` 重试 `start_standalone_task`，已完成的同一运行也会返回 `delivery`。

清单最多列 8 项，优先主工程 ZIP、其他交付 ZIP、阶段报告或美术清单，随后是常规文件。`delivery.has_more=true` 表示还有其他归档。获取**完整目录**及运行中的预览时，从第一页调用 `query_artifacts({"run_id":"example-run","offset":0,"limit":20})`。列表有 `has_more=true` 时按 `next_offset` 翻页，每页 1 至 50 项。指定单个产物时调用 `query_artifacts({"run_id":"example-run","artifact_id":"example-artifact"})`。文本使用 `text_offset`、`text_limit` 按字符读取，默认 8000 字，最多 16000 字。有 `has_more_text=true` 时用 `next_text_offset` 取下一段。用原 Bearer 访问文件的 `download_url`，按 `sha256` 核对下载字节。

用户要求停止或恢复时，对整个计划读 `get_project`，对当前运行读 `get_run`。使用最新响应**顶层**的 `control_target`。其值为 `null` 表示当前对象无可操作目标。`kind=run` 只影响该轮独立或手动运行。`kind=pipeline` 影响整条计划，从阶段取得的目标还绑定当时的 `run_id` 和 `run_attempt`。只获授权停止某个阶段、实际目标却是整条计划时，向用户确认范围再操作。首次受理返回 `replayed=false`。原请求重试命中收据时返回 `replayed=true`，`affected_target` 是原目标，任务状态与 `control_target` 反映当前进展。

将完整目标放入 `cancel_task` 或 `resume_task` 的 `target` 并生成 `request_id`。例如下例是目标为独立运行第 2 轮时的取消参数，实际调用必须使用查询返回的对象。

```json
{"target":{"kind":"run","run_id":"example-run","attempt":2},"request_id":"cancel-art-002"}
```

要让服务器 API Key 的 GPT 接手 Claude 已产出素材的某次运行，先用该次运行的 ID 查 `get_run`，再将最新目标原样传给 `resume_task`。例如：

```json
{"target":{"kind":"run","run_id":"example-run","attempt":3},"request_id":"resume-art-gpt-003","model_provider":"api-key","model_id":"gpt-6.2-sol"}
```

省略的模型字段沿用该运行上次的值。恢复后会使用同一检查点、工程副本和已归档产物。选择运行 ID 时，以所需素材所属的运行为准。流水线只对当前要恢复的阶段应用选择；后续新阶段继续继承项目模型。恢复后可用 `get_run` 核对轮次和实际模型，用 `query_artifacts` 查看原有产物。重试同一次恢复请求时保留原模型参数。

若网络超时，重试须保留同一目标和标识。若目标已过期且原操作未被受理，重新查询并核实意图。恢复增加执行轮次；之后用户再要求停止时，用最新目标和新的请求标识。等待回答时用 `answer_questions` 继续原检查点。关闭客户端或外层 Multica 任务时，工厂后台任务仍会执行。

### 用一句话执行独立任务

对已接入的 Agent 说“这个项目只换皮，保留原玩法和动画”即可。客户端从对话或 `list_projects` 找到目标项目，自行生成 `request_id`，调用 `start_standalone_task`。有多个同名候选时先请用户选项目。可用阶段及示例见 `get_capabilities().standalone_tasks.stages`。

```json
{"project_id":"example-project","request_id":"skin-01","prompt":"这个项目只换皮，保留原玩法和动画。"}
```

| 同事的需求 | 独立阶段 |
| --- | --- |
| 给前三关出一份难度与奖励设计稿 | 原型定义 `prototype` |
| 把作物贴图换成甘蔗，沿用原动画 | 美术资源 `art` |
| 在结算页加一个领取双倍金币的按钮，接入激励广告 | 代码与集成 `code` |
| 验证换皮后的动画是否掉帧，给我复现报告 | 测试验收 `test` |

分派与执行共用项目模型设置，可按次覆盖 `model_provider`、`model_id`。服务端从已安装技能中选择并冻结本次使用的版本。客户端按回执处理后续动作。

已导入的静态工程只需浏览器报告时，直接说“只读试玩原包”。工厂会识别为独立测试。调用方已知阶段时，也可直接向 `start_standalone_task` 提交下例，跳过模型分派。平台浏览器可加载多个入口，原包缺少项目测试脚本时也可出具运行证据。

```json
{"project_id":"example-project","request_id":"inspect-original-01","stage":"test","runtime_only":true,"prompt":"只读试玩原包，检查外层和内层页面，交付桌面与手机运行报告。"}
```

对已导入的 Unity WebGL 项目，可以直接说“把原包里的美术资产拆出来，给我素材 ZIP，并说明怎么在 Three.js 中复用”。客户端用 `start_standalone_task` 原样提交。工厂在独立的 `prototype` 阶段调用 `export_unity_web_assets`，从完成回执的 `delivery.items` 领取 `unity-assets-*.zip` 和阶段报告，完整清单可查 `query_artifacts`。ZIP 中的 PNG、静态 OBJ 可分别通过 TextureLoader 和 OBJLoader 加载。材质、蒙皮、动画等原生 JSON 用于适配，逐项结果、未导出原因和资源标识均在 `manifest.json`。服务是否已安装解析器可查 `get_capabilities().import_runtime.unity_asset_export.available`。

| 回执 | 客户端动作 |
| --- | --- |
| `status=routing` | 按 `poll_after_seconds` 等待，用原请求标识和相同参数再次调用本工具 |
| `started=true` | 自然语言和显式阶段都返回 `id`、`stage`、`execution_mode="standalone"` 和 `skill_paths`。用 `id` 作为 `run_id` 查询 `get_run`。自然语言分派另外提供 `routing_reason`。 |
| `status=needs_clarification` | 将 `message` 中的问题转给用户。把用户补充与原需求合并，用新标识提交 |
| `status=requires_pipeline` | 核对用户要求的交付，完整制作用正式流程，已验收项目可按需发布 |
| `status=routing_failed` | 将失败原因告知用户，修正后用新标识重新分派。原标识可查回本次结果 |

独立任务在当前工程副本上工作，可在原项目旧验收未通过时开始。运行中遇到 `awaiting_input` 用 `answer_questions` 回答，`completed` 后从 `get_run.delivery.items` 下载实际交付件。发现该入口可查 `get_capabilities().standalone_tasks.delivery`（`tool=get_run`，`field=delivery`）。导入工程的独立美术、代码和常规测试还会交付改后工程 ZIP。只读试玩交付报告。合入原工程和正式发布需单独操作。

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

### 指定阶段、Skill 和执行范围

已知要在副本做哪一项时，给 `start_standalone_task` 指定 `stage`。设为 `art` 可直接换皮，设为 `code` 可直接开发功能。四个可选值是 `prototype`、`art`、`code`、`test`。指定阶段后可传 `skill_mode`、`skill_paths`、`excluded_skill_paths`。省略阶段时传用户原话，由工厂决定阶段、Skill 与是否只读试玩。对已受理任务重试时保持原参数与请求标识，改变分派方式或任务内容须换新的 `request_id`。

用户要求手动推进正式工作区时，调用 `start_stage`，按上述阶段顺序执行。仅当 `get_run.requires_confirmation=true` 时，核对产物并调用 `confirm_stage`，再启动下一阶段。
`confirm_stage` 必须指向当前待验收的手动正式阶段 `run_id`，
代表根据用户已有授权对这一份产物确认，不能替代测试证据。
重跑上游会使下游确认失效。

两个入口省略模型参数时均继承项目设置，显式 `model_provider`、`model_id` 只选择本次运行。
`skill_mode:auto` 下 `skill_paths` 是补充，`excluded_skill_paths` 是排除项；
`manual` 只采用显式列表，空列表保持为空。

两种模式都在启动时冻结 Skill 入口、配套文本和版本。`get_run({"run_id":"example-run","include_details":true})` 返回 `skill_selection`、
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
- 后端以单进程持有工作目录锁和 PostgreSQL 会话锁。提交回执可以防止重复提交，但模型工具在崩溃恢复时仍可能重复执行。不要设置多个 Uvicorn worker，
  或让多个后端实例共享同一数据／工作区目录。

## 代码边界与验证

| 模块 | 职责 |
| --- | --- |
| `app/mcp/auth.py` | 配置校验、令牌验证和客户端身份 |
| `app/mcp/server.py` | 装配认证器、控制锁、任务表和共享资源，按固定顺序注册 |
| `app/mcp/tool_contracts.py` | 工具字段约束、权限标记和业务错误转换 |
| `app/mcp/catalog_tools.py` | 资源声明、能力与目录发现 |
| `app/mcp/project_tools.py`、`task_tools.py` | 项目、全流程、独立运行、单图和产物操作 |
| `app/mcp/uploads.py` | 签发、核验和回收单文件上传授权，按调用身份找回执 |
| `app/mcp/transport.py` | 工程和参考资料上传、图片与产物下载，复用应用的身份校验器 |
| `app/mcp/configure.py` / `check.py` | 凭据生成与真实 HTTP 只读检查 |
| `app/services/workflow/remote.py` | 项目授权、有限结果视图与文本分页，不依赖 MCP |
| `app/services/workflow/submissions.py` | 请求指纹和持久记录查重，不执行任务 |
| `app/services/workflow/task_controls.py` / `remote_actions.py` | 按运行或流水线的当前轮次启停，共用持久收据处理重试、手动确认与发布 |
| `app/services/workflow/reference_inputs.py` | 公共参考索引、客户端上传与引用校验 |
| `app/services/workflow/pipeline.py` | 四阶段调度、HITL 答复与原检查点恢复 |
| `app/services/workflow/engine.py` | 唯一执行器及任务状态；REST／MCP 共用提交去重 |
| `app/main.py` | 合并 MCP 生命周期与原有初始化、任务清理 |

```bash
conda activate base
python app/direct_network.py python -m pip install -r requirements-test.txt
python -m unittest tests.test_mcp tests.test_mcp_pipeline tests.test_mcp_human_input \
  tests.test_reference_inputs tests.test_workflow_pipeline tests.test_workflow tests.test_workflow_tools \
  tests.test_production_library tests.test_skill_library -q
```

测试使用临时目录和真实 MCP HTTP 协议，覆盖 TCP 连接、身份与项目授权、提交重试、
模板与结构化计划、上传隔离与重试、HITL 分页与答复、全流程取消恢复、手动确认与发布门禁，
以及断线重连、分页、快照篡改和文件下载。闭环测试实际执行 DeepAgents 建图、
文件工具、离线检查点与归档。模型答复使用固定数据，无需付费推理。PostgreSQL 集成测试需另行指定[隔离测试库](README.md#postgresql-存储)。
这些测试不等于某个实际 Harness／Multica 部署环境已经通过验收。

实现参考：[FastMCP FastAPI 集成](https://gofastmcp.com/integrations/fastapi)、
[令牌验证](https://gofastmcp.com/servers/auth/token-verification)、
[工具定义](https://gofastmcp.com/servers/tools)。
