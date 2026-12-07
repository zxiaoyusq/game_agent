# Harvest Simulator · G0原版基线与可开发性门禁

## 当前阶段与裁决

本轮attempt=1仅prototype/G0，**总门禁BLOCKED**，`source_import=null`。静态结构检查PASS，不代表原版导入/恢复/QA成功。未改原游戏源码、美术或数值，未批准视觉/功能实现，不发布试玩，不推进下一阶段。保持PlayCanvas1.77.0；原生Web仅用于证据与离线HTML承载，不创建占位玩法或npm/dist工程。

## 参考、方法与取舍

ref相对路径：`mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip`。

本轮归档工具核验SHA256 `46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a`；30普通文件展开5,259,444B。用户提供MD5/ZIP归档字节未独立测，不以条目压缩之和代替，不声称原ZIP CRC测试。

完整解析149 config资产、252主scene实体、143内嵌template实体；34 pc.createScript注册包含工具，36 loader包含loader/tween，38 config scripts另含Ammo两脚本。库头PlayCanvas1.77.0 f90da0d；不套用其他引擎案例。

实际完整读取全部7个冻结Skill与general/web-common/native-web正文；按需读协议、全局规则、范围、unknowns、宿主生命周期/还原/优化、方向/工作台与采集负面清单。工厂冻结总集10.5.0/H5换皮2.0.0，与用户本机10.7.0/2.1.0分开；用户追加的owner、五步执行、证据分层、双轨与真实选择义务遵守，未伪称新版读取。

设计取舍：用户后续要花田农场全UI/3D换皮+运营/商业化并保持玩法，本轮只定义合同；无效果图/资源生成/视觉批准。原包只是分析参考，不是正式源工程。细节与独立G0清单见docs/G0-原版基线与可开发性门禁.md。

## 玩法设计、核心循环与规则状态

首块预种Wheat→WASD/方向键或触屏驾驶→成熟作物落入割台旋转矩形逐格收割→Trunk按11作物累计货物→满载自动抬割台→箭头回Barn逐批卸货→金币购买种子/三升级→空田播种→生长→再收割。不是排序或消除。

状态及owner：loading/__loading__；driving/CarMovement；empty/growing/mature/PlotField与Harvest；hauling/full/Trunk；selling/Barn；plant/grow/shop/upgrade/reset各Screen；adActive/AdsManager；Complete/Fade；level templates/GameManager。逐项入出边和判断见G0报告第4节。

局部成功：成熟、非重复收格、田块收完、货物售卖写金币、库存购种、升级/解锁提交。局部拒绝：未成熟不收、满仓停割、钱不足不购买、reward=false不加速/解锁、Reset No不清档。未检出统一Game Over或自然最终通关，不能据此断言永无失败。

重要矛盾：8个level模板确实存在，但普通PlotField.onComplete清田后**打开PlantScreen**；advanceLevel唯一静态调用位于debug L键分支（launch.playcanvas.com URL）。八关自然推进NEEDS_CONTEXT，不自行补逻辑、不称八关闭环。存档保存部分经济/田块状态，不把money刷新成功扩成货物/车位/生长全部恢复。

保护：驾驶力/扭矩/碰撞、成熟/旋转矩形收割、11作物库存/生长/单位售卖价、满仓与货物、三升级/四皮肤、8模板、原存档键尤其plot_porgress_N原拼写、真实广告owner及caller布尔奖励。原数值零修改。首版是G0证据交付，不是可玩重建。

## 界面布局与语言

HUD money右上、容量/FULL，触屏方向+油门/刹车，Hud横竖两套；E相机/M静音；田块radialBar；PlantScreen横竖库存列表/infinite；GrowScreen进度与奖励；Shop足钱/不足钱；Upgrade三升级+四皮肤锁定/选中+Reset Yes/No/close；Complete/Fade；外层50px banner。全节点ID、parent、enabled、anchor/pivot/width/height、text/sprite/font与脚本绑定见nodes.csv、script-bindings.json。

游戏默认English，中文浏览器不自动切换；未来Flowerfield Farm工作名未确认。中文只用于报告/审阅HTML（lang=zh-CN），本轮不改原游戏lang或原文案。后续玩家标题、菜单、HUD、教程、奖励/错误/无障碍与素材文字均需英文验收。

## 实际owner与历史纠正

- sdk.js动态注入本地core.js；config仍声明远程Poki，外层仍远程adsdk；断网实际可用性BLOCKED，不沿用必然CDN卡死。
- 广告：AdsManager→PokiSDK/core→parent next/reward→外层h5sdk→MIAD_NEXT/MIAD→Promise→caller。index.js仅未引用示例。
- core URL包含127.0.0时reward直接resolve(true)，本地奖励不证明广告成功；真AHA取消/超时/重复/迟到事件BLOCKED。
- cutting_loop：Harvest成功收格设volume_to→CarMovement插值→SoundManager.setVolume；静态owner闭合，播放未实测。
- Arrow.showToUpgrades、HarvestCircle.update为空，障碍预消除/升级引导不当启用事实。
- Ammo loader不检测SharedArrayBuffer，config enableSharedArrayBuffer=false；撤回默认必须COOP/COEP断言；asm fallback实际ZIP缺失。
- 239846381真实mat_ground，旧mat_dirt更正；38 renderIndex映射不等GLB内部mesh独立验收。
- 起始目录仅environment.json，旧声称CSV/HTML存在不成立；本轮真实补生成。旧报告先备份、标过时与脱敏；未知保留历史不静默删掉。

## UI/模型与美术契约（只定义）

149 assets全ID/file/preload/消费者见assets.csv；场景+模板render/collision/rigidbody/local transforms见model-contracts.json。车辆compound、XZ运动/Y转向、割台segments/镜像侧翼；作物meshes[0]+instancing16浮点矩阵；图集37帧rect/pivot/border、字体PNG+chars、顶点色与地面tiling[200,200]均需保护。

GLB提取被平台拒绝，未落盘；triangles/attributes/原点/变换/骨骼/动画工厂BLOCKED。用户39 nodes/38 meshes等仅用户层。没有AI图片、资源生产、素材授权新声明或美术manifest冒充本阶段产物。batch/instancing不能证明单draw call或低内存达标。

## 导入与后续双轨门禁

正式project_root、source_import、prepare_project_environment ready、原静态export构建/HTTP桥接缺失；未暴露导入工具，不伪造ready，不把研究副本当源工程。

A美术轨：市场/人群→少量HUD/播种升级/3D花田代表概念→用户真实效果图评审→资源合同预算→授权后分批替换/回归。B功能轨：取得真实38目录正文→按农场玩法筛选→逐功能需求/owner/存档/宿主契约→独立计划→授权实现→本地与真AHA QA→确认。未读取目录，不臆造官方38项、不默认实施全部。两轨独立互不授权。

承接用户已选“工厂静态、本机浏览器”，不重复例行确认。八关入口/源工程/市场方向等关键缺口保持NEEDS_CONTEXT或BLOCKED，下一阶段需真实回答，不把工作台下载/默认勾选/localStorage当确认。

## 首版范围与验收条件

本次：基线身份、全静态清单、真实owner、保护/UI模型合同、未知历史、导入/预算/两轨计划、离线中文审阅。没有游戏dist/试玩构建。

G0静态验收：输入SHA与清单/研究副本匹配；JSON全量解析与口径明确；owner和未知证据分层；非空合同；历史纠错；离线HTML内联资源与脚本语法；白名单审阅ZIP逐文件CRC/字节检查。静态PASS不解除运行门禁。

后续游戏验收候选：自然循环、成熟/满仓、购种拒绝、三升级四皮肤、奖励取消/超时/重复、重置/刷新边界、八关真实链；桌面/手机横竖真实点击/截图、中文locale保持英文、无阻断console；完整离线包≤10MB、冷启可操作≤7s、1–2GB RAM真机与原版同场景对标加载/内存/p50/p95帧时间/长帧/draw calls。这些是目标而非已测成绩。

## 本轮真实验证

- node scripts/g0-static-audit.mjs首次exit1：文件型template.data=null触发取证脚本TypeError。仅修optional chaining，原游戏未动。
- 同命令重跑exit0：149/34/36/38/252/143统计、三个研究副本SHA/字节匹配；验证期间source_before=source_after。
- node scripts/g0-owner-probe.mjs exit0：静态定位core真实桥/127.0.0奖励捷径，未执行参考代码。
- node scripts/g0-delivery.mjs本轮首次收口实际exit0：22文件审阅ZIP、HTML内联脚本语法与无外部资源、白名单、逐文件CRC/字节校验PASS。报告补写后再次执行同命令核验最终包；最终尺寸、SHA256与文件清单见docs/evidence/g0-delivery-check.json。静态检查不冒充浏览器点击验收。
- 记录：evidence/g0-validation-record.json，首失败保留，不引用旧attempt当成功。

原型只读阶段、未导入且无package.json，不执行npm run build/npm test/npm run check、不强套npm/dist工程。无浏览器启动、AHA、真机、联网采集或GLB内部解析；本机自然驾驶/售卖/money刷新/菜单只用户陈述，原截图日志未落盘，不冒充工厂实测。

## 产物路径

- docs/G0-原版基线与可开发性门禁.md：独立G0清单、设计/保护/取舍/限制。
- docs/Harvest_Simulator_解析全书.html：中文离线搜索审阅与讨论导出，非效果图、非试玩。
- docs/README.md、_EVIDENCE_INDEX.md、UNKNOWNS.md：当前入口、证据和历史。
- docs/evidence/：g0-archive/static-summary/environment、zip_entries/assets/scripts_index/registrations/methods/nodes/asset_consumers CSV、script-bindings/model-contracts JSON、redaction-log、g0-delivery-check。
- scripts/g0-static-audit.mjs、g0-owner-probe.mjs：只读复核脚本，不执行原代码。
- workflow/history/g0-before/：脱敏旧报告，非当前验收；reference-inputs/g0仅研究排除下载。
- releases/Harvest_Simulator_G0_review.zip：白名单文档证据包，**非源码包/试玩ZIP**。

本阶段收口，不自动推进。需补已知良好本机证据、八关自然入口、正式导入能力；市场效果图与功能目录选择留后续真实评审。
