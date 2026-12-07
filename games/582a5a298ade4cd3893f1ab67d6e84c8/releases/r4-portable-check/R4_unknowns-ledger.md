# R4未知账本（增量，不覆盖R1–R3）

本轮原包SHA与185/38223750已由archive工具复核；旧报告与ZIP由本轮独立SHA基线保护。等级/状态遵循证据事实；分析授权不补齐许可。

|ID|状态|缺口/影响|当前证据|下一合法补证步骤|
|---|---|---|---|---|
|R4-U01|BLOCKED|47 GB原始头与实际metadata/buffer未取得，几何/动画/材质预算无法量化|本attempt取材board-hoverboard.gb到reference-assets/r4被类型规则拒绝；D loader支持直接unpack仅STATIC|提供允许二进制只读导出的工具或由用户合法解码并上传原字节/头与SHA；不改后缀/目录绕过|
|R4-U02|NEEDS_CONTEXT|环境/列车/props容器内部ID归属和数量、轨道/建筑/植被实际模型数未知|BOM每容器标未知，66代码引用和106道路候选保留|获原GB字节后按原parser只读导出nodes/geometry/scenes/materials/skins/animations，逐ID反查容器；不能按名称猜|
|R4-U03|NEEDS_CONTEXT|所有模型顶点/三角/批次、instance/pool峰值、UV/权重/骨数未知|model-parser/PoolSystem/Level静态复用，不是实例实测|只读解码分geometry/primitive/index；真实同场景记录draw calls/实体/pool峰值|
|R4-U04|NEEDS_CONTEXT|原3D、UI、音乐、字体的商用/衍生/再分发许可未证实|用户明确解析授权，仅支持研究|权利人许可/合同和字体音乐独立license；未闭合不执行商用换皮|
|R4-U05|BLOCKED|FBX→glTF→GB公开Odie链版本、license、CLI、安装与转换结果未验证|包内gltfToGbParser/compressGBObject符号，不见原FBX；没有联网或3D转换执行器|下一研发授权提供公开仓库与许可冻结，执行一个合法模型并原runtime验证|
|R4-U06|BLOCKED|本轮没有Odie/Pixi浏览器样本或原版动态验证|prototype不安装代码阶段Playwright、不执行完整原包；GB提取受限|D3研发阶段在可用隔离浏览器运行原入口及样本；不得把脚本静态结果写为浏览器PASS|
|R4-U07|NEEDS_CONTEXT|除三张样本外图片实际宽高/alpha/通道/压缩格式头未读|所有文件大小/SHA已编目；--2x不等于尺寸|按件合法提取其真实后缀，image header/像素检查；不解压全工程|
|R4-U08|NEEDS_CONTEXT|纹理UV岛对应、接缝、法线/tangent、通道/色彩空间、材质features实际生效未知|两贴图仅头尺寸确认，视觉内容/UV岛未验证；model-map重绑diffuse；gltf材质支持不等于实际使用|授权几何导UV线框与材质ID，原Odie样本确认每通道和服装feature|
|R4-U09|NEEDS_CONTEXT|658 manifest叶子分支未映射，实际必需缺失与不使用变体未区分|manifest-reference-audit分支/pointer；包括png/mp3/低清/misc/禁用角色|HAR与原加载preference/version回调取证；不要批量裁剪或宣称658运行错误|
|R4-U10|NEEDS_CONTEXT|当前实际角色、后台加载集合、旧存档与菜单变体未知|缺省Jake只是settings值；动态id-game/idle/map保持|fresh profile+已有合法测试存档自然切换，记录逐资源网络/cache与selected id|
|R4-U11|NEEDS_CONTEXT|UI frame具体屏owner/anchor/hit area、九宫格覆盖未完全定位|138 frame全契约；部分静态字符串/拼接与默认rectImg|补AST或精确字符串表达式解析，引用链至具体screen；原runtime布局与输入多尺寸验收|
|R4-U12|NEEDS_CONTEXT|全动态/闭包/字符串拼接引用不能由本轮词法候选穷尽|66调用候选中保留DYNAMIC_ARGUMENT和原表达式；完整原文本哈希与可复核输入保留|不裁未知；补合法解析器建立AST引用流，再与运行资源图交叉验证|
|R4-U13|NEEDS_CONTEXT|202 clip是配置切片，GB实际动画数量/关键帧/skin/offset效果未知|/entries/4..14 fps/frames/file/texture证据|原GB动画metadata解析+motion样本；负frame与offset联合验证，不改参数“修正”|
|R4-U14|NEEDS_CONTEXT|音频duration/codec采样/channel/loop/响度与全部trigger绑定未重验|29 OGG实际清单/manifest，本轮不重复R1–R3规则SDK研究|按件取音频头并试听，专用自然触发矩阵；不称已听过|
|R4-U15|NEEDS_CONTEXT|字体许可证、字形覆盖/metrics/替换效果未知|3 WOFF2文件真实清单；R3十一语言260键|取得font license及合法字体，检测各字形和11语言排版，不用AI位图文本代替|
|R4-U16|BLOCKED|首包HTTP字节、RAM/GPU峰值/FPS、2GB目标设备表现未知|resource_budget是文件预算；三图RGBA8公式只是理论|D8同包/同环境HAR/资源驻留/堆/PSS/GPU测量，真实2GB设备独立报告|
|R4-U17|NEEDS_CONTEXT|原ZIP大小/MD5本轮未独立复算|用户值25858646/b33954542af328fcd66a9c2276a99488；archive工具SHA真实匹配|允许只读原归档字节时重新复算，保持与来源字段分开|
|R4-U18|NEEDS_CONTEXT|工作台HTML未浏览器运行，按钮/搜索实际体验未验收|生成静态自包含数据页，不载原runtime；Node内容校验有限|允许浏览器阶段真实file打开/静态server点击验证；本轮不声称页面通过|
|R4-U19|NEEDS_CONTEXT|新3D全面路线依赖人工/委托来源，无3D生成模型|用户说明仅二维AI|合法原几何复用权明确走B，否则采购/委托/人工/程序化C；无需本轮强行选风格|

R1/R2/R3原未知账本不删不覆盖。本轮仅增量：三张贴图头（视觉回传不可复核，未作图案观察）、完整atlas契约、manifest所有路径分支与代码动态候选清单。本轮GB拒绝保持，不把旧限制/旧验证当作此次自动通过。
