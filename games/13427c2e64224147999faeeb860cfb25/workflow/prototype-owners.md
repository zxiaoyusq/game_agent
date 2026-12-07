# 原功能、UI及GLB owner保护清单

证据来源：game/__game-scripts.js 原代码、game/__settings__.js、真实QA截图；这是静态owner映射，不代替未完成动态验收。所有原文件保护不改。

|业务|实际owner|保护契约|
|---|---|---|
|经济/主档/作物配置|GameManager|money、level、seed_inventory；原localStorage键格式、浮点余额及HUD取整|
|生长/自然收割|Harvest、PlotField|成熟grow_progress>=1才收割；割台矩形、位置、实例化矩阵、进度阈值保存|
|播种UI|PlantScreen、PlantSeedEntry|田地triggerenter自然show；第0种无限种子，其余扣原种子库存；横竖两个面板|
|成长UI|GrowScreen|显示实际成长百分比；广告加速仅成功回执触发，QA返回false|
|购买种子UI|ShopScreen、BuySeedEntry、BuySeedArea|真实金币扣款与库存增加；原11种价格与duration|
|驾驶/轮组|CarMovement、Controls|WASD/方向键、原触屏上下左右；Ammo刚体力与扭矩；wheel_left/right轴向和原轮转动画|
|镜头/UI|CameraMovement、ChangeCamera、FovAspectRatio|E/按钮切两个target_position，原lookAt与FOV适配|
|装载/货堆|Trunk|11槽计数和计价；容量2000+1000*(capacity_level-1)；满仓抬割台；pile局部锚点z=-1.75，y从2.05到3.75|
|卸货|Barn、Trunk.removeCargo|粮仓triggerenter/leave；自然inside时卸货；原每槽价格0.0025*2^i；金币写档|
|割台/碰撞|Cutter|原局部X轴0到-60度tween；segment横向拼接及side_left/right；碰撞halfExtents由原amount计算|
|升级UI|UpgradeArea、UpgradeScreen|区域触发；spread/capacity/speed_level原键；价格5*当前等级；金币充足真实支付，否则走原奖励广告|
|广告/暂停|AdsManager、PokiSDK、外层h5sdk|原暂停/恢复owner保留；QA仅替换响应中的SDK，不给成功奖励|
|声音/静音|SoundManager、MuteButton|M与原按钮、音频循环、音量/音调和注册器回馈保留|
|关卡候选|GameManager、CompleteMessage、Fade|8模板数组存在；advanceLevel自然非debug可达性未完成核验；不可用debug L当自然推进|

## GLB与共享资源
实际模型game/files/assets/239846439/1/harvest_models_fbx.glb：1617032 B，SHA256 5ebec9d803292bafa06d73aee6085dffde2acb2dc7e88d9b90a3bb7ed2e50213。浏览器独立解析39节点/38网格/38图元/39759顶点/25210三角。
轮组、4种车身skin、左右割台与segment、车身碰撞、货堆锚点、作物mesh[0]和material/instancing归上述owner保护。精确节点名称到场景GUID映射、UV、纹理和共享母版依赖尚未逐一验证，NEEDS_CONTEXT；不得按截图猜节点覆盖。
图集atlas.png、字体LilitaOne-Regular.png、dirt.jpg、skybox.png及6项MP3保留。完整文件尺寸/哈希见prototype-file-hashes.csv。Ammo WASM胶水与WASM二进制在原包存在；settings声明fallback ammo.js但原包无该文件，不擅自补或称已验证fallback。

## 主管补测证据范围
用户补充称主管Edge原包内层自然收割648→粮仓344/金币0.7825→卸至0/金币1.62→刷新1.62；自然打开升级面板三项价5/lvl1，未购买。脚本、JSON、5张截图未上传本工作区，仅上游陈述，不能列为本地可读取实物或工厂PASS。
