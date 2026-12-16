# 《Monster Duo》1.37.02 · 美术阶段交接

**状态：草原主题素材与帧映射已制作并核对文件；尚未接入独立 H5。** 当前根入口仍为占位页，未用它或原宿主运行包冒充试玩。`art-manifest.json` 的 `gameplay` 标记指这些图片的局内使用位置和用途，不代表已经出现在运行画面中。

## 来源与边界

- **原运行包**：SHA-256 `460e021fbb2a3e8252fb30bbc7acc77367a381f42700ebc31f3b5fb66c9f46d3`；依赖原宿主，本阶段未启动、未改限制、未访问原站或依赖扩展，未发布。
- **已恢复部分**：同版 `editable-project.zip`，SHA-256 `2d0e97e5f522480152221e3f9378aacd50e50c40b154a8427f97946d5bdcb7ec`。`defold/game.project` 标明 Defold、PotatoJam、设计分辨率 1440×1080。已读取 Defold 源 PNG/索引及 GUI、图集、素材选择 Lua、粒子和 Spine 引用，抽核了原背景、棋盘、牌面、冰、道具、连线等原 PNG。恢复树不等于已证实可重建的完整 Defold 工程；`static-web` 不代表已支持独立运行，`standalone_verified` 仍为 `false`。
- **本阶段适配产物**：`public/assets/savanna/` 新增 8 张图片及 `skin-map.json`。背景由 HiModels 返回的 `gpt-image-2` 生成，未发送原图；7 张 SVG 为手工绘制，不嵌原图。所有具体路径、用途、来源与实测 SHA-256 见 `art-manifest.json`。原图、图集、动画、玩法、关卡、`game-data/{lua,art,source}.json` 和原宿主入口未写回或替换。未生成 H5 构建、发行 ZIP 或新的试玩截图。
- **冻结技能**：已读 `existing-game-iteration/SKILL.md`、`game-reverse-engineering/modules/skinning-pipeline/SKILL.md`、`ai-art-automation/SKILL.md` 与同包 `references/ui-runtime-delivery.md`。采用基线比对、帧 ID 兼容、可撤销绑定及运行时验收分离；Cocos/Unity 原路径替换工具不用于本 Defold 恢复树，未使用 GameArtAgent CLI。

## 局内画面与帧绑定

主题 **Savanna Pair Trail**：金色草原和金合欢作背景，陶土托盘承托象牙色牌底；动物靠轮廓、条纹/斑纹、明度及收藏形状徽区分；深橄榄与赭金用于 HUD 和手账式界面。保留可恢复的原语言；新主题名和署名由 H5 显示，保留“原作《Monster Duo》— PotatoJam”。

| 原场景或状态 | 新图 / 帧位置 | 接入约束 |
| --- | --- | --- |
| `bkg.gui` 的 `wood_*` 共用重复 `bkg/back_part` | `grassland.webp` 1536×1024，整张 `cover` | 仅接到局内背景层，不能把同一张地平线逐片平铺，也不能替换弹窗同名纹理。 |
| `bkg.gui` 的 `field`、`bkg/play_board_cell`、棋盘裂纹 | `board.svg` 1200×800；`terrain.svg` 0、9、10 | `field` 原中心 (787,520)、尺寸 1325×965，沿用四边目标 90；主题源切边 LTRB `[64,52,64,74]`。`view/sizes.lua` 的左上格中心 (210,908)、步距 105×112 保持不变，屏幕坐标按 Defold Y 向上转换。不能以新图重算碰撞区。 |
| `game_obj.go`、`config.lua`、`view/tiles.lua`：未升级牌、升级前后牌、教程图 | `eggs.svg` 0–29；`fauna.svg` 0–39 | `egg_01` 起按编号递增；`start_egg_01`/教程 `00_monster_01` 起为 0，`01/02/03_monster_01` 起为 10/20/30。先用 Lua `(col,num,lvl)` 及原回退求帧，再映射；保留升级动画的新旧帧和原缩放。 |
| 牌底、正式挡格、冰、问号、炸弹及计数、选中、风／传送带 | `terrain.svg` 1–8、11 | 保留底牌、遮盖、计数和选中各层；问号遮住底牌与徽记；教学挡格按原规则透明。风/传送带按原方向码绑定，主题零度朝右，方位见映射。 |
| 分数/时间条、道具、暂停、设置、胜负、领奖、地图和收藏 | `interface.svg` 0–44；`guiAliases`、`guiStates` | 复用原状态和显示数据；可用/禁用、星空/实、锁定/完成、音频开/关用指定帧区分。图标存在不代表平台道具可用，不给宿主专属奖励。 |
| 地图静态地标、局内近中远层饰物 | `flora.svg` 0–2：金合欢、芦草、枯草沿 | 保留树干锚点和原树心动效层；饰物不遮住牌或接管输入。 |
| `view/lines.lua` 路径；三档匹配、冰与问号碎裂 | `terrain.svg` 12–17；`dust.svg` | 水平线帧按真实线段旋转，保持屏幕线宽，拐点居中；`match_1fx/2fx/3fx` 的 burst 接 `dust.svg`，flakes 用主题 `part_shine_blob`，第三档另用 `part_star`；冰和问号用 `part_ice` / `part_wood`。不全局改 `collections/blur`。 |

### 实现契约与本轮取舍（均为自主决策）

1. 新图放独立主题目录，按原 atlas/frame 和状态绑定，保留原纹理、原图集、粒子、Spine 附件/材质及启动链。局内重复木板改为单张背景 `cover`；不影响其它 `back_part` 引用。未映射、加载失败或主动关闭主题时回到对应恢复原图，不串用其它状态帧。回滚只需解除主题绑定、恢复原背景层，不涉及存档或 Lua 数据。代码阶段需实际接通该回退。
2. `level_creator.lua:93–139` 会混用收藏；收藏 0、2 共用十个零级 `egg_*`。只在可见蛋牌按 Lua 的 `col=0/2` 叠 `interface` 43/44 格的圆形日徽／菱形水纹徽，位置见 `sharedEggOverlay`。不按图案、颜色或徽记判配对，不更改牌池。`00_monster_*` 是教程/GUI 图示，不构成新增收藏。
3. 运行器按 `skin-map.json` 的 `sheets` 与 `indices` 解析，零起始索引用 `x=(i%columns)×cellWidth`、`y=floor(i/columns)×cellHeight`；SVG 作为独立图片加载，按源像素切格。建议预切独立位图缓存或隔离采样，避免缩小时带入邻格；保留透明通道。棋盘切片与背景剪裁不能改变原规则坐标，移动端命中区按真实棋盘变换计算。
4. 粒子、引导手势、宝箱、开局按钮、树心/枝条原定义不改；已定位原播放链，指引 `finger.spinejson` 为带 mesh 的 Spine 4.1.23。代码阶段需确认本地兼容运行、原时序、事件、层次、完成回调和输入锁；不得把静态图替代算作动画通过。`DRAW_LINE` 到 `END_MOVE` 的顺序和 Lua 响应表快照需求见原型报告。

## 核验与遗留

- **已核验（文件/静态）**：`inspect_assets` 对 9 个新文件读取字节数和实际 SHA-256；差异核对确认导入 baseline 1,117 文件未变，原文件无修改或删除。草原 WebP 已通过图片读取工具查看等比预览：地平线和主要空地在中央，金合欢及芦草在边侧，符合为棋盘留出低细节中央区域的用途。对 1440×1080 设计框居中 `cover` 时，源宽 1536 裁至 1365.33（左右各约 85.33 源像素），不裁纵向；手机竖屏裁剪效果不能由此推断。
- **已做源码检查**：回读 7 个 SVG 和映射，核对源尺寸、内置 `#id` 引用、格距和索引容量（地形 18/18、动物 40/40、蛋 30/30、界面 45/48、植被 3/3），浏览有代表性的透明定义：图集无整张不透明底，冰与尘光有分段透明度；连线有意横向达格边。`xmlns` 为 SVG 命名空间，不是外部资产请求。此处为源码人工核查，不是自动 XML/JSON 解析、浏览器解码或像素测试。
- **未验证（运行/视觉）**：当前工具未提供实际运行命令或浏览器回放；未测 SVG 内部 `use`/CSS 变量在目标浏览器的解码、透明边和切格串色，未测背景实际裁剪、手机牌面可读性/HUD，未验主题是否被运行时消费、粒子和 Spine 动画播放、独立启动或试玩。后两阶段需先接到实际 Lua 运行桥，再在桌面与手机走教学至正式首关清盘领奖、刷新验档，留真实局内和动效中间帧证据。专项条件和离线校验要求见 `prototype.md`。
