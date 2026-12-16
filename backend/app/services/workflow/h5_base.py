"""向新恢复工程注入独立的 H5 基线，保留原包和工作区已有文件。"""

import hashlib
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
TEMPLATE = ROOT / "resources/game-production/h5-game-base"
VERSION = "1.0.1"
MANIFEST = "tests/h5-base.json"
ENTRY = "src/game/main.mjs"

# 官方 3.8.8 源码和 2D Shader 的固定构建。只接收这三个文件，许可证随网页一起分发。
COCOS = {
    "engine/cc.js": "c5dbfbd9008357af024539cb96071774d8d9809a5a1d3850b88389f7ac8fa1a0",
    "engine/LICENSE.md": "e8799a9198184e8cc31e45e66521b1cca52f9099a932de7a56abb9d212311318",
    "assets/effects.json": "57c0f4a719318364dacd0685a286ff8ffde7483e876bda8e57e1a148904e2c1c",
}


def select_base(source_import: dict, brief: str | dict = "") -> str:
    """只在恢复分支使用。用户明确选择优先，普通 2D 和已恢复的 Lua 规则默认走轻量路径。"""
    target = source_import.get("target_engine")
    if target:
        if target not in {"cocos", "native-web"}:
            raise ValueError("当前 H5 恢复基线支持 Canvas 与 Cocos Engine Web")
        return "cocos" if target == "cocos" else "canvas"
    text = brief if isinstance(brief, str) else " ".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    text = re.sub(r"https?://[^\s，。]+", "", text, flags=re.I)
    if re.search(r"(?:不用|不要|无需|不使用|禁止)\s*cocos|(?:使用|改用|保留|用)\s*canvas", text, re.I):
        return "canvas"
    # 避免把“无需复杂动画”等排除项当成需要额外引擎的需求。
    positive = re.sub(r"(?:不要|无需|不需要|不做|不涉及)[^，。；\n]*", "", text)
    if re.search(r"(?:使用|采用|改用|切换到|换成|迁移到|基于|用|\buse)\s*cocos|"
                 r"多场景|复杂动画|大量粒子|物理碰撞|物理引擎|模拟经营|横版动作", positive, re.I):
        return "cocos"
    recovery = source_import.get("origin", {}).get("recovery") or {}
    engine = recovery.get("source_engine") or source_import.get("engine_profile", {}).get("source_engine")
    return "cocos" if engine == "cocos" else "canvas"


def _local(workspace: Path, name: str) -> Path:
    """模板路径由平台提供，仍须防止工作区已有链接把写入引到工程外。"""
    path = workspace
    for part in Path(name).parts:
        path = path / part
        if path.is_symlink():
            raise ValueError(f"H5 基线路径不能经过符号链接 {name}")
    return path


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _cocos_files() -> dict[str, bytes]:
    """运行时只读本地缓存，不在请求中联网、执行其他工程脚本或复制任何游戏资源。"""
    cache = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "cocos/web-3.8.8"
    configured = os.environ.get("H5_COCOS_WEB_DIR")
    roots = [Path(configured)] if configured else [cache, ROOT / "games/ball-sort-fusion/public"]
    for root in roots:
        if not all((root / name).is_file() for name in COCOS):
            continue
        files = {}
        for name, digest in COCOS.items():
            path = _local(root, name)
            if path.stat().st_size > 4_000_000 or _sha(data := path.read_bytes()) != digest:
                raise ValueError(f"Cocos Engine Web 3.8.8 运行文件校验失败 {name}")
            files[_vendor_path(name)] = data
        return files
    raise ValueError("未找到 Cocos Engine Web 3.8.8，请运行 bash scripts/game-import/h5-base/prepare-cocos.sh")


def _vendor_path(name: str) -> str:
    # .txt 会随 H5 发布包保留，原始 .md 只会出现在源码包。
    return "vendor/cocos/" + Path(name).name.replace("LICENSE.md", "LICENSE.txt")


def install_base(workspace: Path, renderer: str) -> dict:
    """开发首次启动时执行。只注入一种引擎，逐文件摘要单独保存，重试不覆盖后续开发。"""
    if renderer not in {"canvas", "cocos"}:
        raise ValueError("无效的 H5 基线渲染器")
    if workspace.is_symlink() or not workspace.is_dir():
        raise ValueError("H5 基线需要普通工程目录")
    common = TEMPLATE / "common"
    files = {path.relative_to(common).as_posix(): path.read_bytes()
             for path in sorted(common.rglob("*")) if path.is_file()}
    files["src/entry.mjs"] = files["src/entry.mjs"].replace(b"__RENDERER__", renderer.encode())
    files[f"src/engine/{renderer}.mjs"] = (TEMPLATE / f"renderers/{renderer}.mjs").read_bytes()
    if renderer == "cocos":
        files.update(_cocos_files())
    metadata = {"version": VERSION, "renderer": renderer, "entry": ENTRY, "manifest": MANIFEST}
    record = {**metadata, "files": {name: _sha(data) for name, data in files.items()}}
    files[MANIFEST] = json.dumps(record, indent=2, sort_keys=True).encode()
    receipt = {**metadata, "sha256": _sha(files[MANIFEST])}

    # 全部预检通过再写入。中途失败只撤回本次创建的文件，工作区原件不变。
    paths = {name: _local(workspace, name) for name in files}
    if paths[MANIFEST].is_file() and paths[MANIFEST].read_bytes() == files[MANIFEST]:
        return receipt
    for name, path in paths.items():
        if path.exists():
            raise ValueError(f"工作区已存在同名文件，不覆盖 H5 基线 {name}")
    created = []
    try:
        for name, path in paths.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as stream:
                created.append(path)
                stream.write(files[name])
    except OSError:
        for path in reversed(created):
            path.unlink(missing_ok=True)
        raise
    return receipt


def template_hashes(workspace: Path, receipt: dict) -> dict[str, str]:
    """只读本次安装时签收的清单。统计阶段差异时可排除未变的模板，不依赖服务器上当前模板版本。"""
    path = _local(workspace, MANIFEST)
    if not path.is_file() or not 0 < path.stat().st_size <= 1_000_000:
        raise ValueError(f"H5 基线尚未完整写入，请核对初始化清单 {MANIFEST}")
    data = path.read_bytes()
    if _sha(data) != receipt.get("sha256"):
        raise ValueError("H5 基线清单与本次初始化回执不符")
    record = json.loads(data)
    if any(record[key] != receipt.get(key) for key in ("renderer", "version", "entry", "manifest")):
        raise ValueError("H5 基线版本或渲染器与本次初始化回执不符")
    return {**record["files"], MANIFEST: receipt["sha256"]}


class _ModuleEntry(HTMLParser):
    """只接受真实的模块脚本，不能用注释或文本内提及的路径替代实际接入。"""

    loaded = False

    def handle_starttag(self, tag, attrs):
        if tag != "script":
            return
        attributes = dict(attrs)
        src = re.split(r"[?#]", attributes.get("src") or "", maxsplit=1)[0]
        if (attributes.get("type") or "").lower() == "module" and src in {"./src/entry.mjs", "src/entry.mjs"}:
            self.loaded = True


def verify_entry(workspace: Path, receipt: dict) -> None:
    """核对冻结回执、可执行入口及简测脚本。玩法和实际绘制另由平台独立浏览器检查。"""
    def read(name: str) -> bytes:
        path = _local(workspace, name)
        if not path.is_file():
            raise ValueError(f"H5 基线缺少文件 {name}")
        return path.read_bytes()

    files = template_hashes(workspace, receipt)
    parser = _ModuleEntry()
    parser.feed(read("index.html").decode("utf-8-sig"))
    parser.close()
    if not parser.loaded or b"game/main.mjs" not in read("src/entry.mjs"):
        raise ValueError("请参考 tests/entry.html 将根入口接入 src/entry.mjs")
    main = read(ENTRY)
    if (_sha(main) == files[ENTRY] or b"__H5_SETUP__" in main or b"createGame" not in main
            or "等待接入实际玩法".encode() in main):
        raise ValueError(f"请在 {ENTRY} 接入实际玩法，不能交付初始化示例")
    # 两种格式与最终简测工具采用同一优先级，不能把模板中的格式示例当作本项目测试。
    smoke = next((name for name in ("tests/smoke.json", "tests/smoke.mjs")
                  if _local(workspace, name).is_file()), None)
    if not smoke or not read(smoke).strip():
        raise ValueError("请为本项目提供 tests/smoke.mjs 或 tests/smoke.json 双端简测")
    if _sha(read(smoke)) == files.get("tests/smoke.example.mjs"):
        raise ValueError("请根据本项目的实际操作和反馈修改双端简测示例")
    if smoke.endswith(".mjs"):
        # 只提前指出独立脚本中明确的误用。外部辅助函数和动态动作仍由浏览器按实际输入判断。
        code = read(smoke).decode("utf-8-sig")
        if (re.search(r"""\bstep\s*\(\s*\{\s*action\s*:\s*['"]observe['"]""", code)
                and re.search(r"\.(?:click|tap|press)\s*\(", code)
                and not re.search(r"""['"`](?:tap|press|swipe)['"`]|\bimport\s+(?!.*['"]node:)""", code)
                and len(re.findall(r"\bstep\s*\(", code)) == 1):
            raise ValueError("简测只记录了 observe。请通过 await step({action:'tap',x,y}) 等执行真实输入，坐标按视口归一")
    if receipt["renderer"] == "cocos":
        for name in COCOS:
            path = _vendor_path(name)
            if _sha(read(path)) != files[path]:
                raise ValueError(f"Cocos Engine Web 文件与初始化版本不符 {path}")
