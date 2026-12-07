# Color War · R2 代码交付

- 输入：`fdec4978799ddad49f92d6d09e9132c12ce160955a10a64941adc9dab9393a03`。独立 code 环节，不发布。保留 npm/ESM/Three.js 0.170.0，未迁移引擎；Duel、Trio、Breakwater 与大厅逻辑未改。
- `src/opening-rules.js` 在真实 R1 首中后转交 `src/r2-rules.js`。首发飞行、真实首中掉血、摇杆和输入采样沿用原版。R2 独立记录 4 次命中、1 次击败；对手有前摇及实际喷射，被击败则可重试。R2 不使用 R1 自动墨迹；真实射线喷过排水槽才建立可潜行的蓝色路径，干地/未按 Dive 不通，半途释放回到安全边缘。
- `src/r2-rules.js` 维护训练状态、平面碰撞、颜色节点、门、过门记录与奖励。`src/sea-rules.js` 提供共用射线/命中/移动，新增可选训练接口。`src/r2-view.js` 只投影信号、门、栅栏和甲板状态；`src/opening.js` 接线、提示、结算及导航。两枚开放甲板节点各需两次蓝色实弹；两者完成才解锁物理维修门；通过门后末端中继才接收两次蓝色，完成后获得 Tide Service Pin。
- `src/r2-save.js` 用独立 v2 完成记录；失败、未完成、刷新、重开和历史 v1 读取不写存档。不保存半局；刷新后未通关从开场开始，已有 v1/v2 正常入口返回大厅，大厅原有重练入口始终可重新开始。离线运行需要本地 HTTP 与支持 WebGL 2 的浏览器，不支持直接 `file://`。
- 工件和实际执行结果见 `evidence/build.json`、`evidence/package.json`、`evidence/import-browser.json`、`evidence/r2/report.json` 和 `releases/color-war-r2-manifest.json`；候选交付名为 `releases/color-war-r2-offline.zip`、`releases/color-war-r2-source.zip`、`releases/color-war-r2-evidence.zip`。失败时以实际记录为准，不以图片视作通过。
- 其它模式独立：Breakwater 触控短回归与教程独立执行；不重跑 Duel/Trio、Breakwater 全局结算，不含真实设备或宿主验收。
- 首轮构建和单测实际通过（51/51）；首轮离线候选解包与校验通过，但 390×844 的触控脚本以满行程移动至近距离，首中飞行只有 1 tick，未通过验收断言。后续验收将初始移动改成短行程触控，不改游戏时间或首发规则。第二轮已在 390×844 自然通关并验证导航、存档及重开，在 360×640 自然打到奖励结算；后者因 Chromium 自动派发的鼠标悬停被误计为操作，未通过输入来源断言。Breakwater 触控短回归通过。验收脚本仅将自动鼠标悬停排除在触控计数外，仍要求所有操作来自可信触控；首中提示改报实际扣血（−25 HP），避免连射时与实时血条显示冲突。第三轮两种竖屏均通过；横屏发现击败后仍按住的瞄准手势多发一弹，提前涂到槽口。现于击败时释放原瞄准手势，避免对练喷射延续到下一课；玩家仍可用新的喷射手势为栅栏铺墨。最终执行结果以同批次 manifest 为准。
