# R4：美术替换边界与路线

## 0. 范围与证据读法
同一 Subway Surfers Bali / gameId 88788 ZIP，SHA256 `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`。本轮只分析、建立资源工作台和后续研发门禁。不生成图、不改原包、不运行账号/支付、不开发或发布游戏，不重复R1–R3规则/经济研究。解析授权不等于资源商业使用/再分发授权。

证据级别：`ARCHIVE_METADATA`=本轮ZIP清单（路径/大小/SHA）；`STATIC`=原代码或可追溯纯字符串JSON派生；`BINARY_HEADER`=实际选定图片头；图片视觉内容本轮未获得可复核回传，不列视觉观察结论；`PROPOSAL`=后续路线建议；浏览器/真机本轮均`NOT_RUN`。S=静态字符串替换后的index文本，定位UTF16字符，不是原字节；D=原dependencies.bundle.js，字符及UTF8字节可在probe/contract-hits核对。所有派生切片首行声明来源范围，分号换行行号用于阅读而非AST。GB内部实体存在性不能由逻辑引用提升为实证。

## 1. 已建立的资产边界
机器表 `art_asset_bill_of_materials.json/csv`，1426行：185文件、658未解析manifest路径分支、138 atlas frame、68角色/服装/滑板逻辑项、202动画配置切片、106道路具体资源候选名、3运行契约、66模型/场景调用候选。不是1426个唯一可见模型。47个GB原文件共31,155,084字节；未解码内部几何。共享文件的字节只在file行计费，动画/材质/场景子项不重复算体积。

`manifest-reference-audit.json`有813个叶子路径分支，155可映射到当前ZIP（含重复引用），658未映射；包含未打包png/mp3/低清版本、禁用角色、misc HTML，不是658个运行失败。`.fbx/.wav/.png`键、shortcut是逻辑名，不证明原FBX/WAV/PNG存在。Bali manifest model的default实际为GB。D `gb-loader.txt` L9–12只对图片请求替换`@2x`→`--2x`；表记录此规则，不擅自删哈希后缀或猜缺资源。原版`loadImageBitmap`路径静态高分支可匹配，Image回退及实际请求仍待浏览器取证。

### 实际组与依赖（每个实际文件在BOM有SHA）
|组|原文件/逻辑资源|依赖与owner|换皮分类与边界|
|---|---|---|---|
|玩家角色|characters-basic中9个`*-game.gb`；characters-idle中9个`*-idle.gb`及27张`*-tex[-1/-2]--2x.webp`|`_0x93f4f7.completeCharData`，model-map L18–23按可用id动态建立game/idle→tex；角色配置 `/entries/17/data`|B：只替换有授权UV贴图；C：换人形几何/骨架/动画。13角色配置不等于13个实际模型；fresh/spike/frizzy被禁用且包内无对应GB。不能因icon存在就补齐模型|
|当前/后加载|CharacterSettings缺省name=jake，`dynamic-resource.txt` L61–64；用户旧存档可换角色|原索引及动态load调用保留；菜单与游戏两个动画容器|B保留所有服装贴图和材质features。当前运行角色未观察；不能宣称只需保留Jake，亦不能把characters-basic目录等同首包全部下载|
|追捕者与狗|game-basic的guard/dog movement/catch四GB，enemies贴图|`guard-dog.txt` L4；`/entries/11..14/data`明确file、texture、fps、offset、clips|B保持四动画场景、纹理与追捕绑定；C需绑定/捕获同步重做。Guard持有Dog，offset(x=5,z=-6)为代码值；body 14×6×6是逻辑盒，不是模型AABB|
|滑板|16个`board-*.gb`+16贴图，`/entries/0/data`root/features/powerups|Hoverboard owner；D char1086025动态`getScene("board-"+t,{map:"board-"+t+"-tex"})`并绑定角色attachPoint|B改纹理保留root/features、attachPoint和保护碰撞；C新滑板几何/绑定。UI board icon不能代替游戏3D滑板|
|列车|Bali trains-basic/full/idle三个GB；trains-tex及train-start有同SHA命名副本|Train D char982009；TrainStandard/Cargo/Sub D984013..984211，内部候选`train_standard/train_cargo/train_sub`；train_start D1011339|B贴图；C重做列车形体/顶部/车厢连接与碰撞。18×29×58为Train默认body，非顶点尺寸。内部名字所属哪一GB仍未知|
|轨道/障碍|environment三个GB；props/props-start两个GB；chunk的`*_group_place`/forced值|LevelSystem；`train_ramp`、`pillar`、`lightSignal`、`dumpster`等实际调用，见code-asset-references|B保留几何和逻辑碰撞；C改变可见宽高/通道需回归可读性和碰撞。轨道并无独立track模型文件实证；同环境容器归属待解码|
|建筑、植被、城市装饰|environment-basic/full/idle，代码bush_1、tube、station、gates、pillars、skyline sl_monument等|EnvironmentSystem D1183371、whichEntity后备名字D1182634..1183092|B换environment-tex；C改变轮廓/模块分段。贴图图块可见不证明独立建筑个数。Bali包也有atlanta-scroll命名，保留真实名字而不推断其他城市版本|
|金币/道具/场景道具|props.gb、props-start.gb、mystery-box.gb；currency_coin/key、powerups_jetpack/superSneakers/coinMagnet/rocketPogo、sprayCan、startScreen_bag_base|Coin D527490、pickup与道具调用见JSON索引；props→props-tex在model-map L11|B共享贴图需验证所有道具；C新几何。内部名字及props候选容器关联，不当作已解码确证|
|UI|ui.webp+ui.webp.json，images下12个PNG、preload两splash|Spritesheet loader；帧名字符串及拼接引用全保留，九宫格owner见下一节|A：二维AI+人工排版/切分/回填，不把效果图当运行资源|
|字体/文本|3个woff2；11语言JSON|字体loader用woff2；资源manifest和R3语言契约|字体不是AI位图；需许可证和字形/度量替换。文字内容本轮不变，默认英文，不以中文报告要求中文游戏|
|粒子/特效|effects-tex、halo、shadow、jetpack-smoke、spray-splash、waterfall、ocean等实际贴图；代码ParticleSpark/Revive/HoverCollision等|D1080454..1083556、1130951；grindSpark/jetpackCloud/star7/pow/powRevive模型调用|A：贴图型粒子外观；B：共享贴图+既有实体；C：新3D特效或shader。不能统称全是独立png粒子或Spine|
|音频|audio-basic 14、audio-full 9、audio-idle 5、Bali theme 1，共29 OGG|文件与manifest sound id；本轮不重新做SDK/触发分析|不属二维AI能力；保持音频或独立配音/音乐授权，时长/采样/响度/loop本轮未测|
|骨骼/动画/材质|无独立FBX/glTF/Spine/DragonBones文件实证；GB loader支持skins/nodes/animations/materials|model-parser L12、31–46；202动画切片配置不是202独立动画文件|B保留嵌入数据；C重建。几何批次、骨数、实际材质通道未提取|

## 2. 二维素材契约
**UI atlas**：`reference-inputs/data/ui.webp.json` `/meta`：1751×1748、RGBA8888、scale=1、free-tex-packer-core 0.1.9。实际ui.webp头尺寸吻合、VP8X alpha位开启（`image-headers.json`）。138帧逐条记录frame/rotated/trimmed/spriteSourceSize/sourceSize/pivot，无任何frame省略；rotated全部false，trimmed原值照录。`icon-item-mysterybox.png`与`icon-item-mystery-box.png`指向同矩形，两个键均须保留。帧图案透明边缘不能黑底生成后直接替换；使用透明画布，人工抠边/修边，按sourceSize出图，按spriteSourceSize落回原frame，保持边缘外扩/间隔和过滤抗渗色。不要把pivot=.5当作所有实际UI锚点；实际Sprite anchor、缩放、命中区仍归owner。

九宫格**不在atlas JSON**：UI helper `ui-helper.txt` L32–33 `rectImg`缺省l/t=15、r/b=25，image=box-border-grey；调用可覆盖。另S char182004 base-grey四边10；347462 base-blue四边20；599507/599875 btn-base-small四边20（probe.json）。不能把缺省值铺到所有frame。BOM只有已定位帧标证据，其他标未知。替换后需实测多尺寸拉伸与hit area，不变更控制逻辑。

**两张3D贴图样本**：Jake实际512×512，environment实际1024×1024；尺寸来自实际WebP头（`image-headers.json`）。图片读取没有获得可复核视觉回传，图案、标识、UV岛形状及透明像素内容均未验证；不作视觉观察结论，更不称UV匹配或游戏渲染通过。不能将完整人物概念图覆盖到Jake贴图。先拿授权几何导出UV wireframe、材质ID、岛边界、缝合/接边对照，分岛生图+人工绘制，保留眼/嘴/服装features选择；environment需保留平铺相位和纹理边界。其他纹理尺寸未知，`--2x`只是命名，不作为尺寸推导。

## 3. 3D与Odie实际加载契约
D `model-parser.txt` L4–6：geometry.name+primitive index建立`geometryHash`；L12、20–35按node类型建骨骼/模型、skins.joints及父子树；L38–39只用scenes[0]并把animations编号字符串，接clips/mixes/fps；L42–46：position3、normal3、UV2、weights4、boneIndices4、tangents、最多四个morph属性槽；索引需符合原批处理。`batchGeometry` D char1416460附近按属性签名分组并以65535顶点边界分批，这是构建契约上限候选，非实际每模型面数。

GB读取：D char1472662/1474643，首两float为UTF16 metadata长度和类型，后接metadata，再是UINT16/FLOAT32及压缩buffer；`unzipArray`用于内部块。`gb-loader.txt` L9–10 fetch→arrayBuffer→unpackGBObject，不见整个文件先gunzip的路径。**本轮board-hoverboard.gb提取被类型限制拒绝，未取得magic，不能确认原47文件是否均遵循该容器布局，不能说全GB就是gzip。** 禁止改后缀、改目录绕过或用合成样本冒充原容器。

D `gltf-parser.txt` L285–307可见公开式`gltfToGbParser`实现与processMeshes/Nodes/Scenes/Animations/Skins/Lights/Cameras/Materials；材质处理包含baseColor、normal、emissive、occlusion、metallicRoughness引用。但原`_0x93f4f7.getScene`在model-map L43–55实际重绑diffuseMap，骨权重选skinned材质，不代表每GB的PBR贴图均有效。`MAX_BONES=64`在L13，而缺省getScene skinned maxBones=29在L46；二者不同作用域，不推出当前角色骨数或随意扩大。法线、UV缝、tangent是否启用、alpha/深度/雾/弯曲、通道色彩空间都需真实样本。

**FBX→glTF→GB评估（PROPOSAL，未执行）**：许可允许的FBX→Blender人工导入并保留尺度/轴/负缩放/UV/骨名/动作→导出glTF与实际buffer→与本包同版本parser/compressGBObject生成GB→原Odie SceneLibrary加载→Pixi真实渲染和运动验证。包内manifest `.fbx`只是alias，无原FBX；有gltf parser符号不等于提供可复现CLI或FBX转换器。公开工具链URL、版本、license、本机安装本轮均未核验，不声称已跑通。需在下一研发授权阶段提供公开工具源码与许可/锁定版本，验证一个授权几何样本；GB被拒绝保持未知。不能以glTF viewer显示成功替代GB/Odie。

## 4. 两条路线及任务顺序（均未批准执行）
### 最小换皮：有条件建议优先
前提：权利人明确许可保留原3D几何、UV、骨骼、动画、碰撞及修改纹理/商标，不满足则停在D0。美术：先UI按钮/道具icon样本，再Jake一个UV样本，再environment一个贴图岛样本；去原标识需同时查纹理/atlas/场景，不只是换启动图。程序：原loader/alias/hash路径及frame契约核验、样本替换映射与可回退包、真实浏览器加载门禁，按原稳定加载边界合入。保留motion、collision、shader行为、全部可用角色与后加载资产，不裁未知项。不制造新游戏源码或修改本轮输入。

### 全面3D重做
来源/美术：依次低风险静态场景模块/障碍→列车→滑板→主角→Guard/Dog→道具/特效，角色必须新拓扑、UV、绑定、动作和捕获协同；其他角色/服装后批处理。程序：新资产转换链、内部名字/primitive/material/features/attachment map、原碰撞盒与可见轮廓、批处理/池化/渲染材质、进出场景加载与错误恢复。每组先单体样本再场景，不可二维人物图代替多角度人形或billboard冒充原3D等价。没有3D生模模型并不阻止人工/受托/程序化路线，但这些都不是二维AI一步完成。无需臆测工时。

## 5. 预算与风险口径
原ZIP 25,858,646字节/MD5由用户提供，本轮archive工具确认SHA/185文件/38,223,750展开字节；未独立复算ZIP大小/MD5。file_manifest与resource_budget用于逐文件预算，不是网络或RAM。最大组characters-basic 24,456,040 B（ZIP条目17,557,962 B），characters-idle 2,636,706 B；UI 278,049 B含JSON。由实际三图片理论RGBA8无mip：ui=12,242,992 B，Jake=1,048,576 B，environment=4,194,304 B；如完整mip约×4/3，CPU像素、ImageBitmap与驱动副本额外计，不称实测。ui非POT且meta scale1，不靠强制repeat减内存。

首包预算建议不是数值承诺：以R1依赖顺序筛选本轮实际角色、idle/basic组和高版本图片，再真实HAR/transferSize及就绪帧采集冻结基线；目录basic不等于全加载。最小路线单资源编码字节/解码像素不超过对应基线为初始门禁；全3D路线单模型vertex/index/bone/keyframe/纹理/材质批次预算须解码后才能填，不虚报多边形上限。保留dynamic/缺失分支，不用裁切角色当优化。2GB设备目标尚无设备证据；需随后真机测PSS/峰值/GPU/context loss/长局/重复解锁切换及重开。风险优先级：授权→GB入口受限/工具不匹配→共享UV/材质/骨架→碰撞可读性→动态加载缺资源→透明/图集/字形→实例/内存性能。详见验收矩阵与未知账本。
