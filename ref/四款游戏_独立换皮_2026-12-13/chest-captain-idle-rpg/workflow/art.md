# Gold Coast Voyagers: Idle RPG · 美术交付

在导入的 CrazyGames v52 Web 工程原位换皮。实查为 WebGL2 战斗与 DOM/CSS 界面，独立美术环节，不迁移引擎、不发布。参考方向采用原游戏就地换皮、覆盖首航及常用画面的范围；Pothole Party 附件是工程获取与基线记录，不是已确认的美术样张。视觉采用西非大西洋海岸幻想：赭色海崖、青绿海水、靛蓝与铁锈色织纹、雪松色木料和黄铜。加载页与默认头像使用同一女性船长形象，不代表甲板人物已换。

## 写回与保护范围

| 位置 | 实际交付 |
|---|---|
| `index.html`、`langs.js`、`ui.js` | 新页面标题、加载页标识、分享标题和 8 种语言的邀请名称。竖横加载图通过 `public/assets/goldcoast-loading*.webp` 正式引用。保留署名 `Cozy Wyvern` 与原版代码显示的 `v1.4.0`；v52 是平台归档版本。 |
| `assets/bg_shallows.webp`、`assets/avatar.webp` | 原路径真实 WebP 换图，保持 2048×1502、256×256。Shallows 保持原地平线参数（0.4802）及原镜像采样、反射和水面动效链路；素材实际 SHA-256 见清单。 |
| `coast-art.js`、`gl.js`、`ui.js` | Driftwood 的帆、船体和旗，以及普通宝箱开闭两态，以原 WebP 作为运行时透明度和明暗母版，重映射 RGB，保留原尺寸、轮廓、甲板定位、挂点、烘焙明暗和原动画。船件在 WebGL 纹理上传前转换；宝箱由 DOM 渲染派生图并缓存，转换失败回退原图。原始船件和箱子 WebP 字节未动；AI 箱、帆稿因透明边缘不合契约未启用。 |
| `coast-art.css`、`assets/goldcoast-weave.svg` | 主面板、空装备槽、任务/等级卡、底栏、中性弹窗和装备比较的装饰材质；不替换稀有度、提示徽章、出售/装备和锁定等功能颜色。 |

保留 `sim.js`、`scene.js`、`data.js`、`cg.js`、`net.js`、原音效、原分享链接目标与 CrazyGames canonical、存档键 `chestcaptain.save.v1`、广告/账号/平台能力限制。未改甲板船长、船炮、后续装备档和特殊船皮、敌人、其他海域和地图/支线专属画面、其他头像、节日宝箱、教程视频。第三方平台商店页、外链或门户素材不在本地改动范围。`public/assets/` 的设计母版和未采用稿不由正式入口加载；清单将其与实际运行资源分列。

## 浏览器画面证据

相对根目录的路径如下。Chromium 桌面与手机模拟视口，不是真机。

| 验收画面 | 证据 | 实际观察 |
|---|---|---|
| 横版、竖版启动 | `evidence/art-preview/ae8f87c8767e4d8796eb03901484102f/{desktop,mobile}.png` | 标题、原署名、进度条和新画面同屏。截图时临时延迟启动幕退出，仅为捕获画面；交付入口已恢复原时序。 |
| 桌面主界面 | `evidence/art-preview/cade96ea705c4ecea17cd0aadde66855/desktop.png` | 引导跳过后显示 Sunny Shallows、青绿海面、玩家头像、织纹帆旗、船体、宝箱、任务与底栏；无明显可见背景竖向接缝。仅限所示帧。 |
| 桌面升级界面 | `evidence/art-preview/d046c6e306264a1685e8a433618f91a1/desktop.png` | 原按钮打开升级表，显示升级概率、锁定状态和金币不足提示；未购买升级。 |
| 手机装备比较 | `evidence/art-preview/d046c6e306264a1685e8a433618f91a1/mobile.png` | 从普通箱按钮打开，显示新物品、对比数值和出售/装备操作，战斗背景与新船件仍可见。 |
| 无截图驱动的最终入口 | `evidence/art-preview/d1bf84c2ebbb47c78b102e1a16037d00/report.json` 及同目录 PNG | 两端均请求到与清单一致的 Shallows WebP（HTTP 200）。工具的 `visible_on` 为空，不能以请求结果代替画面；实际显示见前述操作截图。 |

操作截图使用临时 DOM 按钮点击驱动跳过指南、打开普通箱或升级表，不修改存档、不注入进度；它已从正式 `index.html` 移除。`tools/art-review.html` 是单独的本地复验辅助页，不是发行入口，本次未得到该辅助页的执行报告。装备按钮触发后的最终落槽、替换/出售、升级完成、开盖逐帧、自然解锁地图/狩猎/竞技场、连续海岸滚动与真机触控未独立验收。未验证宿主广告、账号、云存档和在线竞技场；不宣称构建/测试/检查三步已全过：原包是无构建、无测试命令的静态站，本轮工具没有暴露 `validate_imported_project` 或独立命令执行，已运行浏览器准备及静态入口预览。横竖加载资源分别只在对应视口请求，双端同一文件检查模式不能判定为全通过。生产入口、SDK 与存档规则未被截图工具改变。

## 交接

主入口 `index.html`；美术哈希与来源 `workflow/art-manifest.json`；上述 PNG 与响应记录位于 `evidence/art-preview/`。工厂验收生成 `releases/modified-project.zip`、`evidence/import-changes.json`，由调用方通过 `query_artifacts` 获取。本阶段不发布。
