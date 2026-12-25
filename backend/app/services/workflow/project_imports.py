"""原工程 ZIP 的上传、归属、检查和原样导入；与参考资料取材分开管理。"""

from __future__ import annotations

import errno
import hashlib
import re
import shutil
import tempfile
import threading
import zipfile
import zlib
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path, PurePosixPath
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from app.services import documents
from app.services.workflow import import_archive, import_baseline, upload_quota
from app.services.workflow.level_assets import require_level_assets
from app.services.workflow.workspace import run_workspace_io

# Web、MCP 与离线取包脚本共用这些入口和限制。
from app.services.workflow.import_archive import (
    MAX_ENTRIES as MAX_ENTRIES,
    MAX_EXPANDED_BYTES as MAX_EXPANDED_BYTES,
    MAX_MEMBER_BYTES as MAX_MEMBER_BYTES,
    MAX_UPLOAD_BYTES,
    RESERVED_DIRS,
    SECRET_NAMES as SECRET_NAMES,
    SKIP_DIRS,
    archive_manifest,
    relative_path,
    skip_import_path as skip_import_path,
)
from app.services.workflow.import_baseline import changes_from_record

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


class H5Export(BaseModel):
    """明确选择独立工作副本的静态基线，不从提示词或附件名猜测开发授权。"""

    model_config = ConfigDict(extra="forbid")
    upload_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$", description="本人上传的工程 ZIP 标识")
    reference_path: str | None = Field(default=None, min_length=1, max_length=1024, description="本人上传的参考 ZIP 回执路径，与 upload_id 二选一")
    project_root: str = Field(max_length=600, description="包内含入口 index.html 的目录，根目录填空字符串")
    html_encoding: Literal["utf-8", "gb18030"] = Field(default="utf-8", description="仅对副本中无法按 UTF-8 读取的 HTML 指定原编码")


def explicit_import_intent(brief: str | dict) -> bool:
    """只认可用户需求中明确的原工程开发意图；附件名、模板和 Skill 不参与触发。"""
    if not isinstance(brief, (str, dict)):
        return False
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(key, "")) for key in ("idea", "scope"))
    positive = r"(?:基于|根据|在|对|用|利用|沿用|接着|将|把).{0,18}(?:上传|上傳|提供|附上|附件).{0,12}(?:工程|项目|源码|源代码|代码).{0,28}?(?:开发|迭代|修改|改造|重构|重写|换皮|换肤|加功能|增加|新增|继续|二开|二次开发)|(?:上传|上傳|提供|附上).{0,12}(?:工程|项目|源码|源代码|代码).{0,16}?(?:继续开发|二次开发|修改|改造|改玩法|换皮|换肤|加功能|新增|增加)|(?:develop|modify|iterate|reskin|extend|continue|work on|use|based on).{0,40}(?:uploaded|attached|provided).{0,20}(?:project|game|source|code)"
    decision = False
    # 仅在明确指向上传件且要求执行减包时接收。单纯询问体积或索要方案不创建修改任务。
    optimize = r"(?:优化(?:一下)?(?:游戏)?包体|包体(?:优化|精简|瘦身|压缩)|减小包体|精简运行包|压缩运行包)"
    positive += rf"|(?:上传|上傳|提供|附件).{{0,12}}(?:工程|项目|游戏|源码|H5).{{0,20}}?{optimize}"
    for clause in re.split(r"[。；;\n]", text):
        for match in re.finditer(positive, clause, re.I):
            before = clause[max(0, match.start() - 12):match.start()]
            negative = r"不要|不用|无需|不需要|不想|不应|禁止|不基于|不是|\bnot\b|\bdon't\b"
            decision = not re.search(negative, before + match.group(), re.I) and not before.endswith("不")
            # “不要修改 logo”这类保留要求不能否定前面的开发意图。
            if re.search(r"(?:仅|只)(?:作|供|用于|作为)?参考|不做二次开发", clause, re.I):
                decision = False
            if re.search(optimize, match.group()) and re.search(r"方案|建议|如何|怎么|能否|是否|只分析|先分析|[?？]", clause):
                decision = False
    return decision


def storage(root: Path) -> Path:
    return root / "backend/data/workflow/project_imports"


def _read_record(root: Path, upload_id: str, owner: str) -> dict:
    if not re.fullmatch(r"[a-f0-9]{32}", upload_id):
        raise ValueError("上传标识无效")
    record = documents.read(storage(root) / upload_id / "record.json")
    if record["owner"] != owner:
        raise PermissionError("无权使用其他调用方的工程上传")
    return record


def check_upload_fields(filename: str, request_id: str) -> None:
    if relative_path(filename) != filename or "/" in filename or not filename.lower().endswith(".zip"):
        raise ValueError("已有工程入口只接受 ZIP 文件")
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", request_id):
        raise ValueError("上传必须提供有效的 request_id")


def _receipts(base: Path) -> Iterator[tuple[Path, dict]]:
    """只扫描已提交的 UUID 目录。并发上传的隐藏暂存目录仍可能被重命名。"""
    for path in documents.paths(base, "*/record.json"):
        if re.fullmatch(r"[0-9a-f]{32}", path.parent.name):
            yield path, documents.read(path)


def _commit_upload(root: Path, temporary: Path, owner: str, filename: str, request_id: str, digest: str, size: int, *, supplied: bool = False) -> dict:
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
        if supplied:
            record["user_supplied"] = True
        folder = base / identifier
        receipt = folder / "record.json"
        if documents.manages(receipt):
            temporary.rename(folder)
            try:
                documents.write(receipt, record)
            except Exception:
                shutil.rmtree(folder)
                raise
        else:
            documents.write(temporary / "record.json", record)
            temporary.rename(folder)
        return public_record(record)


async def upload_project(root: Path, owner: str, filename: str, request_id: str, chunks, *,
                         expected: upload_quota.ExpectedFile | None = None) -> dict:
    """认证后的原始字节流上传；原文件不进模型上下文，重试按内容去重。"""
    check_upload_fields(filename, request_id)
    base = storage(root)
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".upload-", dir=base) as temporary:
        source = Path(temporary) / "source.zip"
        digest, size = await upload_quota.receive_file(source, chunks, MAX_UPLOAD_BYTES, expected=expected,
                                                       too_large="工程 ZIP 超过 500 MB 限制", empty="不能上传空文件")
        return await run_workspace_io(_commit_upload, root, Path(temporary), owner, filename,
                                      request_id, digest, size, supplied=True)


def supplied_runtime(root: Path, owner: str, digest: str) -> Path | None:
    """只认可客户端主动提交的文件。采集器签收或其他账号的同名文件不能代替上传。"""
    for path, record in _receipts(storage(root)):
        if (record["owner"] == owner and record["sha256"] == digest and not record["skipped"]
                and record.get("user_supplied") is True):
            return _verified_zip(path.with_name("source.zip"), digest)
    return None


def unity_build(root: Path, owner: str, upload_id: str, *, supplied: bool) -> tuple[dict, dict, dict]:
    """按指定回执复核单入口 Unity 发布包。已登记或采集的同名文件不能代替用户交来的工程。"""
    from app.services.workflow.project_engines import unity_payload
    record = _read_record(root, upload_id, owner)
    if record["skipped"] or (supplied and record.get("user_supplied") is not True):
        raise ValueError("需要本客户端上传、无排除文件的 Unity WebGL ZIP")
    _, archive = original_file(root, owner, upload_id)
    info = _inspect_record(root, record, None)
    profile = info.get("engine_profile", {})
    if (info.get("engine") != "static-web" or profile.get("source_engine") != "unity"
            or profile.get("package_form") != "web-export"):
        raise ValueError("请提供单入口的 Unity WebGL 构建，编辑器源码需先导出 WebGL")
    selected = info["project_root"]
    files = import_baseline.selected_files(record["files"], selected)
    components = unity_payload(set(files))
    if not components or any(files[path] == hashlib.sha256(b"").hexdigest() for path in components.values()):
        raise ValueError("需在入口旁或 Build 目录提供同一版且唯一的 loader、framework、WASM 和 data")
    if supplied:
        require_level_assets(archive, project_root=selected)
    return info, components, {role: files[path] for role, path in components.items()}


def import_registered_zip(root: Path, owner: str, filename: str, archive: Path, expected_digest: str, *,
                          web_root: str | None = None) -> dict:
    """为当前调用方签收登记包，先验团队原包，再复用该身份已有的内容回执。"""
    request_id = f"game-source:{expected_digest}"
    check_upload_fields(filename, request_id)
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
        if web_root is not None:
            require_level_assets(target, project_root=web_root)
        existing = find_upload_by_digest(root, owner, expected_digest)
        if existing:
            return existing
        return _commit_upload(root, Path(temporary), owner, filename, request_id, expected_digest, size)


def public_record(record: dict) -> dict:
    return {**{key: record[key] for key in ("upload_id", "filename", "bytes", "sha256", "expanded_bytes")},
            "file_count": len(record["files"]), "skipped_count": len(record["skipped"]), "skipped": record["skipped"][:100]}


def _verified_zip(path: Path, digest: str) -> Path:
    """只接受上传目录中的原始归档，核对持久回执后才可复用或下载。"""
    if path.is_symlink() or path.parent.is_symlink() or not path.is_file():
        raise FileNotFoundError("工程 ZIP 不存在")
    with path.open("rb") as archive:
        if hashlib.file_digest(archive, "sha256").hexdigest() != digest:
            raise ValueError("已登记的 ZIP 内容与回执不一致，请联系工厂维护者")
    return path


def original_file(root: Path, owner: str, upload_id: str) -> tuple[str, Path]:
    """工程读权限与上传归属分开校验，仅向原上传身份交付冻结的 ZIP。"""
    record = _read_record(root, upload_id, owner)
    # 普通登记包可含不进入工作区的凭据或依赖，禁止利用原包端点取回已排除的内容。
    if record["skipped"]:
        raise PermissionError("原始 ZIP 含导入时排除的文件，无法整包下载")
    path = storage(root) / upload_id / "source.zip"
    return record["filename"], _verified_zip(path, record["sha256"])


def recovery_packages(view: dict, download_base: str | None) -> dict:
    """补源时先交付原包，立项后同时交付可编辑基线。只投影下载回执，不持久化地址。"""
    source = view.get("source_import") or {}
    recovery = view.get("recovery") or (source.get("origin") or {}).get("recovery")
    # 只有真实采集并绑定到本项目的原包才返回下载入口，沿用原 MCP 上传归属校验。
    origin = source.get("origin") or {}
    captured = origin.get("capture")
    runtime = origin.get("unity_recovery") or origin.get("three_recovery")
    if not recovery and not runtime and not (download_base and captured):
        return {}
    if download_base:
        base_url, authentication = download_base.rstrip("/") + "/projects", "携带与 MCP 相同的 Authorization: Bearer 令牌"
    else:
        base_url, authentication = "/api/workflow/project-imports", "使用原网页登录会话"
    if not recovery:
        # 同一归档可能既是链接采集件，也是恢复使用的运行包。两种回执沿用同一个版本和下载权限。
        if not source.get("upload_id") or not source.get("sha256"):
            return {}
        if runtime and source["sha256"] != runtime["package_sha256"]:
            return {}
        package = {"sha256": source["sha256"], "method": "GET",
                   "download_url": f"{base_url}/{source['upload_id']}/source.zip", "authentication": authentication}
        result = {"runtime_package": package} if runtime else {}
        if download_base and captured:
            result["captured_package"] = package
        return result
    result = {}
    for field, upload_id, digest in (
        ("runtime_package", recovery.get("runtime_upload_id"), recovery.get("runtime_sha256")),
        ("editable_package", source.get("upload_id"), recovery.get("package_sha256")),
    ):
        if upload_id and digest:
            result[field] = {"upload_id": upload_id, "sha256": digest, "method": "GET",
                             "download_url": f"{base_url}/{upload_id}/source.zip", "authentication": authentication}
    return result


def with_recovery_downloads(view: dict, *, authorized: bool, download_base: str | None = None) -> dict:
    """共享项目仍可核对版本与数量，其他查看者不能从此响应获得上传标识和下载链接。"""
    if authorized:
        return {**view, **recovery_packages(view, download_base)}
    source = view.get("source_import") or {}
    origin = source.get("origin") or {}
    recovery = view.get("recovery") or origin.get("recovery")
    if three := origin.get("three_recovery"):
        summary = {k: v for k, v in three.items() if k not in {"assets", "inventory"}}
        visible = {k: v for k, v in source.items() if k != "upload_id"}
        return {**view, "source_import": {**visible, "origin": {**origin, "three_recovery": summary}}}
    if not recovery and not origin.get("capture") and not origin.get("unity_recovery"):
        return view
    if not recovery:
        return {**view, "source_import": {k: v for k, v in source.items() if k != "upload_id"}}
    summary = {k: v for k, v in recovery.items() if k != "runtime_upload_id"}
    if not source:
        return {**view, "recovery": summary}
    visible = {k: v for k, v in source.items() if k != "upload_id"}
    return {**view, "source_import": {**visible, "origin": {**origin, "recovery": summary}}}


def find_upload_by_digest(root: Path, owner: str, sha256: str, *, upload_id: str | None = None,
                          request_id: str | None = None) -> dict | None:
    """凭本地 ZIP 哈希找回同一身份已提交的回执。命中后复核磁盘字节，便于中断后续接。"""
    base = storage(root)
    for path, record in _receipts(base):
        # 采集和用户补件可能各有一份同摘要的回执。已绑定某次上传时只验证该次原件。
        if upload_id is not None and record["upload_id"] != upload_id:
            continue
        if record["owner"] != owner or (request_id is not None and record["request_id"] != request_id):
            continue
        if record["sha256"] != sha256.lower():
            if request_id is not None:
                raise ValueError("request_id 已用于不同的工程文件")
            continue
        _verified_zip(path.with_name("source.zip"), record["sha256"])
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
    import_baseline.verify_mapping(record["files"], baseline)


def _inspect_record(root: Path, record: dict, project_root: str | None) -> dict:
    """用已核对归属的上传清单探测入口，避免对同一回执重复查库。"""
    source = storage(root) / record["upload_id"] / "source.zip"
    return {**public_record(record), **import_archive.inspect_archive(source, record["files"], project_root)}


@lru_cache(maxsize=256)
def _original_profile(root: Path, upload_id: str, digest: str, selected: str) -> dict | None:
    """旧项目从其绑定的不可变回执补识别。键包含包摘要和根目录，避免轮询重复打开 ZIP。"""
    record = documents.read(storage(root) / upload_id / "record.json")
    if record.get("sha256") == digest:
        return _inspect_record(root, record, selected).get("engine_profile")
    return None


def with_engine_profile(root: Path, source: dict) -> dict:
    """只使用服务端项目记录中的上传关联；已冻结运行继续沿用自己的快照。"""
    upload_id = source.get("upload_id")
    profile = source.get("engine_profile") or {}
    # 部分早期恢复工程按普通静态网页签收。只对带恢复凭据的未知引擎补识别，不能直接信任登记名称。
    recovery = (source.get("origin") or {}).get("recovery")
    recheck = recovery and profile.get("source_engine") == "unknown"
    if profile and not recheck and (profile.get("source_engine") not in {"unknown", "unity", "native-web"}
                                    or "unity_data_paths" in profile):
        return source
    if not isinstance(upload_id, str) or not re.fullmatch(r"[a-f0-9]{32}", upload_id):
        return source
    try:
        profile = _original_profile(root, source["upload_id"], source.get("sha256", ""), source.get("project_root", ""))
    except (OSError, ValueError, zipfile.BadZipFile):
        profile = None
    return {**source, "engine_profile": profile} if profile else source


@dataclass(frozen=True, slots=True)
class PreparedImport:
    """解压完成但还未绑定项目的工程及其私有基线。"""

    directory: Path
    files: dict[str, str]
    metadata: dict


def _build_metadata(options: ProjectImport, inspection: dict, files: dict[str, str], origin: dict | None) -> dict:
    """冻结引擎、构建目录和发布入口。仅接受已识别的构建脚本，实际执行仍由运行沙箱负责。"""
    output = inspection["suggested_output_dir"]
    if options.output_dir is not None:
        output = relative_path(options.output_dir, empty=True)
    if set(PurePosixPath(output).parts) & (RESERVED_DIRS | SKIP_DIRS):
        raise ValueError("构建输出不能使用平台保留目录或依赖目录")
    entry = relative_path(options.entry)
    if "/" in entry or not entry.endswith(".html"):
        raise ValueError("发布入口须为输出目录中的 HTML 文件")
    preserve = [relative_path(name) for name in options.preserve_paths]
    if any(name not in files for name in preserve):
        raise ValueError("必须保留的文件未出现在选定工程中")
    metadata = {
        "upload_id": options.upload_id, "sha256": inspection["sha256"], "project_root": options.project_root,
        "engine": inspection["engine"], "engine_profile": inspection["engine_profile"],
        "output_dir": output, "entry": entry,
        "build_command": "npm run build" if inspection["engine"] == "npm-web" else None,
        "test_command": "npm test" if "test" in inspection["scripts"] else None,
        "preserve_paths": preserve, "file_count": len(files),
    }
    if options.target_engine:
        metadata["target_engine"] = options.target_engine
    if origin is not None:
        # 来源清单与原包逐文件基线一起冻结，后续登记的版本变化不影响现有项目。
        metadata["origin"] = origin
    return metadata


def standalone_h5_source(root: Path, client_id: str, export: H5Export) -> dict:
    """由提交身份显式绑定一份原包，复用工程导入的归属、配额、摘要及目录检查。"""
    from app.services.workflow import reference_inputs

    if bool(export.upload_id) == bool(export.reference_path):
        raise ValueError("H5 导出包请只提供 upload_id 或 reference_path 之一")
    owner = "mcp:" + client_id
    selected = relative_path(export.project_root, empty=True)
    upload_id = export.upload_id
    if export.reference_path:
        name, = reference_inputs.validate_references(root, client_id, [export.reference_path])
        path = Path(name)
        # 公共资料或目录不是原工程。只接收当前客户端按内容寻址的私有 ZIP。
        if (len(path.parts) != 4 or path.parts[:2] != (reference_inputs.UPLOAD_DIRECTORY, client_id)
                or not re.fullmatch(r"[0-9a-f]{64}", path.parent.name) or path.suffix.lower() != ".zip"):
            raise ValueError("请使用本客户端上传的 H5 ZIP 的 reference_path")
        receipt = import_registered_zip(root, owner, path.name, root / "ref" / path, path.parent.name)
        upload_id = receipt["upload_id"]
    options = ProjectImport(upload_id=upload_id, project_root=selected)
    record = _read_record(root, options.upload_id, owner)
    inspection = _inspect_record(root, record, selected)
    if inspection["engine"] != "static-web":
        raise ValueError("所选目录不是静态 H5 导出包，请指定包含 index.html 的导出目录，构建型工程请走工程导入")
    files = import_baseline.selected_files(record["files"], selected)
    metadata = _build_metadata(options, inspection, files, None)
    return {**metadata, "standalone_export": True, "html_encoding": export.html_encoding}


def extract_h5_export(root: Path, owner: str, settings: dict, workspace: Path) -> PreparedImport:
    """独立任务准备时复核冻结的原包签收身份，不创建或更新正式项目文档。"""
    selection = {key: settings[key] for key in ("upload_id", "project_root")}
    prepared = _extract(root, owner, selection, workspace, None)
    if prepared.metadata["sha256"] != settings["sha256"] or prepared.metadata["engine"] != "static-web":
        raise ValueError("上传的静态工程与签收时不一致")
    return prepared


def _extract(root: Path, owner: str, selection: dict, workspace: Path, origin: dict | None) -> PreparedImport:
    """复用原包检查和解压规则，完成前不写基线或项目文档。"""
    options = ProjectImport.model_validate(selection)
    options.project_root = relative_path(options.project_root, empty=True)
    record = _read_record(root, options.upload_id, owner)
    inspection = _inspect_record(root, record, options.project_root)
    if not inspection.get("importable"):
        raise ValueError("未找到可启动的 Web 工程或可识别的编辑器源码，请检查工程根目录")
    if any(workspace.iterdir()):
        raise ValueError("工程导入必须使用全新的空工作区，不能覆盖已有项目")
    baseline = import_baseline.selected_files(record["files"], options.project_root)
    metadata = _build_metadata(options, inspection, baseline, origin)
    source = storage(root) / options.upload_id / "source.zip"
    import_archive.extract_files(source, record["sha256"], workspace, options.project_root, baseline)
    return PreparedImport(workspace, baseline, metadata)


def _save_baseline(root: Path, project_id: str, prepared: PreparedImport,
                   project_document: tuple[documents.DocumentKey, dict] | None = None) -> dict:
    baseline_dir = storage(root) / "baselines"
    baseline_dir.mkdir(exist_ok=True)
    path = baseline_dir / f"{project_id}.json"
    source = {"files": prepared.files, "source_import": prepared.metadata}
    if project_document is None:
        # 独立的原包校验不创建项目，只写入自己的基线。
        documents.write(path, source)
    else:
        documents.create_imported_project(*project_document, path, source)
    return prepared.metadata


def materialize(root: Path, owner: str, selection: dict, workspace: Path, project_id: str, *, origin: dict | None = None) -> dict:
    """原版验证等已经隔离工作区的调用仍直接解压到调用方指定的空目录。"""
    prepared = _extract(root, owner, selection, workspace, origin)
    return _save_baseline(root, project_id, prepared)


@contextmanager
def stage_import(root: Path, owner: str, selection: dict, origin: dict | None) -> Iterator[PreparedImport]:
    """在私有临时目录解压。校验失败或相同请求已经提交时自动清理，不暴露半成品工作区。"""
    base = storage(root)
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".extract-", dir=base) as temporary:
        directory = Path(temporary) / "workspace"
        directory.mkdir()
        yield _extract(root, owner, selection, directory, origin)


def commit_import(root: Path, owner: str, prepared: PreparedImport, workspace: Path, project_id: str,
                  *, project_document: tuple[documents.DocumentKey, dict] | None = None) -> dict:
    """锁内复核上传归属和版本，将准备好的内容交给本次独占创建的空工作区。"""
    record = _read_record(root, prepared.metadata["upload_id"], owner)
    if record["sha256"] != prepared.metadata["sha256"]:
        raise ValueError("上传工程文件已改变，请重新上传")
    if any(workspace.iterdir()):
        raise ValueError("工程导入必须使用全新的空工作区，不能覆盖已有项目")
    try:
        prepared.directory.replace(workspace)
    except OSError as error:
        if error.errno != errno.EXDEV:
            raise
        # 数据目录和 games 分卷时不能直接重命名，保留原有文件权限和子目录结构。
        shutil.copytree(prepared.directory, workspace, dirs_exist_ok=True)
    return _save_baseline(root, project_id, prepared, project_document)


def changes(root: Path, project_id: str, workspace: Path, *, record: dict | None = None) -> dict:
    """比较完整文件哈希；依赖、报告和发布暂存目录不计入工程改动。"""
    if record is None:
        record = documents.read(storage(root) / "baselines" / f"{project_id}.json")
    return changes_from_record(workspace, record)
