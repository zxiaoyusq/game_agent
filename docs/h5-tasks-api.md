# H5 游戏任务公网接入指南

通过 `https://pagent.ahagamecenter.com` 直接调用两个 HTTPS 接口。外部服务、脚本和 Postman 桌面客户端都可以使用，无需网页登录或建立 MCP 会话。

| 操作 | 请求 |
| --- | --- |
| 提交 H5 链接 | `POST https://pagent.ahagamecenter.com/api/tasks/prepare` |
| 按返回的任务编号查询 | `GET https://pagent.ahagamecenter.com/api/tasks/{task_id}` |

两个请求均使用 `Authorization: Bearer <本人的 MCP 令牌>`。请使用有创建权限（`can_create_projects=true`）的客户端提交链接。用同一客户端的令牌查询 `h5_` 编号。其他客户端即使提交相同游戏也可能获得不同编号。

令牌另行保管。该凭据还可操作项目，请保存在调用方服务端或本机密钥管理器中。外部网页应由自己的后端代调，避免在网页代码、URL、日志或共享文件中写入令牌。请求地址没有 `/mcp` 前缀，也无需附加端口。

## 用 Python 一次完成两步

使用 Python 3，无需安装依赖。在解压目录执行下列命令。如果已经配置 `GAME_AGENT_MCP_TOKEN`，跳过前两行。以下示例适用于 Bash。

```bash
read -rsp '请输入本人的 MCP 令牌 ' GAME_AGENT_MCP_TOKEN && echo
export GAME_AGENT_MCP_TOKEN
python3 prepare-h5.py 'https://www.crazygames.com/game/bubble-woods'
```

脚本默认先提交，再自动查询，逐行输出 JSON。多个链接可以用空格分隔。也可以分开执行，把第一条命令返回的 `task_id` 填入第二条命令。

```bash
python3 prepare-h5.py --prepare-only 'https://www.crazygames.com/game/bubble-woods'
python3 prepare-h5.py --task-id '替换为实际返回的任务编号'
```

## 用 curl 分步调用

复用上面设置的环境变量。以下命令从标准输入读取认证头，终端命令中无需填写令牌明文。链接检查可能需要几十秒。

### 第一步，提交游戏链接

```bash
printf 'Authorization: Bearer %s\n' "$GAME_AGENT_MCP_TOKEN" | \
  curl -q -sS --max-time 55 -H @- -H 'Content-Type: application/json' \
  --data '{"url":"https://www.crazygames.com/game/bubble-woods"}' \
  'https://pagent.ahagamecenter.com/api/tasks/prepare'
```

服务返回 HTTP 200 后，取响应顶层的 `task_id`。不要用 `project_id` 或 `run_id` 替代它。

### 第二步，按编号查询

```bash
TASK_ID='替换为实际返回的任务编号'
printf 'Authorization: Bearer %s\n' "$GAME_AGENT_MCP_TOKEN" | \
  curl -q -sS --max-time 30 -H @- \
  "https://pagent.ahagamecenter.com/api/tasks/$TASK_ID"
```

只查进度时重复第二步即可。两次请求都不会启动生成、重新发布或修改已有游戏。

## 用 Postman 调用

1. 在桌面客户端导入接入包中的 `h5-tasks.postman_collection.json`。在本地环境中新建变量 `GAME_AGENT_MCP_TOKEN`，只填写令牌本身，设为敏感值，不共享或导出该值。
2. 打开第一个请求，修改请求体的 `url` 并发送。返回成功后会自动把 `task_id` 写入集合变量。
3. 发送第二个请求即可查询。已有编号时也可以直接设置集合变量 `task_id` 后发送第二个请求。

## 判断返回结果

| 响应 | 含义与处理 |
| --- | --- |
| 200，`kind=h5`，`status=ready_to_generate` | 新游戏的入口检查已通过，`status_label` 为「准备生成」，`progress=0`。尚未生成时 `run_id` 为空。 |
| 200，`kind=run` 或 `pipeline` | 已有可访问的任务，返回真实执行状态。已完成时为 `completed` 和 100。 |
| 401 | 认证失败，检查 Bearer 令牌是否有效。 |
| 403 | 检查创建权限。跨域网页请改由调用方后端发起请求。 |
| 404 | 核对编号是否正确，以及是否使用原提交身份、是否有项目访问权限。 |
| 422 | 检查请求格式或游戏入口。请提供标准端口的公网 HTTPS 游戏链接。 |
| 503 | 预检或任务服务暂时不可用，稍后重试。 |

预检检测游戏入口、画布或控制按钮，范围不含完整玩法验收。若持有旧的 `h5_` 编号，游戏进入正式任务后仍可查询，返回的 `resolved_task_id` 指向正式任务。
