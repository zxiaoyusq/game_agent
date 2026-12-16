# Cocos Engine Web 接入要点

初建按 `tests/h5-base.md` 接口实现 `src/game/main.mjs` 的 `createGame`，参考 `tests/entry.html` 接入根入口和 `src/entry.mjs`，移除示例标记。沿用模板固定的 `vendor/cocos/` 引擎、着色器和许可证，保留清单。不要另装引擎或改成远程依赖。

在实际活动场景中组织节点、纹理和输入，复用帧资源，切换场景时清理事件与计时器。以真实局内图片 URL 创建纹理，校验渲染发生在可见 WebGL 画布，玩家输入能够推动规则和画面变化。只引入引擎脚本、绘制空场景或只在外层添加界面均无法证明引擎接入。

该交付使用 Cocos Engine Web。除非确有独立工程和验证证据，不声称具有 Creator 编辑器工程、原生构建或真机结果。
