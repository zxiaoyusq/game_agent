# 游戏工厂 MCP 接入与断连排查（Windows）

**昨天能用，今天连不上？先保留原配置，在报错的电脑上做第 1 步。** 不需要登录网站、提供 Token 或调用生图、研发任务。若连接在 HTTPS 握手时中断，还没到工厂校验 Token 的步骤。

## 1. 在出问题的机器上检查

检查目标是 `https://pagent.ahagamecenter.com/mcp/`。下列检查使用直连，只在网络政策允许时运行。不要关闭公司代理、VPN、安全软件或证书验证；若必须使用指定代理，请交网管按规定路径核查。

1. 解压收到的压缩包，在包含 [check-game-mcp.cjs](./check-game-mcp.cjs) 的文件夹空白处右键，选择「在终端中打开」，使用 PowerShell。
2. 在**出现故障的网络**运行下面这条命令。已有 Node.js 就能运行，无需安装依赖或管理员权限。

   ```powershell
   node .\check-game-mcp.cjs
   ```

3. 等待脚本结束，保留同目录生成的 `mcp-check-数字.txt`。若允许，用**同一台电脑、同一终端、相同配置**换另一种网络（例如公司网络和手机热点）再运行一次。记下两个文件各对应哪种网络。间歇断连时，最好在失败和恢复时各留一份。
4. 如果实际请求来自 WSL、容器或 SSH 远端，请在那个环境中也执行 `node ./check-game-mcp.cjs`。Windows 本机成功不能代表远端成功。若是远端发请求，切换本机热点不一定改变远端出口。

脚本不读取凭据文件，不发送认证头。报告只记录时间、系统类型、Node 版本、目标地址代号、耗时、状态和错误码，不含请求头、响应正文或完整 IP。请按第 4 步回传。

**没有 Node.js 或只拿到本文？** 在 Windows PowerShell 直接运行以下两行，回传两行结果即可。此方法只检查 curl 所选的地址，不能替代 Node 对照。

```powershell
curl.exe -q --noproxy "*" -sS --connect-timeout 6 --max-time 10 -X POST -o NUL -w 'HTTP=%{http_code} DNS=%{time_namelookup}s TCP=%{time_connect}s TLS=%{time_appconnect}s\n' https://pagent.ahagamecenter.com/mcp/
"curl exit=$LASTEXITCODE"
```

## 2. 看结果，找下一步

**匿名检查的正常结果是 Node 输出 `HTTP=401 Bearer挑战=有`，curl 输出 `退出码=0 HTTP=401`。** 说明这次 HTTPS 可达且入口要求认证，不代表你的 Token 已验证。此时继续第 3 步。

| 看到的结果 | 先查什么 |
| --- | --- |
| DNS 查询失败、`ENOTFOUND`、curl 退出码 `6` | 域名没有解析成功。对比两种网络下的解析情况。 |
| 失败阶段 `TCP`、curl 退出码 `7` | 到目标地址的 443 端口未连通，请网管检查网络出口和入口访问规则。 |
| 失败阶段 `TLS`、curl 退出码 `35` 或 `60` | TCP 已通，HTTPS 握手或证书校验失败。检查系统时间、证书信任和公司 HTTPS 检查策略。不要用 `-k`。 |
| `HTTP=000`、退出码 `28`、`ECONNRESET` | 没拿到 HTTP 状态或发生超时、连接重置。看 Node 的失败阶段；已完成 TLS 才失败的，按时间查网关和后端。 |
| `403`、跳转、返回 HTML 登录页 | 请管理员核对入口访问策略、代理、Origin 和路由。网页能打开不代表 MCP 可用。 |
| `404` 或 `405` | 核对是否为 `POST /mcp/`，保留末尾斜杠。浏览器地址栏发的是 GET，返回 405 不能用来判断 Token。 |
| `5xx` | 记录时间和状态码，请管理员对照网关及服务日志。 |
| `curl 无检测结果` | 检查系统是否提供 `curl.exe`。仍可回传 Node 结果。 |

**对比时先看 `#xxxxxxxx`**：它是解析目标 IP 的简短代号，不是电脑编号。脚本最多逐个检测 4 个地址。Node 的 TCP、TLS 是从该地址开始连接算起的累计时间；[curl 的耗时](https://curl.se/docs/manpage.html#-w)从请求开始累计，不要相加。

- 同一网络仅部分代号失败：可能是某个入口或到它的路径不稳定。保留成功和失败的行，不要固定 IP 或改 hosts。
- 同一代号下 curl 成功、Node 失败：优先比较 Node 与系统的证书信任、运行环境和安全软件策略。若两者都成功但客户端失败，确认客户端实际发请求的位置、代理和凭据加载方式。
- 仅一个网络失败：优先查两个网络的 DNS、出口和访问策略差异。仅凭这一点不能断定服务器设置了 IP 白名单。

## 3. 配置客户端并只读验收

已接入过的同事只需核对原配置，不要重复添加服务。首次接入请通过私密渠道向管理员领取本人 MCP Token，**不是模型 API Key 或网站密码**。

| 配置项 | 填写内容 |
| --- | --- |
| 服务名 / 类型 | `game_agent` / Streamable HTTP |
| URL | `https://pagent.ahagamecenter.com/mcp/` |
| 认证方式（二选一） | 专用 Bearer Token 框只填令牌值；自定义请求头用 `Authorization: Bearer <令牌值>`。不要重复写 Bearer，也不要把令牌写进 URL。 |

若用 Codex CLI 首次登记，且启动它的环境已安全注入 `GAME_AGENT_MCP_TOKEN`，在 PowerShell 中执行：

```powershell
codex mcp add game_agent --url https://pagent.ahagamecenter.com/mcp/ --bearer-token-env-var GAME_AGENT_MCP_TOKEN
```

这条命令只登记变量名。保存了 `.env` 文件不等于客户端已加载它；请确认实际运行的桌面应用或 Node 进程能读取该变量，不要打印变量值。更新配置后重新连接，刷新工具列表。把下面这段发给**正在报错的客户端**：

> 只检查已配置的 game_agent。重新连接并刷新工具列表，调用 get_capabilities，参数为 {}；再调用 query_catalog，参数为 {"kind":"guide"}。仅报告连接、工具列表、能力查询、指南正文是否非空，以及首个失败步骤和脱敏错误码。不要打印凭据、项目数据或指南正文，不修改配置、不创建项目、不提交任务、不调用工厂模型。

**通过标准：** 客户端协商成功，`tools/list` 能列出工具，能力查询成功，指南的 `content` 非空。不要用工具数量或是否有项目来判断。带凭据后仍返回 `401`，再查令牌是否加载、是否重复填了 Bearer、认证头是否转发及令牌是否有效。仅某个工具拒绝访问时，请管理员核对授权范围。

## 4. 回传给管理员

附上脚本生成的 TXT，或手动命令的状态、耗时和退出码。**不要发 Token、.env、完整请求头、原始调试日志或带凭据的截图。**

```text
最后一次成功 / 首次失败 / 本次重试时间（日期、时分、时区）：
客户端和版本 / 实际发请求的位置（Windows、WSL、远程等）：
网络 A、对应 TXT 文件名或 curl 结果：
网络 B、对应 TXT 文件名或 curl 结果（没测可留空）：
客户端是否使用代理（是 / 否 / 不确定）：
首个失败步骤及脱敏错误码（DNS、TCP、TLS、HTTP、协商、列工具、调用工具）：
```
