"""冻结运行所用技能文本，并通过独立只读入口校验和读取。

快照放在工作流输入目录，不混入游戏工作区，也不会执行 Skill 内的脚本。
入口固定到本次选择；同包支持文本一并保存，供后续按需读取。
"""

import hashlib
import json
import os
import shutil
import tempfile
from collections.abc import Collection
from pathlib import Path

import yaml

from app.services.workflow import skill_catalog
from app.services.skill_library import SKILL_DESCRIPTIONS, is_ignored_skill_path

MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_TOTAL_BYTES = 16 * 1024 * 1024
# 公司客户端用于从外部调用工厂，内部任务不再向自己派工。只过滤新任务，历史快照保持原样。
EXTERNAL_CLIENT = Path("game-reverse-engineering/modules/game-factory-mcp")
# 工厂使用现有网页确认和宿主适配，避免同包读取带入其他工作台、逐屏审核及配套脚本。
EXTERNAL_RESOURCES = {
    "game-reverse-engineering/modules/h5-canvas-reskin/" + relative
    for relative in (
        "assets/workbench.html", "assets/visual-comparison.css", "assets/visual-comparison.js",
        "references/html-workbench.md", "references/aha-checklist-v1.4.md", "references/aha-stages.md",
        "references/visual-comparison.md", "scripts/render_workbench.py", "scripts/aha_delivery.py",
        "scripts/aha_checklist.py", "scripts/aha_sdk_template.py", "scripts/visual_comparison.py",
        "scripts/tests/test_aha_checklist.py", "scripts/tests/test_aha_interstitial.py",
        "scripts/tests/test_aha_sdk_template.py", "scripts/tests/test_visual_comparison.py",
        "scripts/tests/test_aha_delivery.py", "scripts/tests/test_workbench.py",
        "scripts/tests/browser_smoke.py", "scripts/tests/test_feature_iteration.py",
    )
} | {
    "game-reverse-engineering/modules/hosted-minigame-harvest/scripts/aha_host_adapter.mjs",
    "game-reverse-engineering/modules/hosted-minigame-harvest/scripts/test_aha_host_adapter.mjs",
}
NON_TEXT_SUFFIXES = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".bmp", ".svg", ".ico", ".tga",
    ".zip", ".gz", ".bz2", ".xz", ".7z", ".rar", ".pdf", ".woff", ".woff2", ".ttf",
    ".mp3", ".wav", ".ogg", ".mp4", ".mov", ".glb", ".fbx", ".skel", ".exe", ".dll",
}


def list_skills(knowledge_dir: Path, *, paths: Collection[str] | None = None) -> list[dict]:
    """动态发现知识库中的 Skill 元数据；新增包通过既有导入入口归档。"""
    from app.services.workflow.skill_guides import GUIDES, entry_preview

    result = []
    base = knowledge_dir / "skill" / "docs"
    candidates = (base / _relative_path(path) for path in paths) if paths is not None else base.rglob("SKILL.md")
    for path in sorted(candidates):
        relative = path.relative_to(base)
        if not path.is_file() or relative.is_relative_to(EXTERNAL_CLIENT) or is_ignored_skill_path(relative) or any(
                parent.is_symlink() for parent in (path, *path.parents)):
            continue
        payload = _text_bytes(path)
        if payload is None or not payload[1].strip():
            continue
        raw, content = payload
        metadata = {}
        if content.startswith("---"):
            try:
                loaded = yaml.safe_load(content.split("---", 2)[1])
                metadata = loaded if isinstance(loaded, dict) else {}
            except (yaml.YAMLError, IndexError):
                pass
        display = metadata.get("metadata") if isinstance(metadata.get("metadata"), dict) else {}
        # 共用知识库中文名称；描述优先采用当前正文，避免沿用旧版本能力说明。
        known_title, known_summary = SKILL_DESCRIPTIONS.get(path.parent.name, (None, None))
        name = display.get("display_name") or known_title or metadata.get("name") or path.parent.name
        key = relative.as_posix()
        digest = hashlib.sha256(raw).hexdigest()
        description = str(metadata.get("description") or "知识库技能说明")
        guide = GUIDES.get(key)
        resources = {str(relative.parent / "references" / ref) for ref in guide.references
                     if (path.parent / "references" / ref).is_file()} if guide else set()
        entry, status = entry_preview(key, digest, content, resources)
        # 管理页仅展示估算，服务启动与目录查询不下载词表。精确回归另用本地基准脚本。
        result.append({"path": key, "name": str(name), "description": description,
                       "version": str(display.get("version") or metadata.get("version") or ""),
                       "sha256": digest, "full_tokens": max(1, round(len(raw) / 3.5)),
                       "entry_tokens": max(1, round(len(entry.encode()) / 3.5)), "guide_status": status,
                       **skill_catalog.tags(key, {**metadata, **display}, known_summary or description)})
    return result


def _relative_path(value: str) -> Path:
    """拒绝绝对路径、隐式归一化和隐藏文件，路径统一使用正斜杠。"""
    if (not isinstance(value, str) or not value or "\\" in value
            or any(ord(char) < 32 for char in value)
            or any(not part or part.startswith(".") or ":" in part for part in value.split("/"))):
        raise ValueError("技能路径必须是公开的普通相对路径")
    path = Path(value)
    if path.is_absolute():
        raise ValueError("技能路径不能是绝对路径")
    return path


def _no_links(path: Path) -> Path:
    """校验目标及全部祖先，先检查原始路径再解析，防止根目录本身绕过检查。"""
    path = path.absolute()
    if any(item.is_symlink() for item in (path, *path.parents)):
        raise ValueError("技能输入及其父目录不能使用符号链接")
    return path


def _child(base: Path, relative: str) -> Path:
    """所有源文件和快照文件均保持在各自显式根目录内。"""
    path = _no_links(base / _relative_path(relative))
    if not path.resolve().is_relative_to(base.resolve()):
        raise ValueError("技能路径超出输入目录")
    return path


def _text_bytes(path: Path, *, required: bool = False) -> tuple[bytes, str] | None:
    """普通配套资料跳过二进制和大文件；必读入口有问题时拒绝整个运行输入。"""
    if not path.is_file():
        if required:
            raise ValueError("选中的 Skill 入口已不存在")
        return None
    if path.stat().st_size > MAX_FILE_BYTES:
        if required:
            raise ValueError("选中的 Skill 入口超过 2 MB")
        return None
    if not required and path.suffix.lower() in NON_TEXT_SUFFIXES:
        return None
    content = path.read_bytes()
    try:
        if len(content) > MAX_FILE_BYTES or b"\x00" in content:
            raise ValueError("文件不是可冻结的小型文本")
        text = content.decode("utf-8")
    except ValueError as error:
        if required:
            raise ValueError("选中的 Skill 入口必须是 2 MB 以内的 UTF-8 文本") from error
        return None
    if required and not text.strip():
        raise ValueError("选中的 Skill 入口正文为空")
    return content, text


def _freeze_guides(snapshots: list[dict], contents: dict[str, tuple[bytes, str]], resources: set[str],
                   destination: Path, full_paths: Collection[str], total: int, *, outlines: bool) -> None:
    """为已核对的内置版本另存简短入口。保留原文、原路径与原哈希，避免以后更新指引改变旧任务。"""
    from app.services.workflow.skill_guides import build_guide, entry_preview

    for item in snapshots:
        path = item["path"]
        if path in full_paths:
            continue
        if outlines:
            guide, _ = entry_preview(path, item["sha256"], contents[path][1], resources)
        else:
            guide = build_guide(path, item["sha256"], contents[path][1], resources)
        if guide is None:
            continue
        data = guide.encode("utf-8")
        # 临近配额时沿用完整入口，不因额外的导航卡片导致原本能创建的任务失败。
        if total + len(data) > MAX_TOTAL_BYTES or len(data) >= item["size"]:
            continue
        total += len(data)
        target = _child(destination / ".entries", path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        item.update(source_sha256=item["sha256"], sha256=hashlib.sha256(data).hexdigest(),
                    size=len(data), total_chars=len(guide))


def freeze_skill_inputs(selected_paths: list[str], available_skills: list[dict],
                        knowledge_dir: Path, destination: Path, *, progressive: bool = False,
                        full_paths: Collection[str] = (), discover: bool = False, outlines: bool = False) -> dict:
    """按包去重冻结文本，核对发现时的哈希。渐进加载仅精简自动选中的入口，full_paths 保留全文。"""
    source_root = _no_links(knowledge_dir / "skill" / "docs")
    destination = _no_links(destination)
    if destination.exists():
        raise ValueError("技能输入快照目录已存在，不能覆盖历史运行")
    if destination.resolve().is_relative_to(source_root.resolve()) or source_root.resolve().is_relative_to(destination.resolve()):
        raise ValueError("技能输入快照目录不能与知识库来源重叠")
    selected = list(dict.fromkeys(selected_paths))
    available = {item["path"]: item for item in available_skills}
    contents = {}
    snapshots = []
    for relative in selected:
        path = _relative_path(relative)
        if (len(path.parts) < 2 or path.name != "SKILL.md" or relative not in available
                or is_ignored_skill_path(path) or path.is_relative_to(EXTERNAL_CLIENT)):
            raise ValueError("选中的 Skill 不在当前技能目录中")
        source = _child(source_root, relative)
        content, text = _text_bytes(source, required=True)
        digest = hashlib.sha256(content).hexdigest()
        metadata = available[relative]
        if digest != metadata.get("sha256"):
            raise ValueError("Skill 来源在选择后已变化，请重新检查技能选择")
        contents[relative] = (content, text)
        snapshots.append({"path": relative, "name": str(metadata.get("name") or path.parent.name),
                          "description": str(metadata.get("description") or ""),
                          "version": str(metadata.get("version") or ""), "sha256": digest,
                          "size": len(content), "total_chars": len(text)})

    # 先保存入口字节；遍历包时复用缓存，不因同包多个子技能重复读取入口。
    total = sum(len(content) for content, _ in contents.values())
    if total > MAX_TOTAL_BYTES:
        raise ValueError("本次技能文本超过 16 MB，请减少选中的技能包")
    resources = []
    created = False
    try:
        destination.mkdir(parents=True)
        created = True
        packages = sorted({Path(relative).parts[0] for relative in selected})
        for package in packages:
            package_root = _child(source_root, package)
            if not package_root.is_dir():
                raise ValueError("选中 Skill 的来源包已不存在")
            for directory, directories, files in os.walk(package_root, followlinks=False):
                # 同包其他入口也会带入支持资料，在进入客户端目录之前排除整棵子树。
                directories[:] = sorted(name for name in directories if not is_ignored_skill_path(Path(name))
                                        and Path(directory) / name != source_root / EXTERNAL_CLIENT
                                        and not (Path(directory) / name).is_symlink())
                for filename in sorted(files):
                    source = Path(directory) / filename
                    if is_ignored_skill_path(Path(filename)) or source.is_symlink():
                        continue
                    relative = source.relative_to(source_root).as_posix()
                    if relative in EXTERNAL_RESOURCES:
                        continue
                    source = _child(source_root, relative)
                    data = contents.get(relative)
                    if data is None:
                        data = _text_bytes(source)
                        if data is None:
                            continue
                        total += len(data[0])
                        if total > MAX_TOTAL_BYTES:
                            raise ValueError("本次技能文本超过 16 MB，请减少选中的技能包")
                    content, text = data
                    target = _child(destination, relative)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(content)
                    resources.append({"path": relative, "sha256": hashlib.sha256(content).hexdigest(),
                                      "size": len(content), "total_chars": len(text)})
        # 来源入口在目录遍历期间被删掉，也不能交付缺少必读输入的半份快照。
        resource_paths = {item["path"] for item in resources}
        if set(selected) - resource_paths:
            raise ValueError("技能来源在冻结期间发生变化，请重新检查技能选择")
        if progressive:
            _freeze_guides(snapshots, contents, resource_paths, destination, full_paths, total,
                           outlines=outlines or discover)
        frozen = {"skill_snapshot": snapshots, "skill_resources": resources}
        if discover:
            # 导航只存名称、版本、分类与指纹，不复制所有技能包或把详情写入任务响应。
            cards = [{key: item.get(key) for key in ("path", "name", "version", "summary", "categories",
                                                       "engines", "sha256") if key in item}
                     for item in available_skills if item["path"] not in selected]
            data = json.dumps(cards, ensure_ascii=False, separators=(",", ":")).encode()
            (destination / ".index.json").write_bytes(data)
            frozen["skill_index"] = {"sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}
        return frozen
    except Exception:
        if created:
            shutil.rmtree(destination)
        raise


def _verified_text(target: Path, metadata: dict) -> str:
    """读取入口、正文或参考章节时均校验对应快照，不从当前知识库补缺。"""
    if not target.is_file():
        raise ValueError("运行技能快照文件缺失")
    if target.stat().st_size != metadata["size"]:
        raise ValueError("运行技能快照哈希不匹配")
    raw = target.read_bytes()
    if len(raw) != metadata["size"] or hashlib.sha256(raw).hexdigest() != metadata["sha256"]:
        raise ValueError("运行技能快照哈希不匹配")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("运行技能快照不是 UTF-8 文本") from error


def optional_skills(run: dict, input_dir: Path) -> list[dict]:
    """从冻结目录查询可选项。排除项不参与推荐、查找或读取。"""
    if not run.get("skill_index"):
        return []
    raw = _verified_text(_no_links(input_dir / ".index.json"), run["skill_index"])
    excluded = set(run["skill_selection"]["excluded_paths"])
    return [item for item in json.loads(raw) if item["path"] not in excluded]


def _optional_package(run: dict, relative: str, input_dir: Path, knowledge_dir: Path) -> tuple[dict, Path]:
    """第一次读取时按包冻结，不改动必读快照。并行调用只有最先原子落盘的完整版本生效。"""
    package = _relative_path(relative).parts[0]
    candidates = [item for item in optional_skills(run, input_dir) if _relative_path(item["path"]).parts[0] == package]
    if not candidates:
        raise ValueError("资料不在本次运行可用的技能中")
    directory = _child(input_dir / ".optional", package)
    if not directory.exists():
        directory.parent.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=directory.parent) as temporary:
            current = Path(temporary) / "package"
            # 可查范围按提交时的目录锁定，只有实际阅读时才固定这批入口及配套资料的版本。
            allowed = [item["path"] for item in candidates]
            latest = list_skills(knowledge_dir, paths=allowed)
            frozen = freeze_skill_inputs([item["path"] for item in latest], latest, knowledge_dir, current,
                                         progressive=True, outlines=True)
            (current / ".snapshot.json").write_text(json.dumps(frozen, ensure_ascii=False), encoding="utf-8")
            try:
                current.rename(directory)
            except OSError:
                if not directory.is_dir():
                    raise
    manifest = _no_links(directory / ".snapshot.json")
    snapshot = json.loads(manifest.read_text(encoding="utf-8"))
    return snapshot, directory


def read_frozen_skill(run: dict, path: str, input_dir: Path, *, entry: bool = False,
                      offset: int = 0, limit: int = 24000, knowledge_dir: Path | None = None) -> tuple[str, dict]:
    """只读取本次归档文本，校验哈希后返回真实范围；禁止借配套入口绕过选择。"""
    relative = _relative_path(path).as_posix()
    input_dir = _no_links(input_dir)
    if not input_dir.is_dir():
        raise ValueError("运行技能快照目录缺失")
    if run.get("skill_index"):
        # 同一个包可能含多个子技能。取离资料最近的入口，避免从父技能绕过排除项。
        excluded = set(run["skill_selection"]["excluded_paths"])
        required = {item["path"] for item in run.get("skill_snapshot", [])}
        candidates = {item["path"] for item in optional_skills(run, input_dir)}
        known = required | excluded | candidates
        owner = next((str(parent / "SKILL.md") for parent in [Path(relative), *Path(relative).parents]
                      if str(parent / "SKILL.md") in known), None)
        if owner in excluded:
            raise ValueError("该 Skill 已被本次任务排除")
        if owner in candidates and knowledge_dir is not None:
            run, input_dir = _optional_package(run, relative, input_dir, knowledge_dir)
    target = _child(input_dir, relative)
    entries = {item["path"]: item for item in run.get("skill_snapshot", [])}
    resources = {item["path"]: item for item in run.get("skill_resources", [])}
    if (entry or Path(relative).name == "SKILL.md") and relative not in entries:
        raise ValueError("该 Skill 入口未被本次运行选中")
    if entry:
        metadata = entries[relative]
    else:
        metadata = resources.get(relative)
    if metadata is None:
        prefix = relative + "/"
        names = set()
        for candidate in resources:
            if candidate.endswith("/SKILL.md") and candidate not in entries:
                continue
            if candidate.startswith(prefix):
                remainder = candidate[len(prefix):]
                name = remainder.split("/", 1)[0]
                names.add(prefix + name + ("/" if "/" in remainder else ""))
        if not names:
            raise ValueError("资料不在本次运行冻结的技能文本中")
        content = "文本快照目录（图片、压缩包与大型资料未纳入）：\n" + "\n".join(sorted(names))
        return content, {"path": relative, "kind": "directory", "frozen": True,
                         "sha256": hashlib.sha256(content.encode()).hexdigest(),
                         "offset": 0, "end": len(content), "total_chars": len(content)}
    if entry and "source_sha256" in metadata:
        # 验收时也会复读入口。短文和它所依据的原件都必须仍与冻结版本相符。
        original = resources.get(relative)
        if original is None or original["sha256"] != metadata["source_sha256"]:
            raise ValueError("运行技能入口与原文哈希不匹配")
        _verified_text(target, original)
        target = _child(input_dir / ".entries", relative)
    content = _verified_text(target, metadata)
    start = 0 if entry else min(max(0, offset), len(content))
    end = len(content) if entry else min(start + min(max(limit, 1), 60000), len(content))
    evidence = {"path": relative, "sha256": metadata["sha256"], "frozen": True,
                "offset": start, "end": end, "total_chars": len(content)}
    if relative in entries:
        evidence["version"] = entries[relative].get("version", "")
    return content[start:end], evidence
