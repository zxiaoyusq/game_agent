# R6｜最终剩余未知与补证账本

这是 R1–R5 未知合并导航，不删除原账本。`unknowns-ledger.md`、`09_unknowns-ledger.md`、`10_unknowns-ledger.md`、`R4_unknowns-ledger.md`、`R5_unknowns-ledger.md`各自冻结。每个当前证据路径/SHA/定位见 `evidence_coverage_matrix.json`；表内历史ID使用“轮次-原ID”简写。准确历史映射以`evidence/r6/unknowns-crosswalk.json`为准：逐条保留五账本原ID、来源行号、原行、SHA及当前U-R6归属；不将合并当作关闭。本次不再请求拒绝工具、不绕过限制。客户端本地实验未上传，不归入工厂实测。

## P0：继续研发前必须闭合

|ID|模块/状态|实际已知、不能证明什么|下一证据条件/责任|门禁|
|---|---|---|---|---|
|U-R6-01|许可 NEEDS_CONTEXT|解析授权已给；没有原品牌、模型、动画、UI、音频、字体或包内工具商业衍生/再分发许可；没有原创模型候选许可|权利方逐资产许可、用途/地区/修改/分发/AI衍生边界与作者链；产品/法务及用户书面批准；若无合法几何回退权不得采用B路线|D0/D2/D8|
|U-R6-02|原始工程 NEEDS_CONTEXT|当前为混淆压缩Webpack H5成品，Pixi 5.3.10+Odie/3D；无开发工程、C#、source map、原FBX、完整AST。成品可研究不等于可维护开发源|合法开发工程/工具链/依赖许可及可复现构建，或用户接受基于成品有限维护的边界；不得写相似Demo冒充导入|D0/D4|
|U-R6-03|原版自然局 BLOCKED|历史Playwright导入失败，Chromium未启动；R6没有安装/新启动尝试。没有标题、左右跳滚、暂停、自然失败、重开截图或时间线|后续允许真实隔离浏览器+完整只读官方原H5；自然操作完整一局，pageerror/requestfailed/匿名网络、截图和音频/输入记录。客户端未见桌面实验不得替代|D0|
|U-R6-04|GB BLOCKED|47GB元数据和parser静态实现；无原magic、metadata/buffer解码、几何骨架动画、UV、模型导出。gzip提示待检|允许的授权二进制渠道/合法原GB样本与SHA，按原加载器只读解析，核对边界与数组，再在原Odie/Pixi运行；不改后缀、不VM假证|D2|
|U-R6-05|正式AHA SDK BLOCKED|外壳h5sdk、Poki是本包旧链，不是正式目标契约；mock JSON仅建议未实现|官方当前SDK/bridge版本、provider/game/placement参数、origin策略、广告终态/超时、存档ACK/冲突、事件授权沙箱；缺参数仅mock，不复制旧ID|D5|
|U-R6-06|AHA宿主/2GB设备 BLOCKED|无APK、宿主实现、真实2GB设备、冷暖下载/解包/WebView、PSS/RSS、FPS/堆/长局证据|允许的宿主/沙箱和设备，型号/RAM/SoC/GPU/系统/WebView/网络/温度/电池/候选SHA；同口径原版候选自然长局、重开、后台和context loss|D0宿主基线/D6/D7|
|U-R6-07|客户端冻结版本 NEEDS_CONTEXT|用户称57/97/108/91/126项；工厂ZIP实查54/102/110/47/56，全部自身历史SHA及条目CRC相符|客户端另交本地ZIP SHA、逐文件清单、“项”定义与验证日志；未提供前不推定上传丢失、损坏或同版本，工厂不替本地确认|R6版本配对|

## P1：必须保留的技术未知

|ID|状态/历史对应|影响与证据边界|下一证据条件|
|---|---|---|---|
|U-R6-08|NEEDS_CONTEXT R1-U05/R2-R21|原ZIP大小25,858,646和MD5为用户值；本轮archive工具核SHA/185/38,223,750；条目压缩和25,813,122不是ZIP整体或HTTP|允许的原ZIP字节只读独立size/MD5/CRC核验，不用元数据代替|
|U-R6-09|BLOCKED R2-R19/R5-U07（另R1-U16）|index.js-bak哈希不同、长15B已知；完整diff/修改作者/原版谱系未知|合法允许的bak文本和来源谱系；无新读写尝试，不猜15B代表什么|
|U-R6-10|NEEDS_CONTEXT R2-R18|R6重建S与59配置成功不意味着词法折叠F可执行、完整AST或所有动态引用穷尽|合法可用解析器+原文AST映射、跨Webpack模块绑定；不自动裁未知引用|
|U-R6-11|NEEDS_CONTEXT R2-R03..R11/R20|Level chunks、Pool Map、anim.scenes保留与CPU cache释放是静态风险；纹理/几何共享、GC、PCM和上传无实例测量|真实堆快照/retainer、实体池与scene计数、GL/音频参数/首帧/重开时间线；区分缓存复用、高水位和泄漏|
|U-R6-12|NEEDS_CONTEXT R2-R12/R5-U10|visibility hidden=false/visible=true与Game truthy暂停方向已见；blur/focus和插件注册最终行为未验|自然后台/回前台/手动暂停/广告重叠事件序列与state、pause reasons；不能无条件resume|
|U-R6-13|NEEDS_CONTEXT R13/R14|Route picked过滤被重置、2700/2025记录、level/time与Randomizer结构静态已知；全路可达、碰撞、频率、真实难度曲线未知|自然序列、配置版本、资源ready/教程状态、逐段运动与碰撞证据；禁止“全关可解”|
|U-R6-14|NEEDS_CONTEXT R15/R3-S01/R5-U11,U12|任务组/单局恢复、Awards tier与延迟keys、返板save错store、FreeStuff两owner、Shop扣款权益、多store非事务仅静态风险|独立候选正常业务账本及合成存储失败：receipt/dirty/持久快照/重启一致。只防御校验，不提供或测试原版利用路径|
|U-R6-15|NEEDS_CONTEXT R16|正chance权重归一化已闭合；amount helper module0xbf最终绑定未知，理论非频率|真实模块绑定/原文owner；合规自然掉落账本；不得补整数区间或擅自floor|
|U-R6-16|NEEDS_CONTEXT R3-L01/R4-U15|11×260键、44占位符差异及es/fr/ph同字节已复核；语义、RTL/shaping、字形、字号/换行、图片文字未验|目标市场译者/文化审阅、授权字体及原runtime屏截图；中文浏览器缺省英文、ur/hi显式选择，无fallback别当已存在|
|U-R6-17|NEEDS_CONTEXT R4-U02,U03,U08,U13|GB内部模型归属/三角/骨数/UV/材质实际通道/202clip效果未解；MAX_BONES64与skinned maxBones29不同作用域|授权真样本解码→原loader→动画/碰撞/UV/材质/批次预算；标准viewer成功不替原runtime|
|U-R6-18|BLOCKED R4-U05|FBX/glTF/GB链仅包内符号，公开工具仓库/license/commit/CLI及执行结果未证|合法锁定链和代表静态/骨骼样本源文件+导出产物SHA及原Odie运行|
|U-R6-19|NEEDS_CONTEXT R4-U07,U09..U14|三WebP只有头；658未映射manifest分支不等于658必需缺文件；UI屏owner/anchor/hit区、29OGG时长/响度/触发未完整|逐资源真实请求图和字段/像素/音频检查，保留query与@2x规则；不能批量裁剪|
|U-R6-20|BLOCKED R4-U18|asset_workbench.html只有自包含静态表，搜索按钮/浏览器体验未验，不是Odie/3D viewer|合法浏览器离线打开、真实点击与截图；R6不新做工作台冒充测试|
|U-R6-21|NEEDS_CONTEXT R5-U08,U09,U16|next发送owner未闭合；reward父结果后Poki内部requestAd；41URL无请求观察，静态URL/SDK complete不证明网络或到账|允许的自然运行匿名分类、正式SDK沙箱正常终态/ACK；不调用生产广告、账号、支付或外部服务测试|
|U-R6-22|NEEDS_CONTEXT R5-U13,U14,U17|Poki全origin迁移无ACK、wordHunt无调度/可信时钟，9配置14事件15case未实现|独立候选版本化配置/存档/receipt及可信时间方案，正式SDK ACK契约，候选隔离验收；不称已上线运营|
|U-R6-23|BLOCKED R5-U15|NG/PK/IN是用户优先级，不是已验证偏好、留存、填充率或收入|合法目标市场研究、文化审阅/译者、匿名授权平台数据；不虚报增长或最优价格/广告秒数|

## 已静态关闭，但动态仍未关闭
- R1最终输入owner缺口由R2真实Controller/Player/Lane等补齐；原游戏输入呈现仍BLOCKED。
- R2-R16：R3确认3chance表加权有放回与正权重条件概率；amount绑定与频率仍未知。
- R2-R17：7非纯parse是动态存储/复制/URL表达式，不是7份丢失配置；坏档/权限/配额仍未测。
- R4图片头由R6当前字节重验；不增加“UV匹配/看过角色/已渲染”结论。
- R6确认12角色记录、9可用；修正R4“13”和R3文字表序号，不修改原值或玩法。

## 本次交付的限制
R6自身逐文件哈希、ZIP回读、静态一致性可在工厂判PASS；浏览器/GB/AHA/2GB/正式SDK/许可不得借这些PASS关闭。npm build/test/check仅生产代码/测试阶段，本次prototype分析不建立package.json/dist、不运行、不发布。不采购、不推送、不批准D0–D8启动；每个将来的用户确认必须有真实记录。
