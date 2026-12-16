"""测试进程默认只用临时目录，PostgreSQL 用例需单独启用测试库。"""

import atexit
import os
import tempfile

# 在导入 app.config 前生效，避免测试沿用启动服务时导出的连接和目录。
_data = tempfile.TemporaryDirectory(prefix="game-agent-tests-")
atexit.register(_data.cleanup)
os.environ.update(GAME_DATA_DIR=_data.name, GAME_DATABASE_URL="", GAME_MCP_CONFIG="")

# 离线夹具只在测试进程中挂载。启用专用 PostgreSQL 时运行记录仍使用正式存储实现。
from app import database
from app.services.workflow import checkpoint_store, run_store
from tests import offline_checkpoints, offline_runs

database._offline_tests = True
run_store._offline = offline_runs
checkpoint_store._offline = offline_checkpoints
