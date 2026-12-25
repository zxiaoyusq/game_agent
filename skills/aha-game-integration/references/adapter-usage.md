# 适配代码使用说明

`assets/aha/` 是基于上传文档编写的参考实现，不是 AHA 官方 SDK。无第三方依赖，可复制到原生 Web 工程；Cocos Web 可按工程模块规则引入，并把暂停函数接到引擎层。Node 测试覆盖调用与回调，不证明当前渠道原生实现与文档完全一致。

## 文件边界

| 文件 | 职责 |
| --- | --- |
| `client.mjs` | 原生 Bridge、语言、版本门槛、代理埋点、时长注册、加载完成、生命周期、Banner、广告协议 |
| `network.mjs` | 连接状态、前台恢复、联网活动资格核验与过期请求隔离 |
| `ads.mjs` | 一次广告请求的状态、两种传输、并发锁、超时、尾部回调、完成证据、冷却 |
| `interstitial.mjs` | 可选的插屏有效时长、展示间隔与结算去重，复用原广告管理器 |
| `pause.mjs` | 多个暂停原因的合并与恢复 |

没有自动加载远端 SDK、猜测账户、伪造广告完成、开启生产埋点或上传存档的逻辑。SDK 方式只调用已由渠道壳初始化好的 `h5sdk.adBreak`。埋点客户端当前仅实现原生代理接口；`athenaSend` 的自定义字段签名在附件中未给出，不做猜测实现。

## 接入分流

按本项目实际入口和授权范围选一条通道。已有统一广告入口的工程复用它的请求、暂停、回执及奖励账本。

| 工程来源 | 接入位置和边界 |
| --- | --- |
| 本项目官方 iframe 模板 | 核对原始 ZIP、来源回执和对应平台、应用 ID。保持父页、初始化参数、依赖、监听、iframe 和 Banner 原样，只改指定游戏子目录，通常为 `game/`。不从其他游戏复制壳或账号。 |
| 自建且可编辑的 iframe | 父页持有唯一 SDK 和请求管理器，子页通过已核实的消息协议通知父页。参见下方自建壳示例。 |
| 原生容器直连 | 确认由本页使用 `bridgeCore` 后采用下方原生示例，不并行加载 iframe SDK。 |
| 普通网页或仅有广告占位 | 继续免费主线，未配置供应商时保持关闭，不模拟正式完播。 |

官方模板以本项目原包契约为准。例如某些模板由子页发送 `next`、`reward`，通过 `MIAD_NEXT`、`MIAD` 的 `_callback` / `_failback` 接收结果。先核实真实消息、回调所在页面、同源可达性和状态含义。核对消息来源 `origin`、窗口 `source`、类型和请求身份。若只提供共享回调，旧请求尚未消歧时不覆盖回调。子页不重写父页函数、不二次初始化 SDK，也不另设 Banner。预加载、开屏和普通关闭不能证明插屏已展示或激励完播。原壳没有足够证据时保留免费路径，记录对应点位待联调，不能靠改壳猜测解决。

## 原生接入骨架

以下需要替换的业务函数必须接到真实工程，不能原样粘贴后就宣称完成：

```javascript
import { createAhaClient } from './platform/aha/client.mjs';
import { createAdManager } from './platform/aha/ads.mjs';
import { createPauseController } from './platform/aha/pause.mjs';

// 通过项目配置注入，测试替身与生产配置分开；配置不全时保持关闭。
const config = {
  analyticsEnabled: false,
  adsEnabled: false,
  appKey: '',
  eventId: null,
  offline: false,
};
const platform = createAhaClient({
  enabled: config.analyticsEnabled || config.adsEnabled,
  appKey: config.appKey,
  eventId: config.eventId,
});
const gate = createPauseController({
  pause: () => pauseGameAndAudio(),
  resume: () => resumeGameAndAudioIfStillActive(),
});
const ads = createAdManager({
  enabled: config.adsEnabled,
  client: platform,
  pause: () => gate.set('ad', true),
  resume: () => gate.set('ad', false),
});

// 在已确认 Bridge 就绪时注册一次；页面卸载时 dispose，避免重入重复监听。
const subscription = platform.onLifecycle((source, paused) => gate.set(source, paused));
document.addEventListener('visibilitychange', () => gate.set('visibility', document.hidden));
gate.set('visibility', document.hidden);

// 首屏资源和操作可用时调用；不是“开始下载资源”时调用。
platform.loadingCompleted({ offline: config.offline });
if (config.analyticsEnabled) platform.track('game_ready', { game_slug: 'your-game' });

let rewardInProgress = false;
async function requestCosmeticReward() {
  if (rewardInProgress) return;
  rewardInProgress = true;
  const requestId = crypto.randomUUID();
  const matchId = currentMatch.id;
  try {
    const result = await ads.showRewarded('cosmetic_unlock');
    // 真正记账仍在业务层：校验场景、使用 requestId 幂等持久化，成功后才显示到账。
    if (result.rewarded && currentMatch.id === matchId) {
      grantAndPersistRewardOnce(requestId);
    }
  } finally { rewardInProgress = false; }
}
```

暂停期间点击、键盘和 AI 都应检查统一的暂停状态。`subscription.dispose()` 仅屏蔽 JS 回调，上传文档未定义原生取消订阅协议。

`createAhaClient` 的 `version` 可作为已确认渠道版本的显式配置，默认从 headers 读取。未知版本返回 `unsupported`；不要为了通过测试而在生产虚报新版本。同步原生返回 `false` 或未知协议静默失败的实际语义仍需真机验证，`called` 不能当作统计到账。

## 宿主语言

在实际拥有 Bridge 的页面复用 `platform`。新建客户端仅接语言时可保持广告与埋点开关关闭，已有客户端保留原有开关。跨域子页面使用已核实的父页通信契约，不能自行读取受限父域。

```javascript
// previous 只传上一次受宿主管理的语言。扩展别名仅在游戏具备对应词典时填写。
const locale = platform.resolveLanguage({ previous, manual, stored, aliases: { fil: 'fil', tl: 'fil' } });
document.documentElement.lang = locale.code;
document.documentElement.dir = locale.dir;
// 复用现有语言切换入口，保留当前游戏实例和玩家存档。
applyGameLocale(locale.code);
```

支持 `en zh es pt fr ur hi ru ar id th tr bn`。宿主头可为对象或 JSON 字符串，`UR_pk` 等地区码归一化为基础语言。宿主明确给出空值或不支持的语言时默认英文。读取失败先沿用 `previous`，独立网页依次用手选、存档和英语。恢复前台时在安全节点重读，语言变化才刷新界面。阿拉伯语和乌尔都语使用 RTL，核对字体、数字、奖励单位、换行和点击区域，保留棋盘与手势的原坐标。

## 联网活动

已有监听时只调用 `networkState`，在原有断网、复网和恢复前台入口里更新状态。没有统一监听时可按下例注册一次。可选的 `readConnection` 由已确认协议转换为同步布尔值，缺少宿主网络接口时省略。设备明确离线优先，已配置的读取器失败时为未知。这里不会发探测请求。

```javascript
import { networkState, watchNetwork, createVerifier } from './platform/aha/network.mjs';

// verifyEligibility 由项目提供，只核验资格，禁止在验证器里自动写入钱包。
const verifier = createVerifier({ verify: verifyEligibility });
function refreshConnection(state) {
  if (state !== 'online') verifier.invalidate();
  updateActivityAvailability(state);
}
refreshConnection(networkState(window));
const stopWatching = watchNetwork(window, refreshConnection);

async function claimGift() {
  // 使用玩家、活动、周期、档位的稳定组合键，避免每次点击生成新的领取身份。
  const key = currentGiftKey();
  const result = await verifier.check(key, networkState(window));
  if (!result.ok || key !== currentGiftKey() || networkState(window) !== 'online') return;
  // 同一校验可以有多个调用方。领取记录和钱包必须在同一业务事务里持久化去重。
  await claimAndPersistOnce(key);
}

function disposeActivity() {
  stopWatching();
  verifier.invalidate();
}
```

同键请求复用在途校验。换账号、换期或活动失效时立即调用 `verifier.invalidate()`。只有 `verify(key, { signal })` 返回布尔真才获得资格，超时、离线、服务缺失及过期结果均不放行。复网按需重查可见活动，不自动领取。在线时长只累计资格有效且可交互的前台游玩时间，广告、后台、暂停与断网期间停表。已取得的有效广告回执按业务恢复规则处理，不能因网络变化重复发放。

## 可选插屏策略

只在项目明确启用插屏并确认有可信展示开始事件时合入。下面替换原生示例里的 `ads` 创建语句，同一实例服务全部点位。自建壳在唯一父页管理器传入相同选项。业务示例中的读档、资格和操作判定函数由游戏提供。

```javascript
import { createInterstitialPolicy } from './platform/aha/interstitial.mjs';

// 配置默认关闭。存储键按游戏和玩家隔离，换用户时结束原会话并重建管理器。
const policy = config.adsEnabled && config.interstitialEnabled
  ? createInterstitialPolicy({ key: JSON.stringify(['aha-interstitial-v1', gameId, playerId]) })
  : null;
const ads = createAdManager({
  enabled: config.adsEnabled,
  client: platform,
  interstitialPolicy: policy,
  pause: () => gate.set('ad', true),
  resume: () => gate.set('ad', false),
});

// 在前后台、加载、暂停、闲置、恢复游玩等状态变化时调用。页面离开前显式停表。
function syncPlaytime() {
  policy?.setPlaying(!document.hidden && !gate.paused && isActiveGameplay() && !isIdle());
}

// 从成功反馈结束的业务事件调用一次，禁止挂到下一关按钮、计时器或界面重绘。
async function onSuccessFeedbackEnded(event) {
  if (!policy) return;
  const id = event.settlementId;
  const success = readSuccessRecord(id);
  const credit = success?.hasReward ? readPostedReward(id) : null;
  return ads.showInterstitial('stage_clear', {
    id,
    successId: success?.id,
    hasReward: success?.hasReward,
    creditedId: credit?.settlementId,
    feedbackDone: event.finished === true,
    // 同步重查同一个自然停顿、前台、首局与新手保护、免广告和更严格的项目限制。
    isCurrent: key => !document.hidden && isResultWindowOpen(key) && mayInterruptNow(key),
  });
}
```

- **有效时长**　首次真正开始游玩的设备本地日记为 D。D 累计 360 秒、D+1 累计 240 秒，D+2 起每天累计 180 秒才可能触发。跳过日期也计入日期差。按单调时钟分段，午夜只保留新日部分。相同玩家同日重进只恢复已保存的时长。用游戏已有的闲置判据，进入后台、加载、长闲置或暂停时及时 `setPlaying(false)`，恢复后重新判定。广告请求会主动停表，恢复由业务调用 `syncPlaytime()`。可复用已有存档时机结清当前区间，无需逐帧写入或另设定时器。
- **一次机会**　`id` 是跨重启不变的非空结算字符串。成功记录同 ID，有奖励还要同 ID 实际到账。无奖励显式传 `hasReward: false`。反馈尚未结束、失败、只打开弹窗、普通继续、到点或回前台均不生成机会。激励和插屏共用同一广告锁，若在该结算主动选激励，调用 `ads.showRewarded(name, id)`。独立激励继续用单参数。放弃窗口时调用 `policy.invalidate(id)`。一旦评估、过期或无填充，同 ID 换点位、重开也不补弹。
- **展示与回执**　请求前持久化占用结算，暂停后交给广告通道前再检查 `isCurrent`。这个同步判定应识别管理器自身的广告暂停，不得将其误认成玩家离场。若通道还要异步等就绪，在最终展示入口再核同一窗口并丢弃迟到结果。原生 `code=1`、SDK `beforeAd` 仅在经核实确实代表展示开始的通道使用。每次请求只采信首次开始，早关仍计入，关闭、完播、无填充与未展示超时不改写时间。不同点位、重开、跨午夜的插屏开始至少相隔 120 秒，项目可以更严。激励与 Banner 不读写该间隔。已提交给宿主的请求无法凭 JS 超时撤销，通道不能保证窗口失效后不展示时关闭该点位。
- **持久化**　可注入提供同步 `getItem`、`setItem` 的项目存储，默认使用 `localStorage`。示例假设每名玩家只有一个写入方，保留已评估的结算 ID。多窗口并写或长期高频结算应复用游戏已有的原子结算账本。无可靠存储、时钟回拨、记录损坏或写入失败时跳过插屏，保留免费继续。插屏模块不发奖，奖励仍由原业务账本去重。

## 自建 SDK 壳方式

以下仅用于可编辑的自建父页。官方模板按上方接入分流处理。

```javascript
const ads = createAdManager({
  enabled: sdkReady && config.adsEnabled,
  transport: 'sdk',
  getSdk: () => window.h5sdk,
  pause: () => tellGameAdPaused(true),
  resume: () => tellGameAdPaused(false),
});
```

父页 `tellGameAdPaused` 和结果回传必须使用已校验的同源/显式跨域协议；子页把广告原因加入自己的暂停集合。通用消息通道未包含在本参考代码内。不要把一个 iframe 对另一个父域的任意访问当成已支持。

默认只认本次 `adBreakDone` 回执中 `breakStatus === 'viewed'`。仅在渠道确认使用独立 `adViewed` 作为完成依据时，给管理器传 `sdkRewardEvent: 'adViewed'`。两种证据互斥。原生 Bridge 路径保持使用本次 code=6 和关闭或结束信号。

样例里 SDK 初始化后直接发送 `athenaSend('game_start')`，再请求 preroll。这个“game_start”属于原样例，不能同时当作业务新对局埋点；SDK 外层加载就绪也不能代替内层游戏 ready。

## 返回值与限制

- 广告返回 `{status, rewarded}`。只有 `rewarded === true` 进入奖励事务；普通插屏永远为 false。
- `disabled/unavailable/unsupported/configuration_required/shielded/shield_unknown/busy/cooldown/error/timeout` 都不是观看成功。
- `done/closed` 表示流程结束或广告关闭，不自动代表奖励成立；业务只看 `rewarded`。
- 启用可选策略后，`playtime/cooldown/duplicate/invalid_settlement/window_lost/policy_unavailable/node_unavailable` 均跳过本次机会。所有非展示结果都保留免费路径。
- 适配器默认请求超时 8 秒、总看门狗 120 秒、关闭尾部等待 300 毫秒。未传 `interstitialPolicy` 的旧接口保留原有单实例 45 秒冷却。启用后按至少 120 秒执行，不能通过较小的 `cooldownMs` 放宽。
- 单个管理器每次请求隔离；换局、换页面、跨刷新及已持久化奖励的去重由业务负责。不要为每次按钮点击新建管理器。
- Banner 仅提供展示与关闭通知；占位尺寸、失败后的布局和关闭状态由游戏负责。
- 生命周期初始状态可能在注册前已变化。真机若不回放当前状态，应在渠道确认后结合 `/session/env` 初始化暂停原因；本参考实现未自动推断。

## 本地验证

```bash
node --test skills/aha-game-integration/tests/*.test.mjs
```

集成到目标游戏后，还要跑工程测试、构建与浏览器验收，实际点击广告入口验证游戏输入、AI、音频、奖励记账和对局去重。接口测试不能替代这些业务验收。
