# 未知项总账（C0 技术并行补证 · 2026-11-20）

## 阻塞项 (BLOCKED)

| ID | 未知项 | 影响面 | 还缺什么 | 当前状态 |
|---|---|---|---|---|
| B-01 | Creator 3.8.7 远端服务器安装 | 无法进行编辑器导入/构建/MCP握手 | 平台管理员安装Creator+两套MCP | BLOCKED |
| B-02 | Funplay MCP远端握手 | 无法远程编辑器自动化 | 服务端安装+项目级启动 | BLOCKED |
| B-03 | harady MCP远端握手 | 同上 | 服务端安装+项目级启动 | BLOCKED |
| B-04 | Cocos原生glTF→骨骼动画播放 | 核心保真验证不可做 | Creator导入Jake glTF+动画播放 | BLOCKED |
| B-05 | 1-2GB RAM Android真机 | 硬门槛无法验证 | 实际低端设备+AHA宿主 | BLOCKED |
| B-06 | AHA宿主SDK | 集成和启动链路不可测 | AHA契约和真机 | BLOCKED |
| B-07 | 原版完整自然一局 | 行为基线不完整 | D0仅到教程158分 | BLOCKED |

## 待验项 (NEEDS_CONTEXT)

| ID | 未知项 | 影响面 | 还缺什么 | 当前状态 |
|---|---|---|---|---|
| N-01 | 10MB全包可行性 | 动画6.11MB+引擎+资源是否≤10MB | 完整资源转换+引擎裁剪+实际构建 | NEEDS_CONTEXT |
| N-02 | introRun同名映射 | 两个时间轴的同名clip加载时序 | 原版自然开局idle→game切换证据 | NEEDS_CONTEXT |
| N-03 | Dog_Bite_After可达性 | 负时长clip是否被调用 | 原版运行时调用owner追踪 | NEEDS_CONTEXT |
| N-04 | 22动画之外的资源预算 | 环境/列车/UI/音频/字体总量 | 逐项实际转换+压缩测量 | NEEDS_CONTEXT |
| N-05 | 引擎最小模块裁剪 | 确切引擎JS字节数 | 实际Creator构建+模块配置 | NEEDS_CONTEXT |
| N-06 | GB节点矩阵w=0问题 | glTF合规性 | 已修正为w=1, v2候选未在Creator验证 | NEEDS_CONTEXT |
| N-07 | 共享池运行时动态clip | Cocos cc.AnimationClip.create()是否可用 | API实测 | NEEDS_CONTEXT |
| N-08 | 冷启动≤7s分解 | ZIP解包+JS解析+首帧各占多少 | 实际构建+真机计时 | NEEDS_CONTEXT |
| N-09 | 纹理WebP/ASTC兼容 | 低端Android WebGL支持 | 目标设备GPU识别 | NEEDS_CONTEXT |
| N-10 | 音频OGG/WebM fallback | 部分浏览器不支持OGG | 实际测试 | NEEDS_CONTEXT |
| N-11 | 字体WOFF2在WebView中 | AHA WebView字体渲染 | 实际AHA测试 | NEEDS_CONTEXT |
| N-12 | 存档localStorage可用性 | AHA WebView是否允许localStorage | 宿主契约 | NEEDS_CONTEXT |
| N-13 | 角色服装动态贴图切换 | module 288 updateScene的Cocos等价实现 | 材质动态slot实测 | NEEDS_CONTEXT |
| N-14 | 路线生成性能 | RouteBuilder chunk-based生成在Cocos中的帧率影响 | 实际运行profile | NEEDS_CONTEXT |
| N-15 | 商业授权 | 原版权资产研究/商业复用边界 | 用户确认 | NEEDS_CONTEXT |

## 风险项 (RISK)

| ID | 风险 | 缓解措施 |
|---|---|---|
| R-01 | 3.8.7版本已验框架仅3.8.8,可能有差异 | 代码阶段重新核实release+引擎行为 |
| R-02 | 非动画资源+引擎可能超出3,892,786B | 激进压缩/引擎裁剪/纹理降质为最后手段 |
| R-03 | 原GB→glTF转换工具(gb-model-tools 4.3.0)依赖Pixi ^6而原版用5.3.10 | 逐样本验证,不假设兼容 |
| R-04 | 共享池解码在1-2GB手机上的内存峰值 | 分组按需解码,不一次全解 |
| R-05 | revive无重复调用防护(原版缺陷) | 重构时补防重复/余额检查 |
| R-06 | 商店purchase无await无rollback | 重构时补事务性 |
