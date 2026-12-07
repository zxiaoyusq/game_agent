# D0 新受控环境重新基线报告

项目23110602639746078356a105c82fba3f；run `8efdc8548de442beb991c308bd5da62d`，prototype、attempt=1、resume=false。**整体 BLOCKED；实际重跑后仍失败，不是恢复时沿用旧结论，不宣称已修复。** 未请求阶段通过、未进入D1、未发布。

## 本次实际动作与时间证据

先读取冻结三个已选Skill入口和execution-protocol/global-rules/推荐harvest-pipeline-and-gates正文，读取已有prototype、baseline_report、working_file_map全部186行、收据、安全复验、导出资料、矩阵、未知清单和范围。技能只用于已包身份核验、原版保护、证据分层与失败门禁；未运行技能/上传脚本，未扩充未选技能。

然后按用户本次明确授权调用 **prepare_project_environment一次**。返回ready=false，依赖步骤exit0、`up to date in 3s`，浏览器步骤exit1，均bubblewrap；错误位置 `/opt/game-agent/browser-check.mjs:35`，Node v22.23.3。完整返回已转录到environment_check.json。工具没有提供UTC调用时间或内部耗时、缓存标记；当前没有读系统时钟接口，实际起止时间登记未知，需平台审计补齐，不能把旧客户端日期当本轮日期。

调用后报告origin从`127.0.0.1:39139`变为`127.0.0.1:42253`，SHA从`35ee1ab73b19661771d0ad8f47d507926a7d6e28a42cb014a5e1f900484192b9`变为`ccd58be74bab4ff168c655bd8395e10692aaa4cef21d8d49b9f78b85d06d6f2d`，mobile部分错误顺序改变；不是只读旧ready=false推断。不为未知的内部实现作审计保证，当前没有理由额外盲重跑。

## 原包与新产物分开核验

本次两页archive工具覆盖185项，原ZIP SHA仍为`2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`，展开38,223,750B。根前缀`www.volcanoh5game.com/Subway_Surfers_Bali/`去除后对应工作区。默认inspect_assets涵盖普通资源，**默认不含GB与多数源码**，故另外显式核验47个GB及15个README/HTML/JS/SDK等，共同覆盖原185项；与本次archive值和已有CSV人工复核一致。没有执行自动CSV解析/合计测试，不冒称新增自动测试PASS。多次get_project_changes均185 unchanged、0 modified、0 deleted；原入口、原SDK、资源、备份、存档格式与动画不动。

历史CSV SHA `714c0964391026a915f603f3b8fb3d6416a0bc01a35575808f3cf0323882d353`、收据SHA `5065af794bca86560dd3dd079b5cb569e48c4d4e628e8006b577d48612435497`不变。本轮用新版本目录报告，不改历史收据的run/ready字段，不把历史矩阵覆盖成新结果。

### 新的构建物理缺项证据

- `glob(**/*.gb, /assets)`=41项、`/bundles`=6项，共47项源文件，显式inspect均返回原包同SHA。
- `glob(**/*.gb, /.game-agent/build)`=[]。
- `ls /.game-agent/build/assets/boards`只有16个WebP；`ls .../bundles/1106-bali/game-idle`只有6个WebP。
- `read_file /.game-agent/build/assets/boards/board-bigkahuna.gb`实际报File not found，而原文件6380B、SHA `4a7a567e06f13a8418a6668d4824110dea9a8328675f3550ad8ebddbf0e44635`。
- inspect对缺失build路径直接省略，不可把省略结果当文件存在/已hash；使用实际read错误和目录/glob交叉证明。

**已证实的是源47GB存在而当前build没有GB，不是原ZIP缺资源。** 具体静态复制过滤owner与规则尚未知；没有HTTP服务root日志，不能宣称42253一定服务build或某扩展名白名单就是最终根因。query/MIME/URL映射仍需服务器端证据。本次build还含reference-inputs、reference-assets、source_import_receipt.json等研究材料；不当原185项，不作为干净原版构建/允许分发产物。Agent未复制缺项、修改打包器/策略或清除目录。

## 新浏览器结果与可见证据

| 项目 | desktop 1280×800 | mobile小视口390×844 |
|---|---|---|
| 入口HTTP | 200 | 200 |
| GB404错误记录 | 28项 | 28项 |
| pageerror | init undefined | init undefined |
| 加载错误记录 | network problems两次 | network problems两次 |
| 实际读取截图 | Sorry, game did not load properly. Try again. | 同类加载失败页 |
| 首页/自然开跑 | FAIL / BLOCKED | FAIL / BLOCKED |
| 自然核心输入/完整循环 | BLOCKED，未到达 | BLOCKED，未到达 |

28项完整请求path、原query和两视口顺序写environment_check.json。样本 `http://127.0.0.1:42253/assets/boards/board-bigkahuna.gb?h=sktwi23ecl4fkv8pp`=404；不带query的`/bundles/1106-bali/game-idle/environment-idle.gb`也404，所以不能只凭query解释全部失败。28是报告错误项数量，**不是全网络请求/全47资源的HTTP结论**。没有Content-Type、响应字节、目标stat、HAR、请求时长、完整pageerror堆栈或外连拒绝日志，不补写虚假网络摘要。

当前报告由平台prepare自动刷新同名evidence/import-browser.json；调用前已读取其全文并hash，旧语义快照与hash保存在environment_check.json，**不是原字节5831B副本**。本次接口没有二进制复制/输出目录参数，也未手动改原证据；旧原字节须管理员从历史run归档取回，不倒写新报告。两个截图调用前后SHA相同：desktop `473b37aaa2cc6ffb9cd76c40de51c9cf731a027e325a52156b3e5ce94c541d21` (612835B)，mobile `a4811995ad1bc66793a8c96fad88f5c2980688a7253297f64e9add67a337c959` (102209B)。本次实际读取两张均为失败页；无截图时标，不能仅因同名文件存在就宣称新截图时序已证。

依赖只读锁文件确认Playwright/playwright-core1.63.0；浏览器精确build、OS、GPU、DPR、headless与硬件未知。PC手机尺寸不是手机触摸/AHA/2GB实机通过。没有性能新采样，不报告首屏、首输入、FPS、内存或长局PASS。

## 外部证据与授权

本次archive工具再次核验客户端68项ZIP SHA `4b2c6ea28332dd4f693385491ea69a48763d3fecf3e420617d565eacebf90db2`，重新清点现存JSON/截图副本hash；没有在工厂执行客户端脚本或重新运行该客户端证据。其185/185、39GB200/0HTTP404、首页/开跑、跳滚/暂停恢复仅沿用已读历史报告及真实human_answers的外部交叉范围；完整教程、左右三轨、收集、自然整局结算重开仍未闭合。第二轮HAR不完整、不同轮日志不可拼接。R6只核验嵌套ZIP身份，本轮未读内部报告。

本次用户授权是有针对性重新基线，不是继续只读历史结果、跳过门槛或商业/设计许可。资产来源、商业衍生、3D模型替换、AHA分发、SDK接入与发布确认均仍缺；不采购、不触发生产广告/账号/付款，不注入状态或SDK成功返回。工具外网策略未给出，不能声称工厂生产请求0。

## 精确管理员接力（待实际答复）

1. 针对该run提供prepare调用UTC起止审计、原检查脚本版本/hash、沙箱与静态复制清单/排除规则。**诊断源47GB→build0GB的正常平台复制链路**；附source→target是否存在/size/hash与复制/拒绝理由，检查研究文档被混入的规则。
2. 提供42253本次HTTP文档根、GET pathname(含/不含原query)→解析目标→stat/读取错误/handler，样本board-bigkahuna和environment-idle；脱敏状态/Content-Type/Content-Encoding/字节摘要，不采cookie/凭据/原始敏感响应体。
3. 提供本次非本地页面、iframe、worker、WebSocket和service worker请求隔离政策及脱敏拒绝日志。安全网络策略得到证明前不再盲重跑，不接入/伪造生产SDK。
4. 若诊断证实平台静态复制遗漏，由管理员经正常平台变更修复工具，保留历史归档、不改185原文件、不让Agent绕白名单。回传工具修订依据与获准正常重新验证接口；之后以新run重新prepare，成功后才自然操作完整循环。
5. 保全历史run原evidence/import-browser.json原字节及本次新报告，使用不同run/证据目录，提供截图生成时标。当前Agent无validate_imported_project、独立HTTP/Chromium动作或force-reprepare接口，不用run_validation/prepare_web_runtime或不可信上传脚本替代。

本轮成果是**真实失败重验及比旧轮更明确的build资源缺项取证**。测试矩阵、未知账本见同目录；原文件没有修复补丁，D0仍BLOCKED，不请求“真正阶段验收”直至环境与原版完整循环实质满足要求。
