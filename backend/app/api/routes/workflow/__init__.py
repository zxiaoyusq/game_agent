"""游戏任务 REST 接口，统一前缀、标签和注册顺序。"""

from fastapi import APIRouter

from . import catalog, preview, projects, runs, tasks

router = APIRouter(prefix="/workflow", tags=["游戏任务"])
router.include_router(catalog.router)
router.include_router(projects.router)
router.include_router(runs.router)
router.include_router(preview.router)
router.include_router(tasks.router)
