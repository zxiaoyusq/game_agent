# 客户端安全复验与工厂404诊断（方案，未在本阶段执行）

## 安全前置

使用用户合法持有的原ZIP，在新的私有只读基底目录解压，文档根直接设为 `www.volcanoh5game.com/Subway_Surfers_Bali`，不是其父目录。只绑定127.0.0.1，不发布公网。入口必须是未改的 `index.html`，自然iframe `game.html`；不直接绕外壳、不添加bannerTest、MAIN等覆盖参数。新隔离浏览器profile无账号/支付/同步数据。

启动前配置浏览器请求拦截仅允许这个loopback origin、禁止service worker和WebSocket外连，并用系统出站隔离限制后台网络；非本地请求abort，不用fulfill返回伪SDK成功。不只靠DNS失败，且不要对整个现有浏览器或用户生产环境改全局策略。任何生产请求获准、原文件hash变化或不明外连立即停止。截图/日志不含凭据、cookie、授权头、用户隐私；只留脱敏URL路径/状态/错误/时序，不共享原始敏感网络体。

已读外部脚本 `reference-inputs/d0-client/d0-isolated-entry.cjs`，其中Playwright、Chrome和source是客户端绝对路径。若使用，**仅在客户端另存测试脚本副本**，将这3项替换为本机明确路径，输出到游戏根之外，审核绑定/路径遍历保护/阻断与finally关闭，不改游戏文件。本工厂没有执行它；执行前校验脚本散列，环境版本重新记录。其no-store配置不支持暖缓存对照。第二轮HAR未完整导出，必须await context.close并确认最终日志/证据落盘，不将残余HAR判完成。

## HTTP静态合同

按URL解析pathname，query不成为磁盘文件名：例如 `assets/boards/board-bigkahuna.gb?h=...` 与无query取同一文件；不要把重复h参数当资源缺失。编码路径解码后防目录穿越；保留大小写。`.gb` 原始字节用application/octet-stream，不自动gzip解压或添加Content-Encoding:gzip，除非真实字节头与加载器合同支持；不得为“修复”改原资源。

先在安全loopback检查 `index.html`、`game.html`、`js/boot.js`、`js/dependencies.bundle.js`、`js/index.js`、worker、`bundles/1106-bali/manifest.json`、`bundles/1106-bali/game-idle/environment-idle.gb`、`assets/boards/board-bigkahuna.gb`；后者200、6380B、SHA256 `4a7a567e06f13a8418a6668d4824110dea9a8328675f3550ad8ebddbf0e44635`。相对路径应不重复archive_root前缀。所有磁盘GET的hash与CSV一致，200 HTML错误页不能冒充二进制200。报告headers、bytes、pathname、解析目标、状态和错误。

## 工厂诊断建议（平台方执行，Agent未执行）

1. 对照导入正清单与.game-agent/build，核查GB是否被静态打包器按扩展名排除；只读检查，不改原包/白名单绕安全。
2. 记录真实HTTP服务root与每个失败pathname→工作区目标→stat/读取错误；board-bigkahuna无query请求和帶原query请求分开。200 HTML与404响应体摘要记录，避免猜根因。
3. 比较 `.gb` 与 `.webp/.json` 的handler、MIME、拦截策略；检查路径大小写、URL query去除、相对前缀和旧hash映射。样本原ZIP/工作区/客户端相同字节排除单纯缺包假设。
4. 导出隔离浏览器pageerror完整堆栈、requestfailed、response与服务器日志，关联同一运行ID。init错误需定位实际外层缺h5sdk，不粗暴删除SDK或加stub。确认所有非本地请求禁止获准。
5. 平台修复服务映射后仍需保留本次失败证据，重新prepare原版；ready成功不等于完整局通过。若仍失败就报告具体原因，不修改原包解决平台问题。

## 自然动作矩阵

桌面1280×800及390×844小视口都从新profile入口开始；小视口不称触屏实机。每步截图或连续录像、动作时间/键/坐标、分数/金币/当前教程、request错误与pageerror。按自然教程及时ArrowUp/Down/Left/Right，不能仅发送动作就判成功。完成左右三轨边界、跳/滚、金币/道具增量；暂停→Resume→Menu/设置，角色/板/Shop依自然可达逐项记录，不购买真实商品、不点击会触发生产广告的入口。

自然碰撞直到真实非教程失败→结算（分数/奖励变化）→自然重开，再走一局。不能清存档跳教程、调用内部API置GameOver、改计数或伪造广告复活。若检查点重复失败，保留其状态为未闭合，不把教程倒地当结算。菜单仅可见与实际点击到达分列。

## 性能分层采样（未来测量计划，不是已测结果）

- 环境：日期、run ID、OS、浏览器build、headless/有头、GPU/WebGL renderer、DPR、CPU/RAM、设备/WebView/宿主、网络限速、文件hash与服务器缓存headers。
- 缓存：新profile/清浏览器HTTP缓存为冷浏览器缓存；OS文件缓存另列不能混称严格磁盘冷。暖浏览器缓存同profile第二次自然导航且允许缓存，不用no-store；同origin、相同字节/headers/网络。每种至少3次独立样本，报告所有原值和中位/范围，异常不删。
- 时标：导航开始、首可见有效画面、首页交互就绪、真实点击/键事件时间、首可见响应各自记录。不能用networkidle加固定sleep代替首屏/首输入，不写无法精确测量的毫秒PASS。
- 帧间隔：用浏览器性能trace/屏幕录像等外部只读测量，普通跑、输入、碰撞、暂停恢复、长局分别采样；P50/P95/P99及长帧数，GC/加载/人为暂停另分段。不得改游戏ticker或注入玩法状态。
- 内存：区分JS heap、浏览器renderer进程RSS及GPU口径；首屏、局中、结算、重开静置等同点采样。长局目标10分钟、5次自然重开为建议样本预算，不是已批准验收阈值；教程未过不能宣称已完成长局。记录工具可用性和GC策略，不把heap下降等同GPU资源释放。
- 手机/AHA：PC小视口之外另需合法宿主和2GB目标实机触摸滑动、前后台/音频/网络断开恢复。没有设备就BLOCKED。

## 输出

每轮独立目录：环境JSON、动作时间线、已完成与未到达矩阵、截图/录像、脱敏请求/console/服务器日志、性能原始序列和说明及文件hash。完整关闭浏览器后确认文件，最后复核185原项未变；先前轮日志只标交叉参考，不并成同一轮HAR。本任务D0不运行新的生产SDK验证。
