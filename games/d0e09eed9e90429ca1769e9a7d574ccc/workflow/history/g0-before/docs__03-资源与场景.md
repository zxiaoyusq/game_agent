# 03 — 资源与场景

## 1. 资产类型分布（config.json + list_reference_archive 综合）

| 类型 | 数量 | 说明 |
|---|---|---|
| script | 36 | 全部指向 `__game-scripts.js` |
| template | ≥12 | 关卡模板 8 + 单体模板（eolic_tower、tree_01、cutter_segment×4 等） |
| render | ≥30 | GLB 容器内的 renderIndex 引用 |
| material | ≥2 | mat_vertexcolor（239846380）、mat_dirt（239846381） |
| sprite | ≥35 | 均指向 atlas.png 图集帧 |
| texture atlas | 1 | 239846315 → atlas.png |
| font | 1 | 239846389 → LilitaOne-Regular.png（位图字体） |
| container (GLB) | 1 | 239846439 → harvest_models_fbx.glb |
| audio | 6 | 见 §3 |
| wasm | 1 | 239846349 → ammo.wasm.wasm |
| scene | 1 | 2277227.json |
| skybox/texture | 1 | 239846398 → skybox.png（94 B 极小纹理） |
| texture (jpg) | 1 | 239846396 → dirt.jpg |

注：config.json 总长 223,235 字符，本次读取约前 100 KB + 后段，部分 ID < 239846310 的资产定义未完整枚举（见 UNKNOWNS.md U-01）。

## 2. 实体文件清单（ZIP 30 条目）

见 `evidence/zip_entries.csv`（完整表）。核心文件：

| 文件路径（相对包根） | 大小(B) | SHA-256 前16字符 |
|---|---|---|
| `index.html` | 5,630 | `8e5a5f1ff781262` |
| `readme.md` | 416 | `97fbd5240cb3677` |
| `game/index.html` | 665 | `ea2d2e188a78e2d` |
| `game/index.js` | 986 | `3d00b2a2dedf637` |
| `game/playcanvas-stable.min.js` | 1,766,329 | `7ad502873aa814f` |
| `game/core.js` | 360,564 | `a55f9a9dae958e0` |
| `game/__settings__.js` | 1,108 | `fa6423304d6ef64` |
| `game/__modules__.js` | 1,733 | `e5646af826aa774` |
| `game/__start__.js` | 12,272 | `92f28e46fe6fb9e` |
| `game/__loading__.js` | 7,345 | `1cf4f05c738b361` |
| `game/__game-scripts.js` | 74,084 | `6ef8a80f1eba686` |
| `game/sdk.js` | 7,958 | `cb88c69b2134a87` |
| `game/styles.css` | 736 | `14621356b978e60` |
| `game/config.json` | 223,236 | `522adf48657586e` |
| `game/2277227.json` | 256,854 | `dedd89d92ab5651` |
| `game/aax2/apstag.js` | **0** | `e3b0c44298fc1c1` |
| `game/prebid/prebid_1750427869.js` | **0** | `e3b0c44298fc1c1` |
| `files/assets/239846315/1/atlas.png` | 33,484 | `fb11f47e51a74a2` |
| `files/assets/239846319/1/engine_loop.mp3` | 28,104 | `f6a563fea9a472b` |
| `files/assets/239846349/1/ammo.wasm.wasm` | 441,312 | `75d9f5516e4e545` |
| `files/assets/239846359/1/cash_register.mp3` | 11,256 | `c3c076f172fae23` |
| `files/assets/239846360/1/ambient_sound.mp3` | 62,117 | `4fee0165dded4cb` |
| `files/assets/239846365/1/bell.mp3` | 9,344 | `6928f954760cd1e` |
| `files/assets/239846389/1/LilitaOne-Regular.png` | 23,348 | `25dcaa4c0ff9f04` |
| `files/assets/239846396/1/dirt.jpg` | 5,910 | `963cf590776a6b6` |
| `files/assets/239846397/1/ammo.wasm.js` | 257,380 | `da55f36ea762ecf` |
| `files/assets/239846398/1/skybox.png` | 94 | `01184c5002278e7` |
| `files/assets/239846403/1/pop.mp3` | 4,510 | `98dd6d23172a109` |
| `files/assets/239846405/1/cutting_loop.mp3` | 45,637 | `4f75ed8d193f0b6` |
| `files/assets/239846439/1/harvest_models_fbx.glb` | 1,617,032 | `5ebec9d803292ba` |

## 3. 音频资产

| 资产 ID | 文件名 | 大小(B) | Sound slot name | loop | autoPlay | 初始 volume |
|---|---|---|---|---|---|---|
| 239846319 | engine_loop.mp3 | 28,104 | `engine_loop` | ✓ | ✓ | 0.2 |
| 239846359 | cash_register.mp3 | 11,256 | `register` | ✗ | ✗ | 1.0 |
| 239846360 | ambient_sound.mp3 | 62,117 | `ambient_loop` | ✓ | ✓ | 0.3 |
| 239846365 | bell.mp3 | 9,344 | `bell` | ✗ | ✗ | 1.0 |
| 239846403 | pop.mp3 | 4,510 | `pop` | ✗ | ✗（overlap=true）| 0.2 |
| 239846405 | cutting_loop.mp3 | 45,637 | `cutting_loop` | ✓ | ✓ | **0**（静音启动） |

`cutting_loop` 音量为 0 是刻意设计：割刀抬起时关音量，放下收割时才开（由 `Cutter` 或 `CarMovement` 控制，具体调用未在已读文本中找到）——见 UNKNOWNS.md U-06。

所有 Sound slot 挂在 `Root` 实体的 `sound` component 上，统一由 `SoundManager` 管理。

## 4. GLB 模型资产（harvest_models_fbx.glb）

原文件大小 1,617,032 B（1.54 MB），包内压缩为 497,558 B。GLB 由原始 FBX 转换而来（文件名暗示）。

从 `config.json` 的 render 资产定义枚举到的 `renderIndex`（container = 239846439）：

| renderIndex | 资产 ID | 资产名称 |
|---|---|---|
| 16 | 239846312 | cutter_segment（皮肤1） |
| 18 | 239846329 | cutter_segment3（皮肤3） |
| 19 | 239846330 | cutter_segment4（皮肤4） |
| 21 | 239846375 | cutter_side2（皮肤2） |
| 22 | 239846328 | cutter_side3（皮肤3） |
| 23 | 239846323 | cutter_side4（皮肤4） |
| 26 | — | garage（谷仓模型） |
| 29 | — | harvester3（拖拉机主体）|
| — | 239846411 | helice（风车叶片） |
| — | 239846413 | eolic_tower（风力发电塔杆） |
| — | 239846442 | tree_01（树木） |
| — | 239846444 | dirt（土地地面网格） |

注：GLB 内部网格数量和骨骼未做深度分析（无 3D 工具）。renderIndex 完整列表未穷举，以上为 config.json 中出现的部分。

## 5. UI 图集帧（atlas.png，ID 239846315）

图集 33,484 B，从 config.json sprite 资产枚举的帧：

| frameKey | Sprite 资产名 | 用途 |
|---|---|---|
| 1 | arrow | 导航箭头 |
| 2 | accelerator | 油门按钮 |
| 3 | brake | 刹车按钮 |
| 4 | icon_wheat | 小麦图标 |
| 5 | square | 通用方块（9-patch） |
| 6 | icon_music_off | 静音图标 |
| 7 | icon_music_on | 有声图标 |
| 8 | icon_money | 金钱图标 |
| 9 | circle | 通用圆形 |
| 10 | icon_full | 全屏图标 |
| 11 | icon_camera | 切换摄像机图标 |
| 13 | upgrade_01 | 升级速度图标 |
| 14 | upgrade_02 | 升级扩展图标 |
| 15 | upgrade_03 | 升级容量图标 |
| 16 | 9patch_yellow | 黄色九宫格按钮背景 |
| 28 | skin_2 | 皮肤2图标 |
| 29 | skin_3 | 皮肤3图标 |
| 30 | skin_1 | 皮肤1图标 |
| 31 | skin_4 | 皮肤4图标 |
| 32 | icon_delete | 重置/删除图标 |
| 33 | icon_alert | 警告图标 |

config.json 还有 icon_beet（35帧内）、icon_cauliflower、icon_corn、icon_daisy、icon_eggplant、icon_lavander、icon_lettuce、icon_pumpkin、icon_soy、icon_sunflower 等作物图标帧（asset ID 239846361/362/366/400/401/406~410等），共约 37 帧。

## 6. 材质（Materials）

| ID | 名称 | 特点 |
|---|---|---|
| 239846380 | mat_vertexcolor | `diffuseVertexColor: true`，`diffuseTint: true`；场景全部植被/建筑/机械均用此单一材质，颜色通过顶点色区分 |
| 239846381 | mat_dirt | 大地面贴图材质，tiling [200,200]（高度重复），`blendType: 3`（ALPHA BLEND），`diffuseVertexColor: true` |

单材质（vertex color）架构是本游戏包体轻量的核心原因——所有 3D 物体共享一个 DrawCall batch（`batchGroupId: 100000`），移动端极友好。

## 7. 场景结构（2277227.json）

场景名：`Harvest`，分支 ID `20f0657b-204a-464e-9c1a-bad69f0c42ad`。

场景设置：
- 物理重力：[0, -9.8, 0]
- 雾：linear，start=300，end=600，颜色为天空蓝 `#9DC7EC`
- 全局环境光：`[0.875, 0.875, 0.875]`（高亮环境，整体偏亮）
- 渲染管线：非 HDR（gamma=1，tonemapping=0）
- 阴影：**关闭**（`lightingShadowsEnabled: false`）
- 聚类光照：启用（`clusteredLightingEnabled: true`）

根实体 `Root`（`b47d21a5`）挂载脚本 component：`adsManager`、`gameManager`、`controls`、`soundManager`，所有子实体均为其直接子节点。

根实体一级子树：

| 实体名 | 说明 |
|---|---|
| `Light` | 方向光，position [2,2,-2]，rotation [45°,57.75°,0°]，不投阴影 |
| `Camera` | 主摄像机，FOV 90，挂 `cameraMovement` + `fovAspectRatio` |
| `car` | 拖拉机：挂 `carMovement` + `trunk`，dynamic rigidbody |
| `2D Screen` | 屏幕空间 UI 容器（1280×720 reference） |
| `Hud` | 移动端方向按钮（4 方向键） |
| `wall` ×4 | 四面静态碰撞墙，各在 ±100 坐标 |
| `Fade` 实体 | 全屏淡入淡出遮罩 |
| `BarCont` 实体 | 收割进度条容器 |
| 升级区 / 谷仓 / 商店区 | 各含 UpgradeArea / Barn / BuySeedArea trigger |
| `Arrow` 实体 | 导航箭头（3D 世界空间） |
| `CompleteMessage` | 关卡完成 UI |
| `PlantScreen` / `ShopScreen` / `GrowScreen` / `UpgradeScreen` | UI 面板 |
| `current_level` 占位 | null（由 `spawnLevel` 动态实例化） |

`car` 子树：
- `body`（皮肤1 车体）+ `body_skin2/3/4`
- `cutter`（割刀，含 `Cutter` 脚本 + compound collision）
- `camera_point`（摄像机跟随点，position [0, 8, -5.5]）
- `camera_focus`（摄像机看向点，position [0, 3.2, 2.2]）
- `pile`（车厢货物堆积可视实体）
- `Trunk UI bar` ×11（每种作物一条颜色柱）
- 车轮 ×2（`wheel_left`、`wheel_right`，只做旋转动画）

## 8. 关卡地块布局（来自 config.json level_05~level_08 实例）

| 关卡 | 资产 ID | 地块/作物 | 配置 |
|---|---|---|---|
| level_07 | 239846382 | cauliflower + beet | 各 65×65 scale，2 块 |
| level_08 | 239846378 | daisy + pumpkin + soy + corn | 各 145×32 scale，4 条带 |

地块实体结构：`<level_NNN>` 根 → 多个 `harvest_<cropname>` 子实体（挂 `harvest` 脚本）+ `dirt`（地面网格）+ `eolic_tower` 实例（装饰）+ `tree_01` 实例（装饰）。

`harvest` 实体的 `scale` 直接定义地块物理尺寸，`Harvest.init()` 据此计算 `numCellsX × numCellsZ` 格子数（`density=1.25` 控制 GPU instance 密度）。

关卡 1~4（asset ID 239846430~239846433）和关卡 5~6（239846310、239846320）的完整地块布局在 config.json 读取范围之外，未完整枚举（见 UNKNOWNS.md U-01）。
