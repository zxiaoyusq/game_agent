"""独立的 H5 日报取数进程。只监听受限目录内的 Unix 套接字。"""

from datetime import date
from pathlib import Path

from dotenv import dotenv_values
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.services.h5_report_api import H5ReportClient, ReportUpstreamError


class ReportQuery(BaseModel):
    # 不接收网址、请求头、分页或原始请求体；签名参数全部由可信客户端构造。
    model_config = ConfigDict(extra="forbid")
    game_id: str = Field(pattern=r"^[0-9]{1,24}$")
    date_from: date | None = None
    date_to: date | None = None

    @model_validator(mode="after")
    def check_range(self):
        if (self.date_from is None) != (self.date_to is None):
            raise ValueError("必须同时提供开始和结束日期。")
        if self.date_from is not None and not 0 <= (self.date_to - self.date_from).days < 31:
            raise ValueError("最多查询连续 31 天。")
        return self


def create_gateway(settings_file: Path = Path("/run/secrets/aha-data")) -> FastAPI:
    """仅加载专用凭据文件，不展开环境变量，也不加载主应用和数据库配置。"""
    settings = dotenv_values(settings_file, encoding="utf-8-sig", interpolate=False)
    client = H5ReportClient(
        settings.get("developer.h5.report.excellent.app-id") or "",
        settings.get("developer.h5.report.excellent.app-secret") or "",
    )
    if not client.configured:
        raise RuntimeError("缺少 H5 日报专用凭据。")
    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)

    @app.post("/reports")
    def reports(query: ReportQuery) -> list[dict]:
        # 复用正式接口的固定地址、签名、分页与字段校验；不转发上游原文。
        try:
            return client.fetch(query.game_id, query.date_from, query.date_to)
        except ReportUpstreamError:
            raise HTTPException(502, "日报上游查询失败。") from None

    return app
