# 恢复工程通用 H5 基线 1.0.1

工作流在新恢复任务首次开发阶段调用 `h5_base.install_base`，把 common 文件和所选渲染器装入独立工作目录。平台保留导入时的原包清单，在工程 `tests/h5-base.json` 记录模板各文件哈希并在本轮开发记录保存该清单摘要。历史工程和已有返修不重新安装。更新模板时同步调整 `h5_base.VERSION`，避免以新文件重写旧工作区。

## 选择与接入

显式目标引擎优先。轻量配对、排序和可直接调用恢复 Lua 的项目默认使用 Canvas。明确需要 Cocos 或涉及多场景、复杂动画、物理碰撞等需求时采用 Cocos Engine Web。引擎只包含已验证的 2D、图形、UI、补间和音频等模块，复杂物理、骨骼系统或其他插件仍需根据项目实际适配。这里的 Cocos 交付是独立的 Web 工程，没有 Creator 编辑器工程或原生打包能力。

游戏作者可查看 [接入速查](common/tests/h5-base.md)。模板保留原始入口，只有作者接入实际玩法后才允许提交。静态构建使用平台的 `import:build`，工程中的 tests 文件不进入网页包。

1.0.1 增加可选的关卡配置读取函数 [levelAt](common/src/game/levels.mjs)。有限关卡可按默认值、难度档和单关覆盖顺序合并参数和奖励，读取后独立保存本局状态。使用原生 Lua 表、动态生成关卡或无尽模式的项目可直接保留原有逻辑。

## Cocos 缓存

平台校验并复制 Cocos 3.8.8 的 cc.js、2D 效果描述 effects.json 及 MIT 许可证。可用 `H5_COCOS_WEB_DIR` 指定包含 engine 和 assets 的可信 public 目录。默认先查 `$XDG_CACHE_HOME/cocos/web-3.8.8`，缓存不存在才读取仓库 Ball Sort 已生成且摘要匹配的三项引擎文件。没有运行库时由部署人员在仓库根目录执行下列命令。首次准备需要 npm 依赖和 Cocos 源码归档。

```sh
conda activate base
bash scripts/game-import/h5-base/prepare-cocos.sh
```

## 独立验证

默认测试覆盖模板冲突、回执、存档、坐标、粒子、引导和时钟。安装本地 Fengari 时还会执行隔离 Lua VM 测试。启用 Chromium 验证需要本地 Defold 恢复工具的 Fengari、bubblewrap、Playwright 1.63.0 和对应浏览器，可用 `H5_BASE_PLAYWRIGHT_MODULES` 指定含 playwright 和 playwright-core 的 node_modules。

```sh
conda activate base
cd backend
H5_BASE_BROWSER_TEST=1 python -m unittest tests.test_h5_base -v
```

验证在临时工作区调用开发和独立验收工具，检查 Lua 规则、桌面及模拟手机拖拽、图集像素、教学取证、过关、刷新和存档恢复。Cocos 还要求活动场景和实际 WebGL 纹理采样。最后校验报告、源码 ZIP 和运行 ZIP。这些结果仅证明基线能力，具体游戏仍需自己的运行证据。
