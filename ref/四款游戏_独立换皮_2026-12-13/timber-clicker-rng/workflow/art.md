# Savanna Axes RNG — 独立美术换皮

## 交付

- 工程入口：`index.html`。沿用原生 DOM、CSS、实时 SVG 和 Canvas 特效；不需要编辑器重建。
- 修改后工程 ZIP：`releases/modified-project.zip`（由工厂验收归档）。美术清单：`workflow/art-manifest.json`。工厂差异归档：`evidence/import-changes.json`。
- 最终桌面实景（1280×800）：`evidence/art-preview/911d012e38d840a2820a743c8f3a2b4b/desktop.png`。
- 最终手机视口实景（390×844，浏览器模拟，非实体手机）：`evidence/art-preview/911d012e38d840a2820a743c8f3a2b4b/mobile.png`。
- 同轮 Chromium 回执：`evidence/art-preview/911d012e38d840a2820a743c8f3a2b4b/report.json`。

## 实际覆盖

本轮按需求给出的“游玩主体场景与常用界面”定义范围；档案中的 Pothole Party 工程获取记录只提供原版资料，不作为上次换皮图稿或像素复刻证据。采用东非稀树草原灵感：赭土与琥珀天空、橄榄绿树冠、陶罐和干草，界面用深陶色、釉青高亮与金色标题；装饰为通用几何菱格，不复刻特定民族或仪式符号。

| 原渲染职责 | 已写回 | 几何、动画及表现范围 |
| --- | --- | --- |
| `Art.scene` → `#sky/#far/#near/#ground/#props` | `js/app.js`；新增并引用 `public/assets/acacia-sky.webp` | 首区重绘天空、层叠台地、远树、云与前景，道具含陶罐及旱草。次区有新树形及同系前景；十区改展示名称及配色，部分后期区复用原几何。首区 WebP 1280×720，从 `Art.scene(0)` 等比 cover，手机裁两侧，无拉伸；其余区仍用各自程序化天幕。背景继续按树高与根部定位。 |
| `Art.tree` 和 `Art.treeImg` → 主树、倒树切片、Domino、树木图鉴 | `js/app.js` | 新伞冠金合欢、猴面包树风格树冠；原 `240×320` viewBox、`t-top/t-base/t-notch`、根线、砍口和旋转支点保留。倒树仍由原 SVG 克隆图形驱动，无静态图替代动画。 |
| `Art.tool` → 砍伐斧、斧架及清单 | `js/app.js` | 更换共享斧柄绕带和描边，保留刀头轮廓、逻辑 ID、稀有度、变体及特效。没有逐件重画斧头。 |
| 目标、设置/声音入口、HP、森林导航、页签、升级、收藏、每日、重植、弹窗 | `css/style.css`、`index.html`、`public/assets/savanna-weave.svg` | 统一常用组件的配色、卡片、描边和状态层级；不是每个弹窗或平台广告组件的独立重绘。浏览器标题、加载页和游戏内面板标题均为 **Savanna Axes RNG**。原英文文案语种及 Fredoka 字体保留。 |

## 验证与局限

- 已从本轮修改后的真实入口打开初始游戏场景。最终两张截图均实见 Acacia Plains、金合欢及前景、初始教学和砍伐 HUD、升级面板、品牌名和纹带。桌面为左右布局，手机为上下布局；原有操作控件没有被新增品牌条遮盖。两端 WebP 均 HTTP 200，响应 SHA-256 与清单一致。工具没有为 CSS 背景输出独立元素截图（`visible_on` 为空）；可见性判断来自读回的整页场景截图，不把网络加载本身当作可见证明。
- 原玩法规则、触控和鼠标监听、掉率与经济数值、存档键、特效时间轴及 CrazyGames 接入未修改；源码检查和运行首屏不等同于完整玩法回归。本轮公开工具能启动浏览器静态美术预览，但未提供可调用的 `validate_imported_project` 或交互驱动接口。未复测持续砍伐、倒树中间帧、后续森林解锁、各页点击和弹窗各状态，也未验证真机、宿主广告或账号同步。原包档案中的砍伐实测属于原版，不作为本轮交互证据。
- 原 canonical、CrazyGames SDK、广告策略、存档和平台限制原样保留；原来源、沿用 Mine Clicker RNG 的源码注释及原字体仍在。没有新增远程依赖、去除署名或发布。改版不表示取得新授权。
- 工程差异为原 `index.html`、`css/style.css`、`js/app.js` 就地修改，加两项本地素材，原游戏文件无删除。需要恢复时从原导入 ZIP 取回这三个文件，并移除新增的两项美术资源。未交付未引用的候选图。
