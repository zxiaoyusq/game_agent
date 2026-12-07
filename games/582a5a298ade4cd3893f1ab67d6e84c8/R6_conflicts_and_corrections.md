# R6｜交叉冲突、版本口径与独立勘误

本文件不改写 R1–R5。旧报告、清单及五 ZIP 冻结；R6 的 `prior_artifacts_index.json` 给每文件与 ZIP 条目当前 SHA256。状态只判本条证据，不把文档勘误称为玩法修复。

|ID|相互声明与真实定位|R6结论/状态|后续读法与条件|
|---|---|---|---|
|C-R01|用户客户端校验项数 R1–R5=57/97/108/91/126；工厂五 ZIP中央目录及历史 release-verification 为54/102/110/47/56|NEEDS_CONTEXT：不是同口径已配对版本；本次五ZIP逐条CRC/SHA回读PASS，但不能替客户端核验|不否认用户下载记录、不称旧包损坏。客户端需另交清单、ZIP哈希及“项”定义；在未见之前两组数分别保留|
|C-R02|R2正文 `09_runtime_memory_and_gameplay.md:193`=102，R3 `evidence/r3/release-verification.json:/entries`=110，R4=47，R5=56；历史README/流程含不同检查组和打包时刻|PASS：当前冻结ZIP以其SHA及中央目录为准；检查组数、manifest排除自身后的行数、ZIP条目数不得混称|R6不重跑旧打包器，也不重制旧ZIP。历史检查不代替本attempt核验|
|C-R03|R1/R2/R3/R4 ZIP中 workflow/prototype.md SHA与R6开工时不同；其他全部历史ZIP条目和当前同路径文件相符|PASS：四差异为历史行政快照；不是游戏修改|R6进一步验证历史workflow字节均为当前开工快照前缀，并保留 workflow-before-R6.md；本轮只追加R6段|
|C-R04|R4 `art_replacement_plan.md:16,38`及 `replacement_validation_matrix.md:13`称13角色；R2正文:150称12；真实 embedded-configs.json `/entries/17/data`|FAIL（旧13记录声明）；PASS（勘误）：12角色记录、9 available、3 disabled，9 game GB+9 idle GB|角色配置记录/可用角色/实际容器/已购分别计。68角色服装滑板逻辑BOM行不等于68角色|
|C-R05|R2 `09_runtime_memory_and_gameplay.md:149`消耗S679281、永久S679925，与实际 `/entries/15`、`/entries/16`的char_offset一致|PASS：本次重现确认，无位置冲突|这是S派生定位，不是原ZIP字节；纯JSON重现不执行原JS|
|C-R06|R2 `09_runtime_memory_and_gameplay.md:150` characters=S680928，与真实`/entries/17/data`的char_offset及12角色一致|PASS：确认R2角色数和字符定位正确；不把邻近表序号混用|配置入口 `entries/15=consumables,16=permanents,17=characters,18=missions,0=boards,1..3=chance,58=manifest`|
|C-R07|R3 `10_gameplay_progression_economy.md:105`写 boards/characters/consumables/permanents分别`0/15/16/17`；真实类型顺序不同|FAIL（旧映射）；PASS（勘误）：应分别`0/17/15/16`|机器源数据未被修改。开发按稳定id和真实data类型定位，不能用错误文字顺序写配置|
|C-R08|R1索引用F折叠派生；R2:15/R3:11说明fold语法损失、完整AST失败|PASS：R6只以D原文、S可逐字重建及纯JSON原值为关键事实依据；不依赖F可执行性|F仅冻结研究记录；不因字符串重建相等宣称完整AST/源码恢复|
|C-R09|R2 R16尚未定位权重消费者/R17动态parse未分清；R3权重及7parse分类已闭合|PASS：静态认识增量，不是互相否定；R16 amount module0xbf仍未知|R17仅关闭“七份遗失配置”的误读；不关闭坏档/配额/动态URL异常|
|C-R10|R1构造upload=true、局部quality=low、extraLoadAttempts=5；最终init/config有覆盖|PASS：最终默认high/progressive-discrete；upload未传被覆盖false；未证五次重试；Worker默认禁用|以真实调用传参和覆盖顺序为准，构造缺省不是运行最终值|
|C-R11|README原gzip提示；包内parser直接读取Float32/UTF16/分段inflate；47GB仅元数据|NEEDS_CONTEXT：格式实现与每个原样本事实必须分开；既不能称全GB gzip，也不能称已解码47文件|GB类型拒绝保持BLOCKED；不得改后缀/验证命令绕过。原magic/模型导出是新证据条件|
|C-R12|R2/R3的2700距离记录与Route过滤覆盖；sectionsMid 5/10/20/30值|PASS：记录存在但当前方法重建全集，不能称保证避重；这些值在此owner作truthy，不是证实抽样权重|实际频率、跨bundle绑定、可达性待测，不称全关可解|
|C-R13|R4原矩阵D0–D8是“换皮子管线”；用户R6新D0–D8覆盖原版、视觉、样本、保真、配置、SDK、性能、终包和运营|PASS：本次 `dev_handoff_D0_D8.md` 是未来交接主编号；旧矩阵冻结仅为子检查项|不能把旧D3浏览器样本或旧D8性能自动当新同号已通过；所有研发阶段尚未启动|
|C-R14|R4来源建议“有授权原几何最小B”；用户R5/R6优先新合法3D，失败回退合法现有几何/贴图/UI|PASS：以用户最新方向为先；R4 B建议为有条件回退，不是已执行批准|D1实际效果图确认，D2合法真实样本先验，不重问已确认市场，也不采购/生图|
|C-R15|17接口/41URL/9配置/14事件/15case，被误读为已接SDK/联网/运营系统|PASS：前三者分别静态接口、URL线索、候选配置；14事件/15case未实现未运行|complete≠reward_commit；Poki≠正式AHA；字段存在≠限时活动运行；mock≠SDK沙箱|
|C-R16|文件预算38.22MB、UI理论RGBA、fps60/clamp50ms、桌面或手机视口|PASS：都不证明2GB真机RAM/FPS/冷暖耗时；本厂无完整自然局|D6真机分层指标不可用桌面报告或客户端未见实验替代|

## 定位规范
D=`reference-inputs/js/dependencies.bundle.js`，S=`evidence/index.static-decoded.txt`。char=0基UTF16；原byte=UTF8前缀长度。S字符不可冒充原字节。R3/R4的source-locations.json、R5的slices.json给逐行或范围映射；R5不存在名为source-locations.json的文件，不生成或引用虚构历史路径。报告行号以当前冻结文件实查为准，JSON路径使用RFC6901转义。R6矩阵另为每个文件保存SHA和定位。

## 不把静态风险升级为故障
Level/池/角色scenes、visibility、FreeStuff双owner、Awards延迟、返滑板保存owner、跨store写入、广告then缺终态恢复均是需正常业务验证的静态风险。没有缺陷触发率、作弊率、收益损失或攻击复现结论。D4只提出防御修复与隔离候选正常/合成异常状态校验，不测试外部服务。
