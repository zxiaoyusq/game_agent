# 冷启动未知与受限项清单

状态：NEEDS_CONTEXT=缺输入证据；BLOCKED=有实际工具/环境阻塞；未实测不写PASS。优先级P0直接影响冷启动终点判断。

| ID | 状态/优先级 | 缺口与影响 | 补证方式 |
|---|---|---|---|
| U01 | NEEDS_CONTEXT/P0 | AHA ZIP下载、校验、续传、缓存键/淘汰、解包策略无宿主证据 | 同版本APK、gameInfo、设备/代理日志与缓存目录 |
| U02 | NEEDS_CONTEXT/P0 | WebView启动进程、URL/scheme拦截、bridge注入时机、原生资源缓存未知 | 宿主源码或APK owner、设备冷启动trace |
| U03 | BLOCKED/P0 | 本轮import playwright实际ERR_MODULE_NOT_FOUND，未启动浏览器；prototype不使用仅代码/测试开放的安装工具 | 获得允许浏览器能力后自然运行，不注入状态替代点击 |
| U04 | BLOCKED/P0 | GB二进制提取工具拒绝.gb，两种目录均失败；无magic/数组解压统计 | 允许的逐字节GB渠道；至少Bali场景/jake/board样本 |
| U05 | NEEDS_CONTEXT/P1 | ZIP MD5、compression method/CRC没独立复算；ZIP大小来自用户 | 允许读取原ZIP bytes的工具，不以清单值假装复算 |
| U06 | 未实测/P0 | Poki当前空函数/改写init分支是否settle、IMA构造是否异常 | pageerror、原自然请求日志；禁止换vanilla core后称原版通过 |
| U07 | 未实测/P0 | 外壳广告脚本失败/超慢、有桥load等待、遮罩输入影响 | 无桥浏览器与真实bridge分别记录，不能mock bridge替代宿主 |
| U08 | 未实测/P0 | critical path HTTP transferSize、Content-Encoding、首请求/首屏资源量与耗时 | 冷profile HAR/ResourceTiming+TAO口径；宿主ZIP单独统计 |
| U09 | 未实测/P1 | resolved manifest最终URL/格式/quality候选完整存在性未全量核查 | 真实请求集合与ZIP path对账，保留@2x→--2x及query规则 |
| U10 | 未实测/P0 | 全部模型inflate/量化精度/退化range、几何动画实际构建失败路径 | 实际样本离线解码及自然渲染；源码容器设计不是文件实测 |
| U11 | 未实测/P0 | 第一纹理GL upload、bufferData、shader compile次数/耗时、context缓存命中 | DevTools trace/GL事件观测，区分test context和renderer context |
| U12 | 未实测/P0 | 第一真实标题/游戏帧呈现、开始点击、RUNNING后方向跳滚真实响应 | 桌面/手机自然点击/键盘/触摸截图和时间线，不以LoadingFinished代替 |
| U13 | 静态未闭环/P0 | 键盘owner已定位，但最终角色动作state门控及触摸链未完整闭环 | 跟踪bindKeyDown/swipe→hero action→frame，同时自然验证 |
| U14 | 未实测/P1 | Ogg codec、HTML5/WebAudio选择、decodeAudioData、用户手势解锁与可听终点 | codec/AudioContext状态、loaderror、用户点击后音频证据 |
| U15 | NEEDS_CONTEXT/P1 | 既有SW控制、HTTPcache、GPU驱动缓存与进程暖状态 | 每次写清profile、SW controller、process/context、存档条件 |
| U16 | 受限/P2 | index.js-bak 932237bytes/hash已清点，提取被.js-bak类型限制，未完整diff | 原文分页或允许读取渠道；不得凭15bytes差值认定具体改动 |
| U17 | 方法限制/P1 | folded正则解码无AST/完整反向映射，别名遮蔽或折叠可能误判 | 关键结论回原/字符串表校验；后续AST重建映射 |
| U18 | 未实测/P1 | 不存在有效五次重试证据；实际失败吞错/挂Promise造成的恢复表现未知 | 错误网络/解码实验，不修改原版再称原版恢复通过 |

本轮未改原包、未生成模型或图片、未运行广告/账号/支付、未安装真机。不覆盖原brief其它玩法/经济/二开交接章节；本轮请求只要求冷启动技术链。
