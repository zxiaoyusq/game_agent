# Three.js 静态工程的独立重构

适用于有 `index.html` 的静态 H5 工程。MCP 的 `submit_task` 对已导入的链接采集包、登记包与上传包采用相同的识别逻辑。链接使用 `source_url` 和原始需求，无需将已取得的包重新上传。显式要求独立重构，或要求独立运行且识别到外部依赖时，服务端检查 Three.js 模块、渲染器和场景特征。原 ZIP 和来源记录保持不变。清单记录工程特征和物料，不能据此宣称恢复了原关卡源码。

## 准备环境

使用项目的 Python 3.13 环境及 `backend/requirements.txt`。服务部署时运行一次下列命令，将缓存放在部署目录的 `resources/game-production/h5-game-base/three-r180/`。可用 `--archive /path/to/three-0.180.0.tgz` 离线安装。运行阶段无需访问 npm。

```bash
conda activate base
python scripts/game-import/prepare-three-runtime.py
```

## 发起和续查

命令行沿用环境中的 `GAME_AGENT_MCP_URL`、`GAME_AGENT_MCP_TOKEN`。模型身份固定为工厂服务端的 API Key 和 `gpt-6.2-sol`，客户端无需推理模型。已有项目默认只跟踪，未带 `--start` 的新请求只准备工程。重试须使用同一请求编号和参数。

```bash
python scripts/game-import/three-recover-mcp.py \
  --zip "$GAME_ZIP" --name "$GAME_NAME" --request-id "$REQUEST_ID" \
  --brief "基于上传工程开发，独立重构 Three.js H5，换皮、改名和更换 Logo，复用指定素材，双端试玩。" \
  --art-run-id "$ART_RUN_ID" --start --wait --output "$OUT" --evidence

python scripts/game-import/three-recover-mcp.py --project-id "$PROJECT_ID" --wait --output "$OUT" --evidence
```

- `--zip` 按摘要申请临时上传，同一文件命中回执时直接复用。已有工程上传编号可改用 `--upload-id "$UPLOAD_ID"`。默认取唯一工程根，多个候选用 `--root` 指定。每个 `--preserve` 指定一项必须原样保留的素材。保留旧脚本与独立重构冲突时不自动切换。
- `--art-run-id` 用同一身份把已有工单生成的图片按原字节转成参考回执。多张同用途图片时改用多次 `--reference` 指定上传路径。已上传的文件与工单产物都按 SHA-256 核对。
- 直接调用 MCP 时使用 `submit_task`，按 `task_id` 查询 `get_task`。新链接等待补件时，按其 `source_upload` 回执补入当前身份的上传包，再原参重试。仅取包使用 `prepare_only:true`。
- 已交付或有明确双端简测失败回执的项目，指定新的请求编号与 `--revision-brief` 可仅重跑开发和验收。脚本复用已有工程和素材，返修只启用一个开发 Agent。请用新的输出目录，已有不同版本不会被覆盖。

```bash
python scripts/game-import/three-recover-mcp.py --project-id "$PROJECT_ID" \
  --request-id "$FIX_ID" --revision-brief "$FIX_REQUEST" --wait --output "$FIX_OUT" --evidence
```

## 工厂执行与验收

1. 脚本在固定扫描预算内输出 `workflow/three-inventory.json`。缺失的模型、玩法、动画触发时机仍需由代码阶段结合需求判断。截断的清单不能证明素材不存在。
2. 明确要求沿用，且新图用途唯一时，脚本交接 `logo`、`gameplay`。支持 PNG、JPG、WebP。场景图名可含 `tile`、`texture` 或 `ground`。未满足条件时走正常美术阶段。
3. 工厂在新副本隔离旧代码，放入固定版本的模块与许可。开发 Agent 可调用 `inspect_three_recovery` 读摘要，交付新入口、真实玩法和 `tests/smoke.mjs`。原始脚本目录不会进入运行包。
4. 工厂验证本地依赖和源码指纹，以桌面 1280×800 和手机 390×844 执行真实操作，分别核对标题、Logo、输入后贴图绘制和画面变化。失败保留证据，按原管线限次修复。双端简测仅覆盖实操路径。
5. 脚本统计当前各阶段运行中的模型完成次数和工具错误。历史返修另计。脚本核对交付回执、SHA-256、ZIP 校验和入口，从运行包逐文件重算构建摘要，保存原样的 `game-h5.zip`、`modified-project.zip` 和 `delivery.json`。`--evidence` 额外按本轮报告下载桌面、手机截图，避免取到旧版本。可用 HTTP 服务器从解压根目录提供静态文件，或在已登录工厂的浏览器打开回执中的预览链接。
