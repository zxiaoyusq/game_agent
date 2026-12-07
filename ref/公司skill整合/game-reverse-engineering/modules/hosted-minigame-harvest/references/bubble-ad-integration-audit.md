# Bubble 项目广告接入：核查与迁移边界

适用：用户明确要求参考 Bubble 项目的广告实现时，先核对目标实际宿主、构建和 SDK；以下是静态源码审查线索，不是 AHA H5 通用契约，也不证明真实广告已展示。各项目的 ID、广告位、密钥、数值和 Java 桥接不能照搬。

本文件只给 Bubble 特有的静态核查线索。**广告反馈、请求身份、attempt/claim 双重幂等、失败终态、加载/播放计时与暂停 owner 的通用方法体系见 `sdk-replacement` 模块的 [ad-fallback-and-reward-lifecycle.md](../../sdk-replacement/references/ad-fallback-and-reward-lifecycle.md)**——本文件下方的「实施检查」是该通用方法在 Bubble 样本上的应用要点，不重复展开通用规则。

## 样本中可核查的路径

- `assets/script/modules/game/GameWin.ts`：进入游戏初始化 Banner，90 秒后、满足项目的内存条件时尝试一次 `h5sdk.showBanner1`，退出时清除计时器。这里是一次定时尝试，不是已证明的循环刷新；`assets/resources/Launch.ts` 的原生 `h5sdk` 包装未定义 `showBanner1`，所以这个调用在该路径可能无效。
- `assets/resources/Launch.ts` 将部分 `h5sdk` 调用转发至 `g_test` 和 `jsb.reflection`；`build/jsb-default/frameworks/runtime-src/proj.android-studio/app/src/ad/AdUtils.java` 和同目录 `HsHelper.java` 是 Android 原生桥，依赖该项目原生构建和 Hisavana，不能视作浏览器中自动可用的 H5 API。原生 Banner 选择 SDK 的 `SIZE_320x50`，底部居中并设 2 dp 底边距；尺寸单位需核对 SDK 文档及实际渲染，不能仅由常量名断言。
- `build-templates/index/index.html` 另有 Web 父页面与 iframe 模板，保留底部 50 px 容器，通过外部 `h5sdk` 处理 preroll、next 和 reward 消息；它不是上述 jsb 原生桥。样本消息未验证 origin/source、无请求关联 ID，游戏侧旧 postMessage 请求有注释掉的路径；不能把模板存在当成实际 H5 接入或真实广告通过证明，也不应原样复制。
- `assets/script/core/manager/AdCenter.ts` 的激励成功分支依据 `adBreakDone.breakStatus === 'viewed'`；原生桥在奖励回调置位，并在关闭时映射 viewed/dismissed。插屏关闭映射与激励不同。此映射是否足以发奖取决于目标平台合同和实测，不能由函数名推断。
- Bubble 的编辑器预览、GM 或无 SDK 路径存在直接模拟成功；样本还在短间隔请求时提前返回，部分路径缺少失败回调。不要将这些测试捷径用于正式奖励，也不要复制样本频控值作为平台规定。

## 实施检查

1. 针对目标宿主确认 Banner 的生命周期、刷新 API、尺寸与安全区域，检查已有父层占位，避免重复预留；刷新时限制并发并关联具体广告对象，关闭或页面销毁后迟到回调不得重新显示旧广告。Banner 请求失败不影响基础对局。
2. 逐项列出真实激励和插屏触发点，确认预加载、暂停/恢复、取消、失败、超时、频控的回调契约；请求被拒也必须以明确结果完成，不能卡死游戏。激励仅凭平台确认的完成事件发奖，按交易身份防重并保存恢复证据；可信完成后收到迟到失败不能撤销已赚奖励。
3. 区分源码阅读、mock、浏览器、目标宿主、真机及真实广告，每层分别留证。实测设备尺寸、Banner 是否遮挡按钮、进入退出、切后台、重复回调及请求竞争；未通过真实 SDK/设备的不得称为正式接入成功。
