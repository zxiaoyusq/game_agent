# Subway Surfers Bali（88788）H5 平台复验回执

2026-11-23 · 项目 bca444949d4c41cd9b7e279e3a4265ad · 原型 Run 2e6bc771df844e7cad78374487a6aab5

## 构建与资源

原导入包共有 188 个文件。原游戏 185 个文件与 3 个构建元数据均与导入时的 SHA-256 一致。正常的隔离构建命令 npm run build 退出码为 0。以 source-file-map.csv 为依据逐项读取原工程、dist 与 .game-agent/build，185 项大小与 SHA-256 全部一致，共 38,223,750 字节。最终目录中有 47 个 .gb，共 31,155,084 字节；另有 README.md 和一个 .js-bak 文件参与私有构建完整性校验。

原因为平台暂存时只复制静态资源清单内的后缀，旧清单遗漏 .gb。现在暂存、预览和发布均识别 .gb。正常验证实例用 FastAPI 网页登录、实际项目预览路由和回环 HTTP 逐项 GET，47 项均返回 200，返回字节的 SHA-256 与原版一致。每项实际路径、大小、哈希和 HTTP 状态见 platform-copy-verification.json。登录使用临时测试库，读取的是本项目最终目录。

## 原版入口与玩法

原版 index.html 的 Chromium 桌面 1280×800、手机模拟 390×844 均返回 200，两视口原有的 .gb 404 已全部消失。手机模拟在原入口点击开始后进入跑酷，第三步截图显示角色、列车和分数 10。探查记录了按键和手势，但完整教程、失败结算及重开仍待验证。

两个视口均记录外部 adsdk_1.8.0.0.js 加载失败，原版 index.html 的第 125 行调用 window.h5sdk.init() 时对象为 undefined。离线启动检查退出码为 1，prepare_project_environment 返回 ready=false。游戏本体加载与跑酷画面不能替代原入口的 SDK 验收。D0 仍待补证。

## 继续原 Run

通过 MCP 的 get_pending_questions 查询当前问题。由任务方用 answer_questions 提交原问题的技术回复，让 DeepAgent 读取本回执，调用 prepare_project_environment 重新构建，并使用原型阶段的 probe_import_gameplay 按动作复验。探查入参包括 entry、viewport、actions，每次从全新会话开始；同一游戏过程应放在一组连续动作中，默认入口为 index.html。隔离环境继续使用本地资源。原入口的完整验收还需要可在该环境使用的官方测试 SDK 及其宿主接入方式；任何接入变动均应单列交付，其结果和原 185 项完整性应分别归档。
