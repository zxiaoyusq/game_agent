# Just Ludo 美术与 UI 换皮方案

2026 年 11 月 24 日

首选「经典彩漆棋桌」作为基础版本。可在同一套棋盘布局上制作「夜青黄铜棋桌」与「靛蓝印花木桌」两款地区试验皮肤。

概念图由内置 imagegen 依据同一组原包截图制作，左为大厅，右为四人局。图中格数和安全星为示意，实装使用原包的棋格、点击区域与行棋坐标。

## 原包对照

### 大厅

![大厅](evidence/just-ludo-hall.png)

原包在 390 × 720 竖屏下显示吉祥物、JUST LUDO 字标、横滑大模式牌和底部宝箱。保留手指横滑和四个模式位置，重画牌面、描边与主次亮度。

### 四人棋局

![四人棋局](evidence/just-ludo-board.png)

本地运行路径为大厅横滑到 Local，选择 4P，再点 Play。上下各两席，当前骰子与玩家座位相连。橙色桌沿包住十字棋道，四个出生区里各有四枚棋子。

## 地区样本

榜单取 AppsXray 记录的 Google Play 免费桌游日榜。印度与尼日利亚的快照日期为 2026 年 11 月 23 日，阿联酋为 11 月 19 日。三个样本用于选竞品，地区审美偏好仍需当地玩家试玩验证。

| 市场与日期 | 同类游戏 | 免费桌游排名 |
| --- | --- | --- |
| 印度 · 2026-11-23 | [Ludo King](https://play.google.com/store/apps/details?id=com.ludo.king&hl=en&gl=IN) | [第 1 名](https://appsxray.com/charts?category=GAME_BOARD&country=IN) |
| 阿联酋 · 2026-11-19 | [Yalla Ludo](https://play.google.com/store/apps/details?id=com.yalla.yallagames&hl=en&gl=AE) | [第 2 名](https://appsxray.com/charts?category=GAME_BOARD&country=AE) |
| 尼日利亚 · 2026-11-23 | [Naija Ludo](https://play.google.com/store/apps/details?id=com.tonielrosoft.classicludofree&hl=en&gl=NG) | [第 2 名](https://appsxray.com/charts?category=GAME_BOARD&country=NG) |

## 印度 · 经典彩漆棋桌

最适合先做。沿用原包蓝底和玩具质感，把第一眼的注意力留给模式牌，进局后留给骰子。

Ludo King 的大厅和 Just Ludo 已有共同的视觉语言。蓝底上用黄边突出模式，棋面切为干净的四色大块。这个方向能从同一套大厅和棋盘资产开始，改动量最低。 [开发者商店](https://play.google.com/store/apps/details?id=com.ludo.king&hl=en&gl=IN)

![经典彩漆棋桌概念图](concepts/king.png)

建议配色为钴蓝桌布 #18478F、蜂蜜漆边 #E4A735、奶油棋道 #FFF5DF、墨蓝格线 #253855。

### Ludo King · 棋局

![棋局 · 开发者商店展示图](evidence/king-board.png)

四个高饱和棋区围着浅色十字棋道，安全格有星标。棋子带独立轮廓，玩家席和活动骰位围在盘外。 [开发者原图](https://play-lh.googleusercontent.com/UlVbsea-TB3nxYkWLamil6FjjC6rjVEiczSvw2Erm_7JJ7qlHHcVy_5yPW2UbCiN4krvdi8YufUatI5hD3PF=s1280)

### Ludo King · 模式 UI

![模式 UI · 开发者商店展示图](evidence/king-ui.jpg)

蓝色大厅把四个主模式做成黄边图文按钮。每个按钮用一张小图解释操作。Just Ludo 可以让每张横滑牌也有这种辨识度。 [开发者原图](https://play-lh.googleusercontent.com/juQYFe1-7Eds53L7jzmJZnKFmpIGAI3BGK6HLjdaNjmi6gKQmUgCBem6u2eY600kVo4QzoxmRpV9_YyNL7f41g=s1280)

### 换到原包的做法

**大厅与模式选择**　现有 Online 双手机、Computer 机器人、Local 同屏小人和 Cup 奖杯各留一个大图标。把主牌侧边压暗一档，周围签到和奖励减弱高光，吉祥物继续压在字标上。

**棋盘与玩家席**　保留左上红、右上绿、左下蓝、右下黄。奶油白棋道配深蓝灰细线，安全星与出生孔形状沿用原图。漆面棋子只在左上留一处高光，脚下留一圈短影，叠子时仍能看清落点。

**掷骰、移子与结算**　骰子沿用原有翻滚和最终点数帧。可走棋子在原位轻弹一次，落格短暂压扁回弹。结算把胜方棋子和原吉祥物排在一起，主操作沿用琥珀色。

**改动量**　低。先动大厅模式牌、棋盘外框、棋子和六个骰面。第一轮可沿用现有节点和文字位置。

**试玩观察**　手机单手滑到 Computer 或 Local 时，看图能分辨模式。出六点后，在黄色和浅色底上都能看清可走棋子。

## 中东 · 海湾 · 夜青黄铜棋桌

适合优先运营海湾市场。把细节花在桌沿、头像和轮次，棋盘中央继续明亮。

Yalla Ludo 的官方图让棋面、玩家头像和交流信息同屏，模式也各有一张能辨认玩法的插画。这里取玩家席的存在感。夜青和哑黄铜是给 Just Ludo 的新配色。 [开发者商店](https://play.google.com/store/apps/details?id=com.yalla.yallagames&hl=en&gl=AE)

![夜青黄铜棋桌概念图](concepts/yalla.png)

建议配色为午夜青 #103D4C、孔雀青 #187779、哑黄铜 #C7A467、暖瓷白 #FFF2D7。

### Yalla Ludo · 棋局

![棋局 · 开发者商店展示图](evidence/yalla-board.png)

开发者宣传图里有四色对局、底部双头像和对话气泡。可观察棋盘和玩家席的分区，屏外角色和横幅属于宣传构图。 [开发者原图](https://play-lh.googleusercontent.com/rCYT6-pbLXlcMhTYXuMDwbk69Up52VL1CwFo-ylyn26e7qkHLVMi8ylLemPw2P-laT2yzH0X1y2srdNvKfTYpA0=s1280)

### Yalla Ludo · 模式 UI

![模式 UI · 开发者商店展示图](evidence/yalla-ui.png)

模式宣传图露出 Jungle Ludo 和 Snakes & Ladders 两张卡，每张都有独立主图和短标题。可参考卡牌的图文层次。 [开发者原图](https://play-lh.googleusercontent.com/Bu8B5Uj9kedfp31-v6cv17DexjiwVS6FxMwHIOpzVtV69xKHvWrClA43pxiabLjrVhqmPDc7VoCYwKF5_RAtXQ=s1280)

### 换到原包的做法

**大厅与模式选择**　把原有横滑牌做成孔雀青漆面，正中牌用一道哑黄铜边，邻牌降低明度。保留原吉祥物，模式名置于独立短标题区，给阿拉伯文留出连写与换行空间。

**棋盘与玩家席**　暖瓷棋格压在夜青桌布上。几何刻纹只落在桌沿四角，骰面点数用深墨色。轮到谁，就在该玩家头像座内亮起细白环，同时保留原掷骰箭头，避免金边与黄方混在一起。

**掷骰、移子与结算**　换手时白环沿当前头像显现一次，掷骰结束即收。结算用两道短金线在胜者头像两侧展开，底部保留一个清楚的主按钮。

**改动量**　中。主题贴图可先做。若首发有阿语，再动文本层、返回方向和弹窗对齐，逐屏检查字体连写与省略。棋盘格坐标和行棋顺序沿用原包。

**试玩观察**　阿语长昵称和模式名能完整显示。关闭声音后，只看座位亮环和骰子，仍能辨认轮到谁。

## 非洲 · 尼日利亚 · 靛蓝印花木桌

适合把同机对局做成一眼能看懂的棋桌。盘外像印刷桌游，盘内把格线、方向和棋子做清楚。

Naija Ludo 的截图把木纹放在盘外，盘内靠箭头、粗线和圆片说明走向。开局弹窗用大按钮直陈选择。这是尼日利亚单一市场的产品样本。 [开发者商店](https://play.google.com/store/apps/details?id=com.tonielrosoft.classicludofree&hl=en&gl=NG)

![靛蓝印花木桌概念图](concepts/naija.png)

建议配色为胡桃木 #67432F、靛蓝桌布 #243657、米白棋道 #F6E7C9、赭黄印墨 #D69A43。

### Naija Ludo · 棋局

![棋局 · 开发者商店展示图](evidence/naija-board.png)

木纹外框包着四方棋盘，白格上的深色箭头很醒目。中央双骰和盘内头像都属于该图画面。本案沿用 Just Ludo 的骰位与座位。 [开发者原图](https://play-lh.googleusercontent.com/64lOfMqhviBb8CFgicgHDyclsNp_lQh6P_5sD_aqILuD_reQQu9hYzz7JlT4bDMIF9lWLg7u_jr4Xn5e-lSu0YA=s1280)

### Naija Ludo · 模式 UI

![模式 UI · 开发者商店展示图](evidence/naija-ui.png)

Start 弹窗在暖色底上纵向放三枚大按钮，关闭键单独放在右上。可借鉴大触区和简短动词，用来改善原包模式选择弹窗。 [开发者原图](https://play-lh.googleusercontent.com/u-6mrlCiNyWE-FUodxYzOK_bm9q4nxLdrXohXrTC5UQLSFQjoeet-JTF18Om5Frwj2RFoQIOu95N-MEwe2XQWA=s1280)

### 换到原包的做法

**大厅与模式选择**　原有横滑牌改用丝印大图和短标题。Local 用同桌双人图标，Computer 用单人加机器图标。原包二选一弹窗的按钮用实色与深边，便于玩家互相传手机。

**棋盘与玩家席**　胡桃木细纹只占一圈窄桌沿，靛蓝与米色的小几何纹只印盘外。盘内使用米白实色、炭色格线与有轮廓的安全星。棋子保留原立体外形，改成哑光珐琅。

**掷骰、移子与结算**　掷骰后只在可走棋子脚下出现一圈短促白线，落子留下极短接触阴影。胜利时弹出一枚印刷风奖章，主按钮和胜方名字优先显示。

**改动量**　低至中。桌沿、模式图标、棋子和弹窗可用静态贴图完成。脚下提示圈可多用一张小图。适合先验证普通安卓手机上的辨识度。

**试玩观察**　低亮度下仍能分清格线和安全星。将手机递给下一位玩家时，对方能靠昵称和骰位找到自己的回合。

## 原包落地

核对对象为 82251 的 Cocos Web 发布包，共 195 个文件。包里保留了运行时资源表、预制体和 JavaScript。场景索引中的 .fire 路径是导出时保留的逻辑名。大范围调整布局时，优先使用可编辑的 Cocos Creator 源工程。

**大厅和弹窗**　从 Hall 场景和 Texture/atlas/Main_Cmn 定位模式牌、按钮常态与按下态。杯赛可从 Texture/atlas/cupActivity 定位。重画时按原图集矩形、留白和九宫格边界核对。

**棋子、格子和座位**　资源表列有 Prefab/Game/prefab/skin/grass/Chess、MapGrid、PlayerInfo 及 Texture/atlas/original1。先由节点查到实际引用帧，用原尺寸、锚点和透明边替换，四个阵营同时在盘上验证。

**骰子与动效**　现有 Dice 组件播放 dice_anim，完成回调再设置最终点数帧。重绘时一起交付旋转帧和六张静止点数，保留原回调时序。头像提示、棋子回弹可在已有节点上加短动画。

**结算和本地化**　已有 GameSettlementView 和 SettlementItem 可定位胜者与名次。只换色和图形可沿用布局。需要放大触区、改变按钮排列或实现阿语从右向左时，需同步调整 Cocos 节点、文本与命中区。

先用经典彩漆完成一组贯穿大厅、四人棋局和结算的素材，跑通“选模式 → 掷骰 → 可走提示 → 移子 → 结算”。用同一段棋局比较三款桌沿与座位皮肤，可以直接看出哪种画面最容易分清当前玩家和可走棋子。

[制图提示和约束](concepts/briefs.md) · [来源清单](sources.json) · [截图索引](screenshots.json)
