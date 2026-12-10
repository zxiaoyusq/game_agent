# 游戏 Agent 系统

后端使用 FastAPI，运行在 Conda `base` 环境；前端使用 Vue 3 和 Vite。

网站统一通过登录后的全流程工作台创建和执行游戏项目，首页提供「全流程工作台」、「知识库管理」、
「产出游戏」和「数据看板」入口。旧版独立策划、美术、研发和运营页面及其专用接口已移除。
全流程仍共用模型调用、图片生成和知识库服务，已有项目记录与游戏文件保持原样。

## 游戏生产工作流

同事首次接入或需要刷新 MCP 工具时，可直接转发 [MCP 1 分钟接入速查](backend/MCP_MAC_CODEX.md#1-分钟接入速查)。

独立生成一张图时，MCP 客户端用 `start_image_job` 提交，再用 `get_image_job` 领取 PNG。针对已有项目单独换皮，用 `start_standalone_task` 在副本中选取美术阶段与 Skill。按运行 ID 调用 `query_artifacts` 即可下载已经生成的图片预览。[单图与美术预览](backend/MCP.md#单图与美术预览)

研发工作台使用四阶段：**原型定义 → 美术资源 → 代码与集成 → 测试验收**。
项目、运行、事件、产物快照和确认状态保存在后端；任务由 DeepAgents 实际执行。网页在创建项目及运行阶段时都可以选择「API Key 网关」或「Codex CLI（服务器登录）」。两种来源的新项目都默认使用 `gpt-6.2-sol`。API 也可选模型列表中的 Claude、DeepSeek，Codex CLI 也支持 `gpt-6.1-sol`。已有项目沿用保存的模型。两种来源不自动回退。
启动前按 [API Key 全流程说明](docs/agent-production/deepagents-api-workflow.md) 配置服务器网关和密钥。当前执行服务按可信本机、单后端进程运行，具体执行边界见后端说明。

- [目标与验收依据](docs/agent-production/requirements.md)
- [四阶段最终审计](docs/agent-production/acceptance.json)
- [Skill 迭代记录](docs/agent-production/skill-evolution.md)
- [Cocos 游戏工程](games/ball-sort-fusion/README.md)
- [跨品类复用与知识组织](docs/agent-production/reuse.md)

工作台选中的 Skill 来自知识库“Skill”分类；每个运行保留实际读取的版本哈希。只有真实产物及所需检查通过后，阶段才进入评审确认；重新运行上游会使下游确认失效。

新运行默认由后端结合项目品类、技术框架、阶段与明确任务选择 Skill，工作台和 MCP 共用同一规则。界面显示原因和能力限制，可人工补充、排除或切为手动选择。运行开始时冻结入口及同包文本，Agent 按需读取，结束时核对完整正文与版本哈希；恢复继续使用原快照。品类差异由品类知识承接，Creator、采集、生图等文档不会自动安装或启用其外部工具。详见 [Skill 调用与自动选择](docs/agent-production/skill-routing.md)。

知识库中的“Skill”与美术等模块同级，截至 2026-11-11 收录公司 6 包及工程 5 包，共 11 包、31 个技能入口、492 份文件。本次同步 H5 换皮 2.0、托管小游戏生命周期 1.4 及相关参考，并将平台适配规则更新到休闲生产 Skill 1.3。界面可搜索、阅读正文、查看图片和脚本源码；HTML 示例可静态预览本地配图。Skill 页提供“检查来源更新”和显式同步，更新前备份旧正文，保留自定义标题、摘要、标签与已删除状态；正常启动只补新文件。

知识库的“公司游戏参考”独立读取 AHAgames，支持搜索、品类与本地包筛选、游戏详情和商店图查看；新建项目可直接选择其资料路径。当前目录为 74 款游戏、370 张商店图片，其中 2 款有本地原包、72 款缺包；页面以实际磁盘为准，并显示历史清单数量差异。“案例研究”还提供 OneConnectRe 等资料的单篇阅读与引用，远程 MCP 参考索引同步可见；案例工程不作为 Skill 整包导入。导入和浏览不执行包内脚本、不触发远程采集。

另有“游戏品类”和“技术框架”两类知识：8 份品类指南、5 份技术指南。新建项目选择品类和技术方案，可查看基础资料并补选知识；实际运行冻结配置、正文与哈希，按所选品类制定验收。当前执行接口覆盖 Cocos Web、Canvas 2D Web 与原生 DOM/SVG/Canvas Web。《琥珀商路》已使用工程 API Key / `gpt-6.1-sol` 完成原生 Web 棋盘游戏四阶段生产、测试及发布：[直接试玩](https://pagent.ahagamecenter.com/games/amber-caravan-api/index.html)，[配置、网页操作和真实验证记录](docs/agent-production/deepagents-api-workflow.md)。其它引擎须先适配构建和运行能力，不能仅凭文档收录视为支持。

当前 Ball Sort 项目提供 [本地游戏预览](http://127.0.0.1:8003/api/workflow/projects/0a850241a9fc4bee925af55617fead85/preview/index.html) 和 [Web 分发包](games/ball-sort-fusion/releases/ball-sort-fusion-web.zip)。游戏使用官方 Cocos Engine 3.8.8，共 132 关；四阶段已完成并确认，最终审计通过，后端 24 项、游戏规则／存档 9 项、浏览器 26 条检查通过。验证范围及未覆盖项见上方验收依据。预览地址依赖本机后端服务，独立运行及重新构建按游戏工程说明操作。

## 前置条件

- 已安装 Conda、Python 和 Node.js。
- 后端依赖已安装在 Conda `base` 环境中。
- 前端依赖已安装；首次启动时脚本会自动执行 `npm install`。

## 产出游戏

首页点击「产出游戏」即可选择并运行已有作品，支持搜索、页面内试玩、重新运行和新窗口打开。目前可玩作品包括彩球融境、两个琥珀商路版本，以及上传的箭头解谜、疯狂飞刀、经典接龙。Checkers Pocket 上传目录仅有广告测试模板，作为待补全条目保留，不提供伪造的游戏入口。切换游戏、结束试玩或返回首页会关闭原游戏窗口。

目录由后端实时读取 `games/<游戏目录>/dist/index.html` 与 `frontend/public/games/<游戏目录>/index.html`，同名产物去重并优先运行已分发版本；工作流记录或 `games/<游戏目录>/game.json` 补充游戏名称和品类。显式导入但缺少运行包的条目显示原因并禁用运行；未产出构建的普通需求项目及公司参考包不自动加入。新增 Web 构建后刷新列表即可查看，无需维护前端固定清单。

接口为 `GET /api/produced-games`，游戏资源限定在 `/api/produced-games/{id}/play/{资源路径}`。实现与浏览器验收说明见 [产出游戏验收](docs/produced-games/verification.md)。

## 数据看板

可直接访问 [数据看板](https://pagent.ahagamecenter.com/dashboard)。本地模式同样支持 `/dashboard`；未登录时先登录，成功后直接进入看板。

登录后从首页「数据看板」录入数字游戏 ID，项目内共用录入清单。未指定日期时默认展示查询结果中最新一个有数据的统计日，可按游戏名称、游戏 ID 和日期组合筛选。只填写一个日期时查当天，日期区间最多 31 天。

「核心指标」显示当前结果中有值的指标列，包括曝光、点击率和有网/无网数据，真实零值也会显示；「模板全列」保留原模板 36 列及顺序。

在服务端的 `backend/.env` 配置 `H5_REPORT_APP_ID`、`H5_REPORT_APP_SECRET`，变更后重启后端；不要放入前端环境变量。后端按游戏 ID 查询正式 H5 日报接口，将登记列表和查询缓存写入 `backend/data/game-reports/reports.sqlite3`。相同查询的缓存有效期为 30 分钟，「手动刷新」可立即向上游重查；上游失败时保留并标记该查询上次成功的缓存。源接口未返回的字段不补零。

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

前端默认监听 `0.0.0.0:24681`，供入口负载均衡回源。启动进程不会创建公网监听或修改 DNS：

```bash
./start.sh domain
```

启动后访问：

- 前端入口（需云端已配置 HTTPS 和访问控制）：`https://pagent.ahagamecenter.com/`
- 后端文档：`http://127.0.0.1:8003/docs`

不传参数时默认使用域名模式：

```bash
./start.sh
```

预期链路：入口在 `443` 终止 TLS，按 `Host: pagent.ahagamecenter.com` 转发到本工程的 `HTTP 私网地址:24681`；后端 `8003` 只监听本机。不要向公网开放这两个源站端口。若公司网络能打开但外网超时，见[公网 HTTPS 排查与运维交接](docs/pagent-public-ingress.md)。

### 项目网络直连

本地和域名模式下，前端服务、后端、MCP、模型与生图 SDK、依赖安装和工作流子进程均直连。项目启动时清除继承的 HTTP、SOCKS 和 SDK 代理，设置 `NO_PROXY=*` 和 `no_proxy=*`。直连失败时不会回退到 Mihomo。此规则不再受旧的 `HIMODELS_DIRECT` 控制，不更改系统代理、证书校验或其他工程。

使用上面的启动命令即可。手工从继承代理的终端执行本工程相关命令时，可以从根目录用同一策略启动，例如 `python3 backend/app/direct_network.py npm --prefix frontend ci`。策略文件是 `resources/direct-network.json`。变更部署时需重启前后端。

网站域名的负载均衡和 Vite 到本机后端的 `/api`、`/mcp` 转发属于入站路径，保留不变。仓库提供的 MCP 自检和上传脚本也直连；外部桌面客户端或访客浏览器由其所在机器控制，需在客户端将 `pagent.ahagamecenter.com` 设为直连，而不是关闭整机代理。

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
