# Animation Clip 切片契约

> 本文档定义从原始 GB 动画资产到 Cocos Creator `cc.AnimationClip` 的切片规则、共享池策略及已知异常，
> 作为动画管线实现的技术契约。

---

## 1. 源数据概览

### 1.1 Clip 索引统计

| 维度 | 值 |
|---|---|
| 命名动作总数 | **173** |
| 帧率 | **24 fps** |
| 源文件数 | 2 类 × 多角色（idle + game） |

### 1.2 源文件模板（以 Jake 为例）

| 源文件 | 时长 (s) | 轨道数 | 源关键帧数 | clip 数 | 覆盖率 |
|---|---|---|---|---|---|
| `jake-idle.gb` | 28.5 | 41 | 28,085 | 3 | 96.78% |
| `jake-game.gb` | 349.29 | 76 | 637,184 | 170 | 56.41% |

### 1.3 Game 文件 Module 帧偏移

Game 时间轴由 6 个 module 拼接，帧偏移如下（24 fps）：

| Module 序号 | 起始帧 |
|---|---|
| 0 | 0 |
| 1 | 2,455 |
| 2 | 3,272 |
| 3 | 3,993 |
| 4 | 7,339 |
| 5 | 7,573 |

各角色 game 文件共享同一 24 fps / 349.29 s 时间轴；idle 文件均为 28.5 s。

---

## 2. 切片语义（原版行为还原）

### 2.1 帧→秒转换（module 105 `addScene`）

```
start_sec = clamp(offset_frames + clip_start_frame, 0, source_duration) / fps
end_sec   = clamp(offset_frames + clip_end_frame,   0, source_duration) / fps
```

- `fps` = 24（默认），部分例外见 §5.2
- `offset_frames` = 所在 module 的帧偏移
- `source_duration` = 源文件总时长（idle: 28.5 s / game: 349.29 s）

### 2.2 关键帧区间提取（module 154 `fromAnimation`）

对每条轨道（track）：

1. **起始关键帧**：最后一个时间 ≤ `start_sec` 的关键帧
2. **结束关键帧**：第一个时间 ≥ `end_sec` 的关键帧（**不含**）
3. 实际 clip 持续时间 = `end_sec - start_sec`

> 语义要点：起始侧为 "不晚于 start 的最后一帧"，保证插值起点正确；
> 结束侧为 "不早于 end 的第一帧"，但不包含该帧本身。

### 2.3 静态图标式 Clip

`IconJump` 与 `IconRoll` 各仅有 **0.1 帧**（≈ 0.00417 s）的极短区间，
本质为单帧 pose，不含可见动画过渡。

---

## 3. Cocos Creator 转换规则

### 3.1 基本映射

| 原始概念 | Cocos 目标 |
|---|---|
| 24 fps 配置 | 保留原值，**不重采样** |
| 每个命名 clip | 独立 `cc.AnimationClip` 资产 |
| 时间轴裁切 | 从源总时间线按 `[start, end]` 切片 |
| 切片首关键帧 | **归零**（归一化到 t=0） |
| 插值模式 | `LINEAR` |
| 旋转值 | 四元数连续性保证（相邻帧点积 < 0 时翻转） |

### 3.2 短 Clip 处理

持续时间 ≤ 1 帧（如 IconJump / IconRoll 的 0.1 帧区间）：

- 保留为**单帧 pose clip**
- `duration` 设为 0（或引擎最小值）
- 仅包含一组关键帧值，无时间轴插值

---

## 4. 共享池策略

### 4.1 资产规模

- 全部动画资产：**22 个**（9 角色 × idle/game + 4 chaser）
- 总引用数：**2,336**
- 精确共享后唯一数组：**524**

### 4.2 数组去重效果

| 数组类型 | 含重复字节 | 唯一字节 | 精确重复率 |
|---|---|---|---|
| `times` | 23,345,516 B | 46,576 B | **99.8%** |
| `values` | 82,780,212 B | 35,733,020 B | **56.8%** |

### 4.3 压缩管线

| 阶段 | ZIP 字节 |
|---|---|
| Baseline（无共享） | 18,392,086 B |
| Shared Pool（精确去重） | 7,566,364 B |
| Predicted（增量预测编码） | **6,107,214 B** |

预测压缩在共享池基础上进一步利用相邻轨道值的局部相关性，
将 ZIP 体积从 7.57 MB 降至 **6.11 MB**。

---

## 5. 特殊处理 & 已知异常

### 5.1 introRun 同名冲突

- `introRun` 在 idle 和 game 文件中**均存在**
- Module 288 的注册顺序：先 idle 后 game
- 原版运行时加载时序决定最终使用哪个版本
- **状态**：NEEDS_CONTEXT — 需确认原版实际使用的是 idle 还是 game 版本

### 5.2 Dog_Bite_After 负时长异常

| 属性 | 值 |
|---|---|
| fps | **25**（非标准，其余均为 24） |
| offset | 50 frames |
| frames 区间 | [220, 228] |
| 计算 start | (50 + 220) / 25 = **10.8 s** |
| 源文件总时长 | dog-movement: **10.458 s** |
| 结果 | start > duration → **负时长 / 空切片** |

- **状态**：PROVEN-ANOMALY — 需确认原版是否实际触发此动画（U-03）

---

## 6. 待验证项（Unverified）

| ID | 描述 | 状态 | 阻塞原因 |
|---|---|---|---|
| U-01 | Cocos 骨骼绑定 / 视觉保真 / 插值 / 混播 | **BLOCKED** | 需 Cocos Creator 环境 |
| U-02 | 共享池 ZIP 字节 / 解码耗时 / 1-2 GB 手机表现 | **NEEDS_CONTEXT** | 需真机测试 |
| U-03 | Dog_Bite_After 是否在原版可达 | **NEEDS_CONTEXT** | 需游戏逻辑分析 |
| U-04 | 22 资产之外是否存在其他动画 | **NEEDS_CONTEXT** | 需完整资源清单比对 |

---

## 7. 契约摘要

```
输入:  22 × GB 动画文件 (idle + game)
       173 命名 clip 定义 (module/offset/frames/fps)

处理:  1) 帧偏移 → 秒数转换 (clamp to source duration)
       2) 每轨道关键帧区间提取 (fromAnimation 语义)
       3) 时间归零 + LINEAR 插值 + 四元数连续性
       4) 精确数组去重 → 共享池
       5) 增量预测编码

输出:  173 × cc.AnimationClip (独立资产)
       共享池 ZIP ≈ 6,107,214 B (预测压缩)
       单帧 pose clip 保留 (IconJump, IconRoll)

异常:  Dog_Bite_After → 空切片 (负时长)
       introRun → 同名冲突 (待确认)
```
