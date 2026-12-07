# Merge Adventure 换皮工具复跑说明

本工具操作的是 Unity WebGL **发布包的导入副本**，不是 Unity 编辑器项目。`tools/reskin/source.json` 固定了实际核对过的 11 个文件。ZIP 回执和 SHA-256 来自任务输入，工厂未取得 ZIP 本体，未重算其哈希。以下命令在导入工程根目录使用 Node.js 22 或更新版本（不安装 npm 依赖即可运行 CLI 和单测）。

```sh
node tools/reskin/reskin.mjs baseline
node tools/reskin/reskin.mjs make --out candidate-original
node tools/reskin/reskin.mjs verify --out candidate-original
node --test
```

只有显式 `make` 或 `rollback` 写候选目录。两个命令均要求目标不存在、父目录已存在，不能放到原 `game/`、工厂暂存、工具目录或已有游戏候选中。根默认为脚本所在工程根；使用 `--root .` 可显式选择当前目录，或传入相对于当前目录的子目录。所有操作路径相对所选根，不接受绝对路径、盘符、反斜杠、`..` 或符号链接路径。请在操作者独占的本地目录运行，不支持并发编辑输入、移动父目录或共用同一输出目标。指定无候选或 `replacement: null` 时保留原图；明确指定与原图相同的字节，输出也完全一致。暂存目录验完 11 项再重命名为最终路径，失败不提交候选；不会写入 `.game-agent/build`。

## 正式资源到齐后

把请求 JSON、本机基线和素材放在独立的 `skin-input/` 下。请求按稳定 ID 逐项指定，不扫描或猜测文件名。例如（Unity ID 必须换成真实清单里的值）：

```json
{
  "artBaseline": "skin-input/art-baseline.json",
  "items": [
    {"id": "game/logo.png", "replacement": "skin-input/logo.webp"},
    {"id": "example.assets::123", "replacement": "skin-input/sprite.png"}
  ]
}
```

只处理 Logo 时可以省略 `artBaseline`；`tools/reskin/placeholder.request.json` 可作为请求模板，先复制到 `skin-input/request.json`。先核对本机基线哈希，再生成、人工检查并审核计划：

```sh
node tools/reskin/reskin.mjs validate-art --art skin-input/art-baseline.json
node tools/reskin/reskin.mjs plan --request skin-input/request.json > skin-input/review.json
node tools/reskin/reskin.mjs audit --request skin-input/request.json --review skin-input/review.json
node tools/reskin/reskin.mjs make --request skin-input/request.json --review skin-input/review.json --out candidate-skin
node tools/reskin/reskin.mjs verify --request skin-input/request.json --review skin-input/review.json --out candidate-skin
node tools/reskin/reskin.mjs rollback --out candidate-restored
node tools/reskin/reskin.mjs verify --out candidate-restored
```

`validate-art` 核对 `input.sha256`、引擎版本字段、资源行、`container::pathId`（超出 JS 安全整数必须用十进制字符串）及含空对象在内的 ID 冲突。`matchesReportedSha256` 是与提交者所报基线文件哈希的比对；允许来源一致的重新导出及测试夹具，但不会把它们称为所报文件。`counts` 和 `errors` 是清单自报数据；不会从发布包重新枚举 Unity 资源，也不会读取 `decoded.file` 指向的原图。计划输出候选哈希与要求、处理位置、回滚；审核重算计划，拒绝内容漂移。`rollback` 从校验过的原输入生成新的 11 文件候选，不覆盖现有候选。

- **独立 Logo：**目标仍为 `game/logo.png`，真实格式是 800×800 的静态 RIFF/WebP（VP8 + ALPH）。要求同尺寸并严格保留原 ALPH 块的 SHA-256；这比保留透明标志更严格，也可能拒绝视觉上相同但被重新编码的 alpha。工具无完整 WebP 色彩载荷解码器，只验证容器、帧头及 alpha 块，不把结构检查当作任意候选已完整解码；正式素材须另做解码和加载页对照。
- **Unity 内嵌资源：**计划只生成待回写项，工具验收指定 PNG 的格式、尺寸、分块校验及扫描行结构（支持非隔行 8-bit），不转换图片或改写 Brotli 数据包。原 Sprite 裁切、枢轴、偏移、图集位置、导入设置和引用要由 Unity 编辑器集成方保持并复核。0×0 空对象不可替换。
- **构建区分：**`make` 是独立本地候选复制与校验，不是工厂构建修补、部署或发布。工厂验收命令及本轮实际结果见 `workflow/code.md`；Chromium 局部通过不代表最终暂存通过。
