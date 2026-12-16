# 后端 V2 第四批实施与验收

2026-12-12 · [V2 方案](backend-optimization-plan.md) · [分批记录](backend-optimization-progress.md) · [上一批](backend-optimization-stage3.md)

**已使用 PostgreSQL 的服务无需重新导入数据。** 本批沿用现有表结构、主键、事件游标、请求摘要、运行 ID 和 LangGraph 线程。生产后端启动时必须配置 `GAME_DATABASE_URL`。本次只更新工作区，未连接生产库、改写线上文件或重启服务。

## 存储边界

| 路径 | 本批调整 |
| --- | --- |
| [应用组装](../../backend/app/main.py) 与 [生命周期](../../backend/app/lifespan.py) | 导入应用不建库、不初始化知识目录。启动时检查连接配置、取得目录锁和数据库会话锁、准备数据库、恢复任务。退出时先停止后台工作，再关闭连接池和持锁会话，最后释放目录锁 |
| [数据库连接](../../backend/app/database.py) 和 [业务事务](../../backend/app/services/business_db.py) | 账号、日报、MCP 调用和单图作业统一使用原生 PostgreSQL 参数、事务和锁。登录与会话查询发生数据库故障时返回 503，恢复连接后仍可使用有效会话 |
| [项目与回执](../../backend/app/services/documents.py) | 直接构造原有项目和回执主键，保留调用范围、请求 ID 的分隔方式和原始 JSON。识别带转义字符的历史文档。分派状态查询批量读取必要字段。启用后的目标库拒绝旧文档覆盖 |
| [运行入口](../../backend/app/services/workflow/run_store.py) 和 [PostgreSQL 实现](../../backend/app/services/workflow/run_postgres.py) | 业务调用按运行 ID 查询、分页和追加。恢复与删除按归属核对。编解码、身份检查在 [run_codec.py](../../backend/app/services/workflow/run_codec.py)，耗时和 Token 的增量计算在 [run_analytics.py](../../backend/app/services/workflow/run_analytics.py)。解除运行入口和迁移模块的双向依赖 |
| [检查点](../../backend/app/services/workflow/checkpoint_store.py) | 保留 LangGraph 的 [PostgresSaver](https://reference.langchain.com/python/langgraph.checkpoint.postgres/PostgresSaver) 初始化和异步保存器。初始化锁采用短查询重试，等待上限 60 秒。删除同一运行的检查点、通道值和待提交写入共用事务 |
| [项目清理](../../backend/app/services/produced_game_deletion.py) 与 [离线产物维护](../../backend/app/services/workflow/migrate_runtime_artifacts.py) | 保留删除回执和重试顺序。清理输入时保留同目录内的旧运行库与伴随文件。产物维护以数据库里的运行、项目和导入基线为准，写入前取得目录锁及数据库锁 |
| [迁移入口](../../backend/scripts/migrate_postgres.py) 与 [测试依赖](../../backend/requirements-test.txt) | 源库只读。整份旧运行 JSON 用内存临时库还原历史指纹，正式进程不加载这套代码。旧格式的写入测试放在 `tests/offline_*.py`。游戏工程、构建包、知识正文、图片、冻结输入和交付文件沿用现有文件目录 |

本批没有新建应用表、增加业务索引或重算历史数据。将来应用表结构有变动时需记录版本，并先验证旧应用仍可读取。LangGraph 的表版本继续由官方保存器管理。按 Python 源文件物理行统计，`backend/app` 从 21,313 行降至 21,120 行，其中 `run_store.py` 从 335 行降至 160 行。测试代码单独统计，新增内容主要是隔离夹具、历史导入和 PostgreSQL 回归。

## 验收结果

在同一份开工快照与最终源码的隔离副本上使用 Conda base、Python 3.13 和独立 PostgreSQL 16。临时容器仅使用本地 Unix 套接字，未挂载生产卷。数据为合成样本，完整流程使用真实 DeepAgents 图和本地固定模型回复，发布到临时目录。

| 检查 | 结果 |
| --- | --- |
| 全量回归 | 改动前 627 项测试、823 个子用例，改动后 652 项测试、835 个子用例，均全部通过，无跳过。两次都有原有的试玩路由 OpenAPI 操作 ID 重复警告 |
| 接口与客户端 | 57 条 HTTP 路径、四阶段定义、21 个 MCP 工具、3 个资源和 1 个资源模板，规范化后逐字节一致。旧版登录并经网页与 MCP 建项目，新版重放后创建新项目，再切回旧版。会话仍有效，项目 ID、列表与调用历史都能延续 |
| [生命周期](../../backend/tests/test_postgres_lifecycle.py) | 缺失连接拒绝启动。两个实例使用不同目录和同一库时，第二个实例无法中断第一个实例的任务。模拟建表、关停失败，锁与池均能释放。合法实例再次启动才将遗留活动任务标为中断 |
| [业务库](../../backend/tests/test_postgres_business.py) 与 [知识索引](../../backend/tests/test_postgres_knowledge.py) | 验证登录限流、会话与预览票据、日报顺序与缓存、MCP 事件、图片任务、并发上传和人工元数据。5 个业务存储实例同时首次建表，旧版 55 轮中 54 轮出现冲突，锁内复查后 55 轮全部通过 |
| [检查点并发和删除](../../backend/tests/test_postgres_checkpoint_cleanup.py) | 修复并发初始化时等待锁的查询快照与并发建索引相互等待的问题。6 个连接并发初始化空库成功。故意让删除的最后一步失败，前两步随事务回滚。删除项目时，历史库保留，活动项目仍受保护 |
| 双向恢复 | 分别用旧版暂停后由新版继续、新版暂停后由旧版继续。各保留原 8 条事件、5 个检查点、9 个待提交写入和 4 份通道值。答复两个问题后重放只产生一份回执。两向四阶段均完成，6 件产物摘要、构建摘要、125 条事件和 1,152 个测试 Token 与基线一致。新版进程禁用了 SQLite 连接和旧检查点保存器 |
| [运行迁移](../../backend/tests/test_postgres_run_ids.py)、[业务迁移](../../backend/tests/test_postgres_business_migration.py) 与 [产物维护](../../backend/tests/test_postgres_maintenance.py) | 两版交替追加运行事件并核对四张运行表、分页和计量。预迁移、两次最终导入和启用后拒绝覆盖均通过。7 份源文件字节与修改时间不变，旧共享库和项目库线程都能在 PostgreSQL 恢复答复。维护时同名旧快照不会被回写 |

## 使用和回退

1. 已迁移环境上线前核对原 `GAME_DATABASE_URL`、工作目录和当前在途任务。停止旧实例后，以相同数据库和目录启动单个新实例。先检查健康、登录、项目列表、任务状态和 MCP 连接。新部署或首次导入另见[后端说明](../../backend/README.md#postgresql-存储)。
2. 需要回退时先停止当前实例，按文档、测试、应用的逆序撤销本批补丁，用上一版连接同一 PostgreSQL。切换前 SQLite 文件没有后续写入，无法代表当前状态。若上线后另有改动，先检查反向补丁能否干净应用。
3. 生产不会连接 SQLite。主动迁移以只读方式打开旧库时，SQLite 仍可能创建 `-shm` 和空 `-wal` 文件。需保留源库及未合并的 WAL。项目删除保留历史快照，快照与备份的彻底清理需另行安排。
4. 复验时在隔离工程的 `backend` 下安装 `requirements-test.txt`，导出专用 `GAME_TEST_POSTGRES_URL`，运行 `python -m pytest -q -rs tests`。测试库名称需包含独立的 `test` 或 `rehearsal` 段。未提供测试库时集成用例会跳过。
5. 本批没有更改前端、实测生产代理或调用付费模型。业务事务与图检查点仍使用独立连接。多实例保护用于防止重复接管，不提供并行调度能力。
