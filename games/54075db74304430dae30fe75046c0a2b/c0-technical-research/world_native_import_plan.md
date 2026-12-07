# Cocos 原生导入工程方案（C0 补证 · 2026-11-20）

## 1. 资产到 Cocos 的转换路线

### 1.1 GB → glTF → Cocos 导入链

| 阶段 | 工具/方法 | 输入 | 输出 | 风险 |
|---|---|---|---|---|
| GB 解码 | @goodboydigital/gb-model-tools 4.3.0 | .gb 二进制 | 内存 glTF 结构 | Pixi ^6 依赖 vs 原版 Pixi 5.3.10 |
| glTF 导出 | gb-model-tools toGLTF() | 内存结构 | .gltf/.glb + .bin | 节点矩阵 w=0 需修正为 w=1 |
| Cocos 导入 | Creator 3.8.7 资产导入器 | .gltf/.glb | .mesh/.skeleton/.material/.prefab | 未实测，BLOCKED |
| 动画切片 | 自定义脚本 | 源时间线 + clip 定义 | cc.AnimationClip 资产 | 共享池运行时创建 API 未验证 |
| 纹理 | 直接复制 WebP/PNG | 原文件 | Cocos Texture2D | WebP WebGL 兼容需验证 |
| 音频 | 直接复制 OGG | 原文件 | cc.AudioClip | OGG 在部分 WebView 需 fallback |
| 字体 | 直接复制 WOFF2 | 原文件 | cc.Font / CSS @font-face | AHA WebView 兼容未验证 |
| 配置 | JSON 解析 + TS 类型化 | 原 JSON | TypeScript 接口 + 运行时加载 | chunks-full 1.29MB 解析性能 |

### 1.2 Creator 工程目录规划

```
assets/
├── scripts/           # TypeScript 游戏代码
│   ├── core/          # GameStateMachine, InputMapper
│   ├── systems/       # PlayerLaneController, CoinSystem, PickupSystem...
│   ├── ui/            # HUD, Shop, Settings panels
│   └── config/        # 配置加载器和类型定义
├── models/
│   ├── characters/    # 9 角色 glTF + skeleton
│   ├── chasers/       # guard + dog glTF
│   ├── boards/        # 16 滑板 glTF
│   ├── environment/   # idle/basic/full 环境
│   ├── trains/        # idle/basic/full 列车
│   └── props/         # 道具 + mystery-box
├── textures/
│   ├── characters/    # 角色纹理（idle 系列）
│   ├── boards/        # 滑板纹理
│   ├── environment/   # 环境纹理
│   └── effects/       # 特效纹理
├── audio/
│   ├── basic/         # 基础音效
│   ├── full/          # 完整音效
│   └── idle/          # 菜单音效
├── ui/
│   ├── atlas/         # UI 图集
│   └── icons/         # 角色图标
├── fonts/             # 3 个 WOFF2 字体
├── data/              # JSON 配置
│   ├── chunks/        # 路线段定义
│   ├── lang/          # 11 语言文件
│   └── awards.json    # 奖项配置
└── scenes/
    └── main.scene     # 主场景
```

### 1.3 资产加载组策略

| 加载组 | 时机 | 内容 | 估计大小 |
|---|---|---|---|
| preload | 启动 | splash + 引擎 + 核心脚本 | ~??? (引擎未量) |
| idle | 标题画面 | idle 环境/列车 + 默认角色 idle + UI atlas + 基础音频 + 字体 | ~1.5MB |
| basic | 首局 | basic 环境/列车 + 角色 game + 基础追捕者 + 特效纹理 | ~2.5MB |
| full | 完整游戏 | full 环境/列车 + 完整道具 + 完整音效 + 完整追捕者 | ~3.0MB |
| boards | 按需 | 各滑板 mesh + 纹理 | ~200KB/板 |
| characters | 按需 | 各角色 idle/game mesh + 纹理 | ~200KB/角色 |

### 1.4 关键技术决策点

1. **共享动画池实现**：
   - 方案 A：预构建 cc.AnimationClip 资产文件（构建时切片）
   - 方案 B：运行时 cc.AnimationClip.create()（需 API 验证）
   - 方案 C：自定义 SkeletalAnimation 组件直接采样
   - **当前推荐**：方案 A，但需 Creator 导入验证

2. **环境几何优化**：
   - environment-full.gb: 229K 顶点，89K 三角形 → 2.1MB ZIP
   - 需要分析：哪些是实例化候选？哪些几何体共享顶点缓冲？
   - 不可盲目合并：原版使用 node 层级控制可见性和碰撞区域

3. **道具共享**：
   - props.gb 包含 223 个节点/163 个几何体
   - 路线生成器按名称引用各道具
   - 需要保留完整节点命名以匹配 chunk 配置

4. **材质动态切换**：
   - 角色服装纹理通过 module 288 updateScene 动态切换
   - Cocos 等价实现：Material 的 mainTexture 属性动态设置
   - 需要保留 -tex-/-tex-1-/-tex-2- 纹理槽结构

## 2. 阻塞与未知

| 编号 | 项目 | 状态 | 说明 |
|---|---|---|---|
| U-01 | Creator 3.8.7 远端安装 | BLOCKED | 无法验证 glTF 导入 |
| U-02 | gb-model-tools Pixi 版本兼容 | NEEDS_CONTEXT | ^6 vs 5.3.10 |
| U-03 | 共享动画池 API | NEEDS_CONTEXT | cc.AnimationClip.create() |
| U-04 | 引擎最小模块大小 | NEEDS_CONTEXT | 需实际 Creator 构建 |
| U-05 | environment-full 优化空间 | NEEDS_CONTEXT | 实例化/共享/LOD 分析 |
| U-06 | chunks-full 解析性能 | NEEDS_CONTEXT | 1.29MB JSON 在低端机 |
| U-07 | WebP ASTC 低端 GPU | NEEDS_CONTEXT | 目标设备 GPU 识别 |
| U-08 | mystery-box 播放 owner | NEEDS_CONTEXT | 原版运行时取证 |

## 3. 不做/不假设

- 不预设 Cocos 引擎字节数（等实际构建）
- 不合并未证实的几何共享（等逐缓冲 SHA 对比）
- 不删除任何已证存在的资产或功能
- 不猜测未验证的 API（等实际 Creator 测试）
- 不替换原版美术资源为 AI 生成或占位图
- 不擅自降低纹理质量（等预算验证后的权衡决策）
