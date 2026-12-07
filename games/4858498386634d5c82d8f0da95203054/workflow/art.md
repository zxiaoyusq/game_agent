# Coin Trail 美术资源阶段记录

## 范围与采用依据

当前阶段 art，attempt=1。沿用用户明确授权及 workflow/prototype.md：仅将原金币 SVG 调整为琥珀橙色，保持96×96尺寸、星形、原按压动画；assets/logo.svg 与 tests/rules.test.mjs 完全不变。无需图片生成、外部素材、概念图或额外风格选择，不改玩法代码、HTML、CSS、布局或技术栈。

已完整读取本轮冻结的 existing-game-iteration/SKILL.md 与 game-reverse-engineering/modules/h5-canvas-reskin/SKILL.md，并读取后者 end-to-end-orchestration.md、component-restoration.md 正文。采用既定设计直接承接、最小替换、原几何母版、替换前备份、最终文件哈希及静态/运行证据分开的原则。当前为DOM/SVG静态工程，不虚构Canvas图集、HTML工作台回传或设备工具使用，也不新增无需求的工作台页面。没有新增用户确认需求。

## 原版与实际读取证据

- 已读取 workflow/prototype.md：原型首次写入前 prepare_project_environment 的 ready=true，原版构建SHA256为 cfb81da109e2df09ca84f2d44f6612706b2aeefbb1198f4b5be78ff6b0244d63。
- 实际读取 evidence/baseline-import-browser.json：桌面1280×800、手机390×844，HTTP200，errors=[]，passed=true；读取原版桌面截图，核对原金黄色圆形星币、英文界面和New game的装配位置。这是原版加载证据，不是新版交互验收。
- 实际读取 assets/coin.svg、assets/logo.svg、index.html、style.css、tests/rules.test.mjs。
- index.html 原金币路径同时用于点击按钮图像及favicon；logo为独立文件。style.css 原有 #coin img 宽度96px、#coin:active scale(.9)、transform .15s过渡。
- 修改前 get_project_changes：modified=[]、deleted=[]、unchanged_count=7，已有新增 scripts/import-check.mjs 为原型阶段产物。

## 实际美术改动

修改前将原金币逐字节备份至 workflow/art-original-coin.svg。inspect_assets确认备份252字节，SHA256与原金币一致。

assets/coin.svg 只作以下三处精确颜色替换：

| 部位 | 原值 | 本轮值 |
| --- | --- | --- |
| 圆面 fill | #f7cc58 | #f59e0b |
| 圆边 stroke | #bf8b25 | #b45309 |
| 星形 fill | #90661e | #78350f |

最终SVG已重新读取。保留width=96、height=96、viewBox=0 0 96 96，圆心48/48、半径44、描边7；星形仍为原★文本，x=48、y=63、居中、字号40。节点、尺寸、几何、透明背景语义及文件名不变，不栅格化，不引入新造型或字体。style.css未修改，按压动画源码原样保留。

## 最终真实指纹

来自本阶段修改后的 inspect_assets，不以声明替代实际文件：

| 文件 | 字节数 | SHA256 |
| --- | ---: | --- |
| assets/coin.svg | 252 | 44b221d79cc224b394b60a88feaee01ee09e2eef2a7f0a73c2bce5dbe9ded49b |
| assets/logo.svg | 117 | 2639c0699a2c94a0402bffe00baa223b90587b534acef7ce5e0f4f3d3f330f56 |
| workflow/art-original-coin.svg | 252 | 81c87fc1f5318926ce7e683e88d12e111bb0bb7d129d58526f07f2953b946c4b |
| style.css | 542 | 424ff3c8087800b54c3c498922b88f24311f91d0822e1c8b9b405c2453b4e8e4 |
| tests/rules.test.mjs | 469 | 6d1fb4867e94e6d8680f7d3378bc029fe90033a1324a86313f74320e0eee8503 |

logo及原测试与原型记录的原始SHA256完全一致。已写 workflow/art-manifest.json，实际运行素材两项均含字符串path/sha256/usage/source，另列动画源码、原始备份、保护文件及验证边界。

## 差异与交接

换色后的 get_project_changes 返回 modified=[assets/coin.svg]、deleted=[]、unchanged_count=6；原始文件仅金币被改，原结构、HTML、CSS、JS及原测试保持。工具差异列表未列workflow文档，但write_file已实际写入本报告、清单及备份，不把工具过滤后的清单当作所有文件的完整列表。scripts/import-check.mjs是上游已有新增文件，本阶段未编辑。

本阶段完成静态资源契约、备份及哈希核验，不声明最终浏览器视觉、按压动画或玩法测试通过。隔离build/test/check仅代码与测试阶段可用，本阶段未执行，未用run_validation或其他工具绕过。未更新.game-agent/build，不把其中旧构建及原版截图当作本次换色的发布产物。

代码阶段仍须在原代码上实现+2/10分规则及Pause/Resume、New game解除暂停；更新原型新增浏览器脚本中的旧+1/5断言，但不得改原测试。最终资源或源码修改后依次执行validate_imported_project(build/test/check)，真实桌面/手机浏览器验收96×96、橙色主体和星形辨识、按压/松开动画、favicon加载、英文界面及完整功能回归。保存最终构建截图和evidence/import-browser.json。原金币备份仅供对照/回滚，不接入页面。

未解决项：最终浏览器装配与视觉检查待下游执行；不属于素材生成失败。没有新增美术范围或外部依赖。本阶段不自行确认阶段，不发布。
