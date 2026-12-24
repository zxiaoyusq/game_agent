# AHA 分阶段执行索引

[固定清单 v1.4](aha-checklist-v1.4.md)是编号、范围与验收的唯一正文。以下只指向操作和证据。旧 32 项只用于找历史材料。原工作台阶段、41 个功能 ID 和各专项用于实施，均不能减少待核编号。引用有冲突时优先采用当前项目明确授权与确认的 v1.4。

## 开工

涉及[游戏工厂 MCP](../../game-factory-mcp/SKILL.md)先查原运行，再按此表核授权和阶段。派工前核已批范围及工程副本，接回后按原编号验文件、真实行为与版本。工厂任务的完成状态不能替代台账证据。

1. 新作、续作和专项修订先核身份、渠道、原版、Git、旧档、在做的改动、暂停与权限。只读时不写项目，缺项列入报告。可写时先备份，在工作台所在项目目录建清单副本、台账与 README 链接，再调用其他技能。完整第一版逐项做适用内容，之后集中收优化意见。专项只做授权范围，余项说明范围限制和后续工作，不能宣布整款验收通过。
2. 选择 `level`（新档直进首关）、`runner` 或 `open`（大厅后开跑或探索）。混合玩法选 `hybrid`，同时给 `--entry direct` 或 `--entry lobby` 并写动线理由。续作加 `--resume`，保留旧进度和回流入口，另用隔离新档验首玩。已有台账直接检查，不重新初始化。旧版记录人工逐号映射，缺证据不继承通过。
3. 在模块根目录运行下列命令。未建立台账前不得把工作台的选型或项目原 README 当全量验收。把 PROJECT 换成当前项目路径。初始化拒绝覆盖，按项目实际填写 `project` 所有字段和各项 `scope`、`ui`、责任人及下一步。已有 README 只追加链接。每次对账把命令输出随构建归档，按反馈更新同一台账。

```text
python -B scripts/aha_checklist.py init PROJECT --kind level
python -B scripts/aha_checklist.py check PROJECT --stage start
```

## 基线与换皮

美术开始前必读[逐屏对照与还原验收](visual-comparison.md)。03、06–09、每批实现和 43–46 始终更新同一份内嵌图片的 HTML，原图、GPT 稿和换皮后实机截图按界面及状态对齐。

| 必读编号 | 执行入口 | 退出检查 |
|---|---|---|
| 01–05 | [版本与原版自然操作](../../hosted-minigame-harvest/references/hosted-game-lifecycle.md) · [技术专项](reskin-specialists.md) | 03 穷举界面及状态并锁定左列原图。原站和 AHA 分证，Git 回退点、关键屏、首触、首局和原包字节可重查。 |
| 06–07 | [市场与方向](intake-and-direction.md) · [逐屏审稿](#逐屏审稿) | 调用 `ai-art-automation` 拆屏与 `azure-image2-generation` 逐屏绘制 A 批，更新中列，记录用户批准的文件与状态。 |
| 08–09 | [代表件、生产、合入](reskin-specialists.md#美术合入与实景验收) | 按批准图拆件、GPT 生产、自动化合入、实机拍右列，代表屏复核后再批量。测 10–17。按已定风格为新增界面分批补 B 稿。未批准部分保持待审，不能用后段稿件阻塞独立工作。 |

## 逐屏审稿

原版实拍 → GPT 效果图 → **用户明确确认该版本** → 对应 UI 原型或实装 → 同状态运行对照。适用所有阶段和纯功能中的 UI。A 批覆盖原有关键屏和状态，B 批按功能分别覆盖新增 UI、异常分支及动作关键帧。批次可一次送审多张，确认应能对应每一张。新增或改设计只重审影响部分。修正实现以符合原稿不重审。禁止以风格、计划、默认选择、文字说明、参考图或实装截图替代确认。

- 每号 `ui` 填界面状态键列表，例如 `["rank/main","rank/offline"]`。确实无 UI 填空列表并写 `no_ui` 依据。先把全部状态列齐，再按键在 `designs` 登记 `batch`（A/B）、`generator`（GPT）、`image`、`version`、`sha256`、`approval`。确认记录含 `version`、`sha256` 和用户原话出处 `source`。同一屏可供多号引用，不能用一张图冒充不同界面。动效另记触发、过程、落点。B 批用 `style_version` 引用同台账中已确认的 A 批风格版本。续作回填原有获批稿和出处，同版本多图用 `style_key` 指定对应的获批状态键，未批准的其他状态不阻塞独立工作。
- 做原型和实装前都运行 `python -B scripts/aha_checklist.py ui PROJECT --item 31`，按实际编号替换。缺稿、缺确认或摘要变化立即停该界面。工具核对文件与记录，人核实内容、用户出处及确认先后。禁止虚构批准。已有授权的计划直接登记执行依据，不再请用户逐项批准。HTML 仅展示评审、计划和进度，不能预做游戏 UI 原型。

## 首玩与续玩

10–37 每批新做或修改 UI 都要按[同一行更新](visual-comparison.md)补稿、确认、实装、复拍。不能用新增功能另开一份进度页。

| 必读编号 | 执行入口 | 退出检查 |
|---|---|---|
| 10–11 | [玩法与首玩](../../hosted-minigame-harvest/references/aha-feature-planning.md) | 同版本新档记录入口、计时起点、首触、玩家亲手触发核心反馈的时间与首胜保底到账。无传统胜负时用明确的首个阶段成果，说明对应关系。 |
| 12–14 | [反馈与动效](../../ui-feature-pipeline/references/h5-ui-feature.md) · [手势与停滞](player-guidance.md) | 录像连到成绩或库存变化，核未成功、忙碌、中断和恢复。 |
| 15–17 | [结算与下一目标](../../hosted-minigame-harvest/references/aha-feature-integration.md#结算续玩与下一目标) | 同档首胜后继续到第二局首个有效操作，另走失败免费重试、道具试用及旧档。开放玩法查下一次真实循环。 |

连续证据用同一 `journey`，不足 60 秒但未实际发奖或未操作第二局仍未验完。跨轮录屏可用同一文件配时间点。不要照搬麻将牌数、阈值与活动参数。

## 运营与地区

B 批对应状态确认后再接 UI。以下三组各逐号检查，同一个入口可复用证据但各项分别作结论。

| 必读编号 | 执行入口 | 退出检查 |
|---|---|---|
| 18–24 | [活动映射](../../hosted-minigame-harvest/references/aha-activity-reference-and-delivery.md) | 每号都核实际参与、达标、领取、使用、回主线。日局、图鉴、周挑战只能证明相应功能。 |
| 25–29 | [原生进度与到账](../../hosted-minigame-harvest/references/aha-feature-integration.md) | 完整包一次下载，离线不升级运行。核本地日历、跨年回归、时区回拨、补玩防刷、账本与重进。 |
| 30–31 | [模板语种](../../hosted-minigame-harvest/references/aha-platform-language.md) · [多国家榜](../../hosted-minigame-harvest/references/aha-leaderboard-design-and-qa.md) | 按项目模板核语种和国家。单独实测离线筛选、分页、本人真实成绩、模拟对手标识及周结算，禁止暗示实时真人。 |
| 32–33 | [设备、业务和广告状态](../../hosted-minigame-harvest/references/aha-feature-integration.md#统一联网状态与离线降级) | 仅额外联网福利按设备在线判资格，断网不锁主线和活动。重连核进度、重复领和换日。 |

## 官方接入与广告

- **34**　**硬命令**　优化广告加载、游戏性能和策略均严禁触碰官方接入参数。必读[官方广告模板接入](../../sdk-replacement/references/aha-sdk-template.md)。以本项目平台原 ZIP 为准，根 index.html 不改，子页按示例通信。候选与最终包各做一次比对，35–37 不得跳过。依授权使用游戏发布 MCP 和[生命周期](../../hosted-minigame-harvest/references/hosted-game-lifecycle.md)。`aha-game-release` 仅在此及获准部署时协助。执行 `python -B scripts/aha_checklist.py ads PROJECT`，核 AHA 号与 Git ID、简介、仓库版本、官方模板、应用标识、实际通信和初始化证据。未过只准做不依赖接入的准备。
- **35–37** 通过 34 后按[广告策略](../../sdk-replacement/references/aha-commercialization-policy.md)与[逐点回执](../../sdk-replacement/references/ad-fallback-and-reward-lifecycle.md)验。首段保护和免费路线保留。儿童或年龄未知流量未核规则不能开真实商业广告。接入检查不能替代发布授权。
- **37、45 实包复核**　[四环境](../../sdk-replacement/references/aha-sdk-template.md#四种环境分别取证)须绑定最终 ZIP。不得仅凭测试站有广告、参数正确或宿主模拟就宣布通过。
- **36、37 专项必读**　全项目先按[分日计时与成功结算门槛](../../sdk-replacement/references/aha-commercialization-policy.md#aha-插屏统一门槛)核全部点位，再逐组留[边界验收](../../sdk-replacement/references/aha-commercialization-policy.md#插屏边界验收)证据。Merge Town 另核[第二建筑专项](../../sdk-replacement/references/aha-commercialization-policy.md#merge-town-专项)。旧台账原地补记录，不重新建档。

## 性能与交付

| 必读编号 | 执行入口 | 退出检查 |
|---|---|---|
| 38–39 | [优化禁令](../../sdk-replacement/references/aha-sdk-template.md#优化禁令) · [整包预算](reskin-specialists.md#整包与平台规范) · [低端机](../../hosted-minigame-harvest/references/h5-package-runtime-optimization.md) | 核原版增幅、平台和团队上限。按 [39 同条件性能](regression-evidence.md#39-同条件性能)实测首触、弱网、断网、画质与低端机。 |
| 40–42 | 按本项目模板联动 `aha-store-materials` | 原版与新槽逐一对照，含两档录屏 GIF。真实上传及回读按授权分别记。 |
| 43–46 | [工作台](html-workbench.md) · [原地址对版](../../hosted-minigame-harvest/references/hosted-game-lifecycle.md#原测试链接覆盖与站点验收) | 先核 [43 行为回归](regression-evidence.md#43-功能与视觉)，用 [visual 逐屏复核](visual-comparison.md)检查覆盖、当前构建和七项还原记录，差异返工后重拍。同一 HTML 归档连续录像、全量 QA、回退与逐号状态。部署后原链接实际版本不同步则未正确覆盖。 |
| 47 | [数据口径](../../hosted-minigame-harvest/references/aha-cross-genre-benchmark.md) | 真实报表到位后复盘。未发布或未取数登记阻塞，不能把交接或模拟值算业务提升。 |

## 逐号核对

```text
python -B scripts/aha_checklist.py check PROJECT --stage 10-17
python -B scripts/aha_checklist.py check PROJECT --stage final
```

- 开工用 `start`，各阶段结束用 `01-05 / 06-09 / 10-17 / 18-29 / 30-33 / 34-37 / 38-42 / 43-47`，交付前用 `final`。始终检查 47 个唯一编号及正文版本。台账与工作台同目录，重新渲染后看逐号结果。使用项目内相对证据路径，保留原始文件。
- `status` 分待做、开发中、原型、已开发、浏览器已验、本地已验、宿主已验、真机已验、阻塞、不适用。写明 `build`、`evidence` 中各层独立的文件列表、`result` 实测及缺口。按实际需要列 `required` 验收层。缺授权或证据记 `blocker / owner / next`。不适用写 `reason`，不得因未做而豁免。部分已验保留证据。每次按编号、状态、设备、来源和构建人工核读。
- `journey` 填同一构建、连续录像路径与各毫秒时间点。第 34 项填 `sdk`，38 填 `package` 的原包、交付 ZIP 路径和适用上限字节。证据列表示例 `"required":["浏览器已验"], "evidence":{"浏览器已验":["qa/run.md"]}`。脚本只核材料和硬条件，不能判定证据内容或实际业务通过。阶段未闭合只推进无依赖的部分。交接可以报告阻塞，不能把阻塞算完成。核完项目反馈，将项目偏好留在项目，将通用缺项版本化回填。
