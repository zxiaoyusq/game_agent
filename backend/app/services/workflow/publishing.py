"""把已确认、未变更的 Web 构建发布到独立静态路径。

调用方必须在工作流锁内排除同工作区的运行，并传入既有上游确认检查。
本模块只处理构建门禁、私有归属记录和文件发布，不创建另一套 Agent。
"""

import errno
import hashlib
import json
import os
import re
import shutil
import tempfile
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from app.services import documents, unity_web
from app.services.workflow.stages import STAGE_IDS
from app.services.workflow.validation import require_checked_build, verify_validation_evidence
from app.services.workflow.web_resources import verify_resource_links
from app.services.workflow.workspace import resolve_workspace, source_fingerprint

MAX_BUILD_BYTES = 10_000_000
STATIC_SUFFIXES = {
    ".html", ".htm", ".js", ".mjs", ".cjs", ".css", ".json", ".webmanifest",
    ".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg", ".ico",
    ".wav", ".mp3", ".ogg", ".m4a", ".aac", ".flac", ".mp4", ".webm",
    ".woff", ".woff2", ".ttf", ".otf", ".wasm", ".bin", ".glb", ".gltf",
    ".gb", ".atlas", ".skel", ".cconb", ".fnt", ".txt", ".xml", ".unityweb",
    # Defold 动画与粒子配置可由前端作为数据读取，脚本源文件不随静态资源暴露。
    ".spinejson", ".spinescene", ".particlefx",
}
# 管理员可为部署追加游戏资产格式，上传者不能改变公开文件策略。
STATIC_SUFFIXES.update(
    suffix for item in os.getenv("GAME_STATIC_ASSET_SUFFIXES", "").split(",")
    if re.fullmatch(r"\.[a-z0-9]{1,16}", suffix := item.strip().lower())
)
PRIVATE_FILENAMES = {
    "auth.json", "credentials.json", "secrets.json", "token.json", "tokens.env",
    "package.json", "package-lock.json", "npm-shrinkwrap.json", "id_rsa", "id_ed25519",
}
SLUG_PATTERN = re.compile(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]\Z")


def is_build_companion(path: Path) -> bool:
    """服务器配置、原包说明和 JS 备份只用于私有字节核验，均不可作为网页资源。"""
    return path.name.lower() in {".htaccess", "_headers", "readme.md"} or path.suffix.lower() == ".js-bak"


def is_private_unity_asset(record: dict | None, relative: Path) -> bool:
    """按导入记录核对引擎，普通 H5 包不能用同名文件扩展静态资源类型。"""
    profile = ((record or {}).get("source_import") or {}).get("engine_profile") or {}
    return profile.get("source_engine") == "unity" and unity_web.is_build_asset(relative)


def is_frozen_h5_asset(record: dict | None, base: Path, path: Path) -> bool:
    """只供隔离 H5 副本本地验收。校验原始游戏分包和图集，不扩大公开站的资源类型。"""
    if not record or not (record.get("source_import") or {}).get("standalone_export"):
        return False
    if path.suffix.lower() != ".plist" and not re.fullmatch(r"game-assets\.[a-f0-9]{6,64}\.zip", path.name):
        return False
    expected = record["files"].get(path.relative_to(base).as_posix())
    if not expected:
        return False
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError("独立验收只接受原包内未改动的游戏分包和图集：" + path.name)
    return True


def _digest(value: object) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()


def build_manifest(workspace: Path, *, validate_links: bool = True, include_companions: bool = False,
                   for_publication: bool = False,
                   original_scripts: Callable[[str], set[str]] | None = None,
                   package_resources: list[dict] | None = None, allow_optional_assets: bool = False) -> dict:
    """读取完整 dist 清单；校验与发布共用同一字节指纹，不只比较源码。"""
    from app.services.workflow.import_runtime import build_directory, import_record
    dist = build_directory(workspace)
    record = import_record(workspace)
    imported = record is not None
    max_bytes = 500_000_000 if imported else MAX_BUILD_BYTES
    if dist.is_symlink() or not (dist / "index.html").is_file():
        raise ValueError("发布需要实际的 index.html 构建入口")
    files = []
    total = 0
    for directory, names, filenames in os.walk(dist, followlinks=False):
        for name in [*names, *filenames]:
            item = Path(directory) / name
            # 导入包的 .htaccess 只作为普通私有文件核对，隐藏目录和符号链接仍然拒绝。
            private_config = imported and name.lower() == ".htaccess" and item.is_file()
            if item.is_symlink() or (name.startswith(".") and not private_config):
                raise ValueError("构建不能包含隐藏文件或符号链接")
        for name in sorted(filenames):
            item = Path(directory) / name
            companion = imported and is_build_companion(item)
            if companion and not include_companions:
                continue
            if (not item.is_file() or name.lower() in PRIVATE_FILENAMES
                    or not (companion or item.suffix.lower() in STATIC_SUFFIXES
                            or (not for_publication and is_private_unity_asset(record, item.relative_to(dist)))
                            or is_frozen_h5_asset(record, dist, item))):
                raise ValueError(f"构建包含不可公开的文件类型：{item.relative_to(dist)}")
            size = item.stat().st_size
            total += size
            if total > max_bytes:
                raise ValueError(f"网页构建展开后超过 {max_bytes // 1_000_000}MB，不能发布")
            with item.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            files.append({"path": item.relative_to(dist).as_posix(), "bytes": size, "sha256": digest})
            if len(files) > 10000:
                raise ValueError("网页构建文件数量超过允许上限")
    files.sort(key=lambda entry: entry["path"])
    entry = next((item for item in files if item["path"] == "index.html"), None)
    if not entry or entry["bytes"] == 0:
        raise ValueError("网页构建入口不能是空文件")
    result = {"files": files, "bytes": total, "file_count": len(files), "sha256": _digest(files)}
    if validate_links:
        public = [item for item in files if not is_build_companion(Path(item["path"]))]

        def optional_resource(entry: dict, target: str, tag: str) -> bool:
            # 暂存路径相对网页根目录。原包可能把脚本原样复制到 dist，也可能已带有该输出目录。
            originals = record["files"]
            output = record["source_import"].get("output_dir", "")
            prefix = f"{output}/" if output else ""
            # 两处任一处曾有依赖，都不能将本轮漏打包或删除当成原包缺件。
            if target in originals or prefix + target in originals:
                return False
            if tag == "dynamic" and entry["sha256"] not in (
                    originals.get(entry["path"]), originals.get(prefix + entry["path"])):
                return False
            missing = result.setdefault("missing_optional_resources", [])
            if target not in missing and len(missing) < 20:
                missing.append(target)
            return True

        external_ads = verify_resource_links(dist, public, original_scripts=original_scripts,
                                             package_resources=package_resources if imported else None,
                                             optional_resource=optional_resource if imported and allow_optional_assets else None)
        if external_ads:
            result["original_ad_scripts"] = external_ads
    return result


def _public_base_url() -> str:
    """对外域名来自服务器配置，避免浏览器请求体指定任意发布域名。"""
    value = os.getenv("GAME_PUBLIC_BASE_URL", "https://pagent.ahagamecenter.com").rstrip("/")
    parsed = urlsplit(value)
    try:
        parsed.port
    except ValueError as error:
        raise ValueError("游戏公开地址端口无效") from error
    if (not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path or parsed.scheme not in {"http", "https"}
            or any(character.isspace() for character in value)
            or (parsed.scheme == "http" and parsed.hostname not in {"localhost", "127.0.0.1", "::1"})):
        raise ValueError("游戏公开地址必须是 HTTPS 域名，只有本机调试允许 HTTP")
    return value


def _require_plain_directory(root: Path, directory: Path) -> None:
    """拒绝公开路径祖先上的链接，防止借静态目录覆盖其他应用。"""
    cursor = root
    for part in directory.relative_to(root).parts:
        cursor /= part
        if cursor.is_symlink():
            raise ValueError("静态发布目录不能经过符号链接")
        if cursor.exists() and not cursor.is_dir():
            raise ValueError("静态发布路径已被文件占用")


def _verify_ready(project: dict, test_run: dict, workspace: Path,
                  verify_dependencies: Callable[[dict, str], None], manifest_dir: Path | None) -> dict:
    """先验证阶段交接，再同时验证当前源码与真正测试过的构建文件。"""
    stages = {stage["id"]: stage for stage in project.get("stages", [])}
    if any(stages.get(name, {}).get("status") != "completed" or not stages.get(name, {}).get("confirmed_at")
           for name in STAGE_IDS):
        raise ValueError("必须先确认全部四个阶段，才能发布游戏")
    if (test_run.get("execution_mode") == "standalone" or test_run.get("stage") != "test" or test_run.get("status") != "completed"
            or test_run.get("project_id") != project.get("id")
            or stages["test"].get("run_id") != test_run.get("id")):
        raise ValueError("只能发布本项目当前已确认的测试运行")
    verify_dependencies(project, "test")
    verify_validation_evidence(test_run, workspace, manifest_dir=manifest_dir, check_build=False)
    report = next((item for item in test_run.get("artifacts", []) if item.get("path") == "workflow/test.md"), None)
    report_file = workspace / "workflow" / "test.md"
    if (not report or not report_file.is_file() or report_file.is_symlink()
            or hashlib.sha256(report_file.read_bytes()).hexdigest() != report.get("sha256")):
        raise ValueError("测试报告已变化或缺少已确认快照，请重新验收")
    manifest = build_manifest(workspace, for_publication=True)
    require_checked_build(test_run, manifest["sha256"], for_publication=True)
    return manifest


def _retain_previous(target: Path, backup: Path) -> Path:
    """保存私有备份，返回能在原挂载点直接改名回滚的旧目录。"""
    try:
        return target.rename(backup)
    except OSError as error:
        if error.errno != errno.EXDEV:
            raise

    # Docker 独立挂载间不能改名。复制期间旧版仍在线，只有备份完整后才在公开卷内切换。
    backup.mkdir()
    try:
        shutil.copytree(target, backup, symlinks=True, dirs_exist_ok=True)
        return target.rename(target.with_name(f".{backup.name}"))
    except Exception:
        shutil.rmtree(backup, ignore_errors=True)
        raise


def publish_game(root: Path, workspace: Path, project: dict, test_run: dict, slug: str,
                 *, verify_dependencies: Callable[[dict, str], None], manifest_dir: Path | None = None) -> dict:
    """发布一个经确认的项目；调用方负责互斥、记录返回值和发布事件。"""
    if not isinstance(slug, str) or not SLUG_PATTERN.fullmatch(slug):
        raise ValueError("发布路径须为 3 至 64 位小写字母、数字或连字符，首尾不能是连字符")
    root = root.resolve()
    workspace = workspace.resolve()
    if workspace != resolve_workspace(root, project["workspace"]):
        raise ValueError("发布工作区与项目登记路径不一致")
    from app.services.workflow.import_runtime import build_directory
    manifest = _verify_ready(project, test_run, workspace, verify_dependencies, manifest_dir)
    source_hash = source_fingerprint(workspace)
    public_url = f"{_public_base_url()}/games/{slug}/index.html"
    public_root = root / "frontend" / "public" / "games"
    target = public_root / slug
    private_root = root / "backend" / "data" / "workflow" / "publications"
    owner_file = private_root / f"{slug}.json"
    _require_plain_directory(root, target)
    _require_plain_directory(root, private_root)
    if owner_file.is_symlink():
        raise ValueError("发布归属记录不能使用符号链接")
    previous = documents.read(owner_file) if documents.exists(owner_file) else None
    if previous and previous.get("project_id") != project["id"]:
        raise ValueError("该发布路径已属于其他项目，请选择新的路径")
    if target.exists() and previous is None:
        raise ValueError("该发布路径已有非本工作流发布的内容，不能覆盖")
    public_root.mkdir(parents=True, exist_ok=True)
    private_root.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{slug}-", dir=public_root))
    backup = private_root / "backups" / f"{slug}-{uuid4().hex}"
    published = False
    rollback = None
    try:
        # 复制后逐文件对照已验证哈希，防止验证与复制之间原文件被外部修改。
        dist = build_directory(workspace)
        for entry in manifest["files"]:
            destination = staging / entry["path"]
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(dist / entry["path"], destination)
            with destination.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != entry["sha256"]:
                    raise ValueError("构建文件在发布期间改变，请重新验收")
        if (source_fingerprint(workspace) != source_hash
                or build_manifest(workspace, for_publication=True)["sha256"] != manifest["sha256"]):
            raise ValueError("项目在发布期间改变，请重新验收")
        publication = {"project_id": project["id"], "run_id": test_run["id"], "slug": slug,
                       "url": public_url, "bytes": manifest["bytes"], "file_count": manifest["file_count"],
                       "sha256": manifest["sha256"], "source_fingerprint": source_hash,
                       "published_at": datetime.now(timezone.utc).isoformat(), "files": manifest["files"]}
        if target.exists():
            _require_plain_directory(root, backup.parent)
            backup.parent.mkdir(parents=True, exist_ok=True)
            rollback = _retain_previous(target, backup)
        staging.rename(target)
        published = True
        documents.write(owner_file, publication)
    except Exception:
        # 先用同卷改名恢复服务，再清理未登记的新版和重复备份。
        if published:
            target.rename(staging)
        if rollback is not None:
            rollback.rename(target)
            if rollback != backup:
                shutil.rmtree(backup, ignore_errors=True)
        raise
    else:
        # 私有备份保留；只有跨挂载发布才会多出一份公开卷内的隐藏旧目录。
        if rollback is not None and rollback != backup:
            shutil.rmtree(rollback, ignore_errors=True)
        return publication
    finally:
        if staging.exists():
            shutil.rmtree(staging)
