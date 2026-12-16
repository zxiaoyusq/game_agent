"""分类索引的互斥、完整性校验与原子落盘，供知识库和资料导入共用。"""

import fcntl
import json
import os
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path

from pydantic import BaseModel

from app.models.knowledge import KbFolder, KbItem
from app.services import documents


class KnowledgeIndexError(ValueError):
    """已有索引不能安全合并时保留原件，等待管理员修复。"""


class CategoryIndex(BaseModel):
    """完整分类索引。两张列表都必须存在，缺失任意一张都不能写回。"""

    items: list[KbItem]
    folders: list[KbFolder]


_held = threading.local()


@contextmanager
def lock_directory(directory: Path):
    """锁住分类目录的稳定 inode。其他线程和独立导入进程使用同一把操作系统锁。"""
    # 同一线程的上传或导入会调用内部读取，必须重入，否则会等待自己持有的独立 fd。
    key = (os.getpid(), directory.absolute())
    active = getattr(_held, "directories", ())
    if key in active:
        yield
        return

    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        _held.directories = (*active, key)
        try:
            yield
        finally:
            _held.directories = active
    finally:
        os.close(fd)


def read_index(path: Path) -> CategoryIndex:
    """只有确实缺少索引时允许从磁盘初始化。禁止把截断文件或残缺条目当成空库。"""
    try:
        content = documents.read_bytes(path)
    except FileNotFoundError:
        return CategoryIndex(items=[], folders=[])
    try:
        # 直接返回校验后的模型，避免调用方再次读取和逐条解析同一份索引。
        return CategoryIndex.model_validate_json(content)
    except ValueError as error:
        raise KnowledgeIndexError(
            f"知识库 {path.parent.parent.name}/{path.parent.name} 的 index.json 损坏，已停止写回。请修复或从备份恢复原索引。"
        ) from error


def replace_bytes(path: Path, content: bytes) -> None:
    """先写同目录隐藏临时文件并同步，成功后原子替换，不让读者看见截断文件。"""
    if documents.manages(path):
        documents.write_bytes(path, content)
        return
    fd, name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            # 由管理脚本维护的索引可能带有组读权限，替换已有文件时沿用其模式。
            try:
                mode = path.stat(follow_symlinks=False).st_mode
            except FileNotFoundError:
                pass
            else:
                os.fchmod(stream.fileno(), mode & 0o777)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(name, path)
        # 同步目录项，确保成功返回后重启也能找到刚替换的索引。
        directory_fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    finally:
        Path(name).unlink(missing_ok=True)


def write_payload(path: Path, value: dict) -> None:
    """索引与导入清单使用相同的提交方式，保留中文便于人工审阅和恢复。"""
    replace_bytes(path, json.dumps(value, ensure_ascii=False, indent=2).encode("utf-8"))
