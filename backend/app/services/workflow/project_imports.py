"""原工程 ZIP 的上传、归属、检查和原样导入；与参考资料取材分开管理。"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
import threading
import zipfile
import zlib
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path, PurePosixPath
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from app.services.workflow import project_engines, upload_quota

MAX_UPLOAD_BYTES = 500_000_000  # 页面和协议统一使用十进制 MB，恰好 500 MB。
MAX_EXPANDED_BYTES = 2_000_000_000
MAX_ENTRIES = 50_000
MAX_MEMBER_BYTES = 500_000_000
SKIP_DIRS = {".git", "node_modules", "__MACOSX", ".cache", "__pycache__", "Library", "Temp"}
SECRET_NAMES = {".env", ".npmrc", "auth.json", "credentials.json", "id_rsa", "id_ed25519"}
RESERVED_DIRS = {"workflow", "evidence", "releases", ".game-agent"}
_LOCK = threading.Lock()


class ProjectImport(BaseModel):
    """调用方只能指定上传标识和包内路径，不能注入宿主文件路径或执行命令。"""
    model_config = ConfigDict(extra="forbid")
    upload_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    project_root: str = Field(default="", max_length=600)
    output_dir: str | None = Field(default=None, max_length=600)
    entry: str = Field(default="index.html", max_length=200)
    target_engine: Literal["unity", "cocos", "native-web"] | None = Field(default=None, description="仅在用户明确要求跨引擎重做时填写目标引擎")
    preserve_paths: list[str] = Field(default_factory=list, max_length=100)


def explicit_import_intent(brief: str | dict) -> bool:
    """只认可用户需求中明确的原工程开发意图；附件名、模板和 Skill 不参与触发。"""
    if not isinstance(brief, (str, dict)):
        return False
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(key, "")) for key in ("idea", "scope"))
    positive = r"(?:基于|根据|在|对|用|利用|沿用|接着|将|把).{0,18}(?:上传|上傳|提供|附上|附件).{0,12}(?:工程|项目|源码|源代码|代码).{0,28}?(?:开发|迭代|修改|改造|换皮|换肤|加功能|增加|新增|继续|二开|二次开发)|(?:上传|上傳|提供|附上).{0,12}(?:工程|项目|源码|源代码|代码).{0,16}?(?:继续开发|二次开发|修改|改造|改玩法|换皮|换肤|加功能|新增|增加)|(?:develop|modify|iterate|reskin|extend|continue|work on|use|based on).{0,40}(?:uploaded|attached|provided).{0,20}(?:project|game|source|code)"
    decision = False
    for clause in re.split(r"[。；;\n]", text):
        for match in re.finditer(positive, clause, re.I):
            before = clause[max(0, match.start() - 12):match.start()]
            negative = r"不要|不用|无需|不需要|不想|不应|禁止|不基于|不是|\bnot\b|\bdon't\b"
            decision = not re.search(negative, before + match.group(), re.I) and not before.endswith("不")
            # “不要修改 logo”这类保留要求不能否定前面的开发意图。
            if re.search(r"(?:仅|只)(?:作|供|用于|作为)?参考|不做二次开发", clause, re.I):
                decision = False
    return decision


def relative_path(value: str, *, empty: bool = False) -> str:
    """保留正常隐藏配置，拒绝跨平台路径穿越、控制符和歧义路径。"""
    if empty and value in ("", "."):
        return ""
    if not value or "\\" in value or ":" in value or len(value) > 1024 or any(ord(c) < 32 for c in value):
        raise ValueError("工程路径必须是 ZIP 内的普通相对路径")
    parts = value.rstrip("/").split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError("工程路径不能包含绝对路径或上级目录")
    return "/".join(parts)


def storage(root: Path) -> Path:
    return root / "backend/data/workflow/project_imports"


def _read_record(root: Path, upload_id: str, owner: str) -> dict:
    if not re.fullmatch(r"[a-f0-9]{32}", upload_id):
        raise ValueError("上传标识无效")
    record = json.loads((storage(root) / upload_id / "record.json").read_text())
    if record["owner"] != owner:
        raise PermissionError("无权使用其他调用方的工程上传")
    return record


def skip_import_path(name: str) -> bool:
    parts = PurePosixPath(name).parts
    return bool(set(parts) & SKIP_DIRS) or any(p in SECRET_NAMES or (p.startswith(".env.") and p not in {".env.example", ".env.sample"}) for p in parts)


def archive_manifest(path: Path) -> dict:
    """流式校验所有条目和 CRC；上传保存后不执行包内程序。"""
    files, skipped, seen, total = [], [], set(), 0
    with zipfile.ZipFile(path) as archive:
        if len(archive.infolist()) > MAX_ENTRIES:
            raise ValueError("ZIP 条目超过 50000 个")
        for info in archive.infolist():
            name = relative_path(info.filename)
            canonical = name.casefold()
            mode = info.external_attr >> 16
            if canonical in seen or stat.S_ISLNK(mode) or stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError("ZIP 含重复名称、大小写冲突、符号链接或特殊文件")
            seen.add(canonical)
            if info.flag_bits & 1:
                raise ValueError("工程 ZIP 不能加密")
            total += info.file_size
            if total > MAX_EXPANDED_BYTES or info.file_size > MAX_MEMBER_BYTES:
                raise ValueError("工程展开上限 2 GB，单个文件上限 500 MB")
            if info.file_size > max(info.compress_size, 1) * 1000:
                raise ValueError("工程 ZIP 条目压缩比例异常")
            if info.is_dir():
                continue
            if skip_import_path(name):
                skipped.append(name)
                continue
            digest, size = hashlib.sha256(), 0
            with archive.open(info) as stream:
                while chunk := stream.read(1024 * 1024):
                    size += len(chunk)
                    if size > info.file_size or size > MAX_MEMBER_BYTES:
                        raise ValueError("ZIP 文件实际大小超过声明")
                    digest.update(chunk)
            if size != info.file_size:
                raise ValueError("ZIP 文件长度不符")
            files.append({"path": name, "bytes": size, "sha256": digest.hexdigest()})
    names = {item["path"].casefold() for item in files}
    if any(any(parent.as_posix().casefold() in names for parent in PurePosixPath(item["path"]).parents if str(parent) != ".") for item in files):
        raise ValueError("ZIP 中的文件与目录冲突")
    if not files:
        raise ValueError("ZIP 没有可导入的工程文件")
    return {"files": files, "skipped": skipped, "expanded_bytes": total}


def _check_upload_fields(filename: str, request_id: str) -> None:
    if relative_path(filename) != filename or "/" in filename or not filename.lower().endswith(".zip"):
        raise ValueError("已有工程入口只接受 ZIP 文件")
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id):
        raise ValueError("上传必须提供有效的 request_id")


def _receipts(base: Path) -> Iterator[tuple[Path, dict]]:
    """只扫描已提交的 UUID 目录。并发上传的隐藏暂存目录仍可能被重命名。"""
    for path in base.glob("*/record.json"):
        if re.fullmatch(r"[0-9a-f]{32}", path.parent.name):
            yield path, json.loads(path.read_bytes())


def _commit_upload(root: Path, temporary: Path, owner: str, filename: str, request_id: str, digest: str, size: int) -> dict:
    """原始上传和已登记来源共用 ZIP 校验、身份、配额和原子提交。"""
    try:
        manifest = archive_manifest(temporary / "source.zip")
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, UnicodeError, zlib.error, EOFError) as error:
        raise ValueError("工程 ZIP 损坏或格式不受支持") from error
    base = storage(root)
    with _LOCK:
        records = [record for _, record in _receipts(base)]
        for record in records:
            if record["owner"] == owner and record["request_id"] == request_id:
                if record["sha256"] != digest or record["filename"] != filename:
                    raise ValueError("request_id 已用于不同的工程文件")
                return public_record(record)
        used_bytes = sum(r["bytes"] for r in records if r["owner"] == owner)
        upload_quota.check_quota("工程 ZIP", used_bytes, size)
        identifier = uuid4().hex
        record = {"upload_id": identifier, "owner": owner, "request_id": request_id,
                  "filename": filename, "bytes": size, "sha256": digest,
                  "created_at": datetime.now(timezone.utc).isoformat(), **manifest}
        (temporary / "record.json").write_text(json.dumps(record, ensure_ascii=False))
        temporary.rename(base / identifier)
        return public_record(record)


async def upload_project(root: Path, owner: str, filename: str, request_id: str, chunks) -> dict:
    """认证后的原始字节流上传；原文件不进模型上下文，重试按内容去重。"""
    _check_upload_fields(filename, request_id)
    base = storage(root)
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".upload-", dir=base) as temporary:
        source = Path(temporary) / "source.zip"
        digest, size = hashlib.sha256(), 0
        with source.open("wb") as target:
            async for chunk in chunks:
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise ValueError("工程 ZIP 超过 500 MB 限制")
                digest.update(chunk)
                target.write(chunk)
        if not size:
            raise ValueError("不能上传空文件")
        return await asyncio.to_thread(_commit_upload, root, Path(temporary), owner, filename,
                                       request_id, digest.hexdigest(), size)


def import_registered_zip(root: Path, owner: str, filename: str, archive: Path, expected_digest: str) -> dict:
    """为当前调用方签收登记包，先验团队原包，再复用该身份已有的内容回执。"""
    request_id = f"game-source:{expected_digest}"
    _check_upload_fields(filename, request_id)
    base = storage(root)
    base.mkdir(parents=True, exist_ok=True)
    # 暂存实际读入的字节，在同一份数据上验哈希和归档，避免按路径二次打开后读到其他版本。
    with tempfile.TemporaryDirectory(prefix=".registered-", dir=base) as temporary:
        target = Path(temporary) / "source.zip"
        with archive.open("rb") as incoming, target.open("xb") as outgoing:
            size, digest = 0, hashlib.sha256()
            while chunk := incoming.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise ValueError("登记的工程 ZIP 超过 500 MB")
                digest.update(chunk)
                outgoing.write(chunk)
        if digest.hexdigest() != expected_digest:
            raise ValueError("登记的工程 ZIP 实际 SHA-256 与清单不符")
        existing = find_upload_by_digest(root, owner, expected_digest)
        if existing:
            return existing
        return _commit_upload(root, Path(temporary), owner, filename, request_id, expected_digest, size)


def public_record(record: dict) -> dict:
    return {**{key: record[key] for key in ("upload_id", "filename", "bytes", "sha256", "expanded_bytes")},
            "file_count": len(record["files"]), "skipped_count": len(record["skipped"]), "skipped": record["skipped"][:100]}


def find_upload_by_digest(root: Path, owner: str, sha256: str) -> dict | None:
    """凭本地 ZIP 哈希找回同一身份已提交的回执。命中后复核磁盘字节，便于中断后续接。"""
    base = storage(root)
    for path, record in _receipts(base):
        if record["owner"] != owner or record["sha256"] != sha256.lower():
            continue
        with path.with_name("source.zip").open("rb") as archive:
            if hashlib.file_digest(archive, "sha256").hexdigest() != record["sha256"]:
                raise ValueError("已登记的 ZIP 内容与回执不一致，请联系工厂维护者")
        return public_record(record)
    return None


def inspect_project(root: Path, owner: str, upload_id: str, project_root: str | None = None) -> dict:
    """检查包内入口，不把导出包冒充编辑器源码；多个候选须由调用方明确选择。"""
    record = _read_record(root, upload_id, owner)
    return _inspect_record(root, record, project_root)


def verify_source_lineage(root: Path, owner: str, source: dict, baseline: dict, digest: str) -> None:
    """包装工程可增加参考素材；原运行包须来自已验上传，且原文件按同一目录前缀全部对应。"""
    if source["sha256"] == digest:
        direct = storage(root) / source["upload_id"] / "source.zip"
        with direct.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() == digest:
                return
        raise ValueError("工程原始上传 ZIP 与登记哈希不符")
    original = find_upload_by_digest(root, owner, digest)
    if not original:
        raise ValueError("回写清单声明的原包与工程不符，也没有本客户端可验证的上游原包回执")
    record = _read_record(root, original["upload_id"], owner)
    files = record["files"]
    # 只能整体剥离一段相同的包内目录，禁止按文件名零散匹配到其他资产。
    first = PurePosixPath(files[0]["path"]).parts
    for count in range(len(first)):
        prefix = "/".join(first[:count]) + "/" if count else ""
        if all(item["path"].startswith(prefix) and
               baseline.get(item["path"][len(prefix):]) == item["sha256"] for item in files):
            return
    raise ValueError("上游原包的文件未完整映射到该项目的导入基线")


def _inspect_record(root: Path, record: dict, project_root: str | None) -> dict:
    names = {item["path"] for item in record["files"]}
    candidates = project_engines.candidate_roots(names)
    selected = relative_path(project_root, empty=True) if project_root is not None else (candidates[0] if len(candidates) == 1 else None)
    result = {**public_record(record), "candidates": candidates, "project_root": selected, "needs_root": selected is None}
    if selected is None:
        return result
    prefix = selected + "/" if selected else ""
    subset = {name[len(prefix):] for name in names if name.startswith(prefix)}
    if not subset:
        raise ValueError("选定工程根目录没有文件")
    with zipfile.ZipFile(storage(root) / record["upload_id"] / "source.zip") as archive:
        # 仅 package.json 需要完整解析脚本；引擎探测只读标记文件的小段开头。
        package = {}
        if "package.json" in subset:
            info = archive.getinfo(prefix + "package.json")
            if info.file_size > 2_000_000:
                raise ValueError("package.json 过大")
            package = json.loads(archive.read(info))
            if not isinstance(package, dict):
                raise ValueError("package.json 必须是对象")
        scripts = package.get("scripts") or {}
        if not isinstance(scripts, dict):
            raise ValueError("package.json 中的 scripts 必须是对象")
        build = bool(isinstance(scripts.get("build"), str) and scripts["build"].strip())

        def read_head(name: str) -> str:
            with archive.open(prefix + name) as stream:
                return stream.read(64 * 1024).decode("utf-8-sig", errors="replace")

        profile = project_engines.detect_engine(subset, package, read_head, npm_build=build)
    editor = profile["package_form"] in {"editor-source", "source-and-export"}
    runnable = build or ("index.html" in subset and not editor)
    engine = "npm-web" if build else "static-web" if runnable else "editor-project" if editor or "project.json" in subset else "unknown"
    result.update(engine=engine, engine_profile=profile, scripts=sorted(scripts), suggested_output_dir="dist" if build else "",
                  supported=runnable, importable=runnable or editor, has_lock="package-lock.json" in subset,
                  file_count=len(subset))
    return result


@lru_cache(maxsize=256)
def _original_profile(root: Path, upload_id: str, digest: str, selected: str) -> dict | None:
    """旧项目从其绑定的不可变回执补识别。键包含包摘要和根目录，避免轮询重复打开 ZIP。"""
    record = json.loads((storage(root) / upload_id / "record.json").read_bytes())
    if record.get("sha256") == digest:
        return _inspect_record(root, record, selected).get("engine_profile")
    return None


def with_engine_profile(root: Path, source: dict) -> dict:
    """只使用服务端项目记录中的上传关联；已冻结运行继续沿用自己的快照。"""
    upload_id = source.get("upload_id")
    profile = source.get("engine_profile") or {}
    # 旧版档案没有数据入口。对可能受识别升级影响的项目，从绑定的原 ZIP 补证据。
    if profile and (profile.get("source_engine") not in {"unknown", "unity", "native-web"} or "unity_data_paths" in profile):
        return source
    if not isinstance(upload_id, str) or not re.fullmatch(r"[a-f0-9]{32}", upload_id):
        return source
    try:
        profile = _original_profile(root, source["upload_id"], source.get("sha256", ""), source.get("project_root", ""))
    except (OSError, ValueError, zipfile.BadZipFile):
        profile = None
    return {**source, "engine_profile": profile} if profile else source


def materialize(root: Path, owner: str, selection: dict, workspace: Path, project_id: str, *, origin: dict | None = None) -> dict:
    """只向新工作区导入；原包和基线清单留在私有存储，Agent 无法篡改它们。"""
    options = ProjectImport.model_validate(selection)
    options.project_root = relative_path(options.project_root, empty=True)
    record = _read_record(root, options.upload_id, owner)
    inspection = inspect_project(root, owner, options.upload_id, options.project_root)
    if not inspection.get("importable"):
        raise ValueError("未找到可启动的 Web 工程或可识别的编辑器源码，请检查工程根目录")
    if any(workspace.iterdir()):
        raise ValueError("工程导入必须使用全新的空工作区，不能覆盖已有项目")
    prefix = options.project_root + "/" if options.project_root else ""
    selected = [dict(item, path=item["path"][len(prefix):]) for item in record["files"] if item["path"].startswith(prefix)]
    if any(PurePosixPath(item["path"]).parts[0] in RESERVED_DIRS for item in selected):
        raise ValueError("原工程占用了平台保留目录 workflow/evidence/releases/.game-agent，请先调整包内目录")
    output = relative_path(options.output_dir, empty=True) if options.output_dir is not None else inspection["suggested_output_dir"]
    if set(PurePosixPath(output).parts) & (RESERVED_DIRS | SKIP_DIRS):
        raise ValueError("构建输出不能使用平台保留目录或依赖目录")
    entry = relative_path(options.entry)
    if "/" in entry or not entry.endswith(".html"):
        raise ValueError("发布入口须为输出目录中的 HTML 文件")
    preserve = [relative_path(name) for name in options.preserve_paths]
    paths = {item["path"] for item in selected}
    if set(preserve) - paths:
        raise ValueError("必须保留的文件未出现在选定工程中")
    # 包自身摘要再次核对，避免上传后替换包导致基线与源码不一致。
    source = storage(root) / options.upload_id / "source.zip"
    with source.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != record["sha256"]:
            raise ValueError("上传工程文件已改变，请重新上传")
    with zipfile.ZipFile(source) as archive:
        for item in selected:
            destination = workspace / item["path"]
            destination.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(prefix + item["path"]) as incoming, destination.open("xb") as target:
                shutil.copyfileobj(incoming, target, 1024 * 1024)
            # 保留脚本的可执行性；不继承归属、特殊位或任意写权限。
            executable = archive.getinfo(prefix + item["path"]).external_attr >> 16 & 0o111
            destination.chmod(0o755 if executable else 0o644)
    baseline = {item["path"]: item["sha256"] for item in selected}
    metadata = {"upload_id": options.upload_id, "sha256": record["sha256"], "project_root": options.project_root,
                "engine": inspection["engine"], "engine_profile": inspection["engine_profile"], "output_dir": output, "entry": entry,
                "build_command": "npm run build" if inspection["engine"] == "npm-web" else None,
                "test_command": "npm test" if "test" in inspection["scripts"] else None,
                "preserve_paths": preserve, "file_count": len(selected)}
    if options.target_engine:
        metadata["target_engine"] = options.target_engine
    if origin is not None:
        # 来源清单与原包逐文件基线一起冻结，后续登记的版本变化不影响现有项目。
        metadata["origin"] = origin
    baseline_dir = storage(root) / "baselines"
    baseline_dir.mkdir(exist_ok=True)
    (baseline_dir / f"{project_id}.json").write_text(json.dumps({"files": baseline, "source_import": metadata}, ensure_ascii=False))
    return metadata


def changes(root: Path, project_id: str, workspace: Path, *, record: dict | None = None) -> dict:
    """比较完整文件哈希；依赖、报告和发布暂存目录不计入工程改动。"""
    if record is None:
        record = json.loads((storage(root) / "baselines" / f"{project_id}.json").read_text())
    return changes_from_record(workspace, record)


def changes_from_record(workspace: Path, record: dict) -> dict:
    """复用冻结输入计算差异，独立副本与正式工程使用各自的基线。"""
    from app.services.workflow.artifact_privacy import RetiredArtifacts
    retired = RetiredArtifacts.load_current()
    original = retired.game_inputs(record["files"])
    output = record["source_import"]["output_dir"]
    def excluded(name):
        return bool(set(PurePosixPath(name).parts) & (SKIP_DIRS | RESERVED_DIRS)) or (output and name.startswith(output + "/"))
    before = {name: digest for name, digest in original.items() if not excluded(name)}
    after = {}
    for directory, dirs, files in os.walk(workspace, followlinks=False):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS | RESERVED_DIRS]
        for name in dirs:
            if (Path(directory) / name).is_symlink():
                raise ValueError("工程修改不能引入符号链接目录")
        dirs[:] = [name for name in dirs if not excluded((Path(directory) / name).relative_to(workspace).as_posix() + "/")]
        for name in files:
            path = Path(directory) / name
            relative = path.relative_to(workspace).as_posix()
            if path.is_symlink():
                raise ValueError("工程修改不能引入符号链接")
            if not excluded(relative):
                with path.open("rb") as stream:
                    after[relative] = hashlib.file_digest(stream, "sha256").hexdigest()
    # 原包曾带入的私有历史在两侧按相同证据过滤；清理它不属于用户游戏的增删改。
    after = retired.game_inputs(after)
    return {"added": sorted(after.keys() - before.keys()), "deleted": sorted(before.keys() - after.keys()),
            "modified": sorted(name for name in before.keys() & after.keys() if before[name] != after[name]),
            "unchanged_count": sum(after.get(name) == digest for name, digest in before.items())}
