# Subway Surfers Bali 88788｜R6完整拆解总索引与工程交接

## 1. 范围与结论

本轮仅对同一上传H5原ZIP和工厂真实可见R1–R5产物作最终索引、交叉核验、中文综合分析与D0–D8交接。**不重做五轮完整报告、不修改游戏、不重建/换皮/开发/发布、不采购/推送。** 用户解析授权已明确；没有把它解释成原品牌或资产商业衍生/再分发许可。客户端本地报告/桌面实验另行本地交接，本厂未见文件不能称实测。

可以成立的是：原包身份SHA与185条目/38,223,750展开字节、PixiJS 5.3.10+Odie/3D构建指纹、加载与输入/玩法/成长/资源/宿主/存档的静态路径、历史分析包完整性、本次静态交叉核验。不能成立的是：原版自然局或候选运行通过、GB实际解码、AHA宿主/2GB真机性能、正式SDK成功或商业许可完备。

关键独立发现：
1. 五个工厂历史ZIP实查54/102/110/47/56 entries，总369；与客户端“57/97/108/91/126项”不能视同一个统计口径/版本。五包逐条inflate/CRC32/SHA及local/central/EOCD回读均匹配自身历史记录；客户端版本配对仍NEEDS_CONTEXT。
2. 367份非重复历史工作区文件开工SHA冻结；五个历史包中的当前对应文件，除早期workflow行政追加快照外一致。未覆盖或未改旧ZIP；排除conversation与重复portable展开副本，清单边界见prior_artifacts_index。
3. R4“13角色配置”是文档错数：原纯JSON实际12条、9 available，9个game+9个idle GB；不变更玩法/可用角色。
4. R3正文一次写错经济表序号；正确消耗15、永久16、角色17、任务18、板0、三chance1..3、base manifest58。R2的S字符位置与12角色计数正确。详见 [R6独立勘误](R6_conflicts_and_corrections.md)，历史报告原样保留。
5. R5 proposed mock/9配置组/14事件/15case仍未实现，不能因JSON/schema存在或文档完整当功能通过。

## 2. 交付导航与证据读法

|R6文件|用途|
|---|---|
|README_FULL_ANALYSIS.md|本完整综合入口；引用五轮而不复制全套|
|evidence_coverage_matrix.csv / .json|52条分模块观察、原/配置/格式化定位、owner、真实证据/运行等级、SHA、独立复核、状态/未知/下一证据条件|
|remaining_unknowns.md|23项最终补证义务，映射历史账本，不删除旧未知|
|dev_handoff_D0_D8.md|九阶段依赖、真实工件/验收、必要用户确认；仅未来独立工作指令|
|prior_artifacts_index.json|367工作区文件SHA/大小/所属历史包；五ZIP SHA、369逐条SHA/CRC/大小/中央目录回读结果；客户端口径差异|
|R6_conflicts_and_corrections.md|历史错数/错定位、口径差异和静态≠动态的单独勘误|
|evidence/r6/|本attempt开工基线/原包工具确认、审计详情、交叉校验、最终一致性/归档/portable结果|
|scripts/r6-*.mjs|本轮自编静态/归档检查；不执行原游戏，不安装/访问外网|
|releases/Subway_Surfers_Bali_88788_R6_full_analysis_handoff.zip|独立R6分析ZIP，不是试玩/发布包，不含旧ZIP/完整游戏源码/原纹理/GB|

等级：ARCHIVE_METADATA只证原路径/大小/工具哈希；STATIC/STATIC_JSON为原文/配置；DERIVED_STATIC为公式；NODE_STATIC_VALIDATION为本次实际文件/结构检验；BINARY_HEADER只图片头；STATIC_RISK为原文现象及待验影响；PROPOSAL为未实现方案。BROWSER/HOST/DEVICE/平台确认均未取得。状态PASS/FAIL/BLOCKED/NEEDS_CONTEXT按各条所需证据，不把一个节点PASS扩成整游戏PASS。矩阵通过evidence_level、scope_note与runtime_status区分静态事实、候选风险和未取得的运行证据；没有数值置信度评分。

D=`reference-inputs/js/dependencies.bundle.js`原文；S=`evidence/index.static-decoded.txt`纯字符串替换派生；H/B/P分别原index.html/boot/Poki core。UTF16字符0基、UTF8字节和JSON Pointer分开；格式化切片只分号新增换行，不是AST，R3/R4 source-locations与R5 slices提供映射。R6实际重建S、重现59纯JSON/7动态parse、核48份R3/R4和21份R5切片；不运行混淆原JS、不称源码恢复。矩阵每个证据file与当前SHA配对。

## 3. 身份、引擎、成品边界

原参考 `ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`；根 `www.volcanoh5game.com/Subway_Surfers_Bali/`。本attempt归档两页实读：SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`、185 entries（实际0目录）、展开38,223,750B。ZIP大小25,858,646B、MD5 `b33954542af328fcd66a9c2276a99488`仍为用户值，未独立复算。

`index.js` SHA `2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35`；`dependencies.bundle.js` SHA `4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4`。Pixi VERSION 5.3.10和Odie SceneLibrary/3D parser/Skinned/Animation实现有包内证据，非由Subway名字猜Unity/官方原生APK；Odie确切发行版本未闭合。minified/混淆Webpack构建≠开发源码；无C#、source map、原FBX/可编辑场景或可复现源构建。原文件可研究与配置定位不代表大规模维护安全。

bak SHA `531ecba9b6af95ed105446a96ad20b205c6245b4278e2f29f682c79cdbefe550`、932237B，对现index932222B差15B；只有元数据，没有允许读取的完整diff，不推定作者/改动内容。原“官方”来源谱系也需权利/来源证据。定位见矩阵C01–C05及R1 `08_cold_start_chain.md:18–41`。

## 4. R1冷启动综合链

**H外壳→game.html→Poki stub/core→boot→Webpack chunk0 entry栅栏→Device/插件init→preload/font→idle/basic/data/ui/所选角色/board→标题逻辑→full和available角色idle后加载→自然点击→角色必要资源/intro→RUNNING→真实接受方向输入。** 最后呈现和可控动作未实测。

- 无a_bridge外壳立即设置iframe.src后遇外adsdk；有bridge等待window.load后设置src，再gameInit。两者不是等preroll完成才起游戏，load可能被远脚本拖延。H118–122、204–211。
- boot init.then/catch后继续，但pending/sync throw/脚本fetch-parse缺timeout不能解释为“所有失败都不阻塞”；动态两script插入顺序不保证执行，Webpack依赖栅栏保障注册关系。
- 默认progressive-discrete/high/useWebWorkers=false，标题前基础组、标题后full、随后available角色idle；注册音频并不等待decode。加载API完成、SDK loadingFinished、标题帧、intro和RUNNING是不同点。
- “extraLoadAttempts=5”未由ResourcePlugin转发，URL Promise缓存吞错/失败不清；不能说自动重试五次。constructor uploadTexturesOnLoad=true会被未传init参数覆false；Worker pool存在不代表任务执行于worker。
- detect-gpu、外广告、Poki变体有条件外部链；URL/HTTP/cache与宿主ZIP下载/解包缓存不同；无真实HAR/首屏资源集合/首可操作时间。

入口全文boot和Bali manifest本轮直接archive复读；细证见矩阵C06–C16，R1主报告及cold_start_dependencies。原Poki core空实现/改写必须按当前上传字节研究，不换vanilla后声称原版通过。

## 5. R2资源生命周期、性能与核心玩法

### 生命周期与预算
185清单条目压缩payload合计25,813,122B（非ZIP整体/HTTP）；47GB共31,155,084B。characters-basic9文件24,456,040B约占展开64%，不表示启动同时解码9角色。UI1751×1748理论RGBA8单层12,242,992B；mip/CPU/GPU副本/实际格式另计，不能当实测RAM。

URL Promise/cache、成功CPU对象、manifest loaded、Pixi BaseTexture/GLTexture、几何/clip库、角色anim.scenes、实体池为不同层。ResourceManager unload只uploaded纹理，不等CPU/URL/整组释放。Level淘汰实体返池，但chunks每铺push、reset全遍历；Pool无trim、信号Map键未见delete、角色scenes累积都是静态保留候选，缺retainer与堆时间线，不称已证实泄漏。Pixi TextureGC按render计数、Howler30秒suspend不释放PCM。fps60/delta50ms截断与DPR默认都不是设备FPS/最终渲染尺寸。见矩阵C17–C21和13层`resource_lifecycle.json`。

### 规则与owner
持续跑酷无固定胜利终点：IDLE0→intro→RUNNING1自动前进/三轨切换跳滚滑板→收集/积分/任务→绊倒追捕/滑板保护或死亡→教程checkpoint，或GAMEOVER3复活/结算→重开；PAUSED2暂停。状态含跨局进度，布局静态有标题/主Canvas/HUD/暂停/SaveMe/商店角色板/任务奖项/PrizeScreen，无实际呈现截图。

D真实owner：Controller991057、Level1006313、Physics1017143、Route1022510、Stats1027930、Lane674784、Player1106385、Character1135871、PoolSystem1484489（均UTF16字符，字节另表）。不是早期误候选UI池/暂停面板。swipe>60渲染坐标、双击300ms/space、RUNNING派发vertical优先；三轨-1/0/1；换道和跳/滚速度参数保留原单位，60不当CSS px，Roll30 frameTime不写固定秒。

滑板30秒一次保护且局部清障；Magnet/Multiplier/Sneakers为10+5×abs(level)秒；Jetpack距离制而非所有道具统一30秒。得分floor(.1×rawScore)、distance=-z；time驱动110→220归一化与level=floor(time/20)，不能假定现实米/秒。visibility hidden=false/visible=true与Game truthy暂停、blur/focus方向需要自然事件核验，不能称自动后台恢复。见矩阵C22–C25、C49。

## 6. R3道路、难度、成长与多语言

- chunks basic3/full37/idle1顶层树，合41，不是41关；38section、随机嵌套组件计数不是同时障碍/金币。section start全→mid一项→end全，full未ready fallback basic，首次tutorial/default_start；Randomizer只一子树，offset/mirror随机。全路可达/难度公平/频率没有验证。
- Route先删除picked后无条件把候选重置为available；2700与隧道2025是记录值非有效防重复保证。sectionsMid5/10/20/30此owner为truthy准入非抽样权重；R3 random helper补证不等完整模块AST。
- 59纯JSON+7动态parse本次全部重现；7已分类动态存档/clone/URL，不是7丢失配置。4664索引=1804经济/路线/组件+2860语言，不是4664运营开关。
- 原本包价格与官方移动版不同：Tricky3coins、Yutani500、滑板消耗300、mysteryBox500、scoreBooster3000、headstart2000；四永久升级阶500/1500/3000/10000/30000/60000。配置12角色9可用、16板；available/purchased/复合board powerup id分开。不得凭常识补token或虚拟购买写成真实支付。
- MissionSystem事件→tracking→progress/save、三任务一组；单局reset可能重新读progress、组倍率刷新有时点。Awards12组及tier奖励keys3/5/8/10，tier先存、keys2秒后另store；Shop先扣再权益/save，返板save错store，都是防御风险而非已复现漏洞。
- chance三表13/17/22项按正权重归一化有放回，sum约100不严格百分比；normal先抽再mini/super覆盖；draw可记任务，PrizeScreen打开才User入账。amount module0xbf绑定仍未知，不补整数区间/浮点bug或实测频率。
- 11语言各260键、44语言键占位符差异、本次重审；es/fr/ph同字节且样例法语，文件名不保证语种。I18n缺键/参/注册语言throw，无已证自动en fallback；默认en，GAME_CONFIG/URL覆盖。字体/RTL/图片文字/文化语义与zh-CN浏览器缺省英文未运行。

定位见矩阵C26–C36、R3主报告/localization_contract与R6勘误。仅正常异常候选校验，不提供原版攻击/作弊/利用或复现步骤。

## 7. R4资产依赖/BOM、2D与3D边界

BOM1426行=185文件+658未映射manifest分支+138atlas frame+68逻辑项+202动画配置切片+106道路引用候选+3契约+66代码调用候选。不是1426唯一模型，202不是GB动画文件数。813 manifest路径叶子中155可匹配、658未映射含alias/非默认质量/格式/禁用角色/misc，不等658运行错误；运行必需集合须HAR。

真实文件：47GB（角色game9/idle9、板16、追捕guard/dog四、props/箱/场景与Bali environment/trains）；29OGG、3WOFF2、UI图集/PNG/纹理及11语言。bundle logical .fbx/.wav键映射GB/OGG，不代表原FBX/WAV存在。UI必须保持frame rect/rotated/trim/sourceSize/pivot、共享双键及owner九宫格/anchor/hit区。

GB parser静态用Float32头、UTF16 JSON metadata、typed buffers/内部inflate/量化→geometry/skin/animation/material；README gzip待检，原47GB均未获得二进制。不能宣称全是gzip或导出完成。gltfToGbParser存在不代表公开链license/CLI可用、FBX转换已跑通。MAX_BONES64与getScene maxBones29不同作用域，不当真实骨数或预算。

R4三张原WebP样本头本次再核：ui1751×1748、Jake512×512、environment1024×1024；只头/当前SHA，没有观察UV、实际渲染或AI新图。二维AI可原创UI/像素/贴图，不能产真实几何/骨架/动画。路线按用户最新优先“合法新3D小样→原Odie/Pixi真加载/动画/碰撞/UV/内存→合格才批量”；失败再合法既有几何/贴图/UI，不以分析授权补商业许可。asset_workbench仅离线表、非3D viewer、未浏览器验收。见矩阵C37–C43与交接D2–D3。

## 8. R5宿主SDK、存档、网络与长线运营

外壳bridge/h5sdk与内页Poki两层，不是Poki=AHA。旧外ID/SDK/GA/AdSense历史公开参数不允许直接用于候选。next接收500ms gate不代表发送owner或正式频控；reward父viewed/dismissed/failed回传后Poki内部requestAd到onFinish再resolve(flag)。SDK complete≠奖励到账、gameplayStart含intro/resume/revive≠独立一局，reportScore消息≠AHA后台收到。

DeepStore许可fallback localStorage→sessionStorage→cookie；差异写后更新saved/onChange，但getItem可在parse try外，write无catch，多store顺序不事务，Awards另store；FreeStuff普通分支两加款owner只候选、没有运行双奖证据。Poki迁移受site_id/gameId条件，全origin首次发送/1秒队列、未见ACK；不据代码字符串称AHA同步或云存档恢复。41静态URL全部NOT_OBSERVED，库地址/动态模板不当HAR；不采账号、cookie/凭据/支付数据、不外部测试。

9运营配置组、14事件、15正常异常验收case和host_adapter_contract均PROPOSED_NOT_IMPLEMENTED，mock design≠行为测试。后续只防御事务/receipt/dirty/pause reasons/稳定配置激活与回滚；wordHunt字段无调度/每日重置/可信时钟证据。用户NG第一、PK/IN第二是产品方向，不是市场偏好/收入填充数据。英文默认、ur/hi经批准可选，低端性能、文化审阅与合法来源先保真再商业化配置。见矩阵C44–C52。

## 9. 本次工厂真实验证与独立下载复核

本attempt实际运行：
- `node scripts/r6-audit.mjs`：五旧ZIP真实CRC/inflate/SHA/local-central-EOCD与历史日志/当前文件核对；367历史文件基线；原研究输入/三图SHA配对。
- `node scripts/r6-crosscheck.mjs`：10组真实静态检查（S重建、59/7重现、配置序号/12角色、48+21切片、workflow历史前缀、BOM/manifest/atlas、11语言/44差异、三图头、17/41/9/14/15与mock状态）。exit0。
- `node scripts/r6-coverage.mjs`：52矩阵生成/逐证据SHA。exit0。
- 最终本轮一致性与归档由 `node scripts/validate-r6-analysis.mjs`执行；独立ZIP展开只读验证由 `node scripts/r6-portable-check.mjs`执行。最终日志分别为 `evidence/r6/analysis-validation.json`、`release-verification.json`、`portable-package-check.json`，只以实际工具exit和当前日志作PASS。验证器不调用会重写R1–R5的旧脚本。

下载后：只解开R6 ZIP到独立目录，执行 `node scripts/validate-r6-analysis.mjs --verify-only` 核R6文件大小/SHA、JSON/CSV、阶段门禁/索引。此命令不安装、不联网、不启动游戏。R1–R5原输入未随R6重复打包，缺源记录full_inputs_status=PARTIAL_INPUTS_MISSING并列缺件（语义为NEEDS_CONTEXT，包内自检exit0不代表全输入PASS）；R6自身自检PASS与完整上游重现分开。完整静态交叉核验需要用户已下载的相匹配五轮资料和授权原ZIP研究文本，按prior_artifacts_index逐文件匹配后再执行crosscheck；客户端计数未配对前不得混包静默覆盖。

归档清单不自包含本身的SHA；最终ZIP总SHA写包外release-verification，避免哈希循环。R6不含完整游戏JS/原图/GB或五旧ZIP，独立是R6文件自足可下载校验，不代表全部上游原输入随包齐全。

## 10. 最终工程取舍与停止线

D0–D8是 [独立交接门禁](dev_handoff_D0_D8.md)，不是研发批准：D0原官方H5完整局/视觉冷暖基线→D1原创方向真实确认→D2授权3D/UI小样原runtime验证→D3 skin_map保真→D4可维护配置/防御业务一致性→D5语言/正式AHA SDK/事件→D6同口径原候选性能与2GB真机→D7最终ZIP自然/存档广告后台→D8真实候选物料、运营回滚与未知；均未因本轮文档通过。

本次浏览器Chromium、原GB、AHA宿主、真实2GB设备、正式SDK为BLOCKED；许可/官方来源谱系/客户端版本配对为NEEDS_CONTEXT。本轮不再请求被拒工具，不安装/绕过，不在prototype建立伪npm工程或dist；npm build/test/check生产契约本次不适用且未运行。工厂只交R6分析，停止在当前阶段，不自行推进研发、采购、发布或替用户批准。
