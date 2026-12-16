"""健康检查路由：用于前端启动时确认后端可用。"""

from fastapi import APIRouter, HTTPException

from app import database

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict:
    """生产环境同时检查数据库可用性。"""
    if not database.offline_test_mode():
        if not database.postgres_dsn():
            raise HTTPException(503, "数据库暂不可用")
        try:
            with database.connection("pg_catalog") as db:
                db.execute("SELECT 1").fetchone()
        except database.DATABASE_ERRORS as error:
            raise HTTPException(503, "数据库暂不可用") from error
    return {"status": "ok"}
