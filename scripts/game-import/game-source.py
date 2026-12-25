"""工厂维护工具。取得游戏工程或渠道运行包，核验后登记到团队链接目录。"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.services.workflow.game_sources import RegisteredSource, normalize_game_url, portal_page
from app.services.workflow.level_assets import require_level_assets
from app.services.workflow.project_engines import candidate_roots
from app.services.workflow.project_imports import MAX_UPLOAD_BYTES, archive_manifest, relative_path
from portal_release import capture_portal
from y8_release import capture_y8


def file_digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def fetch_github(args):
    """从 GitHub 官方归档域下载明确锁定的提交，不依赖分支最新状态或本机账号。"""
    url = normalize_game_url(args.url)
    match = re.fullmatch(
        r"https://github\.com/([\w.-]+)/([\w.-]+)/(?:tree|commit)/([a-fA-F0-9]{40})/?", url, re.ASCII
    )
    if not match:
        raise ValueError("开发工程获取需要 GitHub 仓库内带完整 40 位提交哈希的 tree 或 commit 链接")
    owner, repo, commit = match.groups()
    if any(part.startswith(".") for part in (owner, repo)):
        raise ValueError("仓库地址无效")
    download_url = f"https://codeload.github.com/{owner}/{repo}/legacy.zip/{commit}"
    output = args.output.resolve()
    if output.exists():
        raise ValueError("下载目录已存在，请选择新目录")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".repo-", dir=output.parent) as work:
        staging = Path(work) / "result"
        staging.mkdir()
        archive = staging / f"{repo}-{commit[:12]}-source.zip"
        with httpx.Client(trust_env=False, follow_redirects=False, timeout=45) as client:
            with client.stream("GET", download_url) as response:
                response.raise_for_status()
                if response.status_code != 200 or "content-range" in response.headers:
                    raise ValueError("提交归档没有完整返回")
                with archive.open("xb") as target:
                    for part in response.iter_bytes(128 * 1024):
                        if target.tell() + len(part) > MAX_UPLOAD_BYTES:
                            raise ValueError("仓库归档超过工厂允许的 ZIP 上限")
                        target.write(part)
        manifest = archive_manifest(archive)
        names = {row["path"] for row in manifest["files"]}
        roots = candidate_roots(names)
        receipt = {"source_url": url, "archive_url": download_url, "commit": commit,
                   "filename": archive.name, "archive_sha256": file_digest(archive),
                   "file_count": len(names), "candidate_roots": roots, "skipped": manifest["skipped"]}
        (staging / "source.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
        staging.rename(output)
    print(f"已取得固定提交 {commit}，工程候选根目录为 {roots}，ZIP SHA-256 {receipt['archive_sha256']}")


def register(args):
    """只把校验过的包加入团队目录，先发布内容寻址文件，再原子切换来源记录。"""
    archive = args.archive.resolve()
    if not archive.is_file() or not 0 < archive.stat().st_size <= MAX_UPLOAD_BYTES:
        raise ValueError("需要不超过 500 MB 的本地工程 ZIP")
    filename = archive.name
    if not filename.lower().endswith(".zip") or relative_path(filename) != filename:
        raise ValueError("文件名应为普通 ZIP 文件名")
    if any(not label.isprintable() or label != label.strip() for label in (filename, args.title, args.version)):
        raise ValueError("名称、版本和 ZIP 文件名须为无首尾空格的可显示文本")
    url = normalize_game_url(args.url)
    # 同一应用的多语言入口、标题改动和广告锚点共用应用编号。
    if (page := portal_page(url)) and page[0] == "yandex":
        url = page[1]
    library = ROOT / "resources/game-sources"
    records, archives = library / "records", library / "archives"
    if any(path.is_symlink() for path in (records, archives, library, *library.parents)):
        raise ValueError("链接登记目录不能经过符号链接")
    records.mkdir(parents=True, exist_ok=True)
    archives.mkdir(exist_ok=True)
    receipt_file = records / (hashlib.sha256(url.encode()).hexdigest() + ".json")
    # 校验私有暂存副本，防止原 ZIP 被替换后，登记哈希与最终入库内容不一致。
    with tempfile.TemporaryDirectory(prefix=".prepare-", dir=library) as directory:
        staging = Path(directory)
        prepared = staging / "source.zip"
        shutil.copyfile(archive, prepared)
        manifest = archive_manifest(prepared)
        digest = file_digest(prepared)
        # 本工具生成的采集目录附带回执，登记时核对原字节与离线结论。团队自主核验 ZIP 仍走原有入口。
        capture_receipt = archive.with_name("capture.json")
        if capture_receipt.is_file():
            capture = json.loads(capture_receipt.read_bytes())
            if capture.get("platform") in {"crazygames", "poki", "owned"}:
                if (capture.get("filename") != filename or capture.get("archive_sha256") != digest
                        or portal_page(url) != (capture["platform"], capture.get("source_url"))
                        or args.kind != "web-release"):
                    raise ValueError("采集回执与本次登记的文件、页面或包类型不一致")
                if capture.get("status") != "verified_runtime" or capture.get("eligible_for_registration") is not True:
                    raise ValueError("该发布包尚未通过本地玩法验证，不能用这一采集回执建立工程基线")
        names = {row["path"] for row in manifest["files"]}
        roots = candidate_roots(names)
        if args.project_root is None and len(roots) != 1:
            raise ValueError(f"需要选择确切工程根目录，候选为 {roots}；使用 --project-root 指定")
        project_root = relative_path(args.project_root, empty=True) if args.project_root is not None else roots[0]
        if project_root not in roots:
            raise ValueError(f"选择的工程根目录不在候选中：{roots}")
        if args.kind == "web-release":
            prefix = project_root + "/" if project_root else ""
            if prefix + "index.html" not in names:
                raise ValueError("声明为 Web 发布包的根目录需要 index.html")
            # 即使管理员使用的是旧回执，也以待登记的实际发布包为准。
            require_level_assets(prepared, project_root=project_root)
        source = RegisteredSource(source_url=url, archive_sha256=digest, filename=filename,
                                  project_root=project_root, package_kind=args.kind,
                                  version=args.version, title=args.title)
        destination = archives / (digest + ".zip")
        # 硬链接以独占语义发布，竞态下只复用字节一致的已有对象。
        try:
            os.link(prepared, destination)
        except FileExistsError:
            if destination.is_symlink() or not destination.is_file() or file_digest(destination) != digest:
                raise ValueError("内容库已有同名文件，但与登记 SHA-256 不符")
        pending = staging / "record.json"
        pending.write_text(source.model_dump_json(indent=2) + "\n", encoding="utf-8")
        if args.replace:
            os.replace(pending, receipt_file)
        else:
            try:
                os.link(pending, receipt_file)
            except FileExistsError:
                if receipt_file.is_symlink() or RegisteredSource.model_validate_json(receipt_file.read_bytes()) != source:
                    raise ValueError("链接已经登记了其他版本；切换确认过的版本请显式使用 --replace")
    print(f"已登记 {source.title} {source.version}（{source.package_kind}），原包 SHA-256 {digest}")
    print(f"工厂来源链接 {url}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    portal = commands.add_parser("capture", help="核验授权 H5 发布目录、Y8、CrazyGames 或 Poki 的游戏构建并出具回执")
    portal.add_argument("url", help="官方游戏详情页")
    portal.add_argument("--output", type=Path, required=True, help="新建的结果目录")
    portal.add_argument("--metadata-only", action="store_true", help="仅核对 Poki 详情页身份和登记版本，不下载运行包")
    portal.add_argument("--actions", type=Path, help="在线与断网回放使用的玩家操作和结果断言 JSON")
    portal.add_argument("--require-files", type=Path, help="游戏声明的必需文件路径 JSON 数组，仅用于核对覆盖率")
    portal.add_argument("--sessions", type=int, choices=range(1, 11), default=1, help="同一版本正常试玩次数，用于收集延迟加载或随机资源")
    portal.add_argument("--compare-build", type=Path, help="Y8 开发者同渠道对照构建")
    portal.set_defaults(run=capture_portal)
    capture = commands.add_parser("capture-y8", help="从真实试玩入口获取同一发布目录的文件")
    capture.add_argument("url", help="Y8 游戏详情页")
    capture.add_argument("--compare-build", type=Path, help="开发者同渠道构建 ZIP，按其目录获取并核对每个文件")
    capture.add_argument("--output", type=Path, required=True, help="新的输出目录")
    capture.set_defaults(run=capture_y8)
    repository = commands.add_parser("fetch-github", help="下载 GitHub 固定提交的开发工程")
    repository.add_argument("url", help="带完整提交哈希的 GitHub 地址")
    repository.add_argument("--output", type=Path, required=True, help="新的输出目录")
    repository.set_defaults(run=fetch_github)
    add = commands.add_parser("register", help="为可信团队链接登记已核验的工程 ZIP")
    add.add_argument("url", help="工厂收到的游戏页面或开发者工程链接")
    add.add_argument("archive", type=Path, help="本地已核验的游戏包")
    add.add_argument("--kind", choices=["web-release", "developer-source"], required=True)
    add.add_argument("--title", required=True, help="产品名称")
    add.add_argument("--version", required=True, help="渠道版本或源码提交")
    add.add_argument("--project-root", help="有多个候选时指定 ZIP 中的相对根目录")
    add.add_argument("--replace", action="store_true", help="显式将已登记链接切换到新版本")
    add.set_defaults(run=register)
    args = parser.parse_args()
    try:
        parser.exit(args.run(args) or 0)
    except (ValueError, OSError, httpx.HTTPError, zipfile.BadZipFile, subprocess.TimeoutExpired) as error:
        parser.exit(1, f"获取或登记失败：{error}\n")


if __name__ == "__main__":
    main()
