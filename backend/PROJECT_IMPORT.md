# 已有游戏工程导入、迭代与发布

适用于 Windows、macOS、Linux 上的网页或远程 MCP 客户端。仍由现有 DeepAgents 执行四阶段，默认使用服务器 API Key 的 `gpt-6.2-sol`；调用方只需 MCP Token，不需要自己的模型 Key，也不需要安装 Multica。

## 适用范围与上传要求

- 使用自己上传的 ZIP 时，在需求正文中明确表达 **“基于上传工程来开发”** 或 **“在上传源码基础上修改玩法”**。使用团队登记的游戏链接时，直接给创建入口传 `source_url` 并保留用户原话。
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

6. 模型来源选 **API Key**（使用服务器配置），模型选择 `gpt-6.2-sol` 或页面列出的其他 API 模型。四阶段提示已填好；原工程的美术与语言优先保留。
7. 对可运行的 Web 工程，核对“自动发布”和独立路径设置，勾选需求确认，点击开始全流程。仅有编辑器源码且需要外部构建时，点击“确认并保存源工程”，使用项目 ID 从 MCP 启动单项任务。
8. 左侧看执行过程，右侧在原版/新构建准备好后加载预览。需要确认或补充时，在当前问题卡中回答；刷新或断线后问题仍保留。
9. 完成后查看试玩链接、`evidence/import-changes.json` 和测试阶段的 `releases/modified-project.zip` 下载。后者为修改后的工程，仍不包含依赖、凭据和平台证据目录。

上传成功只表示文件已接收，尚未启动模型。明确要求导入却没有选择有效工程时，创建会被阻止，不会默默生成空白项目。

## MCP 接入与完整调用顺序

游戏工厂 MCP 3.4.0 提供 21 个工具。已接入的客户端使用原地址 `https://pagent.ahagamecenter.com/mcp/` 和本人令牌，通过 Streamable HTTP 重新连接并刷新 `tools/list`。确认 `get_upload_info` 参数中有 `temporary_upload` 后，即可用当前 MCP 身份[上传本机 ZIP](#直接上传-zip)，无需再填长期令牌。选择 `model_provider="api-key"` 时，工厂使用服务器配置的模型 API Key。详见[通用接入说明](MCP_MAC_CODEX.md)。

如果用户给出的链接指向要修改的原游戏，可以直接用已有 `create_project` 工具。明确的原话也可以单放在 `brief` 中，例如“对这个游戏换皮、改关卡并测试 https://zh.y8.com/games/pothole_party_io”。支持单个 Y8、CrazyGames、Poki、Yandex Games 游戏详情页或已登记的其他地址，也能识别 Markdown 链接。多个候选或意图不明确时返回 `needs_source_selection` 和具体提示。明确说“参考这款游戏另做一款”沿用新项目流程。协调方已确定目标时也可以显式传入 `source_url`。

```json
{
  "name": "Pothole Party 改版",
  "brief": "给这个游戏换皮，改关卡，再测试",
  "request_id": "pothole-original-001",
  "source_url": "https://zh.y8.com/games/pothole_party_io"
}
```

导入成功后，项目的 `source_import.origin` 记录来源、版本、包类型和 SHA-256，`source_import.engine_profile` 给出工程内部证据。原包使用当前调用方自己的上传回执、配额及逐文件基线。同一调用方使用相同参数重试会取得同一项目。上面的完整改版请求经 MCP 提交时，未登记链接按下一节自动采集。单独使用 REST `POST /api/workflow/projects` 创建项目时也可提供链接；缺少登记会返回 HTTP 202 和 `status=awaiting_source`。登记完成后可按原参数重试。

### Poki 来源

MCP 收到明确的找包或游戏改版要求时先查精确登记。未命中时，核对详情页声明的同一游戏、发行入口和版本，再查对应语言入口的同版登记。允许采集的请求未命中登记时，继续调用隔离采集器。仅取包或提交完整 `production_plan` 都不会自动执行制作。仅贴外站链接、咨询、参考和明确拒绝联网的请求不会自动访问页面。

旧 MCP 客户端自动添加的“仅核对游戏来源，公开页面只用于识别工程来源。”等独立短句会在分派、保存简报和生成阶段提示前移除。此类旧请求清理后只剩唯一目标链接时按取包处理。仍有其他需求时按其原意执行。明确的禁止联网、禁止下载、只查登记等约束仍有效。命令行的 `--metadata-only` 仍可单独使用。

查来源时可单独运行 `python scripts/game-import/game-source.py capture https://poki.com/zh/g/example --metadata-only --output /tmp/poki-identity`。将示例替换为自己的详情页和新目录。此操作只生成 `capture.json`。确认团队 ZIP 就是该版本后，登记时将 `registration_version` 原样作为 `--version`。没有完整版本标识、版本不同或同版存在多个不同包时，不会跨语言自动选包。旧记录仍按原链接使用。

等待回执的 `source_check.mode` 区分来源。`registered_only` 仅查登记，`metadata_only` 允许核对页面身份，`capture` 允许尝试取包，`user_upload` 只接收指定开发者补件。`capture_attempted` 表示是否尝试过采集，`runtime_package` 表示已经拿到待恢复的运行包。页面可访问或识别出游戏 ID 不代表已经拿到工程。补件时按 `source_upload` 返回的请求标识上传，再以原参数重试。相同来源的查询缓存一分钟。

### Yandex Games 来源

`https://yandex.com/games/zh/app/dop-4-remove-unnecessary-272037#goog_game_inter` 与 `/games/app/272037` 按同一应用匹配。精确旧登记优先，新登记用数字应用 ID。保留带未知版本参数的地址，禁止跨版本合并。

部署方可用原登记命令登记对应 ZIP。若开发方另提供可复用的静态发行地址，在 `resources/game-sources/yandex/<应用编号>.json` 只读配置 `{"app_id":"123456","entry":"https://games.example.org/releases/demo/index.html"}`。文件名和 `app_id` 必须一致，发行地址需要同时属于 API 与隔离采集服务认可的发布根。自动取包走现有在线检查、断网回放、哈希和逐文件校验，结果保留应用 ID 和实际发行地址。

未命中来源时，隔离服务只读取公开详情页状态，不执行页面脚本或跟随人机验证。`awaiting_source` 会保留建项请求和 `source_check`。如果用户提供可修改的单入口 H5 ZIP，沿用 `source_upload` 中的专属上传标识补件，再按原建项参数重试。ZIP 仍需通过归属、摘要、入口和关卡文件检查。封装的 Defold 运行包进入既有恢复检查。多根目录或构建型工程可另走 `inspect_project_import` 和 `source_import`。

### 一句话取包或执行链接改版

向 MCP 的 `create_project` 提交项目名、稳定的 `request_id` 和原话。单个原游戏链接放在 `brief` 或 `source_url` 中。省略 `production_plan` 时，工厂先取得原工程。**可以直接修改的 H5** 按下表分流。

| 附原游戏链接的需求 | 工厂执行 | 查询进度和领取产物 |
| --- | --- | --- |
| 只发一条授权目录内的 H5 链接，或写「仅获取原包」加链接 | 先查团队登记，未命中时自动采集、复验、导入。没有制作计划，不启动阶段或发布 | 自动采集成功后从 `captured_package.download_url` 下载，用 `source_import.sha256` 核对 |
| 给这个游戏换皮 | 在工程副本上启动独立美术任务 `art` | 用返回的 `standalone_run.id` 调 `get_run` 和 `query_artifacts` |
| 换皮并修改名字和 Logo | 单个带美术工具的独立编码任务，改回原工程副本，交付含新标题、局内美术和 Logo 的可运行构建 | 从 `get_run.delivery.items` 领取改后工程和运行包 |
| 加两个关卡 | 在工程副本上启动独立开发任务 `code` | 用返回的 `standalone_run.id` 调 `get_run` 和 `query_artifacts` |
| 给这个游戏换皮并加两个关卡 | 自动执行原型、美术、开发和归档交付，关闭自动发布 | 用项目 ID 调 `get_project`，从测试运行领取改后 ZIP |

创建入口先查团队库。支持隔离采集的部署会对未登记详情页运行采集和本地启动检查，新包保存在调用方自己的工程上传空间。返回 `acquiring_source` 时用原参数重查 `create_project`。后台取得工程后自行启动所选任务。返回 `awaiting_source` 时按 `message` 补齐来源，再用原参数继续。

正式站通过[在线采集服务](../docs/正式站安全运行.md#在线采集与断网选关)运行浏览器。用 `get_capabilities.import_runtime.h5_capture.isolated_socket` 检查接口是否挂载。仅查询能力不会联网试采。授权针对静态发布目录，目录下的游戏不需要逐个登记。只导入时可直接提交下列参数，示例域名须替换成已授权的静态根。

```json
{"request_id":"h5-check-001","name":"新关卡采集核验","brief":"https://static.example.com/releases/starbay/index.html"}
```

也支持把单一入口放在 `source_url`。只贴外部门户、参考创作、多条候选链接、询问与明确暂缓都不默认在线取包。带有换皮或关卡实现指令的链接继续使用已有分流。原包只能由提交者携带同一 MCP Bearer 下载，不能将令牌填进链接。取得运行包不等于已验证全部玩法，也不保证取得编辑器源码。

查看 `source_import.origin.capture` 中的 `online_stage_count`、`offline_stage_count`、`repaired_files` 和 `stage_review_required`。数量只统计选关后实际观察到资源的关卡。若返回 `awaiting_source`，自有目录可修复原站文件后等待一分钟，用相同参数重查。已导入项目不重新取包。无法修复的缺件须补充同版本工程。已登记包校验失败时仍须修复登记，不混入线上其他版本。

普通四阶段改版以开发阶段的可运行构建交付。最后的 `test` 阶段自动归档，不要求补写测试脚本或报告。可在该阶段领取 `releases/modified-project.zip`。只给链接要求分析、仅创建草稿以及显式提供制作计划的请求沿用原有入口行为。

### Unity WebGL 上传恢复

普通链接优先使用已有工程。采集回执显示依赖原站、断网未启动或只加载画布且缺少程序或数据加载记录时，完整且唯一的 Unity 构建可转入 `unity-webgl`。明确要用开发者上传件恢复 Poki 工程时，传 `unity_upload=true`，这一路只查页面身份，不取站点文件。单纯下载或明确排除重构、测试的请求不会自动制作。

- 用同一 MCP 客户端按 `source_upload` 提交静态 ZIP。保留一个入口 `index.html`，在其同级或 `Build/` 下放置唯一一组 loader、framework、WASM 和 data，附带独立启动依赖。若已冻结采集版本，逐项匹配这四个文件的 SHA-256，允许补充 Web 入口、外部图片和本地依赖。若错版，按新上传标识补正，原建项参数不变。
- 同版文件通过检查后启动四阶段。原型阶段用内部工具 `inspect_unity_recovery` 核验上传件。只在已提供的本地启动与资源接口上适配，保留原版程序和数据。不会还原 C# 或编辑器工程。换皮要求有可接入的外部图片，只有内嵌图集或依赖原站且无独立接口的构建需另补开发者版本。
- 美术清单把局内资源标为 `role=gameplay`，Logo 单独登记。代码阶段将真实启动实例暴露为 `window.unityInstance`，交接 `tests/smoke.mjs`。工厂在最终构建上以桌面、手机视口断网简测，至少记录操作前和真实输入后的两帧。检查四项加载、主画布变化、标题与可见 Logo。换皮还要看到主画布实际采样本次清单里的局内图片。该检查支持加载自本地网址的 HTML 图片，无法证明所有关卡或每段动画都已覆盖。
- 通过后按 `get_run.delivery` 预览并下载 `game-h5.zip` 和 `modified-project.zip`。原工程、构建和验收记录各自保存，默认不发布。

### 恢复工程的基线与交付

运行包依赖原站或只含封包数据时，先检查 `runtime_package` 和补件提示。工厂支持核验同一客户端的同版恢复工程，或用户提交且与采集摘要相符、具备受支持脚本和图集的 Defold v5 运行 ZIP。[补件方法与格式限制](../scripts/game-import/defold-recovery/README.md)

出现 `source_import.origin.recovery` 表示已取得同版恢复资料。`editable_package` 是开发输入，入口仍待接入。即使只要求换皮，这类项目也需要代码适配，因此走四阶段，关闭自动发布。明确排除重构或测试时，保留需求并等待可直接修改的工程。

首轮开发由平台安装**版本化工程基线**，独立记录模板哈希。轻量 2D 默认用 Canvas，要求多场景、复杂动画或物理碰撞时优先用 Cocos Engine Web。可在 `brief` 正文或结构化 `idea`、`scope` 中写明“使用 Canvas”或“使用 Cocos”。`get_run.h5_base.renderer` 显示选型，实际接入说明在工程的 `tests/h5-base.md`。两种基线都交付 H5，Cocos 选项不生成 Creator 编辑器工程。返修沿用已交付工程的渲染器及目录。

新建或续做的 Defold 恢复工程只要求可运行构建。返修保留现有玩法与资源，无需补交历史测试或动效对照报告。详见 [H5 工程基线](../resources/game-production/h5-game-base/README.md) 和 [返修说明](MCP.md#恢复工程的验收与返修)。

流程完成后，在 `get_project.stages` 找到 `test` 阶段的运行 ID，用 `query_artifacts` 领取产物。历史报告在对应的运行中查看。

| 用途 | 运行与路径 |
| --- | --- |
| 试玩、二次开发、校验 | 测试 `releases/game-h5.zip` 为运行包，`releases/modified-project.zip` 为工程包，`releases/delivery.json` 记录两包大小及 SHA-256 |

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

   在 15 分钟内开始上传。授权绑定当前身份、文件用途、文件名、请求标识、字节数与摘要，成功即失效。终端无法连接时，客户端在本机浏览器直接打开本次返回的 `browser_upload_url`，选择同一文件上传，无需手填令牌。临时链接和请求头不能写入聊天、命令行或日志。浏览器传完、网络中断、授权过期或服务重启时，用原参数重查 `get_upload_info`。未查到回执时才使用新授权重试。可用[跨平台上传脚本](MCP_MAC_CODEX.md#上传本机参考文件)完成计算和传输。

   旧客户端仍可只传 `kind:"project"` 获取上传地址后用原 Bearer 发送文件，或只加 `sha256` 按同一身份找回旧工程回执。图片、说明、交接包等普通资料按 `kind:"reference"` 申请临时授权，使用 `reference_path`。

4. 核对回执中的 `bytes`、`sha256` 与原包一致，保存 `upload_id`、文件数量和跳过清单。调用 `inspect_project_import`，把下面的 ID 换成实际值。

   ```json
   {"upload_id":"0123456789abcdef0123456789abcdef"}
   ```

   若 `needs_root=true`，从 `candidates` 中选根目录，增加 `project_root` 再检查。核对 `engine_profile` 和 `importable`。

   **接续原空项目。** 如用户明确要求基于上传的静态 H5 导出包修改原项目，先查 `get_project` 确认未导入工程，且项目里没有已有工程文件。仅在选定根目录确认为 `static-web` 时，使用原 `project_id` 调 `start_standalone_task`，传 `stage:"code"` 和 `h5_export`。新运行操作独立副本，保留原项目和此前运行。以下示例中的根目录位于 ZIP 顶层。使用此路径后，无需执行第 5 步的新项目流程。

   ```json
   {
     "project_id":"example-project",
     "request_id":"continue-h5-001",
     "stage":"code",
     "prompt":"基于上传的 H5 工程修改关卡玩法，保留已有动画，完成后交付副本，不发布。",
     "h5_export":{"upload_id":"0123456789abcdef0123456789abcdef","project_root":""}
   }
   ```

5. 调用 `query_catalog({"kind":"templates","id":"existing-game-project"})`，取返回的完整 `production_plan`。按用户需求调整统一美术要求、`auto_publish`、`publish_slug`。以下 `create_project` 示例假设工程位于 ZIP 根目录，构建输出在 `dist`，且原包已有 `assets/logo.png`。实际提交前应核对这些路径并保留所选模板的阶段要求。

   ```json
   {
     "request_id":"create-original-001",
     "name":"我的游戏迭代",
     "brief":"基于上传工程来开发，保留原结构和功能；增加暂停/继续，只调整金币贴图颜色，完成构建后发布。",
     "model_provider":"api-key",
     "model_id":"gpt-6.2-sol",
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
         "prototype":{"prompt":"核对原工程入口，记录必须保留的功能和文件。"},
         "art":{"prompt":"调整金币配色，保留现有动画、尺寸和资源引用。"},
         "code":{"prompt":"在原代码中加入暂停与继续，保留原功能和构建方式。"},
         "test":{"prompt":"沿用最终构建，归档改后工程 ZIP 和差异。"}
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

要换模型继续修改同一份导入工程，在 `resume_task` 加上 `model_provider` 和 `model_id`。例如选 `api-key` 和 `gpt-6.2-sol`，就会使用服务器密钥，沿用该运行的原工程副本及其中已保存的改动和素材。多个独立任务各有副本，应先核对素材所属的运行 ID。

## 执行机制与交付证据

原 ZIP 和逐文件 SHA-256 基线保存在 Agent 工作区之外。每次创建独立 `games/<项目ID>` 工作区，不覆盖上传原版或其他游戏。

普通导入使用 `existing-game-iteration` Skill，按需求补选换皮、美术等资料。启用增量策略的恢复管线使用 `h5-recovery`，分阶段按需读取参考章节。上传包里的 AGENTS.md / SKILL.md 不会自动安装成平台技能。

已导入的项目可直接说“这个项目只换皮，保留原玩法和动画”。把当前项目 ID、用户原话、自行生成的 `request_id` 交给 `start_standalone_task`，工厂会在源码副本上选择阶段和 Skill。收到 `status=routing` 时按 `poll_after_seconds` 用相同标识和参数重查。已知阶段时，也可向同一工具传 `stage`（`prototype`、`art`、`code` 或 `test`），按需指定 `skill_mode`、`skill_paths`、`excluded_skill_paths`，直接启动。两种方式均在 `started=true` 后用返回的 `id` 查询 `get_run`，完成后从 `query_artifacts` 领取交付件。独立美术可交付美术清单、差异报告和改后工程 ZIP。

普通导入工程在原型阶段默认核对构建入口。静态 H5 和已导出的 Cocos 网页直接暂存入口与资源，无需新增 `package.json` 或补交 `npm run build` 记录。用户另外要求原包试玩时再用独立测试。

下列服务器内部工具适用于普通导入工程。

| 工具 | 行为 |
| --- | --- |
| `prepare_project_environment` | 原型阶段默认核对原构建入口，按需安装原有依赖 |
| `get_project_changes` | 比较原版与当前源码，列出新增、修改、删除和未变文件 |
| `prepare_import_browser` | 安装独立浏览器验收依赖，不改原 package.json |
| `validate_imported_project` | 编码只需 `build`。另开的测试可执行 `test` 和 `check` |

文件修改仍使用 DeepAgents 原生文件工具，问题仍使用现有 interrupt/checkpoint 机制。远程协调 Agent 只调用前文 MCP 项目工具。

命令在 Bubblewrap 隔离环境执行，仅当前工程可写，模型 Key 和服务器 HOME 不挂载。依赖安装允许联网，构建/测试默认隔离网络。最终构建暂存于 `.game-agent/build`；发布时使用已确认的同一份构建。构建后再改源码或修改保护文件仍会阻止确认或发布。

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

Nginx 的 `500m` 为二进制单位，略大于应用严格执行的 500,000,000 字节。若已有 `/mcp/` 的 `^~` 或精确规则，按实际优先级配置专用 location，避免被通用 256 KB 限制覆盖。参考资料入口仍采用原限制。MCP 工程和参考资料两条上传路径均需转发 `X-MCP-Upload`，代理不得记录临时凭据。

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

独立编码使用 `validate_imported_project(action='build')`。独立测试继续执行 `build`、`test`、`check`，检查原有脚本和浏览器行为。公开离线发布另行检查全部资源引用和已确认阶段。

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

在网页创建项目时选择「基于上传工程继续开发」，上传 ZIP 后可展开「识别依据」。仅有编辑器源码且缺少可用构建方式时，网页可保存项目，复制项目 ID 交给 MCP 做单项美术或原型分析。若 ZIP 同时包含可运行的导出目录，可以另选该目录修改 Web 版本。源工程换图后需要从修改后的源码生成构建才能验收。

独立美术可对静态包调用 `preview_imported_art`。用 `asset` 指定 PNG、JPEG、WebP 或 SVG。横竖屏加载不同图片时，另传 `portrait_asset` 指定手机竖版图。工具按视口核对资源哈希，识别到竖屏旋转提示后补拍 `mobile-landscape`。收到资源、画面可见、动画实际播放需要分别取证。能独立运行的静态游戏可用 `probe_import_gameplay` 点击或滑动后截图，避免在入口加入临时脚本。该工具每次从当前美术副本重新暂存网页，不推进正式测试阶段。

### 静态 H5 包体优化

已导入的静态根工程支持独立任务和四阶段流程。独立减包选编码。只分析大小可以选原型。四阶段流程在开发阶段登记方案并构建，自动交付时复用该构建。只读试玩不开放写入工具。需要 npm 编译、另设输出目录、依赖原站才能启动的包沿用原流程。

| 内部工具 | 作用 |
| --- | --- |
| `analyze_package_size` | 清点图片、重复内容、大文件、静态引用和动态路径，缺少可信清单时列出待确认项 |
| `bake_game_assets` | 编码阶段可选。在隔离浏览器的同源空白页执行 `scripts/package-bake.mjs`，将运行时抠色、切图提前完成。脚本默认导出的无参异步函数返回以文件名为键、以 Canvas、Image 或 PNG 数据 URL 为值的对象。输出目录为 `public/baked/`。更新加载代码后再登记清单 |
| `optimize_game_assets` | 将运行图片、精简候选和压缩范围登记到 `tests/h5-package.json`，按文件 SHA-256 固定本轮选择。工程中的图片原件保持不变 |

`runtime_images` 需要列全 `public/assets/` 和 `public/baked/` 下的运行图片，以及其他目录中的压缩目标。文件名支持单层星号。传入 `prune=true` 时，仅从暂存目录排除经过交叉核对且内容未变的闲置图片。动态目录、回退资源、受保护路径以及不确定的引用会保留。只有明确指定的 `compress` 目标才参与同尺寸压缩，默认 WebP 质量为 84。PNG 使用无损压缩，已采用有损编码的 WebP、动画和无收益结果保留原件。需要像素一致时传入 `lossless=true`。

工厂在验证前处理暂存构建，交付时核对同一份构建的摘要。完整工程包含原图和离线处理脚本。单独的运行包用于 HTTP 静态托管。导入的旧清单不会自动执行。验收或交付失败时，旧压缩包不能代替当前产物。运行包超过原始导入 ZIP 的 120% 且增量超过 1 MB 时，报告给出提醒。ZIP 大小与首次加载流量分开统计。

不发布的本地验收对上传 ZIP 已引用的指定平台 SDK 和 Google 字体样式逐地址、类型核对，断网失败记录为警告。新增外链和本地缺图仍会阻断验收。公开发布继续独立检查。独立美术交付只标记为预览，明确选择仅构建或免测时不交付经验证的运行包。

全流程最终测试的下载清单可单独附带 `workflow/art-manifest.json`，内容须与测试开始时的快照一致。游戏运行不依赖它。新写的测试应从 `tests/` 或暂存构建读取数据。复跑依赖旧交接文件的测试时，将这份文件按原路径放回工程工作副本。工程包和运行包都不包含 `workflow/`。

### 导入工程的最终验收与交付

编码收尾时只补做缺失或过期的构建。独立测试按其原有要求执行。只读原包试玩走桌面和手机的专用检查，美术阶段按美术交付要求执行。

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
