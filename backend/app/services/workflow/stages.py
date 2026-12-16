"""四阶段的稳定标识、执行顺序和展示名。标识同时用于模板、MCP 和持久化记录。"""

from typing import Literal, get_args

Stage = Literal["prototype", "art", "code", "test"]
STAGE_IDS = get_args(Stage)
# 增减阶段时必须同时指定名称。保留原来引擎按顺序遍历的二元组列表。
STAGES = list(zip(STAGE_IDS, ("原型定义", "美术资源", "代码与集成", "测试验收"), strict=True))
STAGE_NAMES = dict(STAGES)
