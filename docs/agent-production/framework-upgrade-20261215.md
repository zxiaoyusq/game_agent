# 游戏工作流框架升级记录

2026 年 12 月 15 日。开发环境使用 Conda `base` 和 Python 3.13.11，站点 API 使用隔离容器和 Python 3.14.11。后端的[直接依赖](../../backend/requirements.txt)与 [Linux x86_64 发布锁文件](../../backend/requirements-linux.lock)分别用于开发和发布。锁文件按这两种 CPython 版本收录了 118 个包的发行文件哈希，生产环境不安装 SQLite 保存器。

| 组件 | 原版本 | 新版本 |
| --- | --- | --- |
| [DeepAgents](https://pypi.org/project/deepagents/0.7.53/) | 0.5.9 | 0.7.53 |
| [LangChain](https://pypi.org/project/langchain/1.7.0/) | 1.3.9 | 1.7.0 |
| LangChain Core | 1.6.12 | 1.9.5 |
| [LangGraph](https://pypi.org/project/langgraph/1.3.3/) | 1.2.5 | 1.3.3 |
| LangGraph Checkpoint | 4.3.0 | 4.4.0 |
| LangGraph Checkpoint PostgreSQL | 3.3.0 | 3.3.0 |
| LangGraph SDK / Prebuilt | 0.4.2 / 1.1.0 | 0.4.17 / 1.1.3 |
| LangChain OpenAI / Anthropic | 1.3.2 / 1.4.6 | 1.8.10 / 1.9.1 |
| LangChain Google GenAI / DeepSeek | 4.4.2 / 1.1.0 | 4.6.0 / 1.2.1 |
| [OpenAI](https://pypi.org/project/openai/3.69.1/) / [Anthropic](https://pypi.org/project/anthropic/2.21.0/) | 2.41.1 / 0.109.1 | 3.69.1 / 2.21.0 |
| Google GenAI / LangSmith | 2.31.0 / 0.14.11 | 3.9.0 / 0.16.12 |

## 执行与验收

- [执行器](../../backend/app/services/workflow/agent_runner.py)使用 [LangGraph v2 事件格式](https://docs.langchain.com/oss/python/langgraph/streaming#stream-output-format-v2)。从 [StateSnapshot.interrupts](https://reference.langchain.com/python/langgraph/types/StateSnapshot) 读取待答问题，逐个核对 ID 后恢复。历史消息由图的 `aget_state` 还原，单条增量记录不含完整历史。
- DeepAgents 显式启用待办列表和六个文件工具。模型不能调用默认的删除、任意命令执行或子 Agent 工具。现有受限的项目构建、测试与美术工具沿用各阶段的授权。私有摘要与超长结果单独存储，模型可读不可改。
- [工作区后端](../../backend/app/services/workflow/report_backend.py)通过排他创建避免同名覆盖。相同文件的多次修改分轮提交，编辑时拒绝链接和无变化替换。原包试玩只允许在指定目录写新报告。新任务用实际成功的写入、文件 SHA-256、工具名、调用 ID 和图返回状态核验产物，SDK 提示文字变化不影响验收。
- [网关客户端](../../backend/app/providers/llm.py)通过新 SDK 支持的 HTTPX2 客户端完成鉴权。Claude 继续向已有网关发送单一 `x-api-key` 请求头并禁用重定向，OpenAI 保持 Bearer。应用原有 REST 与图片服务继续使用 HTTPX。升级不会自动开启追踪、业务 MCP 或模型调用。

## 可复现的验证

在空白发布环境进入 `backend`，运行以下命令。两个版本均使用同一份发布锁文件。

```bash
python -m pip install --only-binary=:all: --require-hashes -r requirements-linux.lock
python -m pip check
```

完整回归在独立源码副本中运行。测试前将 `GAME_TEST_POSTGRES_URL` 指向空白专用测试库，安装 [测试依赖](../../backend/requirements-test.txt)，备齐浏览器和构建工具。切勿复用业务库。

```bash
H5_BASE_BROWSER_TEST=1 GAME_TEST_RECOVERY_BROWSER=1 python -m pytest -q -rfEs
```

四阶段样例在临时 PostgreSQL 16 中运行。第一个进程收到两个问题后退出，第二个进程回答并完成原型、美术、代码和测试，验证临时试玩文件。模型按固定脚本回复，图、检查点、构建和验收均使用工程实现。未向供应商发出计费请求。

| 暂停 → 恢复 | 检查点行数 | 检查点与写入数据合计 | 结果 |
| --- | ---: | ---: | --- |
| 原版 → 原版 | 62 | 298,963 字节 | 通过 |
| 新版 → 新版 | 66 | 130,546 字节 | 通过 |
| 原版 → 新版 | 66 | 135,901 字节 | 通过 |

统计口径为 `checkpoints` 表中检查点与元数据的 JSON 文本字节数，加上 `checkpoint_blobs` 和 `checkpoint_writes` 两表的二进制字段字节数。新旧样例相差约 56.3%。该口径不含索引、WAL 和数据库页开销，不代表生产磁盘会按同样比例缩减。不会自动压缩已有数据。

本次开发环境回归通过 766 项测试及 927 个子测试。缺少专用的 `DEFOLD_TEST_ZIP`，跳过一项原包测试。FastAPI 为产出游戏的 GET 和 HEAD 共用路由生成文档时仍有一条重复操作 ID 警告。独立的 Python 3.13、3.14 环境均通过 `pip check`。共享 Conda 环境升级前后都有 6 项依赖冲突，涉及 FlashAttention、SGLang、datasets 和 CUDA。SGLang 要求的 OpenAI 版本仍与本工程不同，正式站不加载这些共享包。

对 184 次历史运行做了只读比对。有 SHA-256 凭据的 828 个文件归属一致。另有一条旧编辑记录没有最终哈希，保留原始事件和文件，重新校验时不把它计作可证明的写入。历史项目未批量改写。

## 官方开发工具

已从 [LangChain 官方 Skills 仓库](https://github.com/langchain-ai/langchain-skills/tree/f445b94388cb9211aa7269ad6fa6a1ab9b4ece2d) 安装并校验 `langchain-build-agent`、`langchain-managed-deep-agents`、`langchain-agent-experiments`、`langchain-agent-monitoring`、`langchain-agent-tracing`、`langchain-eval-engineering`。这些是 Codex 的开发指南，未导入业务知识库。

Codex 已连接两个官方远程端点，分别为 [文档检索](https://docs.langchain.com/mcp) 和 [API 参考](https://reference.langchain.com/mcp)。已分别验证文档检索和符号签名查询。服务端由官方更新，本地不需要单独升级服务进程。

## 发布与回退

只替换后端 API 的程序和依赖，保留非特权用户、只读挂载、内网、报表套接字与原数据库。切换前确认无执行或排队任务，停止旧 API 后才能启动新 API。检查健康、匿名访问拦截、工作流单实例锁以及项目与运行 ID 集合。数据库、网页和报表容器无需重启。

本次 API 切换约 7 秒，公网首页和健康接口返回 200，匿名访问项目列表返回 401，工作流只有一个持锁会话。已比对容器中的 152 个 Python 文件和 118 个包。切换前后项目 47 个、运行 184 次、图像任务 36 次、检查点 17,583 条、事件 39,946 条，项目和运行 ID 集合一致。保持站点现有隔离设置，未配置生产模型网关密钥，未开启业务 MCP。真实付费推理和业务 MCP 外部访问不在本次验证范围内。

新版开始写入增量消息后，按[官方说明](https://docs.langchain.com/oss/python/releases/changelog#may-12-2026)保留支持该格式的依赖。旧实例只供尚未产生新线程时的快速回切使用。已经写入新版检查点时，优先在新版依赖上修复应用。不要用旧进程恢复新版线程，也不要清理或覆盖原检查点。
