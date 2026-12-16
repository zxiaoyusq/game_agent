"""原工程逐文件基线的选取、上游来源核对和工作区差异。"""

from __future__ import annotations

import hashlib
import os
from pathlib import Path, PurePosixPath

from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.import_archive import RESERVED_DIRS, SKIP_DIRS


def selected_files(files: list[dict], project_root: str) -> dict[str, str]:
    """解压和冻结基线使用同一份相对路径清单，平台目录不能被原包占用。"""
    prefix = project_root + "/" if project_root else ""
    selected = {item["path"][len(prefix):]: item["sha256"] for item in files if item["path"].startswith(prefix)}
    if any(PurePosixPath(name).parts[0] in RESERVED_DIRS for name in selected):
        raise ValueError("原工程占用了平台保留目录 workflow/evidence/releases/.game-agent，请先调整包内目录")
    return selected


def verify_mapping(files: list[dict], baseline: dict[str, str]) -> None:
    """上游包的每个文件必须在基线里按同一目录前缀、相同内容匹配。"""
    # 只能整体剥离一段相同的包内目录，禁止按文件名零散匹配到其他资产。
    first = PurePosixPath(files[0]["path"]).parts
    for count in range(len(first)):
        prefix = "/".join(first[:count]) + "/" if count else ""
        if all(item["path"].startswith(prefix) and
               baseline.get(item["path"][len(prefix):]) == item["sha256"] for item in files):
            return
    raise ValueError("上游原包的文件未完整映射到该项目的导入基线")


def _excluded(name: str, output: str) -> bool:
    """源文件和工作区共用排除条件，忽略依赖、报告和构建输出。"""
    if output and name.startswith(output + "/"):
        return True
    return bool(set(PurePosixPath(name).parts) & (SKIP_DIRS | RESERVED_DIRS))


def _workspace_hashes(workspace: Path, output: str) -> dict[str, str]:
    """先检查目录链接，再过滤输出目录。目录遍历和文件读取都不能跟随链接。"""
    result = {}
    for directory, dirs, files in os.walk(workspace, followlinks=False):
        parent = Path(directory)
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS | RESERVED_DIRS]
        for name in dirs:
            if (parent / name).is_symlink():
                raise ValueError("工程修改不能引入符号链接目录")
        dirs[:] = [name for name in dirs
                   if not _excluded((parent / name).relative_to(workspace).as_posix() + "/", output)]
        for name in files:
            path = parent / name
            relative = path.relative_to(workspace).as_posix()
            if path.is_symlink():
                raise ValueError("工程修改不能引入符号链接")
            if not _excluded(relative, output):
                with path.open("rb") as stream:
                    result[relative] = hashlib.file_digest(stream, "sha256").hexdigest()
    return result


def changes_from_record(workspace: Path, record: dict) -> dict:
    """复用冻结输入计算差异，独立副本与正式工程使用各自的基线。"""
    retired = RetiredArtifacts.load_current()
    original = retired.game_inputs(record["files"])
    output = record["source_import"]["output_dir"]
    before = {name: digest for name, digest in original.items() if not _excluded(name, output)}
    # 原包曾带入的私有历史在两侧按相同证据过滤，清理它不属于用户游戏的增删改。
    after = retired.game_inputs(_workspace_hashes(workspace, output))
    return {"added": sorted(after.keys() - before.keys()), "deleted": sorted(before.keys() - after.keys()),
            "modified": sorted(name for name in before.keys() & after.keys() if before[name] != after[name]),
            "unchanged_count": sum(after.get(name) == digest for name, digest in before.items())}
