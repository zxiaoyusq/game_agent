"""导入测试用 FastAPI 应用时不加载本机服务的 .env，显式注入临时业务库。"""

import os
from pathlib import Path
from unittest.mock import patch

from app import config
from app.services.h5_report_api import H5ReportClient
from tests.offline_business import offline_activity, offline_auth, offline_images, offline_reports

DATA_DIR = Path(os.environ["GAME_DATA_DIR"])

# unittest discover -s tests 可能已在导入 tests 包前加载配置，应用本身始终使用临时目录。
with patch("dotenv.load_dotenv", return_value=False), patch.object(config, "DATA_DIR", DATA_DIR):
    from app import main
    from app.services.workflow import engine


def create_app(*, auth_store=None, mcp_activity_path=None):
    return main.create_app(
        auth_store=auth_store or offline_auth(DATA_DIR / "auth" / "users.sqlite"),
        game_report_store=offline_reports(DATA_DIR / "game-reports" / "reports.sqlite3", H5ReportClient("", "")),
        mcp_activity=offline_activity(mcp_activity_path or DATA_DIR / "mcp" / "activity.sqlite3"),
        image_jobs=offline_images(engine.ROOT, engine.STORE / "image_jobs"),
    )
