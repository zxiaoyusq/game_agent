# Odie 3D + PixiJS 分阶段资源专项

仅当实际运行入口、Odie 场景及模型消费者证明身份时适用。Unity 原作、内容生产工具和网页分发运行时分别记证据。在 Subway Surfers Bali 案例中，网页运行 PixiJS 5.3.10 + Odie；并非 Unity WebGL 删除若干文件就能运行，也不是 Three.js。参见 [Goodboy 官方移植案例](https://www.goodboydigital.com/case-study/subway-surfers)。

- 先列 entry → boot → dependency/business bundle → 场景库/geometry → 资源组 → 活动角色/关卡对象。实际模型格式、版本、解码属性、纹理图集、材质、骨骼、动画、节点及 gameplay 引用按当前消费者契约确定。仅使用有权处理的资产与已公开工具；glTF/GB 互转不是完整游戏迁移，不假定工具能保持所有动画和行为。
- 面向自然首次可玩操作划分启动最小必需集合、可渐进补齐集合与可选内容；活动角色/前方初始跑道先完整，其他角色与远处分段延后，按真实消费检查依赖。加载标记、HTTP 200、主界面出现不足以证明基础模型已进入可玩场景；缺依赖要可见失败/重试，不能虚报 loaded。
- 循环道路按原来回收规则维护对象池、生成与碰撞生命周期，约束 active 数量和高水位；复用几何/材质，避免同步大量初始化或提前解码全库角色。量化顶点/index/纹理前后以真实场景验收模型质量、动作、变体和帧尾；分别衡量 ZIP、解码数组、GPU 上传及实际 RAM。
- 对照源→dist→发布目录→目标 HTTP 的模型字节、后缀、MIME、校验结果以及实际自然可玩。同等压缩方式和相同内容 A/B；若 HTTP 安全上下文与 HTTPS 不同导致 Web Crypto 不可用，使用经验证等价的完整性校验方案，禁止直接跳过校验。
- 核对渲染分辨率、抗锯齿、shader 精度、纹理与混合、共享缓存、首帧/自然滑动/转弯/跳跃/下蹲/碰撞/重开（按该项目实际有的玩法）。不要将桌面浏览器加载时间或运行尺寸外推为真实 AHA 低端机。统一验收见 `modules/hosted-minigame-harvest/references/h5-package-runtime-optimization.md`。
