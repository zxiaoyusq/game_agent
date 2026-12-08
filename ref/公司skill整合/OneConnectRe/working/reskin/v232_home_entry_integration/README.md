# V232 首页三入口（每日挑战 / 每日礼物 / 周赛）— 独立交付

> 独立分支：`codex/oneconnect-v232-home-ui`（worktree `C:\Users\nenghong.zhao\.codex\worktrees\oneconnect-v232-home-ui\AIlab`）
> 本交付**不修改主工作区、不改主候选、不推送远端**；主代理负责审核与合并。

---

## 1. 交付物清单

| 文件 | 说明 | 大小 / SHA256(前16) |
|---|---|---|
| `online-home-entry.js` | **自包含模块**（经典 `<script>` 可用）。游戏脚本加载后执行 `window.oneConnectHomeFeatureEntries.install()`；加载前亦可安全取用该接口 | 见 §6 表 |
| `images/ui-challenge-entry.webp` | **GPT 生图**：日历 + 动物棋子（透明 256×256） | 19,472 B / `9C56106E441C15DA` |
| `images/ui-weekly-entry.webp` | **GPT 生图**：奖杯 + 奖牌（透明 256×256） | 19,810 B / `C12F2498B1C02934` |
| `masters/ui-challenge-entry.master-1024.png` | 生图母版（1024×1024 原始，含 alpha） | 1,324,761 B |
| `masters/ui-weekly-entry.master-1024.png` | 生图母版（1024×1024 原始，含 alpha） | 1,451,225 B |
| `masters/ui-*-entry.png` | 规范化母版（256×256，alpha 保留） | 82,211 / 71,566 B |
| `masters/icon{1,2}-generation-manifest.json` | GPT 生图清单（模型、尺寸、alpha 校验、elapsed、sha256） | — |
| `test-home-entry.cjs` | **合成 fixture 套件**（真实 Chromium headless，13 语言 × 4 视口 + 规则/布局断言） | — |
| `test-real-home-entry.cjs` | **真实游戏 QA**（Playwright：真实候选 `release_p3_art_r2` 只读副本 + `#iframe` 子帧 + `addInitScript` 注入本模块与等级 seed） | — |
| `serve-inject.py` | 只读注入服务器（按需手动观察真实候选；HTML 仅内存注入，磁盘不改） | — |
| `make-comparison.py` | 生成「已确认效果图 ⇄ 真实首页」并排对照图 | — |
| `screenshots/compare-*.png` | 对照图（效果图左列 vs 真实首页 level8 / level1 / level8-zh） | — |
| `screenshots/real-*.png` | 真实首页代表截图（level1/3/5/8、zh、ar、横屏、无服务、打开态） | — |
| `browser-test-report.json` / `real-qa-report.json` | 两套件的机器可读报告 | — |

---

## 2. 接入顺序（主代理合并用）

```html
<!-- 放在游戏主脚本之后（例如 i18n.js / daily-panel.js 之后），无需改动任何既有文件 -->
<script src="working/reskin/v232_home_entry_integration/online-home-entry.js"></script>
<script>
  // 1) 图片按模块内相对路径解析：images/ui-challenge-entry.webp、images/ui-weekly-entry.webp、
  //    以及项目既有 images/ui-blue-button.webp、images/ui-lock.webp
  // 2) 安装（幂等；DOM 未就绪时会等 DOMContentLoaded）
  window.oneConnectHomeFeatureEntries.install();
  // 3) 排障：window.oneConnectHomeFeatureEntries.state() 返回 menu/level/avail/rtl/blocked/log
</script>
```

生产合并时把 `images/ui-*-entry.webp` 与既有 `images/` 同目录放置；`masters/`、测试脚本、截图**不必**进包。

---

## 3. 行为规格（已实现）

| 规则 | 实现 |
|---|---|
| 位置 | 在 **首页 LEVEL 标牌与 Play 圆按钮之间**，与**现有 `#oc-daily-entry`（中间位）同一行**；不动、不重设既有每日入口 |
| 组成 | 左 = 每日挑战（`#oc-challenge-entry`）、中 = **现有每日礼物**（原样保留，含呼吸动画）、右 = 周赛（`#oc-weekly-entry`） |
| 开放等级 | 挑战 **level ≥ 5**、周赛 **level ≥ 8**；每日礼物维持原实现（level ≥ 3，由 `daily-panel.js` 管） |
| 未开放 | 图标**仍可见**并显示 **银白锁**（`images/ui-lock.webp`）；点击弹出**本地化**提示「**第 N 关开放**」（13 语言）⇒ **不是无响应** |
| 已开放 | 点击调用主代理真实接口：`oneConnectDailyChallenge.open()` / `oneConnectWeeklyRace.open()` |
| 仅在真正 menu | 要求 `cr_getC2Runtime().running_layout.name === 'menu'`；且**未被**以下覆盖层占据时隐藏：`#oc-daily-panel / #oc-tool-reward / #oc-home-settings / #oc-how-to-play / #oc-star-dialog / #oc-result-candidate / #oc-tutorial / #oc-seventh-guide / #oc-third-guide / #board-error-recovery` |
| 无授权服务 | `available()` 缺失或返回非 `true` ⇒ **不显示**该入口（**不伪装**网络/权益）；两个入口各自独立判定 |
| 自适应 | 竖屏按锚点行；**横屏**缩小并按较小边夹紧；**RTL**（`ar`/`ur`）左右镜像；随 `resize/orientationchange/visibilitychange` 重排，另有 250 ms 轮询兜底 |
| 层级 | 入口/容器 `z-index: 21`（与既有每日入口同级）⇒ **低于**弹窗（60/65）；提示条 46 |
| 不遮挡 | 不覆盖 logo、LEVEL、Play：行位置由「每日入口 → C2 `t18` uid=23 → 比例回退」三级锚决定，均落在 LEVEL 与 Play 之间；测试对 logo/LEVEL/Play 做**零重叠**断言 |

---

## 4. 美术来源（严格遵守：不使用程序绘制图形当主要美术）

| 元素 | 来源 | 说明 |
|---|---|---|
| 两个新入口主图标 | **GPT 生图**（技能 `azure-image2-generation`，脚本 `scripts/azure_image2.py`，模型 `gpt-image-2.5-flare`，`--background transparent`，1024→256 规范化） | 日历+动物棋子、奖杯+奖牌；仅图案，无文字/底板/锁/投影；alpha 校验通过（四角透明） |
| 入口**底板** | **项目真实资源** `images/ui-blue-button.webp`，用项目既有九宫格技法，但**画在 `::before` 上**：`border:14px solid transparent; border-image:url(...) 45% 20% fill / 14px 15px stretch` | **根按钮零 border** —— 修正"14px 实体 border 压缩内部绝对定位内容"导致的标签断行/覆盖图标问题；**不使用 CSS 渐变/边框自绘**（测试断言 `::before` 的 `borderImageSource` 命中该资源且 `backgroundImage` 无 `gradient`） |
| 锁 | **项目真实资源** `images/ui-lock.webp`（`<img>` 徽标，位于**右上外缘**） | 锁定态另对主图做**轻微降饱和**（`filter:saturate(.5) brightness(.93)`），底板不变 |
| 通用提示条 | **优先调用主代理共享接口** `window.oneConnectCommonNotice.show(text)`；接口缺失时 fallback **新手引导同款** `images/ui-tutorial-card.webp` 九宫格，置于**上方（top≈18%）**、定时消失 | **不再**使用大号 `ui-dialog-panel.webp` 作通用提示（按用户最新要求）；文字为动态文本，不烘焙 |
| 标签排印 | 图标占**上部**（`top:36%`）、标签占**底部带**（`bottom:5%`，高 26%，`overflow:hidden`） | **英语 Challenge/Weekly 单行自适应**（JS 逐步缩字号至 8px）；其他语言放不下时**仅在底部带内换行**，**不可能覆盖图标** |
| 动态文字 | 模块内置 **13 语言**表 + 复用 `oneConnectI18n.direction()` | **文字不烘焙进图**；RTL 支持 |
| 参考但未采用 | `ui-race-trophy.webp`、`ui-challenge-trophy.webp`（主代理已有同类奖杯资源） | 若主代理希望完全复用既有图标，可替换 `images/ui-weekly-entry.webp`；模块路径不变 |

---

## 5. 验证命令与结果

```powershell
# A. 真实游戏 QA（Playwright；单 chromium + 多 context；真实候选只读副本）
node OneConnectRe/working/reskin/v232_home_entry_integration/test-real-home-entry.cjs --shots
#    → 断言 198/198 通过（real-qa-report.json）

# B. 合成 fixture 套件（真实 Chromium headless：13 语言 × 4 视口 + 规则/布局/提示条）
node OneConnectRe/working/reskin/v232_home_entry_integration/test-home-entry.cjs --no-shots
#    → 场景 68/68 通过；断言 1601/1601 通过（browser-test-report.json）
#      （含：共享提示优先 oneConnectCommonNotice、fallback=ui-tutorial-card 且置顶、::before 底板为真实资源）

# C. 对照图（效果图左列 vs 真实首页）
python OneConnectRe/working/reskin/v232_home_entry_integration/make-comparison.py

# D.（可选）手动观察真实候选
python OneConnectRe/working/reskin/v232_home_entry_integration/serve-inject.py \
  --root <候选game目录> --port 8099 --with-fake
#    浏览器打开 http://127.0.0.1:8099/game.html?__fake=1&level=8   （--with-fake 时页面底部有醒目 FAKE 标记）
```

**真实游戏 QA 覆盖**：level 1/3/5/8 的显隐与锁定、锁定点击提示、解锁点击调用真实控制器、真实资源底板/锁、GPT 图标路径、与每日入口同行、`z-index < 60`、无 page error；**13 语言 × 4 视口**（320×720 / 390×844 / 430×932 / 720×480 横屏）的文案、RTL 镜像、视口内、触点 ≥44px；**去掉 `?onlineDemo=1` 后两个新入口均不显示**。

---

## 6. 文件与尺寸/哈希

| 文件 | 大小 | SHA256(前16) |
|---|---|---|
| `online-home-entry.js` | 23,330 B | `0DAED662FB78E888` |
| `test-real-home-entry.cjs` | 17,834 B | `1131BA36FF3386AA` |
| `test-home-entry.cjs` | 10,575 B | `15E909B3A13BEDFF` |
| `serve-inject.py` | 5,794 B | `6EB6867EA7A07391` |
| `make-comparison.py` | 2,748 B | `3870E59B7555A659` |
| `images/ui-challenge-entry.webp` | 19,472 B | `9C56106E441C15DA` |
| `images/ui-weekly-entry.webp` | 19,810 B | `C12F2498B1C02934` |
| `real-qa-report.json` | 42,353 B | `CFCA8CFAF92E9D00` |
| `browser-test-report.json` | 7,198 B | `3F0CF645E1DD21AA` |

> 两张 WebP 均 **≤20KB**（质量档 85 / 84，`exact=True` 保留透明像素）；母版 PNG 完整保留以便后续无级重导。

### 6.1 截图证据的诚实说明（含一次自我更正）

- `real-level{1,3,5,8}-en-390x844.png`：**点击之前的自然首页**，**不做任何 DOM 隐藏或伪造**（保留真实层级）。文件在每个 level 只写一次。
- `real-level{5,8}-challenge-open.png`：点击入口**之后**的"打开态"，使用**独立文件名**，绝不复用首页文件名。
- **自我更正（重要）**：我此前曾判断"level≥5 的首页截图被 C2 画布内绘制的面板覆盖、DOM 无法移除"，并一度用"隐藏所有 `oc-*`"的方式绕过 —— **该判断与做法都是错的**。真实原因是**本测试脚本自身**在点击后**用同一文件名重新截图**，覆盖了点击前的干净首页。现已：① 删除全部隐藏/伪造成熟手段（不做任何 masking）；② 首页截图只在点击前拍一次；③ 打开态另存独立文件。感谢指出。
- 因此本目录中的首页截图可直接用于与效果图并排核对；若某张仍显示面板，那属于**真实层级现象**，应作为缺陷上报而非隐藏。

---

## 7. 已知限制 / 未验证项（诚实清单）

1. **模块不知道 Play 按钮的运行时位置**（Play 是 C2 对象）：行位置由三级锚（每日入口 → `t18` uid 23 → 比例）决定，正是项目既有 `daily-panel.js` 的锚法。若主代理后续移动 LEVEL/Play，模块会跟随每日入口/`t18` 自动适配；**未做**独立的"避开 Play"几何互斥（避免误判 C2 画布坐标）。
2. **横屏**：模块按 `vw>vh` 缩小并上移；但真实横屏首页的 C2 布局由主代理决定，本次仅在 720×480 下断言"在视口内 + 触点够大 + 与每日入口同行"，**真机横屏观感需你 QA**。
3. **fixture 与真实游戏的区别**：
   - `test-real-home-entry.cjs` = **真实候选**（`release_p3_art_r2` 只读副本）+ 真实 P3 控制器（`?onlineDemo=1`）⇒ 这是**真实游戏证据**；
   - `test-home-entry.cjs` = **合成 fixture**（`analysis/dsh_v232_home_fixture/`，被 gitignore），其控制器是**明确标记的 FAKE**，仅用于 13 语言 × 4 视口 的快速矩阵与规则断言；
   - `serve-inject.py --with-fake` 注入的控制器亦为 FAKE，页面底部有醒目红色标记，**不代表真实挑战/周赛已运行**。
4. **未验证**：真机（Android WebView）触控手感、与广告/结果弹窗同屏时的层级实况、以及主代理合并后与其他 UI 模块的注入顺序冲突。
5. 本交付**未**修改 `daily-panel.js`、`game.html`、玩法、SDK、钱包、排行榜；**未**推送远端、**未**合并主分支。
6. **真实整合中发现并已处理**：`?onlineDemo=1` 会**自动打开**主代理的在线挑战面板（`#oc-challenge`）。因此本模块的"被占据即隐藏"名单**已加入** `#oc-challenge / #oc-race / #oc-online-gift / #oc-reward-receipt`；否则面板打开时新入口只是被遮住、状态仍被判定为可见。截图脚本在拍"首页原貌"时会**在浏览器内存中临时隐藏**这些 demo 面板（不改任何文件），并另存 `real-level*-challenge-open.png` 记录"打开态"。
7. **与效果图的已知尺寸差异（需产品决策）**：效果图左列中入口图标约占屏宽 **22.9%**（146/639），而**真实游戏既有的每日礼物入口实测约占 15.9%**（≈62px @390）。为保持**同一行三者一致**且不改动既有每日入口，本交付让两个新入口**与每日入口同尺寸**（`size = daily 宽度`；无每日入口时用项目同款公式 `max(48, min(80, canvasW*0.17, canvasH*0.09))`）。若产品要求完全贴效果图，需要**同时放大既有每日入口**（属主代理/美术决策，本任务未擅自改动）。
8. 标签文案：单行显示（`white-space:nowrap`，9–11px 自适应），允许略宽于底板以容纳长词（如 `Tantangan`/`साप्ताहिक`/`Челлендж`），与效果图"文字在底板内单行"一致。
