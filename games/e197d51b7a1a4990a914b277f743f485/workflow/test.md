# 测试阶段记录（attempt 1）

## 结论
build / test / check 三项在本阶段均实际执行，退出码均为 0。测试阶段没有修改任何已确认的源码、素材或旧测试，只写了本报告。

## 验证执行
| 步骤 | 结果 | 说明 |
|---|---|---|
| `import:build` | exit 0 | 静态工程无需编译。暂存 84 个文件，`.new` 和 `.md` 被排除。build_sha256 `c1a54167…105b9c`。 |
| `import:test` | exit 0 | `tests/*.test.mjs` 共 31 项，全部通过（courtyard-goal、locale、online-service 三个文件，含壳层与源码静态检查）。 |
| `import:check` | exit 0 | 真实 Chromium。桌面 1280×800 和手机 390×844 各约 60 项，输出 `ACCEPTANCE PASSED`。 |

三步前后的 `source_before` 与 `source_after` 哈希一致，验证过程没有改动源码。

## 新需求复核
**1. 庭院项目独立化**
- 升级数取 0、1、2、3、5 时，进度分别为 0/3、1/3、2/3、3/3、3/3，即 min(upgrades,3)/3。进度条是 `<progress>`，另有 3 个阶段标记。
- 限定装饰奖励的三态已覆盖：未达成（锁定、按钮禁用）、可领取（按钮可点）、已领取（按钮禁用）。
- 领取后存档只多出 `mergeTownCourtyardGoalReceipt` 回执，其余内容不变，所以没有发放体力。刷新后仍显示已领取，没有出现存档冲突提示。
- 三个 zone 标签保留且可切换，各项目的 `stage/total` 保留。页面上没有价格节点，也没有 coin / 金币字样。
- 可领取时，首页磁贴和入口红点有提示。
- 桌面和手机均无横向溢出。

**2. 联网活动统一审计**
- 在线且同源探测成功时，榜单、礼包、图鉴可以打开，广告状态行隐藏。
- 离线时，榜单、礼包、图鉴和广告都只显示离线提示。
- 在线但同源探测返回 404 时，四项都显示中性文案 “This feature is getting ready”。服务恢复后，榜单重新可用。
- 60 秒缓存生效：榜单、礼包、图鉴和广告共用 1 次探测（`probes=1`）。
- 在 DOM 文本和 `locale.js`、`overlay_translations.js` 源码中，没有 not connected、unavailable、Open in the AHA app、bot、虚拟、模拟 等禁用词。
- `locale.js` 的 `columns` 映射（en:1、hi:2、ur:3）和 13 个 locales 的顺序不变，且没有新增 TSV。
- 榜单对手仍使用游戏内角色名（Ayesha、Tunde、Sana、Ngozi 等）。
- 本阶段人工查看了 `code-desktop-rank-preparing.png`（榜单显示“This feature is getting ready”）和 `code-mobile-projects-u5.png`（目标 3/3、三个阶段标记、可领取按钮），与上述描述一致。

## 原功能保留核对
- 榜单 v7：10 行、3 个宝箱、1 个固定的 YOU 行，通过。
- 受保护美术（金银铜奖牌、三种宝箱、activity-panel）的 SHA256 与 `workflow/art-manifest.json` 逐项一致。
- 金色按钮及呼吸动画的素材未改动。
- Unity 的 `game/Build/**`、`overlay.js`、`overlay_translations.js`、`_headers`、`.htaccess` 均不在改动列表内。
- 画布渲染、浏览器控制台无意外错误（桌面和手机、加载 A 和加载 B 均如此）。

## 文件差异（get_project_changes）
- 修改：`game/index.html`、`game/live-ops/activities.css`、`activities.js`、`locale.js`、`reward-save.js`、根 `index.html`、`sdk-load-guard.js`。
- 新增：`game/live-ops/online-service.js`、`tests/*.test.mjs`（3 个）、`scripts/import-check.mjs`、`sdk-load-guard.js.new`（一行注释的草稿，构建已排除）、`conversation_history/*.md`。
- 删除：无。
- 根壳改动是用户选方案 A 批准的唯一例外：去掉静态远程 `<script>`，改由 `sdk-load-guard.js` 在运行时加载同一 URL。

## 证据
- `evidence/code-acceptance.json`：逐项结果。
- `evidence/import-browser.json`：`errors` 为空，`warnings` 记录外部广告 SDK 不可用。
- 截图：`evidence/code-{desktop,mobile}-*.png`，包含 home、projects-u0/u2/u5、claim 三态、claim-after-reload、rank 的 online/offline/preparing、gift、album、home-offline 和 home-preparing。

## 剩余限制与风险
- **广告**：沙箱无外网，广告 SDK 未加载。广告的投放和奖励发放「未在宿主内验证」。已验证的只有降级：SDK 缺失时不发奖励，广告状态显示离线或「功能准备中」。该异常记为 `warnings`，不计入 errors。
- **`navigator.onLine`**：沙箱只有回环网卡，Chromium 报告其为 false。验收脚本用 `window.__net` 覆盖该值，并配合 `context.setOffline` 制造真实请求失败。探测逻辑本身由单测和浏览器场景共同覆盖。
- **手机庭院面板**：390×844 截图中，目标卡和奖励卡占满面板可见区域，zone 标签和项目列表在截图里没有出现，推测需要滚动才能看到。脚本已断言标签数为 3、无价格节点、无横向溢出，但没有单独断言它们在手机上滚动后可见和可点击，建议人工复看。
- **设置页文案**：`settings_language.js` 中仍有 “Follows the AHA app language”。它属于设置页，不在本次四项联网活动范围内，原样保留，待用户决定是否同步改写。
- **范围**：庭院目标进度取当前存档的升级数，不按周重置，领取是一次性的。`locale.js` 里的 `projectCost` 词条已无使用，但保留未删。
- **遗留文件**：`sdk-load-guard.js.new` 是代码阶段误建的草稿，因没有删除工具而留在工程里，构建已排除。测试阶段不能改已确认文件，它由后续清理。
