# D0 原版基线报告

## 状态

**整体 BLOCKED，等待D0人工确认；原包无功能/美术/SDK修改。** 静态文件身份可复核，工厂真实Chromium加载失败，客户端外部自然补证仅闭合部分入口与教程表现。不得以静态核验替代浏览器，不能宣布可商用。

## 证据目录与等级

| ID | 文件/来源 | 类型与范围 |
|---|---|---|
| E01 | 原ZIP；source_import_receipt.json；working_file_map.csv | 本阶段静态核验：archive工具实际SHA256、185项、38,223,750B，工作区散列；不是运行证据 |
| E02 | evidence/import-browser.json | 本阶段平台bubblewrap真实Chromium：1280×800、390×844，ready=false、浏览器检查exit1；原始报告保留 |
| E03 | evidence/import-desktop.png；import-mobile.png | 本阶段平台截图；已读取桌面失败页，手机结果以E02为准，截图文件真实存在 |
| E04 | reference-inputs/d0-client/isolated-entry-evidence.json | 外部客户端新上下文入口/请求证据；原文SHA256 175ae7147d689ec0281ad4eb3946fb0310846049149d2566b8e9feabb05239c3 |
| E05 | reference-inputs/d0-client/natural-loop-evidence.json | 外部客户端第一次自然点击与鼠标滑动；原文SHA256 ccbf2dde3f3fdc3e32d01735a224b06b88f80cbee3b81323df1d5053b8637933；输入动作名不等于机制通过 |
| E06 | reference-inputs/d0-client/证据说明.md；reference-assets/d0-client/*.png | 第二轮61截图说明与本阶段提取/实际查看的5张代表图，非本阶段重新运行 |
| E07 | reference-inputs/d0-client/d0-isolated-entry.cjs | 外部复验脚本文本，已阅读，未在工厂执行；真实客户端机器绝对路径不是可移植环境 |
| E08 | 用户2026-11-20补充答复 | 真实授权仅继续D0文件交接，客户端作为交叉证据，不代签验收 |
| E09 | 客户端附件中R6嵌套ZIP | 仅条目存在及哈希f1a1144ebb05db12192c66f7177eace271036439cbe1725c57d3dc6ab68a176a；未读内部报告，不能采用历史结论 |

客户端总附件SHA256：4b2c6ea28332dd4f693385491ea69a48763d3fecf3e420617d565eacebf90db2，archive工具确认68项、展开15,034,063B。`full-round-20261120/network.har` 虽存在，说明明确称第二轮HAR未成功完整导出；不得据文件存在判完整，更不能与第一轮JSON拼成同一局时间线。本轮未读取/提取HAR正文，避免无必要原始网络体交接。R6独立分析项目ID由用户给定，不访问/覆盖那个项目。

## 原包身份与静态合同

源ZIP已在ref内实际查得并完整列出；工作区原项与ZIP同根相对路径，185项没有改变。CSV共185数据行，记录每个文件bytes/sha256/角色/保护策略。ZIP散列、每条目散列来自真实工具；没有重新下载、购买或采集。

入口链：index.html:118–120 无a_bridge时设置 `iframe.src=game.html`；204–210有桥则load后设置。122外部hippoobox广告SDK；125无防护 `window.h5sdk.init` 可解释缺SDK下init错误，但未得到工厂堆栈定位，根因标签仍是静态候选。index外壳包含广告/奖励/上报message消费者；D0不执行它们、不改桥接。

game.html:63–69 NOSW=true，bundlesPath='bundles/'，quality='high'，leaderboard='mockup'是原已有配置，不是本轮伪造；75–76加载loading/boot。boot:50–51默认加载dependencies与index；99–109经原Poki init回调启动；75–95只有NOSW关闭才尝试sw.js，当前原配置关闭，不把缺sw.js判首屏必需缺项。

manifest的逻辑 `*.fbx` 键实际映射 `*.gb`，如 `bundles/1106-bali/game-basic/environment-basic.gb`；不要请求不存在的FBX、不要擅自改压缩或把GB当glTF。高/中/低纹理逻辑条目不全部有对应磁盘文件；实际出现 `--2x.webp` 与带旧哈希的同字节别名。原成品显然存在转换/映射层，但本阶段未定位唯一映射owner，不能只按manifest字面将缺少的原逻辑@2x名定为损坏。需以实际请求URL核对。

已读dependencies.bundle.js的webpackJsonp与Pixi式API；js/index.js是混淆字符串表成品；未见作者src、构建配置、package.json或source map。精确PixiJS 5.3.10及Odie标识仍待可定位常量/偏移的独立证据；literal搜索无命中不证明引擎不存在，也不能称已独立确认版本。保留实际技术栈，不按native-web元数据重写。

## 工厂运行事实

prepare_project_environment：依赖安装exit0，原浏览器检查exit1，sandbox bubblewrap，错误栈Node v22.23.3；ready=false。真实桌面与手机视口入口HTTP200，但各出现init undefined及GB404，最终Game failed to load due to network problems。桌面截图为原加载失败页，不是首页。

失败路径详见E02，涵盖环境/火车、mystery-box/props-start、警卫/狗、Jake、多个板；本阶段inspect_assets实际确认这些路径存在且与原ZIP一致。样本board-bigkahuna.gb：6380B，4a7a567e06f13a8418a6668d4824110dea9a8328675f3550ad8ebddbf0e44635，与客户端preflight一致。**文件缺失并非当前证据支持的解释；HTTP映射/扩展名策略/拦截根因尚未闭合。** E02没提供请求时长、完整网络失败列表、外网阻断策略、浏览器/OS完整版本或SDK是否真正访问，因此不宣称工厂生产请求为零，也不再次盲目运行不明策略检查。

工具未暴露独立HTTP/浏览器控制或validate_imported_project。未调用run_validation/prepare_web_runtime，不在上传脚本里绕过执行权限；不修改.game-agent或原代码来让检查通过。已有.game-agent/build是准备过程静态副本，不是通过验收的候选构建。

## 外部客户端事实

E04/E05原文：loopback文档根为真实游戏目录，桌面Chromium两个新上下文1280×800/390×844；阻断所有非同origin页面请求，serviceWorkers block，WebSocket关闭，不注入游戏状态/不替换SDK响应。非本地hippoobox脚本和detect-gpu benchmark阻断，init错误保留。模型样本返回200 application/octet-stream并与原件同hash。E05有166响应、39GB200、0 HTTP404（客户端说明统计），当前读到JSON的实际200和失败列表支持这一方向；不是工厂统计。

第二轮是390×844桌面Chromium视口、鼠标点击/键盘，**不是触屏实机**。已查看首页、step008分数44与跳跃提示/姿态、step014分数98翻滚姿态、step005暂停任务面板/Resume、step060分数158倒地。说明记载恢复、分数44→98→155→158与ArrowLeft提示；未逐一提取所有60张，观察范围须与说明转述分开。所有代表截图金币计数为0，没有收集证据。教程检查点反复重试不等于完整局失败，结算/重开未闭合。

## 性能与长局：禁止伪造数字

E05 elapsedMs=4251 是导航、等待load/networkidle及额外2500ms后的脚本采样，actions 6942/8308/9664/11015/12367/22458/32534ms为脚本相对时间；**不是首屏或首真实输入延迟**。E07服务器Cache-Control:no-store，两新上下文只能说明新浏览器存储上下文，不能证明严格冷磁盘缓存或暖缓存。没有帧间隔分布/内存采样、长局、失败后重开或目标2GB设备/AHA WebView测量。具体复验分层在safe_reverification.md；现有数字不作为性能PASS。

## 未知与权利

详见unknowns_and_rights.md。研究输入许可不等于源码、角色/商标/音乐/字体/模型/骨骼/动画/几何衍生权或AHA分发权；换贴图/UI不会自动解除原模型权利。D0仅研究，无商业许可证明。D1–D8与R4路线在development_scope.md，均未实施。

## 导出与恢复

交接从EXPORT_AND_REVERIFY.md进入；CSV给出逐文件清单，可客户端安全重算及与原ZIP复核。没有本阶段生成新原样ZIP、下载链接或成功发布。只需原文件恢复，按CSV正清单从原ZIP解压到新私有目录即可，不覆盖任何已有效研究/分析工程。研究文档/证据与原游戏基底分包，防止新增材料被当原185项或被广告运行时加载。
