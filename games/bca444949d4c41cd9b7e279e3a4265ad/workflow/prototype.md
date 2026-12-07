# D0 正常构建续接候选：本次原型阶段报告

## 结论与门禁

**D0 = BLOCKED，原版基线 ready=false，不进入D1，不确认阶段、不发布。**
本次正式 npm-web 候选的项目级构建成功，但最终平台构建缺失全部47个 `.gb`，真实Chromium两视口无法加载原游戏。没有修改或删除任何188项导入文件；没有替换游戏、SDK或引擎，没有修改隐藏构建目录、扩展名或网络/权限规则。失败后仅新增本阶段中文记录，不修改源码或资源。

## 1. 当前身份与范围

- 当前项目：bca444949d4c41cd9b7e279e3a4265ad；当前run：2e6bc771df844e7cad78374487a6aab5；prototype / attempt=1。
- 正式 source_import：upload_id=c0ce7cc9e012404b964308e86d127a9f，engine=npm-web，root为空，build_command=`npm run build`，output_dir=`dist`，entry=`index.html`，188项。
- 候选ZIP身份（平台请求与正式预检参考）：c57fffee337b38303c3417bd17f7a5bd201c073dca0dc4d475e69da5a116c5df。
- 原ZIP身份（用户与历史证据）：2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2。本轮未重新读取原ZIP本体，不把用户给定ZIP哈希称为本轮重算结果。
- 工作区原185项 + package.json/build.cjs/source-file-map.csv；保留原Odie/Pixi运行时、原路径/字节、语言、存档、动画、玩法和现有构建元数据。通用品类/native-web标签不构成替换原引擎的许可。模型选择沿用请求配置，不变更。
- D0仅技术核验；视觉、功能、商业SDK、购买、登录、公开和发布均不在本次实施范围。

## 2. 冻结Skill实际采用范围

已完整读取 existing-game-iteration/SKILL.md、game-reverse-engineering/SKILL.md、hosted-minigame-harvest/SKILL.md。实际读取配套 execution-protocol.md、global-rules.md、unknowns-ledger-template.md、hosted-game-lifecycle.md、harvest-pipeline-and-gates.md。
采用：先准备原版基线、保护现有工程、区分源/普通构建/平台输出/浏览器/真机证据、未知账本和人工门禁。已有正式包，不重复采集，不执行Skill包脚本，不套用Cocos/Godot/Phaser API；未选美术入口不扩充或宣称采用。

## 3. 工程阅读与静态边界

读取了 package.json、build.cjs、完整185行source-file-map.csv、index.html入口主体、game.html及boot.js入口段。真实路径为外层index.html→iframe game.html→poki-sdk.js、loading.js、boot.js→dependencies.bundle.js和index.js。game.html保留bundles/、quality=high、NOSW等原配置；未改变存档。
外层index.html存在外部Hippoobox h5sdk加载/init及广告、奖励、积分桥接。该静态依赖与本次init undefined错误相符，但没有运行时证据证明所有外部依赖行为；不能因错误擅自删SDK或伪造回调。Poki、广告、AHA正式环境未验收。

## 4. 本轮真实环境与基线回执（E-01）

调用实际暴露的 `prepare_project_environment()`，无宿主终端或替代运行工具。

| 步骤 | 实际输出/退出码 | 判定 |
|---|---|---|
| 正常项目构建 | bubblewrap；`npm run build`→`node build.cjs`；exit=0 | PASS（静态范围） |
| 独立浏览器依赖准备 | bubblewrap；added 2 packages in 11s；exit=0 | PASS（工具依赖安装） |
| 平台Chromium检查 | bubblewrap；/opt/game-agent/browser-check.mjs抛出原工程浏览器检查未通过；exit=1；Node.js v22.23.3 | FAIL |
| 总体 | ready=false | BLOCKED |

构建输出原文摘要：status=PASS，scope="Static build output only, no browser/AHA acceptance"，originalFiles=185，verifiedOutputFiles=185，gbFiles=47，gbBytes=31155084，allOutputBytes=38223750，entry=dist/index.html。
实际检查工具回执为上述三步；未提供完整底层命令行、OS/Chromium版本、执行时间戳或全部HTTP日志，不编造。prototype未调用未暴露的validate_imported_project，也未使用被禁止的run_validation/prepare_web_runtime。

## 5. 正清单与两层输出差异（E-02）

原件正清单为根目录 `source-file-map.csv`：逐项path/bytes/sha256/role/d0_policy，185项。`build.cjs`先逐一核验源185项size/SHA及常规非符号链接文件，再复制并逐一核验dist，同时断言输出集合恰为185项。此次真实exit=0证明这套断言已通过，不仅是静态阅读脚本。

构建元数据由inspect_assets实测，与第三份参考逐字节哈希一致：

| 文件 | 字节 | SHA256 |
|---|---:|---|
| package.json | 130 | 069d6323476853653a90c3e35193b9fa8286852806e689fef23aa4bd1c30717a |
| build.cjs | 2275 | 609e4ba92b96349cb32752add17998a967d2d68afa7cd379bd84ff80f8a409d3 |
| source-file-map.csv | 24569 | 714c0964391026a915f603f3b8fb3d6416a0bc01a35575808f3cf0323882d353 |

| 层 | 本次实证 | 结论 |
|---|---|---|
| 导入源 | 构建assert逐一核验185项；差异工具188 unchanged | PASS |
| 普通dist | 构建assert逐一核验185项大小与SHA；glob实际列出47个GB，共31,155,084 B | PASS |
| 平台.game-agent/build | glob `**/*.gb`=[]；glob全文件为136项路径；样本GB读取返回File not found | FAIL，不能称185/185保全 |
| 平台本地HTTP | 两视口入口200；每视口28条GB404 | FAIL |

平台136项路径列表与原件清单相比缺47个GB，另未包含README.md与js/index.js-bak；不把原备份当默认执行入口，也不因非执行文件而豁免严格185项要求。平台剩余136项逐项size/SHA未获得：inspect_assets对dist和隐藏构建文件未返回对应记录，目录调用返回空数组，不能当作文件不存在或已核验。只对glob和read_file能证明的内容下结论。当前正清单已有完整期望值，但最终输出完整实际清单/哈希仍缺平台正常取证能力。

实测404样本：
- http://127.0.0.1:45615/bundles/1106-bali/game-idle/environment-idle.gb
- http://127.0.0.1:45615/assets/characters-basic/jake-game.gb?h=sktwi23ecl4fkv8pp&h=sktwi23ecl4fkv8pp
- http://127.0.0.1:45615/assets/boards/board-bigkahuna.gb?h=sktwi23ecl4fkv8pp
完整实际失败请求路径见E-03。回执未提供HTTP method字段；这些是原游戏加载资源的HTTP失败记录，不冒充额外逐项GET探针/响应体校验。没有独立本轮HTTP工具，未虚构47项GET200。

已证差异发生在普通dist成功之后、平台最终输出缺文件这一层。具体复制器实现、allowlist、是否错误选择源目录等根因仍未知。项目级构建已正确执行；本轮暴露的正常工具无法修改平台复制器或重配docroot，需平台维护者在授权范围修复并提供正常复验，不能手工写隐藏目录。

## 6. 本轮浏览器证据（E-03/E-04/E-05）

- evidence/import-browser.json：5831 B，SHA256 0822420a620346cb6f50ff1d98a8c79727fd7c5b7f7c2ca58c0b02f3fe431c0e；browser=chromium，passed=false。
- evidence/import-desktop.png：612835 B，SHA256 473b37aaa2cc6ffb9cd76c40de51c9cf731a027e325a52156b3e5ce94c541d21。
- evidence/import-mobile.png：102209 B，SHA256 a4811995ad1bc66793a8c96fad88f5c2980688a7253297f64e9add67a337c959。

桌面1280×800、手机视口390×844均真实启动；入口status=200，各有init undefined、28条GB404及Game failed to load due to network problems。两张截图实际读取，均显示原Splash与“Sorry, game did not load properly. Try again.”，不是自然可玩首页。手机仅Chromium视口，不是真机。
未有逐动作日志，不宣称工具进行了开始点击/方向输入，也不宣称已验证外部网络策略全过程；没有自行调用外部服务、广告、购买、登录或发送模拟SDK回复。

## 7. 原版完整自然测试矩阵

| 要求动作/状态 | 桌面1280×800 | 390×844 | 本轮证据/补证要求 |
|---|---|---|---|
| 原index自然入口 | PASS（仅HTTP200） | PASS（仅HTTP200） | E-03 |
| 原资源完整加载/自然首页 | FAIL | FAIL | E-03/04/05，GB404和加载错误 |
| 自然开跑 | BLOCKED | BLOCKED | 加载阻塞，无点击后开跑证据 |
| 左换轨、右换轨 | BLOCKED | BLOCKED | 逐动作正常输入+前后截图；不可状态注入 |
| 跳跃、翻滚 | BLOCKED | BLOCKED | 同上 |
| 收集金币/分数推进 | BLOCKED | BLOCKED | 自然采集前后HUD证据 |
| 正常碰撞 | BLOCKED | BLOCKED | 区分教程重试与完整局失败 |
| 完成全部教程 | BLOCKED | BLOCKED | 新浏览器上下文自然完成，不写存档 |
| 自然失败及结算 | BLOCKED | BLOCKED | 全教程后自然碰撞及结算屏 |
| 重开与完整循环 | BLOCKED | BLOCKED | 正常重开按钮进入下一局 |
| 暂停/恢复及原动画 | BLOCKED | BLOCKED | 原输入、截图、音效与生命周期证据 |
| 触屏手势 | BLOCKED | BLOCKED | 手机视口键盘不能冒充触屏通过 |
| 存档自然持久化 | BLOCKED | BLOCKED | 原格式自然写入后重新打开，不注入 |
| AHA/低端机/冷暖启动/长局 | BLOCKED | BLOCKED | 后续目标真机、宿主与测量管线 |

待复验核心循环定义：自然首页→开始→教程及跑酷→正常左右/跳滚/收集→正常碰撞失败→结算→重开。保留原无限跑酷规则，不新增胜利条件、关卡或简化替代实现；所有原存档、语言、物件、动画、音频及其他功能均受185项原件保护。首次成功运行后仍须完成矩阵，启动截图不能关闭D0。

## 8. 范围与未知账本

| ID | 未知/缺口 | 还缺什么 | 当前证据 | 状态 |
|---|---|---|---|---|
| U-01 | 平台输出复制为何遗漏GB及两项原文件 | 平台复制器配置/源与dist选择/docroot诊断；正常修复与新基线 | E-01/02/03 | 未闭合 |
| U-02 | 平台185项完整实际size/SHA与47GB GET结果 | 平台授权逐项输出清单、HTTP method/status/尺寸/SHA回执 | E-02：GB为0；E-03：28条404/视口 | 未闭合 |
| U-03 | 原版自然完整循环 | 可操作的正常隔离Chromium，桌面/手机逐动作截图和响应；不能仅入口鉴定 | E-03/04/05，历史也未闭合 | 未闭合 |
| U-04 | h5sdk/AHA正式宿主依赖与初始化边界 | 平台/用户提供正式契约及合规测试环境；不伪造回复或触发商业操作 | 入口静态与E-03 init undefined | 未闭合 |
| U-05 | 目标真机性能与宿主生命周期 | 尼日利亚优先目标设备/AHA版本、冷暖启动、内存/FPS/长局测量 | 本轮仅桌面Chromium两视口 | 未闭合 |
| U-06 | 后续D1-D8已确认计划完整文本 | R6嵌套包内计划的正常可读文本或用户补充；不得凭摘要重构已确认门禁 | 三份外部索引与用户要求 | 未闭合 |
| U-07 | 精确产品视觉、来源权利、3D替换与正式SDK/发布范围 | 用户逐项明确授权、素材来源、产品决策与人工确认 | 请求只允许D0技术核验 | 未闭合 |

## 9. 后续资源替换与长线计划（仅建议，不派发D1）

D0必须先关闭U-01/02/03，获得用户真实门禁确认后方可推进。后续沿原Odie/Pixi增量开发；3D容器/model/animation兼容性先在获准实验副本验证，再决定材质与UI换皮。正清单中的GB、图集图像+JSON、字体、音频、语言、bundle manifest均需维护配套引用、尺寸、UV、骨骼/动画和回滚；不在D0生产美术、不改原185。
长期目标沿用用户摘要：尼日利亚优先，巴基斯坦/印度次之；产品视觉、版权来源、正式SDK和发布由用户确认。低端机与H5启动优化先测下载/解包/HTTP/启动/运行内存，保持功能，不凭未读取专项技能声称已采用优化正文。D1-D8具体动作顺序以已有确认计划正文为准，U-06关闭前不编造九阶段内容。

## 10. 三份正式历史参考索引（外部证据，不是本轮通过）

H-01：ref/mcp-inputs/mac-codex/4b2c6ea28332dd4f693385491ea69a48763d3fecf3e420617d565eacebf90db2/D0-client-evidence-20261120.zip；归档SHA同目录摘要，68项。已列真实条目并读取客户端复验与工厂阻塞.md（SHA 98868fe36e7e27969e97e149c63e9f34b10d0a338ec803baca9013242864827c）与full-round-20261120/证据说明.md（SHA 94b6089574b139e829b0b28e8e137ccc58024c7cc2f07583bc9c0a6a06cef2a3）。历史说明有自然开跑/跳滚/教程碰撞，但全部教程、采集、完整结算重开尚未完成；不能升级为本候选通过。嵌套Subway_Surfers_Bali_88788_R6_full_analysis_handoff.zip已编目（SHA f1a1144ebb05db12192c66f7177eace271036439cbe1725c57d3dc6ab68a176a），未解读其正文，不声称已读取确认计划。

H-02：ref/mcp-inputs/mac-codex/43109f057fd00ec9d2fe95322cf66a2bc626068769f78c2cb43e3bf122c85b6b/D0-GB-copy-diagnostic-20261120.zip，3项。读取平台管理员排查单.md（SHA d35febb2bc78d9cb93f642eac73fcef2f6592dc6800e7fd6e42c4d94f0a309f6）。它记录旧项目23110602639746078356a105c82fba3f/run8efdc8548de442beb991c308bd5da62d静态复制缺全部47GB。本轮未访问、修改、删除旧项目；当前45615端口及新构建回执来自本候选，不复用旧失败快照。

H-03：ref/mcp-inputs/mac-codex/bea0ce71264ea648d49fe1b330e0ae37a88b86fc0ad87b4cee473f1bec4caedc/SSB-D0-build-adapter-proof.zip，5项。读取构建适配器预检.md（SHA 4181d23bbbd2517537525c612c66d5eee9c608f49a568d59b6ac8b84d0eaa141）和import-inspection-receipt.json（SHA f4a41a7173c1fe9d6fe605539095a4fb965eacd3facc18fdecfc6e4e3c463a6a）。supported=true/188项/0跳过/npm-web/build/dist为正式预检，而本轮E-01才是实际远端构建证据。

## 11. 下一步精准技术补充

请平台维护者提供正常授权修复：解释并修复dist→最终平台输出遗漏47GB及README.md/js/index.js-bak，回传185项逐项实际尺寸/SHA、47GB本地GET状态及实际docroot，再通过正常prepare重新基线。若平台只能做启动鉴定，应明确提供自然操作验收接口/阶段可用能力，或允许客户端按同候选补交独立自然整局证据，仍不得冒充远端通过。init undefined独立列为宿主依赖限制，不能改SDK绕过。
本轮不重复调用已知会相同失败的工具，不创建临时游戏或修改构建脚本“修复”平台。等待真实技术回答。
