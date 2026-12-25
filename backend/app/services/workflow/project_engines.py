"""从原包的入口和引擎标记判断工程形态。静态托管与 npm 构建均不代表游戏引擎。"""

import json
import re
from pathlib import PurePosixPath
from typing import Callable

LABELS = {"defold": "Defold", "unity": "Unity", "cocos": "Cocos Creator", "native-web": "原生 Web / Canvas", "unknown": "引擎待确认"}
FORMS = {"editor-source": "编辑器源码", "source-and-export": "编辑器源码与 Web 导出包",
         "web-export": "Web 导出包", "web-project": "Web 工程", "unidentified": "工程形态待确认"}
COCOS_MODULE = re.compile(r"(?:cocos2d-js(?:-min)?|cc)(?:\.[\w-]+)?\.js")
COCOS_BOOT = re.compile(r"(?:main|application)(?:\.[\w-]+)?\.js")
UNITY_DATA_URL = re.compile(r"""\bdataUrl\s*:\s*["'](?:\./)?(Build/[^/"'?#\\]+\.bin)(?:[?#][^"']*)?["']""", re.I)
UNITY_COMPONENT = re.compile(r"[^/\\]+\.(loader\.js|(?:framework\.js|wasm|data)(?:\.(?:unityweb|gz|br))?)", re.I)
RECOVERED_DEFOLD = {"defold/game.project", "game-data/lua.json", "game-data/art.json"}
EDITOR_LIMIT = "当前没有对应的编辑器构建执行器。可独立分析源码或替换源贴图；验证修改后的游戏需用相应版本重新构建。"


def _parent(path: str) -> str:
    return path.rpartition("/")[0]


def candidate_roots(names: set[str]) -> list[str]:
    """保留可单选的编辑器根和 Web 导出根，过滤设置目录、构建模板与 npm 内部入口。"""
    roots, packages, export_roots = set(), set(), set()
    for name in names:
        parent, _, file = name.rpartition("/")
        if parent.rsplit("/", 1)[-1] == "Build" and (file.endswith(".loader.js") or file == "UnityLoader.js"):
            export_roots.add(_parent(parent))
        if COCOS_MODULE.fullmatch(file):
            export_roots.add(_parent(parent) if parent.rsplit("/", 1)[-1] == "cocos-js" else parent)
        if name.endswith("/ProjectSettings/ProjectVersion.txt") or name == "ProjectSettings/ProjectVersion.txt":
            roots.add(_parent(parent))
        if file in {"project.json", "index.html", "package.json"}:
            if set(PurePosixPath(parent).parts) & {"settings", "build-templates", "Packages", "ProjectSettings"}:
                continue
            roots.add(parent)
            if file == "package.json":
                packages.add(parent)
    def internal(root: str) -> bool:
        if root in export_roots:
            return False
        for ancestor in PurePosixPath(root).parents:
            base = "" if str(ancestor) == "." else ancestor.as_posix()
            if base in packages:
                child = root.removeprefix(base + "/" if base else "").split("/", 1)[0]
                if child in {"node_modules", "dist", "public", "src", "assets", "extensions", "packages"}:
                    return True
        return False
    return sorted(root for root in roots if not internal(root))


def _object(text: str) -> dict:
    try:
        value = json.loads(text)
        return value if isinstance(value, dict) else {}
    except (ValueError, RecursionError):
        return {}


def _version(value) -> str | None:
    return value if isinstance(value, str) and re.fullmatch(r"[0-9][0-9A-Za-z.+_-]{0,39}", value) else None


def defold_archive(names: set[str], prefix: str = "") -> bool:
    """加载器、分包清单和索引必须位于同一页面目录，单个文件名不足以识别引擎。"""
    return (prefix + "dmloader.js" in names and prefix + "archive/archive_files.json" in names
            and (prefix + "archive/game.arci0" in names or prefix + "archive/game.arci" in names))


def _unity_components(paths: list[str]) -> dict[str, str] | None:
    """各文件可分别带内容哈希，按后缀匹配，禁止跨目录拼包或从多个版本中猜选。"""
    files = {}
    directory = None
    for path in paths:
        parent, _, name = path.rpartition("/")
        match = UNITY_COMPONENT.fullmatch(name)
        if not match:
            continue
        role = match[1].partition(".")[0].lower()
        if role in files or (directory is not None and directory != parent):
            return None
        directory = parent
        files[role] = path
    return files if files.keys() == {"loader", "framework", "wasm", "data"} else None


def unity_payload(names: set[str]) -> dict[str, str] | None:
    """只接受已选入口根或其 Build 目录中唯一完整的 Unity WebGL 构建。"""
    if "index.html" not in names or defold_archive(names) or RECOVERED_DEFOLD <= names:
        return None
    return _unity_components([p for p in names if _parent(p) in {"", "Build"} and not p.startswith("/")])


def detect_engine(names: set[str], package: dict, read_head: Callable[[str], str], *, npm_build: bool) -> dict:
    """只读小段元数据，二进制资源只查目录。所有证据路径均相对调用方选择的工程根。"""
    evidence = []
    def record(path: str, marker: str) -> None:
        evidence.append({"path": path, "marker": marker})

    editor, version = None, None
    unity_version = "ProjectSettings/ProjectVersion.txt"
    if unity_version in names and any(p.startswith("Assets/") for p in names):
        editor = "unity"
        match = re.search(r"(?m)^m_EditorVersion:\s*(\S+)", read_head(unity_version))
        version = _version(match[1]) if match else None
        record(unity_version, "Unity 编辑器版本文件与 Assets 源目录")
        if "Packages/manifest.json" in names:
            record("Packages/manifest.json", "Unity 包清单")
    creator = package.get("creator")
    legacy = _object(read_head("project.json")) if "project.json" in names else {}
    legacy_creator = str(legacy.get("engine", "")).lower() in {"cocos-creator", "cocos2d-html5"}
    has_creator_assets = any(p.startswith("assets/") and p.endswith((".meta", ".fire", ".scene", ".prefab")) for p in names)
    creator_version = _version(creator.get("version")) if isinstance(creator, dict) else None
    if not editor and (creator_version or legacy_creator) and has_creator_assets:
        editor = "cocos"
        version = creator_version or _version(legacy.get("version"))
        record("package.json" if isinstance(creator, dict) else "project.json", "Creator 工程声明与 assets 源目录")
        meta = next((p for p in sorted(names) if p.startswith("assets/") and p.endswith(".meta")), None)
        if meta:
            record(meta, "资源导入元数据")

    # 同一 HTML 入口目录的加载器与资源须互相印证。避免将案例文档或孤立的 .wasm 当作游戏。
    recovered = RECOVERED_DEFOLD <= names
    export_kinds, exports, unity_data, native = set(), [], [], None
    pages = sorted((p for p in names if p.rsplit("/", 1)[-1] == "index.html"),
                   key=lambda p: (p.count("/"), p))
    # 每个文件只分组一次，大量独立页面不会导致逐页遍历整个 ZIP。
    by_dir = {}
    for p in names:
        by_dir.setdefault(_parent(p), []).append(p)
    for index, page in enumerate(pages):
        parent = _parent(page)
        prefix = parent + "/" if parent else ""
        if "build-templates" in PurePosixPath(page).parts:
            continue
        builds = sorted(by_dir.get(prefix + "Build", []))
        loader = next((p for p in builds if re.search(r"(?:\.loader|/UnityLoader)\.js$", p, re.I)), None)
        data = [p for p in builds if re.search(r"\.data(?:\.(?:unityweb|gz|br))?$", p, re.I)]
        markers = []
        # 部分 WebGL 加载器使用自定义 .bin。只采信初始化代码明确引用且包内存在的数据文件。
        if loader and not data and any(p.lower().endswith(".bin") for p in builds):
            for script in (page, prefix + "main.js"):
                if script not in names:
                    continue
                source = read_head(script)
                if re.search(r"\bcreateUnityInstance\s*\(", source):
                    data.extend(prefix + path for path in UNITY_DATA_URL.findall(source) if prefix + path in names)
                    if data:
                        markers.append((script, "Unity 初始化代码声明了实际存在的 dataUrl"))
                        break
        scripts = by_dir.get(parent, [])
        # 保留旧 Build 加载器与自定义 .bin 的识别，平铺在入口旁的构建则必须四项齐全。
        if not recovered and not (loader and data) and any(p.lower().endswith(".loader.js") for p in scripts):
            payload = _unity_components(scripts + builds)
            if payload:
                loader, data = payload["loader"], [payload["data"]]
        cocos_js = next((p for p in sorted(scripts + by_dir.get(prefix + "cocos-js", []))
                         if COCOS_MODULE.fullmatch(p.rsplit("/", 1)[-1])), None)
        if defold_archive(names, prefix):
            kind = "defold"
            markers = [(prefix + "dmloader.js", "Defold 网页加载器"),
                       (prefix + "archive/archive_files.json", "配套的分片归档清单和索引")]
        elif loader and data:
            kind = "unity"
            markers.extend([(loader, "Unity Web 加载器"), (data[0], "同目录的游戏数据")])
            unity_data.extend(data)
        # Creator 导出时引擎与启动脚本都可能带版本哈希，仍须与同目录入口配套。
        elif cocos_js and (cocos_js.startswith(prefix + "cocos-js/")
                           or any(COCOS_BOOT.fullmatch(p.rsplit("/", 1)[-1]) for p in scripts)):
            kind = "cocos"
            markers = [(cocos_js, "Cocos Web 引擎模块"), (page, "配套网页入口")]
        else:
            if index < 8 and not native and re.search(r"""\.getContext\(\s*['"]2d['"]""", read_head(page)):
                native = page
            continue
        export_kinds.add(kind)
        exports.append(page)
        if len(exports) <= 3:
            for path, marker in markers:
                record(path, marker)

    if not editor and not export_kinds and not native:
        for path in sorted(names, key=lambda p: (p.count("/"), p)):
            if path in {"game.js", "main.js", "src/main.js", "src/game.js", "app.js"}:
                if re.search(r"""\.getContext\(\s*['"]2d['"]""", read_head(path)):
                    native = path
                    break
    if native and not editor and not export_kinds:
        record(native, "调用 Canvas 2D 上下文")
    engine = editor or (next(iter(export_kinds)) if len(export_kinds) == 1 else "unknown")
    if not editor and not export_kinds and native:
        engine = "native-web"
    if recovered and not editor and not export_kinds:
        engine = "defold"
        record("defold/game.project", "Defold 原版配置、Lua 原文和图集索引")
    exporter = bool(export_kinds)
    form = ("source-and-export" if editor in export_kinds else "editor-source" if editor else
            "web-export" if exporter else "web-project" if npm_build or "index.html" in names else "unidentified")
    if recovered and engine == "defold":
        scope = "可编辑恢复的脚本与图集。静态网页入口须接入原玩法后另行验证。"
    elif editor:
        scope = "可修改源工程中的贴图，保留 .meta、UUID/GUID、图集坐标及动画引用。"
    elif exporter:
        scope = "可替换有引用证据的独立图片和网页加载层。内嵌纹理、场景、动画需取得对应源码或经验证的回写能力。"
    else:
        scope = "按实际页面、脚本和独立资源的引用修改；具体引擎以包内证据为准。"
    # 脚本、依赖名、网页标题单独出现均不足以证明引擎，混合导出保持待确认。
    if editor and not npm_build:
        build_note = EDITOR_LIMIT
    elif npm_build:
        build_note = "执行原工程 npm run build，并验证其实际生成的 Web 输出。"
    elif "index.html" in names:
        build_note = "直接托管已有 HTML 和资源。"
    else:
        build_note = "待确定入口。"
    return {"source_engine": engine, "engine_label": LABELS[engine], "package_form": form, "form_label": FORMS[form],
            "confidence": "unknown" if engine == "unknown" else "inferred" if engine == "native-web" else "identified",
            "editor_version": version, "evidence": evidence,
            "web_entries": exports[:32] or (["index.html"] if "index.html" in names and not editor else []),
            "unity_data_paths": sorted(set(unity_data)),
            "editable_scope": scope, "requires_editor_build": bool(editor and not npm_build),
            "build_note": build_note}


def host_bound_source(source: dict | None) -> bool:
    """只依据工厂冻结的采集回执判断，不从用户需求推测运行能力。"""
    return (source or {}).get("origin", {}).get("capture", {}).get("status") == "host_bound"


def restrict_stage(source: dict | None, stage: str, *, standalone: bool) -> None:
    """依赖原站的历史包不能启动生产任务。可编辑源码仍支持单独分析和换图。"""
    if host_bound_source(source):
        raise ValueError("当前原包依赖原托管站点，请提供可独立运行的构建后再启动任务。")
    profile = (source or {}).get("engine_profile", {})
    if profile.get("requires_editor_build") and not (standalone and stage in {"art", "prototype"}):
        raise ValueError(EDITOR_LIMIT + "仅处理已导出网页时，可在导入检查中另选导出包根目录。")
