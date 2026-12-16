"""知识库的正文保存在分类目录，元数据写入 PostgreSQL 业务文档。

分类键沿用 knowledge/<module>/<category>/index.json，正文和媒体按文件夹组织。
扫描磁盘时只合并正文变化，保留人工标题、标签、摘要和目录说明。
"""

from __future__ import annotations

import hashlib
import logging
import mimetypes
import os
import re
import shutil
import uuid
from collections.abc import Callable
from datetime import datetime
from functools import wraps
from pathlib import Path
from typing import List, NamedTuple, Optional

from app.config import KB_MODULE_CATEGORIES, KNOWLEDGE_DIR
from app.models.knowledge import KbFolder, KbItem
from app.services import knowledge_index
from app.services.knowledge_index import CategoryIndex, KnowledgeIndexError

logger = logging.getLogger(__name__)


# ---- 常量 -----------------------------------------------------------------

# 文件夹相对路径深度上限，超出会拒绝创建（磁盘扫描时同样按此截断）
MAX_FOLDER_DEPTH = 4
# Skill 包含模块、资源和示例等多级目录，单独放宽限制以完整展示原始包。
SKILL_MAX_FOLDER_DEPTH = 8

# 文件夹每段名字允许的字符：中英文 / 数字 / 下划线 / 连字符 / 点 / 空格
_FOLDER_SEG_RE = re.compile(r"^[0-9A-Za-z_.\-一-龥 ]{1,64}$")

# 同步时直接忽略的文件名（与隐藏文件一并跳过）
_SYNC_IGNORE_NAMES = {"index.json", ".DS_Store", "Thumbs.db"}

# 同步时直接忽略的目录名
_SYNC_IGNORE_DIRS = {"__pycache__", ".git"}

# 用于识别"由本服务上传"的文件名前缀：<32 hex>__<rest>
_STORED_NAME_RE = re.compile(r"^([0-9a-fA-F]{32})__(.+)$")


# ---- 通用工具 -------------------------------------------------------------

def _now_iso() -> str:
    """返回带时区的 ISO 时间字符串，便于前端直接展示。"""
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _validate_module_category(module: str, category: str) -> None:
    """校验模块与分类是否合法，避免目录越权。"""
    allowed = KB_MODULE_CATEGORIES.get(module)
    if allowed is None:
        raise ValueError(f"未知模块：{module}")
    if category not in allowed:
        raise ValueError(f"模块 {module} 下无分类：{category}")


def category_directory(module: str, category: str) -> Path:
    """返回某模块某分类的物理目录，并确保存在。"""
    _validate_module_category(module, category)
    target = KNOWLEDGE_DIR / module / category
    target.mkdir(parents=True, exist_ok=True)
    return target


def _index_path(module: str, category: str) -> Path:
    """返回该分类的索引键，交由文档服务解析。"""
    return category_directory(module, category) / "index.json"


def _folder_depth_limit(module: Optional[str]) -> int:
    """返回模块的目录层级限制，普通知识库保持原有上限。"""
    return SKILL_MAX_FOLDER_DEPTH if module == "skill" else MAX_FOLDER_DEPTH


def _safe_folder_path(path: str, module: Optional[str] = None) -> str:
    """把外部传入的 folder 路径标准化为安全的相对路径。

    规则：
    - 允许空串 ""，表示根目录
    - 用 / 分隔，禁止 \\、绝对路径前缀、.. 段
    - 每段必须匹配 _FOLDER_SEG_RE
    - 普通模块最多 4 层，Skill 模块最多 8 层
    返回值是规整后的字符串（无前后斜杠），不会包含连续斜杠。
    """
    if path is None:
        return ""
    raw = str(path).strip()
    if not raw:
        return ""
    raw = raw.replace("\\", "/").strip("/")
    segs = [s for s in raw.split("/") if s]
    if not segs:
        return ""
    depth_limit = _folder_depth_limit(module)
    if len(segs) > depth_limit:
        raise ValueError(
            f"文件夹层级过深（最多 {depth_limit} 级，收到 {len(segs)} 级）"
        )
    for s in segs:
        if s in {".", ".."}:
            raise ValueError(f"文件夹名包含非法段：{s}")
        if not _FOLDER_SEG_RE.match(s):
            raise ValueError(f"文件夹名含非法字符：{s}")
    return "/".join(segs)


def category_transaction(module: str, category: str):
    """读改写、磁盘同步、种子导入共享同一个分类锁，其他分类可以并行。"""
    return knowledge_index.lock_directory(category_directory(module, category))


def _locked_category(function):
    """每个入口在读取原索引之前取得锁，直到文件与索引更新都完成才释放。"""
    @wraps(function)
    def locked(module, category, *args, **kwargs):
        with category_transaction(module, category):
            return function(module, category, *args, **kwargs)
    return locked


# ---- 磁盘 → index 同步 ----------------------------------------------------

# 指纹只用于跳过重复合并。每次都校验最新索引并检查目录，兼顾其他进程的编辑和手工放入的文件。
_sync_cache: dict[tuple[str, str], int] = {}


class _DiskScan(NamedTuple):
    """同一次遍历的指纹和文件状态，合并时无需再访问磁盘。"""

    signature: int
    folders: list[tuple[str, os.stat_result]]
    files: list[tuple[str, str, os.stat_result]]


def _raise_scan_error(error: OSError) -> None:
    """不能用部分可读的目录树重建索引，否则暂时无法访问的条目会丢失人工元数据。"""
    raise error


def _scan_disk(module: str, category: str) -> _DiskScan:
    """按固定顺序收集目录、文件及指纹。目录枚举或文件状态读取失败时停止整次同步。"""
    base = category_directory(module, category)
    depth_limit = _folder_depth_limit(module)
    signature = hash(base)
    folders = []
    entries = []
    for root, dirs, files in os.walk(base, onerror=_raise_scan_error):
        parent = Path(root)
        relative = parent.relative_to(base)
        folder = relative.as_posix() if relative.parts else ""
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d not in _SYNC_IGNORE_DIRS)
        if len(relative.parts) == depth_limit:
            for name in dirs:
                logger.warning("知识库同步：跳过超过 %d 层的文件夹：%s/%s/%s/%s",
                               depth_limit, module, category, folder, name)
            dirs.clear()

        # 索引替换会改变根目录时间，不应因此触发下一次写回。
        if folder:
            if not _FOLDER_SEG_RE.match(parent.name):
                logger.warning("知识库同步：文件夹名称含特殊字符：%s/%s/%s", module, category, folder)
            stat = parent.stat()
            folders.append((folder, stat))
            signature = hash((signature, folder, stat.st_mtime_ns))

        for name in sorted(files):
            if name.startswith(".") or name in _SYNC_IGNORE_NAMES:
                continue
            stat = (parent / name).stat()
            entries.append((folder, name, stat))
            signature = hash((signature, folder, name, stat.st_size, stat.st_mtime_ns))
    return _DiskScan(signature, folders, entries)


def _file_time(timestamp: float) -> str:
    """统一使用带本地时区的秒级时间，和上传接口保持一致。"""
    return datetime.fromtimestamp(timestamp).astimezone().isoformat(timespec="seconds")


def _merge_index(module: str, category: str, previous: CategoryIndex, scan: _DiskScan) -> CategoryIndex:
    """目录和文件以本次扫描为准，只从同路径旧记录继承业务字段和创建时间。"""
    old_folders = {f.path: f for f in previous.folders}
    folders = []
    for path, stat in scan.folders:
        old = old_folders.get(path)
        folders.append(KbFolder(
            path=path,
            name=path.rsplit("/", 1)[-1],
            desc=old.desc if old else "",
            created_at=old.created_at if old else _file_time(stat.st_ctime),
            updated_at=_file_time(stat.st_mtime),
        ))
    folders.sort(key=lambda f: f.path)

    old_items = {(it.folder, it.stored_name): it for it in previous.items}
    items = []
    for folder, name, stat in scan.files:
        existing = old_items.get((folder, name))
        match = _STORED_NAME_RE.match(name)
        filename = match.group(2) if match else name
        if existing:
            item_id = existing.id
        elif match:
            item_id = match.group(1).lower()
        else:
            # 手工放入的文件没有上传编号，沿用相对路径生成稳定 ID。
            key = f"{folder}/{name}" if folder else name
            item_id = hashlib.md5(key.encode("utf-8")).hexdigest()
        items.append(KbItem(
            id=item_id,
            module=module,
            category=category,
            folder=folder,
            title=existing.title if existing and existing.title else _stem(filename),
            tags=existing.tags if existing else [],
            summary=existing.summary if existing else "",
            filename=filename,
            stored_name=name,
            size=stat.st_size,
            content_type=(existing.content_type if existing else "") or mimetypes.guess_type(filename)[0] or "",
            created_at=existing.created_at if existing else _file_time(stat.st_ctime),
            updated_at=_file_time(stat.st_mtime),
        ))
    return CategoryIndex(items=items, folders=folders)


def _merge_if_changed(
    module: str, category: str, previous: CategoryIndex, *, force: bool = False,
) -> tuple[CategoryIndex, int]:
    """磁盘和已登记数量均未变化时复用刚校验的索引。导入时始终合并，避免漏掉文案更新。"""
    scan = _scan_disk(module, category)
    if (
        not force
        and _sync_cache.get((module, category)) == scan.signature
        and len(previous.items) == len(scan.files)
        and len(previous.folders) == len(scan.folders)
    ):
        return previous, scan.signature
    return _merge_index(module, category, previous, scan), scan.signature


@_locked_category
def sync_category(
    module: str,
    category: str,
    *,
    update_metadata: Callable[[CategoryIndex], None] | None = None,
) -> CategoryIndex:
    """同步分类并返回条目和文件夹。导入方可在同一把锁内补齐元数据，最后只提交一次。"""
    previous = knowledge_index.read_index(_index_path(module, category))
    current, signature = _merge_if_changed(module, category, previous, force=update_metadata is not None)
    if update_metadata is not None:
        update_metadata(current)
    if current != previous:
        _write_index(module, category, current.items, current.folders)
    # 只有完整扫描、补齐文案并提交成功后，才能复用这次指纹。
    _sync_cache[(module, category)] = signature
    return current


def _index_for_update(module: str, category: str) -> CategoryIndex:
    """增删操作已持有分类锁。合并磁盘变化和本次增删后一起提交，避免写入中间版本。"""
    previous = knowledge_index.read_index(_index_path(module, category))
    current, _ = _merge_if_changed(module, category, previous)
    return current


def _read_index(module: str, category: str) -> list[KbItem]:
    """列出分类条目，并识别手工放入的文件。"""
    return sync_category(module, category).items


def _read_folders(module: str, category: str) -> list[KbFolder]:
    """列出分类文件夹，包含新建的空目录。"""
    return sync_category(module, category).folders


def _write_index(
    module: str,
    category: str,
    items: List[KbItem],
    folders: List[KbFolder],
) -> None:
    """把条目和文件夹一并写回分类索引。"""
    path = _index_path(module, category)
    payload = {
        "items": [it.model_dump() for it in items],
        "folders": [f.model_dump() for f in folders],
    }
    knowledge_index.write_payload(path, payload)
    _sync_cache.pop((module, category), None)


def _safe_filename(name: str) -> str:
    """把上传文件名清洗成相对安全的形式，去掉路径分隔符等危险字符。

    只保留：中英文、数字、下划线、点、连字符、空格。其余替换为下划线。
    """
    # 取 basename 防止用户传 ../foo
    name = os.path.basename(name or "").strip()
    if not name:
        return "untitled"
    return re.sub(r"[^0-9A-Za-z_.\-一-龥 ]+", "_", name)


def _stem(filename: str) -> str:
    """取文件名（不含扩展名）作为默认标题。"""
    base = os.path.basename(filename)
    stem, _ext = os.path.splitext(base)
    return stem or base


def _resolved_file_path(module: str, category: str, item: KbItem) -> Path:
    """根据 item 的 folder + stored_name 算出实际物理路径。"""
    base = category_directory(module, category)
    if item.folder:
        return base / item.folder / item.stored_name
    return base / item.stored_name


# ---- 对外接口：条目 -------------------------------------------------------

def list_items(
    module: Optional[str] = None,
    category: Optional[str] = None,
    folder: Optional[str] = None,
) -> List[KbItem]:
    """列出条目。
    - 不传参：返回所有模块所有分类的全部条目
    - 仅传 module：返回该模块下全部分类的条目
    - 同时传 module + category：返回单个分类
    - folder：可选过滤；不传等同 None（所有文件夹），传 "" 表示仅根目录，
      传 "design/character" 表示仅该 folder 直属（不递归子文件夹）
    """
    results: List[KbItem] = []
    if module is None:
        modules_to_scan = list(KB_MODULE_CATEGORIES.keys())
    else:
        if module not in KB_MODULE_CATEGORIES:
            raise ValueError(f"未知模块：{module}")
        modules_to_scan = [module]

    # folder 过滤前先做合法性校验
    folder_filter: Optional[str]
    if folder is None:
        folder_filter = None
    else:
        folder_filter = _safe_folder_path(folder, module)

    for m in modules_to_scan:
        cats = KB_MODULE_CATEGORIES[m]
        if category is not None:
            if category not in cats:
                raise ValueError(f"模块 {m} 下无分类：{category}")
            cats = [category]
        for c in cats:
            for it in _read_index(m, c):
                if folder_filter is not None and it.folder != folder_filter:
                    continue
                results.append(it)

    # 按更新时间倒序，最近上传的排前面
    results.sort(key=lambda it: it.updated_at, reverse=True)
    return results


def get_item(module: str, category: str, item_id: str) -> Optional[KbItem]:
    """获取单条元信息，找不到返回 None。"""
    for it in _read_index(module, category):
        if it.id == item_id:
            return it
    return None


def get_item_with_path(module: str, category: str, item_id: str) -> tuple[KbItem, Path] | None:
    """一次查询同时取得原文件和下载所需的文件名、类型，缺失时返回空。"""
    item = get_item(module, category, item_id)
    if item is None:
        return None
    path = _resolved_file_path(module, category, item)
    return (item, path) if path.exists() else None


def get_raw_path(module: str, category: str, item_id: str) -> Optional[Path]:
    """返回原始物料文件的物理路径，找不到则 None。"""
    result = get_item_with_path(module, category, item_id)
    return result[1] if result else None


@_locked_category
def create_item(
    module: str,
    category: str,
    *,
    filename: str,
    file_bytes: bytes,
    title: Optional[str] = None,
    tags: Optional[List[str]] = None,
    summary: str = "",
    content_type: str = "",
    folder: str = "",
) -> KbItem:
    """先验证旧索引，保存原文件后一次提交新条目和自动补建的各级目录。"""
    folder_path = _safe_folder_path(folder, module)
    current = _index_for_update(module, category)
    target_dir = category_directory(module, category)
    if folder_path:
        existing_paths = {f.path for f in current.folders}
        now = _now_iso()
        relative = ""
        for segment in folder_path.split("/"):
            relative = f"{relative}/{segment}" if relative else segment
            target_dir = target_dir / segment
            if relative not in existing_paths:
                target_dir.mkdir(exist_ok=True)
                current.folders.append(KbFolder(path=relative, name=segment, created_at=now, updated_at=now))

    # 先扫目录再写文件，避免新文件被自动发现并重复登记。
    safe_name = _safe_filename(filename)
    item_id = uuid.uuid4().hex
    stored_name = f"{item_id}__{safe_name}"
    target_path = target_dir / stored_name
    target_path.write_bytes(file_bytes)

    # 上传方未带 content_type 时，按扩展名兜底；
    # 这一步对 PNG/JPG/MP4 等很关键，否则浏览器拿到 octet-stream 不会内联渲染
    final_ct = content_type or mimetypes.guess_type(safe_name)[0] or ""

    now = _now_iso()
    item = KbItem(
        id=item_id,
        module=module,
        category=category,
        folder=folder_path,
        title=(title or _stem(safe_name)).strip() or _stem(safe_name),
        tags=tags or [],
        summary=summary or "",
        filename=safe_name,
        stored_name=stored_name,
        size=len(file_bytes),
        content_type=final_ct,
        created_at=now,
        updated_at=now,
    )

    current.items.append(item)
    _write_index(module, category, current.items, current.folders)
    return item


@_locked_category
def delete_item(module: str, category: str, item_id: str) -> bool:
    """删除条目：先删物理文件再更新索引；找不到返回 False。"""
    current = _index_for_update(module, category)
    target = next((it for it in current.items if it.id == item_id), None)
    if target is None:
        return False

    # 已被外部删除的文件允许清理。其他错误保留索引，避免下次扫描用默认标题恢复失败的删除。
    _resolved_file_path(module, category, target).unlink(missing_ok=True)

    new_items = [it for it in current.items if it.id != item_id]
    _write_index(module, category, new_items, current.folders)
    return True


# ---- 对外接口：文件夹 -----------------------------------------------------

def list_folders(module: str, category: str) -> List[KbFolder]:
    """列出某分类下所有已登记的文件夹（按 path 字典序）。"""
    _validate_module_category(module, category)
    folders = _read_folders(module, category)
    folders.sort(key=lambda f: f.path)
    return folders


@_locked_category
def create_folder(
    module: str,
    category: str,
    *,
    path: str,
    desc: str = "",
) -> KbFolder:
    """登记一个文件夹。父级必须已存在（除非本次创建的是顶层目录）。

    路径规则见 _safe_folder_path：仅允许 [A-Za-z0-9_.\\- 中文]，每段 ≤64 字符，
    普通模块最多 4 层、Skill 最多 8 层。重名直接 400。
    """
    _validate_module_category(module, category)
    folder_path = _safe_folder_path(path, module)
    if not folder_path:
        raise ValueError("文件夹路径不能为空")

    current = _index_for_update(module, category)
    existing_paths = {f.path for f in current.folders}
    if folder_path in existing_paths:
        raise ValueError(f"文件夹已存在：{folder_path}")

    # 父级若非根，必须已注册
    parent_segs = folder_path.split("/")[:-1]
    if parent_segs:
        parent_path = "/".join(parent_segs)
        if parent_path not in existing_paths:
            raise ValueError(f"上级文件夹不存在：{parent_path}")

    # 物理目录提前建好，便于上传时直接落盘
    (category_directory(module, category) / folder_path).mkdir(parents=True, exist_ok=True)

    now = _now_iso()
    leaf = folder_path.split("/")[-1]
    folder = KbFolder(path=folder_path, name=leaf, desc=desc or "", created_at=now, updated_at=now)
    current.folders.append(folder)
    _write_index(module, category, current.items, current.folders)
    return folder


@_locked_category
def delete_folder(module: str, category: str, *, path: str) -> bool:
    """删除文件夹（递归）。

    会同时删除该文件夹下所有后代子文件夹与文件——前端在调用前已做二次确认，
    这里不再因为"非空"而拒绝，避免用户为了删一个嵌套目录要先一层层手动清空。
    """
    _validate_module_category(module, category)
    folder_path = _safe_folder_path(path, module)
    if not folder_path:
        raise ValueError("文件夹路径不能为空")

    current = _index_for_update(module, category)
    target = next((f for f in current.folders if f.path == folder_path), None)
    if target is None:
        return False

    # 计算"待清理"前缀：folder_path 本身 + 任何以 "folder_path/" 开头的后代
    prefix = folder_path + "/"

    def _under_target(p: str) -> bool:
        return p == folder_path or p.startswith(prefix)

    # 1) 物理目录：rmtree 一并清掉文件夹下所有文件 + 子目录（不存在则跳过）
    fs_dir = category_directory(module, category) / folder_path
    if fs_dir.exists():
        # 出错时保留该目录的元数据，允许使用者修复权限后重试。
        shutil.rmtree(fs_dir)

    # 2) 索引：剔除该文件夹及其后代登记的 folders 和 items
    new_folders = [f for f in current.folders if not _under_target(f.path)]
    new_items = [it for it in current.items if not _under_target(it.folder)]

    _write_index(module, category, new_items, new_folders)
    return True


# ---- 对外接口：按文件夹读取资料及元信息 ---------------------

def list_items_under_folder(
    module: str,
    category: str,
    folder: str,
) -> List[KbItem]:
    """递归列出某 folder 下所有文件（含子文件夹中的文件）。

    folder == "" 视为分类根目录（递归整个分类），与"选根目录"语义一致。
    返回按 (folder, updated_at) 排序，便于提示词阅读。
    """
    _validate_module_category(module, category)
    folder_path = _safe_folder_path(folder, module)
    items = _read_index(module, category)
    out: List[KbItem] = []
    prefix = folder_path + "/" if folder_path else ""
    for it in items:
        if folder_path == "":
            out.append(it)
        elif it.folder == folder_path or it.folder.startswith(prefix):
            out.append(it)
    out.sort(key=lambda it: (it.folder, it.updated_at))
    return out


def get_folder(module: str, category: str, path: str) -> Optional[KbFolder]:
    """按 path 取单个 folder 元信息，找不到返回 None。"""
    folder_path = _safe_folder_path(path, module)
    if not folder_path:
        return None
    for f in _read_folders(module, category):
        if f.path == folder_path:
            return f
    return None
