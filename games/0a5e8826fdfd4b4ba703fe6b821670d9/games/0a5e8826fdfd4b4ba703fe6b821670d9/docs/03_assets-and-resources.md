# 03 资源与配置清单（Color War / Dye Hard）

> 证据缩写：`[SP]`=静态原包 `[DT]`=解码取证 `[CA]`=代码分析 `[INF]`=推断
>
> 本机原包/本机运行证据，由调用方提供（E02/E03/E04）。本工作区没有原包或解码产物文件；清单可按 04 章 §5 在调用方机器复跑。

---

## 1. 产物链总表

| 层 | 名称 | 大小 (B) | SHA-256 | 魔数/格式 | 来源 |
|---|---|---|---|---|---|
| L0 | `Color_War.zip` | 17,117,673 | `cd94f6dbcc0be81ad924a3cec22a15ad4ac0cf439bedc8b7da3cdd5b44a3819a` | ZIP，21 条目 | E01 |
| L1 | `game/Build/game-code.bin` | 8,299,876 | `29685cc34db910e43127a452da30267ed0afde06dcd980f445a2a41d48ff5a8e` | `FD 37 7A 58 5A 00`（XZ） | E02 |
| L2 | WASM（解自 game-code.bin） | 43,996,485 | `aa8ca1faf7df92e2543d0583d2d921924e602346e89643ed36cf45393a6cf635` | WebAssembly，806 imports / 544 exports | E02 |
| L1 | `game/Build/game-data.bin` | 8,671,180 | `a8badcd04429e346da2fc90349b352e8c6b33f4ba735fa24e0c51f82e6326edc` | `FD 37 7A 58 5A 00`（XZ） | E02 |
| L2 | GPK5（XZ 第一层输出） | 44,998,914 | `0b5642769828ac6ccd28d4e03c88cc47c3af14d86a1c3c2f0045c4bcf5748804` | `GPK5`，733 分段 / 699 补丁 | E02 |
| L3 | UnityWebData1.0 | 44,152,211 | `f7f9d97597b742997a9d48e8ce3a118a275ca0183f87dedb85869d95ece9a51f` | `UnityWebData1.0` | E02 |
| L4 | `global-metadata.dat` | 11,636,488 | `02198c8ab86134dda242d60a3a5c586f5b9440552cd87df97e2f558d2c2aa53f` | `af1bb1fa1f000000`，IL2CPP metadata v31 | E03 |

其余 ZIP 条目与 UnityWebData 内其余 6 个文件的 SHA-256 未在调用方证据中给出，见 U-01、U-10。

---

## 2. UnityWebData1.0 内部文件

| 文件 | 偏移 | 长度 (B) | 说明 |
|---|---|---|---|
| `boot.config` | 270 | 49 | 引擎启动配置 |
| `data.unity3d` | 319 | 28,467,130 | UnityFS，头部版本 `2021.3.40f1`；UnityPy 1.25.3 可打开 |
| `resources.resource` | 28,467,449 | 518,517 | 开头 `ftypM4A`，AudioClip 外部流数据（推断：被 AudioClip 引用） |
| `RuntimeInitializeOnLoads.json` | 28,985,966 | 3,835 | 运行时初始化方法列表 |
| `ScriptingAssemblies.json` | 28,989,801 | 4,498 | 程序集列表 |
| `Il2CppData/Metadata/global-metadata.dat` | 28,994,299 | 11,636,488 | IL2CPP 元数据 |
| `Resources/unity_default_resources` | 40,630,787 | 3,521,424 | Unity 内置默认资源；内含 `2021.3.39f1` 字符串 |

**一致性校验**：最后一个文件的末尾 = 40,630,787 + 3,521,424 = 44,152,211，正好等于 UnityWebData1.0 总长度；相邻文件首尾相接（如 319 + 28,467,130 = 28,467,449）。偏移表内部自洽。[DT 计算]

**版本判断**：玩家构建版本取 `data.unity3d` 的 UnityFS 头 `2021.3.40f1`。`unity_default_resources` 中的 `2021.3.39f1` 是内置资源包自身的字符串，不作为构建版本。

---

## 3. data.unity3d 内部

### 3.1 Bundle 条目（22 个）

| 条目 | 数量 | 作用 |
|---|---|---|
| `globalgamemanagers` | 1 | 全局管理器（BuildSettings、PlayerSettings 等） |
| `globalgamemanagers.assets` | 1 | 全局资源，含 MonoScript 表 |
| `Resources/unity_builtin_extra` | 1 | 内置附加资源（默认 Shader/材质等） |
| `level0`..`level8` | 9 | 场景序列化文件 |
| `sharedassets0..8.assets` | 9 | 各场景共享资源 |
| `resources.assets` | 1 | `Resources/` 目录资源（可按路径运行时加载） |
| **合计** | **22** | |

### 3.2 对象类型分布（64,422 个序列化对象）

| 类型 | 数量 | 占比 | 拆解用途 |
|---|---|---|---|
| GameObject | 17,677 | 27.4% | 场景节点 |
| Transform | 14,217 | 22.1% | 层级结构 |
| MonoBehaviour | 10,369 | 16.1% | 脚本实例，玩法数值在这里 |
| MonoScript | 3,709 | 5.8% | 脚本类型表 |
| Mesh | 1,104 | 1.7% | 3D 网格 |
| Sprite | 295 | 0.5% | UI/2D 图元 |
| Texture2D | 271 | 0.4% | 贴图 |
| Shader | 252 | 0.4% | 着色器 |
| Animator | 205 | 0.3% | 动画控制组件 |
| Material | 178 | 0.3% | 材质 |
| ParticleSystem | 142 | 0.2% | 粒子 |
| Canvas | 134 | 0.2% | UI 画布 |
| AudioClip | 42 | 0.07% | 音频 |
| AnimationClip | 37 | 0.06% | 动画片段 |
| TextAsset | 14 | 0.02% | 文本/二进制配置 |
| 以上 15 类合计 | 48,646 | 75.5% | |
| 其他类型 | 15,776 | 24.5% | 未在 E04 中分类列出 |

> 「对象数」是序列化对象数，不是独立文件数。一个预制体可包含几十个 GameObject/Transform。

**观察**：
- Transform（14,217）少于 GameObject（17,677）。UI 节点使用 RectTransform，作为不同类型计数，差值大致对应 UI 节点规模（推断）。
- Mesh 1,104 个相对 Texture2D 271 个偏多，符合低多边形 3D 场景的常见做法（推断，未查看样本）。

### 3.3 资源锚点（已有 pathID）

| 文件 | pathID | 类型 | 名称 |
|---|---|---|---|
| globalgamemanagers.assets | 161 | MonoScript | `AIAimTimeParameter` |
| globalgamemanagers.assets | 195 | MonoScript | `UnitTurretInterplayBehaviour` |
| globalgamemanagers.assets | 228 | MonoScript | `GameplayController` |
| globalgamemanagers.assets | 233 | MonoScript | `CirclePaintRGBProcessor` |
| globalgamemanagers.assets | 236 | MonoScript | `PlayerTowerAlarmHandler` |
| globalgamemanagers.assets | 247 | MonoScript | `AIAimDelayParameter` |
| globalgamemanagers.assets | 3761 | MonoScript | `PlayerInputHandler` |
| globalgamemanagers.assets | 3763 | MonoScript | `HealthHandler` |
| globalgamemanagers.assets | 3777 | MonoScript | `LobbyDisplayBehaviour` |
| globalgamemanagers.assets | 3785 | MonoScript | `DeathMatchGameplayScreenGameplayBehaviour` |
| globalgamemanagers.assets | 3813 | MonoScript | `EndScreenGameplayBehaviour` |
| globalgamemanagers.assets | 3830 | MonoScript | `LobbyScreen` |
| globalgamemanagers.assets | 3840 | MonoScript | `BattleModeNoConnectionBehaviour` |
| sharedassets1.assets | 238 | （E04 未写类型，名称形态像 TextAsset） | `Dye Hard Localization - Text` |

> 按 unity-extract 规范，资源身份以「文件 + pathID」标识，不以名称去重。

---

## 4. 代表性样本状态

| 类别 | 能否打开（E04） | 代表样本 | 本工作区是否有导出文件 |
|---|---|---|---|
| UnityFS 容器 | 能（UnityPy 1.25.3） | `data.unity3d` | 无 |
| MonoScript | 能（枚举到名称与 pathID） | 上表 13 项 | 无 |
| TextAsset | 名称可见 | `Dye Hard Localization - Text` | 无 |
| Texture2D / Sprite | 未提供样本 | — | 无 |
| Mesh | 未提供样本 | — | 无 |
| AudioClip | 未提供样本；外部流 `ftypM4A` | — | 无 |
| AnimationClip / Animator | 未提供样本 | — | 无 |
| ParticleSystem | 未提供样本 | — | 无 |
| Shader | 未提供样本；WebGL 下为编译后的 GLSL 变体 | — | 无 |

调用方提到的 `local-evidence/decoded-payloads.json` 与之后落地的 Unity 导出目录属于调用方本地交付，本工作区**没有这些文件**，本报告也没有生成它们。

---

## 5. 资源导出建议（不在本阶段执行）

1. **UnityPy 批量导出**（只读）：按类型导出 Texture2D/Sprite → PNG，AudioClip → 原始流，TextAsset → 原始字节（保持 `m_Script` 字节保真），Mesh → OBJ。输出 `manifest.csv`：`bundle, path_id, type, name, out_file, w, h, sha256`。
2. **按 magic bytes 校验导出文件**，不按扩展名判断格式。
3. **AssetRipper**（可选）：还原场景/预制体引用关系用于查看 level0..8 结构；只用于取证，不做换皮或重构建。
4. **统计核对**：导出数量与上表计数对账；对不上的差额写入 UNKNOWNS。
