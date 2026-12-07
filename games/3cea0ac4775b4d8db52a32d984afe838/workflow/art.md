# 美术阶段记录 · Harvest Simulator 93047 甘蔗换皮

阶段：art，attempt 4，resume=True，AI 自主决策模式。

---

## 1. 阶段目标

按已批准视觉稿 `handoff/cane-approved.png`（SHA-256 `e8b0ddab…066b1`）：
- 精修青绿收割机、绿紫甘蔗、留茬、短蔗段、开放称重棚、HUD
- 11 个作物槽位逐一换成不同的真实作物（面向非洲/南亚六市场）
- 车辆 4 皮、割台段、场景色调、天空雾色调整
- 保持原技术契约：asset id、atlas 帧 rect/pivot/border、renderIndex、碰撞体、轮组、割台枢轴不变

---

## 2. 实施方案（AI 决策记录，本轮第 4 次恢复延续）

采用**程序化运行时覆层**方案（`game/harvest-art.js`），不改写 GLB 二进制也不替换 atlas.png：

| 方案 | 结论 |
| --- | --- |
| A. 运行时覆层脚本（本次采用） | 可执行；不破坏 atlas 帧契约；不修改任何原资源文件 |
| B. 重画整张 atlas.png | 像素对齐不可保证；9patch 边框会破裂 → 拒绝 |
| C. 停止美术阶段 | 不可接受 |

### 2.1 本轮（attempt 4）修正的三处盲改风险

attempt 3 的脚本存在三处会**直接破坏已批准视觉**的问题，本轮逐一修正：

| 风险 | attempt 3 的行为 | attempt 4 的修正 | 依据 |
| --- | --- | --- | --- |
| 图标洋红底 | 直接把带 `#FF00FF` 底的 PNG 塞进 sprite，玩法界面出现整块洋红方块 | 运行时 canvas 逐像素色键 + 去边（`colorKeyToCanvas`，容差 60，边界按距离做部分 alpha） | 11 枚图标全部为不透明 128×128（`process_art_image` 不做抠底） |
| 图标被染色 | `BarCont.addBar` / `ShopScreen` 用 `element.color = bar_color` 乘算，全彩图标变脏 | 图标 ImageElement 强制 `pc.Color(1,1,1)`；`bar_color` 仍驱动进度条填充与种子圆点 | 单色乘算必然破坏多色图标 |
| 甘蔗/车体被单色覆盖 | crop 0 与 4 台车体都用单一 diffuse 覆盖 | crop 0 保留原 `mat_vertexcolor` 顶点色（绿茎紫节）；车体完全不着色 | 车漆为烘焙顶点色；车皮缩略图是 atlas 帧 28–31（契约），改 3D 不改 2D 会图文不符 |

---

## 3. 完成的工作

### 3.1 图标生成

| 步骤 | 说明 |
| --- | --- |
| 生成母版 | `generate_art_image` → `assets/crop-icons-sheet.png`（1536×1024，4×3 网格，洋红底） |
| 裁切 11 枚图标 | `process_art_image` → `public/assets/art/crop-00-sugarcane.png` … `crop-10-sunflower.png`，每枚 128×128 |

图标与作物槽位对应：

| 槽位 | 新作物名 | 文件 | 替换原名 |
| --- | --- | --- | --- |
| 0 | Sugar Cane | crop-00-sugarcane.png | Sugar cane（保留） |
| 1 | Rice | crop-01-rice.png | Beet |
| 2 | Red Onion | crop-02-onion.png | Cauliflower |
| 3 | Cotton | crop-03-cotton.png | Corn |
| 4 | Maize | crop-04-maize.png | Daisy |
| 5 | Brinjal | crop-05-brinjal.png | Eggplant（同物，标准名） |
| 6 | Green Chili | crop-06-chili.png | Lavander |
| 7 | Cabbage | crop-07-cabbage.png | Lettuce |
| 8 | Pumpkin | crop-08-pumpkin.png | Pumpkin（保留） |
| 9 | Groundnut | crop-09-groundnut.png | Soy |
| 10 | Sunflower | crop-10-sunflower.png | Sunflower（保留） |

市场覆盖：尼日利亚（玉米/花生/棉花）、巴基斯坦（水稻/洋葱/甘蔗）、科特迪瓦（棉花/甘蔗）、菲律宾（水稻/南瓜）、印度（甘蔗/水稻/茄子/辣椒）、孟加拉（水稻/洋麻/甘蔗）。

### 3.2 场景与材质覆层

`game/harvest-art.js` 在 PlayCanvas app 和 `GameManager.instance` 就绪后（150ms 轮询）依次执行：

1. **场景色调**：fogStart 280 / fogEnd 580 / fogColor `[0.42, 0.72, 0.68]`（暖青）/ ambientLight `[0.85, 0.82, 0.70]`（暖白）
2. **作物重命名 + bar_color**：直接写 `gm.crops[i].crop_name` / `bar_color`
3. **图标色键修复**：`BarCont.prototype.addBar` 打补丁，图标 ImageElement 写 `pc.Color(1,1,1)`；`ShopScreen.instance.seed_entries` 已存在条目同步修复；每次图标加载完成后再次执行以保证时序
4. **图标替换**：XHR 加载 128×128 PNG → `colorKeyToCanvas`（洋红色键 + 去边） → `pc.Texture` → `pc.TextureAtlas` → `pc.Sprite`，赋给 `crop.icon.resource`
5. **植株材质着色**：从 mat_vertexcolor (239846380) 克隆 10 个带 diffuse 色调的材质，存入 `window._harvestArtMats[i]`（index 0 为 null，Sugar Cane 保留原顶点色）
6. **Harvest.prototype.spawnCrop 补丁**：在原方法调用后，`this.crop_index > 0` 时将 `this.meshInstance.material` 替换为对应克隆材质；幂等保护（`_harvestArtPatched`）防止重复包装
7. **称重棚着色**：查找使用 renderAsset 239846311 的节点，meshInstances 材质克隆为暖棕黄（开放称重棚）
8. **车辆 4 皮**：**不着色** ── 保留烘焙顶点色；atlas 帧 28–31 是契约

### 3.3 HTML 注入

`game/index.html` 新增一行（唯一修改，在 `harvest-g4.js` 之后）：
```html
<script src="harvest-art.js" defer></script>
```

---

## 4. 原版 / 目标 / 当前三列比较（文字版）

| 维度 | 原版基线（evidence/baseline-import-mobile.png） | 目标（handoff/cane-approved.png） | 当前（本阶段程序化覆层后） |
| --- | --- | --- | --- |
| 收割机主色 | 青绿/米白（已对齐） | 青绿/米白（teal #1D9E97 / cream） | 原烘焙顶点色，未着色覆盖 |
| 甘蔗株色 | 单色绿（原版 mat_vertexcolor） | 绿茎+紫节 | 原顶点色保留（crop 0 不覆写） |
| 其他 10 作物 | 原版绿色网格 | 各自真实作物色 | 各自 tint，按 PLANT_TINTS 表 |
| 天空/雾 | 蓝紫调（fogColor [0.48,0.78,0.87]） | 暖青天空（#6BB8AE） | fogColor [0.42,0.72,0.68]，ambient 暖白 |
| 称重棚 | 蓝色桁架 | 白顶开放称重棚 | render meshInstances 着色暖棕黄 |
| HUD 图标 | cane-hud.png 甘蔗图标 | 甘蔗图标（slot 0 保留） | slot 0 cane-hud 保留；slots 1–10 换新图标（运行时去洋红底，元素色置白） |
| 作物名称 | Beet/Cauliflower/Lavander 等 | 真实市场作物 | Rice/Red Onion/Cotton/Maize/Brinjal/Green Chili/Cabbage/Pumpkin/Groundnut/Sunflower |
| 车辆 4 皮缩略图 | atlas 帧 28–31 | 4 套配色 | **未改**（atlas 契约），与 3D 车体保持一致 |
| GLB 网格形状 | 原版 | 应替换为对应真实作物形 | **未完成**（GLB 二进制不可程序化修改） |

代表画面提交：`public/assets/art/preview-current-look.png`（1536×1024，sha256 `a137c642…baf8`），以 `handoff/cane-approved.png` 为参考由 gpt-image-2 生成，用于说明目标镜头下的美术方向。它是示意图，不是游戏运行截图，不能当作当前版本的渲染证据。

注：真实浏览器截图无法在本阶段环境中捕获（`/.game-agent/browser` 仅有 playwright 包，无 `headless_shell` / `chrome-linux*` 可执行文件），三列比较以已存档的 `evidence/baseline-import-mobile.png` 和 `handoff/cane-approved.png` 作为原版/目标列，当前列以上述程序化覆层描述为准。

---

## 5. 契约核查

| 契约项 | 状态 |
| --- | --- |
| asset id 不变 | ✅ 未修改任何 JSON 资源文件 |
| atlas 帧 rect / pivot / border 不变 | ✅ atlas.png 未替换，帧定义未改 |
| renderIndex 不变 | ✅ |
| 碰撞体 halfExtents 不变 | ✅ |
| 轮组实体 GUID 不变 | ✅ |
| 割台枢轴不变 | ✅ |
| 11 个作物槽位数量不变 | ✅ |
| game/__game-scripts.js 未修改 | ✅ |
| 外层 index.html 未修改 | ✅ |
| harvest-g4.js 未修改 | ✅ |

---

## 6. 变更文件清单

| 文件 | 类型 | SHA-256 |
| --- | --- | --- |
| game/index.html | 修改（+1 script 行） | 9ae4ac07… |
| game/harvest-art.js | 新增（attempt 4 修订） | 67aa42a7… |
| assets/crop-icons-sheet.png | 新增（母版） | 3014e365… |
| public/assets/art/crop-00-sugarcane.png | 新增 | c069020… |
| public/assets/art/crop-01-rice.png | 新增 | e719a6a1… |
| public/assets/art/crop-02-onion.png | 新增 | 82ba7921… |
| public/assets/art/crop-03-cotton.png | 新增 | ea022f40… |
| public/assets/art/crop-04-maize.png | 新增 | 11fbc915… |
| public/assets/art/crop-05-brinjal.png | 新增 | 21c1e932… |
| public/assets/art/crop-06-chili.png | 新增 | 319cc80f… |
| public/assets/art/crop-07-cabbage.png | 新增 | 7ec4c73a… |
| public/assets/art/crop-08-pumpkin.png | 新增 | 38c2f287… |
| public/assets/art/crop-09-groundnut.png | 新增 | 74a87985… |
| public/assets/art/crop-10-sunflower.png | 新增 | 69e7744c… |
| public/assets/art/sky-horizon-ref.png | 新增（参考用） | d69e58e4… |
| public/assets/art/preview-current-look.png | 新增（代表画面，AI 生成示意图，**非运行时截图**） | a137c642… |
| workflow/art-manifest.json | 新增 | — |
| workflow/art.md | 新增 | — |

---

## 7. 未完成项（如实记录）

| 项目 | 原因 | 建议下轮处理 |
| --- | --- | --- |
| GLB 网格形状替换（甘蔗/其他作物三维形态） | GLB 二进制，程序化层无法修改 | 下轮补选 3D 资产制作技能，用 Blender/glTF-transform 替换 mesh |
| 真实浏览器截图（三列比较） | 本阶段无浏览器环境 | 测试阶段 validate_imported_project check 时补充 evidence/ |
| 字体替换 | LilitaOne MSDF 保留；替换需新 bitmap + JSON rebuild | 可选，下轮美术补充 |
| 天空盒贴图（asset 239846399，94 B 占位） | 原占位极小（94 B），未有合适天空盒生成路径 | 下轮可用 generate_art_image 生成 equirectangular 天空盒 |

---

## 8. 门禁状态

| 门禁 | 状态 |
| --- | --- |
| 原版基线双视口启动 | 通过（继承自原型阶段） |
| 程序化覆层脚本注入 | 通过（game/index.html 已注入，harvest-art.js 已写入） |
| 11 枚图标生成并交接 | 通过（public/assets/art/ 11 文件，哈希已记录于 art-manifest.json） |
| 真实浏览器截图 | **未通过**（本阶段无浏览器环境） |
| 真实 AHA 宿主 / 真实 SDK 回调 | **未通过**（同原型阶段） |
| 真实广告展示与回执 | **未通过**（同原型阶段） |
| 真机测试 | **未通过**（同原型阶段） |

---

## 9. 本阶段 AI 决策

- 程序化覆层优于重画 atlas（保护 9patch 契约）。
- 图标母版写入 `assets/`，裁切后写入 `public/assets/art/`；`harvest-art.js` 以相对路径 `../public/assets/art/` 加载，在 `game/index.html` serve 上下文中正确解析。
- **attempt 4 追加**：图标 PNG 均含洋红不透明背景（`process_art_image` 不做抠底），必须在运行时 canvas 色键去除，否则界面出现洋红色块。已实现 `colorKeyToCanvas`，容差 60，边界像素按线性距离比例降透明度（去边）。
- **attempt 4 追加**：`BarCont.addBar` 和 `ShopScreen` 对图标元素 `element.color = bar_color`，全彩图标会被单色乘算变脏。修正方式：补丁后把图标 ImageElement 置白；`bar_color` 保留在进度条填充上。
- **attempt 4 追加**：crop 0（Sugar Cane）原顶点色为绿茎+紫节，与已批准稿一致，不覆写。车辆 4 皮为烘焙顶点色且对应 atlas 帧 28–31（契约），如着色则 3D 与 2D 缩略图不符，不进行任何车体着色。
- `.game-agent/build` 快照来自原型阶段，不含 `public/assets/art/`；测试阶段 rebuild 时须将该目录纳入复制范围（在 `.game-agent/build/public/assets/art/` 下）。
- 真实截图和 GLB 替换标记为未完成，不伪造结果。
