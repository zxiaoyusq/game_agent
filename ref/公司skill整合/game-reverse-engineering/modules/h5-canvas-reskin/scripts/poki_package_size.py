# -*- coding: utf-8 -*-
"""Measure the REAL package size of Poki games without saving any package to disk.

Why this exists
---------------
A portal page and its loader shell are NOT the package. Crawling only the entry page
plus its first linked file yields the loader's size (tens to hundreds of KB) while the
real package spans single-digit MB to tens of MB. This tool measures the REAL package:
every file under the game's content host directory, including models, audio and atlases
that the first screen never loads.

How it measures
---------------
1. poki.com/<lang>/g/<slug>  -> "content":"https://games.poki.com/<id>/<uuid>"
2. that wrapper             -> "gameUri":"https://<uuid>.gdn.poki.com/<ver>/index.html?..."
3. BFS from the game base directory:
     - HEAD every discovered URL for Content-Length (Range fallback)
     - GET only small text files (html/js/css/json) to mine further references
     - binaries are HEADed, never downloaded
   Nothing is written to disk except the CSV/report.

Usage
-----
    python probe_package_size.py slugs.txt [-o out.csv] [--workers 6]
    python probe_package_size.py --one cube-builder -v
"""
import argparse, csv, json, os, re, sys, threading, time, urllib.parse, urllib.request
from collections import OrderedDict, deque
from concurrent.futures import ThreadPoolExecutor

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
BASE_HEADERS = {"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9"}

# Decision line for "only archive packages below this size".
THRESHOLD_BYTES = 10 * 1024 * 1024

ASSET_EXT = (".js", ".mjs", ".css", ".json", ".wasm", ".png", ".jpg", ".jpeg", ".webp", ".gif",
             ".svg", ".ogg", ".mp3", ".wav", ".woff", ".woff2", ".ttf", ".otf", ".data", ".bin",
             ".pak", ".pck", ".unityweb", ".mem", ".atlas", ".skel", ".plist", ".xml", ".txt",
             ".html", ".glb", ".gltf", ".obj", ".fbx", ".mp4", ".webm", ".ktx", ".ktx2", ".basis",
             ".astc", ".dds", ".hdr", ".exr", ".zip", ".br", ".gz", ".csv", ".tsv", ".spine")
TEXT_EXT = {".html", ".htm", ".js", ".mjs", ".css", ".json", ".xml", ".txt", ".csv", ".atlas",
            ".plist", ".manifest", ".webmanifest", ""}
STR_RE = re.compile(
    r"""["'`]([^"'`\s<>()\\]{2,200}?\.(?:%s)(?:\?[^"'`\s]*)?)["'`]"""
    % "|".join(e.lstrip(".") for e in ASSET_EXT if e), re.I)
SRC_RE = re.compile(r"""<(?:script|link|img|source|audio|video|embed|object)[^>]*?
                        (?:src|href|data)\s*=\s*["']([^"']+)["']""", re.I | re.X)
# engine configs that hand us the full file list + exact sizes
GODOT_RE = re.compile(r"GODOT_CONFIG\s*=\s*(\{.*?\})\s*;", re.S)
FILESIZES_RE = re.compile(r'"fileSizes"\s*:\s*(\{[^}]*\})')
UNITY_VAR_RE = re.compile(r'(?:dataUrl|wasmUrl|frameworkUrl|codeUrl|loaderUrl|buildUrl)\s*[:=]\s*["\']([^"\']+)["\']')
MANIFEST_HINT_RE = re.compile(r'["\']([^"\']*(?:manifest|assetbundle|catalog|index)\.json)["\']', re.I)

# --- Poki's own Unity template (loader: 'unity-2020') -------------------------
# index.html carries window.config with an authoritative fileSize (MB) plus the
# per-file decompressed byte counts. Build files live under <base>/Build/.
POKI_FILESIZE_RE = re.compile(r"fileSize\s*:\s*([\d.]+)")
POKI_DECOMP_RE = re.compile(r"cachedDecompressedFileSizes\s*:\s*\{(.*?)\}", re.S)
POKI_PAIR_RE = re.compile(r"'([^']+)'\s*:\s*(\d+)")
POKI_NAMEFILE_RE = re.compile(r'"([a-z_]*_filename)"\s*:\s*"([^"]+)"')
POKI_LOADER_RE = re.compile(r"loader\s*:\s*'([^']+)'")
POKI_UNITY_VER_RE = re.compile(r"unityVersion\s*:\s*'([^']+)'")
# directories a Poki/Unity build may put its payload in (Build/ is the observed one)
BUILD_DIRS = ("Build/", "")


def parse_poki_unity(html):
    """Return {'fileSizeMB','unity','decompressed','names'} or None."""
    if "cachedDecompressedFileSizes" not in html:
        return None
    fs = POKI_FILESIZE_RE.search(html)
    ld = POKI_LOADER_RE.search(html)
    uv = POKI_UNITY_VER_RE.search(html)
    sizes = {}
    blk = POKI_DECOMP_RE.search(html)
    if blk:
        for nm, sz in POKI_PAIR_RE.findall(blk.group(1)):
            sizes[nm] = int(sz)
    names = [v for _, v in POKI_NAMEFILE_RE.findall(html)]
    for nm in sizes:
        if nm not in names:
            names.append(nm)
    return {
        "fileSizeMB": float(fs.group(1)) if fs else None,
        "loader": ld.group(1) if ld else None,
        "unity": uv.group(1) if uv else None,
        "decompressed": sizes,
        "names": names,
    }


# Files that ship next to the entry point without being referenced by it.
COMPANION_FILES = [
    "index.png", "index.svg", "index.jpg", "index.ico", "favicon.ico",
    "index.audio.worklet.js", "index.audio.position.worklet.js",
    "index.worker.js", "index.side.wasm", "index.threads.wasm",
    "index.icon.png", "index.apple-touch-icon.png",
    "manifest.json", "manifest.webmanifest", "service-worker.js", "sw.js",
    "logo.png", "icon.png", "thumbnail.png", "background.png", "splash.png",
]


class Pkg:
    """Accumulates a game's file inventory."""

    def __init__(self):
        self.files = OrderedDict()   # url -> bytes (or None if unknown)
        self.text_seen = 0
        self.text_bytes = 0
        self.head_fail = 0
        self.unity = None            # Poki unity template config, when detected
        self.declared_bytes = 0      # sum of the template's declared file sizes
        self.engine_hint = None      # set when an engine manifest identifies the engine
        self.bodies = {}             # url -> decoded text, so manifests are parsed once
        self.lock = threading.Lock()

    def add(self, url, size):
        with self.lock:
            if url not in self.files:
                self.files[url] = size
            elif self.files[url] is None and size is not None:
                self.files[url] = size

    @property
    def total(self):
        return sum(v for v in self.files.values() if v)

    @property
    def unknown(self):
        return sum(1 for v in self.files.values() if v is None)


def request(url, method="GET", timeout=35, referer="https://poki.com/", read_bytes=None,
            cap=None, tries=2):
    """Return (response_or_HTTPError, body). `cap` bounds how much of a GET body is read."""
    hdr = dict(BASE_HEADERS)
    hdr["Referer"] = referer
    if read_bytes is not None:
        hdr["Range"] = "bytes=0-%d" % (read_bytes - 1)
        if cap is None:
            cap = read_bytes  # never pull a whole payload just to size it
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=hdr, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if method != "GET":
                    return r, b""
                body = r.read(cap) if cap else r.read()
                return r, body
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410, 400, 451):
                return e, b""
            last = e
        except Exception as e:  # noqa: BLE001
            last = e
        time.sleep(0.6)
    return None, b""


def status_code(r):
    return getattr(r, "code", None) or getattr(r, "status", None)


def content_length(r):
    """Total size from Content-Length or Content-Range, else None."""
    if r is None:
        return None
    cr = r.headers.get("Content-Range")
    if cr and "/" in cr and cr.rsplit("/", 1)[1].isdigit():
        return int(cr.rsplit("/", 1)[1])
    cl = r.headers.get("Content-Length")
    if cl and cl.strip().isdigit():
        return int(cl)
    return None


# A game file with no advertised length is pulled (bounded) to measure it; the gdn host
# omits Content-Length on some chunked responses (e.g. cube-builder's audio worklet).
# Keep this small: a truncated read returns None and we fall back to declared sizes.
UNKNOWN_LEN_CAP = 64 * 1024


def size_of(url, referer):
    """Size in bytes, -1 when the URL does not exist, None when it cannot be determined."""
    r, _ = request(url, "HEAD", referer=referer)
    code = status_code(r)
    if code and code >= 400:
        return -1
    n = content_length(r)
    if n is not None:
        return n

    r2, _ = request(url, "GET", referer=referer, read_bytes=1)
    code = status_code(r2)
    if code and code >= 400:
        return -1
    n = content_length(r2)
    if n is not None:
        return n

    # last resort: bounded read; a short body proves the true size, a full-cap one does not
    r3, body = request(url, "GET", referer=referer, cap=UNKNOWN_LEN_CAP)
    code = status_code(r3)
    if code and code >= 400:
        return -1
    if r3 is not None and 0 < len(body) < UNKNOWN_LEN_CAP:
        return len(body)
    return None


def unescape(s):
    """Poki escapes the embedded JSON, so URLs arrive as https:\\u002F\\u002F... ."""
    return s.replace("\\u002F", "/").replace("\\u002f", "/").replace("\\/", "/")


def _find_slug_record(obj, slug, depth=0):
    """Recursively locate the game record for `slug` inside INITIAL_STATE."""
    if depth > 8:
        return None
    if isinstance(obj, dict):
        if obj.get("slug") == slug and (obj.get("content") or obj.get("file")):
            return obj
        for v in obj.values():
            r = _find_slug_record(v, slug, depth + 1)
            if r:
                return r
    elif isinstance(obj, list):
        for v in obj:
            r = _find_slug_record(v, slug, depth + 1)
            if r:
                return r
    return None


def extract_initial_state(html):
    marker = 'window.INITIAL_STATE = JSON.parse("'
    i = html.find(marker)
    if i < 0:
        return None
    i += len(marker)
    raw = []
    while i < len(html):
        c = html[i]
        if c == "\\":
            raw.append(html[i:i + 2]); i += 2; continue
        if c == '"':
            break
        raw.append(c); i += 1
    try:
        return json.loads(json.loads('"' + "".join(raw) + '"'))
    except Exception:  # noqa: BLE001
        return None


def content_url_of(html, slug):
    """Return the games.poki.com content wrapper for this slug."""
    st = extract_initial_state(html)
    if st is not None:
        rec = _find_slug_record(st, slug)
        if rec:
            for key in ("file", "mobile_file"):
                v = rec.get(key)
                if isinstance(v, dict) and v.get("content"):
                    return unescape(v["content"])
            if rec.get("content"):
                return unescape(rec["content"])
    # fallback: the raw (escaped) document
    m = re.search(r'"content"\s*:\s*"(https:\\u002F\\u002Fgames\.poki\.com[^"]+)"', html)
    if m:
        return unescape(m.group(1))
    m = re.search(r'"(https://games\.poki\.com/[^"]+)"', unescape(html))
    return m.group(1) if m else None


def resolve_base(slug, lang="en", verbose=False):
    """poki page -> games.poki.com wrapper -> real gdn.poki.com game base dir."""
    url = f"https://poki.com/{lang}/g/{slug}"
    r, body = request(url, referer="https://poki.com/")
    if not body:
        return None, None, "poki page fetch failed"
    html = body.decode("utf-8", "replace")
    wrapper = content_url_of(html, slug)
    if not wrapper:
        return None, None, f"no content url in poki page ({len(body)} B)"
    r2, b2 = request(wrapper, referer="https://poki.com/")
    if not b2:
        return None, wrapper, "wrapper fetch failed"
    w = b2.decode("utf-8", "replace")
    m2 = re.search(r'"gameUri"\s*:\s*"([^"]+)"', w)
    if not m2:
        return None, wrapper, "no gameUri in wrapper"
    game_uri = m2.group(1).replace("\\u002F", "/").replace("\\/", "/")
    base = urllib.parse.urljoin(game_uri, ".")
    if verbose:
        print(f"    wrapper : {wrapper}")
        print(f"    gameUri : {game_uri[:120]}")
        print(f"    base    : {base}")
    return base, wrapper, None


def mine_refs(text, page_url):
    """Pull candidate same-origin asset URLs out of html/js/css/json."""
    out = []
    base_dir = page_url.rsplit("/", 1)[0] + "/"
    for m in SRC_RE.finditer(text):
        out.append(m.group(1))
    for m in STR_RE.finditer(text):
        out.append(m.group(1))
    for m in UNITY_VAR_RE.finditer(text):
        out.append(m.group(1))
    for m in MANIFEST_HINT_RE.finditer(text):
        out.append(m.group(1))
    res = []
    origin = urllib.parse.urlsplit(page_url)
    for raw in out:
        if not raw or raw.startswith(("data:", "blob:", "javascript:", "#", "mailto:", "about:")):
            continue
        # template placeholders from engine JS (${loadPath}.wasm) are not real paths
        if any(ch in raw for ch in "${}`"):
            continue
        u = urllib.parse.urljoin(base_dir, raw)
        sp = urllib.parse.urlsplit(u)
        if sp.scheme not in ("http", "https"):
            continue
        # stay on the game's own host; ignore analytics/ads/other CDNs
        if sp.netloc != origin.netloc:
            continue
        path = sp.path.lower()
        if not path.endswith(ASSET_EXT) and "." in os.path.basename(path):
            if not path.endswith(ASSET_EXT):
                continue
        res.append(u)
    return res


def build_variant(url, base):
    """`<base>/<file>` 404s -> try `<base>/Build/<file>` (Poki's Unity layout)."""
    sp = urllib.parse.urlsplit(url)
    bsp = urllib.parse.urlsplit(base)
    if sp.netloc != bsp.netloc:
        return None
    if os.path.dirname(sp.path).rstrip("/") != bsp.path.rstrip("/"):
        return None
    name = os.path.basename(sp.path)
    return urllib.parse.urljoin(base, "Build/" + name) if name else None


def get_sentinel(base, referer):
    """The gdn CDN answers ANY unknown path with 200 + a tiny fallback document.
    Probe a guaranteed-missing path once so phantoms can be told apart from real files."""
    for probe in ("__pkg_size_probe_404__", "__pkg_size_probe_404__.js"):
        u = urllib.parse.urljoin(base, probe)
        r, body = request(u, referer=referer)
        if r is None:
            continue
        code = getattr(r, "code", None)
        if code == 200 and 0 < len(body) <= 4096:
            return body
    return None


def prune_phantoms(pkg, sentinel, referer, verbose=False):
    """Drop entries whose bytes are literally the CDN's not-found fallback."""
    if sentinel is None:
        return 0
    n = len(sentinel)
    suspects = [u for u, s in pkg.files.items() if s == n]
    dropped = 0
    for u in suspects:
        r, body = request(u, referer=referer, read_bytes=n)
        if body[:n] == sentinel:
            del pkg.files[u]
            dropped += 1
            if verbose:
                print(f"      (phantom dropped) {urllib.parse.urlparse(u).path}")
    return dropped


def apply_engine_manifests(base, referer, pkg, verbose=False):
    """Engines that ship a manifest enumerating their payload, where link-following fails.

    - Defold      archive/archive_files.json -> total_size + per-piece sizes (the payload
                  is a multi-MB .arcd that index.html never mentions).
    - PlayCanvas  config.json -> every asset carries file.size / file.url.
    - Construct3  data.json   -> the project document the runtime fetches itself.
    """
    for path, kind in (("archive/archive_files.json", "defold"),
                       ("config.json", "playcanvas"),
                       ("data.json", "construct3")):
        u = urllib.parse.urljoin(base, path)
        # the walk may already have pulled this document as text; reuse it rather than
        # re-fetching, but never skip parsing just because the URL is already counted
        if u in pkg.bodies:
            body = pkg.bodies[u].encode("utf-8", "replace")
        else:
            r, body = request(u, referer=referer, cap=8_000_000)
            if status_code(r) != 200 or not body:
                continue
            if len(body) >= 8_000_000:  # truncated: cannot trust a partial manifest
                continue
            pkg.add(u, len(body))
        obj = None
        try:
            obj = json.loads(body.decode("utf-8", "replace"))
        except Exception:  # noqa: BLE001
            pass
        if kind == "defold" and isinstance(obj, dict) and isinstance(obj.get("content"), list):
            pkg.engine_hint = "Defold"
            total = obj.get("total_size") or sum(int(i.get("size") or 0) for i in obj["content"])
            for it in obj["content"]:
                nm, sz = it.get("name"), int(it.get("size") or 0)
                if nm and sz:
                    pkg.add(urllib.parse.urljoin(u, "archive_files/" + nm), sz)
            if verbose:
                print(f"      Defold archive: {total:,} B across {len(obj['content'])} pieces")
        elif kind == "playcanvas" and isinstance(obj, dict) and isinstance(obj.get("assets"), dict):
            pkg.engine_hint = "PlayCanvas"
            n = 0
            for _aid, a in obj["assets"].items():
                if not isinstance(a, dict):
                    continue
                f = a.get("file")
                if not isinstance(f, dict):
                    continue
                url_ = f.get("url") or f.get("filename")
                sz = f.get("size")
                if url_:
                    pkg.add(urllib.parse.urljoin(u, url_), int(sz) if sz else None)
                    n += 1
            if verbose:
                print(f"      PlayCanvas assets: {n} files declared in config.json")
        elif kind == "construct3":
            pkg.engine_hint = "Construct 3"
            if verbose:
                print(f"      Construct3 data.json: {len(body):,} B")


def resolve_unknowns(pkg, referer, budget, verbose=False):
    """Decide files whose size the CDN refuses to reveal (chunked + Range ignored).

    Streams at most `budget` bytes in total: if a file ends inside the budget we learn its
    real size; if it runs past the budget the package is already over the threshold, so
    there is nothing more to learn. Returns (over_threshold, bytes_read).
    """
    unknown = [u for u, s in pkg.files.items() if s is None]
    if not unknown:
        return False, 0
    spent = 0
    for u in unknown:
        room = budget - spent
        if room <= 0:
            return True, spent
        r, body = request(u, referer=referer, cap=room + 1)
        code = status_code(r)
        if r is None or (code and code >= 400):
            continue
        if len(body) > room:
            if verbose:
                print(f"      unknown-size file exceeds remaining budget: "
                      f"{os.path.basename(urllib.parse.urlparse(u).path)}")
            return True, spent + len(body)
        pkg.files[u] = len(body)
        spent += len(body)
        if verbose:
            print(f"      resolved unknown: {os.path.basename(urllib.parse.urlparse(u).path)}"
                  f" = {len(body):,} B")
    return False, spent


def measure(base, verbose=False, max_files=1500, max_text_files=120, max_text_bytes=3_000_000,
            budget_seconds=180):
    """BFS the game directory. Binaries are sized by HEAD only."""
    pkg = Pkg()
    seen = set()
    # seed with the real entry document, not the bare directory
    entry = urllib.parse.urljoin(base, "index.html")
    q = deque([entry])
    started = time.time()
    referer = base
    text_files = 0
    sentinel = get_sentinel(base, referer)
    if verbose:
        print(f"      not-found fallback: {len(sentinel) if sentinel else 'none'} B")

    # explicit engine configs first: index.html usually lists the heavy files by name
    while q and len(pkg.files) < max_files and time.time() - started < budget_seconds:
        url = q.popleft()
        if url in seen:
            continue
        seen.add(url)
        ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower()
        is_text = ext in TEXT_EXT
        if not is_text:
            sz = size_of(url, referer)
            if sz == -1:
                # Poki/Unity payloads sit in Build/ even though the config names them
                # without a directory; retry there before giving up.
                cand = build_variant(url, base)
                if cand:
                    sz2 = size_of(cand, referer)
                    if sz2 and sz2 > 0:
                        pkg.add(cand, sz2)
                continue
            pkg.add(url, sz if sz and sz > 0 else None)
            continue

        if text_files >= max_text_files or pkg.text_bytes >= max_text_bytes:
            sz = size_of(url, referer)
            if sz and sz > 0:
                pkg.add(url, sz)
            continue

        r, body = request(url, referer=referer)
        if r is None or not body:
            sz = size_of(url, referer)
            if sz and sz > 0:
                pkg.add(url, sz)
            continue
        cl = r.headers.get("Content-Length")
        pkg.add(url, int(cl) if cl and cl.isdigit() else len(body))
        text_files += 1
        pkg.text_bytes += len(body)
        text = body.decode("utf-8", "replace")
        pkg.bodies[url] = text

        # Godot: fileSizes gives exact names + sizes
        for cfg in GODOT_RE.findall(text):
            for fs in FILESIZES_RE.findall(cfg):
                try:
                    for name, sz in json.loads(fs).items():
                        pkg.add(urllib.parse.urljoin(url, name), int(sz))
                except Exception:  # noqa: BLE001
                    pass

        # Poki Unity template: resolve every declared build file under Build/
        uni = parse_poki_unity(text)
        if uni:
            pkg.unity = uni
            pkg.declared_bytes = sum(uni["decompressed"].values())
            for nm in uni["names"]:
                target = None
                for d in BUILD_DIRS:
                    cand = urllib.parse.urljoin(base, d + nm)
                    sz = size_of(cand, referer)
                    if sz and sz > 0:
                        pkg.add(cand, sz)
                        target = cand
                        break
                if target is None:
                    # size unobtainable (chunked, no Content-Length); use Poki's own figure
                    pkg.add(urllib.parse.urljoin(base, "Build/" + nm),
                            uni["decompressed"].get(nm))

        for ref in mine_refs(text, url):
            if ref not in seen and len(seen) + len(q) < max_files:
                q.append(ref)

    # companion files that live beside the entry point but are never referenced by it
    # (cube-builder ships index.png + index.audio.worklet.js this way: 28,596 B)
    for name in COMPANION_FILES:
        u = urllib.parse.urljoin(base, name)
        if u in pkg.files or u in seen:
            continue
        sz = size_of(u, referer)
        if sz and sz > 0:
            pkg.add(u, sz)

    # a game whose entry document never resolved: fall back to the directory listing
    if not pkg.files:
        sz = size_of(base, referer)
        if sz and sz > 0:
            pkg.add(base, sz)

    dropped = prune_phantoms(pkg, sentinel, referer, verbose=verbose)
    if verbose and dropped:
        print(f"      phantoms dropped: {dropped}")

    apply_engine_manifests(base, referer, pkg, verbose=verbose)
    return pkg, text_files


def engine_of(pkg):
    if pkg.unity:
        return f"Unity {pkg.unity.get('unity') or ''}".strip() + " (Poki 模板)"
    if pkg.engine_hint:
        return pkg.engine_hint
    names = " ".join(os.path.basename(urllib.parse.urlparse(u).path) for u in pkg.files).lower()
    if ".pck" in names or "godot" in names:
        return "Godot"
    if ".unityweb" in names or "unityloader" in names or "framework.js" in names:
        return "Unity"
    if ".wasm" in names and ".data" in names:
        return "Unity/emscripten"
    if "cocos" in names:
        return "Cocos"
    if "phaser" in names:
        return "Phaser"
    if "c3runtime" in names:
        return "Construct3"
    if ".wasm" in names:
        return "wasm-其他"
    return "静态/未识别"


def human(n):
    if not n:
        return "-"
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.1f} {unit}" if unit != "B" else f"{n} B"
        n /= 1024.0


def effective(r):
    """Package size to rank by: the walk result, or Poki's own declared figure if larger.

    The gdn CDN serves Unity build files chunked with no Content-Length and ignores
    Range, so their true byte count cannot be read from headers. Poki's own
    `fileSize` / `cachedDecompressedFileSizes` fills that gap.
    """
    return max(r.get("bytes") or 0, r.get("declared_bytes") or 0)


def run_slug(slug, verbose=False):
    base, wrapper, err = resolve_base(slug, verbose=verbose)
    if err:
        return {"slug": slug, "error": err, "files": 0, "bytes": 0}
    pkg, ntext = measure(base, verbose=verbose)
    # only files the CDN will not size need a bounded stream; budget is the decision line
    budget = max(0, THRESHOLD_BYTES - pkg.total)
    over, spent = resolve_unknowns(pkg, base, budget, verbose=verbose)
    if verbose:
        print(f"      unknown-size resolution: read {spent:,} B, over_threshold={over}")
    if verbose:
        print("    --- inventory ---")
        for u, s in sorted(pkg.files.items(), key=lambda kv: -(kv[1] or 0)):
            print(f"      {human(s) if s else '?':>10}  {urllib.parse.urlparse(u).path}")
    eng = engine_of(pkg)
    # how much to trust the number: an engine manifest that enumerates payload > link-following
    if pkg.unity or pkg.engine_hint in ("Defold", "PlayCanvas") or eng == "Godot":
        conf = "high"
    elif pkg.engine_hint:
        conf = "medium"
    else:
        conf = "low"
    return {
        "slug": slug,
        "base": base,
        "wrapper": wrapper,
        "files": len(pkg.files),
        "bytes": pkg.total,
        "declared_mb": (pkg.unity or {}).get("fileSizeMB"),
        "declared_bytes": pkg.declared_bytes,
        "unknown_size": pkg.unknown,
        "text_scanned": ntext,
        "engine": eng,
        "confidence": conf,
        "over_threshold": over,
        "error": "",
        "biggest": " | ".join(
            f"{os.path.basename(urllib.parse.urlparse(u).path)}:{human(s)}"
            for u, s in sorted(pkg.files.items(), key=lambda kv: -(kv[1] or 0))[:5]),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs_file", nargs="?")
    ap.add_argument("--one")
    ap.add_argument("-o", "--out", default="package_sizes.csv")
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("-v", "--verbose", action="store_true")
    a = ap.parse_args()

    if a.one:
        r = run_slug(a.one, verbose=True)
        for k, v in r.items():
            print(f"  {k:14} {v}")
        return

    slugs = [s.strip() for s in open(a.slugs_file, encoding="utf-8-sig") if s.strip()]
    results = []
    lock = threading.Lock()

    def work(s):
        try:
            r = run_slug(s)
        except Exception as e:  # noqa: BLE001
            r = {"slug": s, "error": f"exception: {e}", "files": 0, "bytes": 0}
        with lock:
            results.append(r)
            flag = "ERR " if r.get("error") else "    "
            dec = f" (声明 {human(r['declared_bytes'])})" if r.get("declared_bytes") else ""
            print(f"  {flag}{s:34} {human(effective(r)):>10}{dec:>22}  {r.get('files', 0):4} files  "
                  f"{r.get('engine', '-'):24} {r.get('error', '')}")
            sys.stdout.flush()
        return r

    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        list(ex.map(work, slugs))

    results.sort(key=effective)
    cols = ["slug", "bytes", "declared_bytes", "declared_mb", "files", "engine", "confidence",
            "over_threshold", "unknown_size", "text_scanned", "base", "wrapper", "biggest", "error"]
    with open(a.out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in results:
            w.writerow(r)
    print(f"\nwrote {a.out}  ({len(results)} rows)")
    total = sum(effective(r) for r in results)
    small = [r for r in results
             if not r.get("over_threshold") and effective(r) < THRESHOLD_BYTES]
    print(f"total across all: {human(total)}")
    print(f"under 10 MB     : {len(small)} -> {', '.join(r['slug'] for r in small) or '(none)'}")


if __name__ == "__main__":
    main()

