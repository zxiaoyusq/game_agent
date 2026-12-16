"""根据 MCP 上传收据汇总游戏。只读标题和工程元数据，不展开或执行游戏。"""

import json
import re
import unicodedata
import zipfile
import zlib
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath

from app.services import documents
from app.services.workflow import project_imports, reference_inputs

HEAD_BYTES = 64 * 1024
ENTRY_FILES = {"index.html", "game.html", "package.json", "game.json", "game.js"}
SKIP_DIRS = {name.casefold() for name in project_imports.SKIP_DIRS} | {"doc", "docs", "iads", "coverage"}


def _title(value) -> str:
    """去掉空白和通用占位标题，保留游戏自己的大小写。"""
    name = " ".join(value.split())[:200] if isinstance(value, str) else ""
    return "" if name.casefold() in {"game", "index", "untitled", "游戏", "vite app"} else name


class _GamePage(HTMLParser):
    """从真实标签提取网页标题和游戏运行特征，脚本正文始终作为文本处理。"""

    def __init__(self, data: bytes):
        super().__init__()
        self.title = ""
        self.in_title = False
        self.game_element = False
        self.script = False
        try:
            self.feed(data.decode("utf-8-sig", errors="replace"))
        except (ValueError, AssertionError):
            pass  # 允许旧 HTML 的不完整头部，仍可使用已读标题或包名。

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "script":
            self.script = True
        element = " ".join(str(attrs.get(key) or "") for key in ("id", "src")).lower()
        if tag == "canvas" or re.search(r"\b(game|phaser|unity|godot|cocos)(?:\b|canvas|container)", element):
            self.game_element = True

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def _archive_games(archive: zipfile.ZipFile, explicit_project: bool, fallback: str) -> tuple[str, ...]:
    # 先按目录归集候选入口。同一游戏常同时提供 index.html 和 game.html；
    # 不同子目录也可能分别装有独立游戏。
    roots = defaultdict(dict)
    for info in archive.infolist():
        path = PurePosixPath(info.filename)
        if path.name.lower() not in ENTRY_FILES or info.is_dir():
            continue
        if any(part.startswith(".") or part.casefold() in SKIP_DIRS for part in path.parent.parts):
            continue
        roots[path.parent][path.name.lower()] = info

    found = {}
    project_title = ""
    for root in sorted(roots, key=lambda path: (len(path.parts), path.as_posix())):
        if any(parent in found for parent in root.parents):
            continue
        files = roots[root]
        pages = []
        for entry in ("index.html", "game.html"):
            if entry in files:
                with archive.open(files[entry]) as stream:
                    pages.append(_GamePage(stream.read(HEAD_BYTES)))
        package = {}
        info = files.get("package.json")
        if info and info.file_size <= HEAD_BYTES:
            try:
                parsed = json.loads(archive.read(info))
                if isinstance(parsed, dict):
                    package = parsed
            except (UnicodeError, ValueError):
                pass
        dependencies = set()
        for section in ("dependencies", "devDependencies"):
            if isinstance(package.get(section), dict):
                dependencies.update(package[section])
        game_entry = (("game.html" in files and any(page.script for page in pages))
                      or {"game.js", "game.json"} <= files.keys()
                      or any(page.game_element and page.script for page in pages)
                      or bool(dependencies & {"phaser", "pixi.js", "playcanvas", "@babylonjs/core", "cc"}))
        html_names = (_title(page.title) for page in pages)
        name = next(filter(None, html_names), "") or _title(package.get("displayName")) or _title(package.get("name"))
        if game_entry:
            found[root] = name
        elif explicit_project and not project_title:
            # 没有可识别入口的显式工程按一个包取名，避免把其中的 npm 子库逐个当成游戏。
            project_title = name
    if not found:
        return (project_title or fallback,) if explicit_project else ()
    return tuple(name or (root.name if len(found) > 1 and root.name else fallback) for root, name in found.items())


@dataclass(frozen=True)
class _Upload:
    filename: str
    client: str
    source: str
    size: int
    at: float
    digest: str
    path: Path
    estimated_time: bool = False


@lru_cache(maxsize=256)
def _project_upload(record_path: Path, mtime_ns: int) -> _Upload | None:
    """只缓存收据的展示字段，历史工程清单可能含有数万条文件摘要。"""
    record = documents.read(record_path)
    if not record["owner"].startswith("mcp:"):
        return None
    # 旧工程收据没有时间字段，使用首次原子提交的收据文件时间。
    at = datetime.fromisoformat(record["created_at"]).timestamp() if record.get("created_at") else mtime_ns / 1e9
    return _Upload(record["filename"], record["owner"][4:], "project", record["bytes"], at,
                   record["sha256"], record_path.parent / "source.zip", not record.get("created_at"))


def _uploads(root: Path):
    for path in documents.paths(project_imports.storage(root), "*/record.json"):
        if not re.fullmatch(r"[a-f0-9]{32}", path.parent.name) or path.parent.is_symlink() or path.is_symlink():
            continue
        # PostgreSQL 的记录没有磁盘 inode，历史条目用原工程 ZIP 的时间作为保底。
        artifact = path.parent / "source.zip" if documents.manages(path) else path
        upload = _project_upload(path, artifact.stat().st_mtime_ns if artifact.exists() else 0)
        if upload:
            yield upload
    for client, item, path in reference_inputs.iter_uploaded_game_files(root):
        yield _Upload(item["name"], client, "reference", item["bytes"], datetime.fromisoformat(item["created_at"]).timestamp(),
                      item["sha256"], path)


@lru_cache(maxsize=256)
def _game_names(path: Path, mtime_ns: int, size: int, filename: str, explicit_project: bool) -> tuple[str, ...]:
    """同一份磁盘内容只识别一次，文件变化后自动失效。"""
    fallback = Path(filename).stem.replace("_", " ")
    if path.suffix.lower() == ".html":
        with path.open("rb") as file:
            page = _GamePage(file.read(HEAD_BYTES))
        return (_title(page.title) or fallback,) if page.game_element and page.script else ()
    with zipfile.ZipFile(path) as archive:
        return _archive_games(archive, explicit_project, fallback)


def uploaded_games(root: Path) -> dict:
    """按内容合并两种入口的相同包，再按游戏标题合并版本。调用统计的时间窗不影响清单。"""
    by_digest = defaultdict(list)
    for upload in _uploads(root):
        by_digest[upload.digest].append(upload)

    games = {}
    package_count = unreadable = 0
    for uploads in by_digest.values():
        uploads.sort(key=lambda item: (item.at, item.filename, item.client, item.source))
        explicit = any(item.source == "project" for item in uploads)
        # 同一内容可以来自多个入口，其中一份已移走时仍可从其他副本识别。
        for path in dict.fromkeys(item.path for item in uploads):
            if path.is_symlink():
                continue
            try:
                stat = path.stat()
                names = _game_names(path, stat.st_mtime_ns, stat.st_size, uploads[0].filename, explicit)
                break
            except (OSError, zipfile.BadZipFile, EOFError, RuntimeError, zlib.error):
                continue
        else:
            unreadable += 1
            names = (Path(uploads[0].filename).stem,) if explicit else ()
        if not names:
            continue
        package_count += 1
        # 相同标题在一个包内也只记一次，展开后仍可逐条查看客户端、来源与文件名。
        titles = {unicodedata.normalize("NFKC", name).casefold(): name for name in names}
        for key, name in titles.items():
            game = games.setdefault(key, {"name": name, "package_count": 0, "uploads": []})
            game["package_count"] += 1
            game["uploads"].extend({"filename": item.filename, "source": item.source, "client": item.client,
                                    "bytes": item.size, "uploaded_at": item.at, "estimated_time": item.estimated_time}
                                   for item in uploads)
    for game in games.values():
        game["uploads"].sort(key=lambda item: item["uploaded_at"], reverse=True)
    items = sorted(games.values(), key=lambda game: (-game["uploads"][0]["uploaded_at"], game["name"]))
    return {"total_games": len(items), "total_packages": package_count, "unreadable_packages": unreadable, "items": items}
