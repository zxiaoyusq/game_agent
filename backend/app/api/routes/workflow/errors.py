"""工作流常规业务错误。导入、删除和带票据的试玩各自保留专用响应。"""

import logging
from contextlib import contextmanager

from fastapi import HTTPException

logger = logging.getLogger(__name__)


@contextmanager
def workflow_errors():
    """同步操作和异步取消共用相同的资源缺失与业务冲突语义。"""
    try:
        yield
    except FileNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


def invoke(function, *args, **kwargs):
    """权限异常交给调用方处理，其他存储故障不向客户端暴露内部路径。"""
    try:
        with workflow_errors():
            return function(*args, **kwargs)
    except PermissionError:
        raise
    except OSError as error:
        logger.warning("工作流存储操作失败：%s", function.__name__)
        raise HTTPException(503, "工作流数据暂不可用，请稍后重试") from error
