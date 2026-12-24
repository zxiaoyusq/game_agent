# Windows 下的游戏工厂 MCP 配置

适用包 `游戏工厂MCP一键接入-v1.1.0-Windows-x64.zip`，依据包内《使用说明.txt》。一键程序用于 Windows 10 / 11 x64 上当前用户的 Codex。服务名 `game_agent`，固定地址 `https://pagent.ahagamecenter.com/mcp/`，保留末尾斜杠。安装器版本与工厂服务版本分开记录。

## 先分清请求

- **仅看包、更新技能或查连接**　不运行安装程序、不改配置、不读取个人密钥。已连通先做[只读验收](#只读验收)，不重复添加服务。仅验证连接不需要上传项目、创建工单或调用模型。
- **首装、升级、换令牌或换网重连**　按下节处理。已有工单先保留项目与运行 ID，恢复连接后查原运行。不得因断线重建或重发。
- **其他客户端或远程环境**　确认实际发请求的进程。Windows 一键包只配置对应账户的 Codex。DSH、WSL、SSH 和容器要按各自客户端核验，不复制 Windows 加密凭据。

## 一键接入与升级

1. 当前 Windows 账户已安装 Codex。工具自带运行环境，无需另装 Python 或 Node.js。完整解压到本地独立目录，不在 ZIP 预览里启动。包内程序未签名，遇安全策略限制交管理员审核，保留安全防护和证书检查。
2. 由本人将管理员私发的个人 `.env` 放在 `游戏工厂MCP一键接入.exe` 同目录，只留一份。`teammate-日期.env` 也可识别。仅使用管理员发放的 `GAME_AGENT_MCP_TOKEN`。不要在聊天索要密钥、上传个人文件、手抄 Bearer、改用网站密码或模型 API Key。缺文件或多份时先让持有人确认唯一有效文件，不猜选、不删除。
3. 双击程序，等显示“接入成功”，按回车关闭。程序先验证 Codex 原生 HTTPS，直连不可用时自动尝试内置 TLS 1.3 兼容模式，两者都校验证书。只做连接和只读验收，无需同时运行旧版 CLI 登记命令。
4. 完全退出并重新打开 Codex，刷新工具列表，按下节验证。成功后可移走解压目录，私下保管个人文件，放过个人文件的目录不要重新打包分享。

| 场景 | 处理 |
|---|---|
| 旧版升级 | 解压新包，使用本人仍有效的个人文件，重跑接入程序。无需先卸载、重申请令牌或删除原配置 |
| 更换令牌 | 新解压目录只放新的个人文件，重跑并重启验收。按包内说明，验证失败不会切换原配置。失败时保留原配置及现有组件 |
| 换网后中断 | 重跑接入程序重新选择可用连接方式。重启后先查原任务，终端传文件失败另按下节分流 |
| 配置位置与停用 | 优先使用 `CODEX_HOME`，未设时用 `%USERPROFILE%\.codex`。仅更新该目录 `config.toml` 的 `game_agent` 项。保留其下 `game_agent_setup` 组件和当前 Windows 用户加密的令牌。停用走 Codex 的 MCP 服务器设置，不清空配置 |

## 只读验收

可发送“只检查 game_agent 的能力和指南是否可用”。确认 MCP 协商及列工具成功，先执行 `query_catalog({"kind":"guide"})` 并核正文非空，再执行 `get_capabilities({})`。核服务版本、权限及 `workflow_features`。报告实际通过项和首个失败环节，不用工具数、网页登录或安装器成功提示代替重启后的验收。

- `401`（已认证请求）先核个人 MCP 令牌及有效性，`403` 请管理员核对身份和访问范围。按需核 `project_ids`、`can_create_projects`。不能新建项目时仍需单查已有工程权限。换身份后不能代领原提交方专属产物。
- 两种连接模式都失败，记录当地时间、时区、错误码、失败环节和脱敏提示，交由网络或工厂管理员排查。仅在已授权时发送。无需提供令牌或完整配置。
- MCP 可用而终端 TLS 重置或 curl 000，先区分传输方向。上传走[临时上传和本机浏览器回退](dispatch.md#本机工程和附件)，取图优先走[原图直取](supervision.md#原图与临时下载)。终端失败不能单独证明认证失败。

## 旧版手动接入

仅适用于明确选择旧版 Codex CLI 手工接入且尚未登记的环境。先确认启动进程已安全注入变量，只登记变量名，不输出值。其他支持 Streamable HTTP 的客户端按各自安全凭据配置选择 Bearer 专用框或授权头，避免重复前缀。已有一键配置不叠加。

```powershell
codex mcp add game_agent --url https://pagent.ahagamecenter.com/mcp/ --bearer-token-env-var GAME_AGENT_MCP_TOKEN
```

## 匿名网络检查

以下为共享池保留的旧版诊断工具，非一键安装依赖。只有故障网络允许直连才运行[旧版脚本](../scripts/check-game-mcp.cjs)。它直连固定 HTTPS 入口，不发认证头，Node 逐个检查最多四个地址并与系统 curl 对照。要求走代理的网络按规定路径找管理员排查。不要关闭代理、VPN、安全软件或证书校验。

在总集根目录的 PowerShell 运行以下命令。先复制到临时目录，避免诊断报告写进共享技能池。

```powershell
$checkDir = Join-Path ([System.IO.Path]::GetTempPath()) ("game-mcp-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $checkDir | Out-Null
Copy-Item -LiteralPath '.\modules\game-factory-mcp\scripts\check-game-mcp.cjs' -Destination $checkDir
node (Join-Path $checkDir 'check-game-mcp.cjs')
Get-ChildItem -LiteralPath $checkDir -Filter 'mcp-check-*.txt'
```

WSL、容器或 SSH 使用实际请求端的临时副本，运行 `node ./check-game-mcp.cjs`。没有 Node 且允许直连时只测 curl 选择的地址。

```powershell
curl.exe -q --noproxy "*" -sS --connect-timeout 6 --max-time 10 -X POST -o NUL -w 'HTTP=%{http_code} DNS=%{time_namelookup}s TCP=%{time_connect}s TLS=%{time_appconnect}s\n' https://pagent.ahagamecenter.com/mcp/
"curl exit=$LASTEXITCODE"
```

| 结果 | 如何处理 |
|---|---|
| 匿名 HTTP 401，Node 有 Bearer 挑战，curl 退出码 0 | HTTPS 到达认证入口。继续客户端只读验收，尚未验证令牌 |
| 已带认证仍 401 | 查变量加载、重复 Bearer、认证头转发及有效期 |
| DNS 失败、ENOTFOUND、curl 6 | 对照网络解析。TCP 失败或 7 查 443 出口 |
| TLS 中断、35 或 60 | 查时间、信任链及 HTTPS 检查策略。未到凭据校验，不加 `-k` |
| 000、28、ECONNRESET | 查 Node 最后成功阶段，TLS 后再查网关与后端 |
| 403、跳转或 HTML | 核入口策略、代理、Origin 和路由 |
| 404、405 | 核 `POST /mcp/`，浏览器 GET 结果不用于认证判断 |
| 5xx 或 curl 无结果 | 前者记录时间对照服务日志，后者核系统 curl 是否可用 |

保持同一设备、终端和配置，必要时按网络策略对照两种网络，间歇故障保留失败与恢复两份结果。`#xxxxxxxx` 是目标地址的短代号。耗时为累计值，不相加。同代号下 curl 与 Node 结果不同，优先比较证书、代理和进程环境。部分代号失败不固定 IP 或改 hosts。单一网络失败不足以判定 IP 白名单。

向管理员提供资料前先脱敏并取得发送授权。仅保留时间及时区、客户端版本、请求端、网络标签、是否用代理、失败阶段、状态码及必要的脱敏 TXT。不要交付令牌、环境文件、原始调试日志、完整请求头或带凭据截图。
