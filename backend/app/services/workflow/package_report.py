"""由签收的两个 ZIP 生成包体报告。只读取归档，不把工程差异误计为网络流量。"""

import hashlib
import json
import os
import re
import stat
import zipfile
from collections import defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile

from app.services.workflow import publishing
from app.services.workflow.import_archive import relative_path
from app.services.workflow.import_runtime import plain_path
from app.services.workflow.verification_policy import attempt_validations

_PROJECT = "modified-project.zip"
_RUNTIME = "game-h5.zip"


def _archive(folder: Path, name: str, metadata: dict) -> tuple[dict, dict]:
    """在同一文件描述符上验证回执、读取中央目录、计算每项散列并核对 CRC。"""
    path = plain_path(folder, name)
    if not path.is_file() or not isinstance(metadata, dict):
        raise ValueError(f"缺少交付包或回执 {name}")
    files = {}
    groups = defaultdict(list)
    totals = defaultdict(lambda: {"count": 0, "bytes": 0, "compressed_bytes": 0})
    with path.open("rb") as stream:
        size = os.fstat(stream.fileno()).st_size
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if metadata.get("bytes") != size or metadata.get("sha256") != digest:
            raise ValueError(f"交付包大小或摘要与回执不符 {name}")
        stream.seek(0)
        with zipfile.ZipFile(stream) as archive:
            for item in archive.infolist():
                key = relative_path(item.filename)
                if item.is_dir():
                    continue
                if key in files or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG):
                    raise ValueError("交付包有重复或不安全的文件 " + key)
                with archive.open(item) as member:
                    sha = hashlib.file_digest(member, "sha256").hexdigest()
                files[key] = {"bytes": item.file_size, "compressed_bytes": item.compress_size, "sha256": sha}
                group = totals[Path(key).suffix.lower()]
                group["count"] += 1
                group["bytes"] += item.file_size
                group["compressed_bytes"] += item.compress_size
                if item.file_size:
                    groups[sha].append(key)
    if not files:
        raise ValueError(f"交付包没有文件 {name}")
    # 重复项只计潜在冗余。实际排除以两份归档的逐文件差异为准。
    duplicates = [{"sha256": sha, "bytes": files[names[0]]["bytes"], "paths": sorted(names)}
                  for sha, names in groups.items() if len(names) > 1]
    largest = sorted(files, key=lambda p: (-files[p]["compressed_bytes"], p))[:12]
    return {
        "bytes": size, "sha256": digest, "file_count": len(files), "by_type": dict(totals),
        "expanded_bytes": sum(row["bytes"] for row in files.values()),
        "largest": [{"path": key, **files[key]} for key in largest],
        "duplicates": sorted(duplicates, key=lambda row: (-row["bytes"], row["paths"])),
    }, files


def _source_size(store: Path, source: dict) -> int | None:
    """原导入包可能已清理或未迁移。此时只对两份实际交付物做比较。"""
    upload = source.get("upload_id")
    if not isinstance(upload, str) or not re.fullmatch(r"[a-f0-9]{32}", upload):
        return None
    path = plain_path(store, f"project_imports/{upload}/source.zip")
    if not path.is_file():
        return None
    with path.open("rb") as stream:
        if source.get("sha256") and hashlib.file_digest(stream, "sha256").hexdigest() != source["sha256"]:
            raise ValueError("原导入包与冻结摘要不符")
        return os.fstat(stream.fileno()).st_size


def _changes(project: dict, runtime: dict) -> dict:
    """按归档内的实际路径比较，内容变化以摘要为准，不依赖文件大小或时间戳。"""
    result = {"added": [], "excluded": [], "changed": []}
    for key in sorted(project.keys() | runtime.keys()):
        before, after = project.get(key, {}), runtime.get(key, {})
        if before.get("sha256") == after.get("sha256"):
            continue
        category = "added" if not before else "excluded" if not after else "changed"
        result[category].append({
            "path": key, "before_bytes": before.get("bytes", 0), "after_bytes": after.get("bytes", 0),
            "before_compressed_bytes": before.get("compressed_bytes", 0),
            "after_compressed_bytes": after.get("compressed_bytes", 0),
        })
    return result


def write_package_report(workspace: Path, run: dict, receipt: dict, *, store: Path) -> dict:
    """核验运行包、完整工程包和本次构建身份，再原子提交报告。"""
    if workspace.is_symlink() or not run.get("id") or receipt.get("run_id") != run["id"]:
        raise ValueError("包体报告的工作区或运行标识无效")
    folder = plain_path(workspace, "releases")
    target = plain_path(folder, "package-report.json")
    archives = receipt.get("archives")
    if not isinstance(archives, dict):
        raise ValueError("缺少本轮交付包回执")
    try:
        before, project = _archive(folder, _PROJECT, archives.get(_PROJECT))
        after, runtime = _archive(folder, _RUNTIME, archives.get(_RUNTIME))
    except zipfile.BadZipFile as error:
        raise ValueError("交付 ZIP 损坏，无法生成包体报告") from error
    # 逐文件重算暂存网页的构建摘要，防止拿工程 ZIP 或其他构建冒充本轮运行包。
    manifest = [{"path": key, "bytes": row["bytes"], "sha256": row["sha256"]}
                for key, row in sorted(runtime.items())]
    if not runtime.get("index.html", {}).get("bytes") or publishing._digest(manifest) != receipt.get("build_sha256"):
        raise ValueError("运行包入口或逐文件摘要与构建回执不符")

    source = _source_size(store, run.get("source_import") or {})
    saved = before["bytes"] - after["bytes"]
    delta = after["bytes"] - source if source is not None else None
    warnings = []
    # 十进制 MB、严格超过两个阈值才告警。没有原包实测时不能用工程 ZIP 作为原版大小。
    if delta is not None and delta > 1_000_000 and delta * 5 > source:
        warnings.append("运行包比原导入 ZIP 增加超过 20% 且超过 1 MB，请核对大文件和新增资源")
    # 美术预览会在归档前单独暂存，不能沿用前面任意一版的构建统计。
    if receipt.get("verification") == "art-preview":
        optimization = receipt.get("optimization", {})
    else:
        check = attempt_validations(run).get("import:build", {}) if "events" in run else {}
        optimization = (check.get("staging") or {}).get("package", {})
    report = {
        "run_id": run["id"], "build_sha256": receipt["build_sha256"],
        "verification": receipt.get("verification", "import:check"),
        "source_bytes": source, "project_bytes": before["bytes"], "runtime_bytes": after["bytes"],
        "saved_bytes": saved, "saved_percent": round(saved * 100 / before["bytes"], 2),
        "delta_bytes": delta, "warnings": warnings,
        "optimization": optimization,
        "archives": {_PROJECT: before, _RUNTIME: after}, **_changes(project, runtime),
    }
    if "ad_slots" in receipt:
        report["ad_slots"] = receipt["ad_slots"]
    if levels := receipt.get("level_assets"):
        report["level_assets"] = levels
        if levels["scan_truncated"] or levels["dynamic_sources"]:
            warnings.append("存在未完全解析的动态资源声明，需结合实际选关回放核对")
        if levels["unobserved"]:
            warnings.append(f"包内有 {len(levels['unobserved'])} 项关卡或模型依赖未见加载证据，不能据此确认全部场景")
    with NamedTemporaryFile(dir=folder, delete_on_close=False) as tmp:
        tmp.write((json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode())
        tmp.close()
        Path(tmp.name).replace(target)
    return report
