# 02 玩法系统、UI 路径与规则锚点（Color War / Dye Hard）

> 证据缩写：`[SP]`=静态原包 `[DT]`=解码取证 `[CA]`=代码分析 `[INF]`=推断 `待验证`=无证据
>
> 本机原包/本机运行证据，由调用方提供（E04/E05）。本章**没有任何浏览器实测或宿主实测证据**。

---

## 1. 本章能回答什么、不能回答什么

| 问题 | 当前能否回答 | 依据 |
|---|---|---|
| 游戏有哪些系统模块（类名层面） | 能 | MonoScript 名与 pathID [DT] |
| 游戏有几个场景 | 部分 | 9 个 `level0..8` 序列化文件 [DT]；场景名、用途待验证 |
| 发行方如何描述玩法 | 能 | 外壳 `index.html` 第12行元数据 [SP]，属发行描述 |
| 具体操作方式（摇杆/点击/拖动） | 不能 | 只有 `PlayerInputHandler` 类名 |
| 涂色/吞并的计算规则与单位 | 不能 | 只有 `CirclePaintRGBProcessor` 类名 |
| 计分、胜负阈值、对局时长 | 不能 | 未读 MonoBehaviour 字段值 |
| 是否真实在线 PVP、bot 数量 | 不能 | 有 `BattleModeNoConnectionBehaviour`，未见服务器端点 |
| 成长/解锁/经济 | 不能 | 未在 E04 锚点中出现相关类名 |

**结论**：本章给出的是「可复查的符号骨架 + 待验证假设」，不是玩法规格书。

---

## 2. 发行描述（不是运行证据）

外壳 `index.html` 第12行的页面元数据把游戏描述为团队射击、喷颜色、夺塔。[SP]

这句话来自发行方的页面描述，只说明发行方如何定位产品。它和下面的类名方向一致，但两者都不能证明实际规则。

---

## 3. 系统符号骨架

全部来自 `globalgamemanagers.assets` 中 Assembly-CSharp.dll 的 MonoScript 对象（pathID 为该文件内索引）。[DT E04]

### 3.1 按系统分组

| 系统 | 类名（pathID） | 名称直接含义 | 需要证明的行为 |
|---|---|---|---|
| 对局主控 | `GameplayController`（228） | 玩法控制器 | 谁驱动对局开始/结束、是否持有计时与分数 |
| 涂色 | `CirclePaintRGBProcessor`（233） | 圆形笔刷 + RGB 处理 | 涂色写到贴图还是网格顶点；面积如何统计 |
| 塔楼 | `PlayerTowerAlarmHandler`（236） | 玩家塔警报 | 触发条件（被攻击/被染色/血量阈值） |
| 炮塔 | `UnitTurretInterplayBehaviour`（195） | 单位与炮塔交互 | 是否可占领、是否自动射击 |
| AI | `AIAimTimeParameter`（161）、`AIAimDelayParameter`（247） | AI 瞄准时长 / 延迟参数 | 参数数值、单位（秒/帧）、按难度分档与否 |
| 输入 | `PlayerInputHandler`（3761） | 玩家输入 | 移动与射击的输入方式 |
| 生命 | `HealthHandler`（3763） | 生命值 | 血量上限、伤害来源、死亡与复活 |
| 大厅 | `LobbyScreen`（3830）、`LobbyDisplayBehaviour`（3777） | 大厅界面与展示 | 大厅可执行动作（开始/换装/设置） |
| 模式 | `DeathMatchGameplayScreenGameplayBehaviour`（3785） | 死斗模式的局内界面 | 是否为唯一模式；与夺塔是否同一模式 |
| 离线 | `BattleModeNoConnectionBehaviour`（3840） | 战斗模式无连接处理 | 无网时是弹窗、降级为 bot 还是禁止入局 |
| 结算 | `EndScreenGameplayBehaviour`（3813） | 结算界面 | 结算内容（胜负/排名/奖励）与后续按钮 |
| 本地化 | `Dye Hard Localization - Text`（sharedassets1.assets, 238） | 本地化文本资源 | 支持的语言；默认语言 |

> 类名来自 IL2CPP 构建保留的 MonoScript 名称。类名存在只能说明代码中有这个类型，不能证明它在当前版本被使用，更不能证明其行为。

### 3.2 规模参照

MonoScript 共 3,709 个，MonoBehaviour 实例 10,369 个。[DT] 上表 13 个锚点只是调用方挑出的代表，不是完整清单。大量 MonoScript 可能来自第三方插件或 Unity 包；本轮未按命名空间或程序集分组，见 UNKNOWNS U-09。

---

## 4. 核心循环（假设，待浏览器验证）

以下循环由「发行描述 + 类名」拼出，每一环都标出需要的证据。

```
启动加载 ──► 大厅 ──► 进入对局 ──► 局内操作 ──► 结算 ──► 返回大厅
 [CA]         H1         H2           H3–H6        H7        H8
```

| 编号 | 假设 | 支撑证据 | 证伪/证实方法 |
|---|---|---|---|
| H1 | 首次加载后进入大厅；回访用户直接进大厅 | `LobbyScreen` [DT]；main.js 第199行回访直达大厅分支 [CA] | 浏览器首访与二次访问各截图一次 |
| H2 | 从大厅点击进入一局，无真实匹配等待 | 仅 `BattleModeNoConnectionBehaviour` 暗示有连接判断 | 断网/联网分别入局，记录网络请求 |
| H3 | 玩家移动并射出颜料 | `PlayerInputHandler` + 发行描述 | 自然操作录屏 |
| H4 | 颜料在地面留下己方颜色 | `CirclePaintRGBProcessor` | 观察地面变化；读取该 MonoBehaviour 字段 |
| H5 | 存在塔楼/炮塔，可被攻击或占领 | `PlayerTowerAlarmHandler`、`UnitTurretInterplayBehaviour` | 局内观察；读取场景中挂载这些脚本的 GameObject |
| H6 | 对手为 AI，具备瞄准时长与延迟参数 | `AIAimTimeParameter`、`AIAimDelayParameter` | 读取参数 MonoBehaviour 序列化值 |
| H7 | 对局结束显示结算界面 | `EndScreenGameplayBehaviour` | 打完一局截图 |
| H8 | 结算后可再来一局或回大厅 | 无直接证据 | 点击结算按钮观察 |

**胜负条件**：待验证。可能的候选（时间到比涂色面积、摧毁塔楼、死斗击杀数）都只是候选，当前没有证据支持任何一个。

---

## 5. 状态与转移（静态骨架）

| 状态 | 进入 | 离开 | 证据 |
|---|---|---|---|
| Boot（遮罩） | 页面加载 | LoadIndex 日志 + 两次 rAF 后隐藏遮罩 | main.js 第118–124、165–171行 [CA] |
| Lobby | Boot 完成 / 结算返回 | 玩家开始对局 | `LobbyScreen` [DT]；转移触发待验证 |
| Gameplay | 从 Lobby 进入 | 满足结束条件 | `GameplayController`、`DeathMatch...` [DT]；条件待验证 |
| NoConnection | 进入战斗时检测无连接（推断） | 待验证 | `BattleModeNoConnectionBehaviour` [DT] |
| EndScreen | 对局结束 | 返回 Lobby / 重开（待验证） | `EndScreenGameplayBehaviour` [DT] |
| Ad（插入） | 广告触发点（待验证） | SDK 回调经 `unity.SendMessage` 回到 Unity | game-ads.js 第71行 [CA] |

### 5.1 场景文件

`data.unity3d` 中有 `level0`..`level8` 共 9 个场景序列化文件，各配一个 `sharedassets0..8.assets`。[DT] 

- `level0` 通常是 Build Settings 中第一个场景，但它是启动场景、大厅还是对局场景，待验证。
- 9 个场景是否对应 9 张地图，待验证；其中可能包含加载场景、大厅场景和空场景。
- 验证方法：用 UnityPy 读取 `globalgamemanagers` 的 BuildSettings 场景名列表，并统计每个 level 内挂载 `GameplayController` / `LobbyScreen` 的 GameObject。

---

## 6. UI 路径

| UI | 证据 | 状态 |
|---|---|---|
| 加载遮罩 | main.js 第118–124行 | 已确认存在 [CA] |
| 大厅 | `LobbyScreen`、`LobbyDisplayBehaviour` | 类名存在 [DT] |
| 局内 HUD（死斗） | `DeathMatchGameplayScreenGameplayBehaviour` | 类名存在 [DT] |
| 无连接提示 | `BattleModeNoConnectionBehaviour` | 类名存在 [DT] |
| 结算 | `EndScreenGameplayBehaviour` | 类名存在 [DT] |
| Canvas 总数 | 134 | 计数 [DT]；按场景分布待验证 |

UI 文案语言、按钮数量与位置均未取证。

---

## 7. 数值与配置

当前**没有一项玩法数值被读出**。可读出数值的位置：

1. `AIAimTimeParameter` / `AIAimDelayParameter` 对应的 MonoBehaviour 实例：需 UnityPy 配合类型树或 IL2CPP 元数据生成的类型结构才能解析字段。
2. 14 个 TextAsset：只确认了 `Dye Hard Localization - Text`，其余 13 个名称与内容待导出。
3. `boot.config`（49 B）与 `RuntimeInitializeOnLoads.json`（3,835 B）：前者是引擎启动配置，后者列出 `[RuntimeInitializeOnLoadMethod]` 方法，可作为初始化顺序线索，但不含玩法数值。

> WebGL IL2CPP 构建中 MonoBehaviour 的字段通常没有内嵌类型树，直接读取需要先用 `global-metadata.dat` + WASM 生成类型结构。本轮没有完成这一步，见 U-02 / U-06。

---

## 8. 下一步取证顺序（建议）

1. 读 BuildSettings 场景列表，确定 9 个 level 的名称。
2. 导出 14 个 TextAsset，先看本地化表里的 UI 文案，这是零风险、最快得到规则线索的路径（如按钮名、模式名、结算词）。
3. 浏览器隔离运行一次，按 H1–H8 逐条截图记录（方法见 04 章）。
4. 用 Il2CppInspectorRedux 或 Il2CppDumper 对 WASM + metadata 生成类型结构，再解析 AI 参数和 GameplayController 的序列化字段。
5. 只有完成 3 和 4，才能写胜负条件、计分方式和数值表。
