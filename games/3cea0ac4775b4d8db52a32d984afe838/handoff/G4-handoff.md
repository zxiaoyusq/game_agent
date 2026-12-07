# Harvest Simulator 93047 · G4 首轮本地接入

## 接入与回滚

1. 将 `harvest-g4.js` 放到候选包的 `game/harvest-g4.js`。
2. 在 `game/index.html` 的 `</head>` 前加入一行。

```html
<script src="harvest-g4.js" defer></script>
```

内层入口直接加载，正常外层入口通过原有 iframe 加载同一内层。脚本在原加载画面消失且 PlayCanvas 的游戏和输入实例就绪后才显示每日礼物入口。取下脚本标签即撤销界面和桥接。历史礼物账本独立保留。

## 本地默认配置

| 项目 | 处理 |
| --- | --- |
| 每日礼物与连续天数 | 每个设备本地自然日可领取 1 枚礼物印章，可在脚本标签添加 `data-daily-reward="1"` 显式设置。首次领取或中断后领取时连续天数为 1。设备日期回拨到最后一次领取之前时暂停领取。本地值随设备日期变化。 |
| 落盘 | `harvest-93047-g4-v1` IndexedDB 的 `daily-gift/progress` 区同一个读写事务保存印章总数、连续天数和上次领取日。浏览器拒绝存储时显示原因并停用领取。印章属于礼物记录，当前无兑换用途。 |
| 独立 H5 语言 | 先用独立手选偏好 `harvest-93047-g4-v1:language`，缺省英语。支持英语、法语和乌尔都语，乌尔都语面板使用 RTL。原游戏画布内的文字有待后续本地化。 |
| 宿主管理语言 | 经确认的宿主适配层可调用 `HarvestG4.setHostLocale(value)`，支持大小写、`-` 和 `_` 地区变体。受控模式以宿主值为准，空值或未支持语言回退英语，禁用独立手选。上游读取暂时异常时保留已用值，恢复独立模式调用 `useStandaloneLocale()`。现有代码没有读取或猜测任何 AHA 私有接口。 |
| 广告 | 无默认适配器。离线、游戏未就绪、后台、无适配以及不支持返回相应状态。覆盖并发请求、取消、展示前 8 秒等待和展示后 120 秒等待。默认配置没有新增广告入口或发奖。 |

## 本地广告适配契约

适配器须实现 `supports(kind) => boolean` 与 `request({ kind, placement, attemptId, signal, onShown, onResult })`。成功要求先报告 `onShown()`，再提交 `onResult({status, receipt})`。激励和插屏分别使用 `earned` 与 `shown`。其他支持状态为 `cancelled`、`no-fill`、`unavailable` 和 `error`。脚本验证请求状态和回执格式。回执的来源验证由真实供应商适配层承担。`configureAds(null)` 取消在途请求并关闭适配。接入真实奖励前还须独立做业务领取账本和可信回执验收。

## 本机验证

测试脚本对现有候选使用本机 HTTP 临时注入相同的单行标签。运行时只读共享候选文件。复用已有 SDK 隔离夹具、拦截外部 HTTP 和 WebSocket、独立浏览器存档。

```powershell
node work/harvest-g4/browser-check.cjs `
  'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright' `
  work/harvest-cane-candidate
```

浏览器截图与机器可读结果写到 `browser-evidence/`。真实 AHA 语言契约、上报、供应商广告回执、插屏策略、横幅分档和低端真机验收仍待完成。

Edge 158.0.4370.45 的隔离测试通过，页面错误 0。实际 PlayCanvas 两种 QA 入口均显示 G4 控件。断网时可领礼物，原生余额、货量和割台升级档未变。跨页刷新保留印章和语言。同源并发领取只增加一次印章，覆盖日期回拨、隔日未领和连续到账。乌尔都语画面使用 RTL。广告夹具覆盖无适配、未填充、重复、取消、超时、迟到和缺回执。礼物面板打开时驾驶键未移动载具，关闭后正常键盘输入移动约 3.37 个世界单位。

已测试脚本 17,062 B，SHA-256 `9CEEF006762E4B28F586FF97CDC63C3D5FF127B8C6674514E5EDBF3A2A9C34C2`。
