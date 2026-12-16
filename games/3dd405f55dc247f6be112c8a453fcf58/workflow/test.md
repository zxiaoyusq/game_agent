# Savanna Pair Trail｜第四阶段：独立返修验收

验收结论=PASS

最终构建首轮通过构建、15 项测试及浏览器门禁。QA-03 的固定种子只作用于原炸弹规则测试的隔离 Lua VM，保留真实关卡及倒数、失败、领奖限制和重开断言。桌面、模拟触屏竖屏与横屏完成局内操作和推进回归；本轮按指定的五组关键动效抽查，未发现需退回开发的问题。本阶段仅更新验收记录，不改游戏、素材、测试或发布配置，未发布。

## 来源、恢复与适配

| 类别 | 证据与范围 |
|---|---|
| 原包 | 《Monster Duo》1.37.02，原作者 PotatoJam，原运行 ZIP SHA-256 `460e021fbb2a3e8252fb30bbc7acc77367a381f42700ebc31f3b5fb66c9f46d3`。按已核验的来源记录和恢复树确认原引擎为 Defold；`static-web` 仅是当前 H5 启动方式。没有启动原运行 ZIP、修改 Poki 宿主及站点限制或访问原站。`standalone_verified=false` 是原恢复记录，不是本轮 H5 的验收结果。 |
| 已恢复部分 | 同版导入 ZIP SHA-256 `2d0e97e5f522480152221e3f9378aacd50e50c40b154a8427f97946d5bdcb7ec`。原 Lua、81 份布局、数值、Defold 图集、图片、音频及动画定义随工程保留；不据此认定可完整重建 Defold。布局逐份与原文和数据投影比对，核验 12×8 双层、连续盘号，另比对 5 份 Poki 数值表和共享配置，不代表逐一通关。 |
| 独立适配 | 根 `index.html`、`h5/` 使用本地 Fengari 执行 `game-data/lua.json` 中的恢复 Lua；浏览器不请求原始 `.lua`。H5 桥接 Defold 资源、向量、时钟和消息，采用 Canvas 2D 与 DOM 呈现、映射输入和回合完成回调、同源本地存档。浏览器读取 `h5/{particles,finger}.json` 投影，使用原粒子参数、教学手原附件及受限骨骼时间线，并非完整 Defold/Spine 运行库。没有广告、购买、分析或平台权益模拟，不承诺原站存档互通。 |

本阶段回读两个冻结 Skill 完整入口：`existing-game-iteration` 1.2.0 用于基线、实操与交付边界，`skinning-pipeline` 1.1.0 用于帧映射、运行绘制和回退复验；未用其 Cocos/Unity 源码回写工具。延续前阶段 AI 取舍（非用户逐项确认）：单独私有入口，不启动原宿主；按帧 ID 绑定草原皮肤且保留原图，颜色和徽记不参与配对判定，动画使用有界投影。

## 本轮同构建回归

`prepare_import_browser` 退出 0。源码 SHA-256 `01069bd81854a4440679fdd2b016850562938cbce6c2d64872db3956465cd9dc`，各门禁前后不变。静态暂存、浏览器检查、动效探针及双端坐标试玩的构建 SHA-256 一致：`596598a8598fc1ce255651c8110f53924023ddf8d256e6a0c38b85696f6531f2`，与开发交接及定种修复前的浏览器产物一致。

| 门禁 | 本轮实测（均为首轮） |
|---|---|
| `import:build` | 退出 0，暂存 555 个静态文件、10,007,697 字节。 |
| `import:test` | 退出 0，15/15 通过，无跳过；种子 1 反例诊断和种子 2 真实炸弹关规则回归均通过。 |
| `import:check` | 项目脚本与平台浏览器均退出 0。Chromium 桌面 1280×800、模拟触控 390×844 与 844×390；只读 `trailReadout()` 查合法对后按真实目标点击/触控。绘制证据取局内探针和回归，不以通用首页探测代替。 |

主循环在三种视口均通过：`00_01_01` 18 张牌、选中/取消/配对，9 对清教学；进入地图和收藏；`01_01_01` 40 张牌、暂停/继续、20 对清盘；领奖增加 3 宝石，刷新后钱包及进度不变；本地开箱/购箱、用免费卡升级，进入 `01_02_01` 见升级动物牌。横屏另以 `?original-art` 完成一对并确认原棋盘图实际绘制，非整套原界面复刻。回归步骤、资源 URL、截图及哈希见 [browser-regression.json](../evidence/preview/browser-regression.json)，平台通用记录见 [import-browser.json](../evidence/import-browser.json)。

## 坐标实操和截图

[桌面坐标实操](../evidence/gameplay/25cc2e500b684bfbac2499687724b3e2/report.json) 与 [手机坐标实操](../evidence/gameplay/f776cb80e9d34cdb9ef0ce8449749ed0/report.json) 均先 `observe`，再用 Enter 进入并点按两张实牌。各留五张不同哈希的截图；开始、进局、`Tile selected` 和 `Pair cleared` 的可见文字断言通过，`recovery_evidence.missing=[]`。目视 [手机起始帧](../evidence/gameplay/f776cb80e9d34cdb9ef0ce8449749ed0/step-1.png)，主题教学窗口、Play 和作者署名可见。局内代表 PNG 本批读取仅返回路径及哈希；局内实操、换皮和清盘依同构建操作断言、绘制 URL 与浏览器回归核验，不能称为逐帧目视。手机为模拟触控，不是实机。

## 美术差异和运行资源

- `workflow/art-manifest.json` 是历史美术交接，最终运行引用须以本轮绘制 URL 为准。`public/assets/savanna/skin-map.json` 绑定 8 张已接入主题图：`grassland.webp`（背景）、`board.svg`（托盘）、`terrain.svg`（地形、牌底、连线）、`eggs.svg`（蛋）、`fauna.svg`（升级动物）、`flora.svg`（植物）、`interface.svg`（界面与徽记）、`dust.svg`（消除）。没有覆写原 PNG、图集、动画或引用 ID。
- 探针报告 `received` 含 `game-data/lua.json`，`drawn` 记录 8 张主题图为 Canvas 或 DOM 使用，并含 `defold/sources/game/art/images/bkg/play_board_cell.png` 原图底纹和 `defold/sources/game/art/images/gui_animations/finger*.png` 教学手附件。报告 `source_images` 亦含只收到的图片（例如默认主题的 `back_part.png` 和 `play_board.png`）；不把收到/预加载当作绘制。升级动物确实出现在正常第二关，不以启动界面或工具预览代替；并不代表每种动物、特效或界面状态都审过。
- `get_project_changes`：相对原导入仅根 `index.html` 修改，25 项新增（H5、主题资源、脚本及测试），0 删除、1,116 项未变；`defold/` 和 `game-data/{lua,art,source}.json` 未改。阶段内未新增脚本，仅更新报告和逐组评审；已有诊断与即时连线补测由本轮常规门禁重新执行。

## 五组关键动效抽查

[来源索引](original-motion.json) 和 [计划](../tests/motion-plan.json) 仍覆盖 211 个编号（46 教学、95 动画、70 特效），42 个本地组。最终构建 `probe_original_motion` 首轮退出 0，生成 [本轮独立报告与 22 帧](../evidence/motion/4ea6c25c8c44493887022460a2bee41b/report.json)。已目视用户提供的原版教学局部图：上方独立示例牌和亮黄路径，下方实牌亮边及白手；它不是本轮原宿主实跑。已请求读取本轮代表 PNG，工具对本批动效及局内帧只返回原件引用与哈希，以下签核使用原件依据、真实输入断言和 Canvas 像素证据，不把帧标签或哈希说成已目视。

| 组 | 本轮证据与比较 |
|---|---|
| `hand` | 原 Lua `C_SHOW/C_HIDE`、原手附件和时间线投影；`hand-1–4` 首指、换指、暂停隐藏、继续及取消回指，目标 ID 有断言。主动回首指是适配。 |
| `examples` | 原 GUI 累计 `C_SHOW`、约 0.5 秒延时及三次 ping-pong；`examples-1–6` 检查按真实前三对逐步切换到直线、一拐、两拐，第三对后回收。精确闪框时长未测。 |
| `hintEdge` | `v_hint.lua` + `hint.particlefx` 两牌各两束；`hintEdge-1–2` 撤销旧提示，4–5.5 秒空闲后恢复四束而不再出现白手。 |
| `match` | 原 `lines.lua` 显隐为 0.1/0.2 秒；`match-1–2` 是真实配对阶段，瞬时连线以本轮常规测试另取 [Canvas 连线](../evidence/match-click/line.png)、[粒子](../evidence/match-click/burst.png)、[回收](../evidence/match-click/after.png) 为准：路径中点 RGBA `239,190,118,255`，消除后 18→16。上方示例不作为实牌连线证据。 |
| `bomb` | 原 `tiles.lua`/`field_anim.lua`/`v_bomb.lua` 控制 #174 引线和起爆；三路原发射参数作 H5 投影。受控本地存档用真实操作推进 `02_17_01→02_17_02`。`bomb-1–8` 断言开始窗无引线，0.75 秒相位差有引线区域像素变化而 02/04/06 不变，配对后最短计数为 01，分批起爆逐牌停播，失败清理，重开第一盘零步恢复。震幅、爆点间隔和所有计数的视觉遮挡未量测。 |

### QA-03：仅修复了炸弹单测的随机前提

- 本轮 `import:test` 中，种子 1 的诊断仍在真实 `02_17_01` 得到两对合法牌 `[16,21]`、`[76,81]`，均含炸弹，非炸弹候选为空；原随机单测的前提不普适，但这不构成游戏卡死。
- 上游修复位于 `tests/core.test.mjs:179–212`：在隔离 VM 固定 `os.time=1700000000` 和 Lua 种子 2，固定两次点击路线 `[16,21]`、`[28,33]`，不重抽或重试。核对测试仍调用真实 `start(2,17)` 和 Lua 回合接口，并断言真实布局、`playing`/步数、两对合法且均不含炸弹、初值 `[2,2,4,4]`、递减至 `[1,1,3,3]` 和 `[0,0,2,2]`、炸弹失败、拒绝领奖和重开计数恢复。独立门禁首轮通过；玩家发牌随机性、原 Lua 及关卡没有被固定。

## 排除、未验证与交付

`check_motion_plan(check_review=true)` 通过。[逐组独立评审](motion-review.json) 仅排除有关宿主的三个分支：`shopHost` 原 Poki 关闭付费 offer；`ratingHost` 原开关禁用评分入口；`videoHost` 需要真实广告成功回调，私有入口不接入、不模拟奖励。未将本地赠礼、开箱和设置一并排除。其余 **37 个本地组为 `unsampled`**，不采集本轮专项帧、不填组结论、不计入通过；旧全量脚本曾把牌身份与重排后可重新分配的地形效果绑定，该历史测试假设不作为本轮游戏故障证据。未逐关通关、遍历种子、逐帧等价比对、原宿主实测，未验证物理手机、其他浏览器和完整辅助访问。

独立预览入口：`.game-agent/build/index.html`。本轮 ZIP 与差异报告由工厂验收流程生成，旧 `releases/modified-project.zip` 或旧差异文件不作为本轮交付，不自行打包或公开发布。私有包解包后在根目录运行 `python3 -m http.server 8000 --bind 127.0.0.1`，访问 `http://127.0.0.1:8000/index.html`，不用 `file://`。
