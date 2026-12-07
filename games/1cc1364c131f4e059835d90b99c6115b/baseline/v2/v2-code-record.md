# Chroma Current · 代码返工记录

已从导入工作副本读取 `package.json` 及 `src/{view,input,style,rules}`。现有视图为正交镜头、方格实例地面；右摇杆回中与 Shift 复用潜泳。平台导入差异工具初始报告 19 个未变文件（请求元数据为 20）；指定的 `docs/imported-run/workflow/prototype.md` 不存在；`docs/imported-run/` 为空，全工作区未找到 `prototype.md`，`source_import/` 未列出文件，按上传 ID 和 SHA 在参考附件目录亦未找到对应条目。`scripts/build.mjs` 在写构建证据前无条件读取 `workflow/prototype.md` 计算 SHA-256，不能把重建文本冒充原件。独立浏览器依赖已安装（退出码 0）。随后用户补传 V1 原合同；根级 `workflow/prototype.md` 已写入并读回，实际字节数 14,451，`import:build` 实际 SHA-256 `022d2c73c1403f3be4092f6eeb80decba2befebddd3d9b43f0c9a8a6cfddd283`，与用户值完全一致。补全后 20 个原始输入在 `baseline/v1/`（另附旧构建指纹证据）。保留 Three.js 0.170.0 和原地图、计分、AI、60 秒与重开。仅修改功能表现与操作，不启动正式美术或发布。

## 实际改动

- `src/view.js`：采用不随车头旋转的低位透视镜头，平滑跟随并前移注视点；屏外对手箭头和鼠标射线改用透视投影。增加有标线的场边、立体路障、软接触阴影与有车轮和喷头的原创车身。潜泳用压低车身、保持队标、入水/出水涟漪与尾波区分；喷流和落点飞溅受场界、路障限制。保留安全区和独立 HUD 区域。
- `src/ink.js`：程序生成地面底图与相邻同色相连的墨迹；仅在格子归属版本变化时重绘。墨迹圆角与飞溅是纯表现，计分仍只读原格子。无外部素材、实时阴影或后处理。
- `src/{input,rules,bot,main}.js`、`src/index.html`、`src/style.css`：Move、Aim、Dive 独立捕获指针；右杆回中只停喷。持续按 Dive（键盘 Shift）并移动，才在己色进入潜泳；按固定步判断脚下色、移动与有效瞄准，喷涂请求优先（缺墨也不隐式下潜）。保持按住到达己色时自动入水，离开己色或松开/取消随后退出；原墨量阈值、走速、潜泳速度和回墨率不变。暂停、重排与丢失捕获清输入。更新英文教程和 README，AI 明确提交独立潜泳意图。

## 验收与交付路径

- `evidence/build.json` / `evidence/rules.json`：构建输出指纹及 7 条规则测试，包括进出己色、回中不潜泳、空墨恢复与喷涂优先。
- `evidence/portrait-browser.json`：项目自有 Playwright/Chromium 详细日志；`evidence/import-browser.json` 为平台验收输出，平台可能以通用报告覆盖它。三种手机尺寸以 CDP 发送双触点，检查移动加喷涂、移动加独立潜泳、回墨、触点取消、暂停恢复；360 从普通入口到实钟结算（1800 tick）及干净重开，入口为试玩 ZIP 解包后静态路径。桌面在 125% 字体、减弱动画下用键鼠完成教程。覆盖刷新、无存档、AI 涂地、模拟安全区和 390 视口变化/失焦。未以状态注入代替自然对局。
- `evidence/v1/{ready,paint}-{360,390,540}.png` 和 `evidence/v2/` 同名图：相同尺寸下对照正式倒数 2（tick 0、未移动）及训练出生点向前喷涂后松手的自然路径。360 图约见车体高度由 25 CSS px 增到 57 CSS px（按截图手估，不含队圈）；旧下方深色空白变为可见地面，路障的顶部、侧面与暗部更明确，墨迹从方格串变为连续水迹。日志中的空白率是正式倒数图底部采样窗内精确背景色的比例，不代表全画面或可通行面积。`evidence/v2/{spray,dive,results}-*.png` 为新版操作与结果。
- `releases/chroma-current-source.zip`（含 `baseline/v1/` 原代码、构建指纹和复跑脚本）、`releases/chroma-current-offline.zip`；包字节数和 SHA-256 见 `evidence/package.json`。试玩入口从 ZIP 全量解出，经本地 HTTP 提供（不支持 `file://`）。浏览器仅允许对应回环静态服务，其他页面请求拦截；不是宿主物理断网测试。浏览器验收会逐件比对解包与 `.game-agent/build`。
- 反馈计量：事件时间戳至首次观测到的移动与扣墨/潜泳 DOM 状态，包含一帧采样、CDP 调度；潜泳样本还含第二指按下到移动生效，不是触屏到屏幕发光延迟。`frameMs` 为每种视口恢复后 90 个 rAF 间隔，不是 GPU 帧耗时；本机 Chromium SwiftShader 不能外推 Android。最终运行数值与包体从上列原始 JSON 读取。

## 待独立验收

真实 AHA 容器（加载、手势截获、安全区、前后台和离线条件）；低端 Android 真机（帧时、冷启、内存、真实双指）；主观手感与新表现基线由用户确认。未进行正式效果图、素材换皮或发布。模型路由不由项目工具控制，未核验工单指定的 GPT 6.2 Sol 是否实际被调度。
