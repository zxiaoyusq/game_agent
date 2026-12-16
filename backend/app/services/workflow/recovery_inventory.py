"""从冻结的 Defold 工程提取逐项验收依据，工作区新增的重构代码不参与识别。"""

import hashlib
import json
import math
import os
import re
import stat
from pathlib import Path

# 引擎、平台和第三方库的示例或内部实现不作为游戏自己的交互。
_LIBRARIES = {"builtins", "ludobits", "monarch", "sentinel", "sharelog", "ads_wrapper",
              "liveupdate_reszip", "debug_menu", "analytics", "platforms", "poki"}
_ANIMATION = re.compile(
    r"\b(?:(?:gui|go|sprite|spine)\.(?:animate|play_flipbook|play_anim|play_spine_anim)"
    r"|(?:ui_)?(?:animate|tween)\.\w+|\w+\.(?:tween|play_animation|animate))\s*\("
    r"|\bmsg\.post\([^\n]*\bplay_animation\b", re.I)
_EFFECT = re.compile(
    r"\b(?:particlefx\.play|gui\.play_particlefx|\w+\.(?:shake|camera_shake|play_fx))\s*\("
    r"|\bmessage_id\s*==[^\n]*camera_shake"
    r"|\b(?:msg\.post|factory\.create)\([^\n]*(?:camera_shake|fx_factory|particle|play_fx)", re.I)
_GUIDE = re.compile(r"(?:^|[/_.-])(?:tutor(?:ial)?s?|how_?to_?play|hints?|onboarding|guide)(?:[/_.-]|$)", re.I)
_GUIDE_SOURCE = re.compile(
    r"\b\w*(?:tutor|how_?to_?play)\w*\s*\(|\b(?:[vl]_hint\.|\w*path_tutor\w*(?!\w)(?!\s*=)|mode_how_to_play\b|"
    r"(?:show|hide|play|get|cancel)_hint\w*\s*\()|\bid:\s*\"\w*(?:hint|tutor|how_?to_?play)", re.I)
_STEPS = re.compile(
    r"^[ \t]*(?:local[ \t]+)?(?:\w+\.)?(TUTOR(?:IAL)?_(?!WAIT_|DELAY_|TIME_|DURATION_)\w+)"
    r"[ \t]*=[ \t]*(\d{1,10})[ \t]*(?:[,;]|\r?$)", re.I | re.M)


def _original(workspace: Path, path: Path, digest: str) -> str:
    """逐层打开目录并禁止跟随链接，校验和解析使用同一份字节，原件缺失时阻断清点。"""
    flags = os.O_RDONLY | os.O_NOFOLLOW
    try:
        directory = os.open(workspace, flags | os.O_DIRECTORY)
        try:
            for part in path.parts[:-1]:
                child = os.open(part, flags | os.O_DIRECTORY, dir_fd=directory)
                os.close(directory)
                directory = child
            with os.fdopen(os.open(path.name, flags | os.O_NONBLOCK, dir_fd=directory), "rb") as stream:
                if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                    raise ValueError(f"原件不是普通文件 {path}")
                data = stream.read()
        finally:
            os.close(directory)
    except OSError as exc:
        raise ValueError(f"原件不存在或路径不安全 {path}") from exc
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"原件摘要与冻结记录不一致 {path}")
    return data.decode("utf-8-sig", errors="replace")


def _duration(value) -> float:
    """Spine 各轨道最后一个关键帧决定片段长度，零时刻的帧可省略 time。"""
    if isinstance(value, list):
        return max((_duration(item) for item in value), default=0)
    if isinstance(value, dict):
        time = value.get("time")
        start = time if isinstance(time, (int, float)) and math.isfinite(time) else 0
        return max([start, *(_duration(item) for item in value.values())])
    return 0


def _row(kind: str, path: str, name: str, **details) -> dict:
    # 同名动作可出现在多个骨骼文件，路径和类别共同限定标识。
    digest = hashlib.sha256(f"{kind}\0{path}\0{name}".encode()).hexdigest()
    return {"id": kind[0] + digest[:12], "kind": kind, "path": path, "name": name, **details}


def inventory(workspace: Path, record: dict) -> list[dict]:
    """按源路径稳定排列，动画按片段、粒子按资源、脚本按行为类别和文件列出。"""
    rows = []
    for relative, digest in sorted(record["files"].items()):
        path = Path(relative)
        if path.is_absolute() or ".." in path.parts or "\\" in relative or str(path) != relative:
            raise ValueError("原件路径不合法")
        ext = path.suffix.lower()
        if ext not in {".spinejson", ".json", ".particlefx", ".lua", ".script", ".gui_script", ".gui"}:
            continue
        if ext in {".lua", ".script", ".gui_script", ".gui"} and _LIBRARIES.intersection(path.parts[:-1]):
            continue
        text = _original(workspace, path, digest)
        if ext == ".particlefx":
            rows.append(_row("effect", relative, path.stem))
        elif ext in {".spinejson", ".json"}:
            if ext == ".json" and ('"animations"' not in text or '"skeleton"' not in text):
                continue
            spine = json.loads(text)
            if not isinstance(spine, dict) or not isinstance(spine.get("animations", {}), dict):
                if ext == ".spinejson":
                    raise ValueError(f"骨骼动画配置格式异常 {relative}")
                continue
            if ext == ".json" and "skeleton" not in spine:
                continue
            for name, tracks in sorted(spine.get("animations", {}).items()):
                rows.append(_row("animation", relative, name, duration=_duration(tracks)))
        else:
            # 保留行号，剔除 Lua 注释里的示例。教学界面可通过文件名或实际节点、调用定位。
            source = re.sub(r"--\[\[.*?\]\]", lambda m: "\n" * m[0].count("\n"), text, flags=re.S)
            source = re.sub(r"--[^\n]*", "", source)
            # 直接读取编号常量，保留零号、跳号及未进入批量列表的步骤。配置以外的场景仍独立清点。
            steps = list(_STEPS.finditer(source))
            for step in steps:
                rows.append(_row("tutorial", relative, step[1], step=int(step[2]),
                                 line=source.count("\n", 0, step.start()) + 1))
            for kind, pattern in (("tutorial", _GUIDE_SOURCE), ("animation", _ANIMATION), ("effect", _EFFECT)):
                if kind == "tutorial" and steps:
                    continue
                match = pattern.search(source)
                if not match and not (kind == "tutorial" and _GUIDE.search(relative)):
                    continue
                line = source.count("\n", 0, match.start()) + 1 if match else 1
                rows.append(_row(kind, relative, path.stem, line=line))
    return rows
