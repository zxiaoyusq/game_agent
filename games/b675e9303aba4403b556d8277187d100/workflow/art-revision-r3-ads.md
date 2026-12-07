# v171 激励广告入口静态审计

**7 个实际 placement，覆盖生长、车库升级及皮肤；指定橙黄色底板没有可追溯的现用绑定或批准源，改色不送审，保留原按钮。** `__game-scripts.js` 的入口经 `AdsManager.showRewardedBreak` → `window.HarvestAdUi.request` (`harvest-ad-ui.js:136–182`) → `HarvestG4.requestAd("rewarded", placement)`。宿主不可用／离线直接给反馈、不请求；并发门闩拒绝重复。仅同一 manager、owner 仍有效且状态为 `earned` 才进入原奖励回调。

|placement|owner / 请求入口|现用 sprite 绑定及可用前提|
|---|---|---|
|`crop-growth`|`GrowScreen.onAdClick`|当前作物未成熟、同面板仍开；`grow_ad_button` 本体透明（`harvest-plant-grow-skin.js:378–391`），独立 `GrowRewardVideoIcon` 子节点承载亮黄绿胶片图 `ui/plant-grow/v41/grow-video.webp`（491），放在动态标题上方；没有已绑定的独立橙色底板。|
|`upgrade-spread`|`UpgradeScreen.handleUpgrade`|`spread_ad_button`，余额不足才走激励；面板内已看过不重复请求。|
|`upgrade-capacity`|同上|`capacity_ad_button`，同样的可用条件。|
|`upgrade-speed`|同上|`speed_ad_button`，同样的可用条件。|
|`skin-02`|`UpgradeScreen.handleSkinClick`|`skin_02_ad_button`，只有该皮肤未解锁才走激励。|
|`skin-03`|同上|`skin_03_ad_button`，同样的可用条件。|
|`skin-04`|同上|`skin_04_ad_button`，同样的可用条件。|

`harvest-garage-skin.js:144–165,217–250,388` 将三个升级观看按钮绑定到 `ui/garage/v40/upgrade-video.webp`，三枚皮肤观看按钮绑定到 `ui/garage/v40/skin-video.webp`；均为薄荷色胶片＋深青播放符号，按图比等比放置。金币是另一路，默认车/已解锁车型不会发起观看。生长和车库现行三枚新 sprite 都是以整张独立 WebP 建 frame `0`，不是旧 atlas 的热替换。三个原件在审批页可直点。确认原生长为 86×68 WebP、升级 126×90 WebP、皮肤 96×68 WebP；同尺寸 PNG 证据副本不改色，与原件分开列入清单。

|源证据|尺寸 / 图样 / 判定|
|---|---|
|`game/files/assets/239846315/1/atlas.png`|512×512，实际 WebP。`game/config.json` frame 19 `icon_ad` 82×62，PlayCanvas rect `[190,286,82,62]`；从左上裁 `[190,164,82,62]`，亮黄胶片与粉紫播放符号，**不是可独立换色的底板**。|
|同 atlas frame 16 `9patch_yellow`|68×73，rect `[437,200,68,73]`、border `[24,28,25,26]`，sprite `239846313`；从左上裁 `[437,239,68,73]`。确有亮黄底与橙底沿，但**无证据是这 7 个观看按钮的指定原件**，不能凭色泽／名字套用。|
|`game/files/assets/240319401/1/functional-icons-v2.png`|PNG 512×512，原图可见薄荷胶片；局部 `[232,100,82,60]` 仅为取证裁框，不冒充配置 frame ID 或实际 v40/v41 绑定。|
|`game/ui/garage/video.png`、`game/ui/plant-grow/video.png`|同 SHA `bc3a819444be5fb068eef423343f8bcc104b61edc5cc8462ae58472869e4fb3e`，薄荷胶片。与 functional atlas 图样相近，但不宣称同像素或指定底板。|
|交接图 `ui_mock_03_seed-shop-upgrades-skins.png` / `ui_mock_04_plant-grow.png`|车库薄荷色，生长黄绿，分别覆盖有观看入口的面板。图 03 左为普通金币商店，图 04 左为播种；都不是观看按钮。|

**分态证据**：上述交接图为参考画面，不是本次点击实测。车库图 03 有默认车型无播放按钮的样例；生长未成熟态在图 04 右。加载由共享对话框负责，`harvest-ad-ui.js:118–133` 证明 `Loading video…`／`aria-busy=true`／关闭键隐藏；失败时 `Got it` 聚焦并只执行 `dismiss()`，不会重新请求。`game/ui/ad-states/v45/{no-fill,timeout}.webp` 是失败页图标，非观看按钮；不是加载画面。加载、按下、焦点框及按业务拒绝请求的独立实景未取得，本轮不把源证据当截图。后续验收至少补车库已解锁/已看及作物成熟、加载与失败，在无真实请求且无生产写入的隔离宿主或模拟环境实拍，并对照原动画、输入范围、焦点与动态语言。只要指定来源缺口不解，不制作橙黄替代图。

**排除**：普通金币、领取、查账、检查连接、关闭；启动/售卖插屏不在此类；`game/index.js` 中 `showReward()` 为示例并非这条链。未发现实际翻倍、激励补给或失败反馈中的直接重试请求；概念 G/T 也不是已运行入口。

**需补**：监督席/工厂的已批准无文字橙黄原始 PNG/WebP 或源图集明确帧 ID 与 atlas 尺寸、源路径/版本、裁框/九宫格、SHA 与正常/按下/禁用参照；明确播放符号分层方式及对应按钮用途。取得后按原触点、焦点、文案、语言和原逻辑只更换可观看入口，不染普通 CTA。不请求真实广告。
