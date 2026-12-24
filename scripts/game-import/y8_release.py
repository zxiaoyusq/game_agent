"""从 Y8 公开试玩页获取一个构建。按实际浏览器响应或已知渠道构建清单确定文件边界。"""

import concurrent.futures
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, unquote, urljoin, urlsplit

import httpx

from app.services.workflow.game_sources import normalize_game_url
from app.services.workflow.level_assets import audit_level_assets, level_asset_error
from app.services.workflow.project_imports import (
    MAX_ENTRIES, MAX_EXPANDED_BYTES, MAX_MEMBER_BYTES, MAX_UPLOAD_BYTES,
    archive_manifest, relative_path,
)

CDN = "https://item-cdn.y8.com"


class Y8GameFrame(HTMLParser):
    """只认游戏容器中实际声明的 iframe，同时兼容页面直接提供的播放节点。"""

    def __init__(self):
        super().__init__()
        self.entries = set()
        self.slug = None

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get("id") == "item-container":
            self.slug = values.get("data-slug")
            if values.get("async_content"):
                inner = Y8GameFrame()
                inner.feed(values["async_content"])
                self.entries.update(inner.entries)
        if tag == "iframe" and values.get("id") == "item-direct-container":
            entry = values.get("data-src") or values.get("src")
            if entry:
                self.entries.add(entry)


def discover(client, page_url):
    """不把介绍页、广告 iframe 或其他游戏条目的文件当作当前产品的入口。"""
    canonical = normalize_game_url(page_url)
    if not re.fullmatch(r"https://www\.y8\.com/games/[A-Za-z0-9_-]+", canonical):
        raise ValueError("自动采集需要 Y8 游戏详情页，其他团队来源请使用登记 ZIP 入口")
    response = client.get(page_url)
    response.raise_for_status()
    if len(response.content) > 4_000_000:
        raise ValueError("游戏介绍页超过读取上限")
    parser = Y8GameFrame()
    parser.feed(response.text)
    if len(parser.entries) != 1 or (parser.slug and parser.slug != canonical.split("/")[-1]):
        raise ValueError("未找到与该详情页唯一匹配的公开游戏入口，请使用开发者工程或已有团队包")
    entry = urljoin(page_url, parser.entries.pop())
    parsed = urlsplit(entry)
    if (not entry.startswith(CDN + "/") or parsed.fragment or
            not parsed.path.endswith("/index.html") or parsed.path.count("/") < 2):
        raise ValueError("此游戏的托管形态不在当前 Y8 发布包适配范围")
    relative_path(unquote(parsed.path[1:]))
    return canonical, entry


def release_member(entry, url):
    """将响应映射为同一构建目录内的文件，查询参数只参与来源识别。"""
    parsed = urlsplit(url)
    base_path = unquote(urlsplit(entry).path).rsplit("/", 1)[0] + "/"
    path = unquote(parsed.path)
    if not url.startswith(CDN + "/") or parsed.fragment or not path.startswith(base_path):
        raise ValueError("文件来源不属于入口所在的 CDN 构建目录")
    if re.search(r"%[\da-fA-F]{2}", path):
        raise ValueError("不接受双重编码的包内路径")
    return relative_path(path[len(base_path):])


def observe(page_url, entry, result_path):
    """用匿名浏览器实际进入该游戏，失败或仅出现介绍页时保留等待语义。"""
    script = Path(__file__).with_name("observe-y8.mjs")
    process = subprocess.run(
        ["node", str(script), page_url, entry, str(result_path)], timeout=120, check=False
    )
    if process.returncode != 0 or not result_path.is_file():
        raise ValueError("浏览器未能完成公开试玩观察")
    record = json.loads(result_path.read_bytes())
    if record.get("entry") != entry or not record.get("loaded") or not record.get("urls"):
        raise ValueError("未观察到对应构建的可运行游戏表面，当前无法形成试玩基线")
    return record


def plan_downloads(entry, observation, reference):
    """按原始请求 URL 获取实际字节。相同本地路径的不同查询变体须在落包前比对。"""
    urls = {entry}
    expected = {}
    if observation:
        urls.update(observation["urls"])
    if reference:
        if reference.stat().st_size > MAX_UPLOAD_BYTES:
            raise ValueError("用于对照的渠道构建 ZIP 过大")
        manifest = archive_manifest(reference)
        if manifest["skipped"]:
            raise ValueError("渠道构建含应排除的文件，请检查输入 ZIP")
        expected = {row["path"]: row for row in manifest["files"]}
        if "index.html" not in expected:
            raise ValueError("请提供以 index.html 为根入口的实际渠道构建 ZIP")
        prefix = entry.split("?")[0].rsplit("/", 1)[0] + "/"
        urls.update(prefix + quote(name, safe="/") for name in expected if name != "index.html")
    if len(urls) > MAX_ENTRIES:
        raise ValueError("资源请求数超过工程限制")
    return [(url, release_member(entry, url)) for url in sorted(urls)], expected


def download(client, item, folder, expected):
    """只读取当前构建的普通 HTTP 200，不跟随跳转，不接受错误页和部分响应。"""
    number, (url, name) = item
    target = folder / str(number)
    size = 0
    hasher = hashlib.sha256()
    # 同名请求各写临时文件，避免不同查询返回的内容并发覆盖。
    with client.stream("GET", url) as response:
        if response.status_code != 200 or "content-range" in response.headers:
            raise ValueError(f"资源未完整返回 HTTP 200：{name}（{response.status_code}）")
        mime = response.headers.get("content-type", "").lower()
        if "html" in mime and not name.lower().endswith((".htm", ".html")):
            raise ValueError(f"资源实际返回了 HTML 页面：{name}")
        with target.open("xb") as outgoing:
            for chunk in response.iter_bytes(128 * 1024):
                size += len(chunk)
                if size > (expected["bytes"] if expected is not None else MAX_MEMBER_BYTES):
                    raise ValueError(f"响应超过文件大小限制：{name}")
                hasher.update(chunk)
                outgoing.write(chunk)
    digest = hasher.hexdigest()
    if expected is not None and (size != expected["bytes"] or digest != expected["sha256"]):
        raise ValueError(f"渠道文件与对照构建的字节不同：{name}")
    return target, {"path": name, "url": url, "bytes": size, "sha256": digest,
                    "last_modified": response.headers.get("last-modified")}


def archive_date(timestamp):
    """用上游入口时间生成稳定 ZIP，缺失或无效时使用 ZIP 基准日期。"""
    try:
        date = parsedate_to_datetime(timestamp).astimezone(timezone.utc)
        if 1980 <= date.year <= 2107:
            return date.timetuple()[:6]
    except (TypeError, ValueError, OverflowError):
        pass
    return (1980, 1, 1, 0, 0, 0)


def capture_y8(args):
    """先取得文件并核对来源，再一次性输出 ZIP 和凭据；中途失败不留下成功包。"""
    output = args.output.resolve()
    if output.exists():
        raise ValueError("采集输出目录已存在，请选择新目录")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".capture-", dir=output.parent) as work:
        temp = Path(work)
        files = temp / "files"
        files.mkdir()
        ready = temp / "ready"
        ready.mkdir()
        with httpx.Client(timeout=35, trust_env=False, follow_redirects=False) as client:
            canonical, entry = discover(client, args.url)
            observation = None
            if args.compare_build is None:
                observation = observe(args.url, entry, ready / "observation.json")
            queue, expected = plan_downloads(entry, observation, args.compare_build)
            received = {}
            total = 0
            # 四个并发连接限制采集速率；分小批处理，避免一处超限后继续下载整批资源。
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                for start in range(0, len(queue), 4):
                    batch = queue[start:start + 4]
                    futures = [pool.submit(download, client, (i, item), files, expected.get(item[1]))
                               for i, item in enumerate(batch, start)]
                    for future in futures:
                        target, row = future.result()
                        name = row["path"]
                        total += row["bytes"]
                        if total > MAX_EXPANDED_BYTES:
                            raise ValueError("采集内容超过工程解包大小限制")
                        if name in received:
                            previous = received[name][1]
                            if previous["sha256"] != row["sha256"]:
                                raise ValueError(f"同一路径的查询变体返回不同内容：{name}")
                            previous.setdefault("also_requested_as", []).append(row["url"])
                            target.unlink()
                        else:
                            received[name] = (target, row)
        # 不重写 import、SDK 或游戏逻辑。时间和顺序固定，同一批原字节可重复核验。
        filename = canonical.rsplit("/", 1)[1] + ".zip"
        archive = ready / filename
        stamp = archive_date(received["index.html"][1]["last_modified"])
        with zipfile.ZipFile(archive, "w") as package:
            for name, (path, _) in sorted(received.items()):
                info = zipfile.ZipInfo(name, stamp)
                info.external_attr = 0o100644 << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                with path.open("rb") as src, package.open(info, "w") as dest:
                    shutil.copyfileobj(src, dest, 1024 * 1024)
        if archive.stat().st_size > MAX_UPLOAD_BYTES:
            raise ValueError("发布 ZIP 超过工厂导入上限")
        verified = archive_manifest(archive)
        if verified["skipped"] or len(verified["files"]) != len(received):
            raise ValueError("ZIP 中含导入流程会跳过的内容，请检查文件清单")
        with archive.open("rb") as source:
            digest = hashlib.file_digest(source, "sha256").hexdigest()
        receipt = {"source_url": canonical, "entry": entry, "observed_at": datetime.now(timezone.utc).isoformat(),
                   "coverage": "channel-build-match" if expected else "observed-runtime",
                   "compared_files": len(expected), "filename": filename, "archive_sha256": digest,
                   "external_origins": observation["external_origins"] if observation else None,
                   "files": [row for _, (_, row) in sorted(received.items())]}
        audit = audit_level_assets(archive)
        receipt.update(level_assets=audit, missing_required=audit["missing"])
        if error := level_asset_error(audit):
            receipt.update(status="incomplete_runtime", reason=error, eligible_for_registration=False)
        (ready / "capture.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
        ready.rename(output)
    if error:
        print(error)
        return 2
    print(f"已保存 {len(received)} 个发布文件，覆盖范围 {receipt['coverage']}，ZIP SHA-256 {digest}")
