"""MCP 工具共用的参数约束、权限提示和业务错误转换。"""

from collections.abc import Callable
from contextlib import contextmanager
from typing import Annotated, Literal

from fastmcp.exceptions import ToolError
from pydantic import Field

from app.mcp.auth import MCPClient, MCPPermissionDenied
from app.services.workflow import model_runtime

# 注册时注入取身份的函数，每次请求在自己的认证上下文中解析客户端。
CurrentClient = Callable[[], MCPClient]
RunView = Callable[..., dict]

RequestId = Annotated[str, Field(
    pattern=r"^[A-Za-z0-9_.:-]{1,128}$",
    description="本次操作的唯一标识；重试须复用，新操作须换新标识",
)]
StagePrompt = Annotated[str, Field(max_length=20000, description="用户本阶段的原始需求，保留明确约束，勿追加 Skill 或模板的默认选项")]
ModelProvider = Literal["api-key", "codex-login"]
ModelId = Annotated[str, Field(min_length=1, max_length=200)]
Limit = Annotated[int, Field(ge=1, le=50)]
Offset = Annotated[int, Field(ge=0)]
READ_ONLY = {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True}
WRITE = {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True}


@contextmanager
def business_errors():
    """预期业务失败作为 MCP 工具错误返回；未知异常由框架屏蔽细节。"""
    try:
        yield
    except PermissionError as error:
        raise MCPPermissionDenied(model_runtime.safe_error(error)) from None
    except (FileNotFoundError, ValueError) as error:
        raise ToolError(model_runtime.safe_error(error)) from None
