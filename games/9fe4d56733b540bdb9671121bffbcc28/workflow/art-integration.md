# v169 美术候选接入与回滚

本页仅记录计划及已实查的绑定。`game/` 尚未改动。基线是上传件 SHA-256 `efa998f9cff158d82eb79349ec251926e07087b947de483a8e98c42e3a5bd06b`，不是本地产物清单中的历史 ZIP。

## 五槽绑定（配置 `game/2277227.json` 原始 `gameManager.crops`）

| crop_index | 原名 → 新名 | 原 model ID | 原 icon ID | cargo render ID | stubble render ID | crop_price / 配置 duration | GPT 图标供体原图的左上 `[x,y,w,h]` |
|---|---|---:|---:|---:|---:|---|---|
| 1 | Rice → Sorghum | 239846418 | 239846410 | 240319432 | 240319442 | 10 / 0 | [0,0,512,512] |
| 4 | Maize → Cowpea | 239846417 | 239846362 | 240319435 | 240319445 | 40 / 0 | [512,0,512,512] |
| 5 | Brinjal → Ginger | 239846440 | 239846407 | 240319436 | 240319446 | 50 / 0 | [1024,0,512,512] |
| 8 | Pumpkin → Okra | 239846420 | 239846366 | 240319439 | 240319449 | 80 / 0 | [0,512,512,512] |
| 10 | Sunflower → Cassava | 239846422 | 239846400 | 240319441 | 240319451 | 100 / 0 | [512,512,512,512] |

`duration` 是场景配置字段，不是实际计时结论。实际经济、解锁、产量、稀有度、成长逻辑、输入、车斗上限和所有存档字段不得改动。11 槽不重排，0 甘蔗和另外五个非本轮替换槽保持不变。

| 用途 | 现有位置 | 候选 / 接入方式 | 回滚与验收 |
|---|---|---|---|
| 成株 / 幼株 | 静态模板和 live `gm.crops[i].model`；`harvest_models_fbx.glb`；`Harvest.spawnCrop` 的实例化链。先枚举模板中所有 `plantModel`、另查成长模型路径。 | `crop-mesh-donors.mjs` 的 `mature`、`young`；先读原网格 bounds、原点和高度，再转换为共享 PlayCanvas Mesh 或同索引 GLB 替换。原渲染资源 ID、实例缓冲和原变换保持。重要：如果幼株通过缩放/隐藏同一成熟网格实现，先确认分离渲染阶段，不改其成长规则。 | 恢复旧 mesh/绑定；同种从播种到可切，各视口对比轮廓及地面锚点。保持材质 239846380 顶点色和非目标绘制。 |
| 货斗 | `harvest-crop-cargo.js::readMeshes` 与 `crop-transport.glb`。渲染 ID 为 `240319431+i`；要求 positions / normals / colors RGBA / indexed primitive。 | 候选 `cargo`；建议同资源索引或保持可查询绑定，原 7,600 三角面上限不变，池化重建逻辑不变。禁止生成单物件绘制调用。 | 恢复原 cargo 绑定。原生实玩 half/full、混仓、堆高、穿帮、卸货后清空与售卖价格。 |
| 残茬 / 切屑 | `harvest-cane-stubble.js` 非甘蔗 stubble ID 为 `240319441+i`；`harvest-cuttings.js` 读取货物顶点色但切屑使用共享两三角折片。 | 候选 `stubble` 并沿用实例矩阵与已采收标志；切屑只在原固定池、触发频率及顶点预算内调整色板与轮廓策略，不以改色冒充残渣换种。 | 恢复原 mesh 及切屑形状/调色；核对原切割触发与原消失时间。 |
| 图标 / 徽章 / 角标 | `config.json` sprite 的 `textureAtlasAsset / frameKeys`；旧 atlas 文件 `game/files/assets/240319452/1/harvest-crop-icons-v55.png`。`harvest-crop-bind.js` 按活动 ID 给原生条目刷 `crop.icon`，`harvest-ui-skin.js` 对甘蔗有专用路径，另追查所有存在的图鉴/货量入口。 | `crop-icons-chroma.png`，五个 128×128 供体仅便于检查。跑 `rebuild-art.py` 直接从母图去色键，再按实际 `frameKeys`、rect 装入，不用已缩小的供体做抠图。若原 atlas 断言失败先查实际引用，不能按截图顺序猜。审查边缘和原有 padding；保护所有非目标像素、rect、pivot、trim、过滤参数，更新 `file.hash` / `size` 按原约定。不要修改 240319480 原生面板 atlas。 | 恢复 v169 的 atlas 文件和对应 config 元数据。验收商店、播种、成长、HUD、实际存在的其它入口都解析同一 `crop_index`，看实用尺寸的白边/洋红/邻帧串色。 |
| 六语 | `harvest-l10n-strings.js` / `harvest-l10n.js`，保持 crop-bind 先于 l10n。 | 配套 `crop-locales-candidate.json` 供审核，语言字形与转译需验；沿用英文回退、RTL 和语言优先级。旧文字可保留兼容键，五个新路径不得显示旧作物。 | 恢复原 crop_name 和字典 diff，不动用户语言或旧档。 |
| 可种田面 | `harvest-field-surface.js::applyFieldSurface` 克隆 239846381，按 `plot` 祖先+平面尺寸筛现有田面；`back_low` / 共享源材质和 `dirt.jpg` 保留。 | 优先从 256 预选，审查周期化后再定版；沿用一张纹理 + 一个克隆、REPEAT+ mipmaps、原 UV 和约定 tiling；实际核对行向、远近混叠和过渡，禁止额外平面、每田不同材质或新增 pass。加载失败保留旧生成 Canvas；候选贴图最终落到 `game/` 内，并纳入构建/离线清单。一份运行尺寸即可。 | 恢复旧田面模块绑定和 WebP 列表；Road、碰撞、触发、实例数与存档均不变。 |

回滚按 v169 导入版本恢复变动文件，不加载新绑定和资源，不迁移/清空存档。预期代码验收快照：旧档 11 槽 + 所有原经济字段差分，确认五槽自然路径；对 A 和 B 固定同一田块、视口、镜头姿态、状态、光照，拍空田、播种/幼株、成熟、收割、道路边界。桌面以及 390×844、560×250；不是在效果图上画 UI。历史原版只有静帧，标历史参考。对其它低频组件的当前对照见 art.md。
