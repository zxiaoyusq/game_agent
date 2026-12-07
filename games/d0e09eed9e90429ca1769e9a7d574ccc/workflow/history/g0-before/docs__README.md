# Harvest Simulator — 逆向拆解报告

## 包体身份

| 字段 | 值 |
|---|---|
| ZIP 路径 | `mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip` |
| ZIP SHA-256 | `46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a` |
| 条目数 | 30 |
| 展开总字节 | 5,259,444 B |
| 任务提供 MD5 | `f8b230e0e483cca2bc61cb58360a7d63`（用户提供，工厂侧未独立校验） |

## 工程概况

Harvest Simulator 是一款 3D 收割模拟休闲游戏，使用 **PlayCanvas 1.77.0** 引擎（WebGL2 渲染）构建，部署于 `www.excellenth5game.com`。玩家驾驶拖拉机在农场地块收割农作物，售卖换取金钱，购买种子并升级装备。

**双层 HTML 架构**：
- 外层 `index.html`：Hippoo h5sdk 宿主桥接页
- 内层 `game/index.html`：PlayCanvas 应用入口，接 Poki SDK

## 交付文档

| 文件 | 内容 |
|---|---|
| `01-入口与引擎.md` | HTML 层次、加载顺序、引擎版本、第三方库 |
| `02-玩法与数据.md` | 核心循环、所有脚本类、作物/升级/稀有度数据 |
| `03-资源与场景.md` | 完整资产清单、关卡模板、场景实体树 |
| `04-宿主与运行验证.md` | 宿主桥契约、广告 SDK 接入、运行验证状态 |
| `UNKNOWNS.md` | 未解决项与置信度分层 |
| `evidence/zip_entries.csv` | 30 条 ZIP 条目完整清单 |
| `evidence/scripts_index.csv` | 36 个脚本 ID 与类名映射 |
| `Harvest_Simulator_解析全书.html` | 单文件交互式全书 |

## 分析范围与限制

- 全部结论来自静态取证：ZIP 拆包、JS 文本分析、JSON 配置读取
- 浏览器端运行验证：**BLOCKED**（工厂侧无浏览器环境，见 `evidence/environment.json`）
- 未提取原始资产文件，未复现完整脚本文本
- GLB 模型内部网格/骨骼未做深度分析（无 3D 工具）
- `config.json` 仅读取约 100 KB，部分早期资产定义（ID < 239846310 区段）未完整枚举

---
*静态取证完成时间：本轮 attempt=1，工作区 Node v22.23.3*
