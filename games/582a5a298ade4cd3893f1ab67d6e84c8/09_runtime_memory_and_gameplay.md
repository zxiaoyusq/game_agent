# 09｜Subway Surfers Bali：运行内存、资源生命周期与玩法配置

对象：gameId **88788**，与08报告同一授权H5原包。本轮仅静态解析、研究文本提取、验证和分析归档；没有改原包、换皮、重建、生成游戏工程或推进生产阶段。

## 1. 结论与证据等级

1. **玩法核心不只在混淆的index.js。** `dependencies.bundle.js`中有实际 `LevelSystem / RouteBuilder / ControllerSystem / PhysicsSystem / StatsSystem / Character_Character / Player_Player / PoolSystem`。它是PixiJS **5.3.10 + Odie/3D**的Web构建，不是Unity工程或IL2CPP运行时。
2. **资源常驻有多个层级。** URL Promise缓存、成功CPU资源、manifest loaded、BaseTexture缓存、GPU GLTexture、几何/动画库、角色scene实例和实体池不是同一件事。`ResourceManager.unload`仅处理uploaded纹理，不清loaded或低层URL缓存；不能把“卸载纹理”写成“释放整组内存”。
3. **长局保留候选已定位到真实owner。** Level会淘汰旧实体、移出场景并返池；但可见实现每次铺路都`chunks.push`，未见长局按距离移除旧chunk记录，主要在reset遍历所有chunks返还chunkPool。静态Pool无容量/trim；角色`anim.scenes`切换累加、reset未清；PoolSystem销毁信号Map键未见delete。均为需要堆快照验证的候选，**不是已证实的泄漏**。
4. **道路防重复存在本包静态逻辑异常。** 删除picked后的候选集合，被逗号表达式无条件重新赋为完整availableSections；2700距离的记录存在，却不能据此声称抽选已经正确排除重复。sectionsMid的10/20/30在此owner只用作truthy准入，不是已证明的权重。
5. **本轮没有RAM、FPS、首帧、长局峰值或死亡重开曲线。** Playwright实际导入失败，未启动Chromium；GB提取被工具拒绝，未获得真实typed arrays/骨数/模型导出。不把38,223,750文件字节或GB容器预算当作设备内存。

证据标记：**D**=`reference-inputs/js/dependencies.bundle.js`原文；**S**=`evidence/index.static-decoded.txt`静态解混淆派生。D位置为0基UTF-16字符偏移，byte为原文UTF-8前缀字节数；S位置不是原包字节。原JSON使用`reference-inputs/data/`路径和哈希。格式化切片仅加换行，报告引用真实类/方法，不把整切片都归属前一类。

> 旧`index.folded.txt`和本轮`index.safe-folded.txt`有括号损失等语法问题，不执行、不作为最终JSON提取依据。全模块词法解析两次失败（depth -1）；没有成功AST。早期classes/tag切片是候选检索，不是最终owner。

## 2. 输入与可复核边界

参考ZIP：`ref/mcp-inputs/mac-codex/2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2/Subway_Surfers_Bali.zip`。
包根：`www.volcanoh5game.com/Subway_Surfers_Bali/`。

| 项目 | 证据/结果 |
|---|---|
| 原包SHA256 | `2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2`，archive工具核实 |
| 全清单 | 185 entries，解压文件合计 **38,223,750 B**；47份.gb |
| ZIP条目压缩数据合计 | **25,813,122 B**，不含目录头等；不是HTTP transferSize |
| 用户提供ZIP大小/MD5 | 25,858,646 B / `b33954542af328fcd66a9c2276a99488`，未独立复算 |
| index原文SHA256 | `2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35` |
| dependencies原文SHA256 | `4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4` |

完整清单`file_manifest.json/csv`来自本轮archive分页返回的真实元数据；从已保存对话恢复落盘，不声称Node重新读取了全部原包字节。六份选定JSON逐字节提取、解析并校验，见`config_index.json`；GB与js-bak提取类型被拒绝后没有换路径绕过。

承接08但不重复其冷启动全链：默认运行策略已核实为 **progressive-discrete/high**，构造器局部quality low不是最终默认；先selected角色必要资源，再full，随后未await全部available角色idle。worker开关本包默认false；上传纹理选项构造true会被未传init参数覆盖false；不能根据ResourcePlugin的extra参数写“五次自动重试”。

## 3. 文件预算与内存预算分开

`resource_budget.json/csv`为29个静态路径组，bundle目录部分按文件分组，**不是29个真实运行加载事务**。总和由完整185项清单重算。主要组：

| 路径组 | 文件数 | 文件容器B | 其中GB |
|---|---:|---:|---:|
| characters-basic | 9 | 24,456,040 | 9份，共24,456,040 B |
| characters-idle | 36 | 2,636,706 | 9份，共2,340,004 B |
| boards | 32 | 227,696 | 16份，共224,076 B |
| game-basic | 13 | 580,178 | 4份，共528,708 B |
| game-full | 见机器表 | 620,836 | 见机器表 |
| Bali environment-full | 选定模型文件 | 2,217,456 | 容器值 |
| audio-basic | 14 | 168,571 | 不含theme独立文件 |
| theme音频 | 独立文件 | 653,810 | 编码音频 |
| audio-full / audio-idle | 9 / 5 | 66,782 / 59,229 | 编码音频 |

characters-basic约占总文件容器的64%，可作为后续取证重点，但**并非默认启动同时解码九个角色**。allIdle集合按available而非purchased筛选；九个available角色与九组idle输入相符，仍不能推导实际并发峰值。

### 3.1 只能给公式的部分

- UI atlas meta **1751×1748、RGBA8888、138 frames**，理论未压缩单层RGBA为 **12,242,992 B（约11.68 MiB）**。不包含mip、对齐、CPU图像副本、子纹理对象、framebuffer，实际GPU格式/尺寸未测。
- PCM若为Float32：`durationSeconds × sampleRate × channels × 4`。没有本轮真实音频时长/采样率/声道/解码数据，不能把OGG字节乘固定倍率称为PCM内存。
- 骨纹理：`side=ceil(sqrt(4×boneCount))`，`Float32Array(side²×4)`，CPU字节为`16×side²`；骨矩阵视图占`16×boneCount`个float。GPU浮点纹理理论另计同量，不据此填真实骨数。
- 几何CPU：实际attribute typed arrays及index `.byteLength`求和，另计GB对象、场景节点、clip轨道副本。GPU按已上传buffer容量求和；`bufferData`扩容、`bufferSubData`复用并非每帧重建全部buffer。
- 单RGBA backing store：`ceil(cssWidth×resolution) × ceil(cssHeight×resolution) × 4`；深度、双缓冲、离屏目标、抗锯齿额外预算未知。

同SHA的Bali环境/列车纹理、yutani纹理、部分语言/挑战文件重复见`memory_budget_summary.json.duplicates`。相同文件哈希不证明不同URL的Promise、CPU图片或GPU纹理共用对象；ZIP也不会跨entry自动做内容去重。

## 4. 加载、驻留、释放、重开的真实边界

机器版：`resource_lifecycle.json/csv`（13项）。

| 层/owner | 驻留与释放机制 | 重开或风险边界 |
|---|---|---|
| 低层URL loader | `u[url]` Promise、`h[url]`成功对象；catch空，失败条目未见删 | unload不清该层；失败Promise可能后续复用，不能宣称成功重试 |
| Character Loader（S409768） | group Promise去重；成功delete并push loaded；无finally | full后并发all available idle；失败group Promise保留候选 |
| ResourceManager（D644557）、vt（D643303）、unload（D647764） | uploaded才卸载；vt搜BaseTextureCache，每系统tick最多20项`renderer.texture.destroyTexture(base,true)`，完成后uploaded=false | 不清loaded/URL/CPU cache；依赖system ticker完成；不是每tick20MB |
| Pixi TextureGC（D397147） | postrender计数；默认maxIdle3600、check600，条件是`>`；排除framebuffer，处理GLTexture | 单位是render次数非秒；本包App资源调用未见禁GC参数，不能套disableGC=true |
| GB/Scene构造（D634169） | geometryHash引用共享几何；getScene创建节点、Skeleton、Skinned与动画组件；低层Cache `_map`有get/add | disposeGL能力不能证明每局CPU库清空。无真实GB buffers |
| Character_Character（D1135871） | `anim.scenes`按角色idle/game名增添，缺少才add；贴图按outfit切换 | reset关闭道具/发reset，但未见清scenes；多角色切换保留候选 |
| Skeleton/Animation3D（D625630/699094） | 每render逐骨矩阵；lazy骨纹理dirty；分段times/values使用slice/map复制 | 骨数/轨数/clip实例数量未知；不要把scene共享和轨副本混算 |
| Howler（D1042166/1046849） | codec与手势解锁；无播放WebAudio等待30秒suspend；有全局unload/ctx.close能力 | stop和suspend不清PCM；未追到每次死亡/重开全局unload |
| 静态Pool（D603563）/PoolSystem（D1484489） | 按class pop或new；return防重复。PoolSystem reset+排队，postupdate返池；destroy信号延迟200ms | 无容量/trim；信号Map键未见delete。高水位对象保留候选，非泄漏实测 |
| LevelSystem（D1006313） | 实体定期clean、移出数组/场景/返池；chunk每铺一次push | reset全遍历chunks返池；长局旧chunk记录未见淘汰，reset intro分支跳过；reshuffle也未清chunks |
| UI atlas/面板 | 共享atlas和子纹理，菜单隐藏与UI池复用 | UI池≠游戏实体池；隐藏、detach、toggleRenderable≠释放共享纹理 |

### 4.1 Level与池应怎样解释

Level前铺到`stats.distance + visibleMaxDistance`，每轮最多guard16，超出throw。preupdate首次10计数随后20，postupdate20计数；不是已测的固定每333ms。实体淘汰依`!active`或相对z边界，tutorial分支例外。`_removeEntity`将z/body.z置99999、splice、removeChild、pool.return。

reset非intro时physics.cleanup→遍历全部chunks reset/return→清chunks/sequence/queued/nextPosition→removeAllEntities→queue intro。**实体数量可以受视距清理，chunk记录却可能随总铺路量增长**；死亡瞬间不等于已reset，也不等于缓存清空。重开全量返池后，池本身仍可保留高水位实例。

`removeObstacles(t=600)`只移除`removableOnCrash && body.back > stats.z-t`范围对象，用于复活/滑板保护，不是清空全世界。`reshuffle`清物理/实体、重置nextPosition并排两fallback，但可见方法未清旧chunks数组，须结合调用情景测。`safeLanding`铺到目标并加jetpack_landing。

## 5. 规则owner、状态与玩家循环

核心循环：标题/intro → RUNNING自动前进 → 左右换轨、跳、滚、双击滑板 → 收集coins/道具与累计分数/任务 → 碰撞绊倒、滑板保护或死亡 → 结算/复活/重开。它是持续跑酷，没有固定终点通关条件；局内目标是存活、距离和得分，局外目标是任务、奖励与收藏。未实测教程完成/结算UI可达性。

| Owner | 原文D char / byte | 职责 |
|---|---|---|
| ControllerSystem | 991057 / 991492 | 指针、键盘、swipe与双击派发 |
| LevelSystem | 1006313 / 1006748 | chunk排队/铺设、实体加入与回收 |
| PhysicsSystem | 1017143 / 1017578 | 多子步、粗筛、触发、收集与碰撞 |
| RouteBuilder/RouteSystem | 1022510 / 1022945 | 难度集合、section→chunk序列、fallback |
| StatsSystem | 1027930 / 1028365 | distance/time/score/speed/level |
| Lane | 674784 / 674796 | 三轨换道、边墙bump、queuedStep |
| Player_Player | 1106385 / 1106820 | crash/stumble/die与保护判定 |
| Character_Character | 1135871 / 1136306 | hero body/组件/动画scene |
| PoolSystem | 1484489 / 1484934 | 游戏实体池，非leaderboard UI池 |

Game在S class `_0x3c3093`（498167）实例化这些模块；进口上下文约S496423：controller254、level267、physics272、route274、stats275、hero288、pool498。来自真实导入与类实现交叉核对，不声称完整Webpack模块AST。

状态：IDLE=0、RUNNING=1、PAUSED=2、GAMEOVER=3。Game PAUSED不super.update；run/resume重新启用输入；gameover停玩家/guard catch并记奖励，reset有幂等标记和onReset。paid revive代码成本`2 ** paidRevivals`并扣key下限clamp≥0；计数时机/支付入口与存档覆盖需实测，不保证每次成本序列。

### 5.1 输入、运动、失败

- Arrow/WASD、space；透明WHITE Sprite（alpha0）承接pointerdown/move/up。constructor未见绑定pointerCancel，不能因为方法存在就说取消事件完整接线。
- swipe阈值 **>60坐标单位**，先水平再垂直识别；一次识别结束pressing并重置双击。RUNNING派发优先vertical→horizontal→action，每帧清输入；pointerdown双击窗300ms，space同action。
- Lane -1/0/1；两侧越界bump。基础换道`0.2+0.1×(1-speedRatio)`秒，再按剩余距离缩放，最低0.1秒；jetpack乘0.7；远超单轨距离先queue。不能把60输入坐标当60CSS px或三轨宽。
- hero box 4×11×4。跳高20，super30，上升0.41秒，sineOut后归一化gravity下降；Roll duration30为frameTime单位，碰撞高5，不写成各设备固定0.5秒。
- Physics步数clamp(`ceil(game.delta)+physicsExtraSteps+ceil(abs(vz×physicsStepsPerSpeed))`,1,physicsMaxSteps)，子步h=delta/steps；每子步entities粗筛后hitTest，trigger/collect/ghost/ground/ramp分开。更快或更多entities意味着更多可能工作，不证明掉帧。
- 正面/侧面、移动列车、变道高度等分支决定stumble/crash；dizzy时再绊可die，bumpCount20抑制部分重复。滑板开启时die先explode、清局部障碍、关闭滑板（含1ms异步回调），保护一次而非gameover。真死关组件/冻道具；tutorial延迟1秒回checkpoint，否则gameover。

### 5.2 道具时间/距离不能混用

Hoverboard30秒按stats.delta扣，消耗库存；无库存可开购买并pause/resume(3)。Magnet/Multiplier/Sneakers是`10+5×abs(permanentLevel)`秒；Multiplier同时将base与mission倍率乘2，结束除2。Sneakers show取两鞋实体，hide detach/toggleRenderable，不证明销毁共享几何。

Jetpack按距离：普通`1000+200×abs(speed)+600×abs(upgrade)`；headstart`2000+1000×level`，safeLanding可对齐终点。ghost、禁jump/roll、暂停滑板。将这些统一写成“30秒所有道具”会失真。

## 6. 难度、道路与配置索引

Stats distance=-z；rawScore累计`distanceDelta×(multiplier+missionMultiplier)`，展示`floor(0.1×rawScore)`。无config速度覆盖时，time<180由110→220线性，再/60归一化；speedUp另增lerpTime，不能套完整现实米/秒曲线。level=`floor(time/20)`，0 easy、1 normal、2 hard、≥3 expert；Route clamp0..3，集合逐档加入，hard额外开放bonus短/长与pogostick。

Route full未ready使用basic_game；首次tutorial或default_start。section.start全部→mid随机一项→end全部；移动列车树检测`_speed>0`后插fallback；route/chunk配置有调试覆盖。不声称所有配置都默认可达。

**防重复异常的可复核原文**（`closing-owner-focus.txt`第50–55行）：
```
let e=Object.assign({},this.availableSections);
for(const t in this.picked)delete e[t];
Object.keys(e).length||this.addAvailableSections(this.levels[this.level]),
e=Object.assign({},this.availableSections);
const i=a.a.item(e);
```
逗号右侧assignment无条件执行，覆盖前面的删除集合。picked一般写distance+2700，隧道双方共享distance+2025，但本方法最终传item的不是filtered集合。静态异常成立；随机helper其他约束、实际重复频率与外部patch仍未知，不改此代码。

### 6.1 本轮实际提取的数据

从**S而非坏fold文本**解析`JSON.parse`纯字符串参数（只允许字面量、+、括号，不执行JS）：**59份成功，7处非纯参数未解析**。7处登记原位置与错误，不等于七份关卡丢失，也未声称全局JSON调用覆盖率。

| 分类 | 数量 | 导航 |
|---|---:|---|
| boards | 1表、16板 | gameplay_config_index.json item0 |
| 奖励chance表 | 3表、13/17/22项 | items1–3；未确认最终概率消费者 |
| animation clips | 11份 | game/hoverboard/jetpack/pogo/toprun/guard/dog等 |
| consumables / permanent upgrades | 各1表 | S679281 / S679925 |
| characters | 1表、12角色 | S680928；available9，非全部purchased |
| missions | 1表 | S691329；id与params完整保留 |
| route sections | 38份 | gameplay_index.json.sections |
| route start sequences / base manifest | 各1份 | S721903 / S735887 |

外部chunks：basic3根、154 name节点、depth10；full37根、5598 name节点、depth13；idle1根。41个顶层根并不等于41关。遍历组件节点可见RouteChunk49、CoinCurve580、MovingTrainPlaceholder108、TutorialEvent11、CheckpointTrigger7、CharacterCollisionTrigger7；这些是**数据树出现次数**，含嵌套/随机分支，不是同时活动障碍/金币实例数。根名/block/environment与组件导航见`chunk_index.csv`、`gameplay_index.json`。教程包括方向/跳/滚/滑板/完成事件与checkpoint，未冒充已经操作通过。

### 6.2 经济、任务、UI契约

本包静态价格：hoverboard300、mysteryBox500、scoreBooster3000、headstart2000 coins；四种永久升级表每级500/1500/3000/10000/30000/60000 coins。Tricky是**3 coins**，Yutani500；不能用官方移动版常识改为tokens。Jake已购买，available与purchased是不同字段。16板中hoverboard/starboard基础价格0，starboard double-jump90 keys。完整outfit/feature/texture/cost/currency与availability见`economy_and_missions.json`，实际购买扣款/库存一致性未实测。

任务id/params含单局和累计条件（coins、score、jump、roll、powerups等）；awards.json有12组奖项配置，完整阈值以外部JSON为准。数据索引不是Mission owner事件与持久化全链证明。

UI资源契约：atlas保持frame名、矩形、trim/sourceSize/rotated字段和meta尺寸；代码通过Sprite/frame名取图，不能只换整张图片却移动frame。角色换装需要纹理名、材质feature、模型scene与动画clip名称匹配。Bali manifest逻辑.fbx映射GB，是资源转换边界不是浏览器加载FBX的证明；quality/format候选并非全部打进ZIP，非默认缺项不等于默认启动失败。

## 7. 渲染、质量、DPR、帧时间与后台

- Stage原文D1476268：缺省resolution=min(DPR,2)，desktop抗锯齿、高性能powerPreference；Android frag LOW/vert HIGH、iOS双HIGH；Mali400/450透明分支。**App S448563显式传config.resolution和antialias=false**，所以Stage缺省不是最终App必然值。Resize构造maxRenderScale1.5的最终覆盖/尺寸未实测。
- Layer D1499661：opaque按orderBias/state/program/material/base geometry排序，transparent按zdist排序；Scene渲染前flush Pixi batch。D1509982 renderGroup做renderList/ignoreList/culling，逐活动renderable实体调用renderEntity或renderCustom。allowInstancing只是路径能力；未获得实际逐帧draw calls、instance合批条件统计、GPU上传次数或overdraw。
- Stage `(!ios || delta>.8)`才render，useHalfFPS隔tick绘制；不能直接当逻辑也降为30fps。Time D1034302：fps60、performance.now delta截断max50ms，再归一化frameTime；Game有smoothDelta平滑。**代码中的fps=60与50ms clamp不是性能测量**，长后台间隔也不等于补跑全部流逝时间。
- 后台语义有反常：VisibilityPlugin hidden发false、show发true；S Game可见性handler是arg为true且RUNNING时pause，另有onBlur暂停、onFocus只清blurred。不能脑补“隐藏自动暂停、回来自动恢复”。须用本包浏览器事件实测而非上游Poki惯例。
- Howler idle 30秒suspend是音频上下文省电，不释放PCM；音频ready注册也不保证解码结束/用户手势解锁成功。

## 8. 运行验收缺口与建议取证序列（未执行）

| 情景 | 本轮可证明 | 仍须真实证据 |
|---|---|---|
| 启动→标题→首跑 | 08加载链与本轮owner/预算 | HAR、真实解码/GPU上传、首帧、手势音频、峰值 |
| full完成→多角色idle | 59数据及group Promise路径 | 并发时序、CPU峰值、哪个scene被实例化 |
| 连跑3/10/30分钟 | chunks push、实体淘汰、池返还路径 | chunks/entities/pool长度、堆快照、draw calls、帧时间P50/P95/P99 |
| 死亡/滑板保护/付费复活 | 真实Player/Level/Game分支 | 真实输入、扣币key/计数、异步回调、清理范围 |
| 重开10/50次 | reset与全量chunk返池 | 基线/峰值/稳定高水位、Map键和scene增长、GC后引用链 |
| 菜单角色/outfit切换 | 数据feature与scenes缓存路径 | 首次/重复切换内存、动画贴图呈现、资源复用 |
| 后台30秒/5分钟→恢复 | delta clamp、visibility反常、Howler能力 | 事件顺序、首帧delta、暂停按钮、音频恢复、context lost |

条件具备后采集原始时间线和堆/GL指标，分别报告JS heap、浏览器进程RAM、GPU估计、编码文件和网络，不做单一混合“内存”。本轮未安装浏览器测试依赖、未采集设备/宿主/HAR，建议不构成用户确认或已执行结果。

## 9. 差异、交付与真实验证

相对08新增：全185项文件预算；13层生命周期；D真实玩法owner；长局chunk记录/池/角色缓存候选；Route过滤覆盖异常；59内嵌配置+六份外部JSON；三轨/碰撞/道具规则与经济/任务导航；DPR/GC/音频/后台边界。纠正早期scene-pool实际是leaderboard UI池、stats切片是boost UI、level切片是Chunk mount、hero切片是暂停面板，统一以本报告真实owner为准。

独立文件：`README_RUNTIME_ANALYSIS.md`、`09_unknowns-ledger.md`、`09_changes_and_checks.md`、`resource_lifecycle.json/csv`、`resource_budget.json/csv`、`file_manifest.json/csv`、`memory_budget_summary.json`、`config_index.json`、`gameplay_config_index.json/csv`、`gameplay_index.json`、`chunk_index.csv`、`economy_and_missions.json`、`code_symbols.json`。本轮验证详见`evidence/runtime-memory/analysis-validation.json`；归档SHA/CRC/回读清单见`release-verification.json`。

本attempt实际执行`node scripts/validate-runtime-analysis.mjs`：首次因验证器错用经济JSON层级失败（TypeError），修正验证器后重新完整运行exit0，**13项静态检查PASS、3个子脚本exit0、102项分析ZIP全部inflate/CRC32/SHA256及central/EOCD回读PASS**。旧六文件基线逐项未变。最终ZIP字节数与SHA256见外部`evidence/runtime-memory/release-verification.json`，不在包内自包含哈希。无JavaScript参考代码执行、无游戏构建。`npm run build / npm test / npm run check`为代码/测试阶段契约，**本轮纯原包分析不适用且未执行**，不创建静态模板伪装运行通过。解析器/GB/浏览器失败均登记；静态交付核验PASS不意味着运行/真机PASS。

旧08报告、旧未知账本、旧README、依赖表和旧cold_start ZIP保留，独立基线哈希验证未变；workflow仅追加本轮记录。本轮ZIP为**分析资料下载包，非试玩/发布包**，不含全部原游戏素材，不需声称小于10MB游戏发布验收。
