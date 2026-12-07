# R4：D0–D8替换验收顺序

下表是后续研发门禁，不是本轮测试结果。所有真实浏览器、场景、游戏、目标设备验证状态均 `NOT_RUN`。本轮只有静态原契约和分析交付校验。禁止格式转码成功、VM执行、静态树计数、效果图相似替代实际运行；2GB真机验收单列，不由桌面浏览器通过。

|阶段|目标与先后依赖|每轮工件|证据要求/成功标准|失败处理|
|---|---|---|---|---|
|D0 原版/来源冻结|同包身份、许可、范围、A/B/C分类、后加载引用冻结|原包只读SHA、BOM版本、source_approval、变更目标/非目标、预算口径、原版样本状态表|STATIC/ARCHIVE+真实授权文件；现有R1–R3报告不等于商业批准。GB缺口先合法取证|许可未知停在评估；不制作可商用替换|
|D1 效果图|仅在D0获准后确定风格/功能色/英文文字（本轮不选风格）|标注非运行素材的效果图、屏状态、控件与3D部位映射、评审记录|PROPOSAL+用户实际批准；效果图不可以当控件成品|无真实批准不批量生图|
|D2 原契约样本|效果图→一个原UI控件与一个3D UV贴图样本|原frame/sourceSize/trim/pivot/九宫格、透明样本、授权几何UV wireframe、岛对照、材质通道/骨架保留表、hash映射与回滚|STATIC/BINARY_HEADER；透明边缘/尺寸/键名正确；仅分辨率正确不足以过B|UV/骨架缺失退回D0补合法文件；不能整张人物图覆盖UV|
|D3 真实样本验收|D2→原匹配Odie/Pixi浏览器，不只是glTF viewer|锁定公开转换链源码/license/版本，样本GB、原runtime版本、浏览器日志/网络、同机位截图、动画录像/快照、Console、GPU/资源指标|BROWSER：原loader加载GB→渲染→转动/运动；UI多尺寸NineSlice和frame、alpha不漏。禁止把图像读图/JSON解析写作此关PASS|工具拒绝GB/版本不同/渲染错误保留失败与未知，不改后缀绕过|
|D4 批量批准与回填|样本真实通过后批准哪些组，不自动扩范围|真实用户批准记录、批次BOM diff、逐项hash/输出路径/owner/原与新映射、可回退包|批准记录+逐项静态/资源校验，动态引用包括board-id/角色/服装/字体/后加载不得丢|没有批准不把默认或超时当确认|
|D5 场景/道具/列车|批量后先世界模块与拾取物|固定chunk机位前后图、名称/primitive/material/UV map、train/ramp顶部/通道对照|BROWSER：场景不断层、world bend/雾/阴影/水、重复平铺、金币/道具辨识、列车车厢连接；不称全关可解|内部模型映射不明退回D3；可见轮廓与碰撞分开验证|
|D6 角色/滑板/运动|场景稳定再角色+Guard/Dog+滑板|idle/game/catch/movement状态对照、attachPoint、fps/frames/offset保留、骨姿态与features变体表|BROWSER：左右/跳/滚/磨轨/滑板开关、追捕/捕获/死亡/复活；无掉附件/穿模/滑步/双重材质覆盖；13配置角色不都当实际可用|动画容器未解码或缺源不承诺重做等价|
|D7 解锁/碰撞/切换|D6后接跨状态功能|全部实际可用角色/服装/16板切换矩阵、解锁/存档后加载、碰撞边界、暂停/重开日志|BROWSER：模型/贴图与解锁结果一致，不改R3价格/奖励规则；可见外形与原body一致；所有动静加载分支有资源；不运行账号/支付|发现上游代码缺陷返回研发阶段，不在本分析悄改|
|D8 加载与性能|最后统一集成/冷暖缓存/长局与目标设备|原与新同条件HAR/transferSize、加载就绪、首帧/可控帧、draw calls/几何/texture上传、heap/PSS/峰值/重开、桌面/移动视口/真机分层证据|BROWSER+DEVICE分别PASS；首包/编码体积、解码像素、CPU/GPU、池与缓存不能混计。2GB真机需真实设备型号/内存/系统/网络/包SHA/长局和重开测量|无真机只判浏览器范围；不能写2GB通过或臆测fps|

## 原契约逐组测试ID
- A-UI：138 frame JSON键完整；坐标边界，sourceSize/trim/rotation/pivot复原、共享矩形双键；NineSlice按owner默认/覆盖；文字仍英文，中文浏览器不自动切换新语言。
- B-CHAR：9 idle+9 game容器与27纹理文件（含禁用服装贴图不得裁）；动态id-game/id-idle/id-tex规则；原clips/fps/offset、材质features、眼嘴/服装着色、attachPoint。
- B-CHASE：guard/dog四场景、enemies共享map、两对象相对位置、捕获动画时序。
- B-BOARD：16个GB与16map，root/features/powerup组合、游戏/菜单/碰撞保护；动态board-拼接不得被前缀扫描漏掉。
- B-WORLD：environment三容器、trains三容器、props与mysteryBox；forced/chunk引用、GB内部名、shader雾/弯曲、纹理repeat/nearest/high/4444规则。
- C-FORMAT：公开链许可+锁定版本→原加载器→mesh、indices、bone、morph、material、clips实际加载；非同格式改后缀直接FAIL。
- SOUND/FONT：所有实际OGG和woff2资源ID、语言字形/布局、loop/暂停恢复；二维AI模型不覆盖声音/字体制造。
- PERF：首包group实际依赖集和运行峰值逐口径记录；单条GB磁盘大小不当作顶点预算。

每轮工件附：输入/输出SHA、唯一owner、固定状态/输入序列、证据路径、环境版本、状态PASS/FAIL/BLOCKED/NEEDS_CONTEXT。静态本轮成功条件仅为BOM/引用/契约有据且未知显式；动态状态一律不由静态成功自动关闭。
