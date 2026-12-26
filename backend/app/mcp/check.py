"""使用真实 HTTP MCP 客户端只读验证能力、目录和已授权的上传入口。"""

import asyncio
import os

import httpx2
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from app.direct_network import configure_direct_network


async def check() -> None:
    """由目录、指南和只读调用验证当前工厂的接入契约，无需启动任务。"""
    url = os.environ.get("GAME_AGENT_MCP_URL", "")
    token = os.environ.get("GAME_AGENT_MCP_TOKEN", "")
    if not url or not token:
        raise SystemExit("请先加载客户端凭据中的 GAME_AGENT_MCP_URL 和 GAME_AGENT_MCP_TOKEN")
    # 独立 CLI 不经过 FastAPI 入口；本机和公网都沿用项目直连策略，保留证书配置。
    configure_direct_network()
    transport = StreamableHttpTransport(
        url, headers={"Authorization": f"Bearer {token}"},
        httpx_client_factory=lambda **kwargs: httpx2.AsyncClient(**kwargs),
    )
    async with Client(transport, timeout=120) as client:
        tools = await client.list_tools()
        names = {tool.name for tool in tools}
        missing = {"query_catalog", "get_upload_info", "submit_task", "get_task", "get_run",
                   "query_artifacts", "cancel_task", "resume_task"} - names
        if missing:
            raise SystemExit("当前服务缺少 4.0 工具，请核对地址并重新连接：" + "、".join(sorted(missing)))
        result = await client.call_tool("get_capabilities", {})
        guide = (await client.call_tool("query_catalog", {"kind": "guide"})).data
        page = (await client.call_tool("query_catalog", {"kind": "templates", "limit": 1})).data
        if result.data["can_create_projects"]:
            await client.call_tool("get_upload_info", {"kind": "project"})
    print(f"MCP 连接正常，可发现 {len(tools)} 个工具。")
    print(f"接入指南可读，服务版本 {guide['server_version']}。")
    print(f"模板目录可读，共 {page['total']} 个模板。")
    print(f"可访问项目：{result.data['project_ids']}")
    print(f"可创建项目：{'是' if result.data['can_create_projects'] else '否'}")


if __name__ == "__main__":
    asyncio.run(check())
