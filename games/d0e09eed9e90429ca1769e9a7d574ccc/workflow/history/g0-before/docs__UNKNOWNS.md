# UNKNOWNS — Harvest Simulator 逆向拆解未知清单

**项目**：93047 Harvest Simulator  
**原包 SHA-256**：`46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a`  
**最后更新**：本轮 attempt=1  
**状态词**：PASS / FAIL / BLOCKED / NEEDS_CONTEXT（遵循执行协议四词规范）

---

## 一、静态取证层（工厂侧可分析）

| 编号 | 项目描述 | 状态 | 证据 / 缺口说明 |
|---|---|---|---|
| U-01 | `config.json` 中 ID < 239846310 的资产段（约前 1/4）未完整枚举 | NEEDS_CONTEXT | config.json 总长 223,235 字符，本次只读前后各约 100 KB；level_01~06 的地块布局、部分 render 资产、cutter 细节模板定义均在未读区段 |
| U-02 | GLB 容器内部材质绑定完整列表（`mat_vertexcolor`、`mat_dirt` 在 PlayCanvas 层单独绑定，不在 GLB glTF JSON 内） | NEEDS_CONTEXT | `config.json` 的 `material` 类型资产读到 2 个（239846380/381）；GLB 内 glTF material 数量未解析（无 3D 解析工具）；renderIndex 完整映射表未穷举 |
| U-03 | `cutting_loop.mp3` 音量控制的调用路径（割刀抬起时关音/放下时开，具体由 `Cutter` 还是 `CarMovement` 调用 `setVolume`）| NEEDS_CONTEXT | 已确认 `cutting_loop` sound slot 初始 volume=0 为刻意设计（见 03-资源与场景.md §3）；但 `__game-scripts.js` 压缩后单行变量名单字母，调用链在已读区段未明确定位 |
| U-04 | `game/index.js`（986 B）文件存在但未被任何 HTML `<script>` 标签引用，用途不明 | NEEDS_CONTEXT | 疑似旧版本残留或备用入口；未读取其内容（静态取证规则：不输出完整原始脚本）；若需确认，读取前 50 行可判断是否为空/注释/早期 PlayCanvas 入口 |
| U-05 | `ShopScreen.initialize` 中购种价数组的来源（硬编码 vs 外部配置）| **PASS** | `[证据]` `__game-scripts.js` 中读到字面量数组 `[0,10,30,60,140,240,720,1400,2300,3000,4500]` 直接赋值；已确认硬编码，非远程配置 |
| U-06 | 关卡完成后的具体触发链（所有地块 `harvestedCount >= instanceCount` → `GameManager.spawnLevel` 的中间步骤）| NEEDS_CONTEXT | 场景内有 `CompleteMessage` 实体，`CompleteMessage.showMessage` 触发插屏广告后应调用下关逻辑；但 `plotField.onComplete()` 到 `CompleteMessage` 再到 `spawnLevel` 的完整调用链在已读文本中未逐行确认 |
| U-13 | `docs/evidence/scripts_index.csv` 文件缺失 | **FAIL** | 本轮 `ls /docs/evidence` 返回仅 `environment.json`；前轮 README 声明该文件存在但工作区实际不存在；36 个脚本 ID 与类名映射内容仍在 `01-入口与引擎.md §5` 中有文本记录，仅 CSV 文件本身缺失 |

---

## 二、浏览器端验证层（需支持 WebGL2 的本地浏览器）

| 编号 | 项目描述 | 状态 | 证据 / 缺口说明 |
|---|---|---|---|
| U-07 | 工厂侧浏览器启动验证（冷启动完整加载流程、WebGL2 实际渲染、物理引擎 Ammo 初始化）| **BLOCKED** | `evidence/environment.json`：Node v22.23.3，Playwright / Puppeteer / @playwright/test 均 ERR_MODULE_NOT_FOUND；用户已选择「工厂静态拆解 + 本机补浏览器验证」；已知：Windows 端 Edge 验证启动正常（见 workflow/prototype.md §8）|
| U-08 | `gameLoadingCompleted` 双重上报：外层 `window.onload` + 内层 postMessage 各触发一次，宿主侧是否去重 | **BLOCKED** | 静态已识别双重调用路径（见 04-宿主与运行验证.md §1.2）；宿主 Hippoo h5sdk 实现为外部 CDN 脚本，需运行时验证；本机用户可在 Network 标签观察 `hippoobox.com` 请求次数 |
| U-14 | Poki SDK CDN 离线缺失时游戏的实际失败模式（`PokiSDK is not defined` 报错具体表现与卡死位置）| **BLOCKED** | 静态推断：`__loading__.js` 在 `PokiSDK.init()` 回调前持续等待；无回调 → 加载屏永不消失；需本地截断 CDN 请求验证实际 console 输出 |
| U-15 | Ammo WASM `SharedArrayBuffer` 缺失时的降级表现（asm.js 路径是否自动切换、物理是否可用）| **BLOCKED** | `__modules__.js` 有 asm.js 回退定义；实际生效需浏览器环境且未设置 COOP/COEP 响应头来观测 |

---

## 三、真机 / 宿主层（需 AHA Games 宿主环境或真实移动设备）

| 编号 | 项目描述 | 状态 | 证据 / 缺口说明 |
|---|---|---|---|
| U-09 | 真实 AHA Games 宿主环境中 `window.a_bridge` 注入后的完整广告回调流程（`MIAD_NEXT._callback` 实际触发时序、宿主 SDK 广告加载成功率）| **BLOCKED** | 静态已完整记录 postMessage 契约（3 种消息类型、`breakStatus` 分支逻辑）；宿主侧 Hippoo h5sdk `adBreak` 实际行为需宿主 App 环境 |
| U-10 | 付费购买场景（若有）：`ShopScreen` 种子购买的金钱边界行为、极端价格（4500 Sunflower）对应的游戏内实际金钱积累速度验证 | **BLOCKED** | 静态已完整记录数值公式（Sunflower price_per_unit = 2.56，购种价 4500）；实际游戏内到达 Sunflower 阶段的操作路径需运行时验证 |
| U-16 | 多设备/多标签 localStorage 冲突行为（同一域名下两个标签同时运行时存档是否互覆盖）| **BLOCKED** | 静态已确认存档使用 `localStorage`（非 `sessionStorage`）；同域多实例冲突需运行时多标签测试 |
| U-17 | 移动端竖屏触屏控制的实际可用性（4 方向键精度、FOV 110° 视角下地块可见范围）| **BLOCKED** | 静态已识别触屏控制代码（`Controls` 检测 `pc.platform.touch`）和 FOV 切换逻辑；实际体验需移动设备 |

---

## 四、已确认（PASS / FAIL 汇总）

| 编号 | 结论 |
|---|---|
| U-05 | PASS — 购种价数组硬编码已确认 |
| U-11 | PASS（本机，非工厂）— 空田 UI 触发已验证（Windows Edge）|
| U-12 | PASS（本机，非工厂）— 升级区菜单触发已验证（Windows Edge）|
| U-13 | FAIL — `evidence/scripts_index.csv` 实际缺失于工作区 |

---

## 五、补充证据路径（用于后续验证）

**浏览器层验证建议步骤**（本机执行）：
```
1. cd <解压目录>/www.excellenth5game.com/Harvest_Simulator
2. npx serve -l 8080 --cors .   # 或设置 COOP/COEP 响应头
3. Chrome / Edge → http://localhost:8080/index.html
4. DevTools Console：确认 PokiSDK 初始化、无 JS 错误
5. DevTools Application → Local Storage：观察存档键写入
6. DevTools Network：过滤 hippoobox.com 请求次数（验证 U-08）
```

**真机/宿主层验证建议**（需 AHA Games 宿主 App）：
- 在宿主 App 内打开 gameId 93047，观察 `a_bridge` 注入时序
- 卸货后观察插屏广告 `MIAD_NEXT._callback` 实际触发
- 记录 `breakStatus` 返回值（`"viewed"` / `"dismissed"`）

---

*本清单遵循 `game-reverse-engineering` 执行协议六条铁律第 6 条：失败就报失败，不确定写不确定，缺条件写缺什么。*
