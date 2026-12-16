# Savanna Pair Trail · 代码集成报告

## 来源与交付边界

- 原游戏：**Monster Duo 1.37.02 — PotatoJam**，署名显示于独立 H5 页脚。原运行 ZIP 的 SHA-256 为 `460e021fbb2a3e8252fb30bbc7acc77367a381f42700ebc31f3b5fb66c9f46d3`；同版本恢复工程 ZIP 为 `2d0e97e5f522480152221e3f9378aacd50e50c40b154a8427f97946d5bdcb7ec`。来源识别为 Defold，`static-web` 仅表示新入口的托管方式。原运行包依赖宿主，未运行、未修改其 Poki 限制，也没有证明完整 Defold 工程可独立重建。
- 恢复工程保留 `defold/` 下脚本、关卡、配置、图集、原图、音频和动画定义；保护 `game-data/{lua,art,source}.json`，未回写原 Defold 资源。相对导入基线，仅替换根 `index.html` 占位，无删除、1,116 个基线文件保持不变。代码、美术包和验证脚本为新增文件。
- 采用冻结的「已有游戏工程迭代」方案核对基线；「游戏美术换皮流水线」用于映射、回退和实播取证，不视为具有 Cocos/Unity 内嵌改包或 Defold 重建能力。

## 实装与重要取舍

| 位置 | 实现与边界 |
|---|---|
| `index.html`、`h5/game.mjs`、`h5/style.css` | 私有 H5 入口；Canvas 2D 棋盘、DOM 点击/触控与对话层；主题地图、收藏、宝箱、设置、暂停和结算。使用原英俄文本及所接入的原音频，适配新界面所需文案。布局与原 Defold GUI 并非逐像素复刻。 |
| `h5/core.mjs`、`h5/session-source.mjs` | 从 `game-data/lua.json` 加载白名单内的恢复 Lua，利用随包 MIT Fengari 执行；按原 Poki 清单取 5 份平台数值配置及共享导出配置，不执行宿主代码。桥接 Defold 资源、向量、时钟和消息。配对、寻路、计分、状态流转与原交易走 Lua，不以 JS 重写；动画期间锁输入，完成时一次性提交回合。 |
| `public/assets/savanna/`、`h5/art.mjs` | 按原帧 ID 映射草原长景、陶土九宫格盘、蛋牌/剪纸动物、地形、常用 UI 和消除纹理。共享蛋帧加收藏形状徽记，只改变识别外观，不改变匹配身份；盖板遮住图案。主题 CSS/DOM 和 Canvas 都接入正式试玩，不是加载图。`?original-art` 解绑主题，按原帧回退，非完整原版界面复刻。 |
| `h5/effects.mjs`、`h5/{particles,finger}.json` | 投影保留三档消除、冰、盖板五组粒子的时序和帧引用；仅配对的 blur 换为主题尘粒。教学手播放原 `finger_tap` 时间线并画原附件；仅实现所需的受限 region/weighted mesh，不宣称支持通用 Spine。原定义随工程保留，原有五组粒子与教学手继续使用可审计的本地投影；本轮接入的其他原定义见下。未改工厂静态过滤器。 |
| 本地服务与存档 | 不接广告、IAP、分析或 Poki SDK，不伪造平台权益。教学后按原规则用钥匙领关卡箱、用本地金币购 6 号箱并用免费卡升级；不额外开放 0 级宝石升级。独立同源键 `savanna-pair-trail:1.37.02:local-v1`，不承诺与原站存档互通；不同域、端口、浏览器或清除站点数据均不沿用该档。 |

以上为本轮自主工程取舍，不是用户逐项确认。沿用美术阶段的帧映射及无损回退，不生成或覆盖原图集。

## 启动方式

工厂使用私有暂存入口 `.game-agent/build/index.html`。下载工程后可在解包根目录执行 `python3 -m http.server 8000 --bind 127.0.0.1`，访问 `http://127.0.0.1:8000/index.html`，不要以 `file://` 打开。需要能够加载 ES 模块和 Canvas 的现代浏览器，无插件、无需外网。Fengari 使用随包版本及 `vendor/fengari-license.txt`；该版本需要脚本 CSP `unsafe-eval`，其余资源限制在同源，仅用于私有本地入口。不是公开发布配置。

## 本轮定向修复：QA-03 炸弹回归的随机前提

本轮唯一测试代码变更为 `tests/core.test.mjs` 的真实炸弹关用例。独立诊断保留不动：种子 `1` 的合法对全含炸弹，不能假定每次发牌都有非炸弹配对。开发时一次性探索确认隔离 Lua VM 的 `os.time=1700000000`、`math.randomseed(2)` 能在原 `02_17_01` 依次连接牌 ID `[16,21]`、`[28,33]`。最终用例只使用这组输入，不搜种子、不回退、不重试。逐步验证当前盘、回合状态和预定牌对合法且不含炸弹，再调用真实点击与回合提交。保留初始 `[2,2,4,4]`、两次递减、`bomb` 状态、拒绝领奖和重开计数复位断言。未改玩家入口、Lua、发牌随机性、关卡、适配代码、美术、动效计划或其他测试。

- `inspect_original_motion` 与 `check_motion_plan(check_review=false)` 核验原映射 211 项不变，抽查仅 `hand`、`examples`、`hintEdge`、`match`、`bomb`。`prepare_import_browser` 成功；最终 `build`、`test`、`check` 均首轮退出 0，测试 **15/15、无跳过**，项目与平台浏览器检查均退出 0。源摘要 `01069bd81854a4440679fdd2b016850562938cbce6c2d64872db3956465cd9dc`，暂存 555 个文件、10,007,697 字节，构建摘要 `596598a8598fc1ce255651c8110f53924023ddf8d256e6a0c38b85696f6531f2` 与返修前一致。相对最初导入为 25 新增、仅 `index.html` 修改、0 删除、1,116 个基线文件不变；这不是本轮改动数量。
- 本轮同构建动效探针退出 0，[时序报告](../evidence/motion/269d5518edc244cfbfe54829bf3ab9e4/report.json) 共 22 帧。已读用户原教学局部图并检查当前手机局内画面中示例与实牌分离。下列代表 PNG 已请求读取；平台对此批只回传原件路径与 SHA-256，组内结论以本轮时序与断言为准，不称已逐帧目视或实跑原 Defold 宿主。37 个未抽查本地组不填结论；三组原宿主分支的范围不变。

| 抽查组 | 本轮取证与断言 |
|---|---|
| `hand` | [换指帧](../evidence/motion/269d5518edc244cfbfe54829bf3ab9e4/hand-2.png) 白手对准右侧第二枚实牌；时序记录另检查首指、暂停隐藏、取消回指。 |
| `examples` | [三段闪亮帧](../evidence/motion/269d5518edc244cfbfe54829bf3ab9e4/examples-5.png) 独立的直线、一拐、两拐示例在实牌上方，不遮住可点牌；脚本检查逐次出现及第三对后移除。 |
| `hintEdge` | [空闲提示帧](../evidence/motion/269d5518edc244cfbfe54829bf3ab9e4/hintEdge-2.png) 两枚真实目标恢复亮边与边缘粒子、无白手；脚本检查旧提示撤除及空闲窗口。 |
| `match` | 动效探针记录消除前后；本轮测试补测 [即时连线帧](../evidence/match-click/line.png) 可见线连接下方两枚实牌，并非上方示例。Canvas 中点 RGBA `239,190,118,255`，同次补测记录粒子及回收。 |
| `bomb` | [递减帧](../evidence/motion/269d5518edc244cfbfe54829bf3ab9e4/bomb-4.png) `01/03/05` 可读。浏览器脚本经受控存档操作真实关卡，比较引线区域两相位像素，断言逐张停播、失败清理和重开恢复；不以静态帧推断引线时长或震幅。 |

- 最终 `index.html` 的 [桌面实操](../evidence/gameplay/388bf85da56f4b87a0c06e00f837760b/report.json) 和 [模拟手机竖屏实操](../evidence/gameplay/a15fc0e89c6a43829adbeff8e4ce77d8/report.json) 均先观察开局，再按 Enter、点两张实牌；`Tile selected`、`Pair cleared` 断言通过，各有 5 张不同截图，`recovery_evidence.missing=[]`。手机清除后截图可见两处空位、分数 10，以及与牌阵分离的教程示例。实际请求 `game-data/lua.json`，`drawn` 记录草原盘面和牌面、Defold 原格纹和原手附件，区别于仅加载图片。另一次常规门禁的[项目浏览器回归](../evidence/preview/browser-regression.json) 在桌面、模拟触控竖屏/横屏记录教学 9 对、正式首关 20 对、领奖 3 宝石、刷新存档与进入 `01_02_01`；[平台浏览器记录](../evidence/import-browser.json) 保留给工厂。未覆盖物理手机、所有随机种子及所有关卡。
- 当前仅开发通过，未改 `workflow/test.md` 或 `workflow/motion-review.json` 的前轮独立记录。独立阶段应按最终源码复验、更新这两份文件并运行 `check_motion_plan(check_review=true)`，通过后由工厂生成本地可下载包；没有发布，也不将旧 ZIP 视为本轮成品。

## 前轮动效返修记录：来源、触发和适配

原件逐号见 [`original-motion.json`](original-motion.json)，场景、触发、目标行为和实现文件见 [`../tests/motion-plan.json`](../tests/motion-plan.json)；浏览器操作路径见 `scripts/motion-check.mjs`。共 211 项（教学 46、动画 95、特效 70），分为 42 个本地组及 3 个宿主组，编号结构核验通过。用户给出的教学局部图只用于核对示例与实牌的相对位置，未作为画面素材。相对导入基线，`get_project_changes` 复核为 23 新增、仅 `index.html` 修改、无删除、1,116 个文件不变。

- **首局**：`modules/onet/logic/modes/l_howtoplay.lua` 在 `POPUP_START` 后约 0.5 秒请求提示，经 `h5/session-source.mjs` 转接；`collections/scenes/game/help_in_tutorial/help_in_tutorial.gui_script` 的 `C_SHOW` 驱动 `h5/tutorial-view.mjs` 按直线、一拐、两拐累计显示独立牌、黄线和 `1 LINE / 2 LINES / 3 LINES`，闪框延迟约 0.5 秒、三次折返。示例区置于真实牌阵上方空区，不参与点击。白手复用原 Spine 附件与点击时间线；首牌选中换指、同牌取消复位、暂停隐藏及续局恢复。`v_hint.lua` / `hint.particlefx` 的两张牌各两处错相发射投影在实牌边缘，按 105×112 格、300 设计像素/秒移动。第三对后移除主动示例/白手、约五秒空闲仅恢复亮边，是本轮 H5 适配。
- **QA-01**：Fengari 枚举 `level_creator.lua` 恢复件的图层顺序可能与原环境不同，导致 `specials` 丢失。仅在原 loader 捕获炸弹格而表缺失时，用同源 `d.bomb_n` 补 `{timer}`；配对、牌生成、递减与失效仍由原 Lua 决定。`h5/game.mjs` 按 `v_bomb.lua` 的顺序绘制 `play_bomb` 及计数，归零后逐牌切爆裂帧、播放粒子与震屏（相邻爆点设计间隔 0.25 秒），最后等待约 1 秒再显示失败窗。延迟与震屏为 Canvas 时间投影，非原 Defold GPU 逐帧重现。
- **局内与界面**：`h5/game.mjs`/`style.css` 补入场与盘间、飞分和计时、风/回绕、火箭命中、重排、地图与树、工具教学、箱锁和奖励、钱包过渡；`session-source.mjs` 接原教学配置及交易，确认赠礼仅保存教学完成，不再发资产。`h5/effects.mjs` 另直接读取可用的 bomb、rocket、tips、gift `.particlefx` 与手/箱 `.spinejson`，仅实现所需的 region/weighted mesh 等受限投影。恢复件 `defold/sources/game/particles/monster_back.particlefx` 为零字节，`cards.lua` 的独立 `blur.png` 循环保留，不能视为原卡背粒子已播。`tips` 引擎内置光使用径向光近似。
- **宿主与本地演出分开**：`shopHost` 的现金购买、`ratingHost` 外链、`videoHost` 广告完成回调不启用；本地箱、金币、进度、奖励显示不以宿主服务代替。原 Defold 宿主未启动，`?original-art` 仅是 H5 资源回退，不是原版实测。

### QA-02：#174 炸弹引线循环

- **原件调用链**：`defold/modules/onet/view/tiles.lua:176–205,270` 挂载并停止发射器；同目录 `field_anim.lua:62–68,101–105,134–139` 随牌面入场、隐藏切换；`v_bomb.lua:31–42` 在每张牌自己的起爆时刻停播。`defold/sources/game/particles/bomb_barker/bomb_barker.go` 的原锚点为 `(28,44)`；同目录 `bomb_barker.particlefx` 有三路循环：内置光团加色（0.3 秒、名义 20 粒/秒）、`part_ice` 火花加色（0.1 秒、33 粒/秒）、内置光团普通透明混合（0.3 秒、5 粒/秒）。此前已有起爆粒子，但它不能替代引线。
- **复用与适配**：`h5/effects.mjs` 直接读恢复件的发射配置和循环模式，以有界的重叠周期绘制；`part_ice` 沿用帧映射，内置光团用 Canvas 径向渐变近似。`h5/game.mjs` 由真实可见存活炸弹驱动重绘；按主题和原图回退徽记分别校正缩放后火花位置，并裁剪以免遮住计数。隐藏、移除和起爆均停播，还没起爆的牌继续发射；失败清理，重开创建新一轮。减少动态效果模式使用固定相位。本轮只改渲染与测试，不改 Lua 规则、计数、结算或原配置。未声称复现 Defold 世界坐标、修饰器及每帧像素。
- **回归**：单元测试核验三路原发射配置及重复周期。真实关卡探针比较静止棋盘内同一引线区域相隔 0.75 秒的实际 Canvas 像素，确认不是只加载或静态贴图，并核对计数与回合未变。首次调试暴露探针随意选第一对可能耗尽第二对，现先选有后续不相交合法对的非炸弹配对，提交后再重新查询；不因一次通过宣称覆盖全部种子。

## QA-02 返修后的代码阶段验证

源摘要 `85a5bd40f03c87f24b20ec64fd0a09c977baa13a47a8f7ed1e193d4c5d3bb46e`；构建摘要 `596598a8598fc1ce255651c8110f53924023ddf8d256e6a0c38b85696f6531f2`。原件索引 SHA-256 `4151e15d3f48a142a1739ce30b164dd6db7e12e67cb8034e409a39f79ee69b49`；计划 SHA-256 `4419d0814a57dc50f6ce8dcc16edb32d51c25b0b101bb3c13ff4e6aeab7ac122`，修改游戏前 `check_motion_plan(check_review=false)` 通过。`prepare_import_browser` 成功，最终 `import:build`、`import:test`、`import:check`（项目及平台浏览器）均退出 0；暂存 555 个文件、10,007,697 字节；行为测试 **13/13**，无跳过。原始 `.lua` 随工程交付，网页从 `game-data/lua.json` 加载；实际绘制核验包含 Defold 原图和主题素材，不把预加载当作绘制。

Chromium 桌面 1280×800、模拟触控 390×844 / 844×390 实操：9 对清教学、20 对清 `01_01_01`、暂停续局、领取 3 宝石，刷新后持久化、用本地资源开箱/购箱及升级、推进 `01_02_01`。横屏回退模式实绘原盘图并完成一对。步骤和截图哈希见 [browser-regression.json](../evidence/preview/browser-regression.json)，另有[平台浏览器记录](../evidence/import-browser.json)。[桌面坐标试玩](../evidence/gameplay/45b495a343ae4f5281a55908988ab0fc/report.json)和[手机坐标试玩](../evidence/gameplay/95bb980aefbd4d3280ae2db8d364b093/report.json)先观察入口，再进入、点两张真实牌，选中和消除文字断言通过，均有不同阶段截图，`recovery_evidence.missing=[]`。

最终构建的关键动效探针退出 0；代码阶段已打开本轮重点 PNG 对照牌面目标、遮挡和阶段，不仅核对脚本退出码。逐阶段记录见 [report.json](../evidence/motion/1efdcdf4b7c040d8b577198bdf846dc9/report.json)。只对平台指定五组记录开发验证：

| 场景 | 操作、断言与画面证据（上述目录） |
|---|---|
| `hand` | `hand-1` 至 `hand-4`：首指、点首牌换指、暂停隐藏、恢复后点同牌回到首目标。 |
| `examples` | `examples-1` 至 `examples-6`：按真实前三次成功配对推进，每阶段检查示例数量；二、三段记录初现/闪亮，第三对后清除，画面余 12 张实牌。首提示运行用例检查未早于约 0.5 秒，未给出严格时间上限。手机[竖屏闪示例](../evidence/preview/phone-example-2-flash.png)区与实牌区域分开，另有[横屏三段](../evidence/preview/phone-landscape-example-3-flash.png)。 |
| `hintEdge` | `hintEdge-1/2`：主动教学退出，等待空闲后出现四束边缘提示，不再恢复白手。探针断言约五秒窗口。 |
| `match` | `match-1/2`：真实连接与牌高亮及提交后牌面；首对余 16 张。通用回归另有消除尘粒帧。 |
| `bomb` | 受控存档进入第 17 关并提供测试资源，通过真实配对（必要时使用真实火箭）清第一盘进入 `02_17_02`。`bomb-1` 开始窗遮挡时无引线；`bomb-2/3` 显示初值 `02/04/06` 不变但引线区域随相位变化；`bomb-4` 显示一次配对后 `01` 仍可读且有引线；`bomb-5/6` 分批起爆，已爆牌停播、后续牌续播，尚无失败窗；`bomb-7` 失败后无残留；`bomb-8` 回 `02_17_01`、零步，恢复新牌引线。截帧验证先后与状态，不是精确间隔或震幅测量。 |

## 未验证与独立测试交接

- 平台返回其余 **37 个本地组**为 `unsampled`：不作逐组截图结论。常规通关与开箱不替代这些组的动效核验；旧全量脚本曾因把牌身份与重排后可重新分配的地形效果绑定而误判，不是本轮成品故障证据。未做逐关、全部随机种子、物理手机、其他浏览器及原 Defold 表现等价验收。只排除有来源依据的 `shopHost`、`ratingHost`、`videoHost` 宿主分支；本地界面不因此排除。
- `.game-agent/build/index.html` 是本轮已验证的私有暂存入口。`workflow/test.md` 和 `workflow/motion-review.json` 记录的是返修前独立测试，不覆盖本轮。移交独立测试复跑构建、桌面和手机实操及五组动效，核对现时原件和画面后更新评审，再执行 `check_motion_plan(check_review=true)`；开发探针通过不代替独立签核。
- 现有 `releases/modified-project.zip` 及 `evidence/import-changes.json` 不作为本轮最终交付证明。独立验收通过后，由工厂生成并核对可下载的同版私有 ZIP 与差异文件。本阶段未公开发布，不以旧 ZIP 冒充返修成品。
