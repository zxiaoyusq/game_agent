# Cocos Creator 3.8.7 原生骨骼/网格/材质转换 API 设计与集成方案

## 工程目录结构

```
SubwayCocos/
├── assets/
│   ├── scenes/
│   │   ├── main.scene          # 主场景(标题+游戏)
│   │   └── loading.scene       # 加载场景
│   ├── prefabs/
│   │   ├── characters/         # 角色Prefab(含骨骼引用)
│   │   ├── boards/             # 滑板Prefab
│   │   ├── chasers/            # 追捕者Prefab
│   │   ├── environment/        # 环境Chunk Prefab
│   │   ├── trains/             # 列车Prefab
│   │   ├── obstacles/          # 障碍物Prefab
│   │   └── ui/                 # UI Prefab
│   ├── models/
│   │   ├── characters/         # glTF→导入后的.mesh/.skeleton/.material
│   │   ├── boards/
│   │   ├── chasers/
│   │   └── environment/
│   ├── animations/
│   │   ├── characters/         # 按角色×动作的.anim clip
│   │   ├── chasers/
│   │   └── shared-pool/        # 共享时间/值数组(构建时引用)
│   ├── textures/
│   │   ├── characters/         # WebP→导入后的Texture2D
│   │   ├── boards/
│   │   ├── environment/
│   │   └── ui/
│   ├── audio/
│   │   ├── sfx/
│   │   └── music/
│   ├── fonts/
│   ├── configs/                # JSON配置→TS schema
│   │   ├── awards.ts
│   │   ├── characters.ts
│   │   ├── boards.ts
│   │   ├── routes.ts
│   │   └── missions.ts
│   └── i18n/                   # 11语言包
├── scripts/
│   ├── core/                   # 状态机/事件/存储
│   │   ├── GameStateMachine.ts
│   │   ├── EventBus.ts
│   │   └── StorageManager.ts
│   ├── gameplay/               # 玩法系统
│   │   ├── PlayerController.ts
│   │   ├── LaneSystem.ts
│   │   ├── RouteBuilder.ts
│   │   ├── ChunkManager.ts
│   │   ├── CollisionSystem.ts
│   │   ├── CoinSystem.ts
│   │   ├── PickupSystem.ts
│   │   └── ScoreSystem.ts
│   ├── characters/
│   │   ├── CharacterManager.ts
│   │   ├── HoverboardController.ts
│   │   └── ChaserController.ts
│   ├── economy/
│   │   ├── ShopSystem.ts
│   │   ├── MissionSystem.ts
│   │   └── AwardsSystem.ts
│   ├── ui/
│   │   ├── UIManager.ts
│   │   ├── TitleScreen.ts
│   │   ├── HUDController.ts
│   │   ├── GameOverPanel.ts
│   │   ├── ShopPanel.ts
│   │   └── ...
│   └── tools/
│       ├── gb-to-gltf.ts       # GB→glTF离线转换器(不运行时使用)
│       └── animation-pool-builder.ts # 共享池构建器
├── tools/                      # 构建工具(非引擎运行时)
│   ├── convert-gb-assets.cjs   # Node.js GB批量转换
│   ├── build-animation-pool.cjs # 动画池离线构建
│   └── verify-assets.cjs       # 资产完整性校验
├── dist/                       # 构建输出
│   └── index.html
├── package.json
└── tsconfig.json
```

## Cocos 原生 API 集成设计

### 1. 网格（Mesh）导入

```typescript
// 标准glTF导入路径
// Creator 3.8.7通过cc.assetManager.loadBundle/loadAny支持glTF
// 静态mesh(滑板/环境)直接cc.MeshRenderer绑定
// 骨骼mesh需cc.SkinnedMeshRenderer + cc.Skeleton
```

接口：
- 输入: `.gltf` + `.bin`（从 GB 转换）
- Creator 导入: 自动生成 `.mesh` + `.skeleton` + `.material` meta
- 运行时: `node.getComponent(cc.MeshRenderer).mesh`
- 验证: 编辑器预览 → Web 构建 → 同状态截图对比

### 2. 骨骼（Skeleton）

```typescript
// Cocos 3.8.7 SkinnedMeshRenderer
// joints: cc.Node[] (关节节点数组)
// skeleton: cc.Skeleton (绑定姿势)
// inverseBindMatrices来自glTF skin.inverseBindMatrices
```

注意：
- GB `skin.bindMatrix` 为 16 个 0，不作为逆绑定矩阵
- 使用各骨节点的原始 `inverseBindMatrix`
- 关节索引 0–28（Jake 48 骨），需原序保留
- 权重归一化最大变化 1.39e-5（可接受）

### 3. 材质（Material）

```typescript
// Cocos builtin-standard或builtin-unlit
// GB原始材质含1px内嵌纹理→需外部WebP覆盖
// 运行时按module 288 updateScene数据驱动贴图切换
```

- 编辑器中: 预设材质 + 贴图 slot
- 运行时: 动态贴图加载和切换（角色服装）
- 预算: 尽量复用材质实例

### 4. 动画（AnimationClip）

```typescript
// Cocos cc.AnimationClip 路径:
// 1. 标准glTF动画→自动生成.anim
// 2. 自定义动画池→运行时创建clip

// 编辑器可编辑的标准路径:
// glTF导入后每个animation→.anim文件
// 可在Animation Editor中预览/编辑

// 共享池路径(运行时):
// 预构建的binary pool → 按需解码 → 动态创建AnimationClip
// cc.AnimationClip.create() + setTrackValues
```

策略: 编辑模式保留标准 `.anim` 可编辑文件（从 glTF 总时间线裁切）；构建时用共享池策略压缩。

### 5. 构建策略

```
编辑模式:
  - 标准.gltf/.glb文件导入
  - Creator自动生成.mesh/.skeleton/.material/.anim meta
  - 完全可编辑

构建模式(web-mobile):
  - Cocos最小模块配置(去除不需要的模块):
    必需: 3d-core, skeletal-animation, mesh-renderer, sprite, label,
          audio, input, ui, tween
    去除: physics-2d, physics-ammo/cannon/bullet, terrain, particle-2d(?),
          video, webview, editBox(如不需要)
  - 纹理压缩: WebP(保持原格式) + 可选ASTC(Android)
  - 音频: OGG(WebM fallback)
  - 动画: 共享池构建
  - 代码: TypeScript→JS 压缩
```

## 验证器设计（不依赖 Creator 环境）

1. **glTF 结构验证器**: 检查 accessor 边界、节点层级、骨骼索引、动画通道
2. **动画完整性验证器**: 逐数组 SHA 对比原始解码值
3. **资产覆盖验证器**: 源资产 → 目标资产 1:1 映射检查
4. **预算验证器**: 各组估计字节加总对比 10 MB 目标

## 小样测试协议

1. **静态板（Big Kahuna）**: glTF → Creator 导入 → 编辑器预览 → Web 构建 → 截图对比
2. **骨骼角色（Jake）**: glTF → Creator 导入 → 骨骼绑定 → 动画裁切 3 个 clip → 播放验证 → Web 构建

## 未知项

- 引擎最小构建的确切模块裁剪字节未知
- ASTC 纹理在低端 Android 的兼容性未测
- 共享池运行时动态创建 clip 的 API 兼容性未验
- Web-mobile 构建实际产物结构和引用方式未验
