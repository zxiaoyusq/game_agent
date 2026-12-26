# Game Agent Backend

游戏 AI Agent 系统后端使用 FastAPI。开发环境为 Python 3.13，正式站容器为 Python 3.14。

## 启动

网页通过 `POST /api/workflow/tasks` 提交自然语言需求，MCP 使用 `submit_task`。两者共用 [GameTask](app/models/game_task.py) 和 [任务受理逻辑](app/services/workflow/task_intake.py)。已受理的任务由后端执行，关闭页面不会取消任务。查看[网页操作说明](../README.md#网页操作)或下文的[提交示例](#统一任务与交付)。

```bash
# 切换到 conda base 环境（Python 3.13）
conda activate base

# 安装依赖（首次）
cd backend
python app/direct_network.py python -m pip install -r requirements.txt

# 确认服务环境或 backend/.env 已配置 GAME_DATABASE_URL
# 启动开发服务器（默认 8003 端口）
uvicorn app.main:app --reload --port 8003
```

同一个工作流数据目录同一时间只支持一个后端进程。Linux 服务在启动恢复前取得目录独占锁，直到 Web、MCP 和后台任务清理结束才释放。第二个实例即使换端口也会在恢复前退出；服务异常退出后由内核释放锁，无须删除文件。请保持 ASGI lifespan 启用，并使用单 worker。首次从尚无此锁的旧版本升级时，应先停止旧实例，再启动新版本。运行需要完整应用生命周期的测试或离线验收时，请使用隔离的工程副本和临时数据目录。

正式后端必须配置 `GAME_DATABASE_URL`。环境变量优先于 `backend/.env`。缺失或空白配置会在创建工作流目录、导入知识和恢复任务前终止启动。启动时先取得目录锁和 PostgreSQL 会话锁，再初始化业务表、连接检查点并恢复任务。关停时先结束后台工作和 MCP 生命周期，再关闭业务连接池，最后释放会话锁和目录锁。应用组装和模块导入不初始化数据库。

启动时申请数据库会话锁，并在 `game_workflow.workflow_owner` 登记本次实例标识。新建此表需要工作流 schema 的建表权限。服务每 2 秒检查持锁连接，工作流和文档写事务还会核对实例标识。检测到失效后，服务停止派发和运行中的工作流，HTTP 与 MCP 请求返回 503。检查数据库连通性并确认仅有一个实例后重启服务，再核对待恢复的运行。网络故障的发现时间还受 TCP 超时影响。

已使用 PostgreSQL 的实例保留原库和数据目录即可，无须执行导入或重建表。首次部署与历史数据导入见 [PostgreSQL 存储](#postgresql-存储)。

启动后访问：
- `http://localhost:8003/` — 根路径，返回服务信息
- `http://localhost:8003/api/health` — 健康检查
- `http://localhost:8003/docs` — Swagger 自动文档

### 工作流依赖

开发环境安装 [requirements.txt](requirements.txt)。Linux x86_64 发布环境使用[带 SHA-256 的完整锁文件](requirements-linux.lock)，覆盖 CPython 3.13 和 3.14。请在干净的发布环境中执行以下命令。

```bash
python -m pip install --only-binary=:all: --require-hashes -r requirements-linux.lock
python -m pip check
```

LangChain、LangGraph、DeepAgents 与模型适配包一起验证。升级时先用临时 PostgreSQL 跑检查点恢复、文件权限和网关协议测试。新版增量消息线程不支持直接交还旧框架，详见[升级验证记录](../docs/agent-production/framework-upgrade-20261215.md)。

正式站设置 `GAME_WEB_RUNNER_SOCKET=/service/.builder/runner.sock` 后，游戏任务经本机套接字在离线沙箱中执行 Node、npm 和浏览器检查。连接失败会终止该次命令。部署、启动与发布验证见[正式站安全运行](../docs/正式站安全运行.md#隔离构建发布与开机恢复)。

### 按需委派

所有游戏任务均向主 Agent 提供 `task`。主 Agent 自行决定是否委派给 `general-purpose`，同一轮可并行委派互不依赖的工作。同一运行最多同时执行 4 个子任务，多出的等待空位。没有固定拆分、审批或额外验收步骤。

子 Agent 有独立的对话、摘要和大工具回执，沿用本次任务的工程副本、模型、工具授权与执行预算。主图和子图共用文件锁、图片目标去重及两路生图并发额度。子图不能继续委派、请求用户输入、保存 Skill、提交版本或签收恢复结果。主 Agent 负责协调文件范围、汇总和交付。

SDK 的自动通用子 Agent 保持关闭，工作流显式注册携带上述中间件的同名子 Agent。子图事件带 `subagent_id`，在日志中按子图区分工具调用编号。文件回执仍须与真实请求、成功响应及交付文件哈希对应，委派摘要不作为凭证。

### 批量分析与原生工具

当前依赖锁使用 `langchain-quickjs==0.4.2` 的 [CodeInterpreterMiddleware](https://docs.langchain.com/oss/python/deepagents/interpreters)。该接口处于 Beta，更新时须同时验证 Python 3.13 和 3.14、工具约束和 PostgreSQL 恢复。保持当前 DeepAgents 和 LangGraph 版本。默认按任务启用，设置 `GAME_CODE_INTERPRETER=off` 并重载服务可对新任务关闭。未安装运行库时保留原流程。

原型拆解、导入基线、批量资源映射、游戏配置和测试报告等场景按任务选择。选择依据与允许读取的 ZIP 在创建运行时冻结，旧运行恢复时不加入新工具。每次 `eval` 使用独立 JS 上下文，限制为 64 MiB、15 秒虚拟机执行时间、32 次只读调用和 8000 字符的结果。排队和宿主读取合计在 30 秒后发起取消，已开始的文件读取会在释放锁前完成。最多同时执行两个解释器。

- 已启用解释器的运行中，主 Agent 和子 Agent 均可使用原生 `eval`。JavaScript 内禁用文件系统和子任务桥接。只读桥接取本阶段已注册工具与白名单的交集。只允许 `inspect_assets` 点选素材、`get_project_changes`、明确引用的 ZIP 的目录和文本读取，以及下面两项清单工具。每次内部读取都与外层调用 ID 关联。普通脚本、Skill 读取、人工中断、生成、构建和浏览器验收继续走原工具及其凭据。
- `batch_inspect_assets` 按内容哈希统计重复素材，`compare_asset_manifests` 比较导入清单或当前运行的初始快照。默认只返回汇总，设 `limit` 为 1 至 100 查看明细，按 `next_offset` 翻页。单次最多检查 5 万个目录条目、500 MB 素材，超限时分目录执行。
- 写入工具仅供已授权的导入工程阶段直接调用，解释器无法调用它们。已有单图替换权限时，`apply_asset_mapping` 每批可处理 1 到 16 张普通贴图，替换前后合计不超过 32 MiB。编码阶段的 `batch_update_game_config` 每次仅更新一份已存在的关卡、战斗或经济数据 JSON 中的 1 到 64 个数字或布尔值。原包只读、链接恢复和增量验收不开放这两项写入。
- 全批预检原始哈希和保护路径，私有备份写在 `inputs/<run_id>/batch-backups/`，每批按 `<batch_id>.json` 保存目标路径及前后哈希。可捕获的写入失败会逆序回滚。进程强杀或断电后，应按清单核对现有文件与备份，保留并发修改，不能假定整批已经自动还原。

验证时运行 `python -m pytest tests/test_interpreter.py tests/test_batch_reads.py tests/test_batch_writes.py`。检查点用例需要独立的 `GAME_TEST_POSTGRES_URL`。通过 MCP 查看选用情况和实际调用见[客户端指南](MCP_CLIENT_GUIDE.md#批量素材与配置分析)。

## 远程 MCP 接入

FastMCP 与网页共用任务受理、运行状态、取消恢复和产物校验。客户端首次连接和升级后应重新发现工具。
按 [MCP 接入说明](MCP.md) 生成客户端凭据，并设置 `GAME_MCP_CONFIG` 后启用 `/mcp/`。
默认不开启。MCP 使用独立 Bearer 凭据，H5 链接预检和任务查询可用同一凭据或网站会话。其他受保护的网站接口和 API 文档使用登录会话。
为 `submit_task` 的每个新需求分配唯一的 `request_id`。同一身份以相同参数重试时返回原回执，改变需求或模型等参数需使用新的编号。

MCP 客户端可用 `get_upload_info` 的 `temporary_upload:true` 为工程 ZIP 或参考资料申请单文件授权。客户端按文件校验回执，终端无法直传时可在本机浏览器接续，无需再次填写长期令牌。详见[上传步骤与断线处理](MCP_CLIENT_GUIDE.md#发送本机文件)。

模型网关独立配置。设置 `LLM_API_KEY_FILE` 后只读取指定文件中的单行密钥值，文件缺失或为空时模型显示未配置，MCP 仍可查询历史任务。未指定文件时可用 `LLM_API_KEY`。更换密钥后重启工作流 API，详见[正式站安全运行](../docs/正式站安全运行.md)。

## 目录结构

```
backend/
├── app/
│   ├── main.py              FastAPI 入口
│   ├── config.py            配置（路径、CORS、API key）
│   ├── api/routes/          各模块 HTTP 路由
│   ├── models/              Pydantic schemas
│   ├── services/            业务逻辑
│   └── providers/           外部服务适配（LLM 等）
├── data/                    运行时本地状态（gitignore）
└── tests/
```

## 路由约定

所有业务路由都挂在 `/api` 前缀下：

- `/api/health`                 健康检查
- `/api/auth/*`                 登录、会话检查与退出
- `/api/workflow/*`             项目、游戏任务、模型配置、模板与 Skill
- `/api/tasks/{task_id}`        按 ID 查询网页和 MCP 任务，仅提供 REST 接口
- `/api/workflow/reference-games/*` 公司游戏参考
- `/api/knowledge/*`            知识库
- `/api/produced-games/*`       产出游戏目录、试玩与删除
- `/api/game-reports`          数据看板；`/games` 录入游戏 ID，`/refresh` 重查日报

[工作流路由](app/api/routes/workflow/__init__.py)按目录、项目、任务、运行和预览分组，字段约束在[请求模型](app/models/workflow.py)中。
启动、继续、答复和取消留在事件循环。项目列表、活动查询及日报在查询线程完成 JSON 编码。活动查询及日报仍返回 `private, no-store`。
日报按查询区间批读快照，仅刷新缺失、过期或明确要求更新的游戏。上游失败时保留成功快照。

网站写请求携带 `X-Requested-With: GameAgent`，登录成功后由浏览器自动携带 HttpOnly 会话 Cookie。
账号、会话和登录失败计数保存在 PostgreSQL 的 `game_auth` 下。登录、会话检查或退出时遇到业务数据库故障，接口返回 503。旧版独立 Agent 路由及 Demo
生成接口已删除，统一任务直接使用共享模型和生图服务，不经过旧接口转发。

## Skill 知识资料

[分类同步](app/services/knowledge.py)在同一把目录锁内读取索引、遍历一次文件树、合并元数据。
热读保留扫描以发现手工放入的文件，内容无变化时跳过索引写回。导入方可通过 `sync_category` 的
`update_metadata` 在提交前补齐文案。上传处理函数最多读取 `KB_MAX_UPLOAD_BYTES` 加 1 字节判定超限。

知识库的 `skill/docs` 与美术、策划等模块同级。正常启动时会导入工程 `skills/`
中的技能包和 `ref/公司skill整合/` 中的公司包，动态发现新增入口，保留原始目录、逆向子模块、
参考文档、工具源码、样例和配置；公司说明与独立 ZIP 放在「公司资料」文件夹。
这些内容作为资料浏览和下载，导入过程不会执行技能或脚本，也不会调用外部模型。

导入文件存放在 `backend/data/knowledge/skill/docs/`，原始来源保持不变。隐藏清单
`.skill-import.json` 记录已导入路径：重复启动仅补充来源新增的文件，保留既有文件、
标题、摘要、标签和文件夹说明，并尊重用户在知识库中的删除。刷新列表不会重新导入。

来源内容有修订时，在 Skill 页检查并显式同步，或调用 `GET /api/workflow/skills/source-sync`
取得计划，再向同一路径 POST `{reason, expected_digest}`。范围为工程 `skills/` 与公司技能包及
附带文件；AHAgames 等无 Skill 入口的目录独立处理。计划列出新增、更新、一致、保持删除及冲突，
摘要绑定正文、索引和导入状态；过期或路径/同名来源冲突会拒绝整批写入。更新前在
`.skill-source-sync/{operation_id}/` 保存旧字节和元数据，操作清单记录前后哈希与理由。
本地维护用独立操作编号，不伪造游戏生产运行；运行中的技能发布仍沿用真实 `run_id`。

公司游戏资料由 `/api/workflow/reference-games` 原位只读索引 `ref/公司skill整合/AHAgames/`。
列表按实际 `gameInfo.json` 生成，包体按当前同目录 ZIP 检测，忽略历史 Windows `localFile`
和 CSV 成功字段；UTF-8 BOM 与历史清单数量差异均单独处理。详情 `/{id}` 提供来源路径和本地
素材清单，`/{id}/assets/{name}` 只服务列出的商店图片，不提供 HTML、脚本、ZIP 执行或下载接口。
新建项目使用已有 `references` 字段保存所选游戏信息与实际 ZIP 路径，不改变历史项目或运行快照。

手动补导时，在 `backend/` 目录使用已导出 `GAME_DATABASE_URL` 的终端执行以下命令。独立维护命令不会自动读取 Web 服务的 `.env`。

```bash
python -m app.services.skill_library
# 明确恢复已删除资料时使用；仍不会覆盖现有文件或元数据
python -m app.services.skill_library --restore-deleted
```

浏览接口复用 `/api/knowledge/skill/docs/items`、`/folders`、条目详情和 `/raw`。
Skill 目录支持最多 8 层，其他模块继续最多 4 层。相关回归测试使用临时知识库：

```bash
python -m unittest tests.test_skill_library -v
```

## 统一任务与交付

用登录会话向 `POST /api/workflow/tasks` 发送 JSON，并携带 `X-Requested-With: GameAgent`。下面是需要产出游戏的续做示例。

```json
{
  "request_id": "web-panda-01",
  "project_id": "example-project",
  "prompt": "把主角换成熊猫，保留原动画，加一关并检查手机和电脑能否运行。"
}
```

- 新游戏省略 `project_id`，可提供 `name`、`brief`、`genre_id`、`framework_id` 和 `knowledge_paths`。已有工程可指定 `project_id`、`source_url`、`source_import` 或网页受信任工作目录 `workspace` 之一。参考附件路径放 `references`，勿当作原工程。仅需建档或取包时设 `prepare_only=true`。
- 先取得 `task_id`，用同一登录会话查询 `GET /api/workflow/tasks/{task_id}`。`phase` 展示受理、理解、准备和派发进度。`understanding` 与 `goals` 用于核对需求。`needs_clarification` 表示需要补充描述，`needs_source_selection` 和 `awaiting_source` 表示需要选定来源或补件。取得 `run_id` 后按运行查询详细事件、产物和待答问题。
- 游戏任务在各自的工程副本中执行。交付检查核对实际改动、构建入口与浏览器运行结果。可选 `execution.verification="none"` 跳过测试，仍交付工程和可用的构建，标记为未验收。`visual_review` 记录逐项目标的独立画面复核，缺少有效证据时不能视为通过。
- 可运行的游戏交付在 `releases/modified-project.zip` 和 `releases/game-h5.zip`。项目的 `current_version` 指向当前交付版本，续做自动读取该版本。需要从历史工程开始时同时传 `project_id`、`base_run_id`。并行任务结束时校验版本冲突，不覆盖先完成的更新。预览、产物、日志和控制均以所选 `run_id` 为准。
- 默认不公开发布。手动发布要求目标是当前版本并已通过浏览器检查，提交 `run_id` 和 `slug`。旧记录可查询，不再需要对多个阶段分别确认。

安装及启动仍使用 conda base 的 Python 3.13：

```bash
conda activate base
cd backend
python app/direct_network.py python -m pip install -r requirements.txt
# 在 backend/.env 配置 GAME_DATABASE_URL。API 模式还需要 LLM_API_KEY 和 LLM_GATEWAY_URL_OPENAI。
uvicorn app.main:app --host 127.0.0.1 --port 8003
```

工作流通过 `deepagents.create_deep_agent` 创建图。`CompositeBackend` 分开挂载工程文件和每次运行的私有文件。模型只能新建文件或明确编辑原文，不能删除、批量覆盖或改写私有摘要。LangGraph 使用官方 PostgreSQL 保存器，读取完整历史时调用图的 `aget_state`。网页和 MCP 新项目默认 `model_provider=api-key`，通过工程已有 LangChain provider 工厂
默认调用用户网关的 `gpt-6.2-sol`。`GET /api/workflow/runtime` 只检查API配置是否存在，不产生计费请求；
真实模型响应与用量保存在 `model_completed` 事件，不允许失败时切换到 Codex 身份。
OpenAI 默认使用 Responses API（`LLM_OPENAI_API=responses`），通过完整历史与加密推理内容继续执行，避免跨上游资源引用 item ID。只支持旧协议的网关可显式选择 `chat-completions`。图片服务选择 `IMAGE_PROVIDER=openai` 时可复用工程网关及 Key。HiModels 默认图片模型为 `gpt-image-2.6-flare`，原 Azure 配置仍保留。
接入凭据和模型设置见 [MCP 说明](MCP.md)，网页配置见[任务工作台](../README.md#网页操作)。

历史项目或显式选择 `codex-login` 时，`CodexChatModel` 是 LangChain `BaseChatModel` 适配器，通过官方
`codex exec --output-schema` 使用已有 ChatGPT 登录。新项目选择此来源时默认调用 `gpt-6.2-sol`，已有项目和运行继续使用保存的模型，支持 `gpt-6.1-sol`。
每次运行先通过官方 App Server `model/list` 核验模型；模型不可用会失败，不会换成其他
模型或返回模拟内容。适配器不读取登录令牌、不调用私有接口、不修改全局 Codex 配置。

Codex 在独立只读临时目录中只产生结构化推理结果；实际文件操作、参考读取、Skill
读取和验证命令由 DeepAgents 工具执行。工具参数错误作为错误消息交回模型纠正，
模型调用失败则如实记录失败。取消会结束实际进程组；恢复继续使用原运行检查点。
每次创建图都把当前 attempt 和恢复标记写进系统提示；挂起工具继续使用原消息顺序，
代码及测试恢复后仍须在新 attempt 重做构建、测试和任务明确要求的其他验证。
网页和 MCP 的运行默认上限为 1000 个 LangGraph 图步，检查点恢复按新一轮计数。图步与模型 API 调用次数不同，实际预算及剩余量以活动字段为准。
每次运行的文件读写、目录检索和验证共用异步锁，避免模型并发编辑同一文件导致内容
覆盖或读取半写入文件；同一文件的连续编辑仍要求模型按最新内容串行安排。

DeepAgents 的会话历史和超大工具输出存放在本次运行的私有目录，检查点恢复时可以继续读取。已有 PostgreSQL 数据的旧工程需要整理交付文件时，可在导出 `GAME_DATABASE_URL` 后从 `backend` 目录执行下列命令。该工具按数据库中的运行 ID、项目和原包基线核对产物，应用更改需要独占目录和数据库。第一条只盘点，第二条在后端停止写入的维护窗口执行。迁移保存原件、原回执及替代版本的哈希，重复执行可核对剩余数量。

```bash
python -m app.services.workflow.migrate_runtime_artifacts
python -m app.services.workflow.migrate_runtime_artifacts --apply
```

旧版 ZIP 中可证实的框架文件会从交付版本撤下。变更前回执保存在 `data/workflow/inputs/<run_id>/artifact-revisions/receipts.json`。客户端在同一运行重新查询产物即可获取新版本。迁移保留原始上传和验收状态。

主要接口如下，完整结构见 FastAPI `/docs`：

| 接口 | 用途 |
| --- | --- |
| `GET /api/workflow/runtime` | 按 provider/model_id 检查配置；API模式不发计费请求 |
| `GET /api/workflow/skills` | 动态读取技能知识库入口及哈希 |
| `GET/POST /api/workflow/skills/source-sync` | 检查来源变化；携带计划摘要显式同步并备份 |
| `GET /api/workflow/reference-games` | 本地公司游戏参考目录及实际资源统计 |
| `GET /api/workflow/reference-games/{id}` | 单个游戏的说明、路径与资源状态 |
| `GET /api/workflow/reference-games/{id}/assets/{name}` | 白名单商店图片 |
| `GET /api/workflow/catalog` | 游戏品类、技术框架及可选知识资料索引 |
| `GET /api/workflow/templates` | 内置任务模板，`schema_version=2`。只提供可编辑配置 |
| `POST /api/workflow/templates/validate` | 校验模板、Skill 路径和模型，不启动任务，不接受自动发布或凭据字段 |
| `POST /api/workflow/tasks` | 提交任务，返回 HTTP 202 和 `task_id` |
| `GET /api/workflow/tasks/{task_id}` | 查询当前登录身份的受理回执及已关联运行 |
| `POST /api/workflow/tasks/{task_id}/cancel` | 停止尚未派发的任务。派发后使用运行 ID 及轮次 |
| `GET /api/workflow/projects` | 列出项目与 `latest_run` 摘要 |
| `GET /api/workflow/projects/{id}` | 工程信息、当前版本和预览地址 |
| `GET /api/workflow/projects/{id}/runs` | 项目运行历史。工作台传 `summary=true` 只取列表和提示词 |
| `GET /api/workflow/runs/{id}` | 首次返回详情和最近 100 条原始事件。传 `after` 时只返回状态和增量。用 `next_event_cursor` 向后续读，`event_cursor` 是当前记录的末尾 |
| `POST /api/tasks/prepare` | 传入 `{"url":"https://…"}` 查询已有任务，仅为新游戏检查入口并签发准备编号 |
| `GET /api/tasks/{task_id}` | 按提交 ID 查询任务状态、最近事件和产物 |
| `GET /api/workflow/runs/{id}/events?after=0&limit=50` | 从指定序号之后升序读取，改用 `before` 可读更早的一页。两种游标互斥，默认 100 条，每页 1～1000 条 |
| `POST /api/workflow/runs/{id}/cancel?expected_attempt=1` | 传入当前运行轮次，防止过期取消误停恢复后的任务 |
| `POST /api/workflow/runs/{id}/answers` | 按当前问题 ID 提交 `{"answers":{"问题ID":"回答"}}` |
| `POST /api/workflow/runs/{id}/resume` | 恢复失败、取消或服务中断的原运行；可选 JSON `{"model_provider":"api-key","model_id":"gpt-6.2-sol"}`，省略字段沿用上次选择 |
| `POST /api/workflow/projects/{id}/publish` | `{"slug":"light-star","run_id":"example-run"}` 发布指定的、已验收的当前版本 |
| `GET /api/workflow/artifacts/{run_id}/{artifact_id}` | 校验快照哈希后读取产物 |
| `POST /api/workflow/skills/publish` | `{path,reason,run_id}` 显式发布指定源文件修订 |

### 工作台增量轮询

`GET /api/workflow/projects/{project_id}/activity` 默认返回完整活动视图。PostgreSQL 环境可发送 `X-Workflow-Cursors` 请求头，值为运行 ID 到事件序号的 JSON 对象。首次传 `{}`，后续可传 `{"run_a":120,"run_b":9}`。请求头长度上限为 4096 个字符，超出后回退到全量。

- `events_after` 等于本地游标时追加事件。值为 0 或缺少该字段时，直接替换本地事件。游标不一致时去掉请求头重读一次。
- 下次使用 `event_cursor`，它包含被过滤掉的内部事件。每次都更新运行列表、状态、耗时、Token、产物和预览。切换项目后清空游标。
- 活动接口仅返回用于展示的事件。在项目详情页可刷新最近一页完整事件或加载更早事件。脚本要导出全部原始事件时，从 `after=0` 开始，按本页最后一条的 `seq` 续读到空页。MCP 的 `get_run` 仍用原有 `after_event` 参数。

### 用脚本检查 H5 入口

[公网接入指南](../docs/h5-tasks-api.md)提供正式域名的 curl 示例和 [Postman 请求集合](../docs/h5-tasks.postman_collection.json)。仓库中的脚本位于 [scripts/prepare-h5.py](../scripts/prepare-h5.py)，支持 `--prepare-only` 单独提交，或 `--task-id` 单独查询。

向 `POST /api/tasks/prepare` 发送 `{"url":"https://poki.com/zh/g/monster-duo"}`，也可使用 `source_url`。脚本使用具有创建权限的 MCP Bearer 令牌，网页可以使用登录 Cookie 和 `X-Requested-With: GameAgent`。带上同一身份即可直接访问回执中的 `status_url`。

在工程根目录设置好 `GAME_AGENT_MCP_TOKEN` 后，可用下面的脚本依次提交多个链接并自动查询，逐行输出 JSON。

```bash
python3 scripts/prepare-h5.py 'https://poki.com/zh/g/monster-duo' 'https://zh.y8.com/games/pothole_party_io'
```

接口先在当前身份可访问的工程中核对实际导入来源。只在需求中提到游戏链接不会命中。成功时返回 HTTP 200 和 `task_id`、`status_url`、`source_url`、`kind`、`status`、`status_label`、`progress`。

- **已有任务**。按工程创建时间从新到旧匹配，复用工作台运行编号或历史流水线编号（`kind="run"` 或 `"pipeline"`）。已完成的任务返回 `completed` 和进度 100。跳过浏览器预检，不新增准备记录。
- **新游戏**。浏览器检查通过后签发 `h5_` 开头的编号，返回 `kind="h5"`、`status="ready_to_generate"`、`status_label="准备生成"` 和 `progress=0`。正式任务出现前，同一身份重复提交会重新检测并复用编号。

两种情况都不会启动生成或修改原任务。若已持有准备编号，正式任务创建后仍可用原身份查询该编号，响应中的 `resolved_task_id` 和 `status_url` 指向正式任务，进度和产物随正式任务更新。

支持标准端口的公网 HTTPS 链接。隔离浏览器检查可见画布（`canvas`）或游戏控件（`game_controls`）。CrazyGames、Poki、Y8 详情页还会核对游戏标识并访问启动文档（`game_entry`）。检查范围到游戏入口，不含通关或玩法验收。链接不可用或未识别到游戏入口时返回 422，不签发 ID。令牌无创建权限返回 403，检查服务繁忙或暂不可用返回 503。

### 按 ID 查询任务

网页与远程提交共用 `GET /api/tasks/{task_id}`。网页会话通过登录 Cookie 查询，远程客户端可以在该 HTTP 接口使用现有的 `Authorization: Bearer`。项目白名单与单图作业的提交者权限继续生效。

| 提交回执 | 查询地址 |
| --- | --- |
| 统一任务签收的 `task_id`（以 `task-` 开头） | `/api/tasks/{task_id}`，同一提交身份查询 |
| H5 预检的 `task_id` | `/api/tasks/{task_id}` |
| 游戏运行的 `id` | `/api/tasks/{run_id}` |
| 历史流水线的 `pipeline.id` 或回执顶层项目 `id` | `/api/tasks/{pipeline_id}` 或 `/api/tasks/{project_id}` |
| 单图作业的 `id` | `/api/tasks/{job_id}` |
| 历史取包、待补原工程或选择来源的 `request_id` | `/api/tasks/{request_id}?kind=source` |
| 旧版分派中的 `request_id` | `/api/tasks/{request_id}?kind=routing` |
| Unity 回写的 `id` | `/api/tasks/{receipt_id}?kind=writeback&project_id={project_id}` |

`status` 是查询时的实际状态。`output` 包含已保存的最新模型正文、摘要、日志和产物下载链接；已有流水线指标可从 `metrics` 读取。取包或分派得到正式任务后，原查询地址会继续跟踪正式任务。进行中的任务提供 `poll_after_seconds`。

统一任务的 `task_id` 查询返回受理进度、需求理解和已绑定的运行摘要。需要事件详情时按 `run_id` 再查。运行查询默认返回最近 20 条事件和最多 20 份产物。`limit` 可设为 1 至 50。按 `next_event_cursor` 传入 `after_event` 可增量读取同一运行的事件。历史流水线的 `run_id` 切换时，清空 `after_event` 或从 0 开始。未知标识与无权访问均返回 `404`，任务执行失败时仍返回包含错误原因的 `200` 状态快照。

### 任务能力与 Skill

任务根据本次原话和实际工程选择分析、美术、开发或测试能力。通常不用指定 `stage`。默认品类为 `general`，任务接口默认框架为 `native-web`，网页从零创建默认选择 `canvas-web`。可选配置以 `GET /api/workflow/catalog` 为准。工程 ZIP、链接和已有项目均依据实际文件与可用引擎能力准备。`references` 指向 `ref/` 内的资料，保存时规范为相对路径。

`skill_mode="auto"` 默认推荐最多 3 个入口，`manual` 关闭自动推荐。`skill_paths` 指定的技能与已有工程的迭代规范按要求读取，`excluded_skill_paths` 可排除其他无需使用的技能。工具权限与推荐分离，受读写范围、本次禁止事项、实际引擎及服务端能力约束。

Agent 通过 `list_skills` 按分类查询，再用 `read_skill` 读取入口或详细章节，`read_skill_resource` 按需读取配套文本。已读取的技能按运行冻结并保留版本与哈希，恢复继续使用该运行的快照。`GET /api/workflow/skills` 提供分类、引擎、简介和按文本字节估算的入口与全文 Token。`guide_status` 为 `active`、`outline`、`stale` 或 `none`，分别表示已核对简版、章节索引、需复核和原文。

游戏任务的 `image_budget` 默认为 20 次生图 API 调用，允许 0 到 1000。裁切或等比装配不消耗生图调用次数。
OpenAI 兼容图片网关通过 `IMAGE_MODEL` 设置首选型号，`IMAGE_AVAILABLE_MODELS` 以逗号分隔列出同一密钥可用的备选图片模型。HiModels 配置示例如下。

```dotenv
IMAGE_PROVIDER=openai
IMAGE_API_BASE_URL=https://api.himodels.ai/v1
IMAGE_MODEL=gpt-image-2.6-flare
IMAGE_AVAILABLE_MODELS=gpt-image-2.5-flare,gpt-image-2
```

仅需 HiModels 文生图和参考图编辑走代理时，设置 `IMAGE_API_PROXY_URL`。本机开发可使用运行在同一主机上的 HTTP 代理，例如 `IMAGE_API_PROXY_URL=http://127.0.0.1:7890`。正式隔离容器通过已挂载的专用转发套接字使用 `IMAGE_API_PROXY_URL=unix:///service/.builder/image-api.sock`。该设置不影响文本推理、MCP 客户端连接或产物下载，无需设置全局代理。

网页美术配置与 MCP 共用图片型号列表。新单图作业省略 `model`、工作流选择「自动」时使用服务器默认型号。显式指定的型号保持不变。Azure 使用当前的 `AZURE_IMAGE_DEPLOYMENT`。
`generate_art_image` 已绑定工程图片 API，可生成图片，或传入最多 4 张工作区真实参考图
进行编辑；参考图按真实 PNG/JPEG/WebP 编码校验，并据此设置上传文件名和 MIME，兼容以 `.png`
命名的 WebP 原素材。`process_art_image` 支持明确矩形裁切，以及等比居中到指定尺寸的透明画布，
无损输出 PNG/WebP，记录输入输出 SHA256、实际尺寸和 alpha 统计；不自动抠底、拉伸或覆盖已有候选。
实际可用的引擎编辑器和外部工具以当前运行环境为准。品类与技术资料保存在 `genre/docs` 和 `framework/docs`。运行保存知识快照，读取事件记录具体路径与哈希。游戏预览指向该次交付构建，后续任务不会改写历史运行的预览。

验证工具只执行已支持的项目命令。生产部署需配置隔离构建环境，具体要求见[正式站安全运行](../docs/正式站安全运行.md)。项目脚本在本机直接运行时具有当前账户权限。

### PostgreSQL 存储

账号、会话、日报、MCP 调用、图片作业、项目、发布记录、知识库索引、运行及模型检查点都使用 PostgreSQL。运行事件按序号追加，状态、耗时、Token 用量与事件在同一事务提交。任务 ID、事件游标和已有会话可继续使用。LangGraph 使用官方 PostgreSQL saver，迁移时保留父链、子图状态和待处理写入。

| 存储位置 | 内容 |
| --- | --- |
| `game_auth`、`game_reports`、`game_mcp`、`game_images` | 登录与会话、日报缓存、调用记录和图片作业元数据 |
| `game_documents.records` | 项目、分派与补源回执、知识索引等 JSON 文档。`path` 是稳定主键，保留早期键名 |
| `game_workflow` | 运行、可单独更新的字段、按序追加的事件及当前调用状态 |
| `game_checkpoints` | LangGraph 线程、父链、通道与待提交写入 |

**已有 PostgreSQL 的服务**沿用原连接信息和目录。本批应用表结构未变，无须执行 `setup_postgres.py` 或 `migrate_postgres`。如需回退，停止当前实例，切回上一版应用并连接同一个 PostgreSQL 库。

**新部署**可用以下命令启动独立数据库容器并配置应用账户。

```bash
conda activate base
python -m pip install -r backend/requirements.txt
python backend/scripts/setup_postgres.py
```

容器默认只监听 `127.0.0.1:55436`，使用独立数据卷。脚本将应用账号连接写入 `backend/.postgres/app.env`，该目录依靠文件权限保护并已忽略版本控制。空库部署可直接将连接配置加入服务环境或 `backend/.env` 并启动。首次由 SQLite 升级时，请在启动新服务前先运行预导入。旧服务仍可接收请求，源库由迁移器以只读方式打开。

```bash
cd backend
set -a
source .postgres/app.env
set +a
python -m scripts.migrate_postgres
```

待旧后端停止写入后，以同样的环境运行 `python -m scripts.migrate_postgres --final`。命令取得旧工作流目录锁，再同步变更并校验运行、项目和检查点归属。最终导入成功后，将连接配置设到后端的 `.env` 或服务环境，重新启动后端即可切换。生产服务启用目标库后，迁移命令会拒绝用源快照覆盖数据库。

游戏源码、构建包、下载文件、知识正文和图片继续由各自的文件目录提供。备份时应配套导出 PostgreSQL（`pg_dump -Fc`）、运行文件目录和游戏目录。保留旧 SQLite 与 JSON 可用于切换前回查。切换开始产生 PostgreSQL 写入后，旧文件属于历史快照，恢复生产应使用 PostgreSQL 备份。PostgreSQL 不需要 SQLite 的 WAL 或 VACUUM 作为迁移步骤。

### 文件目录与旧存储

```text
backend/data/workflow/projects/         旧项目 JSON 来源
backend/data/workflow/runs/{run_id}.json  旧运行记录或定位索引
backend/data/workflow/inputs/{run_id}/run.sqlite  旧部署的独立运行日志库
backend/data/workflow/checkpoints/{project_id}.sqlite  旧部署的项目检查点
backend/data/workflow/checkpoints.sqlite  旧部署的共享检查点
backend/data/workflow/inputs/{run_id}/checkpoint-images/  本次运行读过的工具原图，按内容去重
backend/data/workflow/artifacts/{run_id}/ 产物不可变快照与哈希
backend/data/workflow/inputs/{run_id}/skills/ 本次入口与配套文本的冻结输入
backend/data/knowledge/skill/docs/.skill-revisions/  指定技能修订的前后版本
backend/data/knowledge/skill/docs/.skill-source-sync/  来源同步操作、旧字节与索引备份
games/{workspace}/workflow/             阶段报告与美术清单
```

工具读图后，检查点保存图片摘要和类型。模型调用和续跑会从运行专属目录还原原件。日志保留可展示正文、调用配对、用量和写入证据。按 ID 的查询可按游标获取最新变化，完整历史仍可在运行详情中读取。

只有历史导入工具和显式加载的测试夹具需要处理旧格式。生产服务不会连接 SQLite，也不会因断库而改读旧的项目或运行 JSON。删除项目会清理对应的 PostgreSQL 记录和产物，保留切换前的 SQLite 和 JSON 快照。需要彻底清除历史数据时，快照和备份须另行处理。

导入旧部署时需同时采集完整运行 JSON、运行独立库、共享及分片检查点和业务表。源库以 `mode=ro` 打开，SQLite 读取 WAL 时仍可能创建 `-shm` 和空 `-wal` 伴随文件。保留一致的源快照，不手动移除未合并的 WAL。

当前使用单服务进程。尚未完成派发的任务在启动时按原记录和权限恢复，已派发运行按实际状态与检查点恢复。不要配置多个 Uvicorn worker。恢复不会回滚已落盘操作。游戏交付包、构建目录和数据库应一起备份。

Skill 普通导入只补缺。管理员可按[草稿审核步骤](../docs/正式站安全运行.md#skill-草稿审核)发布修订到知识库，保留前后正文、理由、哈希及关联运行。

工作流后端按职责组织在 `app/services/workflow/`：

| 文件 | 职责 |
| --- | --- |
| `engine.py` | 网页与 MCP 共用的业务入口，协调运行准备、验收、归档和发布 |
| `projects.py`、`project_imports.py` | 创建项目、补源和上传归属复核。数据库管理的导入基线和项目共同提交 |
| `import_archive.py`、`import_baseline.py`、`import_runtime.py` | 依次处理 ZIP 检查与展开、文件基线和差异、引擎构建及运行 |
| `../game_deletion_receipts.py`、`../produced_game_deletion.py` | 删除回执和恢复门禁、归属判定、预检、清理与失败重试 |
| `run_requests.py`、`skill_inputs.py` | 提交摘要、模型和技能选择、上游决策与资料快照 |
| `task_intake.py`、`task_routing.py` | 任务受理、理解用户目标、保存回执、准备与派发 |
| `game_delivery.py` | 选择与核对工程版本、定位已交付构建并保护并行更新 |
| `ownership.py`、`task_controls.py` | 根据运行 ID、计划 ID 和轮次核对操作范围，执行启停操作 |
| `runs.py` | 登记协程、等待、取消、重启恢复和关停清理 |
| `agent_runner.py` | 装配 DeepAgents 模型及中间件，选择检查点恢复输入并转发节点事件 |
| `stages.py`、`transitions.py` | 阶段定义、运行与项目状态的事务更新 |
| `run_store.py`、`run_postgres.py` | 以运行 ID 访问 PostgreSQL、事务和分页 |
| `run_codec.py`、`run_analytics.py` | 事件编码、身份校验和增量计量，导入与在线执行共用 |
| `checkpoint_store.py`、`checkpoint_migration.py` | 官方 PostgreSQL 检查点和独立的旧库导入 |
| `../documents.py`、`../business_db.py` | 项目与回执键、业务库初始化与短事务 |
| `activity_snapshot.py`、`task_query.py` | 工作台增量轮询、按 ID 查询任务 |
| `artifact_snapshots.py` | 收集产物、定位归档并验证文件哈希 |
| `tools.py` | 每次运行的工具创建、文件操作串行化及工具错误处理 |
| `workspace.py` | 授权路径检查、文件快照和源码指纹 |
| `validation.py` | 阶段验收、资料读取覆盖、资源清单和写入证据校验 |
| `prompts.py` | 系统提示词与当前运行的用户上下文 |
| `codex_model.py` | 登录模型适配与进程管理 |

工具所需的目录、运行记录和事件回调由 `engine.py` 显式传入。恢复沿用运行 ID、工作区与资料。答复 ID 覆盖当前所有问题时才发送 `Command(resume=...)`。已有待执行节点且没有待答问题的图以空输入继续。

本批验证范围、旧库边界与回退方式见[第四批验收记录](../docs/agent-production/backend-optimization-stage4.md)。

在隔离副本中执行 `conda activate base`，进入 `backend` 后用 `python app/direct_network.py python -m pip install -r requirements-test.txt` 安装测试依赖，再运行 `python -m pytest -q -rs tests`。测试默认使用临时数据目录，只有测试依赖包含旧的 LangGraph SQLite 保存器。PostgreSQL 集成测试需单独设置 `GAME_TEST_POSTGRES_URL`，库名中应包含以连字符或下划线分隔的 `test` 或 `rehearsal`，如 `game_agent_test`。请使用专用测试实例，测试会在其中创建和清理随机 schema，并使用工作流会话锁。未设置连接时会跳过相关测试。

统一任务、版本交付、模板、状态回查和网页交互可分别回归。浏览器用例应给 `PLAYWRIGHT_MODULE` 指向本地已安装的 Playwright 入口文件，并安装 Chromium。

```bash
conda activate base
cd backend
python -m pytest -q -rs tests/test_task_templates.py tests/test_task_query.py tests/test_project_creation.py tests/test_workflow_art_previews.py tests/test_postgres_workflow.py
cd ../frontend
PLAYWRIGHT_MODULE=/opt/game-agent-tools/browser/node_modules/playwright/index.mjs node ../scripts/direct-node.mjs --test src/views/*.test.mjs
npm run build -- --outDir /tmp/game-agent-webui-build
```

实际模型、工具、构建与产物证据写入每个 run 的事件。单元测试与真实游戏的验收结果分别记录。

每项产物带 `provenance`：`agent_edit` 表示本次 DeepAgents 文件工具实际写入，
`generated_asset` 表示工程图片 API 生成或参考图编辑，`processed_asset` 表示图片确定性裁切与等比装配；
生成和处理来源仅在归档字节与对应 `image_generated` / `image_processed` 事件的 SHA256 一致时成立。
`reference_asset` 表示提取的参考素材或美术清单明确引用的资源，`validation_output` 表示验证命令
执行期间观察到的文件变化，`workspace_observation` 表示其他工作区变化。最后两类不是文件作者证明，
已有素材的裁切也不冒充 AI 生图；并行制作工具产生的变化不能归为本次模型生成。
