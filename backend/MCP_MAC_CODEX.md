# 游戏研发 MCP 通用接入与使用说明

适用于 macOS、Windows、Linux 和支持 Streamable HTTP 的 Agent。文件名沿用旧名称。已配置的同事直接重连并刷新工具目录，按本文后半部分迁移到 4.0。

## 1 分钟接入速查

**首次接入**只需要这份说明和管理员私下发给你本人的 `.env` 凭据文件。不需要服务器账号、网站密码或模型 API Key。请把文件放在运行客户端的机器上、项目仓库之外。不要把文件内容贴进会话、群聊或工单。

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

**已配置过 MCP 的同事**可以在能访问文件的电脑上直接说「把下载目录里的 game.zip 传给游戏工厂，只检查能否导入」或「把 cover.png 和要求.md 当参考资料上传，把两个引用路径给我」。工程和参考资料均支持[临时上传授权](#上传与补件)，无需重填长期 Token。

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

## 游戏研发 MCP 4.0 接入与操作

服务地址为 `https://pagent.ahagamecenter.com/mcp/`，协议为 Streamable HTTP。复用已有 `GAME_AGENT_MCP_TOKEN`，断开重连并刷新工具目录。调用 `get_capabilities({})` 核对 `server_version`、项目范围和 `can_create_projects`，再用 `query_catalog({"kind":"guide"})` 读取本说明。模型默认使用服务器 API Key，无需另交模型密钥。

**本次升级移除了旧入口。** 旧脚本中的 `create_project`、`start_pipeline`、`start_standalone_task` 改为一次 `submit_task`。旧项目续做传 `project_id`，旧运行查结果仍用 `get_run`。不要再传 `execution_mode`、`production_plan`、分阶段确认或自动发布设置。由客户端保留用户原话及明确的限制，通常不传 `stage`，也不要把示例中的模型、引擎、Skill 当成必选条件。

## 将自然语言交给工厂

每次新需求使用新的 `request_id`。先记录返回的 `task_id`，随后用 `get_task({"task_id":"<返回值>"})` 查看受理结果。首次返回只表示任务已保存。用户只要取包、建档或询问状态时，不替用户发起制作。

| 用户意图 | 发送给 submit_task 的参数示例 |
| --- | --- |
| 从零制作 | `{"request_id":"star-01","name":"星星挑战","prompt":"做一个点星星得分的手机小游戏，带重新开始按钮"}` |
| 接上次版本 | `{"request_id":"star-02","project_id":"<项目ID>","prompt":"再加一关，保留第一关玩法和动画"}` |
| 只换皮 | `{"request_id":"skin-01","project_id":"<项目ID>","prompt":"主角换成熊猫，保留动作和 UI，背景只用上传的图","references":["<reference_path>"]}` |
| 组合需求、免测 | `{"request_id":"change-01","project_id":"<项目ID>","prompt":"换成日落主题，连续得分加成，打包，不运行测试","execution":{"verification":"none"}}` |
| 仅分析或测试 | `{"request_id":"check-01","project_id":"<项目ID>","prompt":"只检查手机和电脑能否试玩，输出问题清单，不改工程"}` |
| 链接取包 | `{"request_id":"fetch-01","source_url":"https://example.org/game/","prepare_only":true,"prompt":""}` |
| 链接直接制作 | `{"request_id":"link-01","source_url":"https://example.org/game/","prompt":"基于这个游戏换皮，丰富关卡并测试"}` |
| 上传工程制作 | `{"request_id":"zip-01","source_import":{"upload_id":"<上传ID>","project_root":""},"prompt":"基于上传工程修改计分并保留原动画"}` |

- `project_id`、`source_url`、`source_import` 三选一。都省略时按新项目受理。参考链接仅写在原话里并说明用途。单独裸链接只准备工程。已有同一工程时用已有项目或回执，无需重传。仅建档也可传 `prepare_only:true`。准备完成返回 `phase:"prepared"` 和项目编号，无需等待运行编号。
- 开始制作后，`understanding`、`goals`、`stage` 显示工厂理解。工程换皮还要集成改动时可归入代码任务，同一运行可用美术和开发工具。按用户禁令、读写范围和检测到的引擎约束工具。明确要求只用现有图时可同时设 `image_budget:0`。
- 默认推荐少量 Skill，执行中按分类查找并按需阅读。指定时先查 `query_catalog({"kind":"skills"})` 再传 `skill_paths`，排除项用 `excluded_skill_paths`。不要把全库填入任务。模板参数查 `query_catalog({"kind":"templates","id":"web-game"})`，按需取用。
- 指定模型可传 `"model_provider":"api-key","model_id":"gpt-6.2-sol"`，可用项以本机服务返回为准。只有用户明确要求并且服务支持时才选 Codex CLI。任务生图默认预算为 20 次网关请求，主任务和子任务共享，重试或回退产生新请求也占用额度，裁切不计。恢复沿用计数，超额由用户决定是否追加，自主运行也不能代答。单图任务另走独立接口。
- 多版本目标放进同一次提交的 `execution.milestones`，最多 12 项，例如 `{"milestones":[{"name":"R1","request":"替换主角","requirements":["保留跑动动画"]},{"name":"R2","request":"加入第二关"}],"verification":"basic"}`。复用已有清单可设 `execution.baseline_mode="reuse"` 并填工程内 `baseline_path`。用最新的项目版本接着做，明确从旧版分支时指定同一项目的 `base_run_id`。并发修改产生版本冲突时先核对 `get_project` 的 `current_version`。

## 上传与补件

工程 ZIP 仅用 `kind:"project"`，上限 500 MB（500,000,000 字节）。拿到回执后用 `inspect_project_import({"upload_id":"<上传ID>"})` 检查。如 `needs_root:true`，从 `candidates` 选取真实根目录并复查，最终把根目录传入 `source_import.project_root`。根目录就是压缩包顶层时填空字符串。参考图、交接包和文档用 `kind:"reference"`，在任务中传入 `references` 数组，单图用 `reference_paths`。仅上传时到回执为止。

1. 确认 `can_create_projects:true`。在能读取原件的客户端计算原始字节数和 SHA-256。若当前会话读不到文件，请在文件所在设备的已接入客户端执行。服务器无法读取另一台电脑上的本地路径。
2. 调 `get_upload_info`，传 `kind`、`temporary_upload:true`、`filename`（仅文件名）、`size_bytes`（整数）和 `sha256`（64 位十六进制）。可省略 `request_id`，服务端按同一文件稳定生成。若返回 `matched_upload` 对象，核对后直接复用回执。
3. 需要传文件时，只向已配置工厂同源的 `url` 发送 HTTP POST。将响应的 `filename` 和 `request_id` 编码为查询参数，带 `upload_headers` 中的 `X-MCP-Upload`，设 `Content-Type: application/octet-stream`，正文直接发送文件字节。禁止附加 Bearer 或跟随重定向。核对回执的 `bytes`、`sha256` 和对应的 `upload_id` 或 `reference_path` 后再报告成功。
4. 终端 TLS 连接重置或无法直传时，在同一设备的浏览器直接打开正式站本次返回的 `browser_upload_url`，选择同一文件并上传，无需填写 Token。完成后用同一身份和原参数重查 `get_upload_info` 取回执。只在本机使用临时链接，不要将链接或授权头贴入聊天、命令行或日志。

授权仅限当前身份、用途、文件名、请求标识、字节数及摘要，须在 15 分钟内开始上传（`expires_in_seconds:900`），成功后失效。断线、过期或服务重启后按原参数重查。命中回执就结束，否则用新授权上传。文件变化时重新计算大小和摘要并换用新标识。

可选用[上传脚本](https://pagent.ahagamecenter.com/tools/game-upload/factory_curl.py)。`python factory_curl.py --prepare "game.zip" --kind project` 输出工具入参。参考资料用 `--kind reference`。由客户端将工具返回的完整 JSON 对象通过标准输入传给 `python factory_curl.py --upload "game.zip"`。旧程序仍可用原 Bearer 上传，工程也可仅传 `kind:"project"` 和 `sha256` 查已有回执。

Unity WebGL 最终交接包上传后，查 `get_capabilities().import_runtime.unity_writeback.available`。获准回写后，在清单指定的隔离项目上调用 `apply_unity_web_replacements({"project_id":"example-project","request_id":"writeback-01","plan_reference":"<上传回执的 reference_path>"})`。从回执 `download_urls` 取游戏、报告、启动证据和回滚包。`applied` 表示已回写并通过启动检查。

## 只生成或编辑一张图片

单张图片独立交付时可直接调 `start_image_job({"request_id":"cover-01","prompt":"绘制黄昏山谷的原创游戏封面"})`。编辑时加入 `reference_paths` 数组，最多 4 张。用返回的作业编号调 `get_image_job`。这条路径不修改项目代码。希望将素材装入游戏时直接提交游戏任务，注明复用范围，不要重复派发生图。

## 查询、补充和控制

1. 先用 `get_task` 按 `poll_after_seconds` 轮询。收到 `needs_clarification` 时向用户转述 `message`，补全原话后用新请求编号提交。遇到 `needs_source_selection` 时核对候选包，明确来源后重新提交。遇到 `awaiting_source` 按 `source_upload` 补齐指定文件，再以原标识和原参数重试提交。普通查询不会触发生产。
2. 收到 `run_id` 后调用 `get_run({"run_id":"<运行ID>","after_event":0,"event_limit":20})`。保存 `next_event_cursor` 供下次 `after_event` 使用。即使没有新事件，也检查 `status`、`work_progress` 和 `activity`。用 `include_details:true` 查 Skill、版本与工程证据。不要用推理步数估算进度。
3. `awaiting_input` 表示执行中等待回答，按 `next_question_offset` 读全 `interrupts`。拿到用户真实回答后调用 `answer_questions({"run_id":"<运行ID>","request_id":"answer-01","answers":{"<问题ID>":"<用户回答>"}})`，一次回答全部问题。无需重建任务。
4. 取消用 `cancel_task`，恢复中断的运行用 `resume_task`，传入最新响应中的完整 `control_target` 作为 `target` 和新的 `request_id`。目标含轮次，过期则先重查。恢复可额外指定 `model_provider`、`model_id`，保留工程和检查点。受理阶段的目标只支持取消。遇到持续停滞先查看 `blocked_reason`，不要循环重试。
5. 网络断开时复用同一身份、同一请求编号和相同参数。修改目标或开始下一轮时换新编号。失败先核对 `error` 和已有交付，避免重复计费。

## 交付、下载和发布

游戏工程交付查看 `delivery_check`、`delivery.items` 和 `query_artifacts`。正常可运行交付包含源码快照 `releases/modified-project.zip`、运行包 `releases/game-h5.zip` 及对应预览。按实际回执区分只读报告、图片、已验证游戏和免测交付。免测不代表已通过浏览器检查。独立画面复核 `visual_review` 只提供参考，无法从画面判定的交互要注明。对象限制的核对结果见 `asset_check`。预览与当前交付版本绑定，旧预览不代表本次任务成功。

在网页“任务产物”中分别查看技术检查、素材来源和画面复核。标记为“待核实”的对象暂缺充分证据。例如修改一份同时包含 CSS 和计分逻辑的 HTML 后，整份文件的摘要无法证明其中的素材是否沿用了原件。用 `get_run` 的 `include_details:true` 查看对象对应的完整文件路径。

默认不发布。只有用户明确授权时，核对当前项目和通过验证的版本，再调用 `publish_project({"project_id":"<项目ID>","run_id":"<已验收运行ID>","slug":"star-demo","request_id":"publish-01"})`。按实际返回的地址交付，不推测公网链接。

**只取已有文件时，直接查原任务。** 如果 `activity.phase=model_inference` 且 `http_status=503`，失败发生在模型调用。看 `artifact_count` 和 `artifact_access.generated_image_count`，有预览即可下载，仍要区分预览与最终验收。无需恢复任务、重新生图或换令牌。

需要另走 HTTP 且终端没有长期令牌时，可按需请求 5 分钟的单文件下载头。只取本次任务的生成图（排除参考图）可调用

```json
{"run_id":"example-run","generated_images_only":true,"temporary_download":true,"limit":20}
```

以上为 `query_artifacts` 参数。按 `next_offset` 续查时保留两个选项。单件下载用 `query_artifacts({"run_id":"example-run","artifact_id":"example-id","temporary_download":true})`。独立单图完成后用 `get_image_job({"job_id":"example-job","temporary_download":true})`。

每份文件仅向已配置工厂同源的 `download_url` 发 GET，原样使用本项 `download_headers`，不要附加 Bearer 或跟随重定向。核对 `sha256` 和 `size`（单图用 `bytes`）。临时头不要写进 URL、命令行、日志或回复。过期或服务重启后重新查原文件，403 时核对项目权限或单图提交身份。客户端仍须正常连接 MCP。

如果只有 MCP 能连通，单张图片可用 `query_artifacts({"run_id":"<运行ID>","artifact_id":"<产物ID>","inline_image":true})` 直接取得原图。下载源码或运行 ZIP 时仍需使用文件下载接口。文本超长可传 `text_offset` 分页。

在[浏览器取件页](https://pagent.ahagamecenter.com/tools/game-download/index.html)选择图片来源。浏览器逐张核对大小和 SHA-256 后在本机生成 ZIP，原图合计上限为 200 MiB。链接只可预填编号，不能包含凭据。

- 工单生成图使用运行 ID，可在页址结尾加 `#运行ID`。优先使用工作台登录，自动排除参考图。MCP 令牌方式最多读取 50 件产物。
- 独立单图选择“MCP 单图作业”，每行填一个完整作业 ID，最多 20 个。可在页址结尾加 `#jobs=作业ID1,作业ID2`。仅原提交方可在正式站输入本人的 MCP 令牌领取。不要在聊天中发送令牌，只有客户端持有令牌时用上面的 MCP 直接取图。

在取件页展开“终端提示 TLS 重置？”并点击“只检查连接”，无需令牌。Windows 上也可下载[连接检测脚本](https://pagent.ahagamecenter.com/tools/game-download/check_connection.ps1)，在系统 PowerShell 和出错的 Codex 或 DSH 终端各运行一次 `powershell.exe -NoProfile -File .\check_connection.ps1`。无凭据时健康检查、MCP 入口和单图接口应分别返回 200、401、401。只有内置终端失败时检查该进程的代理与联网权限。两边都失败但浏览器成功时，核对终端与浏览器所用的代理和证书信任设置。保留证书校验和网络访问策略。


## 工具目录

| 用途 | 工具 |
| --- | --- |
| 接入和查找 | `get_capabilities`、`query_catalog`、`list_projects`、`get_project` |
| 上传和检查 | `get_upload_info`、`inspect_project_import` |
| 任务和执行 | `submit_task`、`get_task`、`get_run`、`answer_questions`、`cancel_task`、`resume_task` |
| 产物和发布 | `query_artifacts`、`publish_project` |
| 单图与 Unity 专项 | `start_image_job`、`get_image_job`、`apply_unity_web_replacements` |
