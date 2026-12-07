# 代码与集成：Merge Adventure（AHA 96676）

项目运行回执日期：2026-12-01 UTC（来自项目记录，隔离工具未回传逐调用 UTC 时间）。

**阶段结果：未通过全量交付门禁。** 实际集成并在桌面/手机 Chromium 验证了 1 项独立加载图（仅隔离副本）；Unity 内嵌美术 0 项回写。原工作区 11 个运行文件保持原字节。未创建完整运行候选 ZIP，未发布，自动发布保持关闭。

## 恢复复验

保留已完成的隔离加载图，补测真实教程操作。最终以本节 attempt 2 结果为准；下文首次验证记录留作历史。

- 本次 `build/test/check` 实际退出 `1/0/1`；项目脚本和平台浏览器子检查分别为 0/0，原四项测试 4/4，无删除。静态暂存 454 文件、51,901,483 字节；运行允许清单 11/11 与原版一致，隔离候选仍仅变更 Logo。隔离工具执行前后汇总 SHA-256 均为 `f668435619ebce2d473520a46450cb17f8bc4de242ea6c573d409d411b6040b8`。失败仍是 `index.html` 原 SDK 远程引用，未修改入口或发布配置。
- 390×844 的隔离候选通过内层入口真实操作教程。目视合并前棋盘有两只相邻浅色茶壶，拖动后目标格出现红壶、源格清空并进入灰色物品教程下一步；左上货币与能量读数在两张截图中一致。证据 `evidence/reskin-isolated-390-before-first-merge.png`（SHA-256 `0563874e17778a363f6a6ef0b7bf59f503c4f1e3856222d803576cb54af05e6f`）、`evidence/reskin-isolated-390-after-first-merge.png`（`956d4451c4787854fd031b4e32308c95fdb52ca3ffe1f3294af5743433c1f9b4`）。订单栏可见但未完成订单操作；装修、存档刷新和其他主要状态仍未验。
- `evidence/reskin-static.json` 记录候选内层直达初始化单样本 1182 ms；合并后 90 个 Chromium `requestAnimationFrame` 间隔，中位数 16.7 ms、P95 33.3 ms。这不是 Unity CPU/GPU 帧耗或低端真机样本，不能判定 AHA 性能目标达标。未对 Unity 原生写回做不受支持的试改，未生成 ZIP 或发布。

## 实际集成、差异与回滚

- 读完三份本轮冻结 Skill，采用上传工程原路径、稳定对象 ID、先核对原件、隔离替换、逐字节回滚及浏览器对照。根 `index.html` 仍加载同一内层 `game/index.html` 与原广告 SDK；后者的 `<img src="logo.png">` 是实际加载图位点。未修改 HTML、SDK、游戏脚本、Wasm、关卡、动画、存档或三份 Unity 载荷。`get_project_changes` 显示 448 个原导入文件未改变、无删除，唯一变更的原工程文件是补强后的 QA 脚本 `scripts/import-check.mjs`；新增 `scripts/reskin-integration.mjs` 和 `scripts/reskin-coverage.mjs`，并保留美术阶段的校准文件。
- B00 来自美术阶段已核实的 **HiModels / gpt-image-2.5-flare** 请求（参见 `workflow/art-manifest.json`）；代码阶段核对生成稿与等比适配稿字节，未调用其他后端。Chromium 将 800×800 适配稿编码为 VP8；从编码结果提取 VP8 帧，保留原容器 VP8X 和完整 ALPH，不带入新编码附加的 ICC 元数据。新图放在临时独立副本的 `game/logo.png`（内容仍是 RIFF/WebP，不改扩展名）。逐像素比较 640,000 个 Alpha 值完全一致，3196 个半透明像素，范围 220–255；Alpha 通道 SHA-256 `b2a291cb2a5772e73a69a8e44becc77b2313043aa8f440f20ce4a15f81061642`，ALPH 数据 SHA-256 `eb27901b46043e462182b72704147242f48f97d5d968600d2e1ff69bb3148b34`。与原图相比 639782 个像素的 RGB 已变化。目视手机截图为新绘暖陶庭院、角色及三壶，边缘无明显切断；不覆盖游戏内画面。
- 可核对的单项输出 `evidence/reskin-isolated-logo.webp`（154100 字节，SHA-256 `cee6627e2c48792865aacd8e2ec18872919e23416a329d752c56779c94eb338e`）。原 `game/logo.png` 仍为 89212 字节，SHA-256 `93d136f41f52a1cd4abd3c17e046b3e0362871cac8ac17e17afe212cc7adafb0`。隔离运行实调原 `plan → audit → make → verify → rollback → verify`，review 锁定素材；候选 11 文件且只有 Logo 的实际字节变化，原件作为不覆写的回滚源，另建还原目录后 11/11 逐字节一致。证据 `evidence/reskin-static.json` 的 `isolatedFiles` 逐项列出三个版本哈希。临时运行树清理，留单项文件与证据，不留冒充完整候选的运行目录。

## Unity 只读核查、覆盖和未通过项

- 对实际 data 执行只读 Brotli 解压，得到 15619794 字节的 `UnityWebData1.0`；解析 7 个成员（各自 SHA-256 在 `unityReadOnly`），验证 `data.unity3d` 为 UnityFS 魔数、5031726 字节，SHA-256 `b41a0fc309df22867223589e297ebd6e29ffeba695804efa671e73d089438030`。外层 `.data.unityweb` 仍为 `488ca2ee7ec34f4139e5853c9b820c883aadc8c749b47949edd3815407fae059`。只验证外层容器和成员，不等于重包/原生回环。
- 首章候选 `sharedassets1.assets::42` → `sharedassets1.assets::209`，512×256，1 mip，格式 28（DXT1Crunched）。当前无已验证兼容的原生 Crunch 编码、UnityFS/SerializedFile 写回或可编辑 Unity 工程；未重包、未做真实同源原生 round-trip，不将 PNG 插入 .unityweb。角色和茶壶现有稿还有假透明，庭院稿未锁定叠层接地位置；这四张内嵌样张均未接入，其他原美术按未通过/待确认保留。字体、遮罩、渲染查表、粒子/Emoji 逐项保留理由并标明用途尚未核实处，不把其一概排除。
- `evidence/reskin-coverage.json` 是代码阶段逐件结果（585450 字节，SHA-256 `b00c0fc8d1d687f815f052e5ee67b79e1be290cd60969a85c5cd626ce00d4d64`），在上游 `workflow/skin_map.json` 基础上展开。复核 427 个原导出 PNG 的 SHA-256 和文件大小；429 个 Unity 对象（221 非空 Texture2D、206 Sprite、2 空对象），206 个 Sprite 的已记录 PPtr 解析到 206 个不同父纹理；另列 B00 独立加载文件。逐件带父 ID、原几何和未接入原因；不把 427 个 PNG 计为 427 个物理写位，不据此宣称实际可见性、材质绑定或未索引的粒子帧已验证。先证明兼容的原生回环、同源对象及非目标数据守恒，再做首章单件回写实景验证，之后才放开全量生产与接入。

## 实际隔离验证和平台阻塞

| 验证 | 最终退出码 | 证据与边界 |
| --- | --- | --- |
| `prepare_import_browser` | 0 | 独立依赖目录，未改运行工程依赖。 |
| `import:build` | **1** | 静态暂存 `.game-agent/build` 实际 454 文件、51899238 字节；原部署头及三份 `.unityweb` 存在、11/11 原哈希相符。平台判 `index.html` 含远程资源，原固定外部项是广告 SDK；暂存成功不等于构建门禁通过。暂存含制作资料，不是生产归档。 |
| `import:test` | **0** | 原 4 项测试全部通过，未删除或放宽测试。 |
| `import:check` | **1**（项目脚本 0，平台浏览器 0） | 平台最终仍报告同一 `index.html` 远程资源限制。项目脚本实际启动 Chromium，保留原 CSP 静态核验，并另以脚本启用的根入口运行原暂存与新 Logo 隔离候选。 |

- 双视口 1280×800 和 390×844：根 iframe 加载，实际请求新 Logo HTTP 200 且响应哈希吻合；两个候选均显示原首章，首章截图与同视口原包的 SHA-256 一致。三份载荷 HTTP 200、`Content-Encoding: br`，MIME 为 data `application/octet-stream` / framework `application/javascript` / Wasm `application/wasm`。`evidence/reskin-isolated-{1280,390}-logo.png` 与 `-first-chapter.png` 以及 `evidence/reskin-static.json`。本轮未重测合成、订单、装修或存档；旧原版样本不作为本轮实测。报告启动样本含 QA 留住加载图的延迟，不是离线冷启动基准或帧耗；未测低端真机。
- 浏览器仅人为断开原外部广告请求，用于离线确认原守卫下仍能进首章；未模拟广告奖励成功。AHA 宿主实际投放、关闭/失败与奖励恰好一次均未测。构建前后工具汇总哈希一致；未以改写 SDK、修改发布配置或放松门禁来求通过。
- AI 自主决定（非用户新增确认）：沿用上游单一融合方向与零发布，不跳过 Unity 原生保护；只验证有安全路线的独立 Logo。保留原广告入口并记录平台构建失败。完整 ZIP 须等待内嵌回写及全量可见覆盖、保留 SDK 的正式构建门禁、浏览器与宿主验证全部满足后才能生成。
