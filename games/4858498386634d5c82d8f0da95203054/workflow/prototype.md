# Coin Trail 原型定义与原工程核验

## 1. 本阶段范围与依据

- 当前阶段：prototype。仅完成原工程识别、原版基线准备、素材/代码读取、保留清单和后续验收定义；不实施玩法或美术改动，不自行确认阶段或发布。
- 用户已明确授权：沿用上传工程，英文界面；点击加 2 分，10 分获胜；金币改琥珀橙色，保持 96×96、星形和按压动画；增加 Pause / Resume；New game 归零并解除暂停。没有需要补问的重大范围缺口。
- 不引入框架、外部素材或图片生成，不重做游戏。未发现存档、网络服务、音频或其他未列出的功能，不能凭空新增这些内容。
- 已完整读取本轮冻结入口：existing-game-iteration/SKILL.md、game-reverse-engineering/modules/h5-canvas-reskin/SKILL.md、azure-image2-generation/modules/casual-game-art-style/SKILL.md。
- 已读取换皮包 intake-and-direction.md 和 html-workbench.md 正文。采用既定方向不重复问卷、资源契约优先、实际运行证据与素材完成状态分开记录的方法。此任务是 DOM/SVG 原生静态工程，不是 Canvas/Phaser；不使用其未接入的 HTML 工作台回传或 Python/设备工具，不伪造选择记录。既定极小 SVG 换色不需风格模板或概念探索。

## 2. 原版准备与实际核验

首次工程写入之前已调用 prepare_project_environment，结果 ready=true：

- 隔离依赖准备退出码 0（added 2 packages）。
- 原版桌面和手机浏览器检查退出码 0，输出“桌面与手机浏览器检查通过”。
- 原版构建 SHA256：cfb81da109e2df09ca84f2d44f6612706b2aeefbb1198f4b5be78ff6b0244d63。
- 构建含 6 个发布文件；原输入含 7 个文件，另一个是原测试。没有 package.json，也没有原构建命令或专用输出目录；沿用平台对原静态工程的隔离构建适配，最终网页暂存 .game-agent/build，原目录不变。
- 已读取 evidence/baseline-import-browser.json：Chromium 桌面 1280×800、手机 390×844，均 HTTP 200，errors=[]，passed=true。
- 已实际读取原版桌面及手机截图 evidence/baseline-import-desktop.png、evidence/baseline-import-mobile.png：英文标题、规则说明、初始分数 0、金黄色星形金币、Keep collecting!、New game 均可见；手机截图无明显横向截断。

### 验证范围必须如实区分

上述证据只证明原版真实构建、页面加载和两个视口运行；平台基线 JSON 未记录逐次点击、获胜、重开等断言，不把代码阅读冒充这些功能的真实操作通过。

已安装独立浏览器验收依赖（prepare_import_browser，退出码 0），并新增 scripts/import-check.mjs，编写原版完整循环的浏览器补核验脚本：从 .game-agent/browser 导入 Playwright、静态服务 .game-agent/build、覆盖桌面/手机、初始状态、原 +1/5 规则、按压动画、获胜禁用、重开、键盘、保护文件哈希、控制台错误并计划输出 evidence/import-browser.json 和 evidence/prototype-browser.json。

本阶段尝试 validate_imported_project(action="build") 时，工具返回“原工程验证只在代码与测试阶段使用 build/test/check”。因此这个新脚本本阶段未执行，原 npm/node 测试也未实际执行；不声明它们通过，也不使用被禁止的 run_validation 绕过阶段边界。原型所需原版准备已通过，无需用户补充构建信息。代码阶段必须把此脚本中的原版行为断言更新为下述新需求，并真实执行 build/test/check；不得将未执行脚本作为验收证据。

## 3. 已完整读取的原工程与保留清单

| 文件 | 原行为/契约 | 后续允许变动 |
| --- | --- | --- |
| index.html | lang=en，标题 Coin Trail，相对 favicon/样式/资源/模块路径；分数 output、金币 button（aria-label=Collect coin）、状态文本、New game | 更新说明为英文 2 分/点击、10 分获胜；在原 main 中增加暂停按钮，保留现有对象和相对路径 |
| src/rules.mjs | TARGET=5；collect 加 1 并封顶；won 使用 score>=TARGET | TARGET=10；collect 加 2 并封顶；保留导出名及胜利判断契约 |
| src/app.mjs | 内存 score=0；render 更新分数、英文状态、won 后金币 disabled；reset 归零 | 原事件/渲染增量增加 paused 状态；统一输入守卫及重开解除暂停，不改变技术栈 |
| style.css | 原居中深色卡片、logo 40px、金币图像 96px、按钮样式；#coin:active scale(.9)、transition transform .15s | 保留原视觉和动画；如有必要仅添加暂停按钮所需的小范围样式，不改其他布局 |
| assets/coin.svg | width=96、height=96、viewBox=0 0 96 96；圆心 48/48、半径 44、描边宽度 7；星形为原 ★ 文本 | 仅修改圆面、描边和星形 fill/stroke 色值；所有几何、文字、文件名与尺寸保持 |
| assets/logo.svg | 原 40×40 viewBox 菱形标识，117 字节 | 逐字节完全不变 |
| tests/rules.test.mjs | 原 2 条测试；从原模块导入 collect/won/TARGET；验证到目标、封顶、获胜及初始未获胜 | 逐字节完全不变，可新增独立补测 |

原测试循环执行 TARGET 次，不断言每次增量必须为 1，所以 +2/TARGET=10 不与原测试冲突；封顶后继续 collect 仍返回 10。必须保留原测试实际运行，不能删改来过验收。

## 4. 资源与保护文件原始指纹

inspect_assets 已返回真实字节数及 SHA256：

| 路径 | 字节数 | 原 SHA256 |
| --- | ---: | --- |
| assets/coin.svg | 252 | 81c87fc1f5318926ce7e683e88d12e111bb0bb7d129d58526f07f2953b946c4b |
| assets/logo.svg | 117 | 2639c0699a2c94a0402bffe00baa223b90587b534acef7ce5e0f4f3d3f330f56 |
| tests/rules.test.mjs | 469 | 6d1fb4867e94e6d8680f7d3378bc029fe90033a1324a86313f74320e0eee8503 |

美术阶段仅换 coin.svg 色值。建议固定琥珀橙色圆面 #f59e0b、较深描边 #b45309、星形 #78350f，作为常规实施配色而非另一次用户确认；需在原背景上实看辨识度。保留 SVG 格式和透明背景，不栅格化、不生成替代星形。原 coin 同时用作 favicon，允许随同换色；logo 全文件哈希不变。

美术阶段必须写 workflow/art.md 与 workflow/art-manifest.json；manifest.assets 每项含字符串 path/sha256/usage/source，换色金币记录实际新哈希及原素材来源，沿用 logo 也记录原哈希及用途。

## 5. 目标规则、状态与英文界面

### 核心规则与不变量

- 初始 score=0、paused=false、未获胜，金币可点击，按钮标签 Pause。
- 每次有效金币激活只加 2；正常分数序列 0→2→4→6→8→10。
- TARGET=10；score>=10 为获胜；collect 始终封顶 10。
- 不允许在暂停或获胜时累积分数：禁用金币，并在金币事件中守卫 paused || won(score)，防止非正常事件绕过禁用。
- Pause 切换 paused=true，分数保持、金币禁用，暂停按钮显示 Resume，状态显示 Paused。
- Resume 切换 paused=false，分数保持；未获胜时恢复金币与 Keep collecting!。
- 获胜后显示 You win! 并禁用金币；暂停控制建议也禁用，胜利优先于暂停，不允许通过 Resume 解除获胜锁定。
- New game 在运行、暂停、获胜三种状态都执行 score=0、paused=false，恢复金币、Keep collecting!、可用 Pause；随后能立即点击得 2。
- 重开后无额外延迟、自动得分或残留状态；原工程没有持久化存档，沿用内存状态。

### 英文文本

保留 Coin Trail、Collect coin、Coin、Keep collecting!、You win!、New game；规则说明使用“Each coin adds 2 points. Reach 10 to win.”；新增 Pause、Resume、Paused。不改为中文，不改变 logo 和金币的原语义。

### 状态迁移

| 起点 | 操作 | 终点/结果 |
| --- | --- | --- |
| Playing(score<10) | Collect | +2，未到 10 继续 Playing，到 10 为 Won |
| Playing | Pause | Paused，保留 score |
| Paused | Collect / 键盘激活金币 | 无变化 |
| Paused | Resume | Playing，同分数继续 |
| Won | Collect / Resume 尝试 | 不得增加或解锁金币 |
| 任意状态 | New game | Playing(0)，paused=false |

## 6. 后续验收标准与步骤

代码阶段与测试阶段均须使用隔离工具，依次真实运行 validate_imported_project 的 build、test、check；所有退出码为 0。代码或素材最后修改后重新运行全部三项。test 阶段只允许新增 tests/、scripts/ 补测，不修改上游确认文件；缺陷回代码阶段修复。

### 单元与保护文件

1. 原 tests/rules.test.mjs 两条保持原字节并实际通过。
2. 新增规则测试明确 TARGET===10；collect(0)===2、2→4、8→10；第五次点击获胜；collect(10)===10，接近目标也封顶；won(0/8)===false，won(10)===true。
3. 增加保护文件 SHA256 比对，严格匹配第 4 节的 logo 和原测试。
4. get_project_changes 核对无删除，原结构/语言/模块路径/功能未被无关修改。

### 真实浏览器（桌面 1280×800，手机 390×844）

每个视口必须测试：

1. 页面 HTTP 200、资源加载成功、英文标题及文案、初始 0 分、Pause、金币启用；无横向溢出和控制台/页面异常。
2. 实际鼠标点击/手机触控得到 2、4；Pause 后分数保持 4，显示 Resume/Paused，金币禁用。对原金币位置执行真实点击/触控以及键盘激活，分数仍是 4。
3. Resume 后仍为 4，再点击得到 6；多次 Pause/Resume 不改变分数、不重复绑定事件。
4. 点击到 10 后立即显示 You win!、金币禁用；继续点击不增加、不超过 10，暂停控制不能恢复金币。
5. 分别在中途、暂停、获胜后点击 New game，都恢复 0、Pause、未暂停和可用金币；紧接一次点击得到 2。至少跑两个完整新游戏循环。
6. 保留键盘 Enter/Space 对启用按钮的正常操作，并核验暂停和胜利状态下不能得分。
7. 浏览器实际金币图像为 96×96；SVG 星形、圆轮廓、描边几何未变。有效按下时 transform 为 scale(.9)，保留 .15s 过渡，松开恢复；橙色主体与深色背景/星形保持辨识度。
8. 保存初始、暂停、恢复、获胜、重开以及按压状态截图至 evidence/。结果写 evidence/import-browser.json，记录真实视口、用例、异常和 passed，不把旧原版截图当新版本证明。

## 7. 差异与阶段交接

- 本阶段未修改任何原始文件。get_project_changes 在报告写入前返回：added=[scripts/import-check.mjs]，modified=[]，deleted=[]，unchanged_count=7。
- 新增 scripts/import-check.mjs 是未执行的原版行为核验脚手架，当前硬编码原版 +1/5 断言；代码阶段必须更新为上述 +2/10 和暂停/重开验收，不得直接执行后冒充新版通过。
- 新增本报告 workflow/prototype.md；最终差异还应包含平台记录的证据文件，实际以工具最终结果为准。
- 原型基线成功，需求、保留项、保护文件和状态迁移明确；未提前实现、未确认美术/代码/测试完成，未发布。
- 剩余验证限制：原测试和新补测脚本本阶段未执行，原版完整交互尚无逐次操作证据；后续必须执行规定的功能测试和真实浏览器验收。
