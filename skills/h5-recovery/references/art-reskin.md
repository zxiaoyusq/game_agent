# 局内换皮

从 `workflow/prototype.md` 和 `game-data/art.json` 追到游戏中实际引用的图集与帧。对照牌面、棋盘、选中高亮、粒子、教学手势、弹窗等层级，记录哪些沿用、哪些替换。确认透明区域、尺寸、锚点及序列帧顺序，避免新图遮盖点击提示或特效。

只改功能时沿用原局内图。要求换皮时在独立主题目录交付新的可加载图片，并给出旧资源 ID 到新文件的对应关系。无需在美术阶段启动占位页。通过 `inspect_assets` 取得真实路径和 SHA-256，至少标记一张会在局内实际绘制的图片。

```json
{"assets":[{"path":"resources/theme/tile.webp","sha256":"用工具返回的真实哈希","usage":"局内棋子，替代原图集 tile 帧","source":"依据本次确认主题制作","role":"gameplay"}]}
```

写入 `workflow/art-manifest.json`，在 `workflow/art.md` 交接引用位置、图集适配和待开发验证的表现。
