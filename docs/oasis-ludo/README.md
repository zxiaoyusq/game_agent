# Oasis Ludo

Oasis Ludo 是在作者的 Cocos Creator Web 发布包上制作的商路主题版本。工程副本和试玩入口分开存放，外层页面负责把宽屏桌面适配为竖屏游戏视口。[游戏工程](../../games/oasis-ludo) · [试玩页源码](../../frontend/public/previews/oasis-ludo/index.html)

## 试玩

在工作台首页打开「产出游戏」，搜索并选中 **Oasis Ludo**。详情里的「新窗口打开」「下载试玩 ZIP」「下载美术源包」均指向该游戏的公开静态地址。也可以直接打开试玩页，左右滑动大厅中央的模式卡，选择 **Local → 4P → Play** 开始同屏四人局。电脑用鼠标按住模式卡左右拖动。轮到自己时点击座位上的骰子，再点亮起的棋子。[打开 Oasis Ludo](https://pagent.ahagamecenter.com/games/oasis-ludo/index.html)

人机对局选择 **Computer → Classic**，再选两人。在可选的开局奖励弹窗点击右上角的叉，会按普通规则开局。

试玩 ZIP 含完整网页游戏，美术源包含透明母图、散件和回填工具。[下载试玩 ZIP](https://pagent.ahagamecenter.com/games/oasis-ludo/downloads/oasis-ludo-web.zip) · [下载美术源包](https://pagent.ahagamecenter.com/games/oasis-ludo/downloads/oasis-ludo-art-source.zip)

解压试玩 ZIP 后也可在本地运行。打开终端，进入含最外层 `index.html` 和 `game/` 的目录，运行 `python3 -m http.server 8080`，然后打开 `http://localhost:8080/`。

## 渠道广告包

提交渠道时上传整份 ZIP，入口选根目录的 `index.html`。这个入口按上传模板的游戏 ID `5027498` 初始化 SDK，使用模板分配的开屏、底部 Banner 和广告渠道配置。游戏代码位于 `game/`，正式包已关闭广告测试开关。[下载渠道 ZIP](https://pagent.ahagamecenter.com/games/oasis-ludo/downloads/oasis-ludo-channel.zip)

在大厅点击领金币按钮可以验证激励广告。完整观看后立即保存 1,000 金币和冷却时间，提前关闭或超时可重新尝试。在 **Local → 4P → Play** 开局、从棋局设置退出时可以验证插屏。渠道返回限频或无广告时，玩家仍可完成开局或退局。外层按次绑定回调，隔离上一次广告迟到的结果。

从工程根目录运行以下命令可复现交付包。将成品解压到单独目录后，可用本地 HTTP 服务运行回归脚本，第二条命令的地址指向该目录的入口。脚本会模拟 SDK，不产生正式广告展示。真实广告填充和广告后台记录需在渠道内核验。

```sh
python docs/oasis-ludo/channel/build.py frontend/public/games/oasis-ludo/downloads/oasis-ludo-web.zip /tmp/oasis-ludo-channel.zip
PLAYWRIGHT_MODULE="$PWD/games/ludo-classic-reskin/node_modules/playwright/index.mjs" node docs/oasis-ludo/channel/check.mjs http://127.0.0.1:8080/index.html
```

## AHA 上架物料

上传包按 Rail Dash Africa 样包的文件名交付 11 件素材。4 张横竖幅、3 张浮窗和 Hotgame 海报采用定稿头巾棋。两张 GIF 从新版同屏四人局和人机快速局分别录制，商店图标上半部展示四色棋盘、骰子和蓝色月牙头巾棋，下半部展示象牙白 OASIS 和金色 LUDO 双行字标。运营预览页可播放动图并逐张下载原尺寸文件。[下载 512 像素图标](https://pagent.ahagamecenter.com/games/oasis-ludo/downloads/oasis-ludo-icon-512.png) · [下载上架物料 ZIP](https://pagent.ahagamecenter.com/games/oasis-ludo/downloads/oasis-ludo-aha-store-materials.zip) · [查看运营预览](https://pagent.ahagamecenter.com/games/oasis-ludo/downloads/oasis-ludo-aha-store-preview.html) · [规格与制作记录](01上架物料/尺寸清单.md)

## 发布包大小

以下是实际下载包的大小，以 1 MB 等于 1,000,000 字节计算。解压大小为归档内所有文件的字节数之和。

| H5 游戏 | 试玩 ZIP | 解压大小 |
| --- | ---: | ---: |
| 作者提供的 Just Ludo | 3.33 MB | 5.53 MB |
| Oasis Ludo 优化前 | 10.93 MB | 13.14 MB |
| Oasis Ludo 商队头巾版（带标题图标） | 3.95 MB | 6.16 MB |

2026 年 11 月的压缩优化将 8 张换皮图集在 ZIP 中的体积从 8.18 MB 降到 1.34 MB。发布时按用途压缩 WebP 的颜色，棋子和小箭头采用更高质量。该次压缩保留了图集和启动图的尺寸与每个像素的透明度。母图及透明散件随独立的美术源包交付，源包中的装配脚本可从作者原包重建当前试玩内容。[装配脚本](repack.py) · [逐项核验与包哈希](verification.json)

## 本次换皮

启动画面和大厅采用同一套双行字标，上排为象牙白 OASIS，下排为琥珀金 LUDO，右上保留翡翠指针。添加到桌面引导里的图标及其图内名称、浏览器标题、分享标题和手机桌面名称均为 Oasis Ludo。实际游戏截图和透明母图可直接查看。[大厅与棋盘](preview.jpg) · [透明 Logo](logo.png)

| 游戏位置 | 采用的美术 |
| --- | --- |
| 大厅和模式轮播 | 象牙白与琥珀金字标、指南针、驮货骆驼与骰子、人机向导、同屏对局、罗盘奖杯和奖励货箱 |
| 棋盘与营地 | 象牙路石、四色归家道、八芒驿站、中央罗盘和四个商队庭院 |
| 棋子与席位 | A 款圆头商队棋，头巾正面有象牙色阵营徽记。珊瑚为拱门、翡翠为双叶、靛蓝为月牙、琥珀为太阳。房间与棋局座框沿用相应队色 |
| 其他相关画面 | 按实际棋局更新过场底图和开局出子说明图，幸运转盘标题换成黄铜指南针 |

2026 年 12 月 3 日将选定的 A 款原画回填到四色棋子与五张内嵌画面。Classic 和 Quick 规则图分别显示四枚和一枚棋子到达终点，Ludo Cup 海报两侧的气泡中各放一枚头巾棋。游戏使用原来的图帧尺寸和脚底落点。同队四枚棋子共用一张贴图，1 至 4 的编号画在四个起点旁，移动时看棋子上的阵营徽记。席位和方向遵循原规则，典型四人局左上为珊瑚、右上为翡翠、左下为靛蓝、右下为琥珀。菜单文字、头像和骰子动画由原游戏提供。

棋子在营地和赛道上使用相同的尺寸。快速开局的双棋沿对角线错开，三枚及以上同格时分行叠放。轮到选棋时由光圈提示可走的棋子，走到只剩一枚时自动回到格心。[双棋开局对比](opening-stack.png) · [三蓝一金同格实测截图](https://pagent.ahagamecenter.com/games/oasis-ludo/evidence/crowded-stack.png)

头巾版已在 390 × 720 触屏模拟和 1280 × 800 桌面鼠标环境重新通过同格 1 至 16 枚、混色点选和走棋回归。

2026 年 11 月 27 日用四人局复现了三枚蓝棋与一枚金棋同格。旧版在落定时把四枚棋子缩至 50%，选棋时三枚蓝棋变为 75%。修正后，手机触屏模拟和桌面鼠标均测得四枚棋子的宽高为单枚的 100%，可以从混色棋堆点出一枚蓝棋。回归脚本也逐枚检查了安全格容纳 1 至 16 枚棋子的情况，以及普通赛道和归家道的同队叠放。[浏览器回归脚本](../../frontend/scripts/check-oasis-ludo-stack.mjs)

## 美术工具与验收

- [game-h5-canvas-reskin](../../ref/公司skill整合/game-reverse-engineering/modules/h5-canvas-reskin/SKILL.md) 用于定稿对照、原包基线、换皮范围与浏览器验收。
- [cocos-reverse-engineering](../../ref/公司skill整合/game-reverse-engineering/modules/cocos-reverse-engineering/SKILL.md) 用于核对 Cocos 2.x 的 UUID、运行时图帧、图集矩形和旋转方向。
- [casual-game-art-style](../../ref/公司skill整合/azure-image2-generation/modules/casual-game-art-style/SKILL.md) 用于商队符号、材质和小屏层次。内置 `imagegen` 以选定的双屏稿为参考生成了八张透明母图。

原包的 195 个文件中，182 个在本版与原 ZIP 逐字节相同。商路主题合计在 9 张 WebP 图集上替换 53 帧，改名涉及其中两帧。散件装配时仅覆盖指定矩形，发布时对图集整页进行颜色编码。当前游戏另有手机桌面图标，游戏目录共 196 个运行文件，试玩 ZIP 另含外层入口。原始压缩包的 SHA-256 为 `190f2525f6b18b7104b5ee5fe28eb91d52996b2d73c9a4b2e8f73311be72de55`。[逐图集核验清单](verification.json)

手机测试使用 390 × 720 的 Chromium 触屏模拟，桌面使用 1280 × 800 的鼠标输入。测试覆盖读取启动画面、进入大厅、开局、掷骰和选棋。游戏内的“添加到桌面”引导图标通过载入其宿主预制体核验。试玩页及游戏共 197 个文件均通过站点源站 HTTP 内容核验。2026 年 12 月 3 日，服务器直连以及成都、新加坡两处公网探测在连接 HTTPS 时超时。[公网探测记录](https://api.globalping.io/v1/measurements/2s844nWGPBVexT0QY00021cAI)站外广告 SDK 在浏览器验收时隔离。下方对照图保留作者原版画面作比较，走棋录像记录商路版棋盘。[原版与 Oasis Ludo 对照](comparison.jpg) · [走棋录像](gameplay.mp4)

美术源包含头巾版实机截图、九张母图、53 张正向散件、图集映射、网页入口和回填工具。包内 `prepare_pawns.py` 可从透明头巾母图重新导出四色棋子。可以用作者原始 ZIP 重建当前版本。[下载美术源包](skin-kit.zip)

本次使用内置 imagegen 编辑字标和图标，按已有 game-h5-canvas-reskin 流程装配和验收。字标提示要求将顶行改为五个大写字母 OASIS，沿用底行金色切面 LUDO、海军蓝描边、黄铜罗盘与翡翠指针，输出透明背景。2026 年 12 月 8 日重新绘制了方形图标，用四色营地和十字赛道表现 Ludo 玩法，前景放置骰子和靛蓝月牙头巾棋。商店图、手机桌面图、浏览器图标和游戏内添加到桌面引导使用同一套原画。
