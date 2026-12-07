# Coin Trail 独立测试验收

## 范围与执行边界

- 当前阶段 test，attempt=1。本阶段未修改上游源码、素材、样式、原测试或已有浏览器脚本；仅新增 tests/acceptance.test.mjs 和本报告。
- 完整读取冻结 existing-game-iteration/SKILL.md、h5-canvas-reskin/SKILL.md，以及该包 pipeline.md、runtime-diagnosis.md。采用原工程差异/哈希核验、真实交互验收、确定性状态入口枚举与输入闸门复核方法。本工程为静态 DOM/SVG，不套用 Canvas 渲染时钟、图集、ADB 或外部工作台工具。
- 已读取原型、资源清单、当前 HTML/CSS/模块、原测试及代码阶段补测和浏览器脚本；原版 ready=true 基线记录在 workflow/prototype.md。本阶段没有重新建立或替换原版工程。
- 用户方案明确，无新增美术或范围取舍，无须再次询问授权。未引入框架、依赖到原工程、外部素材或持久化存档。

## 本阶段独立补测

新增 tests/acceptance.test.mjs 两项：

1. 验证原金币备份 SHA256，再断言最终 SVG 与原版仅有三个批准颜色替换。全部字节（尺寸、viewBox、圆/描边、星形和透明背景结构）除颜色外一致。
2. 导入实际 src/app.mjs，穷举金币、Pause/Resume、New game 三种事件长度 0 至 7 的全部 3,280 条序列，逐步断言分数、暂停标签、状态文案、金币和暂停按钮禁用状态及重开不变量。故意直接触发禁用按钮事件检查防御守卫。这是 DOM 替身单元验证，不冒充自然浏览器交互。

上游 tests/iteration.test.mjs 三项及原 tests/rules.test.mjs 两项均保留并真实执行。

## 最后修改后的隔离验证

补测文件写入完成后，依次调用 validate_imported_project：

| 命令 | 实际结果 |
| --- | --- |
| import:build | exit_code=0；原静态工程无需编译；沿用原相对文件结构，暂存 .game-agent/build |
| import:test | exit_code=0；7 tests、7 pass、0 fail、0 skipped；bubblewrap 隔离 |
| import:check | exit_code=0；上游完整功能浏览器脚本与平台桌面/手机检查均通过；bubblewrap 隔离 |

三项结果的 source_before/source_after 均为 c198205f5f8484d1f01f05a1228e8839e2e244094c29a650164e9671cf6e1837，验证未修改工程文件。最终构建 SHA256 为 9b113731989fd57a40b0c7cadf17c8dfea14ee82c6a7a304764d7ee94b3347db，入口 .game-agent/build/index.html。此后仅写本报告，没有再改代码、测试或资源。

## 真实浏览器覆盖与结果

本阶段重新执行已有 scripts/import-check.mjs：Chromium 153.0.8010.12 在本地静态服务器加载 .game-agent/build，桌面 1280×800，手机 390×844。桌面使用鼠标/键盘；手机玩法使用 Chromium 模拟触屏，按住动画使用鼠标，另覆盖键盘。不是实体手机或 Safari 真机验收。

| 验收项 | 结果 |
| --- | --- |
| 原英文标题、New game、Collect coin、原状态文案及原 logo | 通过，lang=en，资源成功加载 |
| 每次有效点击 +2，五次到 10 分获胜 | 通过，实际序列 0→2→4→6→8→10 |
| 获胜后禁用金币，不再加分、不允许暂停按钮解除胜利 | 通过；物理点击/触控、键盘尝试及守卫诊断均保持 10 |
| Pause 不得分、Resume 同分数继续 | 通过；4 分暂停保持 4，恢复后可到 6；重复切换无累积分数或输入锁残留 |
| New game 归零并解除暂停 | 通过；运行中、暂停中、获胜后均复原 0/Pause/可用金币，随后立即得 2 |
| 重复完整循环、Enter/Space 正常激活 | 通过 |
| 琥珀橙色 96×96 SVG、原星形、favicon | 通过；自然/显示尺寸都是 96×96，几何逐字节补测通过 |
| 原按压动画 | 通过；两个视口鼠标按住时 scale(.9)，transition 0.15s，释放恢复 none |
| 页面可见性和错误 | 两视口全部控制位于视口内、无横向溢出、errors=[]，无 HTTP/控制台/页面错误 |

证据说明：

- evidence/import-browser.json 是本轮 check 后平台补充浏览器加载报告，passed=true，两个视口 HTTP 200、errors=[]。
- evidence/code-browser.json 是同一次本阶段执行完整脚本重新写出的详细功能报告，两视口 passed=true，包含文件哈希、用例、截图路径。因为禁止修改已确认脚本，其 phase 字段仍为 code、文件名仍为 code-browser；此处明确它本阶段被重新执行生成，不把历史报告当此次运行证据。
- 本轮重新生成 evidence/import-{desktop,mobile}-{initial,pressed,paused,resumed,won,reset,reset-from-paused,final}.png。
- 已实际读取桌面 initial/pressed、手机 paused/won 图片：英文内容清晰，卡片及控制未截断，琥珀金币和原星形可辨，按压图像缩小，暂停显示 4/Paused/Resume，胜利显示 10/You win!。手机触控截图可见 Chromium 原生瞬时点击高亮，不是 SVG 换色或新增背景，不为去除此高亮改动原 CSS。

## 最终差异与保护文件

get_project_changes 最后返回：

- modified：assets/coin.svg、index.html、src/app.mjs、src/rules.mjs；全部与用户授权配色、规则、暂停及文案相关。
- added：scripts/import-check.mjs、tests/iteration.test.mjs、tests/acceptance.test.mjs。
- deleted：[]；unchanged_count=3，即原 logo、原测试和 CSS。
- 工具清单不列平台工作流/证据管理文件；本阶段另实际写本 workflow/test.md，未删除旧记录。

最终 inspect_assets 与已通过的哈希测试共同核验：

| 文件 | 字节数 | SHA256 |
| --- | ---: | --- |
| assets/logo.svg | 117 | 2639c0699a2c94a0402bffe00baa223b90587b534acef7ce5e0f4f3d3f330f56 |
| tests/rules.test.mjs | 469 | 6d1fb4867e94e6d8680f7d3378bc029fe90033a1324a86313f74320e0eee8503 |
| style.css | 542 | 424ff3c8087800b54c3c498922b88f24311f91d0822e1c8b9b405c2453b4e8e4 |
| assets/coin.svg | 252 | 44b221d79cc224b394b60a88feaee01ee09e2eef2a7f0a73c2bce5dbe9ded49b |

logo 和原测试与原版逐字节一致；CSS 保留原动画；金币与美术阶段清单一致。完整浏览器脚本还确认六个实际发布文件与最终源码逐字节相同。

## 结论与剩余限制

本次明确需求及原功能回归均通过，未发现需返回代码阶段的缺陷，无未解决需求项。不将有限序列测试称为无限状态形式证明，也不宣称覆盖其他浏览器、真机、长期运行或所有屏幕尺寸。手机触控与动画证据来源已如实标注。

最终静态构建已验收，本 Agent 不自行确认阶段或发布；由平台根据最终测试结果进行确认和自动发布。
