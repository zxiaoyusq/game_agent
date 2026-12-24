"""只读统计 H5 资源与依赖。只有经运行清单和代码交叉核实的辅助图片可进入精简候选。"""

import hashlib
import json
import re
from bisect import bisect_left
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote

from app.services.workflow.art_processing import IMAGE_FORMATS, MAX_IMAGE_BYTES, decode_art_image
from app.services.workflow.import_archive import relative_path
from app.services.workflow.import_runtime import is_validation_file, plain_path

_PUBLIC = "public/assets/"
_BAKED = "public/baked/"
_TEXT = {".html", ".htm", ".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx", ".css", ".json", ".jsonl",
         ".xml", ".plist", ".svg", ".atlas", ".fnt", ".yaml", ".yml", ".txt", ".lua", ".webmanifest"}
_SKIP = ("test/", "tests/", "workflow/", "evidence/", "releases/", ".game-agent/")
_EXTRA = re.compile(r"(?:^|[/._-])(?:fallback|default|themes?|maps?|levels?|i18n|locales?|languages?)(?=[\d._/-]|$)", re.I)
_DIRECTORY = re.compile(r"""\bconst\s+([\w$]{1,96})\s*=\s*['"`](public/(?:assets|baked)/[\w./@-]*/)['"`]""")
_PREFIX = re.compile(r"public/(?:assets|baked)/[\w./@-]*")
_TOKEN = re.compile(r"[\w.@-]+")
_UNRESOLVED = re.compile(r"""(?:['"`]|/)public(?=['"`]|\$\{|/(?!assets/|baked/))""")


def _prefixes(text: str) -> set[str]:
    """可解析的同文件目录常量按模板内前缀保留，其他用法保留整个目录。"""
    paths = set()
    # 只收窄全部用法均已识别的局部常量。动态变量没有固定前缀时仍保护全目录。
    bindings = list(_DIRECTORY.finditer(text))
    if 0 < len(bindings) <= 32:
        for match in reversed(bindings):
            name, folder = match.groups()
            if "export" in text[max(0, match.start() - 16):match.start()]:
                continue
            token = re.escape(name)
            suffixes = re.findall(r"\$\{\s*" + token + r"\s*\}([\w./@-]*)", text)
            if suffixes and len(suffixes) + 1 == len(re.findall(r"(?<![\w$])" + token + r"(?![\w$])", text)):
                paths.update(folder + suffix for suffix in suffixes)
                text = text[:match.start()] + text[match.end():]
    paths.update(_PREFIX.findall(text))
    # 路径分段拼接、目录上跳都可能改变最终落点，不能据此缩小范围。
    if _UNRESOLVED.search(text) or any(".." in p for p in paths):
        paths.add(_PUBLIC)
    return paths


def _references(root: Path, files: dict[str, int], images: set[str], reasons: list[str], include_tools: bool) -> set[str]:
    """跨目录引用按同名文件全部保留。检测到不透明构建、无法完整扫描时，清单仅用于统计。"""
    names = {Path(p).name for p in images}
    used_names, prefixes = set(), set()
    budget = 32_000_000
    for name, size in files.items():
        if name.startswith(_SKIP) or (not include_tools and name.startswith("tools/")):
            continue
        # 与静态构建的验收脚本过滤保持一致。脚本中的“不得请求旧图”断言不属于运行依赖。
        path = Path(name)
        if is_validation_file(path.name):
            continue
        suffix = path.suffix.lower()
        if suffix in {".wasm", ".data", ".bin", ".unityweb", ".gz", ".br", ".arcd", ".archive", ".pck"}:
            reasons.append("存在无法静态解析的二进制或压缩资源")
            continue
        if suffix not in _TEXT:
            continue
        if size > 8_000_000 or size > budget:
            reasons.append("引用文件超过扫描预算")
            break
        budget -= size
        try:
            text = (root / name).read_text(encoding="utf-8")
        except UnicodeDecodeError:
            reasons.append("引用文件无法按 UTF-8 读取")
            continue
        text = unquote(text.replace(r"\/", "/"))
        used_names.update(names.intersection(match[0] for match in _TOKEN.finditer(text)))
        # 静态页、图集索引或脚本与图片放在同一目录时，引用可能仅包含相对路径。
        if name.startswith("public/"):
            prefixes.add(_PUBLIC if "../" in text else name.rsplit("/", 1)[0] + "/")
        if "public" in text:
            prefixes.update(_prefixes(text))
    found = {p for p in images if Path(p).name in used_names}
    # 统一匹配目录、模板和字符串拼接前缀，避免逐个文件反复扫描所有源代码。
    paths = sorted(images)
    for prefix in prefixes:
        i = bisect_left(paths, prefix)
        while i < len(paths) and paths[i].startswith(prefix):
            found.add(paths[i])
            i += 1
    return found


def _duplicates(root: Path, sizes: dict[int, list[str]]) -> list[dict]:
    """只对同尺寸文件计算摘要。内容相同仍可能有独立路径用途，不据此自动排除。"""
    result = []
    for size, names in sizes.items():
        if len(names) < 2 or not size:
            continue
        groups = defaultdict(list)
        for name in names:
            with (root / name).open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            groups[digest].append(name)
        for digest, group in groups.items():
            if len(group) > 1:
                result.append({"sha256": digest, "bytes": size, "paths": sorted(group)})
    return sorted(result, key=lambda row: (-row["bytes"] * (len(row["paths"]) - 1), row["paths"]))


def audit_assets(root: Path, files: dict[str, int], *, declared: set[str] | None = None,
                 observed: set[str] | None = None, include_tools: bool = False) -> dict:
    """以冻结目录相对路径统计。declared 只接收已核对的运行清单，observed 只增加保护范围。"""
    if root.is_symlink():
        raise ValueError("资源目录不能是符号链接")
    by_type = defaultdict(lambda: {"count": 0, "bytes": 0})
    by_size = defaultdict(list)
    images = set()
    for name, size in files.items():
        path = plain_path(root, relative_path(name))
        if path.relative_to(root).as_posix() != name or not path.is_file() or path.stat().st_size != size:
            raise ValueError("资源路径或大小与快照不符 " + name)
        suffix = path.suffix.lower()
        by_type[suffix]["bytes"] += size
        by_type[suffix]["count"] += 1
        by_size[size].append(name)
        if suffix in IMAGE_FORMATS:
            images.add(name)
    reasons = []
    public = {p for p in images if p.startswith(_PUBLIC)}
    declared = declared or set()
    observed = observed or set()
    found = _references(root, files, images, reasons, include_tools) if images else set()
    referenced = (found | declared | observed) & files.keys()
    # 烘焙后的成品可以替代原美术清单。烘焙目录本身不属于可移除范围。
    anchors = {p for p in declared & images if p.startswith((_PUBLIC, _BAKED))}
    if public and not anchors.intersection(found | observed):
        reasons.append("缺少能与代码或实际请求核对的公开素材运行清单")
    if any(p.startswith((_PUBLIC, _BAKED)) and p not in files for p in declared | observed):
        reasons.append("运行清单或请求存在缺失的公开素材")

    # 未被这一局加载的地图、语言与回退图仍可能在其他分支使用。
    unconfirmed, candidates = [], []
    # 批量审核控制累计解码量。超出预算的图片原样保留，避免大量小体积高像素图片阻塞归档。
    pixels_left = 96_000_000
    for name in sorted(public - referenced):
        if _EXTRA.search(name) or not re.fullmatch(r"[\w./@-]+", name):
            continue
        if reasons or pixels_left <= 0 or not 0 < files[name] <= MAX_IMAGE_BYTES:
            unconfirmed.append(name)
            continue
        try:
            image, _ = decode_art_image((root / name).read_bytes())
            pixels_left -= image.width * image.height
            image.close()
        except ValueError:
            unconfirmed.append(name)
            continue
        candidates.append(name)

    largest = sorted(files, key=lambda p: (-files[p], p))[:12]
    return {
        "by_type": dict(by_type), "largest": [{"path": p, "bytes": files[p]} for p in largest],
        "duplicates": _duplicates(root, by_size), "referenced": sorted(referenced),
        "candidates": candidates, "candidate_bytes": sum(files[p] for p in candidates),
        "unconfirmed": unconfirmed, "reasons": list(dict.fromkeys(reasons)),
    }


# 入口脚本、动态 SDK、广告投放及平台调用分别识别。不能把普通的 banner 图片、域名说明或字体当成广告。
_AD_NETWORK = re.compile(
    r"(?:^|[/.'\"\x60])(?:sdk\.crazygames\.com|(?:cdn|api)\.y8\.com/minimal-sdk|"
    r"imasdk\.googleapis\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|"
    r"googletagservices\.com|html5\.api\.gamedistribution\.com)(?=[:/'\"\x60]|$)|"
    r"//(?:ads?|adserver|adservice|pagead\d*)\.[a-z0-9.-]+\.[a-z]{2,}\b|"
    r"(?:^|[/'\"\x60])(?:adsdk(?:[._-][\w.-]+)?|crazygames-sdk(?:-v\d+)?|poki-sdk(?:[._-][\w.-]+)?|"
    r"adsbygoogle|ima3(?:_debug)?)(?:\.min)?\.js\b|/api/(?:ads?|vast|requestAd|showAd)(?:/|\b)", re.I)
_AD_CALL = re.compile(
    r"\b(?:CrazyGames\s*\??\.\s*SDK\s*\??\.\s*init|y8\.sdk|(?:gd)?sdk\s*\??\.\s*(?:showAd|preloadAd)|"
    r"PokiSDK\s*\??\.\s*(?:commercialBreak|rewardedBreak)|(?:sdk|api)\s*\??\.\s*(?:ad|banner)"
    r"\s*\??\.\s*(?:requestAd|requestBanner|hasAdblock|clearBanner)|adsbygoogle\.push|"
    r"(?:wx|tt|uni)\.create(?:RewardedVideo|Interstitial|Banner)Ad|googletag\.display)\s*\(|"
    r"\badBreak\s*\(\s*\{[^}]{0,160}\btype\s*:\s*['\"](?:start|pause|next|browse|reward)['\"]|"
    r"\badsbygoogle\s*=\s*[^;\n]{0,90}\.push\s*\(|\bdata-ad-client\s*=", re.I)
_AD_TYPES = {
    "rewarded": re.compile(r"\b(?:rewarded(?:Break|Ad|Video)?|beforeReward|adViewed|createRewardedVideoAd)\b|\bAds\.watch\s*\(", re.I),
    "interstitial": re.compile(r"\b(?:midgame|interstitial|commercialBreak|createInterstitialAd)\b", re.I),
    "banner": re.compile(r"\b(?:requestBanner|createBannerAd|adsbygoogle)\b", re.I),
}
_AD_CODE = {".js", ".mjs", ".cjs", ".html", ".htm", ".ts", ".tsx", ".jsx"}
_AD_PATH = "ad-slots.json"


def requires_ad_cleanup(run: dict) -> bool:
    """保留原版勘察和只读测试。完整流程由编码阶段改造，独立美术交付也需清理。"""
    return bool(run.get("ad_policy") == "placeholders-v1" and not run.get("runtime_only")
                and (run.get("stage") in {"code", "test"}
                     or run.get("stage") == "art" and run.get("execution_mode") == "standalone"))


def _ad_files(root: Path, names):
    """测试里经常用原 SDK 作否定断言。仅检查可部署的文本，按块读取大脚本，兼顾跨块语句。"""
    for name in names:
        path = Path(name)
        if (path.suffix.lower() not in _AD_CODE | {".css", ".json", ".svg"}
                or path.parts[0] in {"tests", "test"} or is_validation_file(path.name) or name == _AD_PATH):
            continue
        file = plain_path(root, name)
        with file.open(encoding="utf-8", errors="replace") as src:
            tail = ""
            while block := src.read(262144):
                content = (tail + block).replace(r"\/", "/")
                # 注释中的原平台示例不属于执行代码。行内动态赋值和内联脚本仍参与检查。
                text = re.sub(r"(?m)^[ \t]*//[^\n]*|<!--.*?-->", "", content, flags=re.S)
                yield name, text
                tail = block[-1024:]


def _ad_slots(root: Path, names) -> list:
    if _AD_PATH not in names:
        return []
    file = plain_path(root, _AD_PATH)
    if file.stat().st_size > 131072:
        raise ValueError("ad-slots.json 广告位清单超过 128 KB")
    data = json.loads(file.read_bytes())
    slots = data.get("slots") if isinstance(data, dict) else None
    if not isinstance(slots, list) or not 1 <= len(slots) <= 256:
        raise ValueError("ad-slots.json 需要包含 1 至 256 个广告位的 slots 数组")
    ids = set()
    for slot in slots:
        if (not isinstance(slot, dict) or not all(isinstance(slot.get(k), str) and slot[k].strip()
                                                for k in ("id", "type", "trigger", "file"))
                or len(slot["id"]) > 100 or slot["id"] in ids or slot["type"] not in {*_AD_TYPES, "preroll"}):
            raise ValueError("广告位需包含唯一 id、type、trigger 和 file，请核对 ad-slots.json")
        ids.add(slot["id"])
    return slots


def ad_inventory(root: Path, names) -> dict:
    """只保存命中文件与原位置类型，避免把代码正文、URL 参数或广告商标识送入模型事件。"""
    findings, types = set(), set()
    for name, text in _ad_files(root, names):
        if _AD_NETWORK.search(text) or _AD_CALL.search(text):
            findings.add(name)
        if Path(name).suffix.lower() in _AD_CODE:
            types.update(k for k, pattern in _AD_TYPES.items() if pattern.search(text))
    try:
        slots = _ad_slots(root, names)
    except ValueError:
        # 导入损坏的清单也要允许模型开工修复。签收时仍以严格模式校验，不能靠删清单过关。
        findings.add(_AD_PATH)
        slots = []
    return {"files": sorted(findings)[:40], "types": sorted(types) if findings else [],
            "existing": {s["id"]: s["type"] for s in slots}}


def initial_ads(run: dict) -> dict:
    """从平台事件恢复本轮在改代码之前的结果，避免删掉 SDK 即误判为不需要保留广告位。"""
    return next((e["data"] for e in run.get("events", []) if e["type"] == "ad_inventory"
                 and e.get("seq", 1) > run.get("revision_start_seq", 0)), {})


def check_ad_slots(root: Path, names, run: dict) -> list:
    """源码和实际运行包分别验收，删除广告接点、写空清单和保留动态广告调用均不得交付。"""
    before = initial_ads(run)
    slots = _ad_slots(root, names)
    present = {s["id"]: s["type"] for s in slots}
    missing = set(present)
    provider = False
    show = False
    for name, text in _ad_files(root, names):
        if _AD_NETWORK.search(text) or _AD_CALL.search(text):
            raise ValueError(f"发现旧广告 SDK、投放地址或调用，需移除并保留空广告位：{name}")
        if slots and Path(name).suffix.lower() in _AD_CODE:
            provider |= bool(re.search(r"\bGameAdProvider\b", text))
            show |= bool(re.search(r"\.\s*show\s*(?:\?\.)?\s*\(", text))
            missing.difference_update(s["id"] for s in slots if s["file"] == name and s["id"] in text)
    if not slots and before.get("files"):
        raise ValueError("已识别原广告，请在游戏中预留接点并写入 ad-slots.json")
    if before.get("existing", {}).items() - present.items():
        raise ValueError("请保留已有 ad-slots.json 的广告位 ID 与类型")
    if absent := set(before.get("types", [])) - set(present.values()):
        raise ValueError("遗漏原广告位类型：" + "、".join(sorted(absent)))
    if slots and (missing or not provider or not show):
        raise ValueError("运行代码需接入 GameAdProvider，清单每个 file 应包含对应 ID：" + "、".join(sorted(missing)[:8]))
    return [{k: s[k] for k in ("id", "type", "trigger", "file")} for s in slots]
