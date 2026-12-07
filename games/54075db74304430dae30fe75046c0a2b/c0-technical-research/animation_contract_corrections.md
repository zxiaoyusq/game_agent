# Animation Contract Corrections (C0 补证 · 2026-11-20)

## 1. Clip 切片公式纠正

### 1.1 正确公式（module 105 addScene）

原始代码使用以下语义：

```
start = max((frames[0] + offset) / fps, 0)
end   = min((frames[1] + offset) / fps, sourceDuration)
```

**纠正要点**：
- `offset` 是帧偏移（整数帧），`frames[0]`/`frames[1]` 也是帧号
- 先加偏移再除以 fps 得到秒，然后分别 clamp 到 [0, sourceDuration]
- **不能**将帧号与秒直接 clamp 混用
- **不能**将 0.1 帧的极短 clip（如 IconJump、IconRoll）改为 0 或删除

### 1.2 Dog_Bite_After 异常

已证据：
- Dog_Bite_After 的帧区间计算结果为负时长（end < start）
- 此 clip 的轨道数据为空（0 个有效关键帧区间）
- **但实际运行时调用与 fallback 行为未知**

处理规则：
- 不猜测原版是否使用静态 pose 替代
- 不删除此 clip 定义
- 不修改容器或帧区间
- 在 Cocos 重构中保留此 clip 为空/零时长 clip，标记 `NEEDS_RUNTIME_EVIDENCE`
- 后续在原版自然运行取证中追踪 Dog_Bite_After 的实际调用 owner 和 fallback

## 2. Mystery-box 动画：第 23 个含时间轴资产

### 2.1 基本数据

| 属性 | 值 |
|---|---|
| 路径 | assets/game-idle/mystery-box.gb |
| 动画数 | 1 |
| 时长 | 1.5833333730697632 s (≈38 frames @ 24fps) |
| 顶点 | 254 |
| 三角形 | 134 |
| 几何体 | 2 |
| 节点 | 4 |
| 蒙皮 | 0 |
| 缓冲区 | 20 |
| 动画引用缓冲区 | 8 |
| 源 ZIP 字节 | 3,999 B |

### 2.2 分析

- mystery-box.gb 是**第 23 个含时间轴的 GB 资产**，不在之前的 22 资产动画池中
- 22 资产池仅覆盖人物（9 idle + 9 game）和追捕者（guard-catch, guard-movement, dog-catch, dog-movement），不覆盖此道具
- 动画很可能是开箱盖子旋转/打开效果（2 个几何体 = 箱体 + 盖子）
- 4 个节点结构：根 → 箱体 → 盖子 → 可能的特效/发光节点
- 无蒙皮 = 刚体动画（旋转/平移），不需要骨骼绑定

### 2.3 Cocos 导入策略

- 保留完整动画数据，不可削减
- 转换为 glTF 时保留节点层级和刚体动画轨道
- 在 Cocos 中使用 cc.AnimationClip 播放节点变换动画
- 需要追踪：原版播放 owner（哪个模块触发开箱？拾取 mystery-box 道具时？）
- 需要追踪：材质引用（开箱后是否切换材质/显示内容物？）

## 3. 动画池与非动画资产的正确关系

### 3.1 旧报告错误

旧报告（run 93d791a2）将整个角色 game GB 的 ~17.5MB 直接称为"几何成本"，然后又加上动画池 6.1MB，导致重复计算。

### 3.2 纠正后的真实数字

| 计量项 | 值 |
|---|---|
| 22 个池内 GB 原始字节合计 | 27,324,752 B |
| 其中动画引用编码块 | 25,730,908 B |
| 剩余非动画段（几何/骨骼/元数据） | 1,593,844 B |
| 剩余段 DEFLATE 代理 | 1,174,584 B |
| 独立动画池实际 ZIP | 6,107,214 B |
| 25 个非池 GB 源 ZIP 字节 | 3,468,284 B |
| 非 GB 资产源 ZIP 字节 | 1,863,532 B |
| 资产代理合计（池+剩余） | 12,613,614 B |
| 10MB 预算减去池后剩余 | 3,892,786 B |

### 3.3 限制声明

- 代理量不等于最终 Cocos 构建字节
- DEFLATE 代理是分析流，不是可用的 Cocos 资源
- 原始 ZIP 布局与研究池布局不同
- 不能基于代理量删除功能、假设未验证格式或降低质量
