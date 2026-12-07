# Color War R1 · 独立代码任务记录

## 交付与复验

- 基于上传 `2212523fc56046229f7ba6d96f327b6e`（SHA-256 `d2a60254006ac0cc08619fd187a599fcdfea56c2c6774da47b96a297535c6131`）。R1 截止正常首次启动至真实首次命中；保留后续教程、存档/重练、大厅、结算/重开，不把这些后段工作视为原版对标。不覆盖 `ChromaCurrent-336de0a6`，不发布。
- `releases/color-war-r1-source.zip`：源码、测试、工具、本地 Three.js 0.170.0/MIT。解包后用 Node 22 运行 `npm run build && npm start`，打开终端打印的 `http://127.0.0.1:8080/preview/chroma/`。`npm test` 无网络依赖。
- `releases/color-war-r1-offline.zip`：完整解出，从解包目录运行 `python3 -m http.server 8080 --bind 127.0.0.1`（或等效 HTTP 服务），打开 `http://127.0.0.1:8080/`。需要 WebGL 2；不支持 `file://`。干净浏览器配置重现首次开局，完成后在大厅点重练。960×540 自动使用横屏校准布局，手机默认竖屏。
- `releases/color-war-r1-evidence.zip`、`releases/color-war-r1-manifest.json`、`releases/color-war-r1-SHA256SUMS`：操作证据、单项回归、文件哈希。本轮参考 PNG、原 Unity 导出、私有提取和未确认授权资源均不纳入打包清单。机器结果见 `evidence/r1-after/report.json`、`evidence/r1-regression.json` 与平台 `evidence/import-browser.json`；以各项实际退出结果为准。

## 实际写回

- `src/input.js`、`src/sea-rules.js`、`src/opening-rules.js`：训练左杆径向死区/幅度、右杆开喷/回中滞回、取消/失捕获清理。首命中前，喷口发出的脉冲按固定步进等待到达，才落墨和扣血；回中、松手和取消都停止新发射，已发脉冲继续。接触端点由发射时地面/掩体/静止敌人的查询确定，并非 Unity 刚体解算。普通对局和后段信标保留原规则。
- `src/sea-camera.js`、`src/sea-view.js`、`src/r1-art.js`、`src/sea-model.js`：透视随动，约 50° 俯角、横屏候选垂直 FOV 55.4°；蓝海动态细波、高光及远端淡化；白台黄黑边、灰障碍、红墨标记、曲管和红白挡板；蓝红白角色、弹滴、落点飞溅及连续湿墨。曲管是显示件，教程碰撞仍由既有通道和掩体负责。
- `src/index.html`、`src/opening.js`、`src/r1.css`：左蓝/右红、独立蓝底三波纹按钮、倾斜分阶段提示和投影血条；潜泳开局可见、命中后解锁。原教程完成标记和重练路径不变。
- `tests/r1.test.mjs`、`tools/r1-browser.mjs`：先红后改，保留完整教程、多指回归；`scripts/pack.mjs`、`scripts/import-check.mjs`：打包、解包、真实触控和后段回归，新文件名隔离旧交付。

## 证据等级与剩余差异

| 项目 | 同版原版证据 | 候选及判定边界 |
|---|---|---|
| 镜头 | 内层 `/game/index.html`、UnityFS 2021.3.40f1；`level5` 虚拟机位 `(0,15,-10)`、约 50° X；`level2:Camera 11` 静态 FOV 67.38013° | 候选按画面布局适配；无原版运行 FOV、阻尼或 Cinemachine blend 的逐帧记录，不判相同。 |
| 水、场景、角色 | `level5:369` Water → Renderer 809 → `sharedassets5.assets:6` → `globalgamemanagers.assets:95` Flexus/Water，法线、UV `(0.15,0.20)`、强度 `.338`；本机运行观察为饱和蓝和斜向细高光，静态色不能代表运行。`level5:308` 管道有独立网格与 Collider | 候选使用原创程序材质、几何和角色。角色剪影、枪口尺寸、障碍、管道碰撞及反光不报为像素/物理等同。 |
| UI 和画幅 | 用户原版观测：960×540 左杆 `(126,397)`、右杆 `(823,397)`、潜泳 `(681,451)`；白箭头、首屏无计分顶栏 | `evidence/r1-before/` 为旧版真实触控帧，旧左杆实际 `(225,471)`；横屏用原版控件位置做断言，竖屏用候选布局做可操作验收。 |
| 操作及命中 | 本机原版：两杆分别用 10×36 ms 向上拖，左再持 1600 ms、右再持 3200 ms，另有向左下命中；原版截图延后 800 ms；敌条曾显示 12，不是已确认首击伤害 | 改前部分推杆走满速红测（原 47 项绿）。候选持喷节律、首命中、回中、取消和松手见 `r1-after/report.json`。候选脚本移动 ramp 在阶段切换后放手，向下空喷再按目标角度命中，不是原版等输入回放。75 为候选规则。 |

## 工程回归与判读

- 旧版单位红测及横屏布局红测已观察到，旧版截帧和轨迹保留在 `evidence/r1-before/`。修正水面远端硬截线后的候选，曾通过三视口触控、完整教程、Duel Trial、Breakwater 2v2 和焦点/WebGL 单项。早轮平台 check 未正常返回，不能计为全绿。
- 三方长局早轮暴露验收采样竞态：回场后读取实时 HUD 时可能已再次受击。验收改为检查回场事件产生时的完整性，同时保留 66 tick、同一移动指恢复、命中、结算和重开断言。独立新手走位仍断言不被击倒；长局允许正常交战中的回场并校验其事件。
- 最终候选运行结果以 `evidence/r1-regression.json` 和 `releases/color-war-r1-manifest.json` 为准。浏览器时序以 30 Hz 规则 tick 及 Chromium 事件时钟分别记录；截图写盘可能晚于状态采样。每个尺寸均保留 idle、move、fire、hit、release 帧。

原版 PNG 接口未返回可视像素，按用户核实的本机画面转述及可读对象规格实施。`baccfc6adeb944cd966729e1ebf5bcab` 私有 MCP 提取运行未直接访问，Unity 提取模块本轮未获授权；已读冻结技能入口和执行/全局证据规则。原版逐帧喷射/飞溅/瞄准过渡、真机手感、低端设备、AHA 宿主和后段原版对标均未验证。
