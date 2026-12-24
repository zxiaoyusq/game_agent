"""运行记录入口。生产请求使用 PostgreSQL 和运行 ID，历史导入仅在显式调用时装载。"""

from collections.abc import Callable, Iterator
from pathlib import Path

from app import database
from app.services.workflow import run_postgres
from app.services.workflow.run_codec import validate_run_id

# 旧格式回归测试显式注入临时目录实现。未注入时，缺失连接也不会读取本地文件。
_offline = None
type RunKey = str | Path


def _testing() -> bool:
    return _offline is not None and database.offline_test_mode()


def _call(operation: Callable, *args, **kwargs):
    """向 HTTP 和 MCP 暴露统一的存储异常，避免泄露连接配置。"""
    try:
        return operation(*args, **kwargs)
    except database.DATABASE_ERRORS as error:
        raise OSError("运行记录暂不可用，请稍后重试") from error


def setup_postgres() -> None:
    """只在服务启动时初始化，查询和追加期间不修改表结构。"""
    _call(run_postgres.setup)


def migrate_to_postgres(store: Path, *, prune_missing: bool = False) -> dict:
    """显式导入旧运行。仅在源写入已停止时清理预迁移后被删除的记录。"""
    from app.services.workflow.run_migration import migrate

    return migrate(store, prune_missing=prune_missing)


def key(directory: Path, run_id: str) -> RunKey:
    """保留离线测试所需的目录信息。生产调用始终只传递运行 ID。"""
    validate_run_id(run_id)
    return directory / f"{run_id}.json" if _testing() else run_id


def identifier(value: RunKey) -> str:
    """旧调用方传入索引路径时只取文件名，生产库不会打开这个路径。"""
    if isinstance(value, Path):
        if value.suffix != ".json":
            raise ValueError("运行标识无效")
        value = value.stem
    return validate_run_id(value)


def _target(value: RunKey):
    """只有测试进程可以通过旧路径访问测试夹具。真实 ID 始终交给 PostgreSQL。"""
    if isinstance(value, Path) and _testing():
        return _offline, value
    return run_postgres, identifier(value)


def identity(run_key: RunKey) -> dict:
    """读取任务归属和提交身份。"""
    store, run_id = _target(run_key)
    return _call(store.identity, run_id)


def identities(directory: Path, project_id: str | None = None) -> list[dict]:
    if _testing():
        return _offline.identities(directory, project_id)
    return _call(run_postgres.identities, project_id)


def project_fields(directory: Path, project_ids: set[str], keys: tuple[str, ...], *,
                   check_workspace: bool = False, exclude_run_ids: set[str] | None = None) -> Iterator[dict]:
    """为项目列表和工作区占用检查一次读取所需字段，数据库查询失败时中止。"""
    excluded = exclude_run_ids or set()
    if _testing():
        yield from _offline.project_fields(directory, project_ids, keys, check_workspace=check_workspace,
                                           exclude_run_ids=excluded)
        return
    # 删除重试时，已由持久回执确认的运行可能只留下部分数据。
    for row in _call(run_postgres.project_fields, project_ids, keys):
        if row["id"] not in excluded:
            yield row


def keys(directory: Path, project_id: str | None = None) -> list[RunKey]:
    """枚举运行，不读提交信息、正文或活动日志。"""
    if _testing():
        return _offline.paths(directory, project_id)
    return _call(run_postgres.ids, project_id)


def find_identity(directory: Path, scope: str, request_id: str, project_id: str | None = None) -> dict | None:
    """按全局提交身份或同工程范围查找运行，不扫描事件正文。"""
    if _testing():
        return _offline.find_identity(directory, scope, request_id, project_id)
    return _call(run_postgres.find_identity, scope, request_id, project_id)


def answer_receipts(directory: Path, request_id: str, deleting: set[str]) -> Iterator[tuple[str, list]]:
    """排除删除中的运行，保持回执的原顺序。"""
    if _testing():
        yield from _offline.answer_receipts(directory, request_id, deleting)
        return
    for run_id, receipts in _call(run_postgres.answer_candidates, request_id):
        if run_id not in deleting:
            yield run_id, receipts


def exists(run_key: RunKey) -> bool:
    if isinstance(run_key, Path) and _testing():
        return _offline.exists(run_key)
    try:
        identity(run_key)
    except FileNotFoundError:
        return False
    return True


def delete(run_key: RunKey) -> None:
    """运行目录及图检查点由项目删除流程清理。"""
    store, run_id = _target(run_key)
    _call(store.delete, run_id)


def fields(run_key: RunKey, keys: tuple[str, ...], *, transaction=None) -> dict:
    """只读取指定字段，适用于项目列表、启动恢复与提交去重。"""
    store, run_id = _target(run_key)
    return _call(store.fields, run_id, keys, transaction=transaction)


def header(run_key: RunKey) -> dict:
    """获取包含最新正文、计量与活动状态的运行摘要。"""
    store, run_id = _target(run_key)
    return _call(store.header, run_id)


def load(run_key: RunKey) -> dict:
    """完整回放供验收、导出及模型恢复使用。"""
    store, run_id = _target(run_key)
    return _call(store.load, run_id)


def execution_run(run_key: RunKey) -> dict:
    """续做沿用身份和事件序号，旧版验收、写入或 Skill 凭据不进入新版本。"""
    store, run_id = _target(run_key)
    if store is run_postgres:
        return _call(store.load, run_id, execution=True)
    result = _call(store.load, run_id)
    if start := result.get("revision_start_seq"):
        result["events"] = [e for e in result["events"] if e["seq"] > start]
    return result


def page(run_key: RunKey, after: int | None, limit: int, *, details=False, before=None):
    """同一读事务中的摘要、游标页、当前序号和最后事件。"""
    store, run_id = _target(run_key)
    return _call(store.page, run_id, after, limit, details=details, before=before)


def update(run_key: RunKey, fields: dict, entry: dict | None = None, *, transaction=None):
    """只更新变更的字段，状态和对应控制事件同成同败。"""
    store, run_id = _target(run_key)
    return _call(store.update, run_id, fields, entry, transaction=transaction)


def save(run_key: RunKey, value: dict, *, transaction=None):
    """初建或显式保存完整对象。已有事件不可覆写，日常写入直接走 update。"""
    store, run_id = _target(run_key)
    return _call(store.save, run_id, value, transaction=transaction)
