# Color War（AHA 96837）工程拆解 · 入口索引

**目标**：AHA 官方 CDN 发布的 Color War（内部代号 Dye Hard）Unity WebGL 构建，做证据驱动的详细工程拆解。
**范围**：只分析、解包、验证、写报告。保留原版，不做重制、开发或发布。
**阶段**：prototype（原型定义 / 拆解分析）。

---

## 原包身份

| 字段 | 值 |
|---|---|
| 文件 | `Color_War.zip` |
| URL | `https://aha-zip-static.ahagamecenter.com/resources/20261108/08bc1af66c436faea5c6e98426916d28.zip` |
| 大小 | 17,117,673 B |
| SHA-256 | `cd94f6dbcc0be81ad924a3cec22a15ad4ac0cf439bedc8b7da3cdd5b44a3819a` |
| MD5 | `08bc1af66c436faea5c6e98426916d28` |
| HTTP 状态 | 200（本机 2026-11-30 实测） |
| ZIP 条目 | 21（已知 12 项，见下） |
| 游戏引擎 | Unity 2021.3.40f1，IL2CPP，WebGL |
| 内部名称 | Dye Hard / productVersion 1.0 |

> 原包与哈希：**本机原包/本机运行证据，由调用方提供**（E01）。工厂环境未独立下载该 URL。

---

## 阅读顺序

| 序 | 文档 | 内容 | 对应证据 |
|---|---|---|---|
| 0 | [../workflow/prototype.md](../workflow/prototype.md) | 阶段实证报告总纲（结论 + 验收 + 限制） | E01–E05 |
| 1 | [01_architecture-and-loading.md](01_architecture-and-loading.md) | 文件级架构、双层 HTML、编解码链、启动时序、缓存与错误分支 | E02/E03/E05 |
| 2 | [02_gameplay-system.md](02_gameplay-system.md) | 玩法系统、UI 路径、状态机、模式与参数锚点 | E04/E05 |
| 3 | [03_assets-and-resources.md](03_assets-and-resources.md) | Unity 资产清单、类型分布、Bundle 组成、资源锚点 | E03/E04 |
| 4 | [04_host-and-browser-verification.md](04_host-and-browser-verification.md) | 宿主 SDK、广告桥、浏览器隔离验证方法与复跑流程 | E05 |
| 5 | [UNKNOWNS.md](UNKNOWNS.md) | 未知项、矛盾证据、待闭环清单（交付义务） | 全 |
| — | [_EVIDENCE_INDEX.md](_EVIDENCE_INDEX.md) | 证据包索引：路径表 + 证据缩写 + 写作规范 | 全 |
| — | [../evidence/forensic-evidence.json](../evidence/forensic-evidence.json) | 机器可读证据 JSON（哈希、偏移、统计、符号锚点） | 全 |

---

## 一图看懂

```
Color_War.zip (17,117,673 B, 21 entries)
│
├─ index.html ───────────── AHA 外壳层（iframe + hippoobox adsdk + h5sdk + Athena）
│   └─ iframe →
│       game/index.html ──── 内层容器（adSet.js → game-ads.js → webgl.loader.js → main.js）
│           └─ main.js ───── 缓存优先 / Worker 解码 / createUnityInstance
│               ├─ Build/game-code.bin (8.3 MB, XZ) ──→ WASM 43,996,485 B (806 imp/544 exp)
│               └─ Build/game-data.bin (8.7 MB, XZ) ──→ GPK5 44,998,914 B
│                                                         └─→ UnityWebData1.0 44,152,211 B
│                                                              ├─ boot.config 270 B
│                                                              ├─ data.unity3d 28.5 MB (UnityFS 2021.3.40f1)
│                                                              ├─ resources.resource 518 KB (ftypM4A)
│                                                              ├─ global-metadata.dat 11.6 MB (IL2CPP v31)
│                                                              └─ unity_default_resources 3.5 MB
```

---

## 已确认结论（可直接引用）

1. 引擎与版本：**Unity 2021.3.40f1 IL2CPP WebGL**，`data.unity3d` 为 UnityFS 头，UnityPy 1.25.3 成功打开。[解码取证]
2. 编解码链完整成立：`game-data.bin` XZ → GPK5（733 分段 / 699 补丁）→ `GamePayloadCodec.decode` → `UnityWebData1.0`，四级哈希均有记录。[解码取证]
3. WASM 真实可编译：43,996,485 B，`WebAssembly.compile` 通过，806 imports / 544 exports。[解码取证]
4. Unity 资产规模：64,422 个序列化对象，22 个 Bundle，GameObject 17,677 / MonoBehaviour 10,369 / MonoScript 3,709。[解码取证]
5. IL2CPP 元数据：格式版本 31（magic `af1bb1fa1f000000`），11,636,488 B。[解码取证]
6. 游戏内部产品名 **Dye Hard**，版本 1.0；AHA 对外发行名 Color War。[代码分析 main.js:154–163]
7. 加载链路为「IndexedDB 缓存优先 → Web Worker 解码 → 回填缓存 → 建实例」。[代码分析]
8. 存在完整宿主 SDK 与广告桥：`h5sdk` 生命周期、`Athena game_start`、`hippoobox adsdk_1.8.0.0`、`unity.SendMessage` 回调。[代码分析]

## 未确认结论（禁止当事实使用）

1. 具体玩法规则、胜负判定阈值、bot 数量 —— 仅有符号名，**无运行时证据**。
2. 在线 PVP 是否真实联网、服务器地址与协议 —— **静态未发现端点**。
3. WASM 函数与 IL2CPP 元数据的逐项映射 —— **未执行**。
4. 游戏在浏览器中的实际画面与交互 —— **未执行浏览器实测**。
5. ZIP 其余 9 个条目 —— **未逐一列出**。

详见 [UNKNOWNS.md](UNKNOWNS.md)。

---

## 快速复跑（调用方本机）

```bash
# 1. 校验原包（必须与给定哈希一致，否则终止）
curl -sSLO "https://aha-zip-static.ahagamecenter.com/resources/20261108/08bc1af66c436faea5c6e98426916d28.zip"
sha256sum 08bc1af66c436faea5c6e98426916d28.zip
# 期望: cd94f6dbcc0be81ad924a3cec22a15ad4ac0cf439bedc8b7da3cdd5b44a3819a

# 2. 层级解压校验（只验证魔数与尺寸，不执行包内代码）
unzip -l 08bc1af66c436faea5c6e98426916d28.zip        # 应得 21 entries
xxd -l 6 game/Build/game-code.bin                     # 期望 fd 37 7a 58 5a 00 (XZ)
xxd -l 6 game/Build/game-data.bin                     # 期望 fd 37 7a 58 5a 00 (XZ)
xz -dc game/Build/game-code.bin > /tmp/code.wasm && sha256sum /tmp/code.wasm
# 期望: aa8ca1faf7df92e2543d0583d2d921924e602346e89643ed36cf45393a6cf635
xz -dc game/Build/game-data.bin > /tmp/data.gpk5 && sha256sum /tmp/data.gpk5
# 期望: 0b5642769828ac6ccd28d4e03c88cc47c3af14d86a1c3c2f0045c4bcf5748804
```

> 完整复跑流程（含 GPK5 解码与 UnityPy 枚举）见 [04_host-and-browser-verification.md](04_host-and-browser-verification.md) §5。

---

## 证据标注约定

| 标记 | 含义 | 可反驳方式 |
|---|---|---|
| `[静态原包]` | 直接来自 ZIP 条目/文件字节/魔数 | 重下原包并比对字节 |
| `[解码取证]` | 来自 XZ/GPK5/UnityWebData/UnityPy 的产物 | 按 §复跑 重跑解码并比对哈希 |
| `[代码分析]` | 来自包内 JS 源码逐行阅读 | 打开对应文件行号对照 |
| `[推断]` | 基于多条静态证据的合理推论 | 需浏览器实测推翻或证实 |
| `待验证` | 无证据，禁止当结论 | — |

---

## 边界声明

- 本拆解**不包含**任何源代码还原完成的断言；`global-metadata.dat` 存在符合 IL2CPP 特征的类名只证明符号存在，不证明业务语义已恢复。
- 本拆解**未运行**原包中的任何脚本，也未触发线上广告、埋点上报或网络提交。
- 引用相对路径，不依赖本机绝对路径。
