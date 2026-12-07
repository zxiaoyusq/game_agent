"""检查网页构建的静态引用，并识别上传原包已经使用的广告脚本。"""

import re
from collections.abc import Callable
from html.parser import HTMLParser
from io import TextIOWrapper
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

from app.services.workflow.project_imports import storage


class HTMLResources(HTMLParser):
    """保留资源所在的标签，同一个远程地址出现在图片和脚本中须分别检查。"""

    def __init__(self):
        super().__init__()
        self.references: list[tuple[str, str]] = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag in {"script", "img", "audio", "video", "source", "iframe"} and attributes.get("src"):
            self.references.append((tag, attributes["src"].strip()))
        if tag == "link" and attributes.get("href"):
            relations = set(attributes.get("rel", "").lower().split())
            if relations.intersection({"stylesheet", "icon", "preload", "modulepreload"}):
                self.references.append((tag, attributes["href"].strip()))


def is_ad_script(url: str) -> bool:
    """只识别 HTTPS 广告脚本文件，与隔离浏览器识别的广告文件名一致。"""
    parts = urlsplit(url)
    return bool(parts.scheme == "https" and parts.hostname and parts.username is None and parts.password is None
                and re.search(r"/(?:adsdk(?:[._-][\w.-]+)?|adsbygoogle)\.js$", parts.path, re.I))


def original_ad_scripts(root: Path, settings: dict, page: str) -> set[str]:
    """从服务器保存的原 ZIP 同一 HTML 获取地址，兼容已有项目和自定义入口别名。"""
    relative = settings["entry"] if page == "index.html" else page
    member = PurePosixPath(settings["project_root"], settings["output_dir"], relative).as_posix()
    archive = storage(root) / settings["upload_id"] / "source.zip"
    parser = HTMLResources()
    with ZipFile(archive) as source:
        try:
            html = source.open(member)
        except KeyError:
            return set()
        # 原 ZIP 可包含很大的 HTML，只读取参与判定的这一页并分块解析。
        with html, TextIOWrapper(html, encoding="utf-8", errors="replace") as content:
            while chunk := content.read(65536):
                parser.feed(chunk)
        parser.close()
    return {url for tag, url in parser.references if tag == "script" and is_ad_script(url)}


def verify_resource_links(dist: Path, files: list[dict], *,
                          original_scripts: Callable[[str], set[str]] | None = None) -> list[dict]:
    """始终检查本地依赖。独立开发可单独记录原 HTML 的广告脚本，公开发布使用严格默认值。"""
    public_paths = {entry["path"] for entry in files}
    external_ads = []
    for entry in files:
        page = entry["path"]
        file = dist / page
        suffix = file.suffix.lower()
        if suffix not in {".html", ".htm", ".js", ".mjs", ".cjs", ".css"}:
            continue
        content = file.read_text(encoding="utf-8")
        if suffix in {".html", ".htm"}:
            parser = HTMLResources()
            parser.feed(content)
            references = parser.references
        elif suffix == ".css":
            paths = re.findall(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)", content)
            paths += re.findall(r"@import\s+['\"]([^'\"]+)['\"]", content)
            references = [("css", path) for path in paths]
        else:
            # 只检查字面量静态引用，运行时路径由浏览器补验。
            paths = re.findall(r"\b(?:import|export)\s+[^;\n]*?\bfrom\s*['\"]([^'\"]+)['\"]", content)
            paths += re.findall(r"(?:^|[;\n])\s*import\s*['\"]([^'\"]+)['\"]", content)
            paths += re.findall(r"\bimport\s*\(\s*['\"]([^'\"]+)['\"]\s*\)", content)
            paths += re.findall(r"\bnew\s+URL\(\s*['\"]([^'\"]+)['\"]\s*,\s*import\.meta\.url", content)
            references = [("js", path) for path in paths]
        # 仅在此页面确实出现候选广告脚本时打开原 ZIP，一页内只读取一次。
        allowed = None
        for tag, value in references:
            reference = value.strip()
            parsed = urlsplit(reference)
            if not reference or reference.startswith("#") or parsed.scheme in {"data", "blob"}:
                continue
            if original_scripts and tag == "script" and is_ad_script(reference):
                if allowed is None:
                    allowed = original_scripts(page)
                if reference in allowed:
                    external_ads.append({"page": page, "url": parsed._replace(query="", fragment="").geturl()})
                    continue
            if parsed.scheme or parsed.netloc or reference.startswith("/"):
                raise ValueError(f"网页资源必须使用包内相对路径，不能依赖域名根目录或远程资源：{page}")
            target = (file.parent / unquote(parsed.path)).resolve()
            if not target.is_relative_to(dist.resolve()) or target.relative_to(dist.resolve()).as_posix() not in public_paths:
                raise ValueError(f"网页资源引用越界或文件不存在：{page} → {reference}")
    return external_ads
