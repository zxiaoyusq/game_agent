"""把可信的 Defold 恢复成果和同版运行包交给工作流。仅服务端登记，模型不能指定本地路径。"""

import argparse
import configparser
import csv
import hashlib
import io
import json
import re
import tempfile
import zipfile
from pathlib import Path
from threading import BoundedSemaphore

from PIL import Image

if __name__ == "__main__":
    # 与后端读取相同的路径和数据库配置，避免将回执写到另一个环境。
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[3] / ".env")

from app.services import documents
from app.services.workflow import game_sources, project_imports
from app.services.workflow.auto_source import CaptureBusy, RecoveryRequired
from app.services.workflow.defold_recovery import extract_runtime

_SLOT = BoundedSemaphore(1)

LUA = {".lua", ".script", ".gui_script", ".render_script"}
IMAGES = {".png", ".jpg", ".jpeg", ".webp"}
PRESERVE = ["game-data/lua.json", "game-data/art.json", "game-data/source.json"]
PLACEHOLDER = '<!doctype html><meta charset="utf-8"><title>恢复工程</title><p>等待开发阶段接入独立运行入口，当前不能试玩。</p>'


def _url(value: str) -> str:
    normalized = game_sources.normalize_game_url(value)
    page = game_sources.portal_page(normalized)
    return page[1] if page else normalized


def _record(root: Path, owner: str, url: str) -> Path:
    """使用和工程上传相同的归属范围。索引不进入公共游戏来源，也不接受 URL 作为路径。"""
    if not owner.strip():
        raise ValueError("恢复交接必须指定所属客户端")
    key = hashlib.sha256(json.dumps([owner, url]).encode()).hexdigest()
    return project_imports.storage(root).parent / "recovery-sources" / f"{key}.json"


def _files(directory: Path):
    """只读取普通文件，避免把恢复目录之外的文件和私密配置写入工程。"""
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("恢复输入必须是普通目录")
    for path in sorted(directory.rglob("*")):
        if path.is_symlink():
            raise ValueError("恢复输入不能包含符号链接")
        if path.is_dir():
            continue
        name = project_imports.relative_path(path.relative_to(directory).as_posix())
        if not path.is_file() or project_imports.skip_import_path(name):
            raise ValueError(f"不允许的恢复输入文件：{name}")
        if path.stat().st_size > project_imports.MAX_MEMBER_BYTES:
            raise ValueError(f"恢复文件过大：{name}")
        yield name, path


def _verified_files(recovered: Path, runtime: Path):
    """核对原包逐文件映射和恢复工具提供的完整 SHA256SUMS 清单，不执行交接目录中的程序。"""
    manifest = project_imports.archive_manifest(runtime)
    if manifest["skipped"] or not any(row["path"].endswith(".html") for row in manifest["files"]):
        raise ValueError("运行包需要完整的 Web 入口，且不能包含被跳过的文件")
    originals = {"web/original/" + row["path"]: row["sha256"] for row in manifest["files"]}
    files = dict(_files(recovered))
    checksum = files.pop("SHA256SUMS.txt", None)
    if not checksum:
        raise ValueError("恢复目录缺少 SHA256SUMS.txt")
    expected = {}
    for line in checksum.read_text(encoding="utf-8-sig").splitlines():
        digest, _, name = line.partition("  ")
        if name in expected or not name or not re.fullmatch("[a-f0-9]{64}", digest):
            raise ValueError("恢复清单存在重复文件或无效哈希")
        expected[name] = digest
    if files.keys() != expected.keys():
        raise ValueError("恢复目录与 SHA256SUMS.txt 的文件集合不符")
    if originals != {name: sha for name, sha in expected.items() if name.startswith("web/original/")}:
        raise ValueError("原运行 ZIP 与恢复工程内的原文件未逐一匹配")
    # 未装入工程的原始编译物也必须通过清单核验。
    for name, path in files.items():
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected[name]:
                raise ValueError(f"恢复文件与清单不符：{name}")
    return files, expected


def _verify_build(report: bytes, expected: dict, scripts: dict) -> tuple[int, int]:
    """验证同版本回编报告是否完整覆盖工程脚本和自定义配置。此处不在服务器执行编译。"""
    verified = set()
    modules = 0
    rows = csv.reader(io.StringIO(report.decode("utf-8-sig")))
    next(rows, None)
    for filename, original, rebuilt, same in rows:
        name = filename.removesuffix("c")
        key = "compiled/" + filename if name != filename else "defold/" + name
        if filename in verified or same != "1" or original != rebuilt or original != expected.get(key):
            raise ValueError(f"回编记录重复或与原文件不符：{filename}")
        verified.add(filename)
        modules += int(name != filename)
    # 同一模块可能既保留 .lua 数据，又带有 .luac 编译物。两份记录分别核验后再按源码路径去重。
    data = {n.removeprefix("defold/") for n in expected if n.startswith("defold/") and n.endswith(".json")}
    compiled = {n.removeprefix("compiled/") for n in expected
                if n.startswith("compiled/") and n.endswith("c") and Path(n[:-1]).suffix in LUA}
    if not modules or not compiled <= verified or {n.removesuffix("c") for n in verified} != scripts.keys() | data:
        raise ValueError("回编记录未完整覆盖恢复工程脚本和配置")
    return modules, len(verified) - modules


def _pack(target: Path, recovered: Path, runtime: Path, digest: str, vendor: Path | None) -> dict:
    files, expected = _verified_files(recovered, runtime)
    required = {"defold/game.project", "verification/build-roundtrip.csv"}
    if not required <= files.keys():
        raise ValueError("恢复工程缺少 game.project 或回编报告")
    return _write_bundle(target, files, expected, digest, vendor)


def _write_bundle(target: Path, files: dict, expected: dict, digest: str, vendor: Path | None,
                  extracted: dict | None = None) -> dict:
    """两类输入共享可编辑包格式。仅有提取证据时，不能把提取结果当作可回编的编辑器工程。"""
    scripts, images = {}, {}
    info = configparser.ConfigParser(interpolation=None)
    with zipfile.ZipFile(target, "w") as archive:
        def write(name: str, data: bytes):
            # 固定条目时间和顺序，重试时同版输入产生同一回执。
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)

        for name, path in files.items():
            if not (name.startswith("defold/") or
                    name.startswith(("docs/", "index/", "tables/", "verification/")) and
                    path.suffix in {".md", ".csv", ".json", ".txt", ".log"}):
                continue
            data = path.read_bytes()
            if hashlib.sha256(data).hexdigest() != expected[name]:
                raise ValueError(f"打包期间恢复文件发生变化：{name}")
            # 文档原先链接只读文本副本，交接包中仅保留已回编的可编辑目录。
            if name.startswith("docs/") and path.suffix == ".md":
                data = data.replace(b"](../project/", b"](../defold/")
            elif name == "index/level-rules.csv":
                data = data.replace(b",project/", b",defold/")
            write(name, data)
            if name == "verification/build-roundtrip.csv":
                report = data
            if name == "defold/game.project":
                info.read_string(data.decode("utf-8-sig"))
            if name.startswith("defold/"):
                relative = name.removeprefix("defold/")
                if path.suffix in LUA:
                    scripts[relative] = data.decode("utf-8")
                if path.suffix.lower() in IMAGES:
                    # 拒绝空图和伪装扩展名，避免只交付配置或占位文件就通过交接。
                    try:
                        with Image.open(io.BytesIO(data)) as image:
                            image.verify()
                    except (OSError, SyntaxError, Image.DecompressionBombError) as error:
                        raise ValueError(f"恢复工程图片无效：{name}") from error
                    images[relative] = expected[name]
        if not images or not scripts:
            raise ValueError("恢复工程必须同时包含可用的美术图片和代码")
        if extracted:
            script_index = {row["editable_path"]: row["editable_sha256"] for row in extracted["files"]
                            if row["editable_path"] and Path(row["editable_path"]).suffix in LUA}
            if (extracted["runtime_sha256"] != digest or extracted["unresolved"] or
                    script_index != {k: expected["defold/" + k] for k in scripts} or
                    extracted["art"]["images"] != len(images)):
                raise ValueError("原版代码或美术索引与实际恢复结果不符")
            modules, configs = extracted["compiled_modules"], extracted["config_files"]
        else:
            modules, configs = _verify_build(report, expected, scripts)
        source = {
            "runtime_sha256": digest, "source_engine": "defold", "standalone_verified": False,
            "code_files": len(scripts), "art_files": len(images), "compiled_modules": modules,
            "config_files": configs, "level_files": sum(name.startswith("custom/levels/") for name in scripts),
            "title": info.get("project", "title", fallback="Defold"), "version": info.get("project", "version", fallback=""),
        }
        if extracted:
            source.update(verification="extracted", art=extracted["art"])
        for name, value in zip(PRESERVE, (scripts, images, source), strict=True):
            write(name, json.dumps(value, ensure_ascii=False, sort_keys=True).encode())
        if vendor is not None:
            for name, path in _files(vendor):
                write("vendor/" + name, path.read_bytes())
        write("index.html", PLACEHOLDER.encode())
    return source


def _digest(path: Path) -> str:
    if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= project_imports.MAX_UPLOAD_BYTES:
        raise ValueError("交接包必须是非空且不超过 500 MB 的普通 ZIP 文件")
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _prepare_extracted(root: Path, runtime: Path, archive: Path, digest: str) -> dict:
    """只将还原的文本、游戏图片和可读索引送入生产目录。"""
    destination = archive.parent / "recovered"
    vendor, extracted = extract_runtime(root, runtime, destination)
    files = {k: path for k, path in _files(destination) if k.startswith(("defold/", "index/"))}
    expected = {k: hashlib.sha256(path.read_bytes()).hexdigest() for k, path in files.items()}
    return _write_bundle(archive, files, expected, digest, vendor, extracted)


def register_recovery(root: Path, owner: str, url: str, runtime: Path, recovered: Path | None = None,
                      *, vendor: Path | None = None) -> tuple[dict, dict]:
    """登记已获授权的运行包和同版本恢复交接。只有两个 ZIP 都签收后才原子替换本身份的链接索引。"""
    url = _url(url)
    record = _record(root, owner, url)
    digest = _digest(runtime)
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp) / "editable-project.zip"
        if recovered is None:
            source = _prepare_extracted(root, runtime, archive, digest)
        else:
            source = _pack(archive, recovered, runtime, digest, vendor)
        original = project_imports.import_registered_zip(root, owner, runtime.name, runtime, digest)
        package = project_imports.import_registered_zip(root, owner, archive.name, archive, _digest(archive))
    recovery = {**source, "runtime_upload_id": original["upload_id"], "package_sha256": package["sha256"]}
    origin = {"source_url": url, "package_kind": "recovered-source", "filename": package["filename"],
              "project_root": "", "archive_sha256": package["sha256"], "title": source["title"],
              "version": source["version"], "recovery": recovery}
    documents.write(record, origin)
    return _selection(package), origin


def _selection(package: dict) -> dict:
    return {"upload_id": package["upload_id"], "project_root": "", "preserve_paths": PRESERVE.copy()}


def resolve_recovery(root: Path, owner: str, url: str, digest: str | None = None) -> tuple[dict, dict] | None:
    """可按刚采集的原包摘要精确匹配。客户端、版本不符时不提供其他工程。"""
    url = _url(url)
    record = _record(root, owner, url)
    size = game_sources._file_size(record)
    if size is None:
        return None
    if size > 16_384:
        raise ValueError("恢复登记清单过大")
    try:
        origin = documents.read(record)
        source = origin["recovery"]
        if (origin["package_kind"] != "recovered-source" or source["standalone_verified"] is not False
                or not re.fullmatch("[0-9a-f]{32}", source["runtime_upload_id"])
                or not all(re.fullmatch("[0-9a-f]{64}", source[key]) for key in ("runtime_sha256", "package_sha256"))
                or origin["archive_sha256"] != source["package_sha256"]):
            raise ValueError
    except (TypeError, KeyError, ValueError) as error:
        raise ValueError("恢复登记清单格式不正确") from error
    if origin["source_url"] != url or (digest is not None and source["runtime_sha256"] != digest):
        return None
    # 每次都按当前客户端复核两个原始 ZIP 文件，避免过期的登记继续投产。
    original = project_imports.find_upload_by_digest(root, owner, source["runtime_sha256"],
                                                     upload_id=source["runtime_upload_id"])
    package = project_imports.find_upload_by_digest(root, owner, source["package_sha256"])
    if not original or not package:
        raise ValueError("恢复工程回执失效，请重新核验并登记同版原包和可编辑工程")
    # 从已验证的只读交接包回读原包摘要与计数，避免同一身份下两次不同恢复被索引错配。
    with zipfile.ZipFile(project_imports.storage(root) / package["upload_id"] / "source.zip") as archive:
        recovered = json.loads(archive.read("game-data/source.json"))
    if recovered != {k: v for k, v in source.items() if k not in {"runtime_upload_id", "package_sha256"}}:
        raise ValueError("恢复登记清单与可编辑工程内的版本不一致")
    return _selection(package), origin


def recover_uploaded(root: Path, owner: str, url: str, receipt: RecoveryRequired) -> tuple[tuple | None, str]:
    """只接受用户主动上传的同一版本。自动采集回执和其他身份的包不满足该条件。"""
    path = project_imports.supplied_runtime(root, owner, receipt.runtime_sha256)
    if path is None:
        return None, "请上传同版且可用于修改的运行 ZIP 后原参数重试，或登记同版可编辑工程。"
    if not _SLOT.acquire(blocking=False):
        raise CaptureBusy("恢复工具正在处理其他工程，请稍后重试")
    try:
        # 同一来源的并发请求依旧使用第一次成功的交接，不重复登记。
        ready = resolve_recovery(root, owner, url, receipt.runtime_sha256)
        return ready or register_recovery(root, owner, url, path), ""
    except (ValueError, OSError, configparser.Error):
        return None, "自动恢复未通过，请提供可编辑工程，或检查 Defold v5、完整分包、文本脚本、单页 UASTC 图集及工具安装。"
    finally:
        _SLOT.release()


def main():
    """离线维护命令，与工作流服务互斥，不占用公开 MCP 工具。"""
    from app import database
    from app.config import BASE_DIR
    parser = argparse.ArgumentParser(description="登记已授权的 Defold 运行包和同版代码美术恢复工程")
    parser.add_argument("--owner", required=True, help="项目调用方的存储范围")
    parser.add_argument("--url", required=True, help="原游戏 HTTPS 页面")
    parser.add_argument("--runtime", required=True, type=Path, help="原始运行 ZIP")
    parser.add_argument("--recovered", type=Path, help="含 SHA256SUMS.txt 的可信恢复目录，省略时直接读取 Defold v5 ZIP")
    parser.add_argument("--vendor", type=Path, help="本地浏览器依赖及许可证目录")
    arguments = parser.parse_args()
    with database.own_postgres_store():
        selection, origin = register_recovery(BASE_DIR.parent, **vars(arguments))
    print(json.dumps({"source_import": selection, "origin": origin}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
