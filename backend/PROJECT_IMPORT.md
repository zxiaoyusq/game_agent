# 已有游戏工程的导入、续做与交付

网页与 MCP 都通过同一个 DeepAgents 执行器处理原工程。提供链接、工程 ZIP 或已有项目编号，直接说明本次目标和限制。只要原包，可以仅导入。后续开发使用已得到的 `project_id`，无需再上传相同文件。接入配置和参数说明见 [MCP 客户端指南](MCP_CLIENT_GUIDE.md)。

## 适用范围与上传要求

- 使用自己上传的 ZIP 时，在需求正文中明确表达 **“基于上传工程来开发”** 或 **“在上传源码基础上修改玩法”**。使用团队登记的游戏链接时，直接给 `submit_task` 传 `source_url` 并保留用户原话。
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
5. 在创意框填写本次需求，例如「基于上传工程来开发，保留目录、动画和英文界面，点击加 2 分，10 分获胜。只修改金币颜色，给我能在手机和电脑上玩的版本。」
6. 选择「服务器 API Key」或「Codex CLI」。在「美术与参考」里补充图片或素材范围。在「执行与交付」中选填基线、版本目标和 Skill 偏好。只要建档或取包时勾选「仅准备工程」。
7. 核对内容后点击「确认并开始任务」。左侧查看工作记录、问题和回复，右侧查看当前运行的预览与产物。每次切换运行都应核对对应版本。
8. 完成后可用「继续这个项目」输入下一项需求，默认从当前工程版本继续。需要用历史版本时，在「任务设置」选择开发起点。希望公开试玩时，选择当前已验收版本，再点击「一键发布」并确认。

上传成功只表示文件已接收，尚未启动模型。明确要求导入却没有选择有效工程时，创建会被阻止，不会默默生成空白项目。

## MCP 接入与完整调用顺序

在 `https://pagent.ahagamecenter.com/mcp/` 刷新工具目录。调用 `get_capabilities`，确认 `workflow_features` 中的 `unified_task` 和 `project_import` 为真。新项目和文件上传还要有 `can_create_projects` 权限。上传步骤见[直接上传 ZIP](#直接上传-zip)。

| 起点 | 传给 `submit_task` 的字段 |
| --- | --- |
| 已在工厂建档的项目 | `project_id`。要指定某次已交付的工程，再传同项目的 `base_run_id` |
| 本次要修改的游戏链接 | `source_url` 指向原游戏，`prompt` 保留请求内容。仅作参考的链接不要填入该字段 |
| 本地 ZIP | 先检查工程，在 `source_import` 内传 `upload_id`、`project_root` 和其他实际选项 |
| 补充的图片、说明或附件 | 传给 `references` 数组，元素取上传回执中的 `reference_path` |

前三种起点每次只选一种。每次提交都传稳定的 `request_id` 和原话 `prompt`。例如修改这个链接指向的游戏时，可提交以下参数。

```json
{
  "name": "Pothole Party 改版",
  "prompt": "给这个游戏换皮，改关卡，再测试。保留原来的操作方式。",
  "request_id": "pothole-original-001",
  "source_url": "https://zh.y8.com/games/pothole_party_io"
}
```

1. 保存受理回执的 `task_id`。按 `poll_after_seconds` 调用 `get_task({"task_id":"实际任务编号"})`。`phase`、`understanding`、`goals` 分别说明当前步骤、系统理解和目标。这个查询不会再次取包或启动任务。
2. `needs_clarification` 或 `needs_source_selection` 时，根据 `message` 确认描述或选择正确工程。修改输入后用新 `request_id` 提交。`awaiting_source` 时先看 `source_check` 和 `source_upload`，补件后用原参数重试。无法采集时不要把空白项目或单图当作改版完成。
3. 取得 `project_id` 后，可通过 `get_project` 核对 `source_import.origin`、`source_import.engine_profile` 和 `current_version`。只取包的任务在项目准备完成后结束，`started=false`，不会生成制作运行。
4. 有 `run_id` 后，调用 `get_run` 查看进度、问题与产物，首次可传 `after_event=0`，此后按 `next_event_cursor` 续读。需要核对技能和导入证据时加 `include_details=true`。`awaiting_input` 时按 `next_question_offset` 读齐 `interrupts`，用 `answer_questions` 提交全部问题的真实答复。
5. 结束后用 `get_run.delivery.items` 查看快捷下载，完整清单使用 `query_artifacts`。`completed` 只代表本次任务完成，验收和公开状态另外核对。详见[验收与交付](#导入工程的最终验收与交付)。

停止和恢复时用最新查询回执给出的 `control_target`。派发前可调用 `cancel_task`，已经派发则按 `run_id` 和 `attempt` 控制当前运行。运行失败、取消或中断后，可以在 `resume_task` 中显式指定 `model_provider` 和 `model_id`，保留原检查点与已有物料。详见[任务控制](MCP.md#5-交付发布取消与恢复)。

### 一句话取包或执行链接改版

明确只要工程时，将 `prepare_only` 设为 `true`。下面的示例请换成实际游戏地址。

```json
{"request_id":"h5-check-001","prompt":"仅获取原工程，暂不开发","source_url":"https://static.example.com/releases/starbay/index.html","prepare_only":true}
```

后续在该项目上换皮、改玩法或增加关卡，只需再次调用 `submit_task`。组合需求一次提交即可，通常无需指定 `stage`。用户明确不需要测试时可保留原话，或显式传 `execution.verification="none"`。免测不等于已验证。

```json
{"request_id":"h5-revision-002","project_id":"example-project","prompt":"把主角换成熊猫，原动画和背景不变，增加第二关，不用测试。","execution":{"verification":"none"}}
```

平台先检查团队登记。需要采集时，通过[在线采集服务](../docs/正式站安全运行.md#在线采集与断网选关)检查游戏页面和本地启动情况。`get_capabilities.import_runtime.h5_capture.isolated_socket` 表示隔离采集接口是否挂载。采集获得的可能是可运行发行包，是否有完整编辑器源码要看 `engine_profile`。

查看 `source_import.origin.capture` 中的 `online_stage_count`、`offline_stage_count`、`repaired_files` 和 `stage_review_required`。数量只统计选关后实际观察到资源的关卡。若返回 `awaiting_source`，自有目录可修复原站文件后等待一分钟，用相同参数重查。已导入项目不重新取包。无法修复的缺件须补充同版本工程。已登记包校验失败时仍须修复登记，不混入线上其他版本。

### Poki 来源

按原链接查询团队登记。需要核对跨语言同版来源时，使用详情页声明的游戏标识、发行入口和版本。未找到匹配包时，按用户对联网和取包的要求处理。

查来源时可单独运行 `python scripts/game-import/game-source.py capture https://poki.com/zh/g/example --metadata-only --output /tmp/poki-identity`。将示例替换为自己的详情页和新目录。此操作只生成 `capture.json`。确认团队 ZIP 就是该版本后，登记时将 `registration_version` 原样作为 `--version`。没有完整版本标识、版本不同或同版存在多个不同包时，不会跨语言自动选包。旧记录仍按原链接使用。

等待回执的 `source_check.mode` 区分来源。`registered_only` 仅查登记，`metadata_only` 允许核对页面身份，`capture` 允许尝试取包，`user_upload` 只接收指定开发者补件。`capture_attempted` 表示是否尝试过采集，`runtime_package` 表示已经拿到待恢复的运行包。页面可访问或识别出游戏 ID 不代表已经拿到工程。补件时按 `source_upload` 返回的请求标识上传，再以原参数重试。

### Yandex Games 来源

`https://yandex.com/games/zh/app/dop-4-remove-unnecessary-272037#goog_game_inter` 与 `/games/app/272037` 按同一应用匹配。精确旧登记优先，新登记用数字应用 ID。保留带未知版本参数的地址，禁止跨版本合并。

部署方可用原登记命令登记对应 ZIP。若开发方另提供可复用的静态发行地址，在 `resources/game-sources/yandex/<应用编号>.json` 只读配置 `{"app_id":"123456","entry":"https://games.example.org/releases/demo/index.html"}`。文件名和 `app_id` 必须一致，发行地址需要同时属于 API 与隔离采集服务认可的发布根。自动取包走现有在线检查、断网回放、哈希和逐文件校验，结果保留应用 ID 和实际发行地址。

未命中来源时，隔离服务只读取公开详情页状态，不执行页面脚本或跟随人机验证。`awaiting_source` 会保留建项请求和 `source_check`。如果用户提供可修改的单入口 H5 ZIP，沿用 `source_upload` 中的专属上传标识补件，再按原任务参数重试。ZIP 仍需通过归属、摘要、入口和关卡文件检查。封装的 Defold 运行包进入既有恢复检查。多根目录或构建型工程可另走 `inspect_project_import` 和 `source_import`。

### Unity WebGL 上传恢复

若回执提示依赖原站、缺少完整加载记录或断网未能启动，先检查 `source_check`、`recovery` 和 `runtime_package`。当服务要求补充同版 Unity 构建时，按返回的 `source_upload` 处理。

- 用同一 MCP 客户端按 `source_upload` 提交静态 ZIP。保留一个入口 `index.html`，在其同级或 `Build/` 下放置唯一一组 loader、framework、WASM 和 data，附带独立启动依赖。若已冻结采集版本，逐项匹配这四个文件的 SHA-256，允许补充 Web 入口、外部图片和本地依赖。若错版，按新上传标识补正，原任务参数不变。
- 工厂核对同版 loader、framework、WASM 和 data，保留原版程序与数据。运行包通常不包含 C# 及编辑器目录。补充外置图片、替换内嵌图集与修改源码需要不同的工程条件。
- 已有核验完成的原生贴图候选时，可走 [Unity WebGL 回写](MCP.md#将已备妥的贴图写入-unity-webgl-隔离项目)。普通游戏改版仍使用 `submit_task`。
- 检查实际报告中的资源加载、画布变化、触摸输入和局内图片采样。启动页可见不足以证明新素材已用于局内，双视口通过也不能替代关卡、付费或存档专项验证。

### 恢复工程的基线与交付

运行包依赖原站或只含封包数据时，先检查 `runtime_package` 和补件提示。工厂支持核验同一客户端的同版恢复工程，或用户提交且与采集摘要相符、具备受支持脚本和图集的 Defold v5 运行 ZIP。[补件方法与格式限制](../scripts/game-import/defold-recovery/README.md)

`source_import.origin.recovery` 表示已有同版恢复资料。`editable_package` 是开发输入，入口和游戏逻辑可能仍需接入。若是否允许重构不明确，先澄清范围。恢复包、原包和可玩构建分别核对。下载原包和恢复基线须使用原提交身份并具备创建权限。

需要重建 H5 基线时，目标可在 `prompt` 中说明。轻量 2D 可使用 Canvas，多场景、动画或物理需求可使用 Cocos Engine Web。两者都产出 H5，Creator 项目还需要编辑器源码及对应构建环境。可查看工程中的 `tests/h5-base.md` 和 [H5 工程基线说明](../resources/game-production/h5-game-base/README.md)。已交付的可编辑工程优先从 `current_version` 继续，避免重复恢复原包。

### 维护者获取并登记游戏包

在仓库根目录激活 conda base，使用 `scripts/game-import/game-source.py`。MCP 收到单个游戏的换皮或关卡开发需求时会在后台复用这个工具获取未登记的原版。维护者也可单独使用命令行采集和登记。以下命令分别演示从试玩页取得实际运行文件、下载固定提交，以及将核实的包交给创建入口。

```bash
python scripts/game-import/game-source.py capture "$GAME_PAGE" --output "$NEW_CAPTURE"
python scripts/game-import/game-source.py fetch-github "$COMMIT_URL" --output "$NEW_SOURCE"
python scripts/game-import/game-source.py register "$GAME_PAGE" "$VERIFIED_ZIP" \
  --kind web-release --title "$GAME_TITLE" --version "$RELEASE_VERSION"
```

**CrazyGames 与 Poki** 使用页面声明的游戏 ID、版本或启动器识别游戏。在该详情页正常试玩，保存游戏框架中当前发布目录内的完整响应。Poki 会进一步核对启动器、游戏 UUID 和实际构建子帧。每次试玩写入 `observation-N.json`，文件清单及哈希见 `capture.json`。工具在本地以原字节启动 ZIP 对应的文件，公网断开，回放结果见 `replay.json`。

对 CrazyGames 和 Poki 的 `capture` 加上 `--actions 玩家操作.json`，线上和本地都会执行同一组操作。先用 `expect` 标识进入游戏，再用 `click`、`tap` 或 `press` 操作，最后用 `expect` 核对变化后的游戏状态。若资源按关卡或随机播放加载，可用 `--sessions 5` 合并同版本的多次试玩。已从游戏清单核实的资源相对路径可以通过 `--require-files 清单.json` 传入，此清单仅用于核对缺件。示例中的四份动作和资源清单可用于复测。[四款游戏实测](../ref/链接转工程_四款实测_2026-12-08/实测报告.md)

**本站发布入口**　对已授权的 `/games/<游戏名>/index.html`，仅当响应头与本站发布规则一致、入口首个 `<head>` 紧接网关注入的 `/game-runtime.js` 时，采集器移去这一段。保留游戏自身字节，在 `observation-1.json` 的 `gateway` 保存原响应长度、摘要和移除项，入口文件摘要以还原后的包内字节为准。其他目录保留原响应。

**关卡资源怎样核验**

1. 授权静态根下的入口格式为 `<发布根>/<游戏名>/index.html` 或 `<发布根>/<游戏名>/`。只允许同一目录的静态 GET。工厂核对 HTML、JS、JSON、glTF 和 Tiled 中指向本地关卡的声明，按已知路径最多补两层依赖。离线回放若又发现具体缺件，补齐后再断网复验一次。总计最多补取 64 项。每批都重新核对入口，拒绝混入同路径不同内容的响应。
2. 在线和离线都识别可见的 `data-action="select-level"` 等明确开始或选关入口及 `data-map`、`data-level`、`data-stage` 的原生按钮和选项。最多探测 6 个，跳过可识别的广告、购买、表单、锁定和外链。自有站点每关使用新上下文。门户页在线选关须由管理员逐页授权。纯画布菜单、登录或解锁后才出现的关卡需要额外试玩。不能根据缺失编号猜测文件或以重复停留在教学页代替选关。
3. 查看 `replay.json` 中的 `stage_probes`、`local_loaded` 和 `local_failures`。完整 GET 请求表示浏览器收到了文件，是否解析成功、是否切到备用场景仍需结合实际游戏状态判断。关卡只重复加载启动文件、超时或探测被截断时应补验。
4. 查看 `capture.json` 的 `level_assets`。按 `declared` 定位引用文件，按 `missing` 和 `invalid` 补齐明确缺件或异常文件。空文件、HTML 错误页或长度不符的 GLB 均不能充当模型。`unobserved` 表示文件在包内但未见完整加载，`stage_gaps` 表示选关标记有唯一同名目标却未在该次切换中观察到对应请求。预加载的资源也可能有此提示。`dynamic_sources` 和 `scan_truncated` 表示无法静态穷举的部分。
5. 新登记和复用旧登记的 `web-release` 都会重读 ZIP。明确缺件会阻止建立基线，MCP 返回 `awaiting_source` 和路径。补齐同版本发布包、更新登记后，可用原请求重试。独立美术预览和正常 H5 运行包交付还会核对归档，已交付的历史版本保持不变。新交付的 `package-report.json` 会提示缺少加载证据的资源。

| CrazyGames / Poki 的回执状态 | 处理方式 |
| --- | --- |
| `verified_runtime` | 已在原站及断网副本通过指定玩法，核对回执后可作为 `web-release` 登记。验收范围见具体操作和资源清单。 |
| `observed_runtime` | 已取得发布文件，按回执补充玩法断言或核对未覆盖的选关操作。 |
| `incomplete_runtime` | 查看缺件、未完成响应和运行错误，补做相应的试玩或取得开发者构建。 |
| `host_bound` | 原版会跳转至外部宿主。归档可供分析，工厂等待独立渠道构建或开发工程。 |
| `awaiting_source` | 仅有详情页、访问提示或未加载到游戏，保留诊断回执。 |

这两个平台的 `capture` 命令通过验收返回 0，完成观察但仍需补源或补证返回 2，工具执行或输入发生错误时返回 1。带有此类回执的 ZIP 登记时会复查文件名、来源、包类型、摘要和验收状态。

**Y8** 也可以沿用 `capture-y8`。工具识别已声明的托管 iframe，用匿名 Chromium 等待画布及资源响应，保留该构建实际返回的文件，输出 ZIP、`observation.json` 和 `capture.json`，覆盖标记为 `observed-runtime`。若已从作者工程生成同渠道 ZIP，加 `--compare-build "$CHANNEL_BUILD_ZIP"` 可按已知文件清单从 CDN 实取，逐项检查长度及 SHA-256，通过后覆盖标记为 `channel-build-match`。

无对照包时使用服务器现有 Playwright 浏览器。可用 `GAME_IMPORT_BROWSER_PATH` 指向浏览器缓存，用 `GAME_IMPORT_PLAYWRIGHT_MODULE` 指向 Node 模块目录。Linux root 环境使用 Bubblewrap 启动隔离的浏览器。公开试玩受限或未捕获到游戏表面时，工具会报告获取失败。其他站点可直接登记已核实的团队 ZIP。使用 `--kind developer-source` 和固定提交 URL 可单独登记开发源工程。

登记项与按 SHA-256 保存的 ZIP 位于 `resources/game-sources/records`、`resources/game-sources/archives`，部署时需要同时携带。维护者通过 `--replace` 显式切换链接的当前版本，已创建项目继续使用首次冻结的基线。[Pothole Party.io 实包与验证记录](../ref/PotholeParty_工程获取_2026-12-08/工程获取记录.md)

### 直接上传 ZIP

配置好 MCP 后，可以直接说「把本机下载目录下的 game.zip 作为工程上传，告诉我能否改，先不开发」。若用户只要求上传或检查，到第 4 步即可。

1. 用 `get_capabilities` 确认 `workflow_features.project_import=true` 且 `can_create_projects:true`。从能读取原文件的客户端计算字节数和 SHA-256，服务端无法读取另一台电脑的路径。
2. 向 `get_upload_info` 提交以下参数，文件名、大小和摘要换成实际值。`request_id` 可省略，默认由服务器按文件信息稳定生成。已有 `matched_upload` 对象时直接用该回执进入第 4 步。

   ```json
   {
     "kind": "project",
     "temporary_upload": true,
     "filename": "my-game.zip",
     "size_bytes": 140288,
     "sha256": "<本机 ZIP 的 64 位十六进制摘要>"
   }
   ```

3. 只向配置的工厂同源 `url` 发送 HTTP POST。用返回的 `filename` 和 `request_id` 作 URL 编码后的查询参数，使用 `upload_headers` 中的 `X-MCP-Upload`，正文为 `application/octet-stream` 原始 ZIP 字节。禁止跟随重定向或混用 Bearer。

   在 15 分钟内开始上传。授权绑定当前身份、文件用途、文件名、请求标识、字节数与摘要，成功即失效。终端无法连接时，客户端在本机浏览器直接打开本次返回的 `browser_upload_url`，选择同一文件上传，无需手填令牌。临时链接和请求头不能写入聊天、命令行或日志。浏览器传完、网络中断、授权过期或服务重启时，用原参数重查 `get_upload_info`。未查到回执时才使用新授权重试。可用[跨平台上传脚本](MCP_MAC_CODEX.md)完成计算和传输。

   也可只传 `kind:"project"` 获取上传地址后用原 Bearer 发送文件，或只加 `sha256` 按同一身份找回旧工程回执。图片、说明、交接包等普通资料按 `kind:"reference"` 申请临时授权，使用 `reference_path`。

4. 核对回执中的 `bytes`、`sha256` 与原包一致，保存 `upload_id`、文件数量和跳过清单。调用 `inspect_project_import`，把下面的 ID 换成实际值。

   ```json
   {"upload_id":"0123456789abcdef0123456789abcdef"}
   ```

   若 `needs_root=true`，从 `candidates` 中选根目录，增加 `project_root` 再检查。核对 `engine_profile` 和 `importable`。

5. 基于检查结果把原包交给 `submit_task`。静态工程输出目录填 `""`，构建型工程按实际配置填写。`preserve_paths` 用工程根目录内真实存在的文件路径。示例假设原工程的构建输出是 `dist`，并且需要保留 `assets/logo.png`。

   ```json
   {
     "request_id": "import-coin-001",
     "name": "金币游戏迭代",
     "prompt": "基于上传工程来开发，保留原玩法和动画，增加暂停与继续，只调整金币贴图颜色，构建并检查能否正常运行。",
     "source_import": {
       "upload_id": "0123456789abcdef0123456789abcdef",
       "project_root": "",
       "output_dir": "dist",
       "entry": "index.html",
       "preserve_paths": ["assets/logo.png"]
     }
   }
   ```

6. 保存 `task_id`，按[统一查询步骤](#mcp-接入与完整调用顺序)获取进度和交付。若只要求导入而不制作，步骤 5 中改用实际原话并传 `prepare_only=true`。后续用 `project_id` 开发，不必重新上传或新建项目。

**接续已有空项目**。用户希望沿用空项目编号时，先确认该项目没有原工程或已交付版本，并核对 `get_project` 和 `inspect_project_import`。若上传包为静态 H5 导出包，在 `submit_task` 中同时提供原 `project_id` 和 `h5_export`，不再附加 `source_import`。此路径仅适用于静态 Web 开发，不能合并已有历史版本。

```json
{
  "project_id":"example-project",
  "request_id":"continue-h5-001",
  "prompt":"基于上传的 H5 工程修改关卡玩法，保留已有动画，完成后交付副本，不发布。",
  "h5_export":{"upload_id":"0123456789abcdef0123456789abcdef","project_root":""}
}
```

## 执行机制与交付证据

原 ZIP 和逐文件 SHA-256 基线保存在 Agent 工作区之外。每次创建独立 `games/<项目ID>` 工作区，不覆盖上传原版或其他游戏。

普通导入使用 `existing-game-iteration` 迭代规范，按需查找专门的美术、引擎分析、重构或交付 Skill。上传包中的 `AGENTS.md`、`SKILL.md` 不会自动安装为平台技能。控制范围和参考资料时，建议保留原话，必要时再传 `skill_paths`、`excluded_skill_paths` 或 `image_budget`。

静态 H5 和导出的 Cocos 网页可以直接暂存入口与资源。需要编译的工程按实际脚本构建。下面的工具由服务器上的 DeepAgent 使用，客户端无需逐个调用。

| 工具 | 行为 |
| --- | --- |
| `prepare_project_environment` | 核对原构建入口，按需安装原有依赖 |
| `get_project_changes` | 比较原版与当前源码，列出新增、修改、删除和未变文件 |
| `prepare_import_browser` | 安装独立浏览器验收依赖，不改原 package.json |
| `validate_imported_project` | 按目标核对 `build`，需要时执行 `test` 和 `check` |

文件修改使用 DeepAgents 工具，问题通过检查点中断和答复继续。工程命令在隔离环境执行，模型密钥和服务器 HOME 不挂载。依赖安装按部署网络配置执行，构建和测试默认隔离网络。最终构建暂存于 `.game-agent/build`，验收与发布核对同一份文件。构建后再改源码需重新核验，受保护文件须匹配基线。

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
    proxy_set_header X-MCP-Upload $http_x_mcp_upload;
    proxy_request_buffering off;
    proxy_buffering off;
    client_max_body_size 500m;
    client_body_timeout 900s;
    proxy_read_timeout 900s;
    proxy_send_timeout 900s;
}
```

Nginx 的 `500m` 为二进制单位，略大于应用严格执行的 500,000,000 字节。若已有 `/mcp/` 的 `^~` 或精确规则，按实际优先级配置专用 location，避免被通用 256 KB 限制覆盖。参考资料入口仍采用原限制。MCP 工程和参考资料两条上传路径均需转发 `X-MCP-Upload`，代理不得记录临时凭据。

### 历史回归样例

2026-11-17 的 Coin Trail 旧版本验收记录保留在 `4858498386634d5c82d8f0da95203054`。该轮通过 HTTP 上传原工程、MCP 下载核验，以及 Chromium 桌面和移动视口操作检查。原始测试工程见 [import-game](tests/fixtures/import-game/)。此记录仅作历史对照，不代表当前部署已完成验收。

## 自定义资源与原工程复验

`get_capabilities` 的 `import_runtime.static_asset_suffixes` 列出平台支持的静态资源扩展名，含 Odie 的 `.gb`。管理员可在服务器环境变量 `GAME_STATIC_ASSET_SUFFIXES` 中用逗号追加审核过的扩展名（如 `.meshdata,.atlasbin`），重启后生效。暂存、开发预览、发布使用同一份静态资源清单。原包的 `.htaccess`、`_headers`、`README.md` 及 JS 备份在私有 `.game-agent/build` 内保留原路径，项目测试可以核对其字节。预览和公开发布均排除这些文件。以源码根目录构建时，若原包没有 `tools/`，新建的该目录随可编辑工程 ZIP 交付。把交付 ZIP 重新导入时，构建会识别其中的 Node 命令行工具包，工具留在工程中，已有浏览器工具继续进入试玩目录。

遇到资源 404，先比较导入清单、构建输出目录与 `.game-agent/build`，再核对 `staging.copied_files`、`staging.private_companions`、`staging.excluded_extensions` 和 `evidence/import-browser.json`。已完成的原包基线可以复用，明确要求复验时说明目标入口与操作。

已导入的静态工程可向 `submit_task` 提交「只在工厂浏览器试玩原包，测试外壳和内层入口，保留源文件，只交付报告」。工厂可选择只读试玩，核对冻结文件、暂存网页资源并逐个加载入口。Unity 的 `.unityweb` 按文件头识别 Brotli 或 gzip，按内层后缀返回 Wasm、JavaScript 或数据类型。

工厂内部可调用 `probe_import_gameplay` 进一步操作已构建网页。每次调用打开一个全新的隔离浏览器会话，同一组动作连续执行。entry 默认为 index.html，viewport 可选 desktop 或 mobile，坐标采用 0 至 1 的视口比例。复测存档时，在同一组动作中操作游戏后追加 `reload`，以保持同一浏览器存储和端口。只读试玩交付报告。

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

用户明确要求跨引擎重做时，原工程上传可在 `source_import.target_engine` 填 `cocos`、`unity` 或 `native-web`，将目标版本及预期交付写进 `prompt`。网页中上传 ZIP 后可展开「识别依据」。缺少匹配的编辑器时可先做工程分析或修改适用资源。若 ZIP 同时带可运行导出目录，可选该目录改 Web 版本。源工程换图后仍需重新构建才能验证。

美术任务可对静态包调用 `preview_imported_art`。用 `asset` 指定 PNG、JPEG、WebP 或 SVG。横竖屏加载不同图片时，另传 `portrait_asset` 指定手机竖版图。工具按视口核对资源哈希，识别到竖屏旋转提示后补拍 `mobile-landscape`。收到资源、画面可见、动画实际播放需要分别取证。能独立运行的静态游戏可用 `probe_import_gameplay` 点击或滑动后截图，避免在入口加入临时脚本。该工具每次从当前美术副本重新暂存网页。

### 静态 H5 包体优化

已导入的静态根工程可提出「只分析包体大小」或「精简运行包但保留原始工程素材」。只读分析不修改文件。需要 npm 编译、另设输出目录或依赖外部服务的包，应先确认当前构建方式是否支持相应优化。

| 内部工具 | 作用 |
| --- | --- |
| `analyze_package_size` | 清点图片、重复内容、大文件、静态引用和动态路径，缺少可信清单时列出待确认项 |
| `bake_game_assets` | 编码阶段可选。在隔离浏览器的同源空白页执行 `scripts/package-bake.mjs`，将运行时抠色、切图提前完成。脚本默认导出的无参异步函数返回以文件名为键、以 Canvas、Image 或 PNG 数据 URL 为值的对象。输出目录为 `public/baked/`。更新加载代码后再登记清单 |
| `optimize_game_assets` | 将运行图片、精简候选和压缩范围登记到 `tests/h5-package.json`，按文件 SHA-256 固定本轮选择。工程中的图片原件保持不变 |

`runtime_images` 需要列全 `public/assets/` 和 `public/baked/` 下的运行图片，以及其他目录中的压缩目标。文件名支持单层星号。传入 `prune=true` 时，仅从暂存目录排除经过交叉核对且内容未变的闲置图片。动态目录、回退资源、受保护路径以及不确定的引用会保留。只有明确指定的 `compress` 目标才参与同尺寸压缩，默认 WebP 质量为 84。PNG 使用无损压缩，已采用有损编码的 WebP、动画和无收益结果保留原件。需要像素一致时传入 `lossless=true`。

工厂在验证前处理暂存构建，交付时核对同一份构建的摘要。完整工程包含原图和离线处理脚本。单独的运行包用于 HTTP 静态托管。导入的旧清单不会自动执行。验收或交付失败时，旧压缩包不能代替当前产物。运行包超过原始导入 ZIP 的 120% 且增量超过 1 MB 时，报告给出提醒。ZIP 大小与首次加载流量分开统计。

本地离线验收会逐项核对原包已经引用的指定平台 SDK 和 Google 字体样式，允许作为警告的外部请求以报告为准。新增外链或本地缺件仍可能阻止验收。公开发布另有资源检查。

### 导入工程的最终验收与交付

| 核对项 | 查看方式 |
| --- | --- |
| 实际改动 | `evidence/import-changes.json`、受保护文件摘要及构建回执 |
| 版本绑定 | `get_project.current_version` 记录运行编号、交付包编号、构建摘要和入口 |
| 可编辑源码 | `query_artifacts` 中的 `releases/modified-project.zip` |
| 静态运行包 | `releases/game-h5.zip`，解压后用 HTTP 静态服务打开 |
| 验证证据 | `delivery_check.verification` 与 `visual_review`，逐项目标核对操作、截图和限制 |

游戏任务默认核对实际改动及桌面和手机视口的启动画面。双视口检查不能保证全部玩法、广告和存档已验证。`verification="none"` 的输出是免测版本，可以下载和预览，不能当作已验收版本发布。纯策划、图片或分析任务按本次目标交付对应文件，不要求生成两份游戏 ZIP。

发布需要用户另行授权，`publish_project` 同时传 `project_id`、当前已验收版本的 `run_id`、`slug` 和新 `request_id`。游戏公开路径为 `/games/<slug>/index.html`。原包、候选预览和未通过检查的旧包不能代替新版本。

从旧运行取回工程时，在 `query_artifacts` 查找 `releases/modified-project.zip`，用本次返回的 SHA-256 校验下载内容。曾经混入平台会话文件的交付包已有新的产物编号和校验值，`replaces_artifact_id` 对应旧编号。可用净化版 ZIP 开始下一次工程导入。

### Linux 服务器安装 Unity 素材导出工具

工厂通过 Bubblewrap 启动离线解析进程。使用系统 Python 建独立环境，保持主服务的 conda 环境可独立升级。以下命令已在 Ubuntu 22.04 x86-64 的系统 Python 3.10 与 conda Python 3.13 组合上验证。

```bash
/usr/bin/python3 -m venv --without-pip /opt/game-agent-tools/unitypy
python -m pip --python /opt/game-agent-tools/unitypy/bin/python install "UnityPy==1.25.4"
/opt/game-agent-tools/unitypy/bin/python -I -c 'import UnityPy; from importlib.metadata import version; print(version("UnityPy"))'
```

`GAME_UNITYPY_ENV` 可指定另一个由系统 Python 创建的环境目录。标准 Unity 数据及 gzip、Brotli、XZ 压缩由解析进程处理。已验证的 GPK5 网页格式会在另一个离线沙箱内使用原包提供的 `payload-decoder.js`。客户端使用工厂现有的 MCP 身份即可提交独立提取任务。

本机还在 `/opt/game-agent-tools/assetripper/2.0.0/` 安装了官方 Linux x64 版 AssetRipper，可由维护人员在隔离环境中做交叉检查。MCP 的自动导出使用 UnityPy。
