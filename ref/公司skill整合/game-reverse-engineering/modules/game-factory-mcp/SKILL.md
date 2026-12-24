---
name: game-factory-mcp
description: Use when 使用游戏工厂 MCP（game_agent）Windows 一键接入、升级、认证或断线排查、导入项目、派工、查进度、阶段验收、恢复运行、获取源码和交付包，或迁移旧版工厂命令。
metadata:
  version: "1.1.0"
  updated: "2026-12-22"
  triggers: [游戏工厂, 游戏工厂MCP, 游戏工厂MCP一键接入, game_agent_setup, game_agent, game-agent-mcp, 工厂工单, 工厂断连, 工厂取件, 工厂派工]
---

# 游戏工厂 MCP

## 执行卡

**我管什么**　工厂 `game_agent` 的接入和研发工单。编辑器现场控制走 [Cocos MCP](../cocos-mcp-channel/SKILL.md)，AHA 建档、SDK 和发包走[发布分流](../hosted-minigame-harvest/references/hosted-game-lifecycle.md)。先确认用户说的 MCP 是哪一个。

**第一步做什么**　配置、升级或尚未连通时先读[Windows 一键接入](references/connection.md)。连接可用后，先调 `query_catalog({"kind":"guide"})`，再调 `get_capabilities({})`。核工具定义、版本、权限及当前能力。Windows 接入包 v1.1.0，服务端核对版本 3.3.0，以实时返回为准。仅查接入到此停止。已有任务先查原项目和运行，找不到 ID 时用 `list_projects` 按名称、来源和版本核对。多个候选不凭名称猜。

| 用户意图 | 下一步 |
|---|---|
| 首次配置、升级、换令牌、断连、401 或 403 | [配置与诊断](references/connection.md)。只检查连接时到此结束 |
| 免填令牌上传、取原图、传输报错 | [临时上传](references/dispatch.md#本机工程和附件) · [原图与临时下载](references/supervision.md#原图与临时下载) |
| 本机 ZIP、游戏链接、已有工程、单图、完整制作 | [选择任务入口](references/dispatch.md)。先区分原工程和参考资料 |
| 盯工单、按计划续作、待答、改模型、取消、取件 | [监督与交付](references/supervision.md)。先查运行状态和所属副本 |
| 旧工具报错或任务迁移 | [旧接口对照](references/supervision.md#旧接口迁移)。沿用原项目与运行 ID |

**红线**　仅按用户授权传资料和启动任务。保留用户原话、指定模型及范围。私有令牌不得写入文档、命令历史或任务正文。断线、超时和缺少产物均先查原回执，禁止重复派工。工厂有发布能力不代表获准发布。

**做完怎么算完成**　接入要能列工具、查能力和读非空指南。研发交付要对上项目、运行、副本、版本、验收范围、下载文件和哈希。单列模拟、浏览器、宿主、真机、未验项和下一步。工厂任务完成不自动代表合入主线或上线。

## AHA 联动

凡涉及 AHA，先按[固定清单和分阶段索引](../h5-canvas-reskin/references/aha-stages.md)落实适用编号。新增或修改 UI 的 GPT 效果图须获用户确认后才能进入对应原型或实装，自动流程不能越过待审节点。广告、提速或策略任务保护[官方 SDK、根入口与参数](../sdk-replacement/references/aha-sdk-template.md#优化禁令)。把已批准的约束、原件和验收表按授权随任务传入，工厂未必能看到本机 Skill。接回后本机复查，正式提交和测试站覆盖单独授权。
