# Saltglass 首中至潜泳镜头 · 独立代码候选

范围：离线 Three.js 0.170.0 源工程；仅改高级教程表现，不集成、不发布、不处理 R3。采用冻结技能 `existing-game-iteration/SKILL.md` 1.2.0；没有额外资料或参考附件。原始首中、红回喷 y 值来自需求描述，导入副本无可逐像素复验的旧 PNG。

- `src/sea-camera.js`：竖屏在完整交战（含等待、回喷和松手）保持开局近景及固定世界方向；角色分离过大时有限度调目标及视场。击败后不自动拉远，由前往槽口、喷漆、下潜或到达槽口触发平滑作业视角，再接信号门视角。横屏、旧教程及普通对局沿用原路径。
- `src/opening.js`、`src/r2.css`：交战和潜泳分别只显示当前动作，保留重开、战斗生命条和校准进度；不改变触控热区。`src/sea-view.js`、`src/spray-deck-fx.js`：只消费真实事件，冷蓝和暖殷红的液束轮廓及沿向飞滴共用现有实例批次；首发既有飞行不变。采样返回只读投影和液束实例数据。
- `tests/sea-camera.test.mjs`、`tools/exchange-browser.mjs`、`scripts/r2-check.mjs`：相机单元回归、双竖屏短序列、原有三尺寸全教程和共享 Breakwater 快测保留。`scripts/build.mjs`、`scripts/pack.mjs`、`tools/zip-bytes.mjs`：构建生成并冻结离线和源码 ZIP；浏览器检查只读校验归档，不重打包候选。

入口：离线 ZIP 解压后由本地 HTTP 打开 `index.html`，需要 WebGL 2，不支持 `file://`；浏览器验收阻断非本地请求。计划输出：`releases/color-war-saltglass-{offline,source,evidence}.zip`、`releases/color-war-saltglass-manifest.json`、`evidence/saltglass-exchange/report.json` 及截图。
