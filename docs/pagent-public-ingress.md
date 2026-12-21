# pagent 公网 HTTPS 运维交接

目标是让获准用户从公司外部连接 `https://pagent.ahagamecenter.com/`，保留工作台身份验证、MCP Bearer 认证和另外两个工程的现有规则。域名可达不等于允许匿名使用业务接口。

## H5 任务公网入口（2026-12-17）

通过部署域名两个公网 IPv4 入口分别核验了 `POST /api/tasks/prepare` 和 `GET /api/tasks/{task_id}`。带有效 Bearer 的请求均返回 200，无凭据请求均返回 401。通过独立 HTTPS 隧道也验证了提交与查询。调用方使用域名即可，详见[公网接入指南](h5-tasks-api.md)。

隔离站点在 Nginx 的 `http` 中按方法和路径选取查询接口的认证头。在原有通用 `/api/` 代理位置使用 `proxy_set_header Authorization $task_auth;`，保留站点原有的来源和网关限制。

```nginx
map "$request_method:$uri" $task_auth {
    default "";
    ~^GET:/api/tasks/[^/]+$ $http_authorization;
}
```

提交接口由独立的[精确路径配置](../deploy/isolated-h5-prepare.conf.in)透传认证头。部署步骤见[正式站安全运行](正式站安全运行.md#h5-链接预检)。下面的故障记录保留用于排查历史问题。

## 历史连接故障（2026-12-08）

从部署服务器直连，以原域名发送 HTTPS 请求，分别验证各自解析出的两个 IPv4 地址：

| 域名 | 上海阿里云 ALB | 结果 |
| --- | --- | --- |
| `gamedevcenter.ahagamecenter.com` | `alb-sl718rtxhwhkr9fiyr` | 两个地址均完成 TLS，首页返回 `401` |
| `gagent.ahagamecenter.com` | `alb-sl718rtxhwhkr9fiyr` | 两个地址均完成 TLS，首页返回 `302` |
| `pagent.ahagamecenter.com` | `alb-u158h29ryhv9km0ruz` | `8.133.173.20`、`47.101.133.112` 的 `443` 均在 TCP 建连时超时，无 TLS 或 HTTP 响应 |

上述 CNAME 已通过 `ahagamecenter.com` 的两台 AWS Route 53 权威 DNS 核实。公网记录存在；没有公司网络的解析结果或云控制台数据，不能断言是某条 ACL，也不能排除公司网络使用不同解析。不要固定使用表中的 IP。

同机对照：使用 `Host: pagent.ahagamecenter.com` 访问本工程 `24681` 端口，首页返回 `200`；通过 ECS 私网地址访问 `/api/health` 返回 `200 {"status":"ok"}`，无令牌 `POST /mcp/` 返回 `401`。本机 `80`、`81` 分别是另两个工程，不能用作本工程的回源端口。

## 云端处理

1. 在阿里云上海检查 `alb-u158h29ryhv9km0ruz` 的公网地址/EIP、`HTTPS:443` 监听状态、监听关联的访问控制名单、实例安全组及云防火墙策略。有来源限制时先核对业务审批；如果这个入口还保护其他内部服务，不要放宽整台实例或整个监听。[ALB 访问控制说明](https://help.aliyun.com/zh/slb/application-load-balancer/network-acls)
2. 若当前 ALB 应保留公司来源限制，先确认公网服务已获批准。可在现有公网 ALB `alb-sl718rtxhwhkr9fiyr` 的 `443` 监听核对或创建**仅匹配 `pagent.ahagamecenter.com`** 的规则，证书须覆盖该域名。按公司批准的访问策略保护工作台，保留 `/mcp/` 的 Bearer 鉴权。使用可私网访问本工程的服务器组，后端协议 `HTTP`、端口 `24681`、健康检查 `GET /api/health`；不要动默认规则或另两个域名，不把 `24681` 或 `8003` 对全网放开。[ALB 按域名转发](https://help.aliyun.com/zh/slb/application-load-balancer/manage-forwarding-rules-for-a-listener)
3. 服务器组健康后，运维应在切换 DNS 前用原域名的 Host 和 TLS SNI 验证新入口、登录和 MCP。通过后才在 Route 53 将 **`pagent` 这一条** CNAME 改为目标 ALB 的 DNS 名称，不改 NS 或其他记录。保留原入口和原记录值 `alb-u158h29ryhv9km0ruz.cn-shanghai.alb.aliyuncsslb.com.`，以便验收失败时恢复；使用原 ALB 修正策略则不需要改 DNS。[Route 53 修改记录](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-editing.html)

## 验收

源站检查在部署服务器执行；它不代表公网验收：

```bash
curl -q --noproxy '*' -sS --max-time 8 -H 'Host: pagent.ahagamecenter.com' http://127.0.0.1:24681/api/health
```

预期 `200` 且正文为 `{"status":"ok"}`。公网验收须在公司网络以外（如手机流量）执行，不需要令牌：

```bash
curl -q --noproxy '*' -sS --connect-timeout 5 --max-time 10 -o /dev/null -w '首页 HTTP %{http_code}\n' https://pagent.ahagamecenter.com/
curl -q --noproxy '*' -sS --connect-timeout 5 --max-time 10 -X POST -o /dev/null -w 'MCP HTTP %{http_code}\n' https://pagent.ahagamecenter.com/mcp/
```

首页应显示本工程登录页或预期的身份网关；无令牌的 MCP POST 应返回 `401`。`000` 表示没有收到 HTTP 响应，不是令牌错误。最后让获准用户验证登录和只读 `get_capabilities`，同时复核另两个域名仍保持原有响应。
