# Three.js 运行工程专项

范围：实际 Three.js 新建、获准独立重建、现有工程二开；不是通用 WebGL 检查，也不是给 PlayCanvas 引入第二个渲染器。已有引擎和版本以实际项目为准。[官方 renderer 文档](https://threejs.org/docs/pages/WebGLRenderer.html) 需匹配锁定版本；r163 起 WebGLRenderer 不支持 WebGL1，旧 WebView 不能假定兼容，WebGPU 也不是自动的低端机答案。

## 1. 可维护基线

- 确定原版真实玩法证据、授权可使用的资产和实现、操作/手感/屏幕方向。独立实现先建立核心规则及对照测试，通过自然流程再做美术和完整商业化；不凭静态报告称完全还原。
- 固定核心、addons/loader/decoder 的匹配版本，锁文件、构建命令、许可证及资源来源落盘。运行发布产物不依赖开发工具、npm 安装、在线 CDN 或临时绝对路径。源工程与 play ZIP 分别产出和留哈希。
- 建议逻辑划分：规则与状态、AI/关卡、输入、Three scene/view、HUD/宿主适配、资源管理。仅规则 owner 提交得分、奖励、计时、结算；mesh、动画及 UI 只读取状态或发意图。每局有身份，结果冻结，重开清除上一局待执行命令。根据实际玩法定义准备、引导、运行、暂停、结算、重开的转换和规则关联。
- 建立唯一帧循环及模拟时钟。采用固定模拟步长时取当前游戏的速度与碰撞需求，累计时间与补步有上限；渲染插值不反写规则；掉帧、后台时间不导致无界追帧或突然结算。种子和输入序列可重放的逻辑测试，与自然真实操作分别验证。

## 2. 视口、相机与真实多指

- 从 canvas 的实际 CSS 边界和游戏容器布局求逻辑坐标，不以设计图或 framebuffer 直接当触屏尺寸。射线拾取用当前元素的 getBoundingClientRect 将指针 CSS 坐标归一化至 NDC（x 从左到右 -1→1，y 从上到下 1→-1），先确保相机矩阵更新；不要重复乘 DPR。屏幕 HUD 则按实际 UI owner 坐标。
- resize 统一更新 renderer 的逻辑尺寸、受控 DPR、透视 camera.aspect 或正交 frustum、updateProjectionMatrix 以及 HUD 安全区。横竖屏、地址栏、实际宿主 iframe 尺寸变化后重新取边界，不能只缩放画布 CSS 从而拉伸或错点。
- 多摇杆按 pointerId 建立独立角色和 capture；移动只更新该触点的角色，跨区不抢另一个活跃触点；单指 pointerup、pointercancel、lostpointercapture 仅清对应角色，窗口 blur/隐藏/resize/暂停按策略清全部，恢复不保留幽灵移动。校验触摸兼容 click 不重复触发，DOM overlay 不吞局内操作。
- 必测双指顺序互换、先抬一指另一指继续、移出触区、取消/失焦、暂停及真正恢复；在最小/最大目标视口按实际坐标点触，不能只 dispatch 单指模拟事件。

## 3. GPU 与生命周期

- 每种渲染配置先测基线：draw calls、实际渲染 triangles、几何/纹理对象数（renderer.info，按多 pass 汇总窗口），与 CPU/帧尾、运行 RAM / GPU 资源估算分别记录。对象数不是 GPU 字节数；ZIP 体积也不是解码内存。
- 批量重复网格可共享几何材质或 InstancedMesh；实例色、矩阵或动态 buffer 只在必要时更新，确认 dirty flag 与可见状态。不能把分别控制的轮/门/骨骼硬合并。对材质数、阴影、抗锯齿、实时光、分辨率倍率做 A/B；不要把案例 DPR 上限、面数或 draw-call 数写死。
- 纹理按实际尺寸、格式、mipmap、解码/上传预算，校验色彩空间、alpha 及压缩支持；相同纹理不反复创建。独立资源有明确所有者，销毁专属材质/几何/纹理/target，shared 资源最后一个使用方释放；停止已废弃 rAF、计时与监听。重复切场景检查高水位和回落，不能只测首次。
- 页面隐藏、blur、宿主暂停清输入并暂停有效时钟。WebGL context lost 保存稳定状态、停止运行并给出可理解恢复路径；恢复时重建必需 GPU 资源、重新校验引用和输入，不自动生成奖励。可用版本支持时通过 WebGL 上下文测试接口验证丢失/恢复，不能以注册了监听器作为恢复的证明。

## 4. 最终候选验收

先校验 QA 实际加载 ZIP 的哈希、renderer、WebGL 版本、CSS viewport/canvas/backing buffer、DPR 和真实参数，禁止参数解析失误后用默认桌面条件出移动端通过报告。每次用同入口/状态/硬件比较，至少按项目适用的空闲、连续操作、粒子高峰、首次 UI、重开/切场景、暂停恢复区分样本，记录帧 p50/p95/p99、长帧和错误。物理设备和宿主数据独立；SwiftShader 与 PC 浏览器仅对该环境有证据。

最终 ZIP 独立解包、干净 origin/缓存、目标实际 HTTP 或 HTTPS 环境/子路径启动，检查 ESM MIME、loader/解码器、完整纹理/模型、首个自然操作。HTTPS 通过不证明 HTTP，若必要完整性校验依赖安全上下文，应使用经验证等价的完整性机制，不关闭验证。后续所有游玩关键资源均需本地可达（离线合同适用时）。包体/冷启动/真实设备的统一量测及门禁复用 `modules/hosted-minigame-harvest/references/h5-package-runtime-optimization.md`，不从少数样本宣称全量通过。
