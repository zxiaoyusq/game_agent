# 02 — 玩法与数据

## 1. 核心循环

```
玩家驾驶拖拉机
      │
      ▼
  进入地块触发区（PlotField.onEnter）
      │
  ┌── 地块无作物？──────────────────────────────┐
  │   PlantScreen.show(this)                   │
  │   → 选择种子（消耗 seed_inventory[i] -1）   │
  │   → PlotField.spawnHarvest(crop_index)     │
  │   → Harvest 实例化，grow_progress = 0       │
  └────────────────────────────────────────────┘
      │
  作物已种植，等待生长（实时）
  Harvest.update: grow_progress += dt / duration
      │
  grow_progress >= 1 → has_crop = true
  → bell 音效 → PlotField.onGrowComplete
  → PlantScreen 关闭，GrowScreen 关闭
      │
  拖拉机割刀（Cutter）触碰格子
  Harvest.harvestCell(x, z, countToward=true)
  → harvested[x*cells_Z+z] = 1
  → BarCont.setProgress(harvestedCount / instanceCount)
      │
  harvestedCount >= instanceCount
  → BarCont.removeBar + bell
  → plot.onComplete()
  → PlantScreen.show(this)（循环）
      │
  Trunk 检测容量 current / max_capacity
  current/max ≥ 1 → Arrow 指向 Barn（售粮箭头）
      │
  进入 Barn 触发区（Barn.onEnter）
  Trunk.removeCargo()
  → 计算每种作物价值：price_per_unit = 0.0025 × 2^crop_index
  → GameManager.addMoney(total)
  → Trunk 清空后触发插屏广告 + gameplayStart
      │
  钱 ≥ 20 → 首次离开 Barn → Arrow 指向升级区
      │
  进入 UpgradeArea → UpgradeScreen.show()
  → 购买速度/扩展/容量升级（花钱或看广告）
  → 购买皮肤（看广告解锁）
      │
  进入种子商店区 BuySeedArea → ShopScreen.show()
  → 花钱购买高级种子（seed_inventory[i]++）
      ↑
      └── 循环 ──────────────────────────────────
```

## 2. 作物数据（完整，来自 2277227.json GameManager.crops）

作物按 `crop_index` 0~10 排列，`duration` 在 `ShopScreen.initialize` 中动态覆写：`duration = 15 × 2^floor(crop_index/2)` 秒。

| crop_index | 名称 | 购种价格 | 生长时长(秒) | bar_color (hex近似) | 收割价格(每单位) |
|---|---|---|---|---|---|
| 0 | Wheat | 0（免费） | 15 | #EAE799 | 0.0025 |
| 1 | Beet | 10 | 15 | #FF7EE4 | 0.0050 |
| 2 | Cauliflower | 20 | 30 | #97E4D7 | 0.0100 |
| 3 | Corn | 30 | 30 | #FFB500 | 0.0200 |
| 4 | Daisy | 40 | 60 | #3AFFFF | 0.0400 |
| 5 | Eggplant | 50 | 60 | #B8B5FF | 0.0800 |
| 6 | Lavander | 60 | 120 | #E176FD | 0.1600 |
| 7 | Lettuce | 70 | 120 | #5EFC4F | 0.3200 |
| 8 | Pumpkin | 80 | 240 | #CF7F2E | 0.6400 |
| 9 | Soy | 90 | 240 | #468F1B | 1.2800 |
| 10 | Sunflower | 100 | 480 | #FFCA00 | 2.5600 |

注：`crop_price` 在 `ShopScreen.initialize` 中被 `a[o]` 数组覆写（`[0,10,30,60,140,240,720,1400,2300,3000,4500]`）。`price_per_unit` 由 `Trunk.current_crops_prices[i] = 0.0025 × 2^i` 计算。

## 3. 稀有度系统（Rarity）

`getRarity(crop_index) = min(5, floor(crop_index / 2))`

| rarity_index | 名称 | 星级 | 颜色 |
|---|---|---|---|
| 0 | Common | 1 | 灰 #9A9A9A |
| 1 | Uncommon | 2 | 绿 #2A8C10 |
| 2 | Rare | 2 | 蓝 #1D2FD3 |
| 3 | Epic | 3 | 橙 #D86300 |
| 4 | Legendary | 4 | 青 #1FB8CD |
| 5 | Mythic | 5 | 红 #C80848 |

作物稀有度映射：
- Common：Wheat（0）、Beet（1）
- Uncommon：Cauliflower（2）、Corn（3）
- Rare：Daisy（4）、Eggplant（5）
- Epic：Lavander（6）、Lettuce（7）
- Legendary：Pumpkin（8）、Soy（9）
- Mythic：Sunflower（10）

## 4. 升级系统（UpgradeScreen）

三种数值升级，每种独立计费（花钱或看激励广告各提升一级），保存在 localStorage。

| 升级 | localStorage key | 初始级别 | 费用公式 | 效果 |
|---|---|---|---|---|
| Spread（割幅）| `spread_level` | 1 | `5 × level` 金钱 | Cutter 宽度 = `5 + spread_level` 个 segment |
| Capacity（容量）| `capacity_level` | 1 | `5 × level` 金钱 | 车厢上限 = `2000 + 1000 × (level-1)` 单位 |
| Speed（车速）| `speed_level` | 1 | `5 × level` 金钱 | 速度系数 = `1 + speed_level/6` |

四种皮肤：皮肤 1 默认解锁；皮肤 2、3、4 均需看一次激励广告解锁（`skin_02/03/04` → `"true"` 存 localStorage）。  
注：看广告解锁后该皮肤永久可用（不受重置影响——`onDeleteProgress` 明确保留 skin 状态）。

## 5. 种子库存（Seed Inventory）

`GameManager.seed_inventory`：长度 11 的数字数组，localStorage key `"seed_inventory"`，初始值来自存档字符串 `"x,x,x,..."`。  
Wheat（index 0）的库存永远不减（`if (o > 0) seed_inventory[o]--`），即小麦为无限库存。

## 6. 存档键汇总（localStorage）

| key | 类型 | 说明 |
|---|---|---|
| `money` | number | 玩家金钱 |
| `level` | number | 当前关卡编号（1-based，循环） |
| `skin` | number | 当前皮肤 index（0-3） |
| `spread_level` | number | 割幅升级级别 |
| `capacity_level` | number | 容量升级级别 |
| `speed_level` | number | 速度升级级别 |
| `seed_inventory` | string | 逗号分隔数组，长度 11 |
| `skin_02` / `skin_03` / `skin_04` | `"true"` | 皮肤是否已解锁 |
| `plot_index_N` | number | 第 N 号地块种植的 crop_index（-1=空） |
| `plot_porgress_N` | float | 第 N 号地块收割进度（-1=未种/已收完，0=刚种，0~1=进行中） |
| `first_plot` | `"1"` | 是否已初始化第一块地 |

注：`plot_porgress` 拼写为原包实际键名（typo：`progress` 拼错），`saveProgress` 写入 `plot_porgress_N`，同一拼法读取，自洽但需注意不要在二开时改名。

## 7. 脚本类完整列表（20 个业务类 + 工具类）

### 7.1 核心游戏类

| 类名 | createScript name | 职责 |
|---|---|---|
| `GameManager` | `gameManager` | 单例；金钱、关卡生命周期、存档、调试快捷键 |
| `AdsManager` | `adsManager` | Poki 广告 SDK 封装；插屏/激励/gameplay 生命周期 |
| `Controls` | `controls` | 触屏按钮 + 键盘方向控制，横竖屏切换 |
| `SoundManager` | `soundManager` | 音频管理，mute 状态，playSound/setVolume/setPitch |
| `CarMovement` | `carMovement` | 拖拉机移动/转向/加速/皮肤切换/引擎音效 |
| `Trunk` | `trunk` | 车厢容量、crops 分层柱状显示、removeCargo 结算 |
| `Cutter` | `cutter` | 割刀宽度管理、物理碰撞 halfExtents、tween 升降 |
| `Harvest` | `harvest` | 单块农田 GPU instancing；生长/收割/进度条 |
| `BarCont` | `barCont` | 收割进度条容器，管理 RadialBar 实例池 |
| `RadialBar` | `radialBar` | 单个扇形进度条 UI（遮罩高度驱动） |
| `PlotField` | `plotField` | 地块：持久化种植状态、触发区检测、spawn/destroy |
| `PlantScreen` | `plantScreen` | 种植 UI（竖/横屏各一套），滚动种子列表 |
| `PlantSeedEntry` | `plantSeedEntry` | 种子列表单项，点击触发种植 |
| `ShopScreen` | `shopScreen` | 种子购买界面，价格动态覆写，金钱是否充足着色 |
| `BuySeedEntry` | `buySeedEntry` | 商店列表单项，点击扣钱 +库存 |
| `BuySeedArea` | `buySeedArea` | 商店触发区（靠近显示） |
| `GrowScreen` | `growScreen` | 生长进度 UI；激励广告跳过生长 |
| `UpgradeScreen` | `upgradeScreen` | 升级界面，三种升级 + 四皮肤 + 重置进度 |
| `UpgradeArea` | `upgradeArea` | 升级区触发（靠近显示） |
| `Barn` | `barn` | 谷仓出售区触发，首次出售后 Arrow 指向升级 |

### 7.2 UI / 辅助类

| 类名 | createScript name | 职责 |
|---|---|---|
| `Arrow` | `arrow` | 导航箭头：距离 >22 显示，<20 隐藏，指向 Barn 或升级区 |
| `CompleteMessage` | `completeMessage` | 关卡完成 UI 动画，完成后触发插屏广告 |
| `Fade` | `fade` | 全屏淡入淡出（0.7 s Linear tween） |
| `ChangeCamera` | `changeCamera` | 键盘 E 或按钮切换摄像机跟随点 |
| `FovAspectRatio` | `fovAspectRatio` | 横屏 FOV 90 / 竖屏 FOV 110 |
| `MuteButton` | `muteButton` | 静音按钮，键盘 M；切换音乐图标 |
| `HarvestCircle` | `harvestCircle` | 风力发电塔半径标记（update 为空，仅 collision 半径） |
| `AvixRotate` | `avixRotate` | 通用旋转动画（风车叶片） |
| `AvixSine` | `avixSine` | 通用正弦/三角/锯齿波动画（位置/旋转/缩放） |

### 7.3 工具类（无 createScript，注入 pc 命名空间）

| 类名 | 职责 |
|---|---|
| `TweenManager` / `Tween` | PlayCanvas 社区 tween 库，支持所有 pc 缓动曲线 |
| `ScrollController` / `ScrollVerticalAreaFitter` / `Entry` | 滚动列表（PC 编辑器示例代码，实际用于种子列表） |

## 8. 拖拉机物理参数

来自 `2277227.json` 的 `car` 实体：

| 参数 | 值 | 说明 |
|---|---|---|
| rigidbody type | dynamic | 受物理模拟 |
| linearFactor | [1, 0, 1] | 锁 Y 轴移动（不会飞起） |
| angularFactor | [0, 1, 0] | 只允许 Y 轴旋转 |
| linearDamping | 0.25 | 刹车感 |
| angularDamping | 0.9 | 急转后快速稳定 |
| collision type | compound | 自动由子碰撞体组合 |
| collision offset | [0, 2, 1] | 碰撞盒略向前/上偏移 |
| 初始速度 | 8 m/s | `carMovement.speed` 属性 |
| 转速 | 40 °/s | `turnSpeed` 属性 |
| 加速因子 | 5 | `acceleration` 属性 |

车速受 `UpgradeScreen.speed_level` 影响：`effectiveSpeed = speed × (1 + speed_level/6)`

## 9. 关卡列表（来自 GameManager.levels 数组，共 8 关）

关卡循环：`spawnLevel(n)` 加载 `levels[(n-1) % levels.length]`，8 关满后回到关卡 1。

| 关卡序号 | 资产 ID | 场景内名称（来自 config.json）|
|---|---|---|
| 1 | 239846430 | level_01 |
| 2 | 239846431 | level_02 |
| 3 | 239846432 | level_03 |
| 4 | 239846433 | level_04 |
| 5 | 239846310 | level_05 |
| 6 | 239846320 | level_06 |
| 7 | 239846382 | level_07 |
| 8 | 239846378 | level_08 |

各关卡地块大小和作物种类各异（见 `03-资源与场景.md` §4）。

## 10. 调试快捷键

仅在 `window.location.href` 包含 `launch.playcanvas.com` 时启用：

| 键 | 效果 |
|---|---|
| N | `addMoney(10000)` |
| P | `saveString("money", 0)` + `location.reload()` |
| R | `localStorage.clear()` + `location.reload()` |
| L | `spawnLevel(level + 1)` |
