# 游戏 Agent 系统

后端使用 FastAPI，本地开发通过 Conda `base` 运行 Python 3.13，正式站使用独立的 Python 3.14 容器。前端使用 Vue 3 和 Vite。参见[工作流框架版本和升级验证](docs/agent-production/framework-upgrade-20261215.md)。

首页提供「任务工作台」「知识库管理」「产出游戏」和「数据看板」。网页与远程 MCP 共用一套 DeepAgents 任务执行器、图片服务、工程版本和交付记录。

## 游戏生产工作流

同事首次接入或升级后，可直接转发 [MCP 通用接入说明](backend/MCP_MAC_CODEX.md)，并在客户端重新发现工具。

Windows 同事遇到 MCP 断连时，转发 [Windows 接入与断连排查](docs/mcp-windows/README.md) 和同目录的匿名检测脚本，按网络分别回传检测结果。

网页在「任务工作台」点击「创建新项目」。MCP 调用 `submit_task`，必填 `request_id` 和本次原话 `prompt`。目标可以组合，例如「把主角换成熊猫，保留动画，再加一关并测试」。不需要指定阶段，也不用分多次派单。只有生成或编辑一张独立图片时，可用 `start_image_job` 和 `get_image_job` 直接调用图片服务。

### 网页操作

1. 填写本次目标和项目名，可选模板或导入导出的任务 JSON。新游戏直接写需求。已有游戏可填写链接，或点击「基于上传工程继续开发」后选择原工程 ZIP。只想取包或建档时，在「执行与交付」勾选「仅准备工程」。
2. 在创意输入框选择「服务器 API Key」或「Codex CLI」，模型列表来自服务端。新项目默认使用服务器 API Key 的 `gpt-6.2-sol`，两种来源不会在失败时互相切换。参考资料、生图型号和调用预算在「美术与参考」设置。
3. 在「执行与交付」按需设置验收范围、已复核清单、多个版本的目标与 Skill 偏好。核对后勾选确认，点击「确认并开始任务」。受理期间可查看任务编号、需求理解和准备进度，也可停止。信息不足时按提示补充。
4. 工作台左侧显示所选运行的操作、实际用量与待答问题，右侧按同一个运行展示游戏预览和任务产物。游戏交付包含工程 ZIP 和 H5 运行 ZIP。免测交付标记为未验收。公开试玩需选择当前已通过运行检查的版本，点击「一键发布」并确认。
5. 在「继续这个项目」输入下一条需求，默认承接项目当前工程版本。要从更早的工程包继续，在「任务设置」切换开发起点。需要恢复失败或中断的同一任务时使用「继续」，可保留检查点并选择其他模型。

模板导出使用 `schema_version=2`，不包含工作区、原工程 ZIP、密钥或发布授权。网页导入旧模板时会保留简报、美术配置和 Skill 偏好，请把需要保留的旧阶段指令合并到本次目标。

服务端密钥与存储配置见 [后端说明](backend/README.md)，具体调用示例见 [MCP 客户端指南](backend/MCP_CLIENT_GUIDE.md)。

### Skill 与参考资料

工作台和 MCP 默认根据目标与工程推荐至多 3 个 Skill。推荐仅用于导航，Agent 可以按分类查找更多合适的 Skill，实际读取时使用冻结的版本。用户可手动指定或排除 Skill。知识库「Skill」页能按分类查询适用引擎、简版状态、入口与全文的 Token 估算，执行用量以任务回执为准。Creator 等工具能否执行取决于实际运行环境。

知识库中的“Skill”与美术等模块同级，截至 2026-11-11 收录公司 6 包及工程 5 包，共 11 包、31 个技能入口、492 份文件。本次同步 H5 换皮 2.0、托管小游戏生命周期 1.4 及相关参考，并将平台适配规则更新到休闲生产 Skill 1.3。界面可搜索、阅读正文、查看图片和脚本源码；HTML 示例可静态预览本地配图。Skill 页提供“检查来源更新”和显式同步，更新前备份旧正文，保留自定义标题、摘要、标签与已删除状态；正常启动只补新文件。

知识库的“公司游戏参考”独立读取 AHAgames，支持搜索、品类与本地包筛选、游戏详情和商店图查看；新建项目可直接选择其资料路径。当前目录为 74 款游戏、370 张商店图片，其中 2 款有本地原包、72 款缺包；页面以实际磁盘为准，并显示历史清单数量差异。“案例研究”还提供 OneConnectRe 等资料的单篇阅读与引用，远程 MCP 参考索引同步可见；案例工程不作为 Skill 整包导入。导入和浏览不执行包内脚本、不触发远程采集。

「游戏品类」与「技术框架」资料可在创建时查看和补选。当前可用能力以服务端目录、导入工程检测与构建环境为准。

### 历史案例和验收记录

- 《琥珀商路》采用工程 API Key 和 `gpt-6.1-sol` 完成原生 Web 棋盘游戏的生产、测试与发布。[直接试玩](https://pagent.ahagamecenter.com/games/amber-caravan-api/index.html)，[当时的真实验证记录](docs/agent-production/deepagents-api-workflow.md)。
- [目标与验收依据](docs/agent-production/requirements.md)
- [四阶段最终审计](docs/agent-production/acceptance.json)
- [Skill 迭代记录](docs/agent-production/skill-evolution.md)
- [Cocos 游戏工程](games/ball-sort-fusion/README.md)
- [跨品类复用与知识组织](docs/agent-production/reuse.md)

当前 Ball Sort 项目提供 [本地游戏预览](http://127.0.0.1:8003/api/workflow/projects/0a850241a9fc4bee925af55617fead85/preview/index.html) 和 [Web 分发包](games/ball-sort-fusion/releases/ball-sort-fusion-web.zip)。游戏使用官方 Cocos Engine 3.8.8，共 132 关；四阶段已完成并确认，最终审计通过，后端 24 项、游戏规则／存档 9 项、浏览器 26 条检查通过。验证范围及未覆盖项见上方验收依据。预览地址依赖本机后端服务，独立运行及重新构建按游戏工程说明操作。

## 前置条件

- 已安装 Conda、Python 和 Node.js。
- 后端依赖已安装在 Conda `base` 环境中。
- 后端使用 PostgreSQL。启动前在服务环境或 `backend/.env` 中设置 `GAME_DATABASE_URL`，已迁移的服务继续连接原库。首次部署和旧库导入见[后端存储说明](backend/README.md#postgresql-存储)。
- 使用项目专用普通账号，开发模式缺少依赖时自动执行 `npm ci --ignore-scripts`。正式站需要 Nginx 和预先构建的 `frontend/dist`，不在启动时安装依赖。

## 产出游戏

首页点击「产出游戏」即可选择并运行已有作品，支持搜索、页面内试玩、重新运行和新窗口打开。目前可玩作品包括彩球融境、两个琥珀商路版本，以及上传的箭头解谜、疯狂飞刀、经典接龙。Checkers Pocket 上传目录仅有广告测试模板，作为待补全条目保留，不提供伪造的游戏入口。切换游戏、结束试玩或返回首页会关闭原游戏窗口。

目录由后端实时读取 `games/<游戏目录>/dist/index.html` 与 `frontend/public/games/<游戏目录>/index.html`，同名产物去重并优先运行已分发版本；工作流记录或 `games/<游戏目录>/game.json` 补充游戏名称和品类。显式导入但缺少运行包的条目显示原因并禁用运行；未产出构建的普通需求项目及公司参考包不自动加入。新增 Web 构建后刷新列表即可查看，无需维护前端固定清单。

接口为 `GET /api/produced-games`，游戏资源限定在 `/api/produced-games/{id}/play/{资源路径}`。实现与浏览器验收说明见 [产出游戏验收](docs/produced-games/verification.md)。

## 数据看板

可直接访问 [数据看板](https://pagent.ahagamecenter.com/dashboard)。本地模式同样支持 `/dashboard`；未登录时先登录，成功后直接进入看板。

登录后从首页「数据看板」录入数字游戏 ID，项目内共用录入清单。未指定日期时默认展示查询结果中最新一个有数据的统计日，可按游戏名称、游戏 ID 和日期组合筛选。只填写一个日期时查当天，日期区间最多 31 天。

管理员可在「管理游戏 ID」中输入完整 ID，点击「删除」，核对游戏名称和 ID 后确认。删除会从共享看板移除该 ID 及其所有日期的本地日报缓存，不影响游戏工程、发布版本或上游数据。重新录入同一 ID 后可再次同步。

「每日趋势」首次打开时对比最新统计日游玩 UV 最高的 5 款游戏近 7 天的全部玩家人均时长。可切换指标、选择近 7 / 14 / 30 天，或在「对比游戏」中按名称或 ID 搜索并选择 1 至 5 款游戏。指定日期后，趋势图直接使用所选区间的日报。切换指标不会重复请求数据，缺报日保留断点。

同一浏览器会按登录账号记住上次选择的指标和已确认的游戏名单。在「对比游戏」中点击「恢复默认」并确认，即可重新按游玩 UV 排名选取游戏，指标保持不变。鼠标悬停在折线上或触屏点选折线时，会显示游戏名称并高亮对应图例。

「核心指标」显示当前结果中有值的指标列，包括分网曝光与点击、加载性能、游玩时长、首次玩家留存和万 ARPU（分成前），真实零值也会显示。「模板全列」保留原模板 36 列及顺序，在第 37 列追加「万 ARPU（分成前）」。J 列点击 PV 仅在有网、无网两项都有值时相加；K 列点击 UV 暂无跨网络去重值，保留空白。AC、AD 两列分别按有时长玩家和全部游玩玩家统计人均时长。

隔离部署时，后端只配置 `H5_REPORT_SOCKET`，通过本机 Unix 套接字访问独立报表服务。报表服务单独加载从 `backend/.AHA-DATA-ENV` 发布的只读凭据，部署和轮换见[报表专用出口](docs/正式站安全运行.md#报表专用出口)。允许直连的本地环境仍可在 `backend/.env` 配置 `H5_REPORT_APP_ID`、`H5_REPORT_APP_SECRET` 后重启后端。不要把凭据放入前端环境变量。

后端按游戏 ID 查询正式 H5 日报接口，将登记列表和查询缓存写入 PostgreSQL 的 `game_reports`。相同查询的缓存有效期为 30 分钟，「手动刷新」可立即向上游重查；上游失败时保留并标记该查询上次成功的缓存。源接口未返回的字段不补零。

## 启动

### 本地模式

仅供当前服务器本机访问，前端默认监听 `127.0.0.1:15173`：

```bash
./start.sh local
```

启动后访问：

- 前端：`http://127.0.0.1:15173/`
- 后端文档：`http://127.0.0.1:8003/docs`

### 域名模式

使用 Nginx 提供静态文件，默认仅监听 `127.0.0.1:24681`。在可信构建环境生成发布包，先检查 Nginx 配置，再启动服务。

```bash
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run build
python3 -I -S scripts/static_frontend.py --check
./start.sh domain
```

远程负载均衡需先在防火墙限制回源地址，再把已核实的回源 IPv4 地址或网段以英文逗号分隔，设置为 `GAME_GATEWAY_CIDR`。显式配置远程来源后 Nginx 才会监听外部接口。部署检查和应急恢复见[正式站安全运行说明](docs/正式站安全运行.md)。

启动后访问：

- 前端入口（需云端已配置 HTTPS 和访问控制）：`https://pagent.ahagamecenter.com/`
- 后端文档：`http://127.0.0.1:8003/docs`

不传参数时默认使用域名模式：

```bash
./start.sh
```

预期链路：入口在 `443` 终止 TLS，按 `Host: pagent.ahagamecenter.com` 转发到本工程的 `HTTP 私网地址:24681`；后端 `8003` 只监听本机。不要向公网开放这两个源站端口。若公司网络能打开但外网超时，见[公网 HTTPS 排查与运维交接](docs/pagent-public-ingress.md)。

### 默认直连与 HiModels 生图代理

**正式站只有 HiModels 文生图和参考图编辑走 Mihomo 代理。** 网页、MCP 单图和工作流共用后端图片配置。新任务未指定型号时默认使用 `gpt-image-2.6-flare`。MCP 客户端无需配置生图代理。

后端通过 `IMAGE_API_PROXY_URL` 单独指定图片代理。未设置时生图也直连。已配置的代理不可用时，生图不会自动切回直连。修改此配置后需重启后端。

- 正式站在 `api-settings` 中设置 `IMAGE_API_PROXY_URL=unix:///service/.builder/image-api.sock`。部署和验证步骤见 [HiModels 图片专用代理](docs/正式站安全运行.md#himodels-图片专用代理)。
- 本地开发若使用本机 Mihomo，可在 `backend/.env` 中设置 `IMAGE_API_PROXY_URL=http://127.0.0.1:7890`。

文本推理、MCP 自检、文件上传下载、依赖安装和工作流子进程仍默认直连。启动脚本按 [直连策略](resources/direct-network.json) 清除继承的 HTTP、SOCKS 和 SDK 代理，设置 `NO_PROXY=*` 和 `no_proxy=*`。旧开关 `HIMODELS_DIRECT` 已失效。手工执行项目命令时也可使用同一策略，例如 `python3 backend/app/direct_network.py npm --prefix frontend ci --ignore-scripts`。

域名模式由 Nginx 转发 `/api` 和 `/mcp`，本机开发使用 Vite。外部桌面客户端和浏览器的网络由各自设备控制。如需让客户端直连工作台，可单独为 `pagent.ahagamecenter.com` 设置直连规则。

## 停止

```bash
./stop.sh local     # 停止本地模式
./stop.sh domain    # 停止域名模式
./stop.sh all       # 停止所有本项目进程
./stop.sh           # 等同于 ./stop.sh all
```

## 自定义端口或 Conda 环境

默认后端端口为 `8003`。可在启动时覆盖后端端口、前端端口或 Conda 环境：

```bash
CONDA_ENV=base BACKEND_PORT=8004 FRONTEND_PORT=15174 ./start.sh local
CONDA_ENV=base BACKEND_PORT=8004 FRONTEND_PORT=8080 ./start.sh domain
```

前端会自动将 `/api` 请求代理到当前设置的 `BACKEND_PORT`。

## 日志

运行日志位于 `logs/`，按启动模式区分：

- `logs/backend-local.log`、`logs/frontend-local.log`
- `logs/backend-domain.log`、`logs/frontend-domain.log`
