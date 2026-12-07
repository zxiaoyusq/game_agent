# Color War · R1 开局视觉返工

独立候选 · 普通入口 · 未发布，未请求自动批准。基线为上传 `a6bc572a7bb34348c645c94a04295789c36a6b03e1a854818a4e910a4df11f56` 的既有 Three.js 0.170.0 Web 工程；不迁移框架，不导入外部游戏画面或素材。

## 改动与保护面

- `src/launch-art.js`：新增原创轻装潮汐队员和喷具，以浅色帽、暖色领巾、布料及冷暖队色做层次；重新绘制甲板截面、前缘阴影、实体阻挡模块、槽门和目标定位环。海面采用世界空间、交错相位波纹及远处细节衰减，单水面、无纹理采样/反射目标；湿墨仍由原规则及原绘制层产生。
- `src/sea-view.js`、`src/sea-model.js`、`src/sea-camera.js`：仅训练分支挂接美术，保留关节和权威喷口；透视机后移并重新构图，保持触控世界方向，鼠标射线仍用当前镜头反投影。独立模块不会在生产入口切换前后版。
- `src/opening.js`、`src/r1.css`：仅开局提示、箭头、图标样式、血条位置和视觉；不改按键命中或触控。`input.js`、`rules.js`、`opening-rules.js`、`sea-rules.js` 及入口和后续相关模块的原始 SHA-256 比较见 `evidence/launch-hashes.json`。30 Hz 更新循环、存档键与导航分支未改；没有新增面板、经济数据或远程依赖。
- 验收代码在 `tools/launch-*.mjs`、`scripts/import-check.mjs`；原有后续流程及旧用例仍运行。`tools/r1-browser.mjs` 使用无查询参数入口并记录导航至开局观测耗时；`tools/pontoon-candidate.mjs` 支持不打旧版大图包，本轮单独生成评审包。

## 从哪里看

1. `releases/color-war-r1-launch-review.zip`：离线运行 ZIP、源码 ZIP、报告及截图；准确条目、字节数和 SHA-256 见 `releases/color-war-r1-launch-manifest.json`。用源码内 `scripts/serve.mjs` 将解开的运行 ZIP 目录作为静态服务根目录，访问其 loopback 路径；不通过 `file://` 打开 ES 模块。也可从源码运行 `npm run build && npm start`。
2. `evidence/launch-compare/`：DPR 1，`960x540`、`390x844`、`360x640` 各自 `before`/`after`。先看 `01-idle` 与 `06-hit`；同一前缀的 `02-guide`、`03-stride`、`04-miss`、`05-aligned`、`07-release` 补齐动作。`report.json` 包含准确拍摄 tick 和连续帧状态（不是视频或静态效果图）。原版文件通过预改动构建哈希恢复；候选从验证过的实际 ZIP 解包运行。固定对照仅由验收浏览器逐次投递 rAF，不注入规则状态；真实 CDP 触摸及飞行/碰撞均经过原入口。
3. `evidence/r1-after/report.json`：另一路不固定时钟的真实触控首击。`evidence/opening/report.json` 和 `evidence/r1-regression.json`：后续下潜、信标、存档、重训、入口联动、图形恢复及旧模式回归。`evidence/build.json`、`evidence/launch-test.log`、`evidence/launch-check.log` 及 `evidence/launch-suites.json` 保存构建指纹、完整用例输出、工程检查输出和状态。

## 限制

- 低端实机 GPU、冷启动 ≤7 秒、原作美术同等程度、AHA 宿主和正式发布不在已认证范围。Chrome/SwiftShader 模拟结果只代表本机运行条件；30 Hz 对照不提供真实性能数字。防波堤及其他模式的画面仅参与已有回归，不作本次美术改动证据。
- 迭代期间发现浏览器可能延后派发触摸移动，也会在初始化时生成非触控鼠标事件；对照先等待对应的真实触摸事件，再推进帧。旧 Breakwater 取证和三队退场重入分别在软件 GL 并行负载下出现等待超时，后续将自然时钟旧模式依次独占运行，保留原时钟、操作和断言。后续训练浏览器用例也曾在取消触摸后用墙钟采到尚未更新的 `firing`，现先等触控释放，再按真实模拟 tick 断言移动和喷射已停止，不改游戏输入或规则。最终状态以交付内日志为准；自然时钟回归与固定对照始终分开。
