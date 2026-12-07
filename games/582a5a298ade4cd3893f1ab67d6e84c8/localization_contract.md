# R3｜原包多语言契约

本轮分析，不制作新英文或中文界面，不修复原语言文件。原包缺省config.language=en；宿主html lang=en不等于所有Pixi文案完成本地化。

## 来源与owner

原包 `assets/data/lang-{ar,en,es,fil,fr,hi,id,ph,pt-br,sw,ur}.json`，真实提取到`reference-inputs/r3/`；哈希/尺寸/键审计见`evidence/r3/localization-all.json`。每键原值、JSON Pointer、哈希、reader/writer见配置表localization行。

D I18n约char503539（`translation.txt`）：初始dictionaries={en:{}}、language=en；appendDictionary逐key setEntry并onUpdate；changeLanguage未注册语言throw；getEntry缺语言/键throw，**未见自动en回退**；format `{{param}}`缺参数throw，不自动置空。entry默认为type=text、text=""、fontName=""、scale=1、offsetX/offsetY=0；字符串转entry对象，字段做类型转换。

D I18nPlugin约14868xx（`language-plugin.txt`）：fileNameFormat="lang-*.json"，resource onLoadComplete refresh扫描cache按regex提取language并appendDictionary。S config约456842（`locale-config.txt`）：language=en，window.GAME_CONFIG后URL覆盖；各load模式在data/ui就绪后设置I18n.language=config.language，progressive-discrete约414064。未证明URL解码、区域码标准化或浏览器系统语言自动优先级。没有原包默认zh切换证据。

## 全量静态审计（11份）

| 语言文件 | 键数 | 相对en缺/多 | 占位符差异键数 |
|---|---:|---:|---:|
| ar | 260 | 0/0 | 0 |
| en | 260 | 0/0 | 0 |
| es | 260 | 0/0 | 3 |
| fil | 260 | 0/0 | 0 |
| fr | 260 | 0/0 | 3 |
| hi | 260 | 0/0 | 0 |
| id | 260 | 0/0 | 0 |
| ph | 260 | 0/0 | 3 |
| pt-br | 260 | 0/0 | 0 |
| sw | 260 | 0/0 | 34 |
| ur | 260 | 0/0 | 1 |

这是键/占位符静态审计，不是完整翻译语义、字体、RTL或浏览器排版验收。en SHA256 `1c5c459ae3d2c541a8d096622887550e0da07bac676545ba2870f0c8f875a6d4`。

**es/fr/ph逐字节相同**，SHA256 `28d958284d4475c7bdf9ebebfc95b5601a57c1ff7cd3a3fb1e41257b67d7bdaf`；例如`/save_me`="Sauve-moi!"、`/tricky`="Difficile"，不保证es/ph语种语义正确。

44条差异完整保存在`localization-mismatches.json`，含语言/JSON路径/en/raw：
- en `/cost`="{{value}}"，es/fr/ph="{{valeur}}"。
- en `/hoverboard_help2`="{{command}} to activate when running."，es/fr/ph使用`{{commande}}`。
- en `/keyboard-key`="Key {{key}}"，es/fr/ph使用`{{clé}}`，sw使用`{{ufunguo}}`。
- en `/mission-pickup-coins`="Collect {{amount}} Coins"，sw="Kusanya Sarafu {{kiasi}}"。

占位符改名与format缺参throw机制冲突是STATIC风险，**未自然触发运行错误**；实际调用方若传相应别名会不同，不能只靠字典断言每个界面必崩。`mission.txt:7`实际传amount给任务translate，有具体消费者支撑sw任务风险。

## 可编辑边界

仅后续授权编辑：保留所有key与原占位符名；动态参数不是应翻译文字。保持entry字段类型，scale正有限、offset有限；不以统一fontName覆盖全部脚本字体而忽略字形。改language须确保资源已注册，新增语言要补字典/加载/字体/RTL及截断验收，不能假定en fallback。角色id、shop currency/type、图片/纹理上的文字与资源引用另审；字典中`shop`键不存在，不等于商店没有文字。

PrizeScreen `prize-screen-owner.txt:20–23`奖品名称从类型映射并手工复数加s，hint用translate；不能声称所有字符串都来自lang JSON。

## 复核与动态验收

静态：执行R3验证器核对11源哈希、260键、键集合、占位符差异及表中原值。动态T-LOCALE：隔离浏览器先缺省en且浏览器zh-CN；逐个配置已注册语言，打开任务/成本/键提示/滑板帮助/奖项/Save Me/PrizeScreen；保存控制台与截图；测试缺键/缺参/未知语言throw，不把不存在的fallback当预期。检查RTL、数字、长句、字体字形与图片文字。上述动态步骤本轮**未执行，BLOCKED**；无自动修复或运行成功承诺。
