# PixiJS 2D 渲染与 Planck 物理专项

PixiJS [版本文档](https://pixijs.com/versions) 和 [Planck.js 官方站](https://piqnt.com/) 以实际版本匹配，不通过升级引擎规避当前问题。

## 显示与输入

- 先核对 Container/stage 层级、Sprite/Texture/BaseTexture（或实际版本等价对象）、图集帧 frame/orig/trim/rotate、anchor/pivot、mask/hitArea、交互模式、全局/局部变换与屏幕分辨率。换图后原边界/视觉中心/热区是否一致需实景证明，别只校验 PNG 尺寸。真实 Sprite、物理体和按钮 owner 分列。
- 确定当前版本 ticker 的 delta 单位及唯一实际更新循环；规则不从 UI 动画回调或 FPS 隐式更新。回收舞台/资源只释放当前 owner 独占对象，保护共享图集。核对 loader、缓存、首次上传与 UI 首帧；运用实测选择批处理、共享纹理、减滤镜/重绘或降低分辨率，不能用删细节代替预算。
- 鼠标、Touch/Pointer 与版本事件系统分别用真实事件验证，同一次触摸不要重复 click。弹窗 mask、层级、活动/暂停与释放/取消链须覆盖。新增 UI 按 H5 UI 专项，不能仅通过 CSS overlay 代替实际引擎交互。

## 若为 Planck 或其他 Box2D 族物理

1. 先记录 World、step 单位、固定时间步、累计器/补步上限、速度与位置迭代、wake/sleep、body/fixture/sensor、collision/filter、世界单位到像素映射及实际计分/回合 owner；原版手感取自然输入及轨迹，不照搬示例常量。
2. 规则提交只通过当前有效对局/回合/出杆身份和真正物理接口。碰撞回调只整理事件，在引擎允许的稳定动作边界处理改变 world 的操作；按事件身份幂等结算，不能在锁定 world 时任意增删 body。显示坐标由物理同步，动画不代替入袋、犯规或碰撞规则。
3. 施力或冲量调用前写提交中，成功返回记已提交；异常后可能已产生部分副作用，不能因零速度、没位移或 sleep 就补发。提交结果未知时按实际版本验证可恢复性；无法确认则隔离本局并给出恢复选择，不假造进球、奖励与换手。此为防重复设计门禁，具体恢复策略须由实际接口和用户目标确定。
4. AI 想定动作、提交、观察运动、真实判定、换手分开，检查每个迟到定时器的 session/turn/shot 身份。实际暂停/后台不累计运行时间，不在恢复时重新出杆；监督器不能依附于出杆成功后才安装的回调。事件循环完全阻塞时同线程 watchdog 不能保证立即执行。
5. 测量不同合法力量和角度、碰撞、进袋/犯规、球停稳、回合切换、机器人、真实自然结算、重开、暂停/恢复及输入不重叠；给实际接口的异常恢复做隔离测试。模拟提交异常不代表真实引擎中同样发生。遵守用户的具体玩法、规则和商业化范围。

包体/实际设备与宿主分层门禁复用 `modules/hosted-minigame-harvest/references/h5-package-runtime-optimization.md`。
