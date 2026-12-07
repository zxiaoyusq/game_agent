# 09｜本轮未知账本

对象：Subway Surfers Bali / 88788 / 原ZIP SHA256 2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2。STATIC表示原文机制，不是运行证明；BLOCKED与UNKNOWN不填零、不冒充通过。

| ID | 状态 | 具体未知/影响 | 已有证据及闭环方式 |
|---|---|---|---|
| R01 | BLOCKED | GB真实头、骨数、attribute数组、mesh/animation轨数和解码RAM | 工具两次拒绝.gb提取；没有magic或模型导出。需获得允许的GB读取/解码工具，不换后缀绕过 |
| R02 | BLOCKED | 自然启动、首帧、实际输入、音频、网络/HAR、DPR backing store | import Playwright实际ERR_MODULE_NOT_FOUND，未启动Chromium；本轮不安装/套生产prepare；需可用授权运行环境 |
| R03 | UNKNOWN | 启动、full/allIdle、长局与重开CPU/GPU峰值 | file预算与公式只能静态；须进程/heap/GL独立时间线，不能替代为ZIP大小 |
| R04 | STATIC风险待测 | chunks数组长局增长/重开全遍历的内存与CPU影响 | D LevelSystem chunks.push/reset，无旧chunk距离淘汰；需长度曲线+GC堆引用链，非已证实泄漏 |
| R05 | STATIC风险待测 | class Pool无trim、PoolSystem信号Map键未见delete的高水位 | 原文get/return/200ms排队；需真实池长/Map键计数与生命周期，区别复用和泄漏 |
| R06 | STATIC风险待测 | Character anim.scenes多角色切换保留 | refreshScenes只缺少才add、reset不清；需scene实例/共享几何引用计数、循环切换堆快照 |
| R07 | UNKNOWN | Resource CPU/geometry/library全卸载入口和实际调用次数 | Cache get/add、getScene与GPU unload已见；未完成全局CPU释放调用链，不能说永不释放 |
| R08 | UNKNOWN | 实际纹理格式、上传次数、GC触发、context lost与GPU预算 | Pixi GC/render tick和vt机制已核对；无真实GL/renderer观测 |
| R09 | UNKNOWN | Howl buffer共享/删除最终调用、PCM大小、HTML5/WebAudio分支 | 30秒suspend、全局unload能力已见；每局调用未见；需解码参数、sound实例和缓存引用 |
| R10 | UNKNOWN | 实际3D instancing批次、draw calls、透明overdraw | Layer sort与renderGroup逐实体已见；allowInstancing不是真实合批统计，需实际GL捕获 |
| R11 | UNKNOWN | App最终resolution/maxRenderScale的平台覆盖与真实尺寸 | Stage缺省min(DPR,2)，App显式config.resolution/AA=false，Resize构造1.5；需最终config与resize运行值 |
| R12 | STATIC异常待测 | visibility true触发pause与onBlur/onFocus的最终事件语义 | hidden=false/show=true与Game handler相反，不能宣称自动resume；需hide/show/blur/focus事件顺序与状态采样 |
| R13 | STATIC异常待测 | Route filtered集合被无条件赋回availableSections后的实际重复频率 | closing-owner-focus.txt 50–55行；静态覆盖已确认，随机helper额外约束/外部patch/频率未测 |
| R14 | UNKNOWN | route难度表/调试覆盖的全可达性、随机分支实际实例数 | 38section+41顶层chunk+组件计数只是树；需消费者/seed/序列，不将name节点当障碍 |
| R15 | UNKNOWN | 任务事件、单局/累计、奖项阈值、付费复活计数与存档同步全链 | 内嵌missions/awards/经济与Player/Game局部分支已见，实际扣款/覆盖未测 |
| R16 | UNKNOWN | 3张chance表的最终归一化/随机消费者与概率 | 原chance数保留，未强行当百分比或承诺本包奖励频率 |
| R17 | UNKNOWN | 7处非纯JSON.parse参数是否都是动态业务值 | 59纯参数成功，7处位置/错误在embedded-configs.json；不称七份配置缺失 |
| R18 | FAILED研究路线 | 全Webpack模块AST、折叠文本语法可靠性 | 词法parser两次depth -1；acorn/babel/esprima/typescript实际缺失；F/G坏语法不执行。最终只引用D类/方法与S纯字面量 |
| R19 | BLOCKED | .js-bak完整差异、是否有额外可达原版行为 | 类型规则拒绝提取；不换路径/后缀；已知当前包Poki改写不套vanilla行为 |
| R20 | UNKNOWN | 不同URL同SHA纹理是否CPU/GPU共用 | 文件duplicates可证，URL缓存与BaseTexture identity未测 |
| R21 | UNKNOWN | ZIP实际文件大小/MD5独立复算 | archive SHA/185项/解压值已核实，25,858,646与MD5仍用户提供；本轮未访问原ZIP字节 |

本轮关闭/纠正：真正controller/level/stats/physics/hero/pool已定位D；queueChunk并非无实现；早期候选UI池不是游戏池；JSON提取不再依赖坏fold且59份真实解析成功。尚未关闭运行/GB/真机相关未知。
