"""离线核对 H5 包声明的关卡依赖与回放请求，不执行游戏脚本或请求外部地址。"""

import posixpath
import re
import struct
from pathlib import Path
from urllib.parse import unquote
from zipfile import ZipFile

from app.services.workflow.import_archive import MAX_ENTRIES, relative_path, skip_import_path

# 限制读取量与报告大小。超出预算只标记未覆盖，不能把已扫描的前缀当成完整清单。
_TEXT = (".html", ".htm", ".js", ".mjs", ".cjs", ".json", ".gltf", ".tmj", ".tsj")
_MAX_TEXT = 32 * 1024 * 1024
_MAX_REFERENCES = 4096
_LEVEL = re.compile(r"(?:^|/)(?:maps?|levels?|stages?|scenes?|worlds?|zones?|chapters?)(?:/|[._-]|\d|$)", re.I)
_MODEL = (".glb", ".gltf", ".gb", ".tmx", ".tmj", ".tsj")
_ASSET = (".bin", ".json", ".png", ".webp", ".jpg", ".jpeg", ".ktx2", ".atlas", ".pack", ".ogg", ".mp3",
          ".wav", ".fbx", ".obj", ".mtl", ".unityweb", ".bundle", ".tsx", ".tilemap", ".dat")
# 跳过注释，整串匹配，避免把远程 URL 或拼接表达式的后半段认作本地文件。
_TOKEN = re.compile(r"""//[^\n\r]*|/\*[\s\S]*?(?:\*/|\Z)|<!--[\s\S]*?(?:-->|\Z)|(["'`])([^"'\x60\n\r]{1,1536})\1""")
_DEPENDENCY = re.compile(r'"(?:uri|source|image)"\s*:\s*"([^"\r\n]{1,1536})"')
_DYNAMIC = re.compile(r"\$\{|[{}*]|%[sdi]")


class LevelAssetError(ValueError):
    """确有缺件时保留补源入口，与普通上传失败区分。"""


def _references(source: str, text: str):
    """只认本地字面量。glTF 缓冲和纹理、Tiled 外部依赖以清单自己的目录为准。"""
    resource = source.lower().endswith((".gltf", ".tmj", ".tsj"))
    manifest = source.lower().endswith(".json") and _LEVEL.search(source)
    for match in (_DEPENDENCY if resource else _TOKEN).finditer(text):
        raw = match[1] if resource else match[2]
        if not raw:
            continue
        value = raw.replace(r"\/", "/").split("?", 1)[0].split("#", 1)[0]
        if not value or ":" in value or value.startswith("//"):
            continue
        # 路径片段及模板只能用于提示需要补充试玩，不能虚构文件名或网络地址。
        value = unquote(value)
        lower = value.lower()
        level = bool(_LEVEL.search(value))
        if not resource and not lower.endswith(_MODEL) and not ((manifest or level) and lower.endswith(_ASSET)):
            if level and value.endswith("/") and re.match(r"\s*\+", text[match.end():match.end() + 32]):
                yield None
            continue
        if (_DYNAMIC.search(value) or value.startswith("//") or not value.isprintable()
                or not posixpath.splitext(posixpath.basename(value))[1]
                or not resource and text[max(0, match.start() - 12):match.start()].rstrip().endswith("+")):
            yield None
            continue
        # 普通 JS 既可能相对于入口加载，也可能使用 import.meta.url。不要只用文件名匹配其他目录。
        bases = [posixpath.dirname(source)] if resource else ["", posixpath.dirname(source)]
        if value.startswith("/"):
            bases = [""]
        candidates = []
        for base in bases:
            name = posixpath.normpath(posixpath.join(base, value.lstrip("/")))
            if name != ".." and not name.startswith("../") and len(name) <= 1024 and ":" not in name and "\\" not in name:
                candidates.append(name)
        yield candidates or None


def _stage_gaps(declared: dict, replay: dict) -> list[str]:
    """有同名关卡标记时核对本次选关实际请求，加载共用房间或其他关卡不能代替目标文件。"""
    stages = {}
    for name in declared:
        stem, ext = posixpath.splitext(posixpath.basename(name))
        if _LEVEL.search(name) and ext.lower() in (*_MODEL, ".json", ".bundle", ".pack", ".tilemap"):
            stages.setdefault(stem, []).append(name)
    gaps = set()
    for row in replay.get("stage_probes", []):
        expected = stages.get(row.get("marker"), [])
        # 同名关卡可能有多个目录，只有唯一匹配时才推断目标。预加载仍需单独确认实际场景。
        if len(expected) == 1 and expected[0] not in row.get("local_loaded", []):
            gaps.add(expected[0])
    return sorted(gaps)


def replay_incomplete(replay: dict) -> bool:
    """只有明确执行并收到资源的选关操作才有加载证据，超时或未触发时保留复核提示。"""
    return bool(replay.get("stage_probes_truncated") or replay.get("local_loaded_truncated")
                or any(row.get("status") != "observed" or row.get("truncated") for row in replay.get("stage_probes", [])))


def audit_level_assets(archive: Path, *, project_root: str = "", replay: dict | None = None) -> dict:
    """核对实际 ZIP 字节。声明、存在、响应成功是三种不同证据，均不证明玩家已完成该关。"""
    prefix = relative_path(project_root, empty=True)
    prefix = prefix + "/" if prefix else ""
    budget, truncated = _MAX_TEXT, False
    declared, dynamic, invalid = {}, set(), set()
    with ZipFile(archive) as package:
        if len(package.filelist) > MAX_ENTRIES:
            raise ValueError("ZIP 条目超过 50000 个")
        files = {item.filename[len(prefix):]: item for item in package.infolist()
                 if not item.is_dir() and item.filename.startswith(prefix) and not skip_import_path(item.filename)}
        for source, item in sorted(files.items()):
            if not source.lower().endswith(_TEXT):
                continue
            if item.file_size > budget:
                truncated = True
                continue
            budget -= item.file_size
            text = package.read(item).decode("utf-8", errors="replace")
            for candidates in _references(source, text):
                if not candidates:
                    dynamic.add(source)
                    continue
                name = next((path for path in candidates if path in files), candidates[0])
                if len(declared) >= _MAX_REFERENCES and name not in declared:
                    truncated = True
                    break
                declared.setdefault(name, source)
        # 路径用字符串拼接时可能没有静态声明。仍要检查切关实际收到的 GLB 文件头与长度。
        played_models = {name for row in (replay or {}).get("stage_probes", []) for name in row.get("local_loaded", [])
                         if name.lower().endswith(".glb")}
        for name in (declared.keys() | played_models) & files.keys():
            item = files[name]
            if not item.file_size:
                invalid.add(name)
            elif name.lower().endswith(".glb"):
                with package.open(item) as stream:
                    header = stream.read(12)
                if (item.file_size < 20 or header[:4] != b"glTF"
                        or struct.unpack_from("<II", header, 4) not in {(1, item.file_size), (2, item.file_size)}):
                    invalid.add(name)
    replay = replay or {}
    present = (declared.keys() & files.keys()) - invalid
    loaded = present.intersection(replay.get("local_loaded", []))
    return {"declared": dict(sorted(declared.items())), "missing": sorted(declared.keys() - files.keys()),
            "invalid": sorted(invalid), "loaded": sorted(loaded), "unobserved": sorted(present - loaded),
            "stage_gaps": _stage_gaps(declared, replay), "dynamic_sources": sorted(dynamic)[:64],
            "scan_truncated": truncated or len(dynamic) > 64,
            "replay_truncated": bool(replay.get("local_loaded_truncated") or replay.get("stage_probes_truncated"))}


def level_asset_error(audit: dict) -> str:
    """对上层只报告路径和数量，详细证据留在回执，不把脚本和查询参数写入提示词。"""
    issues = audit["missing"] + audit["invalid"]
    if not issues:
        return ""
    names = "、".join(issues[:6])[:220]
    return f"关卡资源缺失 {len(audit['missing'])} 项，异常 {len(audit['invalid'])} 项（{names}）。请补齐同版本运行包后重试。"


def require_level_assets(archive: Path, *, project_root: str = "", replay: dict | None = None) -> dict:
    """从实际签收或交付的 ZIP 复核，历史回执和缓存不能代替缺件检查。"""
    audit = audit_level_assets(archive, project_root=project_root, replay=replay)
    if error := level_asset_error(audit):
        raise LevelAssetError(error)
    return audit
