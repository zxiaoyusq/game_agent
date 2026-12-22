"""持久业务文档。事务库提供唯一的元数据版本，游戏资源和知识正文保留为文件。"""

import hashlib
import json
import re
from contextlib import contextmanager
from fnmatch import fnmatchcase
from pathlib import Path
from tempfile import NamedTemporaryFile

from psycopg import sql

from app import database
from app.config import DATA_DIR

SCHEMA = "game_documents"
MANAGED = (
    "workflow/projects/*.json",
    "workflow/publications/*.json",
    "workflow/deletions/*.json",
    "workflow/awaiting_sources/*.json",
    "workflow/submission_status/*/*.json",
    "workflow/reference_uploads/receipts/*/*.json",
    "workflow/project_imports/*/record.json",
    "workflow/project_imports/baselines/*.json",
    "workflow/unity-writebacks/*/*/receipt.json",
    "workflow/retired-artifacts.json",
    "knowledge/*/*/index.json",
    "knowledge/*/*/.skill-import.json",
    "knowledge/*/*/.production-import.json",
)


def _matches(path: Path, pattern: str) -> bool:
    """匹配路径层级，不能让单层星号匹配更深的归档或用户资产。"""
    patterns = Path(pattern).parts
    return len(path.parts) == len(patterns) and all(
        fnmatchcase(name, part) for name, part in zip(path.parts, patterns, strict=True)
    )


def _relative(path: Path, root: Path) -> Path:
    relative = path.absolute().relative_to(root.absolute())
    if ".." in relative.parts:
        raise ValueError("业务文档路径不能跨越数据目录")
    return relative


def manages(path: Path) -> bool:
    """知识正文、游戏配置和下载文件仍按真实文件读写。"""
    if database.offline_test_mode():
        return False
    try:
        relative = _relative(path, DATA_DIR)
    except ValueError:
        return False
    return any(_matches(relative, pattern) for pattern in MANAGED)


# 新调用点直接使用项目和回执的稳定键，保留现有 records.path 和原始 JSON。
# 其余仍由文件管理的资源及离线测试使用 Path，字符串只表示数据库主键。
type DocumentKey = str | Path


def project_key(store: Path, project_id: str) -> DocumentKey:
    """按项目 ID 定位文档，禁止让路径片段更改业务类型。"""
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", project_id):
        raise ValueError("无效的项目标识")
    relative = f"projects/{project_id}.json"
    return store / relative if database.offline_test_mode() else f"workflow/{relative}"


def receipt_key(store: Path, kind: str, scope: str, request_id: str) -> DocumentKey:
    """保留提交方隔离和原来的空字符分隔规则，重放时可命中已有的补源、分派回执。"""
    if kind not in {"awaiting_sources", "source", "routing", "h5"}:
        raise ValueError("无效的回执类型")
    digest = hashlib.sha256(f"{scope}\0{request_id}".encode()).hexdigest()
    directory = "awaiting_sources" if kind == "awaiting_sources" else f"submission_status/{kind}"
    relative = f"{directory}/{digest}.json"
    return store / relative if database.offline_test_mode() else f"workflow/{relative}"


def _database_key(ref: DocumentKey) -> str | None:
    """只有真实文件才返回空键。数据库错误和配置缺失均不得改读历史文件。"""
    if isinstance(ref, str):
        return ref
    return _relative(ref, DATA_DIR).as_posix() if manages(ref) else None


def _request_ids(project: dict) -> list[str]:
    """只索引提交和操作回执，不对含转义空字符的旧工程正文执行数据库 JSON 转换。"""
    records = [project.get("submission"), *(project.get("remote_operations") or [])]
    return sorted({entry["request_id"] for entry in records if isinstance(entry, dict)
                   and isinstance(entry.get("request_id"), str) and "\0" not in entry["request_id"]})


def _index_projects(db) -> None:
    """首次升级和历史导入只补缺失的投影，保留原始 JSON 字节和原有幂等摘要。"""
    rows = db.execute("SELECT path,body FROM records WHERE path LIKE 'workflow/projects/%.json' AND request_ids IS NULL")
    with db.cursor() as cursor:
        cursor.executemany("UPDATE records SET request_ids=%s WHERE path=%s",
                           ((_request_ids(project), key) for key, project in rows))


def setup(db) -> None:
    database.create_schema(db, SCHEMA)
    db.execute("""CREATE TABLE IF NOT EXISTS records (
        path TEXT PRIMARY KEY,
        body JSON NOT NULL
    )""")
    db.execute("CREATE INDEX IF NOT EXISTS records_path_prefix ON records(path text_pattern_ops)")
    db.execute("ALTER TABLE records ADD COLUMN IF NOT EXISTS request_ids text[]")
    _index_projects(db)
    db.execute("CREATE INDEX IF NOT EXISTS project_requests ON records USING gin(request_ids) WHERE request_ids IS NOT NULL")
    db.execute("CREATE TABLE IF NOT EXISTS database_use (name TEXT PRIMARY KEY)")


def activate(db) -> None:
    """正式后端开始写入后，旧数据导入器不能覆盖当前数据。"""
    db.execute("INSERT INTO database_use VALUES ('backend') ON CONFLICT DO NOTHING")


def _check_import_target(db) -> None:
    if db.execute("SELECT 1 FROM database_use WHERE name='backend'").fetchone():
        raise RuntimeError("目标数据库已经由后端启用，禁止用旧库覆盖")


def require_import_target() -> None:
    with database.connection(SCHEMA) as db:
        setup(db)
        _check_import_target(db)


@contextmanager
def _connection(*, writing=False):
    try:
        with database.connection(SCHEMA, workflow_write=writing) as db:
            yield db
    except database.DATABASE_ERRORS as error:
        raise OSError("业务文档数据库暂不可用，请稍后重试") from error


def read_bytes(path: DocumentKey) -> bytes:
    if (key := _database_key(path)) is None:
        return path.read_bytes()
    with _connection() as db:
        row = db.execute("SELECT body::text FROM records WHERE path=%s", (key,)).fetchone()
    if row is None:
        raise FileNotFoundError("业务记录不存在")
    return row[0].encode("utf-8")


def read(path: DocumentKey):
    return json.loads(read_bytes(path))


def exists(path: DocumentKey) -> bool:
    if (key := _database_key(path)) is None:
        return path.is_file()
    with _connection() as db:
        return db.execute("SELECT 1 FROM records WHERE path=%s", (key,)).fetchone() is not None


def write_bytes(path: DocumentKey, data: bytes) -> None:
    if (key := _database_key(path)) is not None:
        requests = _request_ids(json.loads(data)) if key.startswith("workflow/projects/") else None
        with _connection(writing=True) as db:
            db.execute("""INSERT INTO records(path,body,request_ids) VALUES (%s,%s::json,%s)
                ON CONFLICT(path) DO UPDATE SET body=excluded.body, request_ids=excluded.request_ids""",
                (key, data.decode("utf-8"), requests))
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, prefix=f".{path.name}.", delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(data)
            stream.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def _encode(value) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)


def write(path: DocumentKey, value) -> None:
    write_bytes(path, _encode(value).encode("utf-8"))


def create_imported_project(project: DocumentKey, record: dict, baseline: Path, source: dict) -> None:
    """新项目和原工程基线共同提交。标识冲突时不允许覆盖原有记录。"""
    project_id = _database_key(project)
    baseline_id = _database_key(baseline)
    if project_id is not None and baseline_id is not None:
        payload = (baseline_id, _encode(source), project_id, _encode(record), _request_ids(record))
        with _connection(writing=True) as db:
            db.execute("INSERT INTO records(path,body,request_ids) VALUES (%s,%s::json,NULL),(%s,%s::json,%s)", payload)
        return

    # 离线工程和位于数据目录外的原包沿用文件布局。仅撤销本次新建且确定未提交的基线。
    if exists(baseline) or exists(project):
        raise ValueError("导入项目标识已存在")
    write(baseline, source)
    try:
        write(project, record)
    except Exception:
        if not exists(project):
            delete(baseline, missing_ok=True)
        raise


def transaction_text(db, path: DocumentKey, *, for_update: bool = False) -> str:
    """在工作流事务里读取同一快照的项目文档。仅修改时锁行。"""
    table = sql.Identifier(SCHEMA, "records")
    query = sql.SQL("SELECT body::text FROM {} WHERE path=%s").format(table)
    if for_update:
        query += sql.SQL(" FOR UPDATE")
    row = db.execute(query, (_database_key(path),)).fetchone()
    if row is None:
        raise FileNotFoundError("业务记录不存在")
    return row[0]


@contextmanager
def edit(path: DocumentKey, db):
    """用调用方的工作流事务锁定最新项目。只回写确有变化的文档，不覆盖并发修改。"""
    original = read_bytes(path).decode("utf-8") if db is None else transaction_text(db, path, for_update=True)
    value = json.loads(original)
    yield value
    updated = json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)
    if updated != original:
        if db is None:
            write_bytes(path, updated.encode("utf-8"))
        else:
            key = _database_key(path)
            table = sql.Identifier(SCHEMA, "records")
            db.execute(sql.SQL("UPDATE {} SET body=%s::json,request_ids=%s WHERE path=%s").format(table),
                       (updated, _request_ids(value), key))


def delete(path: DocumentKey, *, missing_ok: bool = False) -> None:
    if (key := _database_key(path)) is None:
        path.unlink(missing_ok=missing_ok)
        return
    with _connection(writing=True) as db:
        result = db.execute("DELETE FROM records WHERE path=%s", (key,))
        if not result.rowcount and not missing_ok:
            raise FileNotFoundError("业务记录不存在")


def _prefix(directory: Path, pattern: str) -> str | None:
    if not manages(directory / pattern):
        return None
    return _relative(directory, DATA_DIR).as_posix() + "/"


def _at(directory: Path, prefix: str, key: str, pattern: str) -> Path | None:
    relative = Path(key.removeprefix(prefix))
    return directory / relative if _matches(relative, pattern) else None


def _like_prefix(prefix: str) -> str:
    """只有追加的百分号是通配符，目录名里的下划线和百分号按字面匹配。"""
    return prefix.replace("\\", "\\\\").replace("_", "\\_").replace("%", "\\%") + "%"


def paths(directory: Path, pattern: str = "*.json") -> list[Path]:
    """数据库路径仅用于后续记录查找；它不是磁盘文件。"""
    prefix = _prefix(directory, pattern)
    if prefix is None:
        return list(directory.glob(pattern))
    with _connection() as db:
        records = db.execute("SELECT path FROM records WHERE path LIKE %s ORDER BY path", (_like_prefix(prefix),))
        return [path for (key,) in records if (path := _at(directory, prefix, key, pattern))]


def request_candidates(directory: Path, request_id: str):
    """按带引号的请求标识预筛文档。调用方还要核对具体字段、调用范围和请求摘要。"""
    prefix = _prefix(directory, "*.json")
    literal = json.dumps(request_id)
    if prefix is None:
        for path in directory.glob("*.json"):
            try:
                raw = path.read_bytes()
            except FileNotFoundError:
                # 自然语言预查期间用户可能正在删除其他项目。
                continue
            if literal.encode("ascii") in raw or b"\\u00" in raw:
                yield path, json.loads(raw)
        return
    # 持久项目按请求标识定位候选，调用方仍按真实收据核验身份和参数。
    with _connection() as db:
        rows = db.execute("""
            SELECT path,body FROM records WHERE path LIKE %s AND request_ids @> %s::text[] ORDER BY path
        """, (_like_prefix(prefix), [request_id])).fetchall()
    for key, body in rows:
        if path := _at(directory, prefix, key, "*.json"):
            yield path, body


def find_project_request(store: Path, scope: str, request_id: str) -> dict | None:
    """转义过的历史请求也需核对真实字段和提交方，不能只依据正文命中。"""
    for _, record in request_candidates(store / "projects", request_id):
        previous = record.get("submission") or {}
        if (previous.get("scope"), previous.get("request_id")) == (scope, request_id):
            return record
    return None


def _rows(prefix: str, fields: tuple[str, ...]):
    """批量查询只返回需要的字段，离开事务后再组装业务视图。"""
    with _connection() as db:
        if fields:
            # PostgreSQL 可保存转义的空字符，但无法对这种历史 JSON 使用字段运算。
            # 仅这些文档交由 Python 取字段，避免一条旧需求阻塞所有项目。
            return db.execute("""
                SELECT path, CASE WHEN strpos(body::text, %s) > 0 THEN body ELSE
                    (SELECT coalesce(json_object_agg(key, value), '{}'::json)
                     FROM json_each(body) WHERE key = ANY(%s::text[]))
                END FROM records WHERE path LIKE %s ORDER BY path
            """, (r"\u0000", list(fields), _like_prefix(prefix))).fetchall()
        return db.execute("SELECT path,body FROM records WHERE path LIKE %s ORDER BY path",
                          (_like_prefix(prefix),)).fetchall()


def read_projects(store: Path, *, fields: tuple[str, ...] = ()) -> dict[str, dict]:
    """按 ID 返回项目，保留原有路径命名，忽略其他目录或嵌套归档。"""
    if database.offline_test_mode():
        return {path.stem: body for path, body in read_all(store / "projects", fields=fields).items()}
    prefix = "workflow/projects/"
    result = {}
    for key, body in _rows(prefix, fields):
        name = key.removeprefix(prefix)
        if "/" not in name and name.endswith(".json"):
            result[name.removesuffix(".json")] = _select_fields(body, fields)
    return result


def _select_fields(body: dict, fields: tuple[str, ...]) -> dict:
    # 旧记录包含空字符时，由 Python 完成同样的字段筛选。
    return {name: body[name] for name in fields if name in body} if fields else body


def read_all(directory: Path, pattern: str = "*.json", *, fields: tuple[str, ...] = ()) -> dict[Path, dict]:
    """同一条查询取得目录内的路径及正文，避免列举后再逐条取回文档。"""
    prefix = _prefix(directory, pattern)
    if prefix is None:
        return {path: _select_fields(read(path), fields) for path in directory.glob(pattern)}
    return {path: _select_fields(body, fields) for key, body in _rows(prefix, fields)
            if (path := _at(directory, prefix, key, pattern))}


def find_pipeline(directory: Path, plan_id: str, allowed: set[str] | None) -> dict | None:
    """计划标识不同于项目主键，按授权范围找出对应项目。"""
    prefix = _prefix(directory, "*.json")
    if prefix is None:
        files = directory.glob("*.json") if allowed is None else (directory / f"{item}.json" for item in allowed)
        for path in files:
            try:
                project = read(path)
            except FileNotFoundError:
                continue
            if (project.get("pipeline") or {}).get("id") == plan_id:
                return project
        return None
    paths = None if allowed is None else [f"{prefix}{item}.json" for item in allowed]
    with _connection() as db:
        # 仅含转义空字符的旧记录需跳过数据库 JSON 字段运算，交给 Python 复核。
        rows = db.execute("""
            SELECT path, body FROM records WHERE path LIKE %s
              AND (%s::text[] IS NULL OR path = ANY(%s::text[]))
              AND CASE WHEN strpos(body::text, %s) > 0 THEN true ELSE body->'pipeline'->>'id' = %s END
            ORDER BY path
        """, (_like_prefix(prefix), paths, paths, r"\u0000", plan_id))
        for key, project in rows:
            if _at(directory, prefix, key, "*.json") and (project.get("pipeline") or {}).get("id") == plan_id:
                return project
    return None


def migrate(root: Path) -> dict:
    """只在切换前的目标库运行，一次提交并按键和内容校验原始字节。"""
    source = {}
    for pattern in MANAGED:
        for path in root.glob(pattern):
            relative = path.relative_to(root)
            if any(part.is_symlink() for part in (path, *path.parents) if part.is_relative_to(root)):
                raise ValueError(f"业务文档迁移遇到符号链接：{relative}")
            content = path.read_bytes().decode("utf-8")
            json.loads(content)
            source[relative.as_posix()] = content
    with database.connection(SCHEMA) as db:
        setup(db)
        # 直接运行文档导入时也要保护已启用库，校验和替换位于同一事务。
        db.execute("LOCK TABLE database_use IN SHARE MODE")
        _check_import_target(db)
        db.execute("TRUNCATE records")
        with db.cursor() as cursor:
            cursor.executemany("INSERT INTO records(path,body) VALUES(%s,%s::json)", sorted(source.items()))
        _index_projects(db)
        actual = dict(db.execute("SELECT path,body::text FROM records"))
        if actual != source:
            raise RuntimeError("迁移后业务文档内容与原件不一致")
    return {"documents": len(source)}
