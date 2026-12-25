"""按需清点已有 H5 的 Three.js 证据。仅检查本地静态文件，不运行脚本或访问网络。"""

import json
import os
import re
import stat
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

from app.services.workflow import import_archive


_SKIP = {name.lower() for name in import_archive.SKIP_DIRS | import_archive.RESERVED_DIRS}
_SKIP |= {"dist", "build", "out", "coverage", "tests", "bower_components", "conversation_history", "large_tool_results"}
_ASSETS = {
    "images": ".png .webp .jpg .jpeg .avif .gif .svg .ktx .ktx2 .dds .hdr .exr",
    "models": ".glb .gltf .fbx .obj .mtl .dae .draco .drc .bin .usdz .ply .stl",
    "audio": ".ogg .mp3 .wav .m4a .aac .opus",
    "fonts": ".ttf .otf .woff .woff2",
    "data": ".json .atlas .csv .bvh .anim .spinejson",
    "shaders": ".glsl .vert .frag .wgsl",
}
_GROUP = {ext: kind for kind, extensions in _ASSETS.items() for ext in extensions.split()}
_SCRIPT = {".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx"}
_HTML = {".html", ".htm"}
_JSON = {".json", ".gltf", ".spinejson"}
_TEXT = _SCRIPT | _HTML | _JSON
_ALLOWED = _TEXT | _GROUP.keys()
_TOTAL_BYTES = 24 * 1024 * 1024
_SCRIPT_BYTES = 16 * 1024 * 1024
_META_BYTES = 2 * 1024 * 1024
_MAX_ENTRIES = 4096
# 只读常见的静态引用。先消费注释和普通字符串，避免其中的示例导入导致误分流。
_REFERENCE = re.compile(
    r"""//[^\r\n]*|/\*.*?(?:\*/|\Z)|"(?:[^"\\]++|\\.)*+"|'(?:[^'\\]++|\\.)*+'|\x60(?:[^\x60\\]++|\\.)*+\x60"""
    r"""|\b(?:(?P<module>from|import|(?:import|require)\s*\()|src\s*=|(?:fetch|Worker|importScripts)\s*\()"""
    r"""\s*['"](?P<url>[^'"\s]{1,512})['"]""", re.S)
_CDNS = {"cdn.jsdelivr.net", "unpkg.com", "cdnjs.cloudflare.com", "esm.sh", "cdn.skypack.dev", "threejs.org"}
_PHYSICS = {
    "Cannon": ("cannon-es", "CANNON.World", "CANNON.Body"),
    "Rapier": ("@dimforge/rapier", "RAPIER.World", "RAPIER.RigidBodyDesc"),
    "Ammo": ("Ammo.bt", "btRigidBodyConstructionInfo"),
    "Matter.js": ("matter-js", "Matter.Engine"),
    "Oimo": ("OIMO.World", "oimo.js"),
}


def _object(text: str) -> dict:
    try:
        value = json.loads(text)
    except (ValueError, RecursionError):
        return {}
    return value if isinstance(value, dict) else {}


class _Page(HTMLParser):
    """只取页面的资源引用、模块映射和内联脚本，跳过说明文字及 HTML 注释。"""

    def __init__(self):
        super().__init__()
        self.scripts = []
        self.urls = []
        self.kind = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.kind = (attrs.get("type") or "").lower()
        if tag in {"script", "link", "img", "audio", "video", "source", "iframe"}:
            url = attrs.get("href" if tag == "link" else "src")
            if url:
                self.urls.append((url.strip(), tag == "script"))

    def handle_data(self, data):
        if self.kind == "importmap":
            imports = _object(data).get("imports")
            if isinstance(imports, dict):
                self.urls.extend((url, True) for url in imports.values() if isinstance(url, str))
        elif self.kind in {"", "module", "text/javascript", "application/javascript"}:
            self.scripts.append(data)

    def handle_endtag(self, tag):
        if tag == "script":
            self.kind = None


def _inspect_script(path: str, text: str, html: bool, result: dict) -> None:
    """明确的模块引用、已知 CDN 包路径、同一脚本内多项运行时特征均可作识别依据。"""
    marker = ""

    def remote(url: str, script: bool):
        nonlocal marker
        if not url.startswith(("https://", "http://", "//")):
            return
        try:
            parts = urlsplit(url)
            host = parts.hostname or ""
        except ValueError:
            return
        # 不保留凭据、端口、路径和查询参数。标记外链仅供后续检查，不授予构建例外。
        if not re.fullmatch(r"[a-z0-9.-]{1,253}", host):
            return
        if len(result["host_dependencies"]) < 32:
            result["host_dependencies"].add(host)
        elif host not in result["host_dependencies"]:
            result["truncated"] = True
        if script and host in _CDNS and (re.search(r"/three(?:\.js)?(?:@[^/]+)?(?:/|$)", parts.path)
                                         or host == "threejs.org" and parts.path.startswith("/build/three.")):
            marker = "Three.js CDN"

    if html:
        page = _Page()
        page.feed(text)
        page.close()
        for url, script in page.urls:
            remote(url, script)
        text = "\n".join(page.scripts)
    # 仅文件名、一个类名或注释里的关键词均不足以判断。压缩后的构造函数常只留下属性和报错文本。
    if (("WebGLRenderer" in text or "WebGPURenderer" in text)
            and any(key in text for key in ("BufferGeometry", "PerspectiveCamera", "THREE.Scene", "isObject3D"))
            or "THREE.Scene" in text and "THREE.PerspectiveCamera" in text):
        marker = "Three.js 渲染器与场景特征"
    if "three" in text or "//" in text:
        for match in _REFERENCE.finditer(text):
            if name := match["url"]:
                module = bool(match["module"])
                if module and (name == "three" or name.startswith("three/")):
                    marker = "Three.js 模块"
                else:
                    remote(name, module)
    for library, keys in _PHYSICS.items():
        if any(key in text for key in keys):
            result["physics"].add(library)
    if marker:
        if len(result["evidence"]) < 12:
            result["evidence"].append({"path": path, "marker": marker})
        else:
            result["truncated"] = True


def _inspect_animation(path: str, text: str, result: dict) -> None:
    """仅列骨骼数、片段数和名称，不将关键帧或任意配置值带入提示词。"""
    if '"clips"' not in text and '"animations"' not in text:
        return
    obj = _object(text)
    clips = obj.get("clips") or obj.get("animations")
    if not isinstance(clips, (list, dict)) or not clips:
        return
    if len(result["animations"]) >= 12:
        result["truncated"] = True
        return
    bones = obj.get("bones", [])
    names = []
    for clip in clips:
        name = clip.get("name") if isinstance(clip, dict) else clip
        if isinstance(name, str) and re.fullmatch(r"[\w .:/-]{1,64}", name):
            if len(names) == 32:
                result["truncated"] = True
                break
            names.append(name)
    item = {"path": path, "bones": len(bones) if isinstance(bones, (list, dict)) else 0,
            "clips": len(clips), "clip_names": names}
    # 对按骨骼名存储的数值轨道给出形状，避免模型为理解数据反复检索数十万字符。
    sample = next(iter(clips.values())) if isinstance(clips, dict) else None
    if isinstance(sample, dict) and isinstance(sample.get("tracks"), dict) and isinstance(bones, list):
        item["bone_names"] = [n for n in bones[:64] if isinstance(n, str) and re.fullmatch(r"[\w .:/-]{1,64}", n)]
        if isinstance(obj.get("fps"), (int, float)) and 0 < obj["fps"] <= 1000:
            item["fps"] = obj["fps"]
        for bone in item["bone_names"]:
            values = sample["tracks"].get(bone)
            if isinstance(values, list) and len(values) > 4 and all(type(v) in (int, float) and abs(v) < 1e6 for v in values[:4]):
                item["sample_track"] = {"field": "clips[name].tracks", "bone": bone, "length": len(values), "first": values[:4]}
                break
    result["animations"].append(item)


def inspect_three_project(root: Path) -> dict:
    """扫描工程内的普通文件。所有路径相对工程根，截断时未命中的特征只能视作未知。"""
    result = {"host_dependencies": set(), "scripts": [], "assets": {}, "animations": [],
              "physics": set(), "evidence": [], "truncated": False}
    remaining = _TOTAL_BYTES
    seen = 0

    def incomplete(_error):
        result["truncated"] = True

    for folder, dirs, files, fd in os.fwalk(root, onerror=incomplete, follow_symlinks=False):
        # fwalk 与相对目录描述符配合，不跟随替换后的目录链接或特殊文件。
        parent = Path(folder).relative_to(root)
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d.lower() not in _SKIP)
        if len(parent.parts) >= 24 and dirs:
            dirs.clear()
            result["truncated"] = True
        seen += len(dirs)
        for name in sorted(files):
            seen += 1
            if seen > _MAX_ENTRIES:
                break
            path = (parent / name).as_posix()
            ext = Path(name).suffix.lower()
            if (name.startswith(".") or ext not in _ALLOWED
                    or name.lower() in import_archive.SECRET_NAMES or "?" in path or "#" in path):
                continue
            try:
                import_archive.relative_path(path)
                info = os.stat(name, dir_fd=fd, follow_symlinks=False)
                if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                    continue
                if ext in _SCRIPT or ext in _GROUP:
                    paths = result["scripts"] if ext in _SCRIPT else result["assets"].setdefault(_GROUP[ext], [])
                    if len(paths) < 32:
                        paths.append(path)
                    else:
                        result["truncated"] = True
                if ext not in _TEXT:
                    continue
                # 二进制素材仅列路径。文本按单文件及全局预算读取，超大的脚本只检查前缀。
                size = min(info.st_size, remaining, _SCRIPT_BYTES if ext in _SCRIPT else _META_BYTES)
                if size < info.st_size:
                    result["truncated"] = True
                if not size:
                    continue
                flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
                with os.fdopen(os.open(name, flags, dir_fd=fd), "rb") as stream:
                    if not os.path.samestat(info, os.fstat(stream.fileno())):
                        result["truncated"] = True
                        continue
                    remaining -= size
                    text = stream.read(size).decode("utf-8-sig", errors="replace")
                if ext in _JSON:
                    _inspect_animation(path, text, result)
                else:
                    _inspect_script(path, text, ext in _HTML, result)
            except (OSError, ValueError):
                result["truncated"] = True
        if seen > _MAX_ENTRIES:
            result["truncated"] = True
            break
    result["host_dependencies"] = sorted(result["host_dependencies"])
    result["physics"] = sorted(result["physics"])
    result["detected"] = bool(result["evidence"])
    return result
