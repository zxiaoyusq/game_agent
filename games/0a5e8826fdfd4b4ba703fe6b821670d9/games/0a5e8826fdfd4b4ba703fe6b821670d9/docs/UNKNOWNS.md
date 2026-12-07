# UNKNOWNS · 未知项、矛盾与待闭环清单

> 交付义务清单。每项写明缺什么、影响什么、怎么关闭。状态四词：`OPEN` / `BLOCKED` / `NEEDS_CONTEXT` / `CLOSED`。
>
> 依据：本机原包/本机运行证据，由调用方提供（E01–E05）。

## 1. 工具与环境缺口（本阶段）

| ID | 缺口 | 影响 | 状态 |
|---|---|---|---|
| T-01 | 工厂没有公开 CDN 下载工具，未独立请求官方 URL，未用自身读到的字节计算哈希 | 原包身份依赖调用方 E01 | BLOCKED（工具边界） |
| T-02 | 工作区没有原包、bin 或任何解码产物 | 所有数字为调用方转述，工厂无法复算 | BLOCKED |
| T-03 | 本阶段没有浏览器运行原包的条件（无原包文件） | 无截图、无控制台日志、无网络记录 | BLOCKED |
| T-04 | 无 AHA 宿主、真机或 ADB | 宿主回调、广告与真机表现未覆盖 | BLOCKED |
| T-05 | 无 Il2CppInspectorRedux / Il2CppDumper / AssetRipper 执行器 | 无类型结构，无法读 MonoBehaviour 字段 | BLOCKED |

## 2. 数据缺口

| ID | 未知项 | 影响 | 关闭方法 | 状态 |
|---|---|---|---|---|
| U-01 | ZIP 21 条目中只知道 12 项路径，全部条目的大小与 SHA-256 未提供 | 文件级清单不完整 | 04 章 §5.2 生成 `zip-files.sha256` | OPEN |
| U-02 | WASM 806 imports / 544 exports 未映射到 IL2CPP 方法 | 不能把类名对应到可执行代码 | Il2CppInspectorRedux 对 WASM + metadata v31 生成结构 | OPEN |
| U-03 | 未在浏览器中运行：首页→入局→操作→结算 | 核心循环 H1–H8 全部是假设 | 04 章 §3 方案 | OPEN |
| U-04 | Texture/Mesh/Audio/Anim/Particle 无代表样本 | 美术与音频结论只有计数 | UnityPy 导出 + magic 校验 | OPEN |
| U-05 | 是否存在游戏服务器、在线 PVP 端点 | 无法判断「团队对战」是联网还是 bot | JS 与 WASM 字符串中提取 URL；浏览器网络记录 | OPEN |
| U-06 | AI 参数、对局时长、胜负与计分阈值无数值 | 玩法规格无法写 | 需 U-02 完成后解析 MonoBehaviour | OPEN |
| U-07 | Worker fallback 的具体路径、超时与错误提示 | 错误分支只到结构层 | 逐行阅读 main.js 第3–58行；本地强制 fallback | OPEN |
| U-08 | 外壳两处 `gameLoadingCompleted`（第84–85行、第190–191行）是否都触发、SDK 是否去重 | 宿主加载时长口径可能偏早 | 本地桩记录调用次数与时间 | OPEN |
| U-09 | 3,709 个 MonoScript 的程序集/命名空间分布 | 无法区分游戏代码与第三方插件 | 导出 `m_AssemblyName`、`m_Namespace` 并分组 | OPEN |
| U-10 | UnityWebData 内除 metadata 外 6 个文件的 SHA-256 | 子文件清单缺哈希 | 04 章 §5.4 | OPEN |
| U-11 | 9 个场景 level0..8 的名称与用途 | 地图数量不可知 | 读 BuildSettings | OPEN |
| U-12 | 14 个 TextAsset 中 13 个的名称和内容；本地化支持的语言 | UI 文案与模式名缺失 | 导出 TextAsset 原始字节 | OPEN |
| U-13 | IndexedDB 是否同时缓存 WASM；缓存失效规则 | 缓存与升级行为不完整 | 阅读 payload-cache.js 全文；浏览器检查存储 | OPEN |
| U-14 | 外部 adsdk、Athena 的完整 URL 与域名 | 网络依赖表缺域名 | grep 四个 JS 文件中的 URL | OPEN |
| U-15 | `sharedassets1.assets` pathID 238 的对象类型 | E04 只给名称 | UnityPy 读取该对象 type | OPEN |
| U-16 | 游戏是否使用 PlayerPrefs / `/idbfs` 存档进度 | 存档与成长系统未知 | 浏览器检查 IndexedDB 列表 | OPEN |

## 3. 证据冲突与易混点

| ID | 说明 | 处理 |
|---|---|---|
| C-01 | `unity_default_resources` 含 `2021.3.39f1`，主包为 `2021.3.40f1` | 构建版本取 UnityFS 头 `2021.3.40f1`；前者不作版本证据 |
| C-02 | 对外名 Color War，内部 productName 为 Dye Hard | 两者都记录；Dye Hard 来自 main.js 第154–163行与 IndexedDB 名 |
| C-03 | 外壳描述「团队射击、喷颜色、夺塔」与 `DeathMatch...` 类名（死斗通常为个人混战） | 模式数量与类型待 U-03/U-11 确认，不在报告中合并成单一结论 |
| C-04 | 输入资料提到 Windows 路径 `E:\AIlab\ColorWarRe`，本工作区无此路径 | 仅作调用方回传目标记录，报告不引用 |

## 4. 明确不宣称

- [x] 不宣称源代码已恢复。metadata 未加密的初步迹象（标准格式头）只说明类名可读。
- [x] 不宣称玩法规则、数值、胜负条件已确认。
- [x] 不宣称浏览器、宿主或真机验收已完成。
- [x] 不宣称工厂独立下载或校验了原包。
- [x] 不宣称 `local-evidence/decoded-payloads.json` 或 Unity 导出目录由工厂生成。
