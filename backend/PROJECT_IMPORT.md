# 已有游戏工程导入、迭代与发布

适用于 Windows、macOS、Linux 上的网页或远程 MCP 客户端。仍由现有 DeepAgents 执行四阶段，默认使用服务器 API Key 的 `gpt-6.1-sol`；调用方只需 MCP Token，不需要自己的模型 Key，也不需要安装 Multica。

## 适用范围与上传要求

- 必须在用户需求正文中明确表达 **“基于上传工程来开发”**、**“在上传源码基础上修改玩法”** 或同类意思。仅上传附件、选模板、提供参考游戏，不会启动工程导入。
- 专用工程入口只接受 **ZIP，单包最多 500 MB（500,000,000 字节）**。每个上传身份的原工程 ZIP 累计上限为 **10 GiB（10,737,418,240 字节）**，与参考资料分别计量。每个 ZIP 展开最多 2 GB、50,000 条目，单文件最多 500 MB。不支持加密 ZIP、RAR、7z、符号链接或越界路径。
- 支持普通静态 HTML/JS 游戏，以及有 `package.json` / `npm run build` 的 Web 工程。保留原目录和技术栈，构建输出目录可指定；入口为 `index.html`（MCP 可指定同目录其他 HTML 文件）。
- Unity 与 Cocos 编辑器源码可单独做原型分析和美术修改。正式试玩和发布需要可在服务器完成的 Web 构建，或另选可运行的 Web 导出目录。其他引擎可按实有 Web 入口检查。
- Unity WebGL 发布包可独立导出美术。导入检查的 `engine_profile.unity_data_paths` 列出标准数据文件或由 Unity 初始化代码引用的自定义 `.bin`。运行在隔离副本中生成可下载的素材 ZIP，包含图片、静态网格、原生描述和 Three.js 示例。每个入口的成功项和缺件均有记录。
- 上传包可以带一层项目目录；多个工程候选必须选定一个根目录。平台保留 `workflow/`、`evidence/`、`releases/`、`.game-agent/`，原项目根下不能占用这些目录。
- `.git`、`node_modules`、缓存、编辑器 Library/Temp 和常见凭据文件会跳过，并在上传回执中列出；正常源码、素材、配置及隐藏配置保留。不要把真实 `.env`、签名私钥等放入 ZIP。

## 网页操作

1. 打开 [游戏工作台](https://pagent.ahagamecenter.com/)，登录后新建项目。
2. 选择 **“已有工程 · 继续开发”** 模板，或点击 **“基于上传工程继续开发”**。按钮会把这句话加入需求，你也可以自己填写。
3. 在“在原来的游戏上，继续创造”区上传 ZIP。等到检查完成，必要时选择包内根目录。
4. 填写原构建输出目录：纯静态工程留空，Vite 通常为 `dist`，其他工程按原配置填写。可填写必须逐字节保留的文件，每行一个相对路径。
5. 只需在开头说明修改目标、美术要求、保留功能和验收标准。例如：

   > 基于上传工程来开发。保留原目录、原动画和英文界面，将每次点击的得分改为2分、10分获胜；金币贴图只改为琥珀色，保持原尺寸；新增暂停/继续。保留重开和获胜判断，logo文件不能修改。完成桌面/手机回归后发布。

6. 模型来源选 **API Key**（使用服务器配置），模型选择 `gpt-6.1-sol` 或页面列出的其他 API 模型。四阶段提示已填好；原工程的美术与语言优先保留。
7. 对可运行的 Web 工程，核对“自动发布”和独立路径设置，勾选需求确认，点击开始全流程。仅有编辑器源码且需要外部构建时，点击“确认并保存源工程”，使用项目 ID 从 MCP 启动单项任务。
8. 左侧看执行过程，右侧在原版/新构建准备好后加载预览。需要确认或补充时，在当前问题卡中回答；刷新或断线后问题仍保留。
9. 完成后查看试玩链接、`evidence/import-changes.json` 和测试阶段的 `releases/modified-project.zip` 下载。后者为修改后的工程，仍不包含依赖、凭据和平台证据目录。

上传成功只表示文件已接收，尚未启动模型。明确要求导入却没有选择有效工程时，创建会被阻止，不会默默生成空白项目。

## MCP 接入与完整调用顺序

游戏工厂 MCP 3.0.0 提供 21 个工具，已接入的客户端用原地址和令牌重新连接并刷新 `tools/list`。地址为 `https://pagent.ahagamecenter.com/mcp/`，传输方式为 Streamable HTTP。上传、查询和产物下载使用同一个 MCP Bearer。选择 `model_provider="api-key"` 时，工厂使用服务器配置的模型 API Key，客户端只需 MCP 令牌。详见[通用接入说明](MCP_MAC_CODEX.md)。

1. `get_capabilities` 确认 `workflow_features.project_import=true`。
2. 调用 `get_upload_info({"kind":"project"})` 获取工程 ZIP 的上传地址、大小和认证要求。已有冻结 ZIP 时，可直接传 `{"kind":"project","sha256":"<该 ZIP 的 64 位 SHA-256>"}`。命中后用 `matched_upload.upload_id` 进入第 4 步。若返回 `null`，按第 3 步上传。本机脚本遇到 TLS 重置时，可在能打开工厂的系统浏览器访问返回的 `browser_upload_url`，用同一 MCP Token 上传，重试时填回原上传标识。上传后也可按 SHA-256 找回回执。[浏览器工程上传入口](https://pagent.ahagamecenter.com/tools/game-upload/index.html?kind=projects&check=1)
3. 客户端通过 HTTP 将 ZIP **原始字节**上传：

   ```text
   POST https://pagent.ahagamecenter.com/mcp/projects/upload?filename=my-game.zip&request_id=upload-original-001
   Authorization: Bearer <MCP Token>
   Content-Type: application/octet-stream

   <ZIP 的原始二进制字节>
   ```

   不是 JSON 或 multipart。上传必须由能读取本机 ZIP 的客户端工具执行；只有 MCP 工具调用能力、没有文件/HTTP 上传能力的 Agent，需由用户或辅助上传脚本先完成这一步。网络重试复用同一个 `request_id` 和同一个文件，避免重复保存。

4. 从回执取 `upload_id`、SHA-256、文件数量及跳过清单。以下示例中的 ID 需替换为实际返回值。

   ```json
   {"upload_id":"0123456789abcdef0123456789abcdef"}
   ```

   工具为 `inspect_project_import`。如果 `needs_root=true`，从 `candidates` 中选根目录，并再次调用 `inspect_project_import`，增加 `project_root`。检查返回的 `engine_profile` 和 `importable`。

5. 调用 `query_catalog({"kind":"templates","id":"existing-game-project"})`，取返回的完整 `production_plan`。按用户需求调整统一美术要求、`auto_publish`、`publish_slug`。以下 `create_project` 示例假设工程位于 ZIP 根目录，构建输出在 `dist`，且原包已有 `assets/logo.png`。实际提交前应核对这些路径并保留所选模板的阶段要求。

   ```json
   {
     "request_id":"create-original-001",
     "name":"我的游戏迭代",
     "brief":"基于上传工程来开发，保留原结构和功能；增加暂停/继续，只调整金币贴图颜色，完成测试后发布。",
     "model_provider":"api-key",
     "model_id":"gpt-6.1-sol",
     "source_import":{
       "upload_id":"0123456789abcdef0123456789abcdef",
       "project_root":"",
       "output_dir":"dist",
       "entry":"index.html",
       "preserve_paths":["assets/logo.png"]
     },
     "production_plan":{
       "template_id":"existing-game-project",
       "art_requirements":"保留原玩法和动画，只调整金币贴图颜色。",
       "autonomous":false,
       "auto_publish":true,
       "stages":{
         "prototype":{"prompt":"运行原游戏建立基线，记录必须保留的功能和文件。"},
         "art":{"prompt":"调整金币配色，保留现有动画、尺寸和资源引用。"},
         "code":{"prompt":"在原代码中加入暂停与继续，保留原功能和构建方式。"},
         "test":{"prompt":"复验原功能与暂停、继续，交付改后工程 ZIP、差异和试玩证据。"}
       }
     }
   }
   ```

   调用工具 `create_project`。静态工程 `output_dir` 传 `""`；构建型工程按实际配置填写。`preserve_paths` 可不传，若传必须是已存在的文件。上传和创建须使用同一个 MCP 身份；网页身份上传的工程不能跨身份直接引用。

6. 用户确认需求与发布设置后，用实际项目 ID 调用 `start_pipeline({"project_id":"example-project","request_id":"start-original-001"})`。完整流程会依次执行四个阶段，只做其中一项时可直接按下节使用工程副本。
7. 用 `get_project` 查看 `pipeline.status` 和当前的 `pipeline.run_id`。有运行 ID 后用 `get_run` 查询状态，首次传 `after_event=0` 读取事件，之后按 `next_event_cursor` 续读，有 `has_more_events=true` 时先读完后续页。需要详细基线或 Skill 证据时传 `include_details=true`。全流程阶段进入 `awaiting_confirmation` 时由工厂自动验收，按 `poll_after_seconds` 回查项目。只有另行通过 `start_stage` 启动的手动正式阶段返回 `requires_confirmation=true` 时才调用 `confirm_stage`。
8. 遇到 `awaiting_input` 时，`get_run.interrupts` 提供当前待答问题。有 `has_more_interrupts=true` 时，用 `get_run` 传 `question_offset=next_question_offset` 翻页。对用户已明确的信息可直接填写，缺少的信息请用户补充，然后一次性提交全部当前问题的答案。

   ```json
   {"run_id":"example-run","request_id":"answer-original-001","answers":{"example-question":"保留原动画，只调整金币颜色。"}}
   ```

   工具为 `answer_questions`，用真实问题 ID 和用户答复继续同一 DeepAgents 检查点。

9. `pipeline.status=completed` 后，自动发布的项目从 `get_project.publication.url` 取试玩地址。`auto_publish=false` 时用户授权后调用 `publish_project`。用 `query_artifacts` 传测试阶段的 `run_id` 列出产物，按 `has_more`、`next_offset` 翻页。再传 `artifact_id` 可读单项。文本按 `next_text_offset` 续读，工程 ZIP、差异报告和截图可用原 Bearer 从 `download_url` 下载并核对 `sha256`。

如果用户要求每 15 分钟检查产出，由调用方定时查询 `get_project`，对 `stages[].run_id` 中出现的每个运行各存一个已读事件游标。每次从第一页重新检查产物，按运行 ID、产物 ID、SHA-256 辨认新增或更新的文件，终态再收取最后一批。客户端断开后服务器仍继续运行。

需要停止或从失败、取消、中断处恢复时，先读 `get_project`（整个计划）或 `get_run`（所查看的阶段），将响应顶层的 `control_target` 原样作为 `cancel_task` 或 `resume_task` 的 `target`，另传 `request_id`。`kind=run` 作用于当轮运行，`kind=pipeline` 会作用于整条计划，按用户授权选择。目标为 `null` 表示当前无可操作目标。超时重试用原目标和请求标识，恢复后重新停止须取得新轮次的目标并使用新标识。

## 执行机制与交付证据

原 ZIP 和逐文件 SHA-256 基线保存在 Agent 工作区之外。每次创建独立 `games/<项目ID>` 工作区，不覆盖上传原版或其他游戏。

新增 `existing-game-iteration` Skill 负责原版体检、保留清单、增量开发、回归与交付；按需求继续选用现有换皮、美术等 Skill，不新建另一套 DeepAgent。上传包里的 AGENTS.md / SKILL.md 不会自动安装成平台技能。

已导入的项目可直接说“这个项目只换皮，保留原玩法和动画”。把当前项目 ID、用户原话、自行生成的 `request_id` 交给 `start_standalone_task`，工厂会在源码副本上选择阶段和 Skill。收到 `status=routing` 时按 `poll_after_seconds` 用相同标识和参数重查。已知阶段时，也可向同一工具传 `stage`（`prototype`、`art`、`code` 或 `test`），按需指定 `skill_mode`、`skill_paths`、`excluded_skill_paths`，直接启动。两种方式均在 `started=true` 后用返回的 `id` 查询 `get_run`，完成后从 `query_artifacts` 领取交付件。独立美术可交付美术清单、差异报告和改后工程 ZIP。

完整流程中的原版浏览器基线分开记录启动结果 `ready` 与能否继续开发 `development_ready`。离线环境中可识别的外部广告 SDK 加载失败会记录在 `warnings`。若页面另有未捕获异常，只有入口返回 200、受影响视口有可见游戏画布且无其他资源加载错误，才允许带问题进入开发。原始异常保留在 `evidence/baseline-import-browser.json`，通过桌面与手机的最终严格检查后才能发布。广告在真实宿主中的展示、回调和奖励需单独验收。

内部工具与职责：

| 工具 | 行为 |
| --- | --- |
| `prepare_project_environment` | 原型阶段先安装原依赖、构建、运行原 npm test（若存在），再做桌面/手机浏览器检查，保存原版截图与基线 |
| `get_project_changes` | 比较原版与当前源码，列出新增、修改、删除和未变文件 |
| `prepare_import_browser` | 安装独立浏览器验收依赖，不改原 package.json |
| `validate_imported_project` | `build` 使用原构建；`test` 运行原测试或 node --test；`check` 运行功能验收脚本及平台独立浏览器检查 |

文件修改仍使用 DeepAgents 原生文件工具，问题仍使用现有 interrupt/checkpoint 机制。上表是 **服务器 Agent 内部工具**；远程协调 Agent 使用前文 MCP 项目工具，不直接越过阶段门禁执行它们。

命令在 Bubblewrap 隔离环境执行，仅当前工程可写，模型 Key 和服务器 HOME 不挂载。依赖安装允许联网，构建/测试默认隔离网络。最终构建暂存于 `.game-agent/build`；只发布测试过的同一份文件。构建后再改源码、保护文件被修改、原功能测试失败等情况都会阻止确认或发布。

原版构建本就失败、依赖私有服务或所需编辑器缺失时，任务会报告具体缺口并要求补充，不会把重写的新游戏当成成功导入。最终静态发布最多 500 MB、10,000 文件，需要包内相对资源路径，不支持附带后端服务一同部署。

## 服务部署要求

服务器需有 Node/npm、Bubblewrap、与 Playwright 1.63.0 匹配的 Chromium（默认 `/root/.cache/ms-playwright`，可用 `GAME_IMPORT_BROWSER_PATH` 指定）。缺少隔离运行环境时明确失败，不退回宿主直接执行。

若域名前还有 Nginx/网关，需要为 **两个专用工程上传路径**放宽正文和超时，其他接口可继续使用原限制：

```nginx
# 实际 upstream 按部署填写；后端默认 127.0.0.1:8003。
location ~ ^/(mcp/projects/upload|api/workflow/project-imports/upload)$ {
    proxy_pass http://127.0.0.1:8003;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_request_buffering off;
    proxy_buffering off;
    client_max_body_size 500m;
    client_body_timeout 900s;
    proxy_read_timeout 900s;
    proxy_send_timeout 900s;
}
```

Nginx 的 `500m` 为二进制单位，略大于应用严格执行的 500,000,000 字节。若已有 `/mcp/` 的 `^~` 或精确规则，按实际优先级配置专用 location，避免被通用 256 KB 限制覆盖。参考资料入口仍采用原限制，不因为工程导入而全部放宽。

## 本次真实验收（2026-11-17）

- 项目：`工程导入验收 · Coin Trail`，ID `4858498386634d5c82d8f0da95203054`。
- 通过认证 HTTP 上传原工程，再通过真实 MCP 创建、启动、查询和下载。四阶段均由服务器 API Key 的 `gpt-6.1-sol` 执行，没有使用 Codex 登录模型。
- 同一任务覆盖：计分规则修改、原金币 SVG 换色、新增暂停/恢复。原 logo、原测试与样式逐字节保留；不删除原功能。
- 独立测试阶段 7 项规则与回归测试通过，Chromium 桌面/手机检查通过；发布后再次实际操作计分、暂停、恢复、获胜和重开。移动端为浏览器触摸模拟，不冒称手机真机测试。
- [独立路径试玩](https://pagent.ahagamecenter.com/games/import-coin-trail/index.html)。本服务器通过实际服务入口 `127.0.0.1:24681` 验证页面和资源；本机访问公网 HTTPS 域名仍超时，因此没有把公网链路标成验证通过。
- 工程 ZIP 已通过 MCP 下载并核对 SHA-256 和保留文件，未带 Token 的下载返回 401。整整 500,000,000 字节 ZIP 的真实上传在同一服务入口返回 200；超过上限被拒绝。外层公网网关的正文上限需按前文部署要求保持一致。
- 最终差异报告与截图在该项目测试阶段产物中，源码 ZIP 路径为 `releases/modified-project.zip`。原始复测工程在仓库 `backend/tests/fixtures/import-game/`，方便继续回归。

## 自定义资源与原工程复验

`get_capabilities` 的 `import_runtime.static_asset_suffixes` 列出平台支持的静态资源扩展名，含 Odie 的 `.gb`。管理员可在服务器环境变量 `GAME_STATIC_ASSET_SUFFIXES` 中用逗号追加审核过的扩展名（如 `.meshdata,.atlasbin`），重启后生效。暂存、开发预览、发布使用同一份静态资源清单。原包的 `.htaccess`、`_headers`、`README.md` 及 JS 备份在私有 `.game-agent/build` 内保留原路径，项目测试可以核对其字节。预览和公开发布均排除这些文件。以源码根目录构建时，若原包没有 `tools/`，新建的该目录随可编辑工程 ZIP 交付。把交付 ZIP 重新导入时，构建会识别其中的 Node 命令行工具包，工具留在工程中，已有浏览器工具继续进入试玩目录。

独立代码或测试任务依次执行 `validate_imported_project` 的 `build`、`test`、`check`。构建和浏览器验收会逐页核对原 ZIP 已有的 HTTPS 广告脚本，将原地址匹配项记为 `original_ad_scripts`。缺少本地资源、引入其他外部脚本、项目脚本失败或浏览器异常仍会导致验收失败。单元测试单独返回实际退出码。公开离线发布另行检查全部资源引用和已确认阶段。

遇到资源 404 时，在原型阶段让 DeepAgent 调用 `prepare_project_environment`。此前失败的基线会重新构建并检查浏览器，已完成的基线继续沿用。查看 `staging.copied_files`、`staging.private_companions`、`staging.excluded_extensions` 和 `evidence/import-browser.json`。若当前运行停在人工提问，先从 `get_run.interrupts` 读取全部问题，再用 `answer_questions` 回传技术信息。

已导入的静态工程可以直接说“只在工厂浏览器试玩原包，测试外壳和内层入口，保留源文件，只交付报告”。`start_standalone_task` 可自动选择独立测试和只读试玩。显式调用示例为 `start_standalone_task({"project_id":"example-project","request_id":"test-original-001","stage":"test","runtime_only":true})`。服务端执行的 `inspect_import_runtime` 会核对冻结文件、暂存网页资源，并在桌面和手机视口逐个加载入口。Unity 的 `.unityweb` 按文件头识别 Brotli 或 gzip，按内层后缀返回 Wasm、JavaScript 或数据类型。运行结束后用该运行 ID 调用 `query_artifacts` 领取包含 HTTP 状态与 Unity 初始化结果的报告。

原型和测试阶段可调用 `probe_import_gameplay` 进一步操作已构建网页。每次调用打开一个全新的隔离浏览器会话，同一组动作连续执行。entry 默认为 index.html，viewport 可选 desktop 或 mobile，坐标采用 0 至 1 的视口比例。复测存档时，在同一组动作中操作游戏后追加 `reload`，以保持同一浏览器存储和端口。只读试玩交付报告；正式发布仍要求实际项目测试与功能验收。

```json
{"entry":"index.html","viewport":"mobile","actions":[{"action":"observe","wait_ms":2500},{"action":"tap","x":0.5,"y":0.72},{"action":"swipe","x":0.5,"y":0.65,"end_x":0.5,"end_y":0.3}]}
```

## 按原包引擎派工

上传后查看 `inspect_project_import`。已有项目直接用 `get_project(project_id)`，从 `source_import.engine_profile` 读取同一份判断，无需再次上传。多个入口时，选择包含想修改内容的工程根，再看以下字段。

| 字段 | 使用方式 |
| --- | --- |
| `source_engine`、`package_form`、`evidence` | 查看 Unity、Cocos 或 Web 的识别依据及源码、导出包形态。证据路径相对所选工程根，`unknown` 表示还要核实。 |
| `editable_scope`、`editor_version`、`web_entries` | 确认外部贴图或源资源能否直接修改，内层游戏该用哪个页面验证。 |
| `engine`、`supported`、`importable`（检查结果顶层） | `engine` 是启动方式。`supported` 表示可按当前 Web 路径执行，`importable` 也包括可独立分析、换图的编辑器源码。 |

远程客户端将项目 ID 和用户原话交给 `start_standalone_task`，例如“只换加载页 Logo，在手机和电脑确认新图可见，保留游戏内美术和玩法”。引擎由服务器识别。用户明确要求跨引擎重做时，可在创建项目的 `source_import.target_engine` 填 `cocos`、`unity` 或 `native-web`，把版本写入简报。

在网页创建项目时选择「基于上传工程继续开发」，上传 ZIP 后可展开「识别依据」。仅有编辑器源码且缺少可用构建方式时，网页可保存项目，复制项目 ID 交给 MCP 做单项美术或原型分析。若 ZIP 同时包含可运行的导出目录，可以另选该目录修改 Web 版本。源工程换图后需要从修改后的源码生成构建才能验收。独立美术运行可对静态包调用内部工具 `preview_imported_art`，得到桌面、手机截图及实际收到的资源哈希；画布内的动画须另取播放证据。

### Linux 服务器安装 Unity 素材导出工具

工厂通过 Bubblewrap 启动离线解析进程。使用系统 Python 建独立环境，保持主服务的 conda 环境可独立升级。以下命令已在 Ubuntu 22.04 x86-64 的系统 Python 3.10 与 conda Python 3.13 组合上验证。

```bash
/usr/bin/python3 -m venv --without-pip /opt/game-agent-tools/unitypy
python -m pip --python /opt/game-agent-tools/unitypy/bin/python install "UnityPy==1.25.4"
/opt/game-agent-tools/unitypy/bin/python -I -c 'import UnityPy; from importlib.metadata import version; print(version("UnityPy"))'
```

`GAME_UNITYPY_ENV` 可指定另一个由系统 Python 创建的环境目录。标准 Unity 数据及 gzip、Brotli、XZ 压缩由解析进程处理。已验证的 GPK5 网页格式会在另一个离线沙箱内使用原包提供的 `payload-decoder.js`。客户端使用工厂现有的 MCP 身份即可提交独立提取任务。

本机还在 `/opt/game-agent-tools/assetripper/2.0.0/` 安装了官方 Linux x64 版 AssetRipper，可由维护人员在隔离环境中做交叉检查。MCP 的自动导出使用 UnityPy。
