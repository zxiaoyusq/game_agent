# H5 接入速查

首次接入时将 `tests/entry.html` 的内容写入根 `index.html`，设置项目标题。保留 `src/entry.mjs` 的模块引用和画布 ID。完整替换 `src/game/main.mjs`，移除初始化示例标记。保持 `tests/h5-base.json` 不变。

- 在 `config/game.mjs` 设置设计宽高和独立存档名。设计坐标左上为原点，精灵按中心定位。按需读取同目录关卡、数值和主题 JSON，已有原始配置可直接适配。
- 有限关卡可从 `./levels.mjs` 导入 `levelAt(levels,index,balance)`。索引自 0 开始，按 `balance.defaults`、`balance.difficulties[本关 difficulty]`、`levels[index]` 的顺序覆盖参数，`rewards` 按币种合并。返回独立的本局副本，不自动发奖。
- 导出 `async function createGame({view, overlay, design, save, restart})`，返回含可选 `input({type,x,y})`、`tick(dt,time)`、`pause(paused)`、`destroy()` 的对象。类型为 down、move、up、cancel，时间单位为秒。重开及销毁时清理自建计时、音频和 VM。
- 从 `../assets/frames.mjs` 导入 `loadFrames(theme, fallback)`。主题和默认表按资源 ID 映射至 `{path,rect:[x,y,w,h]}`，路径相对根入口，整图省略 rect。用 `view.sprite(frame,x,y,w,h)` 创建精灵，修改精灵的 frame、x、y、width、height 或 opacity，移除用 destroy()。
- Canvas 在 tick 之后刷新精灵。自绘可实现 `draw(ctx)` 在精灵之后绘制。Cocos 可用 `view.cc`、`view.scene`、`view.root` 增加真实节点，不替换本地引擎及许可证。
- 可选 `../adapters/defold.mjs` 的 `loadDefold({'rules':'modules/rules.lua'}, 'return require("rules")')` 只载入列出的模块。按原脚本改路径并在 bootstrap 返回由函数组成的 API 表。用 vm.call(name, ...args) 取得普通状态，最后 vm.close()。需自行适配本游戏的 Defold 回调、时间和消息。
- `save.load(fallback, validate)`、`save.write(value)` 负责持久化。可按需导入 `animation/timeline.mjs`、`tutorial/guide.mjs`、`audio/player.mjs`、`ui/controls.mjs`。
- 依据真实操作和可观察结果编写 `tests/smoke.mjs`，格式参考同目录示例。单测写入独立的 `tests/*.test.mjs`。场景取证按验收工具要求导出 scenes，使用测试专属 fixture 注入 seed、storage 和 clock。勿将测试入口放入玩家版本。
