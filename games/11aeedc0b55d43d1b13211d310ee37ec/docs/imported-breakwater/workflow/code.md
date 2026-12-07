# Breakwater Run｜海上平台代表局

## 交付入口

- 原菜单 `Breakwater Run · 2 v 2 · Sea Platform`。英文界面延续原工程语言。左拖移动、右拖瞄准喷涂，己方墨迹上按住 Refill 加速补墨；暂停可继续，结算可重开或返回菜单。
- `releases/chroma-current-source.zip`：全工程含可编辑模型几何、姿态与关卡源码；`releases/chroma-current-offline.zip`：解压后以本地静态 HTTP 打开 `index.html`，需 WebGL 2，不支持直接 `file://`，无 CDN。只制作代表局，不发布。

## 可重建美术和玩法

- `src/sea-rules.js`：米制 X/Z 左上为原点，12 × 18 的 0.5 m 网格；五段架空甲板、三组掩体、两侧绕行、南蓝北红。边缘和掩体参与移动和喷涂碰撞。2v2 中三位队员按路点寻敌并使用同一动作规则，60 秒按涂地面积结算。
- `src/sea-model.js`：两种原创喷手 Skiff / Kite，四个队色与道具组合。模型朝 +Z、单位米，使用盒、八边柱、二十面体、环；`hip yaw` 在根部、腿髋 y=.53、膝局部 y=-.226；`shoulder yaw` 独立朝瞄准、肩 x=±.299 / y=.962、肘局部 y=-.231、头 y=1.195。用移动距离驱动步态，手臂姿态受开喷影响，头肩保留独立节点；每活动节点烘焙顶点色几何。不依赖骨骼文件。Skiff 单卡匣、Kite 双吊舱；喷口活动节点使用规则共享的局部坐标 (.36,.96,.68/.76)，喷粒和命中从同一世界坐标派生。
- `src/sea-view.js`：固定斜俯正交构图；台面为明亮中性色，支柱压入水下，原生 Shader 绘波纹，静态方盒/柱两批实例，喷粒实例限额 176；版号纹理与地面墨迹为本地 Canvas。墨迹由碰撞附近实际占格构成，程序轮廓压掉方格边；越出射程或被地形挡住后不再扣血，伤害、退场、返回和补墨进入同一状态机。
- `src/sea.html`、`src/sea.css`、`src/sea.js`：独立竖屏 HUD，蓝菱形/红圆形，计时、地块、生命、墨量全部读模拟；V9 `installInput` 处理触控、双指、鼠标与键盘。两张 `docs/original-reference/*.png` 只用于明亮海面、架空台面尺度、队色和墨反馈的对比，不在离线运行包。

## 差异和回滚

原规则、原地图、三队/墨闸、原画面与输入、原测试和 `baseline/`、Vendor 均不动。旧文件只在 `src/index.html` 和 `src/style.css` 加就绪态入口，在 `scripts/import-check.mjs` 追加浏览器用例、`scripts/pack.mjs` 纳入工具和文档。撤回时恢复这四个旧文件、移除 `src/sea*`、`tests/sea.test.mjs`、`tools/` 中本次新增内容及本说明，重新构建；原 V9 菜单与玩法无需迁移。

## 验收材料

`evidence/build.json` 记录构建指纹，`evidence/package.json` 记录 ZIP 字节数、哈希和解包，`evidence/breakwater/report.json` 记录两种视口、事件、截图路径及每张图采样的 Three.js draw calls、三角面数、绘制提交耗时、画布尺寸。耗时是浏览器 CPU 提交样本，不是 GPU 帧率。`evidence/import-browser.json` / `evidence/v9-full.json` 是原模式回归。Chromium/CDP 触控是浏览器实测，不是实体手机；无真机 GPU、热耗、触控延迟或发布平台验收证据。
