# 海上平台开场 · 代码交付

## 交付与复建

- `src/index.html` 直接进训练；`src/opening.{js,css}` 负责首屏、触控和阶段呈现，`src/opening-rules.js` 负责训练状态与原创浮台布局。`src/modes.html` 完整保留旧选择页，`src/sea.html` 保留独立红蓝 2v2。三队、墨闸、普通对局和原 Duel Trial 无玩法改动。
- 选读冻结 Skill `existing-game-iteration` 1.1.0；查看 `docs/original-opening/01-first-launch.png`、`02-spray-and-hit.png` 与观察表，参考海面、亮板、人形队色、当前动作提示。原图、原文案、原角色和地图未进入运行文件。复用工程自带的程序化人物、喷射、着色、跟随及碰撞；训练单独使用一张 384×576 墨迹纹理、不生成甲板标语纹理。
- `releases/chroma-current-offline.zip`：解压后用本地静态 HTTP 服务打开 `index.html`，无需互联网；浏览器需 WebGL 2，不支持 `file://`。`releases/chroma-current-source.zip`：Node 22，`npm run build`、`npm test`、`npm run pack`。两个包的长度、SHA-256 与解压清单以 `evidence/package.json` 为准。没有公开发布。

## 阶段清单

| 状态 | 进入依据 | 可见内容 |
| --- | --- | --- |
| `move` | 新开首页或重练 | 蓝色人形和持械、海面和浅台、左右触点及左侧移动提示；右触点待启用 |
| `spray` | 合法位移累计 ≥ 0.73 世界单位；点按、死区输入、纯射击不能提前推进 | 出现红色训练人形与血条，提示移到右摇杆 |
| `practice` | `stepSea` 发出首个玩家喷射事件，记录墨量、画布版本和喷射坐标 | 可继续校准方向；不假报命中 |
| `marked` | 规则产生真实命中并扣减目标生命；首发命中可同帧记录两个里程碑 | 显示命中反馈，并提供重练及原模式入口，不显示教学胜利结算 |

## 可复验证据与局限

- `tools/opening-browser.mjs` 在解压产物上用 Chromium CDP 多触点测试，输入坐标、可信指针、规则事件、快照与画面路径记录在 `evidence/opening/report.json`；`evidence/opening/{390,360}-0*.png` 为真实呈现。视觉量测仅在验收端探测渲染，运行包不含量测逻辑。
- `evidence/breakwater/report.json` 是独立 2v2 回归；`evidence/v9-short.json`、`evidence/v9-full.json` 分别记录墨闸和短程用例、自然结束及重开的整局用例。最终实际结果见工作区报告末尾，ZIP 亦可单独重新执行验证。
- 后续潜入、通路、场景目标、教学结束和接大厅的正式流程均未实现。训练检查点只保留在当前页面，刷新重置。未验证实体低端机性能、iOS Safari 或宿主平台；Chromium 的移动视口不等同于真机。
