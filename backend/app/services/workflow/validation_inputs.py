"""保存验证使用的逐文件哈希；事件仍只引用总指纹，不把游戏内容或长清单送入模型。"""

import json
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

from app.services.workflow.workspace import fingerprint_snapshot, source_snapshot


def record_source_fingerprint(workspace: Path, directory: Path | None) -> str:
    """同一运行多次验证相同输入时共用一份私有清单，沿用历史指纹算法。"""
    entries = source_snapshot(workspace)
    digest = fingerprint_snapshot(entries)
    if directory is None:
        return digest
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{digest}.json"
    if not target.exists():
        # 临时文件关好再原子替换，中断或两个命令同时验证均不会留下半份清单。
        with NamedTemporaryFile(dir=directory, delete=False) as temporary:
            path = Path(temporary.name)
        try:
            path.write_text(json.dumps(entries, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            path.replace(target)
        finally:
            path.unlink(missing_ok=True)
    return digest


def describe_source_changes(directory: Path | None, digest: str | None, current: dict[str, str]) -> str:
    """只报告可用旧指纹独立复核的路径；旧版本只留总哈希时不推测变更文件。"""
    if not directory or not digest or not re.fullmatch(r"[0-9a-f]{64}", digest):
        return ""
    manifest = directory / f"{digest}.json"
    try:
        previous = json.loads(manifest.read_bytes())
        if not isinstance(previous, dict) or fingerprint_snapshot(previous) != digest:
            return ""
    except (OSError, ValueError):
        return ""
    changed = []
    for name in sorted(current.keys() | previous.keys()):
        if current.get(name) != previous.get(name):
            if name not in previous:
                kind = "新增"
            elif name not in current:
                kind = "删除"
            else:
                kind = "修改"
            changed.append(f"{kind} {name}")
    if not changed:
        return ""
    return f"。共 {len(changed)} 个文件变化：" + "、".join(changed[:8])
