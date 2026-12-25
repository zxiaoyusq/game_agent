"""把公开游戏详情页解析为有版本、有文件凭据、可在断网环境复验的 Web 发布包。"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import httpx

from app.services.workflow.game_sources import normalize_game_url, portal_page
from app.services.workflow.level_assets import audit_level_assets, level_asset_error, replay_incomplete
from app.services.workflow.project_imports import (
    MAX_ENTRIES, MAX_EXPANDED_BYTES, MAX_MEMBER_BYTES, MAX_UPLOAD_BYTES,
    archive_manifest, relative_path, skip_import_path,
)
from y8_release import capture_y8

UUID = r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"
PAGE_LIMIT = 4_000_000


class PageState(HTMLParser):
    """只读取页面本身的状态脚本。外部脚本、推荐卡片和广告链接不能决定游戏身份。"""

    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.script = None
        self.states = []

    def handle_starttag(self, tag, attrs):
        if tag == "script" and not dict(attrs).get("src"):
            self.script = dict(attrs).get("id", "")

    def handle_endtag(self, tag):
        if tag == "script":
            self.script = None

    def handle_data(self, data):
        if self.script == "__NEXT_DATA__":
            self.states.append(("crazygames", json.loads(data)))
        elif self.script is not None:
            # Poki 将初始状态再编码成一个 JSON 字符串。两层均按数据解析，不执行页面代码。
            match = re.search(r"\bwindow\.INITIAL_STATE\s*=\s*JSON\.parse\(\s*", data)
            if match:
                raw, _ = json.JSONDecoder().raw_decode(data[match.end():])
                self.states.append(("poki", json.loads(raw)))


def discover_portal(platform, canonical, html):
    """按 slug 与平台声明的 ID 筛选当前产品，明确拒绝其他游戏和未支持的启动器。"""
    if portal_page(canonical) != (platform, canonical) or platform not in {"crazygames", "poki"}:
        raise ValueError("无法识别此平台的规范游戏详情页")
    parser = PageState()
    parser.feed(html)
    slug = canonical.rsplit("/", 1)[-1]
    try:
        state, = [value for site, value in parser.states if site == platform]
        if platform == "crazygames":
            game = state["props"]["pageProps"]["game"]
            entry = game["loaderConfig"]["url"]
            match = re.fullmatch(rf"https://{slug}\.game-files\.crazygames\.com/{slug}/([0-9]+)/index\.html", entry)
            if not match or game["slug"] != slug:
                raise ValueError
            result = {"title": game["name"], "developer": game.get("developer"), "game_id": str(game["id"]),
                      "launcher": entry, "version": match[1], "build_id": game.get("buildId"),
                      "allow_embed": game.get("allowEmbed")}
        else:
            game, = [q["data"] for q in state["api"]["queries"].values() if isinstance(q, dict)
                     and q.get("endpointName") == "getGame" and q.get("status") == "fulfilled"
                     and q.get("originalArgs", {}).get("slug") == slug and q.get("data", {}).get("slug") == slug]
            entry = game["file"]["content"]
            match = re.fullmatch(rf"https://games\.poki\.com/([0-9]+)/({UUID})", entry)
            if not match or match[2] != game["pokifordevs_game_id"]:
                raise ValueError
            result = {"title": game["title"], "developer": game.get("developer"), "game_id": str(game["id"]),
                      "launcher": entry, "version": game.get("version_last_updated"), "game_uuid": match[2]}
            # 多语言入口只认当前游戏自己声明的详情页。推荐位、跨域链接和带版本参数的地址均不参与查库。
            aliases = game.get("alternates")
            if isinstance(aliases, list):
                result["aliases"] = sorted({row["href"] for row in aliases[:100] if isinstance(row, dict)
                                            and isinstance(row.get("href"), str) and len(row["href"]) <= 256
                                            and re.fullmatch(rf"https://poki\.com/(?:[a-z]{{2}}(?:-[a-z]{{2}})?/)?g/{slug}", row["href"])})
        # 部分经典游戏只有介绍正文列出作者，构建身份由游戏 ID、slug 和官方启动地址共同确定。
        if isinstance(game["id"], bool) or not isinstance(game["id"], (int, str)) or not str(game["id"]).isdigit():
            raise ValueError
        if not isinstance(result["title"], str) or not result["title"].strip():
            raise ValueError
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise ValueError("页面未声明与此游戏唯一匹配的公开构建，请提供开发者工程或团队包") from error
    return {"platform": platform, "source_url": canonical, **result}


def read_page(url, *, redirects=2):
    """只允许 Poki 同游戏的语言跳转。其他站点及验证、首页、切换游戏等跳转均不跟随。"""
    with httpx.Client(trust_env=False, follow_redirects=False, timeout=30) as client:
        with client.stream("GET", url) as response:
            if response.is_redirect and "showcaptcha" in response.headers.get("location", "").lower():
                raise VerificationRequired("详情页要求人机验证")
            if response.is_redirect and redirects and url.startswith("https://poki.com/"):
                target = urljoin(url, response.headers.get("location", ""))
                if (target != url and portal_page(target) == ("poki", target)
                        and target.rsplit("/", 1)[-1] == url.rsplit("/", 1)[-1]):
                    return read_page(target, redirects=redirects - 1)
            if response.status_code != 200:
                raise ValueError(f"详情页返回 HTTP {response.status_code}，未取得游戏元数据")
            data = bytearray()
            for block in response.iter_bytes(64 * 1024):
                data.extend(block)
                if len(data) > PAGE_LIMIT:
                    raise ValueError("详情页超过读取上限")
            return data.decode("utf-8")


class VerificationRequired(ValueError):
    """识别需要用户确认的页面，不跟随验证地址。"""


def check_poki_page(url, receipt):
    """只查公开身份，不加载启动器和资源。登记版本键同时绑定游戏、发行入口及页面版本。"""
    receipt.update(coverage="listing")
    try:
        page = read_page(url)
    except VerificationRequired:
        receipt.update(reason_code="verification_required", reason="Poki 详情页要求人机验证")
        return
    except (ValueError, httpx.RequestError):
        receipt.update(reason_code="detail_unavailable", reason="未能读取 Poki 详情页")
        return
    try:
        source = discover_portal("poki", url, page)
    except (ValueError, TypeError):
        receipt.update(reason_code="unmatched_game", reason="Poki 详情页未声明唯一匹配的游戏及启动器")
        return
    receipt.update(reason_code="metadata_only", reason="已核对 Poki 游戏身份，未请求运行文件",
                   game_id=source["game_id"], title=source["title"][:120], aliases=source.get("aliases", []))
    # 没有明确的版本时间时只报告身份，不能推断其他语言的登记包也属于这个构建。
    version = source["version"]
    if isinstance(version, str) and re.fullmatch(r"[0-9T:Z.+-]{10,40}", version):
        build = source["launcher"].split("/")[-2]
        receipt["registration_version"] = f'poki:{source["game_id"]}:{build}:{source["game_uuid"]}:{version}'


class EntryMarkers(HTMLParser):
    """从页面标记和真实标题识别拦截页。游戏脚本里的报错或 SDK 兜底文案不算页面提示。"""

    def __init__(self):
        super().__init__()
        self.heading = False
        self.labels = []
        self.document = False

    def handle_starttag(self, tag, attrs):
        if tag in {"html", "body", "canvas", "script"}:
            self.document = True
        if tag in {"title", "h1"}:
            self.heading = True

    def handle_endtag(self, tag):
        if tag in {"title", "h1"}:
            self.heading = False

    def handle_data(self, data):
        if self.heading:
            self.labels.append(data.strip())


def validate_observation(source, observation, folder):
    """再次验证浏览器报告的构建边界、路径、长度和摘要，避免错误的本地数据进入 ZIP。"""
    entry = observation.get("entry") or ""
    if source["platform"] in {"crazygames", "owned"}:
        if entry != source["launcher"]:
            raise ValueError("游戏文档与详情页指定的版本不符")
    else:
        game_id = source["launcher"].rsplit("/", 1)[-1]
        if not re.fullmatch(UUID, game_id) or not re.fullmatch(rf"https://{game_id}\.gdn\.poki\.com/{UUID}/index\.html", entry):
            raise ValueError("游戏文档不属于当前 Poki 游戏与构建")
    prefix = entry.rsplit("/", 1)[0] + "/"
    rows = {}
    total = 0
    for row in observation["files"]:
        url = row["url"]
        parts = urlsplit(url)
        raw = url.removeprefix(prefix)
        if not url.startswith(prefix) or parts.query or parts.fragment or "?" in url or "#" in url:
            raise ValueError("文件来源超出当前构建或包含会话上下文")
        if re.search(r"%2f|%5c", raw, re.I):
            raise ValueError("游戏文件路径含编码后的分隔符")
        name = relative_path(unquote(raw, errors="strict"))
        if (name != row["path"] or re.search(r"%[a-f0-9]{2}", name, re.I) or skip_import_path(name)
                or any(p.startswith(".") for p in name.split("/"))):
            raise ValueError("响应 URL 与记录的游戏文件路径不一致或文件应排除")
        file = folder / name
        if file.resolve() != file.absolute() or not file.is_file():
            raise ValueError(f"本地缺少原始普通文件：{name}")
        size = file.stat().st_size
        if size != row["bytes"] or size > MAX_MEMBER_BYTES:
            raise ValueError(f"文件字节数与观察记录不符：{name}")
        with file.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if row["sha256"] != digest or name in rows:
            raise ValueError(f"同一发布路径的响应重复或摘要不符：{name}")
        rows[name] = {"path": name, "url": url, "bytes": size, "sha256": digest}
        total += size
        if total > MAX_EXPANDED_BYTES or len(rows) > MAX_ENTRIES:
            raise ValueError("观察结果超过工程文件数量或大小限制")
    if "index.html" not in rows:
        raise ValueError("未取得游戏入口本身的原始字节")
    parser = EntryMarkers()
    with (folder / "index.html").open("rb") as page:
        parser.feed(page.read(512_000).decode("utf-8", errors="replace"))
    if not parser.document or re.search(r"attention required!.*cloudflare|sorry! .{1,100} has moved|"
                                        r"verify you are human|403 forbidden|sorry, you have been blocked|^access denied$",
                                        " ".join(parser.labels), re.I):
        raise ValueError("入口是提示页或没有 HTML 游戏文档标记")
    return rows


def runtime_status(observation, replay):
    """将实际证据转换为导入决策。只有玩家操作及其后置断言也成功，才通过玩法验收。"""
    if not observation.get("loaded"):
        return "awaiting_source", "没有在官方详情页观察到对应游戏启动"
    if replay.get("host_redirect") or replay.get("external_navigation_origins"):
        return "host_bound", "原版在本地主动离开游戏入口，需提供可独立运行的渠道构建"
    if (replay.get("entry_status") != 200 or replay.get("local_failures") or replay.get("page_errors")
            or observation.get("failures")):
        return "incomplete_runtime", "回放或在线文件清单存在缺件或运行错误，详见两份观察记录"
    if replay_incomplete(replay):
        return "observed_runtime", "关卡入口或加载记录尚未覆盖完整，请复核断网回放"
    checks = replay.get("checks") or []
    actions = [step.get("action") for step in checks]
    online = observation.get("actions") or []
    if (replay.get("gameplay_verified") is True and checks and actions[-1] == "expect"
            and [s.get("action") for s in online] == actions and all(s.get("passed") is True for s in online)
            and any(s.get("action") == "expect" and s.get("state_changed") is True for s in checks)
            and (replay.get("surface") or replay.get("visible_text"))
            and all(step.get("passed") is True for step in checks)
            and any(a in {"tap", "click", "press"} and "expect" in actions[:i] for i, a in enumerate(actions))):
        return "verified_runtime", "本地原字节包在断网环境通过指定的玩家操作和结果断言"
    return "observed_runtime", "已取得实际发布文件，尚缺同一组玩家操作在线上与本地均通过的证据"


def merge_capture(source, observation, folder, collection, known):
    """合并同一版本的多次正常试玩，用内容哈希区分同路径下不同查询产生的变体。"""
    rows = validate_observation(source, observation, folder)
    for name, row in rows.items():
        if name in known:
            if known[name] != row:
                raise ValueError(f"不同试玩的同一文件不一致：{name}")
            continue
        target = collection / name
        target.parent.mkdir(parents=True, exist_ok=True)
        os.link(folder / name, target)
        known[name] = row
    if len(known) > MAX_ENTRIES or sum(row["bytes"] for row in known.values()) > MAX_EXPANDED_BYTES:
        raise ValueError("合并后的文件超过工厂导入上限")


def archive_runtime(target, collection, rows):
    """以固定排序和时间生成可重现的包，再与工厂逐文件 CRC 和 SHA 校验结果比对。"""
    with zipfile.ZipFile(target, "w") as archive:
        for name in sorted(rows):
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o100644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            with (collection / name).open("rb") as src, archive.open(info, "w") as dest:
                shutil.copyfileobj(src, dest, length=1024 * 1024)
    if target.stat().st_size > MAX_UPLOAD_BYTES:
        raise ValueError("发布包超过工厂导入上限")
    manifest = archive_manifest(target)
    if manifest["skipped"] or {r["path"]: r["sha256"] for r in manifest["files"]} != {n: r["sha256"] for n, r in rows.items()}:
        raise ValueError("ZIP 与原始响应清单不一致")
    with target.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_json(target, value):
    target.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def browser(script, *params):
    result = subprocess.run(["node", str(Path(__file__).with_name(script)), *map(str, params)], timeout=145, check=False)
    if result.returncode:
        raise ValueError("浏览器工具未能完成观察，请检查浏览器环境和试玩步骤")


def repair_owned(source, temp, collection, files, missing, receipt):
    """只补同一发布目录内有明确声明的静态资源。再次取得入口，比对原字节，拒绝混版。"""
    pending = sorted(set(missing) - files.keys() - set(receipt["repair_requested"]))
    if not pending or len(receipt["repair_requested"]) >= 64:
        return False
    # 过滤会话、脚本等非关卡路径。最终可取资源的范围仍由代取端单独检查。
    names = [name for name in pending if len(name) <= 512 and not skip_import_path(name)
             and all(not part.startswith(".") and re.fullmatch(r"[\w@()+ .-]+", part)
                     for part in name.split("/")) and name.lower().endswith((
                 ".glb", ".gltf", ".gb", ".bin", ".json", ".png", ".jpg", ".jpeg", ".webp", ".ktx", ".ktx2",
                 ".ogg", ".wav", ".mp3", ".atlas", ".obj", ".mtl", ".fbx", ".tmj", ".tsj", ".tmx", ".pack",
                 ".bundle", ".tilemap", ".dat", ".unityweb", ".wasm", ".data", ".avif"))]
    names = names[:64 - len(receipt["repair_requested"])]
    if not names:
        return False
    session = temp / f"repair-{len(receipt['repair_requested'])}"
    receipt["repair_requested"].extend(names)
    browser("observe-owned.mjs", source["source_url"], session, json.dumps(names, ensure_ascii=False))
    report = json.loads((session / "observation.json").read_bytes())
    if (report.get("repair_only") is not True or report.get("entry_status") != 200
            or any(row["path"] not in {"index.html", *names} for row in report["files"])):
        raise ValueError("补件回执未能确认同版入口或包含未请求的文件")
    merge_capture(source, report, session / "files", collection, files)
    added = [name for name in names if name in files]
    receipt["repaired_files"].extend(added)
    return bool(added)


def check_yandex_page(url, receipt):
    """隔离进程只核查指定 ID 的详情页，不接受页面脚本提供的下载地址，不加载游戏资源。"""
    receipt.update(coverage="listing", app_id=url.rsplit("/", 1)[-1])
    try:
        parser = EntryMarkers()
        parser.feed(read_page(url))
        if not parser.document:
            raise ValueError("详情页无效")
        if re.search(r"captcha|not a robot|вы не робот|人机验证", " ".join(parser.labels), re.I):
            raise VerificationRequired("详情页要求人机验证")
    except VerificationRequired:
        receipt.update(reason_code="verification_required", reason="详情页要求人机验证")
    except (ValueError, httpx.RequestError):
        receipt.update(reason_code="detail_unavailable", reason="未能读取详情页")
    else:
        receipt.update(reason_code="metadata_only", reason="仅核对了详情页，需已登记的发行包")


def capture_portal(args):
    """统一入口保留原 Y8 采集参数。新平台先锁定游戏，再观察响应并在断网环境下回放。"""
    page = portal_page(normalize_game_url(args.url))
    if page is None:
        raise ValueError("请选择已授权的 H5 发布目录或支持的游戏详情页")
    platform, canonical = page
    listing_only = getattr(args, "metadata_only", False)
    if listing_only and (platform != "poki" or args.actions or args.require_files or args.sessions != 1 or args.compare_build):
        raise ValueError("仅核对身份时只接受 Poki 详情页，不能同时指定试玩和取包参数")
    if platform == "y8":
        if args.actions or args.sessions != 1 or args.require_files:
            raise ValueError("Y8 采集支持默认试玩或 --compare-build 比对")
        return capture_y8(args)
    if args.compare_build:
        raise ValueError("--compare-build 适用于 Y8 同渠道开发构建")
    if platform == "yandex" and (args.actions or args.require_files or args.sessions != 1):
        raise ValueError("Yandex Games 详情页只核对应用来源；试玩操作需要已绑定的发行入口")
    if platform == "owned" and args.actions:
        raise ValueError("自有静态目录自动核对选关入口，暂不接受额外在线动作")
    actions = []
    if args.actions:
        if args.actions.stat().st_size > 16_384:
            raise ValueError("玩家操作文件超过 16 KB")
        actions = json.loads(args.actions.read_bytes())
        if not isinstance(actions, list):
            raise ValueError("玩家操作文件应是 JSON 数组")
    required = []
    if args.require_files:
        if args.require_files.stat().st_size > PAGE_LIMIT:
            raise ValueError("必需资源清单超过读取上限")
        required = json.loads(args.require_files.read_bytes())
        if not isinstance(required, list) or len(required) > MAX_ENTRIES or not all(isinstance(n, str) and n == relative_path(n) for n in required):
            raise ValueError("必需资源清单应为游戏声明的相对路径数组")
    output = args.output.resolve()
    if output.exists():
        raise ValueError("采集目录已存在，请选择新目录")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".portal-", dir=output.parent) as work:
        temp = Path(work)
        ready, collection = temp / "result", temp / "build"
        ready.mkdir()
        collection.mkdir()
        receipt = {"platform": platform, "source_url": canonical, "package_kind": "web-release",
                   "observed_at": datetime.now(timezone.utc).isoformat(), "coverage": "observed-runtime",
                   "status": "awaiting_source", "eligible_for_registration": False, "files": []}
        try:
            if listing_only:
                check_poki_page(canonical, receipt)
            elif platform == "yandex":
                check_yandex_page(canonical, receipt)
            elif platform == "owned":
                source = {"platform": platform, "source_url": canonical, "launcher": canonical,
                          "title": canonical.split("/")[-2], "repair_requested": [], "repaired_files": []}
            else:
                source = discover_portal(platform, canonical, read_page(canonical))
        except (ValueError, httpx.RequestError) as error:
            receipt["reason"] = str(error)
        else:
            if not listing_only and platform != "yandex":
                receipt.update(source)
                run_sessions(source, actions, args.sessions, required, temp, ready, collection, receipt)
        write_json(ready / "capture.json", receipt)
        ready.rename(output)
    print(f"{receipt['status']}，实取 {len(receipt['files'])} 个文件。{receipt['reason']}。回执见 {output / 'capture.json'}")
    return 0 if receipt["status"] == "verified_runtime" or (listing_only and receipt.get("game_id")) else 2


def observation_failure(report):
    """临时观察记录随进程清理，服务日志仅保留固定原因和计数，不回显网页或请求内容。"""
    reason = report.get("stop_reason")
    timeouts = report.get("screenshot_timeouts", 0)
    if reason == "blank_surface" and type(timeouts) is int and 0 < timeouts < 1000:
        return f"未确认游戏画面，观察期间画布截图超时 {timeouts} 次"
    return {
        "no_game_document": "详情页未进入匹配的游戏文档",
        "portal_unavailable": "未收到详情页响应",
        "game_document_unavailable": "游戏入口文档未通过检查",
        "access_or_error_page": "遇到访问提示或错误页面",
        "blank_surface": "游戏入口已就绪，未确认可见画面",
    }.get(reason, "官方试玩未能进入对应的游戏画面")


def run_sessions(source, actions, count, required, temp, ready, collection, receipt):
    steps = json.dumps(actions, ensure_ascii=False)
    files, origins, failures = {}, set(), []
    entry = None
    any_loaded = False
    online_checks = []
    for i in range(1, count + 1):
        session = temp / f"session-{i}"
        if source["platform"] == "owned":
            browser("observe-owned.mjs", source["source_url"], session)
        else:
            browser("observe-portal.mjs", source["platform"], source["source_url"], source["launcher"], session, steps)
        report = json.loads((session / "observation.json").read_bytes())
        # 即使门户只显示提示页，也交付可读的诊断。跨会话只合并相同的实际发布入口。
        shutil.copyfile(session / "observation.json", ready / f"observation-{i}.json")
        if not report.get("loaded"):
            receipt["reason"] = observation_failure(report)
            break
        if entry and report["entry"] != entry:
            raise ValueError("试玩过程中渠道切换了构建，请重新采集单一版本")
        entry = report["entry"]
        merge_capture(source, report, session / "files", collection, files)
        any_loaded = True
        origins.update(report.get("external_origins", []))
        failures.extend(report.get("failures", []))
        checks = report.get("actions", [])
        if len(checks) == len(actions) and all(check.get("passed") is True for check in checks):
            online_checks = checks
        if required and files.keys() >= set(required) and (not actions or online_checks):
            break
    if not any_loaded:
        return
    # 媒体可能先到达分段响应，其他会话已取得完整文件时消除这一缺口。存在同名异内容时始终拒绝入库。
    owned = source["platform"] == "owned"
    slug = source["title"] if owned else source["source_url"].rsplit("/", 1)[1]
    archive = ready / f"{slug}-web.zip"
    digest = archive_runtime(archive, collection, files)
    if owned:
        # 第二轮可发现第一轮新补入的 glTF 缓冲、纹理及嵌套关卡清单。绝不根据编号猜测 URL。
        for _ in range(2):
            missing = audit_level_assets(archive)["missing"]
            if not repair_owned(source, temp, collection, files, missing, receipt):
                break
            digest = archive_runtime(archive, collection, files)
    browser("replay-portal.mjs", collection, ready / "replay.json", steps)
    replay = json.loads((ready / "replay.json").read_bytes())
    if owned and replay.get("local_failures"):
        # 离线切图暴露的动态路径只有补齐后再跑一次独立回放才算恢复。
        if repair_owned(source, temp, collection, files, replay["local_failures"], receipt):
            digest = archive_runtime(archive, collection, files)
            second = temp / "recheck"
            second.mkdir()
            browser("replay-portal.mjs", collection, second / "replay.json", steps)
            for name in ("replay.json", "replay.png"):
                (ready / name).unlink(missing_ok=True)
                if (second / name).is_file():
                    (second / name).replace(ready / name)
            replay = json.loads((ready / "replay.json").read_bytes())
    gaps = [f for f in failures if f.get("path") not in files or "不同字节" in f.get("reason", "")]
    # 从合并后的原包独立核对，首屏没发请求、玩家进入了备用场景，也不能掩盖声明过的缺件。
    audit = audit_level_assets(archive, replay=replay)
    missing = sorted((set(required) - files.keys()) | set(audit["missing"]))
    gaps.extend({"path": name, "reason": "游戏声明了此文件，试玩中尚未观察到完整响应"} for name in missing)
    gaps.extend({"path": name, "reason": "文件为空或模型头部与长度不符"} for name in audit["invalid"])
    status, reason = runtime_status({"loaded": True, "failures": gaps, "actions": online_checks}, replay)
    if error := level_asset_error(audit):
        status, reason = "incomplete_runtime", error
    elif status == "verified_runtime" and audit["stage_gaps"]:
        status, reason = "observed_runtime", "选关后未观察到对应资源，需确认预加载或备用场景：" + "、".join(audit["stage_gaps"])[:220]
    elif status == "verified_runtime" and audit["scan_truncated"]:
        status, reason = "observed_runtime", "关卡声明清单超过检查上限，请补充核对"
    receipt.update(status=status, reason=reason, entry=entry, version=digest[:16] if owned else entry.rsplit("/", 2)[-2],
                   archive_sha256=digest, filename=archive.name, bytes=archive.stat().st_size,
                   eligible_for_registration=status == "verified_runtime", external_origins=sorted(origins),
                   failures=gaps, required_files=sorted(set(required)), missing_required=missing,
                   level_assets=audit, actions=actions, files=[files[name] for name in sorted(files)])
