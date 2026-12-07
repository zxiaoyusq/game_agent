# P0 逐态视觉评审 · AI 自评（不是用户确认）

PNG 都是效果图，非游戏运行截图。下表按图面实际排列可直接独立打开原图。`概念通过` 仅指状态可辨识；只有 [代码准入](art-code-admission.md) 写明者可以实施对应玩家 UI。本阶段未达到逐态多画幅、14 语运行和正式联网视觉验收。生成参数：`openai-image-api / gpt-image-2 / quality=high / PNG`，1536×1024；23、26 为 1024×1536，透明候选原件 1024×1024。源图和输出 SHA 见 [清单](art-manifest.json)。

|图纸（完整 PNG）|状态（位置）|逐态结果|
|---|---|---|
|[01](../public/assets/harvest-art-review/ui_mock_01_weekly.png)、[03](../public/assets/harvest-art-review/ui_mock_03_weekly_settlement.png)|恢复遗留草稿|驳回：常驻 HUD 奖杯、以采收计分、空榜及角色 ID 与新规格冲突，不提取。|
|[11](../public/assets/harvest-art-review/ui_mock_11_weekly_entry.png) → [21](../public/assets/harvest-art-review/ui_mock_21_weekly_entry_r2.png)|左起 W00 / W01 / W12 / W13|W00 隐藏入口概念通过，实装无空行；W01 修进框内后通过布局，不复制多重箭头和错误的销售示例；W12 21 同时打开农事面板不合格，以 26 为准；W13 框内红点概念通过，打开面板不消红点；非线上准入。|
|[26](../public/assets/harvest-art-review/ui_mock_26_weekly_settle_hud.png)|W12 单图|首售后的通知位置及独立查看/关闭可辨，概念通过。示例“1 contribution”只给已确认回执，待同步必须改用待确认话术；关闭不能吞掉驾驶输入。44px 热区、实际短屏另验。|
|[12](../public/assets/harvest-art-review/ui_mock_12_weekly_board.png) → [22](../public/assets/harvest-art-review/ui_mock_22_weekly_board_history_r2.png)|W02 / W03 / W04 / W05|22 左上 W02 增统一分区/剩余期限，14语留框；中上 W03 本人标识和邻近行、个人最佳且无重复，概念通过。不使用虚构昵称；隐藏未确认头像。22 右上 W04 空榜内容正确、但选中 History 是错误控件状态，**不通过**，12 第三列可作空态内容草图。12 第四列 W05 有短横线且无模拟玩家，**需修**：不可用时不能显示样例周期/榜单按钮仿佛已取得快照；未知数据保持未知。|
|[13](../public/assets/harvest-art-review/ui_mock_13_weekly_sync.png)|左起 W06 / W07 / W14 / W15|W06 待同步与无排名同时表达；W07 未把故障当空榜；W14 校验无成功图标；W15 恢复仍待签收。四态概念通过；“Keep last data”不是实装文案，须用「已确认成绩／名次 —」字段；没持久化回执就不显示 “saved”。图中手机框不入 UI。|
|[14](../public/assets/harvest-art-review/ui_mock_14_weekly_history.png) → [22](../public/assets/harvest-art-review/ui_mock_22_weekly_board_history_r2.png)|W08/W09/W16；W10/W11/W17|W08 以 22 左下确认“最终名次 —”，删装饰空条，严禁 14 的结算 60%；W09 22 中下非货币棚徽方向可审，**仍需**可领 CTA 用正确主色、确认徽章权属。W16 14 禁用提交按钮正确、但代币造型和 100% 状态须返修。W10 14 仅回执后打勾、W11 过期禁用语义正确，两个都需去农事代币/百分条，不准入。W17 22 右下补齐真实未确认提示与历史入口，概念通过。无已确认实际奖励；最终确认以服务冻结/账本为准。|
|[15](../public/assets/harvest-art-review/ui_mock_15_online_gift.png)、[27](../public/assets/harvest-art-review/ui_mock_27_online_edge.png)、[29](../public/assets/harvest-art-review/ui_mock_29_safe_entry.png)|G00–09|G00 用 29 左图（仅资格校验）；15 右下“在线即打开”和 27 左上未验却 Claim 明确驳回。G01/02/03 15 上排未开/校验/失败无成功动作，概念通过。G04 可领和 G05 已领视觉区分，但不复用相同成功勾暗示已到账；属于未授权合同的夹具。G06 恢复仅再验资格；G07 断网仅检查连接。G08 27 右上提交中无勾；G09 27 左下查账不盲重发，概念通过。保持原日礼入口及其离线权益。|
|[16](../public/assets/harvest-art-review/ui_mock_16_online_supplies.png)、[27](../public/assets/harvest-art-review/ui_mock_27_online_edge.png)、[29](../public/assets/harvest-art-review/ui_mock_29_safe_entry.png)、[30](../public/assets/harvest-art-review/ui_mock_30_supplies_edge.png)|T00–12|T00 29 右图农事行仅作导航、无待领奖；T01 用 27 右下明确未开，勿额外包装。T02/03 16 上排正在查/服务失败明确，正式未知不画空进度轨。T04/05 3分钟可领/已领与8分钟进行可辨，待合同。T06 恢复冻结，T07 离线冻结/T08 进行文字不同，但 16 两档画成近似填充，需以 `min(confirmedSeconds/tierSeconds,1)` 重画，不能照抄；2:14 不是授权证明。T09 提交中无按钮概念通过；T10 查询不发奖，按钮青绿应与可领青柠区分，需改。T11 两档分别可领/T12 各自已领概念通过，待合同。|
|[19](../public/assets/harvest-art-review/ui_mock_19_local_daily.png)、[31](../public/assets/harvest-art-review/ui_mock_31_local_hud_clear.png)|L-D1/2/3/4；L-D5/7/H2/H5|19 零进度、部分、可领、提交、领取五态可审；保留已有农事图与进度口径。“售卖一车”不是满仓，门槛用原业务配置。19 L-D7 红色主 CTA 与现有规范不一致，仅可保留文字失败语义。19 HUD 坐标拒用；31 左达标/右到账无按钮、不遮圆环货条，准入本地两态。无空闲常驻条。|
|[28](../public/assets/harvest-art-review/ui_mock_28_local_exploration.png)|L-W0 / L-T6 / L-C1 / L-N1|首售锁态方向可读；L-T6 每档各有消耗键、余额为零却可按，拒收，真实是独立单次权益；图鉴样例为局部，锁定不是购买资格，颜色/身份用真实 atlas；档案只给首售/播种两条，缺其余引导状态、徽章独立图和详情，不准入。|
|[17](../public/assets/harvest-art-review/ui_mock_17_responsive.png)、[23](../public/assets/harvest-art-review/ui_mock_23_weekly_rtl_tall.png)、[25](../public/assets/harvest-art-review/ui_mock_25_local_hud_adaptive.png)|横短 RTL / 德语桌面 / 竖屏 RTL / 本地 HUD 多画幅|17 上的关闭左置和中间德语长标题可用来讨论，不是设计像素证明；桌面德语左置关闭勿照抄，17 下未画成长竖。23 独立竖图通过 RTL 信息顺序示意，不声明 390×960 等比例；25 横短和桌面播报盖车、长竖盖货斗，位置拒用。横短优先净空、无净空入原农事反馈，不硬贴坐标。|
|[18](../public/assets/harvest-art-review/ui_mock_18_tipper_keys.png) → [24](../public/assets/harvest-art-review/ui_mock_24_tipper_keys_r2.png)|B00/B01/B02；上后视、下侧视|18 后视横滚错误；24 去除明显横滚、侧视前端抬起，但后视回程货堆及侧视实际铰点没有严谨一致性。仅备选方向，不作为建模规格证明或运行准入。|

## 尚缺的原型态与验证

- 未制成合格单态图：L-E1–3、L-D0/6/8–11、L-W1–6、L-T0–5/7–9、L-P1–2（P0 为既有回归）、L-C0/2–4、L-G0–2、L-A0–4、L-N0/2–4 及 N1 后续引导、L-H0/1/3/4/6–8、L-H5 印章变体、R0–4。L-W0、L-T6、L-C1、L-N1 和 L-D7 虽有方向稿亦未准入。原型的 L-H5、L-H6 中历史「券」字样不代表新币。状态详细含义见 [原型矩阵](prototype-ui-states.md)。
- W/G/T 失败、密排、锁定/可领与干扰场景尚缺画幅、语言变体；还须确认长竖、横短、窄安全区、键盘焦点与触摸按压的实际效果。英文主稿、阿语概念及德语长词压力稿不等于提供 14 语最终画面，德语不是当前支持语言。需要真实动图/游戏截图验证的内容不从静态生图推断。

## 来源与压缩复核

- 11–16、19：手机实景 HUD/农事与认可青绿母版，按需使用默认车、当前作物 atlas、原礼盒或农事币/勾。17、25 增桌面实景约束。18 参考 HUD、默认车和认可甘蔗图。21→11+实景、22→12/14+实景、23→实景+认可框、24→18+原车、26→HUD+认可框、27→15/16+原礼盒、28→农事/认可框/atlas/代币、29→27+农事、30→16+默认车、31→HUD/代币/26。未传 Bali 图或旧错槽位 crops；28 图鉴最终仍必须使用原 atlas，不裁生成作物。
- [W01 WebP](../public/assets/harvest-art-review/detail_w01.webp) 117366 B、[W12 WebP](../public/assets/harvest-art-review/detail_w12.webp) 39596 B、[本地达标 WebP](../public/assets/harvest-art-review/detail_local_ready.webp) 106846 B。全部无损裁切、保留像素、不拉伸，仅可独读审阅；都含文字，不是透明控件。
- [底板源](../public/assets/harvest-art-review/parts_source_local_notice.png) → [候选](../public/assets/harvest-art-review/candidate_notice.webp)：456×136 中 61880 不透明像素、仅 136 透明（等比装配侧边 1px）、无半透明。圆角外有印出的棋盘格，拒绝，不抠底。原 task row 的同像素复核副本实测 3639 全透明、92189 半透明、1324 全不透明；正式只用原件，不带入复核副本。
