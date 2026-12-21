# 游戏研发 MCP 通用接入与使用说明

**3.2.1** 支持直接说「改游戏玩法并换皮，不用验证测试」或「按工程计划连续开发 R1.1 至 R6」。已有连接刷新工具目录后继续用原来的 `start_standalone_task`。逐项清单、基线与验收配置见[分版本开发](MCP_CLIENT_GUIDE.md#32-分版本开发和验收范围)，也可以让客户端调用 `query_catalog({"kind":"guide"})`。

批量换皮、配置分析和报告汇总已支持服务器按需选择只读解释器。无需在客户端另装依赖，原脚本和实际测试仍由工厂原生工具处理。详见[批量素材与配置分析](MCP_CLIENT_GUIDE.md#批量素材与配置分析)。

## 1 分钟接入速查

**给新同事（2026-12-16 更新）**：只需要这份说明和管理员私下发给你本人的 `.env` 凭据文件。不需要服务器账号、网站密码或模型 API Key。请把文件放在运行客户端的机器上、项目仓库之外；不要把文件内容贴进会话、群聊或工单。

| 客户端选项 | 填写内容 |
| --- | --- |
| 服务名称和协议 | `game_agent`，Streamable HTTP |
| URL | `https://pagent.ahagamecenter.com/mcp/`，保留末尾的斜杠 |
| 鉴权（二选一） | 专用 Bearer Token 字段只填 `GAME_AGENT_MCP_TOKEN` 等号右侧的值；自定义请求头则为 `Authorization: Bearer <令牌值>`。不要把变量名、整个文件或两次 `Bearer` 填进去。 |

1. **从实际运行客户端的机器探测 HTTPS，不带凭据。** macOS / Linux 用下面的命令；Windows PowerShell 用 `curl.exe`，并把 `/dev/null` 换成 `NUL`。

   ```bash
   curl -q --noproxy '*' -sS --connect-timeout 6 --max-time 10 -o /dev/null -w '%{http_code}\n' -X POST https://pagent.ahagamecenter.com/mcp/
   ```

   预期 `401`，只说明请求到达需要认证的入口。超时或 `000` 表示未收到 HTTP 响应；域名模式端口认证成功也不能证明公网 HTTPS 可达。不要用 `GET /mcp/` 的 `405` 判断令牌。
2. **登记或复用 `game_agent`（Streamable HTTP）。** 已配置的只核对地址和认证方式；首次使用 Codex CLI 时执行下列命令。最后一项是变量名，不是令牌值。

   ```bash
   codex mcp add game_agent --url https://pagent.ahagamecenter.com/mcp/ --bearer-token-env-var GAME_AGENT_MCP_TOKEN
   ```

   上一步只登记变量名，不会自动读取文件。若已安装 `python-dotenv` 的 CLI，可按下例加载本人文件并启动 Codex，路径换成实际位置。已设置环境变量时直接从该终端启动 `codex`。桌面端和其他客户端见[各客户端配置](#各客户端配置)。

   ```bash
   dotenv -f "$HOME/.config/game-agent/client.env" run -- codex
   ```

3. **重连并只读验收。** 刷新 `game_agent` 工具列表，Codex CLI 可用 `/mcp` 查看。把下面这句话发给已配置的 Agent 即可，别附上令牌：

   > 仅检查游戏工厂 game_agent 的接入。调用 get_capabilities，参数为 {}，再调用 query_catalog，参数为 {"kind":"guide"}。只返回 server_version、project_ids、can_create_projects 和指南 content 是否可读。不创建项目、不提交任务、不调用模型，不打印凭据。

   **全项目及新建权限**的验收值是 `project_ids: ["*"]` 和 `can_create_projects: true`，两项都要核对。只看到工具列表不能证明权限。该身份可以对任意项目提交任务、消耗模型额度、控制流程和发布符合条件的产物；只在获授权的项目上操作。它不是网页管理员账号，不能读取模型密钥或代领他人的私有文件。

接通后，按实际交付选择工具，不用下面的任务测试连接：

| 同事要什么 | 用哪个工具 |
| --- | --- |
| [生成或编辑一张 PNG](MCP.md#单图与美术预览)，不改工程 | `start_image_job` 提交，拿返回的 `id` 作 `job_id` 查询 `get_image_job`；完成后用同一身份加 `inline_image:true` 直接取图。 |
| 给 H5 链接并说“给这个游戏换皮”或“加两个关卡” | 用 `create_project` 提交链接和原话。按回执选择下一步：`awaiting_source` 先补源，`standalone_run.id` 查单项运行，恢复工程走四阶段时用项目 ID 查 `get_project`。 |
| 已有项目 ID，要求“这个项目只换皮，保留原玩法和动画” | 用 `start_standalone_task` 原样传入需求，工厂在工程副本上选美术阶段和 Skill。出现 `image_generated` 事件后，用 `query_artifacts` 领取预览。 |
| [将备妥的资源写回 Unity WebGL 隔离项目](MCP.md#将已备妥的贴图写入-unity-webgl-隔离项目) | 先查 `get_capabilities` 返回的 `import_runtime.unity_writeback.available`。仅在获准写入后，用最终交接 ZIP 的 `reference_path` 调 `apply_unity_web_replacements`，领取回执和回滚包。 |
| [基于上传工程改玩法、测试并发布](PROJECT_IMPORT.md#mcp-接入与完整调用顺序) | 用 `get_upload_info({"kind":"project"})` 取得工程上传地址，上传后用 `inspect_project_import` 检查。按需求创建项目、设置发布选项，调用 `start_pipeline`。 |

## 已接入客户端怎样更新

工厂 **3.2.1** 提供 **21 个工具**。在令牌仍有效时，用本人原凭据重连并刷新 `tools/list`。已撤销的令牌不会因刷新恢复；换发后更新实际客户端使用的凭据并重启该客户端。通过 `query_catalog({"kind":"guide"})` 返回的 `content` 或资源 `game://guide/client` 阅读当前说明。项目、运行仍用原 ID 查询；私有单图只限原提交身份。写有旧工具名的脚本、定时任务和保存的提示词需要一次迁移。

| 2.x 调用 | 3.0 调用 |
| --- | --- |
| `cancel_run`、`cancel_pipeline` | `cancel_task(target, request_id)`。单次运行从 `get_run`、整条计划从 `get_project` 取 `control_target`，核对实际影响范围后原样传入。 |
| `resume_run`、`resume_pipeline` | `resume_task(target, request_id)`，取当前目标的方法同上。需要换模型时可加 `model_provider`、`model_id`。等待回答时用 `answer_questions`。 |
| `start_stage(execution_mode="standalone", …)` | `start_standalone_task`，保留原 `stage`、Skill、模型、提示词和请求标识，去掉 `execution_mode`。自然语言任务沿用同一入口，省略 `stage`。 |
| 正式的 `start_stage` | 继续用 `start_stage`，仅传正式阶段参数。移除旧参数 `execution_mode` 和 `runtime_only`。 |
| `get_run_events(run_id, after, limit)` | `get_run(run_id, after_event=after, event_limit=limit)`。下页取 `next_event_cursor`，还有事件看 `has_more_events`。 |
| `get_pending_questions(run_id, offset, limit)` | `get_run(run_id, question_offset=offset, question_limit=limit)`。返回 `interrupts`、`interrupt_count`、`next_question_offset` 和 `has_more_interrupts`。 |
| `list_artifacts(run_id, offset, limit)` | `query_artifacts(run_id, offset=offset, limit=limit)`，继续按条目翻页。 |
| `read_artifact(run_id, artifact_id, offset, limit)` | `query_artifacts(run_id, artifact_id, text_offset=offset, text_limit=limit)`，文本下页取 `next_text_offset`，继续条件为 `has_more_text`。 |
| 用 `get_run` 检查 Skill 版本或导入基线 | 加 `include_details=true`，读取 `skill_selection`、`skill_snapshot`、`skill_reads` 及已产生的 `import_baseline`。 |

从更早版本升级时，另外替换以下目录和上传工具。

| 脚本中的旧调用 | 替换为 |
| --- | --- |
| `list_templates` | `query_catalog({"kind":"templates"})` |
| `get_template({"template_id":"web-game"})` | `query_catalog({"kind":"templates","id":"web-game"})` |
| `list_skills` | `query_catalog({"kind":"skills"})` |
| `list_references` | `query_catalog({"kind":"references"})`，可继续传 `query` |
| `get_reference_upload_info` | `get_upload_info({"kind":"reference"})`，上传后取 `reference_path` |
| `get_project_upload_info` | `get_upload_info({"kind":"project"})`，上传后取 `upload_id`；查询已有回执可继续传 ZIP 的 `sha256` |

三个目录的列表都支持 `query` 筛选和分页。要读完整模板，传 `kind="templates"` 和 `id`，`query` 省略或传空字符串。客户端自动带上的合法分页参数（`offset ≥ 0`、`1 ≤ limit ≤ 50`）会被忽略。例如 `query_catalog({"kind":"templates","id":"web-game","offset":20,"limit":1})` 仍返回整个 `web-game` 模板。

## 给接收本说明的 Agent

本文适用于 **Windows、macOS、Linux** 上支持远程 MCP 的 Agent 客户端，包括 Codex、Claude Code、
Cursor、VS Code 的相应 Agent 模式，以及使用 MCP SDK 开发的自建 Agent。
文件名 `MCP_MAC_CODEX.md` 为兼容旧链接保留，内容已不限定 Mac 或 Codex；可以整份转交给其他 Agent。

**客户端连接时只需管理员分配的 MCP Bearer Token。** 工厂通过该令牌校验可访问的项目。
选择 `model_provider:"api-key"` 时，模型调用使用工厂服务器已配置的 **模型 API Key**。客户端无需配置或提交个人模型密钥，接入 Agent 不应向用户索要模型 API Key。

用户要求接入时，请识别当前操作系统、客户端、版本和实际执行主机，完成配置及只读验证。
保留已有模型、项目与其他 MCP 配置，仅添加或更新 `game_agent`；不修改全局审批策略。
不要为了验证连接自动创建项目、启动研发任务或调用付费模型。

> **已有工程开发**可以把要修改的原游戏链接放在 `brief` 或 `source_url`。省略制作计划时，`create_project` 会查库、尝试从支持的游戏页采集原包。普通可编辑工程只换皮或只加关卡时通常执行独立任务；需要恢复工程时，即使只换皮也可能先要求补源并走四阶段。收到 `acquiring_source` 后用完全相同的参数重查。单项任务用 `standalone_run.id` 查询 `get_run`，四阶段用项目 ID 查询 `get_project`。使用上传工程时，把明确的修改需求和 ZIP 回执一并传入。[工程导入与示例](PROJECT_IMPORT.md)

统一连接参数如下，**配置文件格式按客户端选择，不能直接跨客户端复制**：

| 参数 | 值 |
| --- | --- |
| 服务名称 | `game_agent` |
| 服务地址 | `https://pagent.ahagamecenter.com/mcp/` |
| 传输协议 | Streamable HTTP |
| HTTP 认证头 | `Authorization: Bearer <管理员提供的MCP Token>` |
| 服务端模型来源 | `model_provider: "api-key"` |
| 服务端模型示例 | `model_id: "gpt-6.2-sol"`；其他可用值查询 `get_capabilities` |
| 本地运行环境 | 原生支持远程 MCP 的客户端不需要安装本服务的 Python、DeepAgents、Multica 或游戏工程 |

接入要求是客户端能发起 Streamable HTTP MCP 请求，并携带上述认证头。
仅支持本地 STDIO、旧版 SSE 或仅支持 OAuth 登录且不能设置 Bearer 的客户端，不能仅填写 URL 就直连；
应使用其正式支持的 HTTP 适配器或支持该协议的版本。当前服务不提供 OAuth 登录，也没有单独的 `/sse` 入口。
云端 Agent 的连接和密钥需配置在实际云端执行环境；SSH、WSL、容器中的配置也应放在实际运行客户端的一端。

## 凭据与跨平台路径

管理员提供的凭据文件只有连接令牌和地址，例如：

```dotenv
GAME_AGENT_MCP_TOKEN=管理员提供的真实MCP令牌
GAME_AGENT_MCP_URL=https://pagent.ahagamecenter.com/mcp/
```

示例中文不是可用令牌。已有本人凭据可在原位置使用，文件名不限制客户端或操作系统；
更换客户端不会要求更换模型 API Key。不同使用者由管理员分配各自 MCP 身份及项目权限。

以下是本文建议的凭据位置，**不是客户端自动读取的标准目录**：

| 环境 | 建议位置 |
| --- | --- |
| macOS / Linux | `~/.config/game-agent/client.env`；也可使用用户指定的现有路径 |
| Windows 原生 | `%APPDATA%\game-agent\client.env`；PowerShell 中使用 `$env:APPDATA` |
| WSL / SSH / 容器 | 实际运行 Agent 的 Linux 环境内的路径，不能假定宿主机文件可见 |
| 云端 Agent | 平台私有密钥配置或该执行环境内可读取的凭据文件 |

接收本文的 Agent 应通过本机文件 API 读取赋值，或使用用户提供的 `GAME_AGENT_MCP_TOKEN` 环境变量。
文件读取时使用 UTF-8（兼容 BOM），按赋值解析，不执行 `.env` 里的 shell 内容。
macOS/Linux 可用 `0600` 文件权限；Windows 使用文件 ACL 控制访问，不照搬 `chmod`。
不要回显 Token、写入 URL 或项目仓库，也不要把服务器模型 Key 复制到调用方。

将凭据转换为下文对应客户端的认证设置，或者注入**该客户端进程**的 `GAME_AGENT_MCP_TOKEN` 环境变量。
保存 `.env` 文件本身不会让客户端自动加载；已打开的桌面程序也不会自动获得终端中新设的变量。
只缺 MCP 凭据时，请用户提供凭据文件位置或由管理员配置连接身份，不请求模型 API Key。

## 各客户端配置

先备份实际生效的配置，按 JSON/TOML 结构合并 `game_agent`，保留其他服务和用户设置。
下例中的变量引用不能原样作为最终 HTTP 令牌发送；配置完成后必须做后面的协议验证。
如果使用静态认证头，由本地程序读取凭据后用 JSON/TOML 序列化器写入当前用户的私有配置，
不要通过聊天复制真实值。环境变量和静态头选择一种认证来源即可。

### Codex

使用当前 Codex 环境的 `config.toml`，通常位于用户目录的 `.codex/config.toml`；
Windows 用户目录一般为 `%USERPROFILE%`，配置了自定义目录时以实际位置为准。
原生 Windows、WSL 与远程执行环境的配置位置应分别确认。

客户端进程已获得环境变量时：

```toml
[mcp_servers.game_agent]
url = "https://pagent.ahagamecenter.com/mcp/"
bearer_token_env_var = "GAME_AGENT_MCP_TOKEN"
enabled = true
startup_timeout_sec = 30
tool_timeout_sec = 60
```

等价的 CLI 登记命令见[1 分钟接入速查](#1-分钟接入速查)。

桌面进程不便注入环境变量时，可将 `bearer_token_env_var` 替换为：

```toml
http_headers = { Authorization = "Bearer <本地程序从凭据文件填入的真实MCP Token>" }
```

静态 `http_headers` 不展开 `${变量名}`。固定 Bearer 接入不使用 `codex mcp login`。
配置字段和会话内的 `/mcp` 见 [OpenAI 官方 MCP 文档](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)，登记参数可用本机 `codex mcp add --help` 核对。

### Claude Code

Claude Code 的项目配置文件为项目根目录 `.mcp.json`，合并以下条目：

```json
{
  "mcpServers": {
    "game_agent": {
      "type": "http",
      "url": "https://pagent.ahagamecenter.com/mcp/",
      "headers": {"Authorization": "Bearer ${GAME_AGENT_MCP_TOKEN}"}
    }
  }
}
```

这里的 `${GAME_AGENT_MCP_TOKEN}` 由 Claude Code 从自身进程环境读取。
若需跨项目使用，选择用户作用域，保留用户配置中的其他内容；不要将模型配置写入这个文件。
以上配置针对 Claude Code，不能据此假定 Claude Desktop 或网页连接器使用同一格式。
依据 [Claude Code 官方 MCP 文档](https://code.claude.com/docs/en/mcp)。

### Cursor

在实际用户目录的 `.cursor/mcp.json` 添加全局配置，或在项目的 `.cursor/mcp.json` 添加项目配置：

```json
{
  "mcpServers": {
    "game_agent": {
      "url": "https://pagent.ahagamecenter.com/mcp/",
      "headers": {"Authorization": "Bearer ${env:GAME_AGENT_MCP_TOKEN}"}
    }
  }
}
```

Cursor 这里使用 `${env:变量名}`，与上面的 Claude Code 写法不同。
远程 HTTP 配置不使用 STDIO 专用的 `envFile`；需让实际 Cursor 进程获得变量，
或在用户私有配置里写入静态认证头。依据 [Cursor 官方 MCP 文档](https://cursor.com/docs/mcp)。

### VS Code

使用命令面板打开目标用户或远程环境的 MCP 配置，或者编辑工作区 `.vscode/mcp.json`。
下面是 **VS Code 自身的 `mcp.json` 格式**：

```json
{
  "servers": {
    "game_agent": {
      "type": "http",
      "url": "https://pagent.ahagamecenter.com/mcp/",
      "headers": {"Authorization": "Bearer ${env:GAME_AGENT_MCP_TOKEN}"}
    }
  }
}
```

VS Code 可选择不同 Agent 执行环境。上例使用 `servers`；Copilot 的可移植配置等其他格式
可能使用 `mcpServers` 和 `${变量名}`。应按当前 Agent 实际采用的配置格式设置，不能混用。
在 SSH/容器环境运行时，令牌也须在实际连接 MCP 的环境中可用。
依据 [VS Code 官方 MCP 配置参考](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)。

### 其他 Agent 或可视化配置界面

选择“远程 MCP / Streamable HTTP”，填入统一 URL，并在 Headers 中配置
`Authorization` 为 `Bearer ` 加实际 MCP Token。如果界面有 Bearer Token 专用字段，
按该界面的要求填写，避免重复添加 `Bearer ` 前缀。

不要把 Codex 的 `http_headers`、Claude/Cursor 的 `mcpServers` 或 VS Code 的 `servers`
当成 MCP 协议强制规定的统一配置文件格式。客户端只支持 STDIO 或 OAuth 时，先确认适配能力。

### 自建 Agent：Python SDK 只读连接示例

自建客户端只需实现 MCP 初始化、工具发现和工具调用。下例适用于 Python 3.10+，
使用与本工程相同的 FastMCP 4.1.4；不需要安装整个服务器工程。
已有原生 MCP 客户端时无需安装这个 SDK。

```text
python -m pip install fastmcp==4.1.4
```

把下面保存为 `check_game_agent.py`。凭据路径从命令行传入，参数中不包含真实 Token：

```python
import asyncio
import json
import shlex
import sys
from pathlib import Path
import httpx2
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport

async def main():
    values = {}
    credential = Path(sys.argv[1]).expanduser()
    for line in credential.read_text(encoding="utf-8-sig").splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() in {"GAME_AGENT_MCP_TOKEN", "GAME_AGENT_MCP_URL"}:
            parts = shlex.split(value, comments=True)
            if len(parts) == 1:
                values[key.strip()] = parts[0]
    url = values.get("GAME_AGENT_MCP_URL", "").rstrip("/")
    token = values.get("GAME_AGENT_MCP_TOKEN", "")
    if url != "https://pagent.ahagamecenter.com/mcp" or not token:
        raise ValueError("请检查凭据文件中的 MCP 地址与令牌")
    transport = StreamableHttpTransport(url + "/", headers={"Authorization": "Bearer " + token},
        httpx_client_factory=lambda **kwargs: httpx2.AsyncClient(**{**kwargs, "trust_env": False, "follow_redirects": False}))
    # 120 秒是客户端等待单次工具响应的时间，后台任务的运行时限由服务端管理。
    async with Client(transport, timeout=120) as client:
        tools = await client.list_tools()
        caps = (await client.call_tool("get_capabilities", {})).data
        guide = (await client.call_tool("query_catalog", {"kind": "guide"})).data
        print(json.dumps({"工具数": len(tools), "server_version": caps["server_version"],
                          "project_ids": caps["project_ids"], "can_create_projects": caps["can_create_projects"],
                          "指南可读": bool(guide["content"].strip())}, ensure_ascii=False))

if __name__ == "__main__":
    asyncio.run(main())
```

macOS/Linux 示例（按实际 Python 命令调整）：

```bash
python3 check_game_agent.py "$HOME/.config/game-agent/client.env"
```

Windows PowerShell 示例（已安装 Python Launcher 时）：

```powershell
py -3 check_game_agent.py "$env:APPDATA\game-agent\client.env"
```

SDK 客户端成功不代表某个桌面 Agent 已加载该配置；还需回到目标客户端完成下面的验证。

## 验证接入成功

通过目标 Agent 的 MCP 管理界面重新连接或重新加载配置，必要时开启新会话；
不要强制终止用户其他任务。最小验收只需发现工具并调用 `get_capabilities`；项目和技能列表按需检查：

1. 完成 MCP 初始化及 `tools/list`。检查 `get_capabilities`、`query_catalog`、`get_upload_info`、
   `start_standalone_task`、`start_pipeline`、`get_run`、`answer_questions` 等工具。
2. 调用 `get_capabilities`，检查阶段、框架、项目权限和 `can_create_projects`；
   选择 `model_provider:"api-key"`、`model_id:"gpt-6.2-sol"` 只检查服务器配置，不发起付费推理。
3. 需要核对可见项目时调用 `list_projects`。空列表也可以表示接入成功，不要为测试创建项目。
4. 按需调用 `query_catalog({"kind":"skills"})` 获取工厂可用的 Skill。

工具名称可能带客户端自己的服务前缀，以实际发现的名称和 Schema 为准；不按固定工具数量判断成功。

| 现象 | 处理方式 |
| --- | --- |
| `200 text/html`，返回网页或登录页 | 检查 `/mcp/` 转发及网页认证层；HTML 不是 MCP 工具响应 |
| `404` | 检查是否启用 MCP、后端是否加载新版、转发路径是否正确 |
| 带令牌仍返回 `401` | 核对当前获发的令牌、客户端进程是否已加载新值、是否重复拼接 Bearer，以及代理是否保留 Authorization。匿名探测时的 `401` 是预期结果。 |
| `403` | 核对项目范围、原提交身份及上传权限。若尚未进入工具调用，请管理员检查入口的来源和 HTTPS 策略。 |
| 工具报告“无权访问该项目” | 使用当前身份允许的项目，或由管理员调整项目权限 |
| 上传 `413` | 文件超过服务或代理上限；核对上传大小，不能靠重复提交解决 |
| `502` / `503` | 检查入口到后端的连接 |
| TLS / DNS / 连接超时 | 检查实际执行主机的网络与证书；不关闭证书验证 |
| 配置存在但当前会话无工具 | 核对客户端、执行环境和配置作用域，重新加载连接或开启新会话 |

分别报告“配置已保存”“MCP 协议验证通过”“目标 Agent 已加载工具”，三者不能互相替代。
服务器本机通过验证不代表调用方网络已可达；不要改连调用方自己的 `127.0.0.1`。

## 工具清单

调用时以服务器实际返回的 Schema 为准。所有 `request_id` 由调用方生成并保存，
同一请求超时重试时不换标识；真正的新操作才生成新标识。

| 工具 | 必填参数 | 用途 |
| --- | --- | --- |
| `get_capabilities` | 无 | 能力、模型来源、当前身份权限；可选 `model_provider`、`model_id` |
| `query_catalog` | `kind` | `guide` 读当前接入、迁移和示例。`templates` 查模板，加 `id` 读完整模板。`skills` 查 Skill 路径、摘要和哈希，`references` 查授权资料路径。 |
| `get_upload_info` | `kind` | `project` 取工程 ZIP 上传地址，也可传 `sha256` 查已有回执。`reference` 取参考文件上传地址。正式工作台另提供 `browser_upload_url`。 |
| `inspect_project_import` | `upload_id` | 检查已上传工程的根目录、引擎和可编辑范围，有多个候选时加 `project_root`。 |
| `list_projects` / `get_project` | 后者 `project_id` | 授权项目，计划摘要、全流程状态与发布结果 |
| `create_project` | `request_id`、`name` | 保存需求、引用、模型配置及可选完整 `production_plan` |
| `start_pipeline` | `project_id`、`request_id` | 一次开始原型、美术、代码、测试四阶段 |
| `get_run` | `run_id` | 状态、模型、摘要、待答问题及控制目标。完成的独立任务还含 `delivery` 下载清单。可传 `after_event` 查增量事件，或传 `question_offset` 翻页。 |
| `answer_questions` | `run_id`、`answers`、`request_id` | 将答案交给原 DeepAgents 继续执行 |
| `cancel_task` / `resume_task` | `target`、`request_id`；恢复可选 `model_provider`、`model_id` | 传回原 `control_target`，取消或恢复指定轮次的运行或全流程。 |
| `query_artifacts` | `run_id` | 列出产物、大小、SHA-256 和下载地址。加 `artifact_id` 校验文件，并可分页读取文本。 |
| `start_image_job` / `get_image_job` | `request_id`、`prompt`；查询用 `job_id` | 直接生成或编辑一张图，不改工程；完成后领取 PNG |
| `publish_project` | `project_id`、`slug`、`request_id` | 将验收通过的构建发布到独立网页路径 |
| `preview_skill_selection` | `project_id`、`stage` | 只读预览建议技能和能力限制。独立任务可传 `execution_mode="standalone"` 和本次 `prompt`。 |
| `start_standalone_task` | `project_id`、`request_id`，以及自然语言 `prompt` 或明确的 `stage` | 在副本工作。只给原话时自动选阶段和 Skill，明确阶段时直接启动，也可指定 Skill。 |
| `start_stage` | `project_id`、`stage`、`request_id` | 手动推进正式工作区中的一个阶段。 |
| `apply_unity_web_replacements` | `project_id`、`request_id`、`plan_reference` | 把交接清单指定的资源写回已授权的 Unity 验收项目。多个数据入口时再指定 `data_path`。 |
| `confirm_stage` | `project_id`、`stage`、`run_id`、`request_id` | 验收 `requires_confirmation=true` 的手动正式阶段，可选 `note`。 |

阶段固定为 `prototype`（原型定义）、`art`（美术资源）、`code`（代码与集成）、
`test`（测试验收）。品类、框架、Skill 与模板从服务器查询，不能根据名字猜测可用值。
列表通常使用 `offset`、`limit`，每页最多 50 项；以 `next_offset` 和 `has_more` 翻页。
读取事件时，将 `next_event_cursor` 作为下次 `after_event`。文本正文按字符分页，每次最多 16000 字，下页从 `next_text_offset` 开始。

支持 MCP Resources 的客户端也可以读取 `game://catalog/templates` 和 `game://catalog/skills` 查看目录首页，通过 `game://catalog/templates/web-game` 读取该模板全文。返回 `has_more=true` 时用 `query_catalog` 翻页。仅支持 Tools 的客户端可用 `query_catalog` 完成相同操作。

## 用 API Key 模型完成一次完整制作

游戏面向玩家的文案默认使用英文，包括菜单、按钮、教程和文字贴图；中文需求描述不会自动将游戏设为中文。
如需中文或其他语言，在项目需求中明确指定即可。Agent 沟通、阶段报告、代码注释和日志仍使用中文。

只在用户提出实际研发任务后执行。用户指定已有项目时，先用 `get_project` 查看状态，
不要每次对话都重新创建。下面是新建项目的完整流程，无需用户分别输入四次提示词。

### 1. 读取模板并整理输入

先调用 `query_catalog({"kind":"templates"})` 列出可选模板，再把选中的 ID 传给同一工具。通用 H5 模板可按下例读取。要保留原游戏表现制作 LUDO，可选 `ludo-classic` 并核对模板的参考资料。

```json
{"kind":"templates","id":"web-game"}
```

从返回模板复制以下字段作为 `create_project` 的参数基础：

```text
name, brief, genre_id, framework_id, knowledge_paths, references,
model_provider, model_id, production_plan
```

再加入新的 `request_id`、修改项目名称和用户需求。不发送模板顶层的 `schema_version`、
`id`、`description`；它们不是创建参数。`production_plan.template_id` 保留即可。
接口没有顶层 `template_id` 自动合并功能，客户端负责把确认的完整模板传入并保存原请求，
避免断线重试时读取了新版模板、改变原先的执行内容。
`get_project` 返回的计划是摘要，不含完整阶段提示词，不能用它代替保存的原始创建配置。

`brief` 支持文字或结构化对象。以下是需要合并到模板的需求示例，**不应替代完整模板**：

```json
{
  "request_id": "create-amber-001",
  "name": "琥珀商路",
  "brief": {
    "name": "琥珀商路",
    "genre": "轻量经营与路线策略",
    "platform": "手机与电脑浏览器，支持触摸和鼠标",
    "engine": "Canvas 2D · Web / H5",
    "audience": "休闲策略玩家",
    "cycle": "可试玩版本并部署到独立路径",
    "idea": "在城镇之间运输商品，根据价格、距离和事件选择商路，赚取金币升级商队。",
    "scope": "完整贸易循环、引导、存档、移动动画、音效开关与响应式布局"
  },
  "model_provider": "api-key",
  "model_id": "gpt-6.2-sol"
}
```

新项目默认使用 `model_provider:"api-key"`、`model_id:"gpt-6.2-sol"`，这两个字段可以省略。
`api-key` 使用服务器 `backend/.env` 配置的 API Key，调用方不需要提供或配置自己的模型密钥。
需要其他模型时显式指定模型参数；新项目显式选择 `codex-login` 才会使用服务器的 Codex 登录。
调用方 Agent 自己使用什么模型与服务端执行模型独立。启动阶段继承项目设置，恢复旧任务默认沿用上次选择。用户要求换模型时，`resume_task` 接受与启动阶段相同的模型来源和 ID。
跨版本重试时，复用原 `request_id` 和已保存的模型选择。新建另一项目时使用新的 `request_id`。
不要将 OpenAI API Key 填进 MCP Token、需求文本或工具参数。

统一美术要求写在 `production_plan.art_requirements`，例如明确：保留哪些原棋盘、棋子、
布局和动画，只替换哪些贴图，必须使用哪些参考素材。四阶段 `prompt` 沿用模板并按需求调整，
保留构建、测试、交付和美术证据要求。需要额外美术 Skill 时先调用 `query_catalog({"kind":"skills"})`，
把真实路径加入 `production_plan.stages.art.skill_paths`；`skill_mode:auto` 表示在自动路由上补充。
`manual` 只使用显式列表，空列表不会自动选技能。可以在启动前 `preview_skill_selection`。

参考文件、知识与 Skill 的路径含义不同：

- `references` 填 `query_catalog({"kind":"references"})` 或上传结果返回的服务器资料引用。
- `knowledge_paths`：服务器知识库路径；保留模板值或使用实际发现的路径。
- `skill_paths` 填 `query_catalog({"kind":"skills"})` 返回的服务器 Skill 路径。

若文件仅在调用方电脑上，先上传再填写 `references`；`/Users/...`、`/home/...` 或 `C:\Users\...` 都只是本机路径，无法传递文件内容。

### 上传本机参考文件

上传需 `can_create_projects:true`。先调用 `get_upload_info({"kind":"reference"})`，检查地址、最大文件大小和允许类型。
向其返回的 `/mcp/references/upload` 发出携带相同 Bearer 的 HTTP POST：
`filename` 与 `request_id` 放查询参数，正文是原始文件字节，不是 JSON 或 multipart。
当前 ZIP 上限 64 MiB，UTF-8 文本 2 MiB，PNG/JPEG/WebP/GIF 图片 10 MiB，
每个客户端的参考资料和工程 ZIP 分别有 10 GiB 累计额度。返回的 `max_client_bytes` 给出该类额度，`max_bytes` 给出该类单文件总上限。

MCP 工具和本机上传脚本可能使用不同的网络出口。遇到 HTTPS 握手重置时，在同一台电脑打开[浏览器上传页](https://pagent.ahagamecenter.com/tools/game-upload/index.html)，选择文件用途并点击「只检查连接」。显示 Bearer 认证响应后，在页面输入已配置的 MCP Token、选择文件并上传。工程 ZIP 的回执含 `upload_id`，参考资料的回执含 `reference_path`。依据已有任务决定后续操作。使用相同文件重试时沿用原 `request_id`。

可用浏览器访问[健康检查](https://pagent.ahagamecenter.com/api/health)。浏览器、桌面客户端与终端可能采用不同的代理或网络权限，请在各自环境中核对连接。记录客户端时间、时区和具体错误，以便与服务端核对。收到工厂的 HTTP 401 或 403 表示该请求的 TLS 握手已经成功。

**检查使用 curl 的自动任务**：下载最新的[工厂 curl 工具](https://pagent.ahagamecenter.com/tools/game-upload/factory_curl.py)，在报错的终端运行 `python factory_curl.py`（也可用 `py -3` 或 `python3`）。默认发送空 POST 核对 401 认证响应。所有平台均只直连，不读取 curlrc，不回退到系统代理，保留证书验证。提交工程可追加 `--zip "<原 ZIP 路径>" --request-id "<原上传标识>"`；凭据从 `GAME_AGENT_MCP_TOKEN` 读取，成功后核对文件回执。

下面的 Python 示例只直连并校验证书。保存为 `upload_game_reference.py`，依次传入本机文件路径、凭据文件路径和本次上传标识。第四个参数默认是 `reference`，传 `project` 可上传原工程 ZIP。

```python
import json
from urllib.error import HTTPError
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
import shlex
import sys
from pathlib import Path
from urllib.parse import urlencode

source = Path(sys.argv[1]).expanduser()
request_id = sys.argv[3]
kind = sys.argv[4] if len(sys.argv) > 4 else "reference"
endpoint = {"project": "projects/upload", "reference": "references/upload"}[kind]
credential = Path(sys.argv[2]).expanduser()

# 仅解析凭据赋值，不执行文件中的 shell 内容，也不打印原文。
values = {}
for line in credential.read_text(encoding="utf-8-sig").splitlines():
    if line.strip() and not line.lstrip().startswith("#"):
        key, separator, value = line.partition("=")
        if separator and key.strip() in {"GAME_AGENT_MCP_TOKEN", "GAME_AGENT_MCP_URL"}:
            parts = shlex.split(value, comments=True)
            if len(parts) == 1:
                values[key.strip()] = parts[0]
expected = "https://pagent.ahagamecenter.com/mcp"
if values.get("GAME_AGENT_MCP_URL", "").rstrip("/") != expected:
    raise ValueError("请核对凭据文件中的服务地址")
token = values.get("GAME_AGENT_MCP_TOKEN", "")
if not token or not source.is_file():
    raise ValueError("缺少有效令牌或待上传文件")

# 禁用代理并拒绝重定向，使令牌与文件仅发送到已校验的服务地址。
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

query = urlencode({"filename": source.name, "request_id": request_id})
opener = build_opener(ProxyHandler({}), NoRedirect())
with source.open("rb") as body:
    req = Request(f"{expected}/{endpoint}?{query}", data=body, method="POST",
                  headers={"Content-Type": "application/octet-stream",
                           "Content-Length": str(source.stat().st_size)})
    req.add_unredirected_header("Authorization", "Bearer " + token)
    try:
        with opener.open(req, timeout=900) as response:
            print(json.dumps(json.load(response), ensure_ascii=False, indent=2))
    except HTTPError as error:
        raise SystemExit(f"服务返回 HTTP {error.code}，请保留上传标识并核对响应。")
```

macOS/Linux 调用示例：

```bash
python3 upload_game_reference.py "$HOME/Downloads/棋盘参考.png" "$HOME/.config/game-agent/client.env" upload-board-001
```

Windows PowerShell 调用示例：

```powershell
py -3 upload_game_reference.py "$env:USERPROFILE\Downloads\棋盘参考.png" "$env:APPDATA\game-agent\client.env" upload-board-001
```

上传结果中的 `reference_path` 放入 `create_project.references` 数组，多文件分别上传。
此接口与 MCP 共用身份，返回的路径不等于公共下载地址，也不会将上传文件变成可执行 Skill。
若服务仍未提供上传工具，报告服务版本缺项，不能改用无鉴权的旧 REST 接口绕过访问控制。

### 2. 创建并启动

确认完整配置中有 `production_plan.stages` 的四个阶段，并设置：

```json
{
  "autonomous": false,
  "auto_publish": true,
  "publish_slug": ""
}
```

这些字段位于 `production_plan` 内。`autonomous:false` 仍连续执行四阶段；只是遇到
缺失信息时暂停向用户提问。只有用户明确授权问题由 Agent 自行决定时才设 `true`。
自动决策不替代构建、测试与最终产物验证。

`auto_publish:true` 表示验收通过后发布可试玩网页；用户授权“制作并部署”已包含此操作。
`publish_slug` 留空使用独立项目 ID，也可使用确认的 3–64 位小写字母、数字、连字符路径名，
首尾不能是连字符。先把需求、模型、美术与发布配置整理完整；用户已有明确授权时直接执行，
不要因为工具叫 `start_pipeline` 再加一次确认流程。

调用 `create_project` 并从返回 `id` 保存 `project_id`，然后调用 `start_pipeline`：

```json
{
  "project_id": "example-project",
  "request_id": "start-amber-001"
}
```

创建只保存项目，启动才开始调用模型。所有示例标识只供说明，真实新操作生成新 UUID 等标识；
示例中的 example-project、example-run 要换成真实回执里的 ID。请求标识允许字母、数字和 `_ . : -`，最长 128 位。保存完整创建参数、每次操作标识和返回 ID，
让新会话或断线后能继续原任务。

### 3. 查看进度并转交待答问题

用 `get_run.activity.phase`、`elapsed_seconds`、`last_activity_at` 汇报当前操作、耗时和最近活动时间。执行中进度可以为 `null`。若旧下载链接已撤回，用同一 `run_id` 重新调用 `query_artifacts`，按新回执的 ID 和 SHA-256 取净化版本。更多字段见 [统一接入说明](MCP.md#4-轮询与-human-in-the-loop)。

这里使用 MCP 工具返回的业务状态和问题 ID，不要求客户端实现专用弹窗或 MCP Elicitation。
调用方 Agent 可以在自身对话中向用户提问，再调用 `answer_questions`；用户也可以在服务网页回答。

定期 `get_project(project_id)`，从 `pipeline.current_stage`、`pipeline.run_id` 找当前阶段。
启动瞬间运行标识可能还没有写入，稍后再查，不要另起一份阶段任务。

调用 `get_run(run_id)` 查看状态、实际模型、选中的 `skill_paths` 和待答问题。运行中可按 `poll_after_seconds` 建议的间隔查询。需要核对 Skill 版本、读取记录或导入基线时，加 `include_details=true`。

**如果同事已有“每 15 分钟检查工厂产出”的定时任务**，保留原项目和运行 ID，把轮询步骤更新为：

1. 全流程用 `get_project(project_id)` 读取 `stages[].run_id`。逐一检查尚未交付完毕的阶段，两次轮询之间已经完成的阶段也要检查。独立任务直接使用启动回执中的 `id`。
2. 每个运行分别保存事件游标。首次取 `get_run(run_id, after_event=0, event_limit=50)`，已有 2.x 游标可沿用它的数值。处理本页后保存 `next_event_cursor`，有 `has_more_events` 就继续翻页。摘要里的 `event_cursor` 表示整个运行的最新位置，直接跳到它会漏掉当前页后面的事件。
3. 每轮用 `query_artifacts(run_id, offset=0, limit=50)` 检查产物。`has_more` 为真时用 `next_offset` 取完本轮各页。预览转正式时清单可能重排，下轮从头列出。按 `(run_id, id, sha256)` 识别新文件，认证下载并校验后再记为已交付。同一文件的 `preview` 标志变化时更新交付状态。运行刚结束时也检查一次清单。

| 状态 | 含义与后续操作 |
| --- | --- |
| `queued` / `running` | 后台执行中，继续查询 |
| `awaiting_input` | 所有模式都按实际问题补充信息，收齐答案后调用 `answer_questions`。 |
| `awaiting_confirmation` | 查看 `get_run.requires_confirmation`。只有它为 `true` 的手动正式阶段需要人工验收并调用 `confirm_stage`。全流程会自动验收，客户端按 `poll_after_seconds` 回查 `get_project` 查看下一阶段。 |
| `completed` | 当前运行已完成，全流程结束以 `get_project.pipeline.status` 为准。 |
| `failed` | 查看错误与事件，修复原因后恢复 |
| `cancelled` | 已取消，不能当作通过验收 |
| `interrupted` | 服务中断留下的运行，需要显式恢复 |

`get_capabilities` 返回 `requires_human_confirmation=false`，表示没有全局的逐阶段人工验收要求，各模式的验收规则见同一响应中的 `stage_confirmation`。`awaiting_input` 时 `get_run.requires_input` 为真，包括全流程中确实需要补充资料或决定的情况。`interrupts` 的每项字段如下。

```text
id                    当前待答问题的原始标识
value.kind            问题类型
value.question        需要补充或确认的具体内容
value.context         提问背景
value.options         可选答案（可能为空）
```

将问题和必要背景交给用户，不展示为“执行失败”。用户此前已经明确的信息可以直接引用；
尚无授权的偏好应交给用户决定。`get_run` 默认返回前 20 项，`interrupt_count` 是问题总数。
`has_more_interrupts` 为真时，把 `next_question_offset` 传给同一工具的 `question_offset`，按需设置 `question_limit`（1–50）。收齐当前全部答案后调用 `answer_questions`：

```json
{
  "run_id": "example-run",
  "request_id": "answer-amber-001",
  "answers": {
    "替换为真实interrupt.id": "采用已确认的原游戏棋盘布局，仅替换目标贴图，保留棋子移动和掷骰动画。"
  }
}
```

`answers` 的键必须是当前全部待答项的原始 `id`，每个值是非空字符串、最多 12000 字。
有多个问题就全部提交，不能用自编的 `question_1` 或问题标题作键。
先检查用户是否已在网页作答；状态已变化时刷新后继续，不提交旧问题的新答案。

服务端会用 `Command(resume=...)` 恢复原 DeepAgents 检查点，保持同一 `run_id`，
随后继续全流程。按原运行 ID 查询进展即可。
答复超时则使用原 `request_id` 和同一份答案重试，不凭超时断言服务器未收到。

### 4. 完成、停止或恢复

`get_project.pipeline.status` 为 `completed` 后检查 `publication`。
自动发布成功时向用户返回实际 `publication.url`；若是相对路径，用
`https://pagent.ahagamecenter.com` 补全，并测试是否能打开。
这是本服务 `/games/<slug>/index.html` 下的试玩网页，不表示发布到应用商店。
`auto_publish:false` 时流程完成不会有自动发布结果；用户授权发布后可调用：

```json
{
  "project_id": "example-project",
  "slug": "amber-caravan-new",
  "request_id": "publish-amber-001"
}
```

以上为 `publish_project`。发布会核对最终源码、资源、测试与构建证据，不绕过验收；
不覆盖其他项目使用的路径。没有发布结果时不能仅根据约定路径猜出一个链接声称成功。

用户要求停止整个流程时，取 `get_project(project_id).control_target`，原样传给 `cancel_task`，并附本次 `request_id`。用户要求从失败、取消或中断处继续时，重新读取当前目标，用 `resume_task` 提交这次新的恢复操作。真正的待答问题使用 `answer_questions`。断开客户端后工厂仍会继续执行，重新连接后可用原 ID 查询。

可以直接说“用服务器 API Key 的 GPT 6.2 Sol 接着这次 Claude 运行，沿用已生成的贴图”。客户端先查素材所属运行的 `get_run`，将最新 `control_target` 传给 `resume_task`，另加 `model_provider="api-key"`、`model_id="gpt-6.2-sol"` 和新 `request_id`。同一运行保留检查点、工程副本和已有产物。只传模型 ID 时沿用原来源。若目标为流水线，此选择仅应用于当前恢复的阶段。可用 `get_capabilities().workflow_features.resume_model_selection` 确认服务支持，也可刷新客户端的工具列表。

### 用自然语言执行独立任务

同事可以直接说“这个项目只换皮，保留原玩法和动画”。已接入的 Codex 或其他 MCP 客户端优先使用 `start_standalone_task`，从当前对话或 `list_projects` 找到项目，自行生成请求标识，并传入用户的需求原文。多个项目均符合时才询问用户指哪个。新项目先通过 `create_project` 建立工作区，开发本地原工程时先导入 ZIP。

```json
{
  "project_id": "example-project",
  "request_id": "sugarcane-art-01",
  "prompt": "这个项目只换皮，保留原玩法和动画。"
}
```

同一入口支持全部四个独立阶段。“给前三关出一份数值设计稿”进入策划，“替换贴图并保留动画”进入美术，“新增暂停和继续按钮”进入开发，“验证换皮后动画是否掉帧”进入测试。服务端按本次交付目标选择阶段与已安装的 Skill，分派和执行均继承项目模型配置。可用目录见 `get_capabilities().standalone_tasks`。

对于已导入的静态原包，可说“只在工厂浏览器试玩原包，分别打开外壳和内层游戏页，保留游戏文件，只给我报告”。返回 `runtime_only=true` 表示使用平台浏览器取证，原包无需自带 Node 测试或验收脚本。复测刷新存档时要求在同一浏览器会话中操作、刷新并对照结果。完整工程 ZIP 走工程上传入口，可保留原包中的 `.htaccess`。

收到 `routing` 时，客户端按 `poll_after_seconds` 用相同标识、原文和参数自动重试。收到 `started=true` 时，用 `stage`、`routing_reason`、`skill_paths` 告诉用户实际选了什么。收到 `needs_clarification` 时转述返回的问题，补充后用新标识提交完整需求。`requires_pipeline` 表示需求涉及完整流程或实际发布，交由相应入口承接。`routing_failed` 附带失败原因，处理后用新标识重新分派。

服务端为每次独立运行复制当前源码和美术，支持原项目正在运行或旧验收未通过。复制时遇到输入变化而失败，可用 `get_run` 返回的 `control_target` 调 `resume_task` 重试取一致副本。
以启动回执的 `id` 调用 `get_run`。遇到 `awaiting_input` 用 `answer_questions` 补充。运行中通过 `query_artifacts` 领取已生成的预览。独立运行完成后，通过 `get_run.delivery.items` 直接下载；沿用原 `request_id` 和原参数重试 `start_standalone_task` 时，回执也会附上相同清单。
对已导入的 ZIP 工程，独立美术、编码和常规测试还交付 `releases/modified-project.zip` 和 `evidence/import-changes.json`。只读试玩交付报告。需要合入原项目时使用改后的工程 ZIP。

已明确阶段时继续用 `start_standalone_task`，显式传 `stage`（`prototype`、`art`、`code`、`test`），直接在副本执行，可选配 `skill_paths`、`skill_mode` 或模型。只读试玩可给独立测试传 `runtime_only=true`。例如：

```json
{"project_id":"example-project","stage":"art","prompt":"只替换棋盘贴图，保留棋子移动动画。","request_id":"board-art-01"}
```

正式四阶段连跑使用 `start_pipeline`。需要手动推进正式工程时，用 `start_stage` 启动指定阶段，等 `get_run.requires_confirmation=true` 后核对产物并调用 `confirm_stage`。

## 重试规则

**取消与恢复。** 对一次运行先读 `get_run`，对整个流程先读 `get_project`。两者都返回顶层 `control_target`。`kind="run"` 只影响该次运行，`kind="pipeline"` 会影响整条流水线。当流水线接管了一个阶段，`get_run` 返回的流水线目标还含该步骤的 `run_id` 和 `run_attempt`。核对作用范围，原样复制整个对象。`control_target=null` 表示该记录当前没有可操作的目标。

例如，若 `get_run` 返回 `{"kind":"run","run_id":"art-demo","attempt":2}`，则本次 `cancel_task` 的参数是：

```json
{"target":{"kind":"run","run_id":"art-demo","attempt":2},"request_id":"cancel-art-002"}
```

发送前保存 `target` 和 `request_id`。首次受理返回 `replayed=false`。网络超时后原样重发，命中已有收据时返回 `replayed=true` 和当前状态，`affected_target` 标明原请求针对的目标。旧请求首次到达时若轮次或步骤已经改变，服务会拒绝。用户明确提出新的停止或恢复意图时，才重新查询目标并生成新的标识。旧客户端没有保存请求标识或原目标时，先查询实际状态，再决定是否需要新的操作。

每次业务操作保存 `request_id` 与完整参数。网络超时、重连后复用原标识和同一参数，
服务会返回原操作对应的当前结果；相同标识配不同参数会报错。
这同样适用于上传、开始／取消／恢复全流程、回答、手动确认与发布。
真正的新请求、修改后的回答、失败后再次恢复才使用新标识；不要对所有操作复用一个 ID。

服务重启后活动运行会显示 `interrupted`，需要显式恢复；待答问题仍可在网页或 MCP 中处理。
模型工具已写入的文件不会因为失败自动回滚，恢复也不是对全部外部副作用的“恰好一次”保证。

## 产物交付到调用方

**下载图片、审图或终端遇到 TLS 重置和 curl 000 时，优先直接通过 MCP 取原图。** 普通轮询不带图片。3.2.1 起，`get_capabilities().workflow_features.inline_image` 为真时，请使用以下调用，每次取一张，无需另发 HTTP GET，无需终端令牌。

- 单图作业使用原提交身份调用 `get_image_job({"job_id":"完整作业ID","inline_image":true})`。
- 工单先用 `query_artifacts({"run_id":"运行ID","generated_images_only":true})` 取得清单，再逐张调用 `query_artifacts({"run_id":"运行ID","artifact_id":"产物ID","inline_image":true})`。已保存的失败工单图片也能领取。

工具返回原图的 MCP 图片块。需要存盘时，让客户端程序直接解码 `content` 中 `type=image` 的 `data`，用结构化回执核对 `sha256` 和字节数（单图 `bytes`，工单 `size`）。支持代码模式的客户端可在同一段代码中把原始结果交给本地文件工具。不要让模型转抄编码，不要把聊天预览或缩略图当成已保存的原图。只有本机文件写入并校验通过才能报告下载成功。

已配置工厂 MCP 的 Codex CLI 也可用[原图保存脚本](https://pagent.ahagamecenter.com/tools/game-download/mcp_save_images.py)，例如 `py -3 mcp_save_images.py --out "D:\GameArt" --jobs 完整作业ID1 完整作业ID2`。下载整批工单生成图时把 `--jobs ...` 换成 `--run 运行ID`。服务别名不同可加 `--server 别名`。脚本使用本地 Codex 的 MCP 配置，无需自行查找密钥。不会发起模型对话。

单图与工单编号不可互换。直接取图限每张 8 MiB，支持 PNG、JPEG、WebP 和 GIF，与 `temporary_download` 互斥。普通下载链接仍可用。

**如需另走 HTTP 且终端没有令牌**，让客户端调用 `query_artifacts({"run_id":"example-run","generated_images_only":true,"temporary_download":true})` 取已生成的图片。失败任务也可取件，`get_run.artifact_access.generated_image_count` 给出已保存的生成图数量。查询其他产物时去掉 `generated_images_only`，也可指定 `artifact_id`。单图作业完成后用 `get_image_job({"job_id":"example-job","temporary_download":true})`。

逐项将 `download_headers` 原样用于本工厂同源 `download_url` 的 GET 请求。此时不再附带 Bearer，不跟随重定向。不要将临时头写到 URL、命令行、聊天或日志里。核对大小和 SHA-256，按 `next_offset` 翻页时保留原筛选。临时头只用于本文件，5 分钟后或服务重启后可重新查询。无需读取他人的令牌或重新生成图片。

在普通浏览器打开[生成图取件页](https://pagent.ahagamecenter.com/tools/game-download/index.html)。工单生成图可登录工作台后输入运行 ID。单图作业请选择“MCP 单图作业”，输入完整作业 ID 和原提交方本人的 MCP 令牌。也可先点“只检查连接”进行无凭据检查，健康检查应返回 200，MCP 和单图入口应返回 401。浏览器也无法访问时，可由有权限的同事转交实际 ZIP 文件。按包内的 `SHA256SUMS.txt` 核验后继续处理本地原图，不用重跑任务或在聊天中传递令牌。

普通运行产物和 Unity 回执按项目授权。单图查询和下载还要求原提交身份，关联项目时仍需该项目权限。恢复原包和可编辑基线下载需要原提交身份且仍有创建权限。全项目令牌不能代领这些私有文件。
只给已确认的工厂 HTTPS 地址发送 Bearer，遇到跨域跳转停止并核对地址。不要将其带到游戏链接、外部下载站或第三方模型地址。

已完成的独立任务，优先使用 `get_run({"run_id":"example-run"})` 返回的 `delivery`。从 `items` 按文件用途选取交付件，按 `method:"GET"` 请求它的 `download_url`，遵照 `authentication` 携带当前 MCP Bearer，并核对下载字节数 `size` 和 `sha256`。已有运行 ID 即可领取，工程 ZIP 可直接保存到本机。

清单最多 8 项，按主工程 ZIP、其他交付 ZIP、阶段报告或美术清单、常规文件的优先级排列。若 `delivery.has_more=true`，用 `query_artifacts(run_id, offset=0)` 读取完整目录第一页，再按其 `next_offset` 翻页。需要从完整目录看文件详情时，给同一工具传 `artifact_id`。读取长文本时，按 `has_more_text` 和 `next_text_offset` 传下一页的 `text_offset`。二进制文件使用
返回的 `download_url` 下载。未请求临时头时附带同一 Bearer 令牌。下载程序直接从本机凭据文件
读取令牌，不把令牌放入 URL、命令参数或聊天内容。

将下载文件存入用户指定的项目目录，使用产物 ID 或经过校验的文件名，避免把服务器返回的
路径直接当作任意本机写入路径。按返回的 `sha256` 核对下载内容，向用户说明本机文件位置。
服务器绝对路径或服务器工作区不会自动同步到调用方；下载目标使用当前操作系统的本机路径。

## 换人或更换设备

一人一份凭据。新同事使用新身份，不沿用发件人的文件；本人更换设备时，由管理员确认原凭据是否仍有效。令牌丢失、暴露或人员离开时，通知管理员撤销旧授权；只删除本地文件不能使令牌失效。

排查时只提供客户端、发生时间和时区、HTTP 状态码、工具名及脱敏错误。管理员维护服务参见[服务端身份配置](MCP.md#身份配置)。接入者不需要登录服务器、运行签发命令或重启服务。
