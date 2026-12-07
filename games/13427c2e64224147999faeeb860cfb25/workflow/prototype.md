# G2a 原版导入与运行基线 — 原样FAIL / 独立QA部分覆盖

## 最新恢复答复：修复检查点尚未关联当前工作区
监督通过真实request_user_input选择本地修复回合入，提供upload_id=f2c6e6b7c0ef44229d2d57d6603efe29、ZIP SHA256=72ecae227c48a143e5a6f160649595747aac93a6e87cb8938fd05784acfeb648、project_root=www.excellenth5game.com/Harvest_Simulator、entry=index.html，陈述30项0跳过、仅3文件修改及本机无SDK模拟的自然满仓/卸货证据。上述上传inspect及玩法结果是监督提供的信息，不冒称本轮工具已核验。

本轮随后实际通过read_reference依次列出ref根、mcp-inputs和mcp-inputs/mac-codex；返回清单没有72ecae227c48a143e5a6f160649595747aac93a6e87cb8938fd05784acfeb648目录或该上传的可读路径。当前工作区根index.html仍为旧的无条件SDK版本，当前差异仍是原30文件未修改。当前工具没有按upload_id关联/重新导入source_import或切换工作区检查点的动作；extract_reference_asset仅能把已列出的参考代码提取至reference-inputs供阅读，不能替代正式项目导入。

明确缺少的平台动作：将upload_id=f2c6e6b7c0ef44229d2d57d6603efe29的30文件修复检查点重新导入/关联到本正式项目source_import工作区，并保留原ZIP与历史证据；同时让该包或导入对账记录进入本轮可读资料。完成后才对修后真实entry执行一次prepare并读取双视口报告/截图及独立内入口。已停止继续测试旧原入口，不启动G2b，不记工厂PASS。

## 当前工厂重试：启动兼容修复前置门禁阻塞
本次已读取三个实际选定的冻结Skill完整入口，并在任何源码修改前调用 prepare_project_environment。结果 ready=false：依赖步骤exit_code=0，原工程浏览器检查exit_code=1。暂存目录.game-agent/build，31文件、5264997 B。未修改检查器，未使用SDK模拟QA页作为生产入口。

本次实际读取 evidence/import-browser.json 及 import-desktop.png、import-mobile.png。Chromium桌面1280×800和手机390×844均HTTP 200且可见原3D场景；两端均存在init/gameLoadingCompleted未定义、Signal timed out after 3000ms，以及远程adsdk_1.8.0.0.js的ERR_INTERNET_DISCONNECTED。因此本次原entry基线FAIL，不能把可见场景判为ready=true，也未继续重复24步自然输入探测。

本次 get_project_changes：原30文件unchanged，modified=[]、deleted=[]，仅历史两个独立QA页为added。根index.html已实际读取：无条件远程SDK及未保护能力调用与报告一致。尚未读取/修改game/core.js；用户提供的ut定位在本次仍为上游诊断，不声称独立复核。本次没有产生生产补丁、统一diff或修后哈希。

最新用户已明确授权最小启动兼容修复，不需要再问修复意愿。但当前执行协议同时要求“原版基线成功后才允许改工程”，此次ready=false，因而该授权仍无法解除工具执行前置门禁。需监督按已给本地修复回合入原则提供可导入检查点，或平台补充满足原样基线的实际隔离运行条件，再重新prepare；不能请求用户许可来绕过执行协议，也不通过重写游戏或模拟成功绕过。冻结原ZIP继续只读，失败证据保留。

尝试读取general、web-common、native-web正文，工具分别返回“资料不在本次运行选定的知识快照中”；本次没有采用其正文。该知识快照缺口需平台下轮补选，不作为已完成阅读。

当前状态BLOCKED：未启动美术、未确认阶段、未发布。历史主管Edge局部补测仅保持上游证据层级，不升级为工厂通过。

## 主管补测与实物交接更新
已收到真实补充裁决：停止24步短探测，由主管完成同会话补测。主管陈述Edge原包内层自然收割回程货648；粮仓采样货344/金0.7825；自然卸至0/余额1.62；刷新余额1.62；自然驾驶打开升级面板，三项价5、lvl1、未购买。脚本、JSON、5张截图仅在主管本机，未进入当前工作区，证据层级为上游陈述而非已读取实物，不列工厂PASS。满仓、升级提交、真实宿主和正式QA包仍未验证。
本轮已将ZIP清单30项与inspect_assets工作区30项的尺寸及SHA256逐项对照，全部一致。对账文件workflow/prototype-file-hashes.csv（另含2个QA新增项）。本机主管逐字节验证作为另一个上游声明，不替代本轮哈希核对。
工件登记能力限制：当前无登记工具，也无允许的压缩执行工具，未生成或登记完整QA ZIP。工作区可读取交付目录已整理，入口、报告、逐文件哈希和证据目录见workflow/prototype-handoff.md及prototype-evidence-index.json。原包ZIP可在ref读取，不是本轮新打包的QA包。报告/evidence未被get_project_changes列出，不等于未落盘。
阶段保持BLOCKED/部分覆盖；未确认、未启动美术、未发布。


## 授权恢复后的本轮结果（以本节为最新结论）
用户通过 request_user_input 实际授权独立浏览器QA适配，要求原包与生产字节不变、模拟与真实严格分层。本轮只新增 scripts/qa-baseline.html、scripts/qa-inner.html；不更改原30个文件。以下原始阻塞记录保留作为历史，不再将其“未执行”项当最新结果。

### 原包与导入身份
- list_reference_archive 实际读取 ref/mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip：archive_sha256 与目标46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a一致，30真实文件，展开5259444 B；所有条目具逐文件SHA256。原包1546630 B来自用户元数据，工具此次未返压缩包总字节，不能称独立量测。
- get_project_changes：unchanged_count=30、modified=[]、deleted=[]，新增仅上述2个QA文件。与ZIP关键入口、脚本、Ammo、模型、素材哈希已用 inspect_assets 对照一致。平台差异统计不包含workflow/evidence文档，不误写成未写报告。
- 首次暂存29文件5259028 B与原包差额恰为readme.md的416 B；说明静态预览不包含说明文档，不是游戏资源缺失。最终暂存31文件5264997 B=29原预览文件+2 QA文件。未改原输出目录；静态暂存.game-agent/build。
- 原包保留两个0 B供应商脚本aax2/apstag.js、prebid/prebid_1750427869.js；Ammo fallback文件ammo.js和manifest.json未列在原包，不能声称存在或删除去掉。WASM实际有文件且浏览器Ammo object。owner和关键资源哈希见prototype-owners.md。

### 验收适配范围（非生产）
QA页面fetch原入口、在srcdoc响应中替换SDK脚本，沿用同源base资源地址、原PlayCanvas/Ammo/场景/玩法代码。外层只把原iframe启动地址在测试响应中改为about:blank，再嵌原内页的SDK模拟响应；原HTML字节不改。PokiSDK初始化本地resolve，commercialBreak无广告resolve，rewardedBreak返回false；h5sdk只记本地日志、不联网、不奖励、不伪造viewed回执。全页显示“SDK模拟 / 非生产、非真实广告”。这是独立QA流程，不是原版完整离线包。srcdoc同源存储是临时测试浏览器origin，不代表旧生产档或真实宿主。
QA观察器只读GameManager/CarMovement/Trunk/Harvest和localStorage并显示状态；没有调用播种、收割、卸货、加钱、升级、传送、推进关卡或更改时间尺度。动作由probe的真实浏览器点击/按键/滑动输入执行。控制台QA_STATE/QA_SDK/QA_GLB日志用于观察；平台report只落错误与动作，不含完整控制台流水，未冒充已导出完整遥测JSON。

### 实际证据索引
所有以下目录均在evidence/gameplay/，含report.json和逐步PNG；结果已结合实际读取截图核验。工具exit0/报告passed只说明该次未捕获页面错误，不等于全部玩法验收。
|目录|入口 / 视口|结果与实际截图|
|---|---|---|
|34c1b9b7c8a145289decc12b90836082|原样game/index.html / desktop|FAIL：页面可见、E切镜头，但Signal超时；没有mock|
|43a5be9a649f45dabd89abe786f2f28a|QA outer / desktop|PASS仅就可见启动与方向键微移动、E镜头；step1/3/4；errors=[]|
|a0456ec7d637472eab7e4646510aef9a|QA inner / desktop|PASS可见启动/键盘驾驶/E镜头：xyz从80.55,0,-81.15到78.68,0,-79.28；step1/5/6；errors=[]|
|915972a0e179480c854398d9e45285be|QA outer / mobile|PASS触控驾驶、点击切镜头：step3/4；errors=[]|
|da7f21a1bb494140b8478eadc8a03f27|QA outer / mobile|PASS自然驶入空田出现PLANT CROP：step22，xyz51.99,0,-52.60|
|1cadc71a551646709dfe0337f1aba1ab|QA outer / mobile|PASS点击原Wheat种植、自然生长：step20=5%，step22=61%，step24=75%；未点SPEED UP|
|d32eec57b6d14d958c23072afb7f2a9a|QA outer / mobile|PASS自然播种后等成熟并滑动前进：step24可见田间割后短茬、货量2%，开始有仓内颗粒；余额仍0；未完成卸货闭环|
|f2e4c64d290d4c64b1ddb6aca595e690|QA inner / mobile|PASS启动、触控微移动及镜头切换，step3；errors=[]|
原样外入口桌面/手机故障仍见evidence/import-browser.json、import-desktop.png、import-mobile.png。多次prepare均ready=false，没有借QA将它改写为true。

### 独立资源与功能结论
- QA实际pc.version=1.77.0；Ammo类型object；crops.length=11；inventory初始11槽；levels.length=8。原版算法与保护项详见workflow/prototype-owners.md。
- QA浏览器从GLB真实字节解析JSON/accessors：1617032 B、39 nodes、38 meshes、38 primitives、39759 POSITION顶点累计、25210三角（TRIANGLES按索引数/3）；a0456.../step1/5/6截图显示。该值与用户本机统计独立吻合，不证明模型换皮已经完成。
- 已观察到的首张可见帧为每会话step1，不是精确首次GPU呈现时刻。只读观察器每500ms采样，不能证明冷启动≤7s；截图首状态/首次键盘输入时间仅作浏览器相对时间，不判断真机目标。a0456...step5显示最近ArrowUp keyup相对26908.3ms，step6最近E keyup38311.3ms；第一次有效移动证据为step3，未导出精确首输入计时。

### 待补验收与边界
- BLOCKED（覆盖未完成，不判游戏功能失败）：满仓抬割台、完整货堆体积、自然粮仓卸货归零、金币小数增长、真实花费升级、刷新恢复旧档、全部8模板自然推进、现有11种全部状态。静态owner与公式不替代运行。已有上游Edge613/1.5325证据不作为本轮通过。
- 工具每次probe开启新会话、每次最多24动作，press是短按、wait_ms是输入后等待不是持续按住；实际3次长等待ArrowUp仅移动约2.6单位。触控同点swipe可驱动约1.5单位一次并已到达种植/收割入口。当前没有真实同会话续接/刷新/长按工具或隔离自定义浏览器脚本执行工具；因此无法在已有成熟收割状态接续开到粮仓再刷新，也没有伪造存档、直接调owner或合成远程奖励来填PASS。
- 可交主管同口径本机验收入口：原样index.html、game/index.html；独立模拟scripts/qa-baseline.html（外）与scripts/qa-inner.html（内），需HTTP静态服务。不得将QA页面设为生产默认入口。原包ZIP已位于ref，未新增或宣称逐文件验收后的可玩ZIP；本轮没有可用归档执行工具。
- BLOCKED：真实AHA、真实广告、1–2GB真机、低端帧时间/内存/加载门槛、旧生产档与正式SDK合同；NEEDS_CONTEXT：精确GLB节点→业务绑定、UV/material契约、美术目标实际图片。
- 已选冻结技能入口全读；额外实际读总集execution-protocol.md。未读的参考不声称采用；本run knowledge_paths=[]，通用知识不作为此次门禁。下一轮美术仍须实际批准图（目标哈希e8b0...），不生成替代图。
- 未改任何生产代码/素材，未确认阶段，未发布。源码和资源最后改动仅QA页之后已重新prepare并跑desktop inner、mobile outer/inner；原样准备仍FAIL且分层保留。当前prototype不冒充已执行未暴露的validate_imported_project build/test/check。

---

# 首次阻塞历史（保留原记录）

## 当前结论
本轮阶段 prototype，attempt=1。prepare_project_environment 返回 ready=false；原版基线未通过，停止生产源码和素材修改，等待用户补充运行依赖或明确授权验证适配范围。本文件仅记录本次失败，不代表原型完成、阶段确认或发布批准。

## 输入与边界
- 用户指定原包 SHA256：46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a；1546630 B、30 文件、展开5259444 B。这些为用户输入，本轮尚未独立校验 ZIP 字节与散列。
- 用户指定技术栈：PlayCanvas 1.77.0 + Ammo。本轮尚未独立完成版本、模型与物理模块解析。
- 保留原目录、双入口、11槽、经济、输入、镜头、升级、存档、动画及非目标功能。不新增空 npm 脚本，不迁移、不换模板、不生成美术。
- 甘蔗目标参考图 SHA256 e8b0ddabf05ca58a0f41988a1f97ee4d776fcea76d2188601700966d591066b1 尚未取得实际文件；按用户授权当前基线不以此为前置条件。
- 六国顺序沿用：尼日利亚、巴基斯坦、科特迪瓦、菲律宾、印度、孟加拉。

## 实际执行与证据分层
1. 完整读取冻结 existing-game-iteration/SKILL.md，以及本轮已选总集、engine-identification、hosted-minigame-harvest、h5-canvas-reskin 入口。未扩充其他技能。通用知识快照没有明列路径，未声称采用其正文；配套参考尚未进入按需分析。
2. prepare_project_environment：隔离 bubblewrap 依赖步骤退出0（added 2 packages）；随后浏览器检查退出1。
   原始错误：Error: 原工程浏览器检查未通过，详见 evidence/import-browser.json，发生于 /opt/game-agent/browser-check.mjs:55；Node.js v22.23.3。
3. 工具暂存结果：docroot=.game-agent/build，copied_files=29，bytes=5259028，private_companions=0，excluded_extensions={}。这是暂存统计，不能替代原包30文件/5259444 B逐文件对账；差额原因未查，不宣称0跳过已经验证。
4. 真实 Chromium 浏览器报告：evidence/import-browser.json，passed=false。
   - desktop：1280×800，HTTP 200。
   - mobile：390×844，HTTP 200。
   - 两视口均报 Cannot read properties of undefined (reading 'init')、Cannot read properties of undefined (reading 'gameLoadingCompleted')、Signal timed out after 3000ms。
   - 两视口失败脚本 https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js，reason=net::ERR_INTERNET_DISCONNECTED。
5. 已实际读取并核验截图 evidence/import-desktop.png 与 evidence/import-mobile.png：可见原版收割机、田地、余额0、货量0%及HUD；移动视口可见方向/前后驾驶控件。证明渲染画面可见，不证明自然输入、完整加载无错或经济闭环。截图并非首个可见帧的精确计时记录。
6. 静态证据 /index.html：第71–73行在无window.a_bridge时设置iframe.src='./game/index.html'；第75行引用上述远程SDK；第77–78行window.onload调用window.h5sdk.gameLoadingCompleted()；第82–85行gameInit调用window.h5sdk.init(...)。外层依赖与报告错误一致，但尚未完成内层入口独立诊断。
7. get_project_changes：added=[]、deleted=[]、modified=[]、unchanged_count=30（本记录写入之前）。原生产文件没有改动。

## 未闭合义务与保护项
- BLOCKED：原版严格基线；需补充可用SDK/真实运行依赖或明确隔离验收适配授权，不能把mock当真实AHA。
- 未执行：probe_import_gameplay自然输入序列；因prepare失败按阶段门禁暂停。
- 待验证：进入、驾驶、成熟田自然收割、货堆、满仓抬割台、自然粮仓卸货、金币、刷新恢复、种植、升级、切换视角、8关模板真实推进入口、内层独立入口。
- 用户提供的Edge货量613、卸货归零、余额1.5325及刷新恢复仅为上游局部证据，未作为本轮PASS。
- UI与GLB正式owner、轮组、割台轴向/枢轴、碰撞、货堆锚点、纹理和实例化映射尚未核实，全部保护不修改。39节点、38网格/图元、39759顶点、25210三角仅为用户提供盘点，工厂独立解析未知。
- 无真实AHA、广告回执、真机与1–2GB设备证据，不判断宿主或低端PASS。
- 尚无逐文件验证基线ZIP、完整轻索引或阶段补测脚本，不以平台检查代替全部验收。
- 未确认阶段，未发布。

## 恢复步骤
用户补充后先按获准范围处理依赖/运行条件，重新prepare_project_environment，ready=true后才进入源码深入核对和桌面/手机自然交互。所有适配与未经修改原版结果分开记录；不得降低原版门禁或伪造SDK成功。
