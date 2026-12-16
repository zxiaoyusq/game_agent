# Sunclay Arena｜美术换皮交接

基于 CrazyGames 的《Dummy Smash Arena》v19 Web 导出工程。交付入口为 `index.html`，技术栈为本地 Three.js / WebGL、原生 ES 模块和 HTML/CSS；无需引擎编辑器重打包。只做美术，不发布。

## 方向与实际写回

沿用 hole game 的工作范围：游戏品牌、实际游玩主体和常用界面，保持原交互及关卡。本次未附已换皮版本的视觉母版，不声称逐像素复刻。选用受西非夯土建筑、几何彩绘和织纹启发的虚构庭院风格：陶土与沙色作大面，深靛青压边，蜜金强调按钮和识别纹样。避用宗教符号、现实族群人物造型和霓虹主色；保留命中、伤害、稀有度、生命值等功能差异。

| 画面 / 状态 | 实际修改与引用 |
| --- | --- |
| 浏览器标题、初始加载、切图遮罩、大厅、竖屏提示 | `index.html` 的网页标题、加载模板及标题 DOM，`src/main.js` 切图时复用模板；`src/system/i18n/strings.js` 统一品牌。徽章 `assets/sunclay/sunmark.svg`，织带 `assets/sunclay/woven-trim.svg`；原 canonical 仍指向 CrazyGames 源条目，不当作新发布地址。 |
| 实验场、积木、神庙、海滩 | `src/core/GLBMap.js` 保留原 GLB 加载及几何，只从原材料类别附加视觉标记；`src/core/SunclayArt.js` 在世界加载后重设渲染材质。增加夯土色地面、错缝砖、陶土障碍、菱形饰带、暗青低层区别、蓝到暖橙的天空、远山及平冠树剪影。 |
| 高塔、原始备用房间 | 高塔复用原 `prototype_map.glb` 裁切布局，重设渲染材质；备用房间按原材质颜色映射陶土和靛青组，未更换任何场景几何。 |
| 木偶 | 原 `character.glb`、骨架和动作逻辑均保留。`src/characters/Character.js` 在现有材质上接入模型空间织纹着色，随蒙皮变形；原色、眼睛与轮廓辨识保留。未逐个核对其动作中的纹样。 |
| 常用 UI | `css/sunclay.css` 覆盖大厅、卡片、暂停、设置、军械库、HUD、教程、触控、排行榜及结算的皮肤；保留 DOM 与按键监听。`assets/sunclay/courtyard.webp` 是本轮真实生成的庭院图，仅用于大厅实验场卡片及竖屏提示背景，不用静态图冒充游戏内 3D。 |

## 实测与证据

在 `prepare_import_browser` 成功后，使用 `preview_imported_art` 对最终 `index.html` 运行 Chromium。证据目录：`evidence/art-preview/ebe851575f6b436791cea136ea21c93a/`。

- `desktop.png`：实际实验场开局画布，能看到陶土墙、彩绘边带、远山、角色、教程面板、血条和道具栏。
- `mobile-landscape.png`：模拟手机横屏实际开局，能看到同一场景与摇杆、跳跃、下蹲、瞄准及暂停相关控件中的可见部分；截图证明显示，不等于输入功能回归。
- `mobile.png`：模拟手机竖屏，新徽章、标题、庭院背景与旋转提示可见；原横屏限制仍生效。
- `report.json`：三种视口都收到同哈希庭院 WebP（HTTP 200）；工具的 `visible_on` 没有识别 CSS 背景。竖屏提示中的背景由截图复核；大厅状态没有取到独立截图，不将获取字节当成大厅显示证据。
- `tools/art-preview.html` 是可选人工复核入口，不参与生产入口。工具不接受通过此入口或带查询参数的入口做自动截图，故不计入以上证据。

## 保留项、局限与回退

- 没改动作参数、输入逻辑、地图几何、碰撞、刷新点、AI、道具逻辑、音频、存档和 CrazyGames SDK/广告规则。原署名及字体和第三方依赖文件原样保留；仍保留首局直接进入实验场及手机横屏限制。
- 原 ZIP 缺 `assets/maps/tdm.glb`、`rp.glb`、`cocina.glb`、`scifi.glb`，保留原失败回退房间，不造替代地图冒充这些实景。Backrooms、道具模型及缩略图未重绘。
- 本轮实测是默认地图的两端画面及竖屏限制，不是玩法回归。其他地图、键盘与触控操作、完整教程、暂停/设置/军械库/大厅/结算的逐状态截图、动画过程、广告 SDK 及宿主行为尚未验收。
- 原包无项目 build/test 脚本；本轮未暴露 `validate_imported_project`，`import:build`、`import:test`、`import:check` 不记为通过。已核对静态入口预览、最终文件哈希与导入文件差异（282 个原文件未改、5 个原文件修改、0 个原文件删除）。
- 原工作区无文件被删除、原 GLB 未覆写。可从导入原 ZIP 恢复 `index.html`、`src/main.js`、`src/core/GLBMap.js`、`src/characters/Character.js`、`src/system/i18n/strings.js`，并移除新增 `css/sunclay.css`、`src/core/SunclayArt.js`、`assets/sunclay/` 和本次验证、报告文件，恢复原版。

## 领取

- `releases/modified-project.zip`：由工厂在阶段验收后生成；原发行包结构保持不变。
- `workflow/art-manifest.json`：合入文件、实际 SHA-256 和截图索引；`evidence/import-changes.json` 由工厂生成。
