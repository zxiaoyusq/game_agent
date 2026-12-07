# Merge Adventure（AHA 96676）原型定义

## 本阶段结论

原版通过隔离启动，真实 Chromium 的桌面和手机视口均进入第一章；手机复现了第一次教程合成。原版基线、批次和映射计划已落盘。**原版加载图的隔离替换/回滚路线已通过结构单测；Unity 内嵌贴图写回未验证，当前不能交付全量换皮候选。** 本阶段未生成正式图，未修改原运行文件，未创建最终 ZIP，自动发布保持关闭。项目回执日期：2026-12-01（UTC，来自任务记录；工具未返回各步骤执行 UTC 时间）。

## 1. 输入和原版证据

- 导入发布包回执 SHA-256 `3ef3b4fe56c6380a6201f06cccba76fd446769e581dbc13c19a8d62df827ad64`（449 文件）；历史原始 ZIP SHA-256 `53054257a7a59baa025b2d2ca5107d4fd306718b8f324ed58a29c085bcbb246b` 来自输入清单与 `tools/reskin/source.json`，本阶段没有取得该历史 ZIP 重算。基线单测对工作区内 11 个运行文件逐文件查验大小和 SHA-256，验证原样候选及输出到新目录的逐字节回滚。完成差异查看时，原导入 449 个均未变更、无删除。
- 工作区实测哈希：`reskin_inputs/input-manifest.json` `711c3404fa60f0bf3926a020f257a7667ed595c2907788ac1dab429bbd3b6b40`；`reskin_inputs/original_art/art-baseline.json` `125318502c56b2db27f9c4e5529876def710b58d8accf35ffd15d02f3aa90508`（与工具固定值一致）；同目录 `art-index.csv` `cc090000c6aa26f3542684f599fde815ef2cd5bb362ab87ed18a5fb125de3163`。实际读取两个资产索引的元信息与样本，并对开场图、角色、棋子、粒子等代表原 PNG 点验文件及哈希；未把清单自报的全量解码/像素校验当成本轮重新提取或全量独立哈希验证。
- 根 `index.html` 负责 iframe 与宿主/广告；`game/index.html` 通过原 loader、framework、data、Wasm 初始化 Unity，内层加载 `<img src="logo.png">`。这是 Unity WebGL 发布包，不是原生 DOM 游戏重做工程；输入无 Unity Editor 源，目录查询无 `ProjectVersion.txt`/`.unity`。导出清单报告 Unity `6000.0.59f2`、UnityPy `1.25.3`，数据成员 `data.unity3d`；不是本会话实跑的编辑器或原生解析器版本。
- `prepare_project_environment`：`ready=true`、`development_ready=true`，隔离步骤退出码 `0/0/0`，四项工具单测通过。原版 `.game-agent/build` 441 文件、37,969,196 字节，工具摘要 `5dd5bd93185d5f368c41eac1635fe6db0321c900ab7f9b16980c40403855130d`。这是工厂暂存快照，**不是**最终运行 ZIP：暂存带输入美术，且复制阶段排除了 CSV/MD；不要直接打包该目录。最终须另验允许清单及实际归档条目。
- 根页面 Chromium 报告 `evidence/baseline-import-browser.json`：1280×800、390×844 都 HTTP 200，加载表面可见；framework、data、Wasm 三份 `.unityweb` 均 200、`Content-Encoding: br`，MIME 分别是 `application/javascript`、`application/octet-stream`、`application/wasm`。根截图停在加载层，报告未记录 Unity 初始化，不能单凭这项报玩法通过。两个视口外部广告脚本 `/static/sdk/adsdk_1.8.0.0.js` 请求 `net::ERR_INTERNET_DISCONNECTED`；其余资源和未归因异常均未被该采样报告记录。AHA 宿主广告投放、关闭/失败、领奖且恰好一次必须单列验收，不用离线失败当领奖通过。
- 补测直达 `game/index.html`：桌面 `evidence/gameplay/ace02e70af4146fe9d3747e1e3e46199`，手机 `evidence/gameplay/c4ffe2f26981407881bf299df18b287e`，报告显示 Unity 初始化约 1099/1021 ms；目视均进入 `Chapter 1: A New Beginning`，可见钥匙、书、庭院与装修入口。手机交互证据 `evidence/gameplay/d88c0c93eca844c39da6bab729d309ee`：三次点击后进入拖拽教程，`step-4.png` 为两只浅色茶壶；归一化拖拽 `(0.500,0.687) → (0.500,0.619)` 后 `step-5.png` 显示产出红壶、源格已清、下一步提示；该图 SHA-256 `8466e03b62f536aad1cb88a987616617a33595a7dd49c77d816f612f36016887`。这些 probe 退出码均为 0。初始化数值是本机隔离浏览器单次导航标记，不是帧耗、真机或宿主冷启动指标。保留原操作，未反推或新写合成规则。

## 2. 美术目标与计数口径

采用一套现代庭院融合视觉：奶油灰白为面板和墙面底色 (`#F3E6CF` 建议值)，暖陶作建筑及材质锚点 (`#B85F3F`)，庭院绿压远景 (`#587751`)，金橙用于合成/奖励反馈 (`#E8A43D`)，孔雀蓝用于交互和服饰小面积点缀 (`#116E74`)。明亮自然、柔和漫反射、低对比几何饰边；不拼贴地标、国旗或宗教图案，不加入烘焙文字、棋盘格背景或高频纹样。状态和等级可辨识优先于配色统一；锁定、选中、不可用、能量、金币、宝石不混淆。保持角色身份、姿态、原画面语言，场景透视和可装修空地不动；变体和棋子同系列分批，等级轮廓和配色可辨。真实方向参考 `reskin_inputs/style/india-africa-loading-reference.webp` SHA-256 `9795ec7838541fa0ed9bc649d0a56202fa25d84e1858ead93830bb8ac175a2b4`，已目视，只作风格，不作候选。加载页底色及进度条为原 HTML/CSS 宿主元素，并非可生图贴图；本计划不改壳代码或用遮罩覆盖 Unity 画面。

- 429 Unity 对象 = 223 Texture2D（221 非空、2 空）+ 206 Sprite。427 个非空导出 PNG 行不等于 427 处写入。物理纹理写入身份最多 221，再分类确认可见用途；独立加载图另计 1。CSV 共 206 行 `sourceTexture` PPtr，JSON 的 618 个 PPtr `file_id` 均为 0，412 个 `path_id: 0` 与独立的 alphaTexture / spriteAtlas 空引用总量一致；仍需按每行字段解析后验证父级、去重、查运行引用。没有证据把所有 Sprite 归入共享 SpriteAtlas；粒子/emoji 帧也可能不以 Sprite 对象出现。覆盖分母要在运行引用梳理后冻结，不能把所有非空对象或已处理代表图当可见全量。
- `workflow/prototype-batches.csv` 是可下载的索引分桶计划（SHA-256 `4f43c46f78d2f47325ba056c49c467873b60085cb9abf2d2bf459736e0536cca`）。`workflow/prototype-skin-map.json` 是映射规则、真实稳定 ID、样品哈希和状态的交接（`de7ef091d2ef4b192fd3ad2406406e2fef128dbb5d616918958ff3db552887c5`）；不是已接入结果。使用原 CSV 全量行与 JSON 主账作后续逐件扩展，不能按名字匹配或重复计数。角色 `::81` 指向 `::5`；`rect` 是 1024×1024，`textureRect` 为浮点约 `(361.0363,3.0268,301.8876,1017.9465)`，导出切片则 302×1018，不可把切片当原底图或自行推断取整、Y 轴翻转、裁切。206 个 Sprite 中 201 个 packingFlags=64、5 个为 0；不把值猜成旋转/trim 结论。场景 `sharedassets0.assets::116 → ::41` 是同尺寸 576×1024；首章画面比照 `sharedassets1.assets::209 → ::42`，适合作最小原生首验。
- 功能队列暂保留并追查实际引用：`globalgamemanagers.assets::3` DebugFont（调试字形采样）、`::4` LDR_LLL1_0（疑似渲染输入，不按场景贴图处理）、`::5` BayerMatrix（抖动数据），`resources.assets::16` LiberationSans SDF（字形距离编码）。`sharedassets0.assets::20/55`、`sharedassets1.assets::36/47/79` 的 FredokaOne 字形/描边、阴影、发光页要随字体采样契约保留，不按等尺寸通用图替换。`resources.assets::9/15` 都是 0×0，无像素载荷。
- `resources.assets::7 → Sprite ::25`、`sharedassets1.assets::66/116 → Sprite ::231/277` 为遮罩候选，后两张已经目视是白色遮罩形状；保留通道与覆盖，后续核对 stencil/材质引用。`resources.assets::8 → Sprite ::26`（White1px）及 `sharedassets0.assets::42 → Sprite ::117`（core_square）疑似 UI 采样基元，查使用后决定，不能仅凭像素小判无用。`resources.assets::10/11/12/13` 的折叠、勾选、元素贴图及 `::14` EmojiOne 先查实际运行可见与对应字形/帧索引，可能入换皮范围，不一概排除。可见粒子包括待验证的 `sharedassets1.assets::58/67/72/140`：`::140` 原图确见九块陶片，不等于已证实帧数、顺序或 UV；`::58` 目视主要为白色强度形状，需判断着色器究竟读取 RGB、Alpha 还是全通道，不能用生成的装饰贴图替代浓度数据。内嵌美术均待接入；功能项排除必须补引用证据和逐项原因。

## 3. 安全技术路线与自主决定

- **独立 WebP**：`game/logo.png` 原件 SHA-256 `93d136f41f52a1cd4abd3c17e046b3e0362871cac8ac17e17afe212cc7adafb0`，89212 字节，扩展名仍 `.png` 但为 800×800 RIFF/WebP（VP8 + ALPH）。集成需用输出的生成 RGB 等比定幅后适配至 VP8，保留原 ALPH 块 SHA-256 `eb27901b46043e462182b72704147242f48f97d5d968600d2e1ff69bb3148b34`。通用 WebP 导出工具不能承诺这个契约；需复验容器、解码、逐像素 Alpha、边沿和真实加载。原有 `plan → audit → make → verify → rollback` 是独立候选路径：校验前哈希和 review、临时目录验完后原子提交、原目录保护、rollback 另建原版。隔离单测使用真实原 Logo 执行字节一致回环，另用仅加 XMP 的结构变体测试单文件替换与回滚；XMP 夹具不是新美术。
- **Unity 原生回写门禁**：原 data 是 Brotli 响应，输入清单给出 `UnityWebData → data.unity3d（UnityFS）` 线索，浏览器只验证外层头/运行；尚未在工厂解析或重包。Texture 格式号以导出字段为准，191 个为 29（DXT5Crunched），10 个为 28（DXT1Crunched）；还有 Alpha8/DXT1/DXT5/RGBA32/RGB24 等。保留尺寸、格式、mip、流式偏移/大小、类型树及对象 ID、Sprite rect/offset/pivot/border/pack、PPtr、依赖和部署头。先用授权工具对同源 `sharedassets1.assets::42` 做原载荷 round-trip，确认重读对象和非目标成员，再在独立副本做一张可见替换。按实际编码生成块数据；禁止把 PNG 数据拼进 Texture2D，禁止猜偏移或压缩头。同源回环应逐成员对账，允许外层压缩字节变化不等于可忽略非目标成员的解压字节差异。完成桌面/手机启动与首章画面对照后再打开批处理；Wasm、framework、loader、两层 HTML、部署头及 SDK 继续按原哈希锁定。
- **实际阻塞**：已读 `tools/reskin/reskin.mjs` 第 104–147、211–216 行及 `docs/reskin-dev.md`，Unity 项只验证工作用 PNG，`pending-editor-writeback`，候选 `populate` 只允许更改 Logo。正式工具未暴露 Unity Editor、AssetRipper/UnityPy 执行或兼容的二进制 Texture2D 写回工具；未运行 UnityFS 枚举、本机脚本或不安全写回。本阶段的浏览器 probe 是验收工具，不借其执行任意重包。后续若仍无正式兼容路线，保留原 data、不交付声称完成的全量候选；继续不依赖写回的已确认素材生产与审计。
- **生图授权**：按任务回执中 HiModels 能力声明，美术阶段优先显式选择 `gpt-image-2.5-flare`；只有同一 HiModels 路由明确证实才退回 `gpt-image-2`。本阶段不调用生图，也未实测后端绑定、参考送达或 API 成功率；这不是生图失败。下一阶段记录可核实的后端/实际模型、用作参考的真实路径和哈希、请求结果、实际输出路径和哈希。不调用未知后端，不记录凭据。按原可见资产校准独立加载图与首章插画，随后校准角色/棋子/庭院；粒子待确认引用。适配仅等比、受控裁切，保留透明轮廓与半透明层。美术样张和正式接入状态不混算。
- 已记录 AI 自主决定：内嵌回写无证据时不降格为只换 Logo 的「全量」，不试改原压缩数据；保留全量目标并独立推进可验校准。此决定不是用户额外确认。已实际完整阅读三份冻结技能入口（已有游戏工程迭代、游戏美术换皮流水线、Unity 美术资源提取）；使用其基线、映射、备份、diff 和运行核验方法，不把技能中提到的 CLI 当作已部署能力。

## 4. 后续验收门槛

1. 美术按真实原图校准、逐件证据、`workflow/art-manifest.json`；后续把全部 Sprite/图集帧按父纹理落实到 `skin_map`，运行引用未明的记录不能作通过项。
2. 代码阶段使用独立候选、备份和回滚；比对原始与最终暂存非美术文件。原 `scripts/import-check.mjs` 是 CSP 禁脚本的静态检查且硬校验原哈希，不能代替变更后真实浏览器；保留其基线覆盖，并在代码阶段有计划地扩充候选门禁。代码和测试分别实际运行隔离 `validate_imported_project` build/test/check，最后文件变更后重跑。本次正式基线工具已执行，但当前原型会话未单独暴露该验证工具，不能把基线标作最终验证。
3. 双视口以原版相同行为复测：独立 WebP 加载、第一章、教程合成、取消和非法拖动、订单完成、装修变体、主界面/地图/弹窗、动画与粒子自然运行、存档刷新；满盘与顶级等原行为先采基线，不能猜规则。记录数据/框架/Wasm 的状态和头、初始化时长及稳态帧耗口径；本轮原型没有低端真机、AHA 宿主或可核对的数值性能目标，不能声明这些已达标。
4. 独立候选 ZIP 只在覆盖、功能及回滚验收后生成：从核验后的运行允许清单构成，含 `.htaccess`、`_headers`、两层入口、原 loader/SDK guard 和三份 Unity 载荷；排除 `reskin_inputs/`、原图、工具、候选备份、测试和重复资源。验解压、路径、条目哈希、ZIP 总字节及 SHA-256，候选供下载核对，零发布。
