# 原创派生素材与许可

本轮原创美术由此工程的程序代码生成，未导入照片、第三方美术、生成图片服务素材、贴图包、外部字体或音效。下列本轮原创美术及其渲染/纹理派生文件以 CC0 1.0 Universal 提供（https://creativecommons.org/publicdomain/zero/1.0/；不涵盖原工程或第三方权利）。Three.js 原有运行时保持 MIT，见 `vendor/LICENSE`。

| 来源 | 派生对象 | 用途 |
|---|---|---|
| `src/maritime.js` 的 `pontoonArt` / `roundedModule` / `seaFragment` | 程序化圆角挤压壳体、机柜、浮筒、动态水面 | 教程与红蓝 2v2 共用；装饰不参与规则碰撞 |
| 同文件 `deckMarkings` / `inkPalette` / `inkLip` | 本地 Canvas 防滑点、方向箭头、泊位标记及墨迹边缘 | 使用系统字族，不随包附字体；墨域仍以原规则为准 |
| 同文件 `rigDetails` | 保留原动作关节与喷口的低多边形作业员头盔、背负器、护具、短喷嘴与喷料瓶、蓝菱红圆地环 | 批烘焙进可动节点；红蓝配色与形状一起区分 |
| 同文件 `serviceFixtures` | 检修口开窗、边条灯、潜入涟漪、三段翼片、点亮环 | 从现有世界状态读取，不生成碰撞、不计额外命中 |
| `src/maritime.css` | 操作符号、器件式提示和入口版式 | 纯 CSS，无第三方图标；保留原模式入口和输入 |

`workflow/art-manifest.json` 记录源码哈希；证据图只单独交付，不是游戏素材。上传工程已有的观察图片保留在原工作副本目录，不进入运行 ZIP 或候选源码 ZIP。
