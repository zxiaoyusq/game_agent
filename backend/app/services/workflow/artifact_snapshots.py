"""产物元数据与美术快照。逻辑路径用于交接，不用作美术快照的写入地址。"""

import hashlib
import mimetypes
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import BinaryIO
from uuid import NAMESPACE_URL, uuid4, uuid5

from app.services.workflow.workspace import checked_child


def artifact_record(run_id: str, name: str, stored_path: str, size: int, digest: str,
                    provenance: str, *, identifier: str | None = None) -> dict:
    """预览和阶段归档共用原有的文件类型、链接与元数据契约。"""
    identifier = identifier or uuid4().hex
    path = Path(name)
    mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
    kind = "image" if mime.startswith("image/") else "text" if (
        mime.startswith("text/") or path.suffix in {".json", ".ts", ".js", ".md"}
    ) else "file"
    return {"id": identifier, "name": path.name, "path": name, "stored_path": stored_path,
            "kind": kind, "size": size, "sha256": digest, "provenance": provenance,
            "url": f"/api/workflow/artifacts/{run_id}/{identifier}"}


def art_snapshot(base: Path, run_id: str, name: str, digest: str, source: BinaryIO, provenance: str) -> dict:
    """只把哈希一致的完整字节发布到运行私有目录；同路径的每个版本都有稳定标识。"""
    identifier = uuid5(NAMESPACE_URL, f"{run_id}/{name}/{digest}").hex
    stored_path = f".art-snapshots/{digest}/{Path(name).name}"
    target = checked_child(base, stored_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        # 命中预览副本也要核验本次交接的输入，不能拿旧扫描结果冒充此刻的工作区版本。
        if hashlib.file_digest(source, "sha256").hexdigest() != digest:
            raise ValueError("美术产物在归档期间发生变化，快照哈希不匹配")
    else:
        # 先写临时文件再独占建立目录项。崩溃或复制期间工作区改变，均不会留下可下载的半张图。
        with NamedTemporaryFile(dir=target.parent) as temporary:
            actual = hashlib.sha256()
            while chunk := source.read(1024 * 1024):
                actual.update(chunk)
                temporary.write(chunk)
            if actual.hexdigest() != digest:
                raise ValueError("美术产物在归档期间发生变化，快照哈希不匹配")
            temporary.flush()
            try:
                os.link(temporary.name, target)
            except FileExistsError:
                pass  # 并发创建者也须通过下面的完整性检查，不能覆盖已有快照。
            else:
                return artifact_record(run_id, name, stored_path, temporary.tell(), digest, provenance,
                                       identifier=identifier)
    with target.open("rb") as existing:
        if hashlib.file_digest(existing, "sha256").hexdigest() != digest:
            raise ValueError("已有美术快照哈希不匹配，拒绝复用或覆盖")
    return artifact_record(run_id, name, stored_path, target.stat().st_size, digest, provenance, identifier=identifier)


def merge_art_previews(previous: list[dict], collected: list[dict], *, passed: bool) -> list[dict]:
    """只提升此次成功归档的同版本；已发过链接的其他候选仍可按原 ID 下载。"""
    previews = {(item["path"], item["sha256"]): item for item in previous if "preview" in item}
    if not previews:
        return collected
    result = []
    for item in collected:
        preview = previews.pop((item["path"], item["sha256"]), None)
        result.append({**preview, "preview": not passed} if preview else item)
    return [*result, *({**item, "preview": True} for item in previews.values())]
