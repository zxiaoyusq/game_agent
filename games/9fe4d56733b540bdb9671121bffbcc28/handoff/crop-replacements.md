# 原版作物重合排查和新映射

原始审计文档确认原版 11 槽为 Wheat、Beet、Cauliflower、Corn、Daisy、Eggplant、Lavander、Lettuce、Pumpkin、Soy、Sunflower。用户另明确点名水稻必须替换。v169 的槽位从 game/2277227.json 的 gameManager.crops 实际读取。统一保留槽位序号和经济，替换以下物种、模型、收获物和全部图标文案。

| 槽位 | v169 | 新物种 | 地区与辨识点 |
| --- | --- | --- | --- |
| 1 | Rice | 高粱 Sorghum | 尼日利亚及印度等地种植。用赭红颗粒穗与长叶，区分甘蔗、旧稻穗和小麦。 |
| 4 | Maize（Corn） | 豇豆 Cowpea | 尼日利亚与西非常见，印度也有种植。短株、明显的长豆荚和收获籽粒。 |
| 5 | Brinjal（Eggplant） | 生姜 Ginger | 印度、尼日利亚有既有产区。密集窄长叶，车斗里为黄褐色分叉根茎。 |
| 8 | Pumpkin | 秋葵 Okra | 尼日利亚、科特迪瓦及印度熟悉。用直立带棱的绿荚及截面做图标与车斗辨识。 |
| 10 | Sunflower | 木薯 Cassava | 尼日利亚、科特迪瓦熟悉，菲律宾也有使用。田里用掌状叶，货斗与图标用棕皮、白断面长块根。 |

区域资料 [FAO 高粱](https://www.fao.org/4/W1808E/w1808e02.htm) · [IITA 豇豆](https://iita.org/cowpea/) · [FAO 生姜](https://www.fao.org/fileadmin/user_upload/inpho/docs/Post_Harvest_Compendium_-_Ginger.pdf) · [WorldVeg 秋葵](https://www.worldveg.org/better-okra-to-farmers-today-and-a-tougher-crop-for-tomorrow/) · [印度 ICAR 秋葵及豇豆](https://icar.gov.in/en/transforming-rural-livelihood-mizo-farmers-through-community-based-adaptation-farm-mechanization) · [FAO 木薯](https://www.fao.org/4/x4007e/X4007E04.htm)。

用最新表逐项复核其余槽。新物种需有可辨识的本地真实语义；本轮不增加槽数，也不修改已有存档字段。