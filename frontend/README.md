# 游戏研发工作台前端

使用 Vue 3 与 Vite，通过 `/api` 访问当前 FastAPI 后端。

登录后从首页进入全流程工作台、知识库或产出游戏。全流程覆盖原型定义、美术资源、代码与集成、
测试验收，支持阶段确认、补充问题、自主决策及停止和继续任务。

旧版独立 Agent 页面、专用 API 客户端和八阶段本地演示已移除。模型选择、知识引用和产物展示
统一使用当前工作流接口。创建请求携带 `start_immediately: true`，由后端负责保存并启动。

在本目录运行 `npm run dev` 启动开发服务，运行 `npm run build` 检查并构建生产包。

开发和预览只监听本机。手工安装依赖请在本目录运行 `python3 ../backend/app/direct_network.py npm ci --ignore-scripts`。正式站用独立 Nginx 部署构建结果，详见[正式站安全运行说明](../docs/正式站安全运行.md)。
完整启动配置见项目根目录 README。
