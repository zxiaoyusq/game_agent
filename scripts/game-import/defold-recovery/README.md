# 运行包到换皮工程

## 入口与来源核验

链接改版使用 MCP 的 `submit_task`，传 `prompt`、唯一 `request_id` 和 `source_url`。按返回的 `task_id` 调 `get_task` 检查进度。仅取包时加 `prepare_only:true`。免测与排除重构是两项独立要求，按用户原话处理。详见[恢复工程的基线与交付](../../../backend/PROJECT_IMPORT.md#恢复工程的基线与交付)。

| 来源状态 | 处理 |
| --- | --- |
| 已有同一客户端、同一版本的恢复资料 | 核对运行包和恢复包各自的 SHA-256，排入恢复四阶段 |
| 只有 Defold 装载器和分包，无法确认进入玩法，或本地启动依赖宿主 | 核对归档条目、文件和原包摘要，返回可领取的运行包。仅观察到画布不足以确认玩法可用 |
| 缺件、回执冲突、格式不支持或归档不安全 | 保留具体原因，等待有效工程，不用近似名称的游戏替代 |

收到 `acquiring_source` 时按原参数重查。收到 `awaiting_source` 后查看 `message`。若附 `runtime_package`，原提交方可带同一 MCP Bearer 从 `download_url` 下载。用户提供同版运行 ZIP 后，调用 `get_upload_info(kind="project")` 获取认证上传地址，提交原始 ZIP 字节，再以原参数和请求 ID 重试创建。工厂分别记录采集与用户上传身份，令牌不得写入 URL、日志或报告。

`editable_package` 内含 `defold/`、`game-data/` 脚本和美术索引、`index/` 校验依据和待开发入口。原运行包保留宿主限制。研发在单独的工作区执行，不更改公共游戏库，不自动发布。

## 新恢复管线的内部工具

以下步骤适用于 `incremental-v1`，由各阶段 Agent 使用。远程调用方使用[验收和返修参数](../../../backend/MCP.md#恢复工程的验收与返修)。`validation_mode="full"` 要求完整功能回归，`motion_review="full"` 要求所有可执行场景的表现对照。两个参数分别生效。已有检查点按本轮冻结策略继续。

### 全量梳理与单点开发

1. 各阶段先调用 `inspect_original_motion()`。默认返回分类统计，明细可传 `offset` 和 `limit`（最多 100 项），完整编号见 `workflow/original-motion.json`。原型用 `get_project_changes` 核对冻结来源，按脚本、关卡和图集交接触发条件。美术用 `role=gameplay` 标识局内图，仅改功能可沿用原图。
2. 首次开发按 `tests/h5-base.md` 接入 Canvas 或 Cocos Engine Web，不覆盖原脚本及配置。修改游戏前先写或沿用 `tests/motion-plan.json`，用 `check_motion_plan` 核对完整编号。将 `file`、`resources` 和 `tests` 关联到实际场景。多个功能共用脚本时可传 `focus` 指定受影响的 key。高难或尚未实现的场景不能排除。[场景格式和测试夹具](../../../skills/h5-recovery/references/motion-guide.md)
3. `validate_imported_project(action="test", cases=["tests/guide.test.mjs"])` 可单测完成项。开发收尾依次执行 `action="build"` 和不带 `cases` 的 `action="test"`，按最终变更范围签收。仅在同次尝试、输入和验证条件相符时复用成功记录。用 `submit_recovery_review(summary=...)` 提交观察、入口、限制，平台据回执生成开发报告。

### 最终简测与表现抽查

1. 测试先用 `check_motion_plan` 核对最终范围。执行一次 `validate_imported_project(action="check")`，自动暂存并在独立桌面、模拟触屏环境中操作。优先使用工程 `tests/smoke.mjs` 或 `tests/smoke.json`，旧工程可传 `actions_by_view`。完整功能回归还运行 `scripts/import-check.mjs`。[简测脚本和断言](../../../skills/h5-recovery/references/testing.md)
2. 检查原 Lua 规则是否真正影响状态，核对脚本镜像、原图加载、局内图片绘制和玩家操作前后截图。Cocos 还须有活动场景和 WebGL 纹理绘制。仅加载标题或脚本不能证明玩法已接入。
3. 仅当 `keys` 非空时执行 `probe_original_motion()`。新工程的 `scripts/motion-check.mjs` 导出 `scenes`，各场景独立运行，旧版默认导出仍可用。同一场景记录 2–8 帧并断言状态。首次或高风险改动通常最多抽 5 组，局部返修通常最多 3 组。已知缺陷、明确指定及必须复验的场景优先，不受常规上限截断。只改普通测试脚本且无需复验时可免抓帧。
4. 测试通过时向 `submit_recovery_review` 传 `summary` 和 `comparisons`，只填写抽查 key 对应的依据、实测和差异。允许轻微视觉差异。重要表现缺失、遮挡、错指或状态错误时传 `verdict="REPAIR"`，附复现过程、预期、证据及 `defects` 场景编号。每轮最多自动退回开发一次。平台生成报告并复核证据，未抽查、未启用和宿主专用的场景单列。

## 服务端部署与故障定位

Python 使用后端依赖。原生工具运行在 Linux，使用 JDK 17、Bubblewrap 和 prlimit。部署目录位于 `backend/data/workflow/defold-tools/`，使用服务端可信文件。禁止使用上传包提供的执行程序。

| 相对文件 | 经过验证的来源 |
| --- | --- |
| `bob.jar` | Defold 1.5.0 官方 Bob，校验值见 archive.py |
| `basisu` | basis_universal@1.16.4-1 的 bin/basisu，校验值见 assets.py |
| `vendor/fengari-web.js`、`vendor/fengari-license.txt` | fengari-web@0.1.4 的 dist/fengari-web.js 和 LICENSE，校验值见后端 defold_recovery.py |

如需 Cocos Engine Web，在仓库根运行 `bash scripts/game-import/h5-base/prepare-cocos.sh` 准备经摘要验证的 3.8.8 运行库。缓存默认位于 `~/.cache/cocos/web-3.8.8`，可通过 `H5_COCOS_WEB_DIR` 指定。恢复任务运行期间仅读取本地文件。

可在隔离目录直接校验用户提供的包，输出目录需为空。此命令只读包，不访问游戏站点，不加载游戏代码。

```bash
python scripts/game-import/defold-recovery/extract.py "$RUNTIME_ZIP" "$NEW_DIRECTORY" backend/data/workflow/defold-tools
```

当前支持带路径和文本 LuaModule 的 Defold v5、完整主包与本地附加分包、单页矩形 UASTC 图集、可映射的 Spine 场景。导出包括脚本文本、数据文件、原工程配置、贴图和动画映射。能解读的 `.guic` 和 `.particlefxc` 会生成组件描述，依赖运行时的资源见 `index/runtime.json`。自动提取标为 `verification=extracted`，没有回填所有编辑器属性、还原全部场景或重编引擎。遇到纯字节码、缺失附件或不支持的贴图格式时保留阻塞原因。请勿将此工具当成任意 H5 引擎的通用还原器。

若已有逐文件核验及回编报告，可在离线维护窗口使用单独的登记命令。数据库要求独占写入。交接目录应包括 `web/original/`、`compiled/`、`defold/`、`verification/build-roundtrip.csv`、`SHA256SUMS.txt`，可附带 `docs/`、`tables/` 和 `index/`。省略 `--recovered` 时直接读取运行 ZIP。

```bash
cd backend
python -m app.services.workflow.recovery_sources --owner "$OWNER" --url "$GAME_URL" \
  --runtime "$RUNTIME_ZIP" --recovered "$VERIFIED_DIRECTORY" --vendor data/workflow/defold-tools/vendor
```

自动路径不依赖游戏名或固定文件夹。恢复索引以客户端和规范 URL 隔离，已开始补件的请求还要与第一次捕获的原包摘要一致。已启动项目保持原版本。新版本需要重新核验登记。

## 离线查看验收帧

仅在本轮抽查有取证帧时使用。按 `workflow/test-validation.json` 的 `motion.evidence` 与 `build_sha256` 定位证据。把已复核的本次测试目录、原始清单、场景映射、测试裁定与阶段报告按原有相对路径放在独立的报告目录。在仓库根目录执行下列命令，由签收记录提供相对取证目录和构建摘要。若有用户提供的原版 PNG，可放入报告目录并追加 `--reference reference.png`。只在报告目录写入索引，避免覆盖游戏入口。

```bash
python scripts/game-import/motion_report.py "$REPORT_ROOT" "$EVIDENCE_DIRECTORY" "$BUILD_SHA256"
```

在浏览器中打开报告目录的 `index.html`。该索引展示已完成的验收，正式签收仍以工厂校验的运行记录为准。
