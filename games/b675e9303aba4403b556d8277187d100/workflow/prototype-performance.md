# 性能历史基线与后续复验协议

> 上次流程留档，不是本次原型的性能执行报告。按本次固定顺序，完整专项在运营合入之后执行；本次不重测此处的玩法或性能，不将此稿/脚本当作新测量。

## 实测与未测分开

|口径|本轮事实|不能据此推出|
|---|---|---|
|平台暂存目录 `.game-agent/build`|333 文件、24,519,850 B（24.52 MB / 23.38 MiB），平台 build 指纹 `bc9cc2cc2c4cd6a9c5c8d60cf289fd7a1e3902489a0832e856bef9427843e67a`；包含 handoff，并非纯运行 ZIP|不是线上 ZIP 尺寸、实际网络字节或解压时间|
|v171 历史清单|记录 311 件、ZIP 6,457,087 B、SHA-256 `97edf8212eb01cbc49c6026fffa16bf14a135cb216d186e95d6bc381de056027`；未取得该命名 ZIP 的二进制重验|不得用导入上传哈希或暂存汇总代替 ZIP；不据此宣布本轮达标|
|隔离 Chromium / 390×844 / 根入口 / 新会话|三次同动作短序列 3/3 确认触控采收及任务 UI 更新，`12/300`、`12/300`、`15/300`；三次响应 200，`gameSurface:true`，报告 errors/failedScripts/resourceErrors 均空|动作等待设定是 4000/500/750 ms，不是启动时长；帧数差异也不是性能结论|
|桌面 1280×800|根入口 200，在截图确认农事弹窗打开；无定时键长按证据，早期方向键/中心划动截图未证实驾驶|不能把退出码当桌面驾驶通过|
|ZIP 本轮实际字节、冷/热首控、帧时间、慢帧、CPU/GPU、内存峰值、解码/上传、刷新/重入|尚未测得；本阶段隔离探针只暴露截图与操作，不支持计时注入/采样；无 Android 或真实 AHA|不评估 ≤7 s 或低内存达标，不以桌面模拟代替设备|

原始目录可直接阅读：`evidence/gameplay/77ab09b2313a4a52bbdc6018dcdc8470`、`evidence/gameplay/81c93a70299b4e9093991151fbedd17b`、`evidence/gameplay/65bb508602e44169958b3e98a8b78004`。同样的 `probe_import_gameplay`：`entry=index.html, viewport=mobile, observe(4000ms), swipe(.84,.89 → .84,.885, wait 500ms), tap(.13,.29, wait 750ms)`；校对 step1 初始，step2 触控后画面，step3 有非零农事采收。桌面参考 `evidence/gameplay/203af17f76304350944b738780318ea7`（4 秒观察、点击 .095/.072、等 750ms）；另有首批负样本 `aa3d90ab3fc149ce9772716f2cd43b0f` / `46b7077f75ad462c9e806893fbec8edb`，只用于选点及观察 HUD 后续换皮，不混计。平台启动冒烟 `evidence/baseline-import-browser.json` 的两组 `gameSurface:false` 不算玩法证据，以上后续截图/操作说明实际页面可交互。未执行真实广告请求或发奖验证；新性能脚本要求在阻断外部流量的隔离执行环境使用。

## 路径及优化候选

- 根 `index.html` 是目标入口，独立无桥直接加载同源 `game/index.html`，AHA 有桥走单独 SDK 就绪/失败分支，加载流程绝不加入运营阻塞；内层 PlayCanvas/Ammo 是故障定位控制组，不代替目标外层。实际链：引擎 + 设置 → WebGL 设备 → Ammo → `config.json` 及 `app.preload` → `2277227.json` → 首场景 `app.start` → `__loading__.js` 检查 HUD/G4 解码及 `postrender`（存在 2400ms fallback）→ 原生输入实触。看不到广告或 SDK 不可用不等于主线不可用。
- 静态实测入口 13970/2850 B；PlayCanvas 1766361 B、主 GLB 1698824 B、当前原生面板 WebP 1022828 B、WASM 441312 B、场景 JSON 260494 B、配置 249612 B、作物 atlas 164750 B。交接参考 8 张图共 10,946,629 B（逐件 `inspect_assets`），发布裁剪第一批候选，但源码、交接 ZIP 内继续保留；发布前确认所有 UI/asset/config/数字 ID/CSS 动态引用均不指向 handoff，再验证取消后实际资源对账。不能把这 10.95 MB 未压缩体积视为 ZIP 已节省值。
- 优先定位 `Harvest.updateGrowth` 逐株 `Mat4/Vec3`、实例缓冲重复提交，`CarMovement.update` / `CameraMovement.postUpdate` 临时向量，`RadialBar`/`Trunk` 每帧重复 UI 写值，`__loading__.handOffToGame` 每 `postrender` 的 skin/placement report 查询，以及 `harvest-g4` 旧 1.5s 推断轮询。按 trace 排序，小步 A/B；只复用临时量、守卫不变更新或降掉已证冗余工作，不变更物理步进、光线、相机/粒子/画质。
- 稳态观察 `harvest-cuttings` / `harvest-wheel-dust` 已有池和动态上传，先测每帧 draw/批上传次数、销毁/重置/恢复及高压档位；不要先砍粒子。检查 `SoundManager`、grow/plot/skin 的监听器和资源引用是否被销毁；禁止释放共享资产制造偶然低峰值。应用懒加载前测首开白图、缓存归属与重复挂载；媒体无收益则不重编码。保留 WebGL/Ammo 回退、图标/图集 trim/mipmap、14 语、少见广告反馈图及所有非首屏路径。

## 可复验命令与判据

1. 平台隔离先保全本次暂存和源输入（不可重写 `.game-agent/build`），生成逐文件大小/哈希；版本后重新构建到 `.game-agent/build`、归档另存。按相同批准 ZIP 清单与同一压缩算法、等级（例 Deflate 6）打包两版，避免将当前 handoff/QA/效果图算进线上包；记录 ZIP 与清单 SHA-256，按 `unzip -t <zip>` / `zipinfo -l <zip>` 和 `sha256sum <zip>` 核验完整性、文件项、原始/归档 B。命令供后续授权的隔离验证执行，未在原型执行。
2. 已提供 [隔离测量脚本](../scripts/harvest-perf-baseline.mjs)（原型没有可运行自定义诊断的隔离命令，**此脚本尚未执行**，不计实测）。在代码/测试阶段可用的授权隔离执行入口，以 `node scripts/harvest-perf-baseline.mjs <冻结暂存路径> evidence/perf-before` 与 `node scripts/harvest-perf-baseline.mjs .game-agent/build evidence/perf-after` 分别运行，stdout 单列归档。脚本收集逐文件哈希、根及内页资源时序、READY 与真实按键/触控位移、短段 rAF/PlayCanvas draw/Chromium JS heap（存在时）、报错与截图。先做负对照：移除输入 must not report movement、阻断关键文件不得判正常 ready、有按钮截图但 UI fallback 应报告 fallback、热缓存有 `transferSize=0` 与非零 decoded 体才算热；若拦截妨碍热缓存，保持 loopback 防火墙并调整探针，不能填假数据。脚本不是 build/test/check 替代，不覆盖当前尚未自动化的长测与真机。
3. 前后同一台机、浏览器/驱动、视口/DPR、空档起跑状态及输入脚本、固定网络/CPU、禁外网和广告；按 A/B 交替，每场景分别独立运行至少 3 次，失败计数原样保留。启动时记录从导航/实际宿主点击到首次可操作产生真实位移的时间；同时分开浏览器导航、帧就绪、输入调度/位移延迟、宿主下载/解包（可得时）。READY/fallback 分列；实际核心闭环另用自然路线，不以场景跳转/存档夹具冒充。
4. 完整专项再加 60s 持续采收驾驶、空闲、卸完和播种生长、大货仓/高档位、反复进出界面、后台/前台/宿主重建；保存原始 rAF 帧间隔、drawCalls、纹理数/格式/缓存、解码上传事件、JS 堆 peaks、renderer/GPU/进程 PSS（可得时）及 profiler 时间戳。p50/p95/p99 单位 ms、慢帧率 `dt>33.33ms`，暂停断段、不得通过裁掉有效慢帧改善数据；rAF 间隔非 GPU 时间，JS heap 非进程或显存，软件渲染浏览器不代替真机。重复重开 10 次比对峰值及回落；计划回归阈值：同条件中位 p95/慢帧率不恶化（噪声容差：p95 5%，慢帧率 1 个百分点），主要优化项必须有原始证据，超限须回滚或定向复验。最终 ZIP ≤10,000,000 B、AHA 点击到可操作 ≤7 s（逐轮列值及中位数；超标如实报告），Android 实测 2–3 GB 档附机型/系统/MemTotal/MemAvailable。留 CPU/GPU 不可见字段为空并说明。真实宿主广告在禁真请求约束下列独立未验，只有授权的测试供应商/宿主可以验证展示和奖励。
