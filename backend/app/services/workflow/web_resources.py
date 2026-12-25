"""检查网页构建的静态引用，并识别上传原包已经使用的广告脚本。"""

import json
import re
from collections.abc import Callable
from html.parser import HTMLParser
from io import TextIOWrapper
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

from app.services.workflow.project_imports import storage

# 只接受已知平台的 SDK 文件，不能按域名放行其他资源。动态加载时还要核对原包的同一脚本。
PLATFORM_SDK = re.compile(
    r"https://(?:cdn\.y8\.com/minimal-sdk/\d+-\d+/y8\.min|sdk\.crazygames\.com/crazygames-sdk-v\d+)\.js(?:\?[^#\s]+)?"
)
SDK_LITERAL = re.compile(r"""(['"])(https://(?:cdn\.y8\.com|sdk\.crazygames\.com)/[^'"\s]+\.js(?:\?[^'"\s]*)?)\1""")


class HTMLResources(HTMLParser):
    """保留资源所在的标签，同一个远程地址出现在图片和脚本中须分别检查。"""

    def __init__(self):
        super().__init__()
        self.references: list[tuple[str, str]] = []
        self.import_maps: list[str] = []
        self.in_import_map = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "script" and (attributes.get("type") or "").lower() == "importmap":
            self.in_import_map = True
        if tag in {"script", "img", "audio", "video", "source", "iframe"} and attributes.get("src"):
            self.references.append((tag, attributes["src"].strip()))
        if tag == "link" and attributes.get("href"):
            relations = set((attributes.get("rel") or "").lower().split())
            if relations.intersection({"stylesheet", "icon", "preload", "modulepreload"}):
                kind = "stylesheet" if relations == {"stylesheet"} else tag
                if "icon" in relations and relations <= {"icon", "shortcut"}:
                    kind = "icon"
                self.references.append((kind, attributes["href"].strip()))

    def handle_data(self, data):
        if self.in_import_map:
            self.import_maps.append(data)

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_import_map = False


def is_ad_script(url: str) -> bool:
    """只识别 HTTPS 广告脚本文件，与隔离浏览器识别的广告文件名一致。"""
    parts = urlsplit(url)
    return bool(parts.scheme == "https" and parts.hostname and parts.username is None and parts.password is None
                and re.search(r"/(?:adsdk(?:[._-][\w.-]+)?|adsbygoogle)\.js$", parts.path, re.I))


def _archive_references(source: ZipFile, member: str) -> list[tuple[str, str]]:
    """原包可能包含大型单文件网页或游戏脚本，分块扫描，避免把整个文件载入内存。"""
    with source.open(member) as raw, TextIOWrapper(raw, encoding="utf-8", errors="replace") as content:
        if member.lower().endswith((".html", ".htm")):
            parser = HTMLResources()
            while chunk := content.read(65536):
                parser.feed(chunk)
            parser.close()
            return parser.references
        # SDK 地址可能横跨两个读取块。保留交界处并去重，无法完整识别的长地址不予豁免。
        tail = ""
        scripts = set()
        while chunk := content.read(65536):
            block = tail + chunk
            scripts.update(url for _, url in SDK_LITERAL.findall(block))
            tail = block[-4096:]
        return [("script", url) for url in sorted(scripts)]


def original_ad_scripts(root: Path, settings: dict, page: str) -> set[str]:
    """从服务器保存的原 ZIP 同一 HTML 获取地址，兼容已有项目和自定义入口别名。"""
    relative = settings["entry"] if page == "index.html" else page
    member = PurePosixPath(settings["project_root"], settings["output_dir"], relative).as_posix()
    archive = storage(root) / settings["upload_id"] / "source.zip"
    with ZipFile(archive) as source:
        try:
            refs = _archive_references(source, member)
        except KeyError:
            return set()
    return {url for tag, url in refs if tag == "script" and is_ad_script(url)}


def original_package_resources(root: Path, settings: dict) -> list[dict]:
    """仅从服务器原 ZIP 取出可断网降级的外链，保留来源文件、类型与完整查询串。"""
    base = PurePosixPath(settings["project_root"], settings["output_dir"])
    resources = []
    with ZipFile(storage(root) / settings["upload_id"] / "source.zip") as source:
        for member in source.infolist():
            path = PurePosixPath(member.filename)
            suffix = path.suffix.lower()
            if not path.is_relative_to(base) or suffix not in {".html", ".htm", ".js", ".mjs", ".cjs"}:
                continue
            page = path.relative_to(base).as_posix()
            if page == "index.html" and settings["entry"] != page:
                continue  # 自定义入口会覆盖暂存的 index.html，不能合并两页的外链权限。
            for kind, url in _archive_references(source, member.filename):
                sdk = kind == "script" and (PLATFORM_SDK.fullmatch(url) or is_ad_script(url))
                font = kind == "stylesheet" and re.fullmatch(r"https://fonts\.googleapis\.com/css2?\?[^#\s]+", url)
                if sdk or font:
                    resources.append({"page": page, "type": kind, "url": url})
                    if page == settings["entry"] and page != "index.html":
                        resources.append({"page": "index.html", "type": kind, "url": url})
    # 资源表作为隔离执行器参数传入；超过上限时拒绝验收，避免部分匹配。
    if len(json.dumps(resources)) > 65536:
        raise ValueError("原包外链清单超过允许上限")
    return resources


def _local_imports(parser: HTMLResources, page: str) -> dict[str, str]:
    """区分单文件映射和以斜杠结尾的目录前缀，二者都必须落在网页包内。"""
    imports = {}
    for text in parser.import_maps:
        mapping = json.loads(text)
        if not isinstance(mapping, dict) or not isinstance(mapping.get("imports"), dict) or mapping.get("scopes"):
            raise ValueError(f"网页模块映射无效或含不支持的作用域：{page}")
        for name, target in mapping["imports"].items():
            if not name or not isinstance(target, str) or not target.startswith(("./", "../")):
                raise ValueError(f"网页模块映射必须使用包内相对路径：{page}")
            prefix = name.endswith("/")
            if prefix != target.endswith("/") or (prefix and ("?" in target or "#" in target)):
                raise ValueError(f"网页模块目录映射的两端都必须以斜杠结束：{page}")
            imports[name] = target
            parser.references.append(("import-prefix" if prefix else "importmap", target))
    return imports


def verify_resource_links(dist: Path, files: list[dict], *,
                          original_scripts: Callable[[str], set[str]] | None = None,
                          package_resources: list[dict] | None = None,
                          optional_resource: Callable[[dict, str, str], bool] | None = None) -> list[dict]:
    """始终检查本地依赖。独立开发可单独记录原 HTML 的广告脚本，公开发布使用严格默认值。"""
    public_paths = {entry["path"] for entry in files}
    external_ads = []
    imports = {}
    prefixes = []
    # 入口页面先解析，避免 JS 排在入口前面时漏掉本地模块别名。
    if package_resources is not None:
        files = sorted(files, key=lambda item: item["path"] != "index.html")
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
            if package_resources is not None:
                aliases = _local_imports(parser, page)
                if page == "index.html":
                    imports = aliases
                    # 浏览器优先使用精确匹配，其次是最长匹配前缀。别名目标以入口页面为基准。
                    prefixes = sorted((key for key in imports if key.endswith("/")), key=len, reverse=True)
            references = parser.references
        elif suffix == ".css":
            paths = re.findall(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)", content)
            paths += re.findall(r"@import\s+['\"]([^'\"]+)['\"]", content)
            references = [("css", path) for path in paths]
        else:
            # 静态导入与按需导入分别标记。两者都要经过同一套路径和外链检查。
            paths = re.findall(r"\b(?:import|export)\s+[^;\n]*?\bfrom\s*['\"]([^'\"]+)['\"]", content)
            paths += re.findall(r"(?:^|[;\n])\s*import\s*['\"]([^'\"]+)['\"]", content)
            references = [("module", path) for path in paths]
            references.extend(("dynamic", path) for path in re.findall(
                r"\bimport\s*\(\s*['\"]([^'\"]+)['\"]\s*\)", content))
            references.extend(("js", path) for path in re.findall(
                r"\bnew\s+URL\(\s*['\"]([^'\"]+)['\"]\s*,\s*import\.meta\.url", content))
            if package_resources is not None:
                references.extend(("script", url) for _, url in SDK_LITERAL.findall(content))
        # 仅在此页面确实出现候选广告脚本时打开原 ZIP，一页内只读取一次。
        allowed = None
        for tag, value in references:
            reference = value.strip()
            parsed = urlsplit(reference)
            if not reference or reference.startswith("#") or parsed.scheme in {"data", "blob"}:
                continue
            base = file.parent
            if tag in {"module", "dynamic"} and not (parsed.scheme or reference.startswith(("/", "./", "../"))):
                if reference in imports and not reference.endswith("/"):
                    continue  # 精确映射的目标已随入口页核验。
                if prefix := next((key for key in prefixes if reference.startswith(key)), None):
                    base = (dist / unquote(imports[prefix])).resolve()
                    relative = unquote(parsed.path[len(prefix):])
                    # 映射目录存在不代表导入的文件存在，也不允许借后缀回退到上层目录。
                    if not relative or "\\" in relative or relative.startswith("/") or ".." in relative.split("/"):
                        raise ValueError(f"网页模块路径越界或缺少文件名：{page} → {reference}")
                    parsed = parsed._replace(path=parsed.path[len(prefix):])
            if package_resources is not None and {"page": page, "type": tag, "url": reference} in package_resources:
                if tag == "script":
                    external_ads.append({"page": page, "url": parsed._replace(query="", fragment="").geturl()})
                continue
            if original_scripts and tag == "script" and is_ad_script(reference):
                if allowed is None:
                    allowed = original_scripts(page)
                if reference in allowed:
                    external_ads.append({"page": page, "url": parsed._replace(query="", fragment="").geturl()})
                    continue
            if parsed.scheme or parsed.netloc or reference.startswith("/"):
                raise ValueError(f"网页资源必须使用包内相对路径，不能依赖域名根目录或远程资源：{page}")
            target = (base / unquote(parsed.path)).resolve()
            if tag == "import-prefix" and target.is_relative_to(dist.resolve()):
                directory = target.relative_to(dist.resolve())
                if any(directory in PurePosixPath(name).parents for name in public_paths):
                    continue
                raise ValueError(f"网页模块映射目录没有可用文件：{page} → {reference}")
            if not target.is_relative_to(dist.resolve()):
                raise ValueError(f"网页资源引用越界或文件不存在：{page} → {reference}")
            # new URL("../../", import.meta.url) 可用来定位包内资源根目录，不表示加载一个文件。
            if tag == "js" and parsed.path.endswith("/") and target.is_dir():
                continue
            relative = target.relative_to(dist.resolve()).as_posix()
            if relative not in public_paths:
                lazy_module = tag == "dynamic" and reference.startswith("./") and target.suffix in {".js", ".mjs"}
                if (lazy_module or tag == "icon") and optional_resource and optional_resource(entry, relative, tag):
                    continue
                raise ValueError(f"网页资源引用越界或文件不存在：{page} → {reference}")
    return external_ads
