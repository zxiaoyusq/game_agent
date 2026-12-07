# R3｜未知账本（不改R2账本）

STATIC_CLOSED仅关闭静态语义问题；PARTIAL保留动态或模块绑定未知；BLOCKED不记通过。原包88788，同SHA256参考，R01–R12/R18–R21不重做，保留R2记录。

| ID | R3状态 | 新证据与关闭范围 | 仍未知 / 闭环所需 |
|---|---|---|---|
| R13 | PARTIAL / 静态异常确证 | Route过滤覆盖、2700/2025、sectionsMid truthy非权重；Random helper array/object均匀、无额外picked过滤；route-owner/random-owner/random-import | 跨bundle模块绑定未全AST复核；实际重复频率/宿主patch/序列观测未测，T-ROUTE |
| R14 | PARTIAL | Stats time/20、headstart、0..3档、start/mid/end、fallback；Randomizer单子树/offset/mirror；真实Trigger/Checkpoint name匹配、TutorialSystem/Player与存档链 | 全路可达性、随机实例数量、真实难度曲线、跨档跳变、教程rewind/pause/列车交叠未测；T-ROUTE/T-TUTORIAL |
| R15 | PARTIAL | Mission事件/派生/持久化、三任务组、Awards12handler/阈值/key奖、Shop扣款/库存/解锁升级、revive内存计数及UI门禁已定位 | 单局reset重新读progress、组完成先init后save与倍率本局刷新、全部商品UI门禁、幂等/余额/存储异常、2秒领奖中断、滑板返还save错store、广告rejection未测；T-MISSION/AWARD/SHOP/REVIVE/STORE |
| R16 | PARTIAL；权重含义静态闭合 | 3表最终weighted消费者、正权重归一化、有放回、先normal后覆盖、draw任务先增、OPENING点击User入账 | module0xbf.a(lo,hi+1,true) amount helper最终绑定/浮点或整数未闭合；奖励频率/中断/异常重入未自然测；不声称整数闭区间；T-CHANCE |
| R17 | STATIC_CLOSED | 7表达式全部分类：Cookie/Store/DeepStore load/getData、manifest clone、URL数组；不是七份遗失内嵌配置 | 动态坏档/权限/配额/URL错误/补偿行为仍未测，T-STORE；关闭分类不关闭运行 |
| R3-L01 | STATIC风险待测 | 11语言×260键，44语言键占位符差异；es/fr/ph同字节、样例法语；I18n缺参/键/语言throw无fallback | 各UI真实调用参数、翻译语义、RTL/字形/图片文字、zh-CN浏览器缺省en未运行，T-LOCALE |
| R3-S01 | STATIC风险待测 | Awards tier立即存而keys延迟2秒；多Store save不事务、写无catch | 断页/配额满/写异常是否部分提交、实际补偿路径；不称已复现资产丢失或漏洞 |
| R3-RUN | BLOCKED | 本轮runtime-capability.json：Playwright ERR_MODULE_NOT_FOUND、Chromium not_launched；原型分析阶段不能prepare_web_runtime | 需获允许的隔离浏览器执行通道；无AHA/广告/支付/真机结果；不突破工具限制 |

R2 GB和js-bak提取类型拒绝继续有效：不换后缀、不通过验证脚本绕过；原ZIP大小/MD5未独立复算；无新增RAM/HAR/FPS/冷启动测试。完整Webpack AST仍未取得，坏fold不执行。R3不修改游戏去“修复”以上风险，只交接证据与待测步骤。
