# ColorWar · Saltglass 竖屏开局候选

隔离的 R2 Three.js 0.170.0 Web 工程，未集成、未发布。只返工自然入口至首轮喷墨相关的教程画面；后续教程走原规则。`src/index.html` → `opening.js`，沿用 `npm run build` 与 `npm test`。Three.js 沿用原 MIT vendored 版本，不增加第三方美术、运行时依赖或远程请求。

## 画面写回与不变项

- `src/spray-deck-art.js`：不透明单层亮蓝海水、浅色浮台/护舷、琥珀危险标记、接触阴影；蓝队宽盔双罐、红队脊盔单罐；按规则所属格绘制湿墨及高光。著色器只用于高级教程；素材路径与指纹见 `workflow/art-manifest.json`，没有静态概念图替代运行画面。
- `src/spray-deck-fx.js`：消费真实 `spray` / `hit` / `splat`。按规则枪口、终点和 `flightTicks` 生长；即时结算的后续脉冲不额外延迟伤害。36 个事件槽、最多 256 个不透明实例，共用一个实例网格；停止喷射后效果随时间衰减，湿墨仍由规则格决定。
- `src/sea-view.js`、`sea-camera.js`、`sea-model.js`、`maritime.js`、`r2-view.js`：高级教程近景优先兼顾两人和行进方向，首中后平滑回到航行构图。槽盖及校准设施按阶段可见，门体绑定原状态；非高级继续用原构图及美术分支。`src/index.html`、`opening.js`、`r2.css`：收敛装饰文字，阶段提示和血条定位随目标，降低摇杆与潜水按钮的视觉重量，不裁减命中区。
- 原包差异确认 `src/input.js`、`opening-rules.js`、`sea-rules.js`、`r2-rules.js`、`r2-save.js` 和 `tests/` 原样保留，无原文件删除。`opening.js` 改提示、文案和血条投影，不改固定步进、输入消费/清除、存档和导航。规则、输入及存档文件的 SHA-256 见 `evidence/build.json` 的 `fingerprints`。

## 交付与打开方式

- `releases/color-war-saltglass-offline.zip`：解压，以 WebGL 2 浏览器从 localhost 静态 HTTP 打开 `index.html`，不需联网，不用 `file://`。例如进入解压目录运行 `python3 -m http.server 8080`，再打开 `http://localhost:8080/`。
- `releases/color-war-saltglass-source.zip`：锁定源码、原测试、构建脚本和验收工具。重跑完整对照验收时，将证据 ZIP 中的 `evidence/spray-visual/before/` 解压到源码根目录（不重新生成改前素材）。
- `releases/color-war-saltglass-evidence.zip`：浏览器原始 PNG、配套 JSON、文件指纹与构建记录。`releases/color-war-saltglass-manifest.json` 记录 ZIP 体积和 SHA-256、各项目子检查结果及改前/改后性能采样。平台 `import:build` / `import:test` / `import:check` 的独立退出结果见本次运行日志。

## 证据如何阅读

- `evidence/spray-visual/{before,after}/`：390×844、360×640 各有 `opening` 和 `first-hit` 的改前/改后原始 PNG，另附 960×540；390×844 改后另有 `01-aim`、`02-exchange`、`03-released`、`04-settled`。同一自然入口、Chromium CDP 可信触控、DPR 1、真实 WebGL、无时钟或玩法注入。改前保留截图前后状态和输入记录，但 `opening-action` 没被监听到，不作为完整事件流。为避免连续命中提前击倒对手，改后在观察到首发后释放并等真实飞行完成；改前在命中截图后释放。截图不是同一模拟 tick 的像素对照。
- `evidence/r2/report.json`：离线包上三视口可信触控；检查有效移动、飞行后的真实首中、停喷、取消、击倒、蓝墨加主动 Dive 过槽、双信号开门、过门与终端校准、保存 `Tide Service Pin`、失败重试、重载和大厅重练/旧存档兼容。`evidence/breakwater-r2/` 为共享渲染器非教程模式的短回归。
- `scripts/r2-check.mjs` 在解压 ZIP 上执行以上浏览器回归，按文件比较离线解压、`dist`、平台暂存输出的 SHA-256。`report.json` 保存截图前后采样、实际动作及触控记录；清单 `visual` 汇总 rAF 中位/P95、缓冲尺寸及截图邻近的 CPU `drawMs`、draw calls、三角面、贴图数的样本峰值。样本时间包含截图及工作区开销，序列有不同阶段和持续时间；不是稳定帧率、GPU 耗时或手机性能承诺。

## 未验证范围

Chromium SwiftShader 软件渲染与视口模拟不是物理手机。未验证低端 Android、iOS/Safari、真实刘海/圆角或宿主环境，也未做 Duel、Trio、Breakwater 完整对局结算的浏览器验收。未改大厅视觉，未走 R3 集成或发布。
