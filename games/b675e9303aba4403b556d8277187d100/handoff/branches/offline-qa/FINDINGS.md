# 离线封包与回归 —— 技术发现记录

分支 `codex/harvest-offline-qa`。本文件只记录**证据与结论**，不改动任何生产文件；需要生产修复的事项单独列在第 4 节，交监督裁决。

---

## 1. 封包范围：`handoff/` 必须且可以安全排除

- 候选树共 36 个文件、约 7.6 MB；其中 `handoff/` 一项就占 **2,067,679 B**（`cane-approved.png` 单一文件 2,038,895 B）。
- **已验证运行期不依赖 `handoff/`**：对 `index.html`、`game/*.js`、`game/*.html`、`game/*.json` 全量检索 `handoff`，**0 命中**。
- 因此封包采用**白名单**而非黑名单：只收 `index.html` 与 `game/**`。`handoff/`、`readme.md`、`tools/`、`qa/`、`dist/`、`.git/` 由构造排除，不依赖人工记得删除。
- 效果：7.6 MB 候选树 → **5,345,422 B 载荷 / 1,579,649 B ZIP（1.506 MiB）**，约为 10 MB 预算的 15%。

`readme.md` 是给接入方的 SDK 集成说明（非玩家资产），一并排除。

## 2. 独立运行时**零外部请求**（强于"外网被阻断"）

`index.html:184` 的分支决定了这一点：

```js
if (window.a_bridge) {           // 仅真实宿主环境
  ... script.src = "https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js";
} else {                          // 独立 H5 / 离线
  window.addEventListener("message", declineUnavailableAd);   // 不请求任何网络资源
}
```

- 4 个无 `a_bridge` 的场景跑完整流程，**未发起任何非环回请求**（不是"被拦截"，是根本没请求）。
- `game/core.js` 已做过离线化改造（370,316 B，原包 360,564 B），未观察到 Poki CDN 请求。
- 两个 0 字节占位（`game/aax2/apstag.js`、`game/prebid/prebid_1750427869.js`）不执行，无影响。

**宿主形态另有验证**：新增 `outer-host-offline` 场景注入 `window.a_bridge = {}` 并断网。结果：厂商 SDK 被请求 1 次并被阻断，外层入口**仍然正常启动并可驾驶**，广告消息走 `declineUnavailableAd` → `_failback()`。这条路径对应真实 AHA 宿主断网降级，已通过。

## 3. 方法学教训：探针自己会污染 IndexedDB

第一版回归脚本报出 `Gift storage is unavailable.`，看起来像 G4 的生产缺陷。**这是误报，且是我自己的探针造成的。**

- G4 用 `indexedDB.open("harvest-93047-g4-v1", 1)` + `onupgradeneeded` 建 `daily-gift` 存储。
- 我的第一版探针用了**无版本号的** `indexedDB.open("harvest-93047-g4-v1")`。当该库尚不存在时，这会**抢先创建版本 1、无任何对象存储**的数据库。
- 之后 G4 再以版本 1 打开时，由于版本相同**不会触发 `upgradeneeded`**，`transaction("daily-gift")` 抛 `NotFoundError` → 状态变成 `unavailable`。

修正后（只经 `indexedDB.databases()` 取到真实版本号，再按该版本打开，**不带** `onupgradeneeded`），G4 在完全断网下功能正常：

| 观测 | 值 |
|---|---|
| 初始状态 | `Your daily gift is ready.` |
| 领取后 | `Daily gift collected.` |
| 账本 | `{total: 1, days: 1, lastDay: 20784}` |
| 整页刷新后 | `{total: 1, days: 1, lastDay: 20784}`（一致） |
| 广告可用性 | `unavailable`（无适配器，符合设计） |

> **给其他分支的提醒**：任何要读取 `harvest-93047-g4-v1` 的测试或诊断代码，**禁止**使用无版本号的 `indexedDB.open()`。这条对 operations 分支（G4 归属方）与后续真机取证同样适用。

## 4. 需要生产修复的事项

**本轮无。** 断网路径下未发现需要修改生产文件的问题：两入口启动、Ammo 物理、驾驶、收割、卸货售卖、余额持久化、G4 领取与账本持久化全部通过，且 0 个未捕获页面错误。

按派工要求，我未改动任何生产文件（`index.html`、`game/**` 全部保持基线 `7e80936` 原样）；本次只新增 `tools/` 与 `qa/`。

## 5. 已知非阻塞项（记录，不宣称通过）

| 项 | 说明 |
|---|---|
| `game/index.js`（1,017 B） | 原包遗留、无任何 HTML 引用，属死文件。为保持与原包布局一致而保留；如需瘦身可由后续轮次决定。 |
| 导航航点偶发未达 | 回归脚本的 12 个导航航点中偶有 1–2 个在 28 步内未进半径，但收割与售卖结果门禁仍全部通过。属脚本路径容差，不是产品缺陷。 |
| AHA 宿主实测 | **未测**。缺真实宿主会话。见 `DEVICE-EVIDENCE-CHECKLIST.md` B 节。 |
| 1–2 GB 真机 | **未测**。缺设备。见 `DEVICE-EVIDENCE-CHECKLIST.md` C 节。 |
| ≤10 MB / ≤7 s 指标 | 包体已在预算内（实测值见 manifest）；`≤7 s` 是 **AHA 宿主点击到可操作**指标，浏览器层数值不能替代，必须由 B 节取证。 |
| 真机性能（帧耗时/峰值内存/Draw Call） | 无法在软件 WebGL 下代表真机，未测。 |

---

# 第二轮：工厂美术候选（运行 `02b17fa9b65747ffaef3b006d9110d09`）

快照身份与叠加清单见 `ART-SNAPSHOT-SOURCE.md`。以下只写发现。

## 6.【需美术分支修复】11 枚图标全部带**不透明品红底**，会以品红方块上屏

工厂清单自称母版图是"1536×1024 ... on magenta bg; cropped into 11 individual crop icons"，即**本应抠掉品红底**，但切图环节没有抠。

客观测量（`Pillow`，对 11 个 PNG 逐像素统计）：

| 指标 | 结果 |
|---|---|
| 格式 | 全部 `RGBA`，128×128 |
| **alpha 通道** | **全部为 255，透明像素占比 0.0%** |
| 品红像素占比（r>180 且 b>180 且 g<110） | **49.6% – 68.3%** |
| 角点像素 | 如 `(248, 5, 251, 255)`、`(249, 5, 251, 255)` |

因为 alpha 全不透明，即使渲染管线支持透明也无透明可言。实拍证据见
`evidence/art-02b17fa9/crop-contact-sheet.png` —— 浏览器渲染的就是包内真实字节，
11 枚图标各带一块品红，是玩家可见的直接效果。

**结论**：需要美术分支对 11 个图标做品红键控（或在母版切图时输出透明通道）。
我按边界不改 `public/assets/art/**`（美术归属），仅上报。

## 7.【已解决】`public/assets/art` 的运行期落点此前会被整批 404

`game/harvest-art.js:71` 用 `ICON_BASE = '../public/assets/art/'`，相对 `game/index.html`
解析到包根 `/public/assets/art/`。而 v1 封包白名单只有 `index.html` 与 `game/**`，
**11 枚图标会全部 404**。

已处理：`tools/pack-offline.cjs` 新增 `--extra-dirs public` 与 `--exclude`，
并在检测到 `game/harvest-art.js` 时自动把 11 枚图标升为硬性必需项。

## 8. 图标加载失败在游戏内**完全静默**

`harvest-art.js` 的 `loadImage()`：`img.onerror = function () { cb(null); }`，
回调里 `if (!img) return;` —— 既不 `console.warn` 也不置任何标记。
**所以缺图标在控制台里查不出来**，只能在网络层拦 404。

这正是回归脚本增加 `no-missing-runtime-assets` 门禁（服务端记录每个请求的状态码）的原因。
本轮实测：**283 个请求全部 200，404 = 0，403 = 0**；11 个图标文件均以 200 送达。

## 9. 美术层运行时状态（实测通过）

| 项 | 实测 |
|---|---|
| `window.HarvestArt` | `true` |
| 每作物染色材质 | `window._harvestArtMats.length = 11`，另有 `_harvestArtStubbleMat` |
| 雾 | `fogStart=280, fogEnd=580`（与代码设定一致，证明确实执行到 `applySceneColors`） |
| `Harvest.prototype.spawnCrop` | 存在，`patchSpawnCrop()` 的替换有效（若不存在会静默 no-op） |
| 11 个花名 | **11/11** 与 `CROP_TABLE` 完全一致 |
| 11 枚图标 | **11/11** 已替换为 128×128 sprite |

## 10. 包体增量

| 包 | 大小 | 载荷 | 条目 |
|---|---|---|---|
| v1 基线 | 1,579,649 B（1.506 MiB） | 5,345,422 B | 31 |
| 美术候选 | 1,871,825 B（1.785 MiB） | 5,644,438 B | 43 |

美术层净增 **292,176 B**。若把两个非运行时图（3,313,032 B）也打进去，会白增到约 5.1 MB —— 已按 `--exclude` 排除并设门禁。

**v1 封包 SHA-256 未变**（`d7cbb7ef…602f85`）：本次给打包器加 `public`/`--exclude` 支持后，
基线输出逐字节不变，说明美术支持没有污染基线产物。

## 11. 两个非缺陷但易被误读的现象（记录以免误判）

| 现象 | 说明 |
|---|---|
| `ShopScreen.seed_entries.length = 10`，不是 11 | 槽位 0（Sugar Cane / 原 Wheat）是免费无限种子，不进"买种子"列表。**不是缺一个作物。** |
| 工厂清单写 skybox 资产 ID 为 `239846399` | 本机原包盘点与工厂 `03-资源与场景.md` 都记为 **`239846398`**（`files/assets/239846398/1/skybox.png`，94 B）。差 1 号，后续阶段若按清单去找会扑空。低风险，建议核对。 |

## 12. 本轮回归脚本自身的两处假失败（已修，记录以免后人重踩）

这两处都**不是产品问题**，判据是：字节完全相同的 v1 包在不同轮次里时过时不过。

| 假失败 | 真因 | 修法 |
|---|---|---|
| `unload-and-sell` 0 → 0 | 车辆在去粮仓途中被世界几何卡住，x 停在 −27 而粮仓在 +35，`barn=false`，货量始终 2005 | `go()` 增加卡死检测（连续 3 步位移 <0.12 即倒车+转向脱困），售卖三段路各重试 3 次，卸货失败后再补一次接近 |
| `operable-offline` / `first-operable-recorded` 偶发 `undefined` | 软件 WebGL 下实例已就绪但输入/刚体仍在收敛，只按 `w` 且最多 14 次，可能整段无位移 | 改为 `w/s/a/d` 四方向共 20 次探测，并在点击画布后多等 250 ms；失败时把逐次位移写进 `timings.inputProbe` |

## 13. 本轮需生产修复的事项（汇总）

| # | 事项 | 归属 | 严重度 |
|---|---|---|---|
| 1 | 11 枚作物图标品红底未键控，alpha 全不透明 | 美术分支（`public/assets/art/**`） | **玩家可见** |
| 2 | 工厂清单 skybox 资产 ID `239846399` 疑为 `239846398` | 工厂 / 文档 | 低 |
| 3 | `game/harvest-art.js` 图标加载失败静默无日志 | 美术分支（建议补 `console.warn`） | 低（本机已用网络层门禁兜住） |

除以上外，美术候选在本机断网下**玩法、存档、G4 全部与基线一致**，无退化。

---

# 第三轮：工厂美术 attempt 4（色键/去边）+ 三线整合

**第 6 节的旧 FAIL 结论已按原样保留**，作为本轮修复前的对照基线：

| 轮次 | 包 | ZIP SHA-256 | 色键门禁 |
|---|---|---|---|
| attempt 3 | `Harvest_93047_Offline_art-02b17fa9.zip` | `4e7cd861…31e2d8` | **FAIL**（未键控，品红 1.370% 上屏） |
| attempt 4 | `Harvest_93047_Offline_art-02b17fa9-a4.zip` | `490e7f15…efd301` | **PASS** |
| 三线整合 | `Harvest_93047_Offline_integrated-a4.zip` | `3760bd5f…397a824d` | **PASS** |
| v1 基线 | `Harvest_93047_Offline_v1.zip` | `d7cbb7ef…602f85` | n/a（逐字节未变） |

## 14. 修复完全在运行时，**11 枚图标一个字节都没变**

逐哈希比对 attempt3 与 attempt4 的清单：

| 文件 | attempt 3 | attempt 4 | 变化 |
|---|---|---|---|
| 11 枚 `crop-*.png` | — | — | **0 个变化，全部逐字节相同** |
| `game/harvest-art.js` | `9be375d0…c4b0c5` | `67aa42a7…3f2a4c` | **唯一变化** |
| `game/index.html` | `9ae4ac07…8344a3` | `9ae4ac07…8344a3` | 未变 |

所以 attempt3 → attempt4 是**只有一个自变量的对照**：图没动，只换了 JS。
`harvest-art.js:105` 新增 `colorKeyToCanvas()`：键色 `(255,0,255)`、容差 60，容差 1–3 倍区间按比例给部分 alpha（despill），再 `putImageData` 后作为纹理源上传。

## 15. 色键实测：残留不透明键色 **0%**

对**上传到 GPU 的纹理**逐像素统计（不是对包里的 PNG）：

| 指标 | attempt 4 实测 |
|---|---|
| 可读纹理 | 11/11 |
| **残留不透明键色（r≥230 且 b≥230 且 g≤40）** | **最差 0.000%**（门禁上限 0.1%） |
| 透明像素占比 | 49.05% – 67.49%（键控前品红占 49.6–68.3%，吻合） |
| 带部分 alpha 的边缘像素 | **11/11**（despill 生效） |
| alpha 范围 | min 0 / max 255 |
| 宽松"品红系"像素 | 最差 2.23% —— **是茄子（Brinjal）本身的紫色**，非残留 |

> **判据修正**：第一版门禁用"品红系"（r>180 且 b>180 且 g<110），会把真实的品红/紫色作物算进去，于是 attempt4 被误判 2.23% 超标。改为只测"键色本身且仍不透明"后，结果是 0%。这条修正很重要：**宽松品红判据不能用来评判键控质量。**

## 16. 端到端渲染对照：品红块 **14,029 px → 0 px**

`qa/check-render-magenta.py` 直接分析**渲染后的画面**（1280×800）：

| 画面 | 键色块像素 | 结论 |
|---|---|---|
| attempt 3 图标对照板（FAIL 对照） | **14,029（1.370%）** | KEY BACKGROUND PRESENT |
| attempt 4 图标对照板 | **0（0.000%）** | CLEAN |
| attempt 4 游戏内画面（start / full） | 0（0.000%） | CLEAN |
| attempt 4 游戏内种子列表 | 0（0.000%） | CLEAN |

11 个花名在 attempt4 仍 **11/11 name OK**，11 个图标全部可见且背景干净（见
`evidence/art-02b17fa9-a4/crop-contact-sheet.png`）。

## 17. 两张参考大图：先核实引用，再排除

按要求**先用实际引用核查**，再决定排除。在**隔离候选树**上检索
`game/**`、`index.html`、`public/**`：

- `preview-current-look.png`（2,246,587 B）：**0 处引用**
- `sky-horizon-ref.png`（1,852,094 B）：**0 处引用**
- `assets/crop-icons-sheet.png`（1,460,938 B）：**0 处引用**

三张合计 **5,559,619 B** 全部不进玩家包，并由封包门禁断言其确实不在包内。
`download-manifest.json` 与 `workflow/art-manifest.json` 也都标注为参考/母版。

## 18. 三线整合：发现并解决一处真实冲突

整合内容（全部只读取得，**未修改任何源分支**）：

| 来源 | 提交 | 取入的运行时文件 |
|---|---|---|
| cane-art | `51c5a48` | `game/config.json`、`harvest_models_fbx.glb`、`cane-hud.png` |
| art attempt4 | 快照 `art-02b17fa9-attempt4` | `game/harvest-art.js` + 11 枚图标 |
| localization | `c75497f` | `game/harvest-l10n.js` |

**冲突**：art 与 localization **都要往同一个 `game/index.html` 加一行 `defer` 脚本**。
直接取任一分支的 `index.html` 都会**静默丢掉另一方的 `<script>` 标签**。

**处理**：以基线 `game/index.html` 为准，合成插入两行，得到确定顺序

```
harvest-g4.js -> harvest-art.js -> harvest-l10n.js
```

并在清单里记明该文件是**合成**而非拷贝（`synthesisedIndexHtml.mergedFrom`）。

**完整性**：4 个 `git show` 取出的文件都用 `git hash-object` 复核，与源提交的 blob 哈希一致。
**只读证明**：整合前后分别记录两个分支的 `HEAD` 与 `git status --porcelain`，均未变化。
（cane-art 的 HEAD 在我作业期间由 `75a8fda` 变为 `d682373` —— 该分支仍有其他人在提交；
我按要求固定在 `51c5a48` 读取。）

整合包：1,881,319 B / 44 条目；断网回归 **PASS**，含 `l10n-module-active`（`locale=en`、`direction=ltr`、8 个 API）；花名仍 11/11 与美术表一致。

## 19. 本轮修掉的 4 个**自身**缺陷（都会造成假结论，务必记录）

| # | 缺陷 | 后果 | 修法 |
|---|---|---|---|
| 1 | 对照板用 `cv.outerHTML` 序列化**游离** canvas | 序列化不含位图 → 11 个色板**全空白** → "0% 品红"变成**无意义的假通过** | 改为构建真实 DOM 节点并 append 活 canvas；贴图为证 |
| 2 | 品红判据过宽 | 真实紫色作物（茄子 2.23%）被判超标 | 门禁改用"不透明键色"，宽松值仅作参考 |
| 3 | 把"实例存在"当作"应用在跑" | `inner-mobile` 在 9.4 s 才暴露实例，20 次按键位移全为 0 → 假失败 | 先等 `app.frame` 递增再测输入 |
| 4 | 页面错误与脚本自身的导航/输入错误混在同一数组 | `no-page-errors` 被自己的输入提示污染 | 拆成 `pageErrors` 与 `errors` 两个字段 |

第 1 条尤其值得记：**门禁全绿也可能是假的**，只有实际看截图才发现色板是空的。

## 20. 本轮需生产修复的事项

**无新增。** attempt 4 的色键与去边在本机断网下工作正常，玩法、存档、G4 与 v1 基线一致，
三线整合亦无退化。上一轮第 6 节的美术品红问题**已由 attempt 4 关闭**。

仍待处理（沿用上一轮，未变）：

| # | 事项 | 归属 | 状态 |
|---|---|---|---|
| 1 | skybox 资产 ID `239846399` 疑为 `239846398` | 工厂/文档 | 低，待核对 |
| 2 | `harvest-art.js` 图标加载失败仍无日志 | 美术分支 | 低（本机已用网络层门禁兜住） |
| 3 | 真实 AHA 宿主、1–2 GB 真机 | 环境 | **未测**，见 `DEVICE-EVIDENCE-CHECKLIST.md` |
| 4 | 存档迁移（原 30 文件旧档 → 本包） | 本机可做 | 仍待做 |

---

# 第四轮：移动端冷启动可操作性**独立复验**

**背景**：监督端对**同一个** ZIP（SHA-256 `3760bd5f…397a824d`）先读到 inner-mobile
"20 次键输入均无有效位移"的 **FAIL**，随后又读到整份 **PASS**。本轮用**独立标签与独立报告**
复验该结论。**原有报告与通过证据全部保留、未改动、未重跑覆盖。**

独立标签：`integrated-a4-mobile-recheck`
独立报告：`evidence/mobile-coldstart-integrated-a4-mobile-recheck.json`
独立脚本：`qa/mobile-coldstart-recheck.cjs`

## 21. 方法

每轮：**全新浏览器进程** + 全新 context（`Cache-Control: no-store` + `--disable-application-cache`），
非环回流量一律 `internetdisconnected` 阻断，390×844、`isMobile + hasTouch`，
冷启动直达 `game/index.html`。流程固定为：

1. 等 `app.frame` 递增（就绪闸门，先于任何输入）
2. **先测原生触屏** —— CDP `Input.dispatchTouchEvent`（渲染进程里的真实 touch 事件），
   按住屏幕上的 HUD 控件；再做一次画布滑动
3. **后记录键盘对照** —— `page.keyboard` 依次按 `w/s/a/d`

脚本启动时校验 ZIP 的 SHA-256，结束时再校验一次（`zipUnchanged`）。

## 22. 结果：3/3 轮触屏与键盘**均**有效

| 轮 | 就绪 | 应用在跑 | 触屏首个有效输入 | 键盘首个有效输入 | 页面/控制台错误 | 404 |
|---|---|---|---|---|---|---|
| 1 | 2018 ms | 是 | **1244 ms** | 429 ms | 0 / 0 | 0 |
| 2 | 2117 ms | 是 | **1139 ms** | 316 ms | 0 / 0 | 0 |
| 3 | 1453 ms | 是 | **1165 ms** | 306 ms | 0 / 0 | 0 |

三轮分类一致：`operable via both native touch and keyboard`。
裁决：**MOBILE COLD START OPERABLE (touch, all rounds)**。

## 23. 根因：上一轮的"触屏无效"是**我自己夹具的缺陷**

第一版复验脚本按场景树遍历顺序取 HUD 清单的**前 8 项**当触摸目标，
命中的全是装饰节点（`Image` / `icon` / `Text` / `Fade`），
真正的方向盘按钮排在清单更后面：

```
button_left   L15  R88  T734 B807   enabled=true
button_right  L96  R169 T735 B808   enabled=true
button_up     L280 R374 T674 B805   enabled=true   <- 油门/前进
button_down   L209 R289 T744 B808   enabled=true
```

改为**按引擎自身的控件名 + `enabled` 过滤**（`/^(button_(up|down|left|right)|accelerator|brake)$/`）
并优先 `button_up` 后：

| 触摸目标 | 屏幕坐标 | 按住 700 ms 的位移 |
|---|---|---|
| `button_up` | (327, 740) | **5.11 世界单位** |

修复前 `touch=NO`，修复后 `touch=OK@1139–1244 ms`。

按派工要求逐项区分：

| 候选原因 | 判定 | 依据 |
|---|---|---|
| 应用未就绪 | **已排除** | 3/3 轮 `app.frame` 在输入前均已递增；第二轮已加的等待就绪闸门生效 |
| 焦点 / 指针 | **已排除** | 修正目标后触屏与键盘**同时**有效；不存在一种输入压制另一种 |
| 浏览器测试夹具 | **确认就是这一项** | 触摸坐标打在装饰节点上，与运行代码无关 |

**修正范围**：只改 `qa/mobile-coldstart-recheck.cjs`（属于 offline-qa 的夹具）。
**未改运行代码，未改美术与本地化分支。**

## 24. 三维（车/房/割台）按要求**未导入**

`assets/…/harvest_models_fbx.glb` 保持 cane-art `51c5a48` 的版本，
本轮 ZIP 逐字节未变（脚本 `expectShaMatched: true`、`zipUnchanged: true`）。
三维仍在美术分支推进，后续 attempt 出来再单独叠加回归。

## 25. 分层结论（不跨层外推）

| 层 | 结论 |
|---|---|
| **浏览器**（本机 headless Edge + 软件 WebGL + 断网 + 环回） | 已测：移动端冷启动 3/3 轮可操作，触屏 1139–1244 ms、键盘 306–429 ms 内产生真实位移；0 页面错误、0 控制台错误、0 × 404。**注意：这是浏览器层数值，不能替代 AHA 的 ≤7 s 判据。** |
| **真实 AHA 宿主** | **未测**。无宿主会话。 |
| **1–2 GB 低端真机** | **未测**。无设备。 |

浏览器层的"可操作"只说明**运行代码在移动视口下输入链路是通的**；
真机触屏手感、热区大小、帧耗时与内存仍需按 `DEVICE-EVIDENCE-CHECKLIST.md` 取证实机。

---

# 第五轮：六语整合候选 `l10n6-a4`

从已验收的 `integrated-a4` 继续，做**另一个独立候选**。既有 ZIP、报告与移动端 3 轮证据**全部保留未动**。

## 26. 消费的来源与组装

| 层 | 来源 | 取入 |
|---|---|---|
| 基线 | `7e80936` | 纯净树 |
| cane-art | 提交 `51c5a48` | `game/config.json`、cane GLB、`cane-hud.png` |
| art attempt 4 | 快照 `art-02b17fa9-attempt4` | `harvest-art.js` + 11 枚图标 |
| **localization** | **提交 `0e4498eaaa2fb88c4c9944edf547486101295653`** | **`harvest-l10n-strings.js`（数据）+ `harvest-l10n.js`（引擎）** |
| 合成 | — | `game/index.html` |

**合并后的 defer 顺序**（在我自己的候选入口里合成，不取任何分支的单方副本）：

```
harvest-g4.js -> harvest-art.js -> harvest-l10n-strings.js -> harvest-l10n.js
```

字典必须在引擎之前定义（引擎启动时读 `window.HarvestL10nStrings`）。

## 27. 既有产物未被改动的证明

`preserved-files-identical` 门禁把本轮文件与 `overlay-integrated-a4.manifest.json` 逐条比对：

**15/15 逐字节一致** —— 11 枚作物图标 + cane GLB + `cane-hud.png` + `harvest-art.js` + `config.json`。

另有 `git-blob-integrity`（5 个 `git show` 取出的文件用 `git hash-object` 复核与源 blob 一致）
与 `source-branches-untouched`（cane-art / localization 两个分支的 HEAD 与 `git status` 作业前后均未变）。

包：1,885,462 B，45 条目，SHA-256 `62b0f172b97f071a4e00f343337374bee83376cfb414e09dc20deffc1a885a16`，
封包 10/10 门禁通过，字节可复现。三维（车/轮/房/割台）**未纳入**，仍留美术分支做最后动作验证。

## 28. 六语断言：8/8 用例通过（独立标签 `l10n6-a4`）

**测试选语方式**：`?l10n=<tag>` 查询参数 —— 这是语言模块**自带的 QA 通道**，
上游注释明确写着 "Never persisted, so it can never leak into a real device run"。
**没有**用 localStorage 播种，也**没有**走宿主语言契约（那属于 B1–B3，不在本单）。

| 用例 | 解析结果 | 方向 | 原生文案本地化 | 结果 |
|---|---|---|---|---|
| `en` | en | ltr | 无（源语言） | PASS |
| `fr` | fr | ltr | 画布原生 `Commun` / `Rare` | PASS |
| `ur` | ur | **rtl** | DOM 叠加 `Common → عام` | PASS |
| `fil` | fil | ltr | 画布原生 `Karaniwan` | PASS |
| **`tl`** | **fil** | ltr | 同 fil（别名解析正确） | PASS |
| `hi` | hi | ltr | DOM 叠加 `Common → सामान्य` | PASS |
| `bn` | bn | ltr | DOM 叠加 `Common → সাধারণ` | PASS |
| `zz`（不支持） | **en** | ltr | 回退源语言 | PASS |

- **en 回退**双重验证：不支持的标签 → `en`；`HarvestL10n.translate("__not_in_dictionary__")` 原样返回输入。
- **作物文案**：11/11 逐条与随包字典一致（`Sugar Cane→Canne à sucre / Tubo / गन्ना / আখ / گنا` 等）。
- **原生控件/动态文案留图**：稀有度标签。`fr`/`fil` 直接写进画布文本；`ur`/`hi`/`bn` 因位图字体只有 ASCII 32..126
  而由 DOM 叠加渲染。见 `evidence/l10n-matrix/l10n6-a4-<tag>.png`；
  模块自报的 `overflowPx` 在所有可见叠加元素上均为 **0**（安全区未溢出）。
- 模块自报字体覆盖：`LilitaOne-Regular` 仅完整覆盖 `en`，`fr/ur/fil/hi/bn` 均不完全覆盖 ——
  这正是叠加层存在的原因。

## 29. G4 面板语言差别（实测，务必区分）

`HarvestL10nStrings.hostLocales = ["en","fr","ur"]`。实测 8 个用例的画布语言与 G4 面板语言：

| 画布 | `HarvestG4.activeLocale()` |
|---|---|
| en | en |
| fr / ur / fil / tl→fil / hi / bn | **一律 en** |

**结论：fil / hi / bn 只本地化画布，运营面板（G4）不表示这三种语言，也不得把这三个标签推给
`HarvestG4.setHostLocale()`（推过去会被折叠成 en）。** 一张图同时体现两者：
`l10n-matrix/l10n6-a4-hi.png` 里画布稀有度标签是天城文 `सामान्य`，而左上 `Daily gift` 仍是英文。

## 30. 语言引擎的设计变化（供监督归档，非缺陷）

`0e4498e` **移除了** `c75497f` 里的 `GameManager.crops[].crop_name` 写入逻辑；
新版只改写 `pc.ElementComponent.text`（`stats.canvasWrites`），并在字形超出位图字体时
**清空元素文本、改用 DOM 叠加**渲染。

- 后果：`crops[].crop_name` **按设计保持英文**，作物标签在渲染时本地化。
  我第一版断言读 `crop_name` 因而误判失败，已改为通过模块自身的 `translate()` 对照随包字典。
- **需注意的连锁影响**：非 ASCII 语言下元素文本是被**清空**的，所以一旦叠加层定位失败，
  该标签不是"未翻译"而是**空白**。模块 `report()` 暴露了 `overflowPx` / `shrinkRatio` 用于审计；
  本轮所有可见叠加元素的 `overflowPx` 均为 0。

## 31. `inner-mobile` 键盘假失败复现与夹具修正

本轮聚合回归**再次**出现 `inner-mobile` 键盘 30 次探测全 0.000，而 `app.frame` 明明在递增
（`readyMs` 11.5 s，对比专用复验里的 ~2.3 s）。同一个 ZIP 的专用 3 轮冷启动复验 **3/3 通过**
（触屏 1163–2070 ms、键盘 337–821 ms），而它的顺序是**先触屏、后键盘**。

**根因**：在 `isMobile + hasTouch` 上下文里，画布要先收到一次**真实指针手势**才开始接受键盘输入。
聚合脚本此前只做了一次 canvas `click`，30 次按键因此全部落空。

**夹具修正**（仅 offline-qa）：`offline-regression.cjs` 在触屏上下文的键盘阶段之前，
先经 CDP 派发一次真实 `touchStart/touchEnd`。

| 运行 | inner-mobile | 结果 |
|---|---|---|
| 修正前 | 键盘 30 次全 0.000 | FAIL（保留为 `offline-regression-l10n6-a4-beforetouchprime.json`） |
| 修正后 | 键盘产生真实位移（首个有效 11244 ms） | **PASS（19/19）** |

未改任何运行代码，未改美术与本地化分支。

## 32. 移动端原生触屏独立复验（标签 `l10n6-a4-mobile-recheck`）

新 ZIP 上另做 3 轮、每轮独立浏览器进程、断网、冷启动：

| 轮 | 触屏首个有效输入 | 键盘首个有效输入 | 错误 |
|---|---|---|---|
| 1 | 1580 ms | 544 ms | 0 / 0 |
| 2 | 2070 ms | 821 ms | 0 / 0 |
| 3 | 1163 ms | 337 ms | 0 / 0 |

3/3 均 `operable via both native touch and keyboard`，ZIP 哈希前后一致。

## 33. 本轮需生产修复的事项

**无新增。** 两条**留给监督归档**的注意事项：

| # | 事项 | 影响 |
|---|---|---|
| 1 | `0e4498e` 起 `GameManager.crops[].crop_name` 不再被本地化（仅渲染文本被本地化） | 任何直接读 `crop_name` 的下游（如导出、埋点、题库）会拿到英文 |
| 2 | 非 ASCII 语言下元素文本被清空、改为 DOM 叠加 | 叠加层若定位失败，标签会**空白**而非未翻译；建议真机按 `overflowPx` 复核 |

分层结论（沿用，未变）：**浏览器已测**；**真实 AHA 宿主未测**（宿主语言契约属 B1–B3，本单未涉及）；
**1–2 GB 低端真机未测**。

---

# 第六轮：三维整合候选 `3d-a4`

从已验收的 `l10n6-a4`（`62b0f172…`）继续做**另一个独立包**。旧 ZIP、旧报告与既有证据全部保留未动。
**本包只做自然实景动作取证；不授予视觉验收。**

## 34. 组装：只消费已提交数据，配置做**定点文本补丁**

| 项 | 值 |
|---|---|
| 三维来源 | cane-art **`605dfb0`**（`51c5a48 → 605dfb0` 的运行期差异**只有 2 个文件**：`config.json` 与 GLB） |
| GLB | `game/files/assets/239846439/1/harvest_models_fbx.glb`，**2,392,000 B**，SHA-256 **`e69dfd73cc240d17ddd08f08fe0c69553bab646bfb3f32c27eaaf613461f31c5`** |
| 包 | `Harvest_93047_Offline_3d-a4.zip`，1,974,154 B，45 条目，SHA-256 `b26c8b5004b06bcbc0881d29d72362f62c71ba2ee299cb5225684389e0a57aa7` |
| 封包门禁 | 10/10，字节可复现 |

GLB 哈希**两处都核过**：组装出的隔离树，以及**产出 ZIP 内解出的那一条**（`zipfile` 逐条 CRC 亦通过）。

**为什么不是整文件覆盖 `config.json`**：该文件是**单行压缩 JSON**（223,751 B），
`JSON.stringify(obj, null, 2)` 会把它重写成 525,066 B —— 整文件覆盖／重序列化等于重写全文件。
因此改用**条目内定点文本补丁**（只在该 `"239846439"` 对象里替换两个值）：

```
assets.239846439.file.hash : 99c11f5b2b0cf4078129a5a93a3baf54 -> 666b5380f67165d4d5b38ac9afb744b6
assets.239846439.file.size : 1671876 -> 2392000
```

三重校验全部通过：

| 校验 | 结果 |
|---|---|
| 只有预期叶子被改动 | PASS —— 变动叶子恰为上述 2 项 |
| 合并结果与源提交对象深比较 | PASS —— 与 cane `605dfb0` 的 config **完全一致**，残留差异 0 |
| 字节长度守恒 | PASS —— base 223,751 / merged 223,751 / source 223,751 |

**与上一候选的文件级 diff：只有 2 个文件变化**（`game/config.json`、GLB），新增 0、删除 0；
11 枚图标 + `harvest-art.js` + 两个 l10n 文件 + `cane-hud.png` **15/15 逐字节一致**。
`git-blob-integrity` 5/5；两个源分支 HEAD 与工作树作业前后均未变。**未读 cane-art 任何未提交文件，未替它重做建模。**

## 35. 动作验收：8 通过 + 1 N/A（独立报告 `model-actions-3d-a4.json`）

| 动作 | 结果 | 实测 |
|---|---|---|
| 外入口启动 | PASS | 外层 index.html 在 iframe 中拉起内层 |
| 内入口启动 | PASS | 内层 `game/index.html` 正常 |
| 前进位移 | PASS | 真实按键驱动 10.6 世界单位 |
| 轮组旋转 | **N/A** | 见 §36 —— 该构建本就没有此行为，非本包缺陷 |
| 转向 | PASS | 左 +20.4°、右 −7.6°，方向相反 |
| **满仓后原生割台抬升** | PASS | 货量 **2001/2000**（FULL）、`Cutter.is_down=false` |
| 进棚卸货 + 涨余额 | PASS | 货量 2001 → 0，余额 0 → **5.0025**，已落盘 |
| 皮肤/升级切换 | PASS | `spread_level` 1 → 2，余额 5.0025 → 0.0025，**localStorage 已存 2** |
| 390×844 原生触屏 | PASS | CDP 真触事件按住 `button_up`(327,739) 位移 4.11 单位 |

**运行时实际加载的模型也已核对**：本地 HTTP 服务记录了 3 次 GLB 请求，返回字节
SHA-256 **全部等于 `e69dfd73…`**；全程 130 个请求，**0 × 404**。
所以"动作失败"若要归因，第一步已经排除"加载了别的模型"。

## 36. 轮组旋转：不是 3D 回归，而是**该构建从来就没有**

我最初的断言把"轮组旋转"当成必过项，结果 `maxQuatDelta` 恰为 **0**。为区分"回归"与"本就没有"，
写了对照探针 `qa/wheel-spin-probe.cjs`，对三个包跑同一测量：

| 包 | 运行时 GLB SHA-256 | 轮组四元数最大变化 |
|---|---|---|
| `v1` 原始基线 | `eb3edb43…` | **0** |
| `l10n6-a4`（cane `51c5a48`） | `751ee65d…` | **0** |
| `3d-a4`（cane `605dfb0`） | `e69dfd73…` | **0** |

并且 `CarMovement.instance` 只暴露 `currentSpeed`，**没有任何轮组/转子引用可绑定**。

**结论**：轮节点旋转在本构建中根本没有实现（原包文档所述"车轮只做旋转动画"指的是模型本身，
而随包脚本并不旋转轮节点）。这是**我断言写错**，不是三维重建造成的回归。已改为 N/A 并附对照证据。

## 37. 视觉验收：**未通过**（动作通过 ≠ 视觉通过 ≠ 用户可验收）

**本节是本轮最重要的结论。** 即使 §35 全绿，`3d-a4` **不是**视觉通过版本，**不是**用户可验收的新版本。

输入参考（哈希已记入报告）：
- 目标图（图2）`evidence/visual-review-20261127/approved-cane-target.png`，SHA-256 `17299abf…`
- 用户反馈图（图1）`evidence/visual-review-20261127/l10n6-a4-user-feedback.png`，SHA-256 `d3e3c3ec…`

我自己拍的 `qa/evidence/model-actions/3d-a4-rear-view.png` 印证了反馈：**能看到新的斗形与棚角，但**：

| # | 差距 |
|---|---|
| 1 | 斗内仍是**旧的小方块货堆**；目标图是**散装切段甘蔗填充** |
| 2 | 场景**仍无棕榈**；目标图称重棚旁有棕榈 |
| 3 | **没有同机位**证明完整车身与**完整房屋**与目标一致 |
| 4 | 称重棚/顶棚尚未达到目标的米白顶棚与比例 |

**硬性约束（已写入报告 `visualAcceptance.constraints`）**：

- **禁止**把程序绘制 UI（G4 的 `Daily gift` 入口及其弹窗）升格为验收界面；
- 账本、语言层与广告逻辑保持原样，旧包证据保留；
- 后续**供视觉验收的独立包**中，临时 UI 必须**禁用展示**并记录差异；
- 正式新 UI 必须走完 **需求 → 效果图 → 拆件来源 → 实景检查** 流程。

**待美术交付（本单不重做美术）**：可签入的 cargo/斗内填充资产、棕榈资产、最终称重棚/顶棚、
同机位车身与完整房屋证据。交付后在**另行一轮累计合入**，不重复建模。

## 38. 本轮需生产修复的事项

**无新增运行缺陷。** 一条**方法学修正**（我自己）：轮组旋转断言改为 N/A 并附基线对照。
两条留监督归档：§37 的视觉差距清单与 UI 约束。

---

# 第七轮：UI 绑定矩阵 + 轮组滚动改判为**待用户验收**

## 39. 轮组滚动：从 N/A 改判为**待用户验收**（与转向严格分开）

监督复核指出：**不得**把旧基线的"无滚动"沿用成最终 N/A，也**不得**用转向代替滚动。
已按此修正：

- 旧 `3d-a4` 对照报告**保持原样未改**：原运行"未观测到绕轴滚动"的事实与其余 8 项动作结果原样保留。
- 新增 `qa/wheel-roll-acceptance.cjs`，实现监督指定的协议：**采样视觉子节点的滚动局部角度、两轮、
  前进与倒车方向相反、松开静止**。它把**转向与轮轴滚动分别登记在不同字段**。
- 在冻结的 `3d-a4` 上跑该协议（两轮）：`rolling=false`、`opposite=false`、`stationary=true`
  → 裁决 **PENDING USER ACCEPTANCE**（不是 N/A，不是通过）。产物 `evidence/wheel-roll-3d-a4.json`。
- 本构建里视觉子节点与实体同名（`wheel_left`/`wheel_right` 无独立视觉子节点），已记录。
- `model-actions.cjs` 已把该项分类改为 `PENDING` 并输出 `pendingUserAcceptance`；
  另附 `wheel-spin-probe.cjs` 的基线对照，**仅作背景**，不再作为结论。

**恢复条件**：固定新 GLB 与其运行接线可用后，运行 `wheel-roll-acceptance.cjs`（两轮）
并同时运行 `model-actions.cjs` 复核**转向、割台抬升、卸货未回归**。

## 40. UI 绑定矩阵（`qa/ui-binding-matrix.cjs`，冻结 `3d-a4` 上实测）

按准入表的链条逐项登记：**界面/状态 → 真实动作处理器或数据 ID → 实际画布/三维对象 → 透明图标资源 ID → 自然触发证据**。
所有数值均**从运行实例读取**，无一处抄自效果图。

| 单元 | 对象 | 裁决 | 关键实测 |
|---|---|---|---|
| `UPG-01` | 三项升级 | PASS | `capacity_level 1 → Trunk.max_capacity 2000`（公式 2000）；`spread_level 1 → 割台碰撞 halfExtents [3,1.5,1.8]`；`speed_level 1 → 有效速度 9.333`（= 8×(1+1/6)） |
| `CROP-01` | 商店/播种/成长/HUD 作物身份 | **REVIEW** | 11 作物声明；商店 10 条按**价格阶梯**全部解析到 crop 1–10；**10 条名字全部是旧名，只有 2 条与美术规范名一致** |
| `CTRL-01` | 音量/镜头/方向/油门/倒车 | PASS | `M` 键静音 false→true；`E` 键相机位移 [84.45,−85.06]→[88.24,−88.85]；`S` 键倒车 6.28 单位 |
| `SKIN-01` | 皮肤 | **REVIEW** | 真实 skin ID=1（0 基 `current_skin=0`）；实物变体为 `harvester_01`(启用)/`02`/`03`/`04`(禁用) |
| `DATA-01` | 价格/容量/语言 | PASS | money 0、容量 2000、locale `en`、商店价格 10/30/60/140 全部来自运行实例 |

0 页面错误、0 × 404。

## 41. 两条实质发现（属 reskin/UI 归属，本单只登记不改）

### 41.1 种子商店仍显示**旧作物名**，与美术规范名不一致

按**价格阶梯**（文档 `[0,10,30,60,140,240,720,1400,2300,3000,4500]`）解析商店 10 条，与作物索引一一对应：

| 商店序 | 显示名 | 价格 | → crop_index | 该索引的美术规范名 |
|---|---|---|---|---|
| 0 | Beet | 10 | 1 | Rice |
| 1 | Cauliflower | 30 | 2 | Red Onion |
| 2 | Corn | 60 | 3 | Cotton |
| 3 | Daisy | 140 | 4 | Maize |
| 4 | Eggplant | 240 | 5 | Brinjal |
| 5 | Lavander | 720 | 6 | Green Chili |
| 6 | Lettuce | 1400 | 7 | Cabbage |
| 7 | Pumpkin | 2300 | 8 | Pumpkin（一致） |
| 8 | Soy | 3000 | 9 | Groundnut |
| 9 | Sunflower | 4500 | 10 | Sunflower（一致） |

即：**商店的图标已换成新美术，但 8/10 的名字仍是旧名**。同一作物槽在商店与美术表下显示不同名称。
按监督要求"同一作物必须指向同一个实际 crop ID 与合格图标、不按译名或显示顺序硬配"，
这属于**需返工项**（归属 reskin UI）。我用**价格阶梯**而不是名字来定索引，正是为了不按译名硬配。

### 41.2 皮肤变体实体被三维重建**改名**，旧绑定名可能失配

工厂文档记的是 `body` + `body_skin2/3/4`；实际装配后是 **`harvester_01`（启用）+ `harvester_02/03/04`（禁用）**。
任何按旧名（或按旧 GUID）寻找皮肤变体的代码/UI 都会落空。
`current_skin=0` 对应 `harvester_01` 启用，映射本身自洽。
**皮肤缩略图的取图源已明确**：这 4 个实物节点，同机位同角度，**不得用概念通用车**。

## 42. 待用户验收清单（本单结束时）

| ID | 项目 | 状态 | 说明 |
|---|---|---|---|
| `ACC-ROLL-01` | **轮组绕轴滚动** | **待用户验收** | 与转向分开；协议见 §39；阻塞于固定新 GLB 与运行接线 |
| `ACC-VIS-01` | **换皮视觉验收** | **未通过** | 斗内旧方块、无棕榈、无同机位车身/完整房屋、棚顶未定（§37） |
| `ACC-CROP-01` | 商店作物名与新图标一致 | **待返工** | §41.1 |
| `ACC-SKIN-01` | 皮肤缩略图按真实 skin ID 同机位取图 | **待办** | 源节点已确认（§41.2） |
| `ACC-AHA-01` | 真实 AHA 宿主 | **未测** | 无宿主会话 |
| `ACC-DEV-01` | 1–2 GB 低端真机 | **未测** | 无设备 |

## 43. 本轮需生产修复的事项

**无新增运行缺陷**（三维整合包动作 8 项通过 + 1 项待验）。三条属 reskin/美术归属、本单只登记：
§41.1 商店旧名、§41.2 皮肤变体改名带来的绑定风险、§37 视觉差距。
**未改旧包、未替 art 出代码。**

---

# 第八轮：全量 UI 换皮**逐屏证据架**（设计/接入不归我）

承接已获批的全量 UI 换皮逐屏 QA。**不重做三维美术、不做界面设计**（设计与接入归本地化/运营）。
本轮只交付**可复跑证据架 + 原样对照**。旧 ZIP 证据全部保留。

## 44. 交付物

| 产物 | 说明 |
|---|---|
| `qa/screen-evidence.cjs` | 按**真实触发**逐屏取证的复跑脚本 |
| `tools/screen-review-table.cjs` | 合并基线与候选，生成准入表 |
| `qa/evidence/screen-evidence-v1-baseline.json` | 基线（原包 `d7cbb7ef…`）19 个单元 |
| `qa/evidence/screen-evidence-3d-a4.json` | 候选（`b26c8b50…`）19 个单元 |
| **`qa/evidence/SCREEN-REVIEW.md`** | **逐屏对照表（13 列）+ 不可达依据 + 效果图覆盖** |
| `qa/evidence/screens/{v1-baseline,3d-a4}/` | 各 19 张实拍，**共 38 张** |

每行登记：**稳定 ID、界面族、真实触发、可达状态、效果图、基线实拍、候选实拍、视口、语言、可见/热区数、溢出、判定、退回原因**。

## 45. 覆盖与矩阵

- **视口**：`1280×800` 与 `390×844`（现有宽高视口）。
- **语言**：`en` 与 `ur`（RTL）；六语全矩阵由 `qa/l10n-locale-matrix.cjs` 另行覆盖。
- **已捕获 19 个单元**：入口首帧、HUD 空闲/田中/满仓/卸货/静音/换镜头、移动端原生触屏、升级面板、皮肤区、重置确认、种子商店、礼物面板。
- 三个会话：桌面 en 全路线、移动 en、桌面 ur。
- **38/38 张均为真实触发所得**，无一处摆拍或注入状态；0 页面错误、0 × 404。

## 46. 不可达状态（附依据，不凑数）

| ID | 界面族 | 依据 |
|---|---|---|
| `PLANT-01` | 播种面板 | 本轮会话未驶入空田，面板未打开（继续跑可捕获） |
| `GROW-01` | 成长面板 | 同上，成长面板未打开 |
| `AHA-01` | 真实 AHA 宿主壳 | 本机无宿主会话；厂商 SDK 断网按设计被阻断 |
| `ADS-01` | 真实广告态（激励/插屏/横幅） | 无供应商凭据与可信适配器，只能观测离线拒绝态 |
| `LEVEL-01` | 后续关卡模板 | 8 个模板仅在 `launch.playcanvas.com` 调试 L 键可达，非上线路径 |
| `L10N-ALL` | 六语画布 | 本架只取 en/ur；六语见 `l10n-locale-matrix` |
| `DEV-01` | 1–2 GB 低端机布局 | 无设备，按 `DEVICE-EVIDENCE-CHECKLIST.md` |

## 47. 政策落实（写进表头与脚本）

- **先有效果图，再接入**：`效果图` 列按界面族绑定已获批图（15 个映射）；为空即表示该屏尚无获批图，**不得先行接入**。
- **技术通过不等于视觉通过**：脚本与表头都声明只登记证据、**不授予视觉验收**；`visualAcceptance: NOT_GRANTED`。
- **程序绘制 UI 不入验收界面**：礼物面板一行的触发注明"programmatic UI - not an acceptance interface"。
- **真实触发起步**：所有状态都靠真实驾驶/按键/触屏到达；`TRIGGER()` 从场景读取触发区世界坐标再驶入。
- 判定为 `REVIEW` 的唯一条件是**实测文本溢出**；本轮 19 个单元溢出均为 0。

## 48. 本轮需生产修复的事项

**无。** 本轮是证据基建，未触碰任何运行代码、UI 或美术。待本地化/运营按屏接入后重跑本架即可产出对照。

---

# 第九轮：作物绑定修复累计合入 + 启动页候选登记 + RESET 误捕修正

## 49. 新独立包 `cropfix-a4`（累计合入 localization `b4569d4`）

| 项 | 值 |
|---|---|
| 包 | `Harvest_93047_Offline_cropfix-a4.zip`，1,978,764 B，46 条目 |
| SHA-256 | `aaf121086cc82f90ae65a63223d1b63f02c5f133c4e47341930c000be2717c01` |
| 保留 | 3d-a4 的三维 GLB（`e69dfd73…`）、11 图标、六语、运行模型、旧回归全部保留 |

**按 Git `game` 路径 diff 取所需修复文件**（`0e4498e → b4569d4`）：
`game/harvest-crop-bind.js`（新）、`game/harvest-l10n.js`（改）、`game/index.html`（改）。

**入口加载顺序按源确认**（`harvest-crop-bind.js` 头注释原文：
"load this file before harvest-l10n.js so the order is bind -> translate"），最终为：

```
harvest-g4.js → harvest-art.js → harvest-l10n-strings.js → harvest-crop-bind.js → harvest-l10n.js
```

**G4 语言桥按"未应用补丁"处理**：`harvest-g4-i18n.js` 与 `harvest-g4-strings.js` 存在于该提交，
但**该提交自己的 `game/index.html` 没有引用它们**（已核实为空），故**不当作运行改动、不注入标签**，
并在清单中记为 `shippedButNotReferenced`。工具已改为**从分支自己的 index.html 推导应接入集合**，
以后同类情况自动按此处理。

与 3d-a4 的文件级 diff：**恰好 2 改 1 增**（`harvest-l10n.js`、`index.html` 改；`harvest-crop-bind.js` 增），
其余 14/14 逐字节一致。断网回归 **PASS**：286 请求全 200、**0 × 404**、色键 0% 残留。

## 50. 作物集成 QA（`qa/crop-binding-qa.cjs`）——修复实际生效

| 检查 | 结果 | 实测 |
|---|---|---|
| `CROP-BIND-01` 模块装载 | PASS | `HarvestCropBind` present + enabled |
| `CROP-BIND-02` 免费 0 vs 付费 1–10 | PASS | 商店作物索引恰为 **1–10**，**0 不在商店内** |
| `CROP-BIND-03` 显示 = 实际 crop ID | **PASS** | **10/10** 条标签等于**实时作物表**名称（例如槽位 1 已从 "Beet" 变为 **"Rice"**） |
| `CROP-BIND-04` 每条有图标 sprite | REVIEW | 11 条未解析出 sprite id（模块 `report()` 该字段口径待确认，非画面缺陷） |
| `CROP-BIND-05` 图标资源 | PASS | 11/11 为 128×128 运行时去底纹理 |
| `CROP-BIND-06` 真实购买 | REVIEW | 本轮未驶入购种触发区（需在下一批补） |
| `CROP-BIND-07` 真实播种/成长 | REVIEW | 播种面板未打开（见 §53） |

**上一轮 §41.1 的"商店旧名"问题已被此修复关闭**：商店标签现在与实时作物表一致。

## 51. 启动页（boot-v2）候选：**登记为待合入，未应用**

- 位置：`working/reskin/generated/20261127-ui-all/boot-v2/`
- `manifest.json`（SHA-256 `f50f73cb…`）声明 **baseCandidateSha256 = `b26c8b50…`**，即正是我的 `3d-a4`
- 4 个切图：`ui/boot-v2/backdrop.webp`、`load-fill.png`、`load-track.png`、`skin.css`；
  另保留原生 loader 的 sprout PNG；风格源 `ui_mock_07_boot-loading.png`
- `browser-evidence.json`（SHA-256 `c15c71df…`）自报 PASS，两个视口、真实 preload 事件

**监督本机在固定 3d-a4 上的独立试装结果（390×844 / 1280×800 两路真实 preload 0→100、
4 个资源 HTTP 200、无 pageerror、进入原生控件均通过）已记录，但按要求
不作为最终累计包结论。** 本轮**未把 boot-v2 并入任何包**。

## 52. RESET-01 误捕修正 + 效果图替换

- **旧误捕保留并标注**：`fa30835` 批次的 `RESET-01` 实拍其实是升级/皮肤同窗，弹窗未出现。
  该事实已写入表的"退回原因"列（`MIS_CAPTURE`），新图绑定新候选哈希，不覆盖旧证据。
- **修正后的真实路径**：点击升级面板内的 reset 按钮 → **先断言** `UpgradeScreen/reset_progress_popup`
  与其自身三个控件（`button_yes` / `button_no` / `close_button`）**在层级中可见** → 才截图。
  实测两视口均 `popupEnabled=true, yes/no/close=true`。
- **安全**：只在一次性会话里验证 **No 与 X 不清档**，**从不按 Yes**（报告含 `resetSafety.yesNeverPressed: true`）。
- **效果图替换**：`RESET-01` 现引用**专用** `ui_mock_06_reset-confirmation.png`，
  不再旁引只含升级主窗的 03 稿。节点实景参考仍可用 `localization/checks/market-evidence/upgrade-bn.png`
  （含警告三角、确认句、Yes/No、X；SHA-256 前缀 `865064ae…`）。

## 53. 仍待补：PLANT / GROW

两个视口都仍未捕获到播种与成长面板：本轮路线是"驶过田块"，而面板由
**清空地块后**（`plot.onComplete()` → `PlantScreen.show`）或**进入未种植地块**触发。
已尝试在满仓时就地捕获仍未见面板，故按实记录为**不可达 + 依据**（旧依据与新依据都留在表里），
下一批改为精确驶入未种植地块中心或先清空一块地再捕获。**未重复执行已测 QA。**

## 54. 本轮需生产修复的事项

**无新增运行缺陷。** 一件归属提醒：`HarvestCropBind.report()` 未返回 sprite id 字段口径，
建议本地化侧确认该字段名（我按 `iconSpriteId` 读取，得到 0/11），以便把 `CROP-BIND-04` 转成 PASS。

---

# 第十轮：独立性能与包体验收（固定 v132 基准）

职责：11 月 30 日七项返工的**第 6 条**，以及**各开发分支合入时的独立性能、包体验收**。
唯一写入路径 `dsh-work/offline-qa`，分支 `codex/harvest-offline-qa`。

## 55. 固定 v132 基准（已核对哈希）

| 项 | 值 |
|---|---|
| ZIP | `loaded-scene-alignment-v132/Harvest_93047_loaded_scene_alignment_v132_local.zip` |
| SHA-256 | **`cb934da7fdbe3bd39d985f6c4f1d660cdd81da8efa90f54615ec36152437fc6a`**（与监督给定值一致） |
| 大小 | 7,217,892 B = **6.884 MiB** ≤ 10 MB；未压缩 15,168,921 B；297 条目 |

新增工具（均可复跑）：

- `tools/package-audit.cjs` —— 静态包体审计：`size-budget-10mb`、`both-entrypoints`、
  `no-development-material`、`no-absolute-or-unsafe-path`、`crc-integrity`、`reproducibility`。
  **v132 六项全 PASS**（297 条目逐条 CRC 复读；两份独立读取一致；无 dev/效果图命中 4 类模式）。
- `qa/runtime-budget.cjs` —— 运行期预算：断网完整性、启动首个有效操作、帧时间/FPS/DrawCall/三角面、
  WebGL renderer 分层、JS 堆峰值、稠密田块、前后台恢复、快速连续按压。产出 JSON + 原始 log。
- `tools/package-diff.cjs` —— 包级 diff（条目级 sha256 + 字节增量），用于合入候选的独立验收。

## 56. 运行期预算：v132 两轮独立测量

| 门禁 | 结果 | 实测（第 2 轮 / 第 1 轮） |
|---|---|---|
| `size-budget-10mb` | PASS | 6.884 MiB ≤ 10 MB |
| `offline-no-external-requests` | PASS | 独立运行**零**非环回请求 |
| `no-missing-runtime-assets` | PASS | 135 请求，**0 × 404** |
| `startup-first-effective-operation` | PASS | ready 1973 ms / 2517 ms；ticking 2446 / 3020 ms；**首个有效操作 6291 / 7496 ms** |
| `frame-time-idle` | **REVIEW** | avg 166.6 / 177.9 ms，p95 214.1 / 218.2 ms（**6.0 / 5.6 fps**）|
| `dense-field-frames` | PASS | 最稠密地块 area 4545、reached=true；avg 164 / 156 ms，p95 183 / 191 ms |
| `ram-js-heap-peak` | PASS | 峰值 **49.7 / 48.0 MiB** |
| `background-foreground-recovery` | PASS | frozen→active 支持，帧继续推进，余额与货量保持不变 |
| `rapid-consecutive-presses` | PASS | 40 次 / 186 ms，**0 新页面错误**，仍可响应 |
| `graphics-tier-labelled` | PASS | renderer = ANGLE SwiftShader → **记为软件 WebGL** |

**合计 9 PASS / 1 REVIEW / 0 FAIL。**

两点必须如实标注：

1. **帧时间是软件 WebGL（SwiftShader）数值**，不是真机或硬件 GPU 数值，
   因此 `frame-time-idle` 记 **REVIEW**（非失败），并且**硬件 GPU 单独记为未验证**。
2. **稠密田块的帧是"稠密场景行驶"而不是"实际收割"**：货量 725 → 725 / 730 → 730 未变化，
   门禁文案已明确写出 `dense-scene traversal, NOT proven cutting`。要拿到"切割中"的帧，
   下一批需先割台放下并真的跨过成熟行。

## 57. 逐项未验证（无设备/无宿主，按要求逐条记）

| 项 | 状态 | 依据 |
|---|---|---|
| 真实 AHA 宿主（含宿主内点击→首个有效操作 ≤7 s） | **未验证** | 无宿主会话 |
| 1–2 GB 低端真机（触屏手感、峰值内存、帧耗时、后台恢复） | **未验证** | 无设备 |
| 硬件 GPU（非 SwiftShader）帧与 DrawCall | **未验证** | harness 只暴露软件 WebGL |

浏览器软件 WebGL 的结果**单独一栏**，不外推为上述任何一项。

## 58. v133 只作差异与负例（未做整包验收）

`tools/package-diff.cjs` 的条目级 diff（v132 → v133）：

| 项 | 值 |
|---|---|
| 压缩增量 | **+3,320 B**（7,217,892 → 7,221,212） |
| 新增 | `game/harvest-ui-interaction.js`（8,506 B）、`game/harvest-ui-interaction.css`（1,212 B） |
| 修改 | `game/harvest-hud-placement.js`（−150 B）、`game/harvest-ui-skin.js`（+144 B）、`game/index.html`（+122 B） |
| 删除 | 0 |
| v133 SHA-256 | `fb2a1cb505e6c98a37b162be322105dd9f653fc6f5ab41245d00cee6a27e4dee` |

**用户已检出的三个负例（作为合入候选的必查项，本轮不在 v133 上做整包验收）**：

1. 仓量百分比与部分作物徽章挤碰；
2. 弹窗缩放导致**短横屏 CTA 不足 44 px**。

下一批在正式合入候选上按这三条复查：徽章/百分比的元素矩形是否重叠、
短横屏下 CTA 的**热区**矩形宽高是否均 ≥44 px（用元素 `screenCorners` 实测，不靠目测）。

## 59. 产出与边界

- 脚本：`tools/package-audit.cjs`、`tools/package-diff.cjs`、`qa/runtime-budget.cjs`。
- 报告 + 原始 log：`qa/evidence/package-audit-v132-baseline.json`、
  `runtime-budget-v132-baseline.json` / `.log`、`package-diff-v132-vs-v133.json`。
- **未改其他四条开发线的生产文件；未发布；未用旧分支覆盖现行包。**
- 开发素材与效果图留在包外（`no-development-material` PASS）；
  报告另记 `neverRequestedDuringThisRun`，供"仅发布需要资源可随包"核对。

---

# 第十一轮：第 7/8 条固定候选 v135 的框架差异与性能复核

## 60. 候选核对（用户给定值完全一致）

| 项 | 值 |
|---|---|
| 包 | `shed-sun-repair-v135/Harvest_93047_shed_sun_repair_v135_local.zip` |
| 字节 | **7,218,822**（与用户给定一致，仍 ≤10 MB） |
| SHA-256 | **`a4cacc9184a77e65672b000a4f48bbb468e316b211d98eba060882269f473e43`**（一致） |

**只读**：未改候选、未发布、未动其他开发线。

## 61. 非运行框架差异（v132 → v135）

包级 diff：**+930 B 压缩**（7,217,892 → 7,218,822）；**新增 1、修改 3、删除 0**。

| 类别 | 变化 | 核对结论 |
|---|---|---|
| cubemap 贴图 | 新增 `files/assets/240319490/1/sky-sun-west.png`（927 B） | 与"64×64 同分辨率 cubemap 替换一面"一致 |
| `config.json` | 18 个叶子：`assets.239846399.data.textures[1]` `239846398 → 240319490`；`assets.240319490` 新增 16 个叶子；`assets.239846439.file.hash` 变 | **只改了 cubemap 的第 1 面**与 GLB 句柄 |
| `2277227.json` | **仅 2 个叶子**：光实体 `3b4d7bf1…` 的 `rotation[0]` 45 → 75.1587、`rotation[1]` 57.75 → 72.7748 | **只改现有方向光角度** |
| GLB | 字节数不变（5,913,280）但哈希变 | 第 7 条木桩缺面修复 |

**离线逐面核对（6 个面全部解码）**：

| 面 | v132 | v135 |
|---|---|---|
| 0 | skybox.png 64×64 | skybox.png 64×64（同 sha） |
| **1** | skybox.png 64×64 | **sky-sun-west.png 64×64（唯一替换）** |
| 2 | sky-zenith.png 64×64 | sky-zenith.png 64×64（同 sha） |
| 3 | sky-nadir.png 64×64 | sky-nadir.png 64×64（同 sha） |
| 4 / 5 | skybox.png 64×64 | skybox.png 64×64（同 sha） |

六面**分辨率全部 64×64 不变**，其余五面**逐字节相同**，且每个面 `file.size` 与包内实际字节一致。

## 62. 运行期复核（同一流程，两包同口径同机）

| 指标 | v132 | v135 | 差 |
|---|---|---|---|
| **场景灯数** | **1** | **1** | 0 |
| 灯型 / 强度 | directional / 1 | directional / 1 | 同 |
| **灯旋转** | [45, 57.75, 0] | [75.159, 72.775, 0] | **已按第 8 条改变** |
| **灯 castShadows** | **false** | **false** | **未启用阴影** |
| cubemap 运行时 | 64×64、faces[1]=239846398 | 64×64、faces[1]=**240319490** | 一面替换 |
| **绘制调用（空闲）** | **80.94 /帧** | **81.70 /帧** | **+0.76** |
| **绘制调用（稠密田块）** | **105 /帧** | **102 /帧** | **−3** |
| 启动 ready | 1836 ms | 2741 ms | 噪声（v132 自身两轮 1836/2517） |
| **启动首个有效操作** | **6152 ms** | **6208 ms** | **+56 ms** |
| 空闲帧 avg | 177.28 ms | 178.02 ms | +0.74 ms |
| 稠密田块帧 avg | 173.1 ms | 151.74 ms | −21 ms |
| JS 堆峰值 | 48.0–49.7 MiB | 47.8 MiB | ~同 |
| 前后台恢复 | PASS | PASS | — |
| 快速连续按压 | PASS | PASS | — |

两包均 **11 PASS / 1 REVIEW / 0 FAIL**（REVIEW 为软件 WebGL 下的空闲帧时间）。

**结论**：第 8 条的"换一面太阳 + 改灯角"**性能中性** —— 灯数仍为 1、**绘制调用几乎不变**、
**未启用阴影**、启动与帧成本差异都在轮次噪声内。绘制调用用**直接挂钩 WebGL draw 调用**计数，
不依赖引擎自报统计，因此跨包可比；**帧时间不复用该可比性**（软件光栅化会放大帧耗时）。

## 63. 本机与真实设备证据分别记录

| 层 | 状态 | 依据 |
|---|---|---|
| **本机浏览器（软件 WebGL / SwiftShader）** | **已测** | 本报告全部数值 |
| 硬件 GPU | **未验证** | harness 只暴露 SwiftShader |
| **真实 AHA 宿主** | **未验证** | 无宿主会话 |
| **2–3 GB RAM 低端真机** | **未验证** | 无设备；口径已更新为用户最新指定的 2–3 GB 机型 |

## 64. 本轮边界

未改候选、未发布、未动其他开发线；开发文件全程只读。
产物：`qa/evidence/runtime-budget-v135-shed-sun.json` / `.log`、
`package-diff-v132-vs-v135.json`，以及更新后的 `qa/DEVICE-EVIDENCE-CHECKLIST.md`（C 节口径）。
**等待监督提供正式合入候选后再做同包复验。**

---

# 第十二轮：v133 三个负例转实测门禁的尝试 —— **未通过自验证，故不作为验收门禁**

在等正式合入候选期间，先把 v133 的三个负例做成了实测门禁脚本 `qa/ui-fit-gates.cjs`
（矩形一律取元素自身 `screenCorners`，不靠目测；视口含 `390x844 / 640x280 / 560x250 / 1280x800`，
其中后两者为短横屏）。**结果：三条门禁都没能站住，我按实记为"未验证"，不冒充通过。**

## 65. 为什么不能把它们当门禁（自验证失败）

| 门禁 | 表面结果 | 自验证结论 |
|---|---|---|
| `FIT-01` 仓量百分比 × 作物徽章重叠 | 144 处重叠（每视口 36，全部是 `"0%" × HarvestCropDisc`） | **不具区分力**：**固定 v132 基线上出现完全相同的 144 处**，说明这是"标签画在自己的圆盘上"的既定叠层，**不是** v133 的碰撞缺陷 |
| `FIT-02` 短横屏 CTA ≥44 px | 无违规 | **虚过**：短横屏根本没有量到任何 CTA |
| `FIT-03` 任意视口控件 ≥44 px | 无违规 | **虚过**：四个视口**总共量到 0 个可交互控件**，门禁从未真正校验过一个 CTA |

脚本已把这些门禁改名为 `PROVISIONAL-*`、输出 `verdict: PROVISIONAL - NOT VALIDATED`、
并置 `provisional.validated = false`；**provisional 不再以非零码失败流水线**。
报告里同时写明 `notDiscriminating` / `neverExercised` 两条原因。

## 66. 失败的两个技术原因（供下一批修正）

1. **面板阶段从未打开**：报告每个视口的 `stages` 只有 `hud` 一项。
   我按名字找 `UpgradeArea` / `BuySeedArea` 触发实体，**该构建里取不到**，于是阶段列表为空、
   只有冷启动那一刻被测量。**而弹窗缩放缺陷只可能在面板打开时出现**。
2. **可交互标记取不到**：`element.useInput` 与实体 `button` 组件在该构建的 HUD 上都为假，
   所以 `interactive` 恒为 0。**≥44 px 规则因此从未被真正执行。**

## 67. 要把它们变成真门禁，需要（已写入报告的 `neededToValidate`）

1. 找到该构建里真正的触发实体名（或直接读 `UpgradeScreen` / `ShopScreen` 实例自身的 enable 标志），
   让 upgrade / shop / 弹窗阶段**实际打开**；
2. 搞清该构建里 CTA 的可交互判定方式（当前 `useInput` / `button` 都是空）；
3. **按用户看到缺陷的那个状态**取样并做**同状态跨包对照**，而不是冷启动比几何。

## 68. 本轮结论与边界

- **没有新增生产缺陷**；本轮**没有改动候选**，也没有动其他开发线。
- 三条门禁保持 **未验证**，不得计入正式合入的通过条件；等监督给正式候选、并补齐上述三项后重做。
- 产物：`qa/ui-fit-gates.cjs`、`qa/evidence/ui-fit-gates-v132-baseline.json`、
  `ui-fit-gates-v133-fit-feedback.json`、`ui/fit/*.png`（4 视口实拍，两包各一套）。

> 教训与第七轮同一类：**门禁全绿也可能是假的**。FIT-02/03 的"PASS"是量了 0 个控件得到的，
> 所以本轮宁可把它们标成未验证，也不交一份看着通过的报告。

---

# 第十三轮：v141 固定候选独立复核（差异 / 离线包体 / 性能）

分支 `codex/harvest-offline-qa`。生产候选全程**只读**，未改设备、未发布。

## 69. 固定哈希（均已核对一致）

| 项 | 值 |
|---|---|
| **v141（本轮对象）** | `plant-assets-interaction-v141/Harvest_93047_plant_assets_interaction_v141_local.zip` |
| v141 SHA-256 | **`9719c282828bcd786fc701b925743f1ada436474dd9f6a63c4c0e2d123fd23d8`** ✓ |
| v141 字节 | **6,366,462** ✓（= 6.072 MiB，≤10 MB） |
| v140（对照） | `cargo-readability-v140/…v140_local.zip`，SHA `083d6cce06ee88760806795f38658dd23ea4bbccb1fd6be156dfab4891864651`，6,340,196 B |

## 70. 差异复核：与预期**逐项吻合**

包级 diff v140 → v141：**+26,266 B 压缩**；**新增 2、修改 12、删除 0**。

| 预期 | 实测 | 结论 |
|---|---|---|
| 只新增动效 JS/CSS | `game/harvest-ui-interaction.js`(15,185 B) + `.css`(3,037 B) | ✅ 新增恰为这 2 个 |
| 合入入口 2 个引用 | `game/index.html` 2320 → 2442 B（+122） | ✅ |
| 9 张播种成长切图写回 | `game/ui/plant-grow/v41/` 下**恰好 9 个** `.webp` 变化（grow-frame / plant-row / plant-title / plant-frame-tall / grow-row / plant-button / close / grow-title / plant-frame） | ✅ |
| 写回 240319480 Atlas | `240319480/1/native-panel-art.webp` 1,013,804 → 1,029,340 B（+15,536） | ✅ |
| config 仅更新同图集哈希/大小 | **config 叶子变化恰为 2 个**：`assets.240319480.file.hash`、`.size`；**其余 config 内容一字未动** | ✅ |
| **图集坐标不变** | Atlas 240319480 在 v140/v141 **都是 68 帧，且 `identicalFrames=True`**（帧矩形逐帧相同） | ✅ |

即：切图内容是**原位替换**，没有动图集布局。

## 71. 离线包体与性能（v141）

静态审计 **6/6 PASS**：大小 6.072 MiB ≤10 MB、双入口、无开发素材、路径安全、300 条目 CRC 复读、可复现。

运行期预算 **11 PASS / 1 REVIEW / 0 FAIL**（REVIEW 仍为软件 WebGL 下的空闲帧时间）：

| 指标 | v141 | v132（基准） | v135 |
|---|---|---|---|
| 首个有效操作 | **6472 ms**（ready 2204 / ticking 2580） | 6152 ms | 6208 ms |
| 绘制调用·空闲 | **80.27/帧** | 80.94 | 81.70 |
| 绘制调用·稠密田块 | **103/帧** | 105 | 102 |
| 空闲帧 avg / p95 | 200.3 / 226.7 ms | 177.3 / 213.9 | 178.0 / 200.7 |
| JS 堆峰值 | 47.4 MiB | 47.4–49.7 | 47.8 |
| 请求数 / 404 | 138 / **0** | 135 / 0 | 136 / 0 |
| 前后台恢复 / 快速按压 | PASS / PASS | PASS | PASS |

**新增的两个动效文件没有带来绘制调用增长**（空闲与稠密田块都与 v132/v135 同级）。

**一条待确认的差异观察**：`cubemap` 探针在 v132/v135 读到 **64×64**，在 v141 读到 **128×128**（六面 id 未变）。
本轮只记录现象，**未下结论**；若 v141 并非预期改动，需要本地主持人在视觉线上确认图集/立方图分辨率是否符合预期。

## 72. 设备与分层（按要求逐条标注）

**ADB 只读属性核对**（未改设备）：

| 串口 | model | device | fingerprint | boot_id | MemTotal |
|---|---|---|---|---|---|
| `127.0.0.1:7555` | 24031PN0DC | aurora | Xiaomi/aurora/aurora:12/V417IR/2721:user/release-keys | `131fa199-…dec2` | 12,273,112 kB |
| `emulator-5554` | 同上 | 同上 | 同上 | **同上** | **同上** |

**两条串口是同一个设备**（boot_id 完全相同 ⇒ 同一内核实例），且 MemTotal ≈ **11.7 GB**、
`ro.build.characteristics=nosdcard` —— 这是**模拟器**，**不是用户指定的 2–3 GB 真机**。

| 层 | 状态 | 说明 |
|---|---|---|
| 本机软件浏览器（SwiftShader） | **已测** | 第 71 节全部数值，**仅作实验室证据** |
| **模拟器**（`emulator-5554` / `127.0.0.1:7555`，同一设备） | **本轮未完成烟测** | 设备已识别且可用；**离线烟测未在本轮执行完**（写明，不冒充已做） |
| 真 **2–3 GB RAM 手机** | **待验收** | 当前环境是模拟器，不构成该层证据 |
| **真实 AHA 宿主** | **待验收** | 无宿主会话 |

## 73. 适配门禁

按派工要求**只在实际打开面板、并量到输入节点后才算执行**。本轮未执行该项：
第十一轮的 `qa/ui-fit-gates.cjs` 已自证**不具区分力/虚过**（0 个可交互控件被量到），
因此本轮**不产出 44 px 与布局结论**。下一批按 `checks/fit-numbers` 分支已验证路径重做，
并把 **44 px 结果**与**布局结果**分列。

## 74. 结论与产物

- **v141 独立复核：差异与预期逐项吻合；离线包体与性能门禁通过**（静态 6/6、运行期 11 PASS + 1 REVIEW + 0 FAIL）。
- 生产候选与 v140 全程只读；未改设备、未发布。
- 报告路径：
  - `qa/evidence/package-diff-v140-vs-v141.json`
  - `qa/evidence/package-audit-v141-plant-assets.json`
  - `qa/evidence/runtime-budget-v141-plant-assets.json` / `.log`

---

# 第十四轮：v147 独立本机离线审计与预算复核

生产候选全程只读；未改设备、未发布；**未重复跑旧包**（v141 及更早的结果沿用，不重跑）。

## 75. 固定哈希（均已核对一致）

| 项 | 值 |
|---|---|
| **v147** | `balance-and-plant-motion-v147/Harvest_93047_balance_and_plant_motion_v147_local.zip` |
| v147 SHA-256 | **`018f34fe95f4a99e8b982e22aa2d502b02390e7488dfa67d3f4d745e2a286f0e`** ✓ |
| v147 字节 | **6,392,084** ✓（6.096 MiB） |
| v146（直接基准） | SHA `5c3bf06c9cd7c18b3b6aaa4575878b406530589408e38ddccb8faca46b3d7b6a`，6,391,713 B |

## 76. 差异复核：与预期**完全一致**

包级 diff v146 → v147：**+371 B**；**新增 0、删除 0、修改 2**（两包同为 304 条目）。

```
~ game/harvest-plant-grow-skin.js   22,464 -> 23,095  (+631)
~ game/harvest-ui-skin.js           81,283 -> 81,822  (+539)
```

即"**只有 harvest-ui-skin.js 与 harvest-plant-grow-skin.js 变更，其他均从同一固定包继承**"得到证实：
其余 302 个条目**逐字节相同**。

## 77. 离线审计与预算

**静态审计 6/6 PASS**：6.096 MiB ≤10 MB、双入口、无开发素材、路径安全、**304 条目逐条 CRC 复读**、可复现。

**运行期 11 PASS / 1 REVIEW / 0 FAIL**（REVIEW 仍为软件 WebGL 下的空闲帧时间）：

| 指标 | **v147** | v141 | v135 | v132 |
|---|---|---|---|---|
| 首个有效操作 | **6473 ms**（ready 2128 / ticking 2577） | 6472 | 6208 | 6152 |
| 绘制调用·空闲 | **80.94/帧** | 80.27 | 81.70 | 80.94 |
| 绘制调用·稠密田块 | **106/帧** | 103 | 102 | 105 |
| 空闲帧 avg / p95 | 178.4 / 206.5 ms | 200.3 / 226.7 | 178.0 / 200.7 | 177.3 / 213.9 |
| 稠密田块帧 avg / p95 | **150.3 / 165.1 ms** | 167.3 / 186.8 | 151.7 / 169.6 | 173.1 / 197.0 |
| JS 堆峰值 | **40.2 MiB**（四包最低） | 47.4 | 47.8 | 48.0–49.7 |
| 请求 / 404 | 142 / **0** | 138 / 0 | 136 / 0 | 135 / 0 |
| 前后台恢复 / 快速按压 | PASS / PASS | PASS | PASS | PASS |

**结论：v147 无绘制调用、启动或帧成本回归**；堆峰值反而更低。
仍然：零非环回请求、单灯无阴影。

**cubemap 观察已稳定**：v141 与 v147 都读到 **128×128**（v132/v135 为 64×64），
六面 id 未变 ⇒ 这不是 v141 的偶发现象，是**构建层面既成事实**，建议视觉线据此确认是否符合预期。

## 78. 真实状态链（`qa/model-actions.cjs`，真实触发）

**6 通过 / 2 未过 / 0 待验**：

| 动作 | 结果 |
|---|---|
| 外/内入口启动 | PASS |
| 前进位移 | PASS（12.44 世界单位） |
| 转向 | PASS（左 −7.06° / 右 +11.93°，方向相反） |
| **满仓割台抬升** | PASS（2005/2000，`Cutter.is_down=false`） |
| 390×844 原生触屏 | PASS（位移 8.72 单位） |
| **进棚卸货涨余额** | **FAIL**：货量 2005→2005、余额 0→0、**`shed trigger=false`** |
| 皮肤/升级切换 | **FAIL**：面板可见但 `canPay=false`（余额为 0） |

**两处未过同源，且指向我的路线而不是产品**：`shed trigger=false` 说明**车没进卸货触发区**，
于是一分钱没有，升级自然付不起——第二项是第一项的级联。
旁证：本机主持人**已在本轮 v147 上取到 20 组余额证据**，说明经济链路本身可用。
因此按证据范围记为"**本次路线未抵达、待本机主持人/下一批复核**"，**不宣称 v147 经济链回归**。

## 79. 轮组绕轴滚动：**已实装**，长期挂起的 `ACC-ROLL-01` 取得实质进展

v147 上出现 **4 个轮节点**（新增 `wheel_rear_left` / `wheel_rear_right`），
按两轮协议实测（`qa/wheel-roll-acceptance.cjs`）：

| 轮 | 前进 | 倒车 | 松开 |
|---|---|---|---|
| 1 | 0°（未注册） | ∓25.66° | ∓51.45° |
| 2 | **+100.81°** | **−52.88°** | +6.81° |

- **滚动已实现**（此前各包为 0）——`harvest-wheel-motion.js` 生效。
- 第二轮**前进与倒车方向相反**成立（±100.81 / ∓52.88）。
- **"松开即静止"未成立**：松开后仍有 −51.45° / +6.81°。原因是我的判据假设瞬间停止，
  而车辆有动量（`linearDamping 0.25`），松开后继续溜滑是**物理正确行为**。
  ⇒ **判据需改为"减速到静止"并给settle窗口**，不能当作产品缺陷。

**裁决仍为 PENDING USER ACCEPTANCE**，但性质变了：从"未实现"变为"**已实现，验收判据待修正**"。

## 80. 设备与分层（环境无变化，不重复探测）

沿用上一轮只读核对结论：`127.0.0.1:7555` 与 `emulator-5554` **boot_id 相同 ⇒ 同一设备**；
MemTotal ≈ **11.7 GB**、`characteristics=nosdcard` ⇒ **模拟器**（非 2–3 GB 真机）。本轮未改设备、未装包。

| 层 | 状态 |
|---|---|
| 本机软件浏览器（SwiftShader） | **已测**，实验室证据 |
| **模拟器**（同一设备，≈11.7 GB） | 设备类型与内存已标注；离线烟测仍未执行 |
| 真 **2–3 GB RAM 手机** | **待验收** |
| **真实 AHA 宿主** | **待验收** |

## 81. 本轮结论与产物

- **v147 独立复核：差异与预期完全一致；离线包体与预算门禁通过**（静态 6/6、运行期 11 PASS + 1 REVIEW + 0 FAIL）。
- 真实状态链 6/8 通过，两处未过**同源且证据指向路线未抵达**，已按证据范围标注、不升级为产品结论。
- 轮组滚动从"未实现"推进到"已实现、判据待修正"。
- 报告路径：
  - `qa/evidence/package-diff-v146-vs-v147.json`
  - `qa/evidence/package-audit-v147-balance-plant-motion.json`
  - `qa/evidence/runtime-budget-v147-balance-plant-motion.json` / `.log`
  - `qa/evidence/model-actions-v147-balance-plant-motion.json`
  - `qa/evidence/wheel-roll-v147-balance-plant-motion.json`

---

# 第十五轮：实玩轻微卡顿定位（返工并行 C）—— **未能归因到产品，故不出补丁**

基线 v157 `crop-disc-rim-v157`，SHA-256
**`94835de3c9f6947427df578fe7778624b2e782655d384fec93cb48a09f494f2d`** ✓（6,393,196 B，**已核对**）。
差分对照 v154 `crop-pod-silhouettes-v154`（即现行 8954 端口所服务的包，已从进程命令行确认）。
**未改动主管端口 8954/8957，未推送、未部署**；自建独立端口 **8961 / 8962** + 隔离上下文与测试存档。

## 82. 方法与分段

新脚本 `qa/stutter-trace.cjs`：同会话同画幅同路线，按
**idle → straight-line → harvest-start → continuous-harvest → cargo-growth** 分段；
每段记录有效帧数、frame time p50/p95/p99、长帧频率、GL 绘制调用（直接挂钩计数），
并用 CDP CPU Profile 取该段自耗时最高的函数作为归因证据。
另做 **v157 中裁剪渲染 A/B**：在**页面内**把 stubble / crop / cargo 共 **14 个节点** `enabled=false`
再测同样分段 —— **真实收割与货仓计数完全没动**（车照割、斗照涨）。

## 83. 实测

| 分段 | v157 p50 / p95 | v154 p50 / p95 |
|---|---|---|
| idle | 200.6 / 2554.8 ms | 31.7 / 1417.7 ms |
| straight-line | 204.5 / 588.1 ms | 210.7 / 579.0 ms |
| harvest-start | 141.6 / 151.4 ms | 166.7 / 178.6 ms |
| continuous-harvest | **152.8 / 180.5 ms** | 180.8 / 201.4 ms |
| cargo-growth | 179.0 / 186.9 ms | 168.7 / 182.8 ms |

渲染器：`ANGLE (SwiftShader)`，DPR 1，画布 1280×800 —— **软件 WebGL**。

**三条关键判定**：

1. **中裁剪渲染被排除**。A/B 隐藏 14 个节点后
   continuous-harvest 的 p95：v157 `180.5 → 192.3 ms`、v154 `201.4 → 176.7 ms`
   —— **变化方向相反且都在噪声内**，绘制调用也几乎不动（89.6 → 86.6 / 82 → 61）。
   ⇒ **作物茬与车斗网格重建不是卡顿来源。**
2. **没有 JS 热点**。CPU Profile 自耗时首位在两包、所有分段都是 **`(idle)` 96–98%**，
   即收割期间主线程 JS 基本空闲 ⇒ 成本在**光栅化侧**，而这正是 SwiftShader 会极度放大的部分。
3. **v157 相对 v154 无退化**：continuous-harvest 的 p95 反而是 180.5 vs 201.4 ms。

## 84. 同机并发未能排除（这是本轮最重要的边界）

进程快照：`MuMuVMMHeadless` **5176 s CPU**、`YunShu Plugin` **4192 s**、ChatGPT、sandbox-center、
Tabbit Browser 同时占用；另有 **17 个 msedge、59 个 node** 进程。
idle/straight-line 段出现 **1400–2555 ms** 的 p95 尖峰，两包皆然 —— 这是**机器被压满**的征象，
不是产品行为。按派工要求，**本机 SwiftShader 与同机并发必须先排除才能归因**，
而本轮**无法排除**，因此上述任何绝对值**都不能当作产品帧率结论**。

## 85. 结论：**不提交补丁**，并说明理由

- **卡顿未能归因到产品**：中裁剪渲染被 A/B 否定、无 JS 热点、v157 与 v154 无差异。
- 按派工规则"**定位明确且可低风险修时才交小补丁**"，此时改任何渲染/网格代码都属于
  **无证据的画质或帧率妥协**，因此**本轮不产出补丁**；同时**未触碰**扬尘（`wheel-dust-trail-v158`）
  与 UI 焦点分支可能修改的同一文件。
- 已验的 **v157 图标、六语、按压、弹窗、采收**未被改动（只读复核，未改候选）。

**未通过 / 待验项**：

| 项 | 状态 | 缺什么 |
|---|---|---|
| 卡顿根因 | **未定位** | 需在**未被压满**的机器上重跑同一分段脚本，或真机 |
| 同机并发排除 | **未通过** | 需独占机器窗口（本机现有 emulator + 59 node + 17 msedge） |
| 硬件 GPU | **未验** | 当前仅 SwiftShader |
| 真实 AHA 宿主 | **待验** | 无宿主会话 |
| 2–3 GB 真机 | **待验** | 无设备（ADB 仍为同一模拟器，≈11.7 GB，非目标机型） |

## 86. 复现方式（可重放）

```powershell
$w='<offline-qa>'
& $node "$w\qa\stutter-trace.cjs" --zip <v157.zip> --label v157 --port 8961 `
    --expect-sha 94835de3c9f6947427df578fe7778624b2e782655d384fec93cb48a09f494f2d
```

产物：`qa/evidence/stutter-trace-v157-crop-disc-rim.json` / `.log`、
`stutter-trace-v154-crop-pod-silhouettes.json` / `.log`。

**如果要在本机继续**，唯一有价值且现在就能做的是：**等机器空闲窗口**（先停掉 emulator 与并行重压测）
后用同一脚本重跑，把 idle/straight-line 的 1400–2555 ms 尖峰消掉，再看收割段是否仍有离群长帧。
在那之前，任何"优化"都没有可对照的基线。

---

# 第十六轮：硬件 WebGL 对照复测 —— **硬件路径下卡顿不复现**

## 87. 工具改造（保留原模式供重放）

`qa/stutter-trace.cjs` 新增 `--gpu`（`["--enable-gpu","--use-angle=d3d11"]`，去掉强制 SwiftShader）
与 `--viewport`；**默认仍是原来的 software 模式**，上一轮 `dedef27` 的结果可原样重放。
沿用派工目录里的最小探针 `dsh-dispatch/v157-regressions-20261130/offline-qa/probe-hardware.cjs` 先验证渲染器：

```
ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)
```

基线 v157 SHA `94835de3…4f2d`、对照 v154 `crop-pod-silhouettes-v154`、
另测 **v159** `plant-grow-clean-rows-v159` SHA **`91740bcbb77954801fbee5a6150e369956fe9c4f132604780f7c5365171174bc`** ✓（6,386,751 B）。
独立端口 8971/8972/8973，隔离上下文与测试存档；**未动 8954/8957、未推送、未部署、未停任何用户进程**。

## 88. 三包配对结果（硬件 RTX 3060，D3D11）

| 分段 | v157 帧数 / p50 / p95 / p99 | v154 | v159 |
|---|---|---|---|
| idle | 182 / 16.7 / 17.5 / 19.0 | 182 / 16.7 / 17.4 / 18.2 | 182 / 16.7 / 17.4 / 17.9 |
| straight-line | 182 / 16.7 / 17.7 / 25.2 | 183 / 16.7 / 17.8 / 20.0 | 182 / 16.7 / 17.9 / 24.4 |
| harvest-start | 182 / 16.7 / 17.4 / 18.5 | 182 / 16.7 / 17.6 / 18.9 | 182 / 16.7 / 17.5 / 18.3 |
| **continuous-harvest** | 998 / **16.7 / 18.0 / 19.2** | 991 / 16.7 / 17.6 / 18.5 | 745 / 16.7 / 17.7 / 18.4 |
| cargo-growth | 182 / 16.7 / 17.7 / 20.2 | 182 / 16.7 / 17.7 / 19.8 | 183 / 16.7 / 17.5 / 18.2 |

- **p50 恒为 16.7 ms（≈60 fps，垂直同步锁定）**，五段无差异；
  **长帧（>33 ms）每段 1 帧（0.1–0.5%）**，**`stutterObserved=false` 三包皆然**。
- **A/B 仍为负**：隐藏 14 个中裁剪节点后 continuous-harvest p95
  v157 `18.0→17.7`、v154 `17.6→17.7`、v159 `17.7→17.9` —— **中裁剪渲染再次被排除**（≈0.0–0.3 ms）。
- 绘制调用随收割上升（idle 84 → harvest-start 104 → continuous 108/112），**帧时间仍钉在 16.7 ms**。
- CPU Profile 自耗时首位仍为 `(idle)` **86–90%**，无 JS 热点。
- **同机负载依旧很重**（`MuMuVMMHeadless` 5267 s、`YunShu Plugin` 4316 s、61 个 node、8 个 msedge），
  但硬件路径**毫发无损** ⇒ 上一轮 1400–2555 ms 的尖峰来自**软件光栅化**，不是并发。

## 89. 结论与边界

1. **硬件路径下卡顿不复现**：三包五段全部 16.7 ms / 60 fps，长帧近零。
   上一轮的"卡顿"是 **SwiftShader 软件光栅化**的表现，不是 v157 的产品缺陷。
2. **中裁剪渲染（作物茬、车斗网格重建）两次独立 A/B 均被排除**。
3. **v157、v159 与 v154 在硬件路径上等价**，无可复现差异。
4. **不提交补丁**：稳定复现且归因到产品的前提不成立；改渲染/网格代码属于无证据妥协。

**一条必须写明的测量限制**：请求 `--viewport 390x844`，但**画布仍报 1280×800** ——
该构建按固定后备缓冲尺寸渲染，**仅用视口无法复现目标手机画幅**。
因此上述均为**桌面画布 + 桌面 GPU**数据，**不能**当作手机画幅或真机结论。

| 层 | 状态 |
|---|---|
| 桌面 GPU（RTX 3060 / D3D11，1280×800 画布，DPR 1） | **已测**（本节全部数值） |
| 桌面软件 WebGL（SwiftShader） | **已测**（上一轮，保留） |
| 目标手机画幅 390×844 | **未复现**（画布固定 1280×800） |
| 真实 AHA 宿主 | **待验** |
| 2–3 GB 真机（ADB 仍为同一台 ≈11.7 GB 模拟器） | **待验** |

产物：`qa/evidence/stutter-trace-v157-gpu-390x844.json`、`stutter-trace-v154-gpu.json`、
`stutter-trace-v159-gpu.json` 及各 `.log`（含每帧 raw 数组）。

---

# 第十七轮：v163 真实移动画布复测 —— 卡顿未复现；**意外的异常风暴不是 v163 引入的**

固定候选 **v163** `seed-shop-plate-cleanup-v163`，SHA-256
**`7991918ed6bb4455dabc4bd3d1a37ea26df4f77288ef3f2964150a3ceff699b3`** ✓（6,345,801 B，**已核对**，
并复制到 `qa/build/v163.zip` 后由脚本再次校验）。独立端口 8982/8983/8984，隔离上下文与测试存档；
**主管试玩 8976 未动**（核对时仍为 1 个监听），未推送、未部署。

GPU 参数与入口按候选自带基线 `qa/garage/check-commerce.cjs` 取证：
`args:["--enable-gpu","--use-angle=d3d11"]`、上下文 `390x844 + isMobile + hasTouch`、入口 `game/index.html`，
且它把 **CSS 尺寸**（`canvas.getBoundingClientRect()`）与后备缓冲分开读 —— 我的脚本照此分开记录。

## 90. 先修掉我自己的夹具缺陷（否则本轮结论会假）

`qa/stutter-trace.cjs` 的参数解析是**严格成对**的，于是 `--gpu` 这种**无值开关吞掉了后面的 `--viewport`**，
导致此前几轮**实际跑在 1280×800 默认视口**，并且 `--expect-sha` 被挤掉、**哈希校验根本没执行**。
已改为"遇到下一个 `--` 即视为布尔开关"，并加入 `--dpr`。本轮起画布才真正是移动画布：

```
renderer ANGLE (NVIDIA GeForce RTX 3060, Direct3D11 vs_5_0 ps_5_0, D3D11)
dpr 1 | css viewport 390x844 | css canvas 390x844 | backing 390x844
```

## 91. 实测（v163，390×844 真实移动画布，硬件 GPU）

| 分段 | 帧数 | p50 | p95 | p99 | >33 ms | >50 ms |
|---|---|---|---|---|---|---|
| idle | 183 | 16.7 | 17.4 | 19.3 | 1 | 1 |
| straight-line | 183 | 16.6 | 17.7 | 22.5 | 1 | 1 |
| harvest-start | 182 | 16.7 | 17.4 | 18.8 | 1 | 1 |
| continuous-harvest | 615 | 16.7 | 17.5 | 18.2 | 2 | 2 |
| cargo-growth | 182 | 16.7 | 17.5 | 18.2 | 1 | 1 |
| fill-to-full | 11912 | 16.7 | 17.2 | 18.2 | 3 | 1 |
| unload | 17917 | 16.7 | 17.1 | 18.2 | **14** | **8** |
| popup-first-open | 112 | 16.7 | 17.5 | 18.3 | 1 | 1 |

- **p50 全程 16.7 ms（≈60 fps）**；长帧每段 1–3 帧，唯一略集中处是 `unload` 段：
  **17,917 帧里 8 帧 >50 ms（0.04%）**，仍不构成可感知卡顿。
- **中裁剪 A/B 第三次为负**：ON p95 17.5 → OFF 17.6。
- 弹窗首开无停顿（112 帧，p95 17.5）。

## 92. 一个真实、可复现的异常风暴 —— 但**不是 v163 引入**

v163 本轮记录到 **36,125 条页面异常，全部同一条**：

```
Cannot read properties of undefined (reading 'duration')
```

初看像是 v163 的回归。但 **同画布 A/B 推翻了它**：

| 运行 | 画布 | 页面异常 |
|---|---|---|
| v154 GPU / v157 GPU / v159 GPU（**误跑在 1280×800**） | 1280×800 | **0** |
| **v157 @ 真 390×844** | 390×844 | **33,160**（同一条） |
| **v163 @ 真 390×844** | 390×844 | **36,125**（同一条） |

⇒ 该异常由**移动画布/移动仿真**触发，**v157 同样存在**，**v163 不是引入者**。
若不补跑 v157@390×844 这个 A/B，我就会把它误报成 v163 的回归。
它在本轮**没有造成帧时间问题**（两包都稳定 16.7 ms），但每次会话 3.3–3.6 万条异常本身
值得它的归属分支排查（`.duration` 读取点集中在动画/音频接收者，需结合该分支上下文定位）。

## 93. 状态分开记录

| 状态 | 项 |
|---|---|
| **已复现** | 移动画布下 `reading 'duration'` 异常风暴（**v157 与 v163 均有**，非 v163 回归） |
| **已修** | 我自己夹具的参数解析缺陷（无值开关吞参 → 视口失效 + 哈希校验被跳过） |
| **已实测** | v163 在 390×844/DPR 1/backing 390×844/RTX 3060 下的分段帧时间；中裁剪 A/B（负）；弹窗首开；unload 段长帧占比 0.04% |
| **未通过 / 未验证** | **粒子启停成本未测**：`HarvestWheelDust` 存在但**不是 PlayCanvas `particlesystem` 组件**（`hasParticleSystem=0`），我的开关**关掉了 0 个系统**，A/B 是空操作 ⇒ **不得当成粒子已排除**；**满仓未达成**（货量卡在 859/2000）；**卸货未发生**（货量 859、余额 0）；C 段与 fill 段 GL 计数为 0（计数器未覆盖） |
| **待验** | 真实 AHA 宿主；2–3 GB RAM 真机（ADB 仍只有同一台 ≈11.7 GB 模拟器） |

## 94. 是否提交补丁

**不提交。** 理由：
1. 用户报告的卡顿在**真实移动画布 + 硬件 GPU**下**没有复现**（p50 16.7 ms，长帧近零）；
2. 唯一真实异常（`duration` 风暴）经 A/B 证明**不是 v163 引入**，定位需要该分支上下文，
   在此处改代码会越过分支边界；
3. 要做到"收敛热点"的补丁，前提（粒子 A/B、满仓、卸货）本轮**都还没拿到有效证据**。

**下一批可独立完成**（不依赖真机）：
① 用 `particlesystem` 组件的正确判定方式重做粒子启停 A/B（当前判据无效）；
② 把满仓/卸货跑通（换用能真正填满与卸货的路线或提高重试）；
③ 让 GL 计数器在 C/fill 段生效（当前为 0）；
④ 用保留的 raw 数组给出 ≥100/≥400 ms 停顿计数（本轮未计算该阈值）。
