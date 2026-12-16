"""恢复工程的原始动效清单、场景映射与浏览器取证。所有编号仅在本次冻结原件内有效。"""

import hashlib
import json
import re
from collections import Counter
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile

from PIL import Image

from app.services.workflow import import_runtime, recovery_scope
from app.services.workflow.recovery_inventory import inventory
from app.services.workflow.validation import attempt_validations, written_file_evidence

INDEX = "workflow/original-motion.json"
PLAN = "tests/motion-plan.json"
REVIEW = "workflow/motion-review.json"


def _bytes(root: Path, name: str, limit: int = 2_000_000) -> bytes:
    path = import_runtime.plain_path(root, name)
    if not path.is_file() or path.stat().st_size > limit:
        raise ValueError(f"文件缺失或过大 {name}")
    return path.read_bytes()


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _index(rows: list) -> bytes:
    return json.dumps([{"number": n, **row} for n, row in enumerate(rows, 1)],
                      ensure_ascii=False, indent=2).encode()


def inspect_original(workspace: Path, record: dict, emit, *, offset: int = 0, limit: int | None = None) -> str:
    """清单由平台生成，向模型返回紧凑索引，完整来源和时长保留在文件中。"""
    rows = inventory(workspace, record)
    data = _index(rows)
    path = import_runtime.plain_path(workspace, INDEX)
    path.parent.mkdir(exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete_on_close=False) as temporary:
        temporary.write(data)
        temporary.close()
        Path(temporary.name).replace(path)
    counts = dict(Counter(r["kind"] for r in rows))
    emit("original_motion_inspected", "已核验冻结原件并生成动画、特效和教学清单",
         {"sha256": _sha(data), "counts": counts, "total": len(rows)})
    lines = [f"{INDEX} 共 {len(rows)} 项，{counts}。A 动画，E 特效，T 教学。数字为项目编号。"]
    if limit is not None:
        lines.append("完整编号见清单，可按 offset 和 limit 分页。")
    for n, row in enumerate(rows[offset:None if limit is None else offset + limit], offset + 1):
        name = row["path"].removeprefix("defold/")
        detail = f":{row['line']}" if "line" in row else ""
        if "duration" in row or "step" in row:
            detail += " " + row["name"]
        lines.append(f"{n}{row['kind'][0].upper()} {name}{detail}")
    return "\n".join(lines)


def _numbers(text: str, total: int) -> list[int]:
    """接受紧凑的编号范围，在展开前限制边界，重复编号由上层统一报告。"""
    result = []
    if not isinstance(text, str) or len(text) > 256:
        raise ValueError("items 应为编号字符串，如 1,3-5")
    for part in text.split(","):
        match = re.fullmatch(r"(\d+)(?:-(\d+))?", part.strip())
        if not match:
            raise ValueError(f"编号格式错误 {part}")
        first = int(match[1])
        last = int(match[2] or first)
        if not 1 <= first <= last <= total:
            raise ValueError(f"清单编号越界 {part}")
        result.extend(range(first, last + 1))
    return result


def _fields(entry: dict, fields: tuple, key: str) -> None:
    if not isinstance(entry, dict) or any(not isinstance(entry.get(f), str) or not entry[f].strip() for f in fields):
        raise ValueError(f"{key} 请填写非空字符串字段 {','.join(fields)}")


def read_plan(workspace: Path, rows: list, *, implemented: bool) -> tuple[dict, dict]:
    """每条原版线索只归入一个主场景。允许同一触发链的脚本和资源共用取证，独立教学步骤分别检查。"""
    raw = _bytes(workspace, PLAN)
    groups = json.loads(raw)
    if not isinstance(groups, dict) or not groups:
        raise ValueError(f"{PLAN} 必须是按场景 key 索引的对象")
    seen = Counter()
    active = []
    excluded = []
    for key, group in groups.items():
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,48}", key):
            raise ValueError(f"场景 key 只允许字母、数字、下划线或短横线，长度 1–48，收到 {key}")
        _fields(group, ("items", "trigger", "expected"), key)
        ids = _numbers(group["items"], len(rows))
        if len(ids) > 12 or sum("step" in rows[n-1] for n in ids) > 1:
            raise ValueError(f"{key} 请按独立触发场景拆分，每组最多12项、一个编号教学步骤")
        seen.update(ids)
        if "outside" in group:
            _fields(group, ("reason",), key)
            if group["outside"] not in {"host", "unused"}:
                raise ValueError(f"{key} 仅可单列确属宿主专用或原版未启用的内容")
            excluded.append(key)
            continue
        _fields(group, ("file",), key)
        name = group["file"]
        path = import_runtime.plain_path(workspace, name)
        if (not name.strip("/") or name.startswith("/") or Path(name).parts[0] in
                {"scripts", "tests", "workflow", "evidence", ".game-agent"} or (implemented and not path.is_file())):
            raise ValueError(f"{key} 请填写真实游戏实现文件相对路径 {name}")
        active.append(key)
    missing = sorted(set(range(1, len(rows)+1)) - seen.keys())
    repeated = sorted(i for i, times in seen.items() if times != 1)
    if missing or repeated or not active:
        raise ValueError(f"场景映射未覆盖全部原件，缺少 {missing}，重复 {repeated}，可执行场景 {len(active)}")
    return groups, {"plan_sha256": _sha(raw), "index_sha256": _sha(_index(rows)),
                    "keys": active, "outside": excluded, "total": len(rows)}


def select_scenes(groups: dict, plan: dict, rows: list, samples: list | str | None) -> dict:
    """保留全部来源映射，抽查只收窄最终实测范围。未选择的场景不会计入通过。"""
    if not samples:
        return plan
    if samples == "auto":
        # 保留开发标记的重点。旧计划可能只含触发点，不应把入口脚本当作所有类别的代表。
        chosen = [key for key in plan["keys"] if groups[key].get("priority") is True]
        kinds, direct = {}, {}
        for key in plan["keys"]:
            items = [rows[n-1] for n in _numbers(groups[key]["items"], len(rows))]
            kinds[key] = {row["kind"] for row in items}
            direct[key] = {row["kind"] for row in items if "step" in row or row.get("duration", 0) > 0
                           or row["path"].endswith(".particlefx")}
        covered = {kind for key in chosen for kind in kinds[key]}
        for kind in ("tutorial", "effect", "animation"):
            if kind in covered:
                continue
            # 有编号的教学、真实粒子、带时长的动画优先。条件相同时优先不同的触发点。
            candidates = [key for key in plan["keys"] if kind in kinds[key]]
            if candidates:
                key = max(candidates, key=lambda k: (kind in direct[k], k not in chosen))
                if key not in chosen:
                    chosen.append(key)
        samples = chosen
    if (not isinstance(samples, list) or not samples or len(set(samples)) != len(samples)
            or not set(samples) <= set(plan["keys"])):
        raise ValueError("抽查场景必须是计划里不重复、可执行的场景")
    return {**plan, "keys": [key for key in plan["keys"] if key in samples],
            "unsampled": [key for key in plan["keys"] if key not in samples]}


def scoped_plan(workspace: Path, run: dict, groups: dict, plan: dict, rows: list, *,
                focus: list[str] | None = None, implemented: bool = True) -> dict:
    """保留完整映射。只对最终实测取样，指定范围及未结缺陷优先于自动抽样。"""
    samples = run.get("motion_samples")
    if not recovery_scope.enabled(run):
        return select_scenes(groups, plan, rows, samples)
    for key in plan["keys"]:
        recovery_scope.validate_links(groups[key], key, workspace, implemented)
    scope = recovery_scope.scope_for(workspace, run, groups, focus=focus)
    required = list(dict.fromkeys([*run.get("defects", []), *scope["focus"]]))
    if not samples:
        selected = plan
    elif isinstance(samples, list) and not run.get("inherited_samples"):
        selected = select_scenes(groups, plan, rows, list(dict.fromkeys([*samples, *required])))
    elif scope["tests_only"]:
        # 单测的功能标签用于定位用例。历史抽查不能变成新的必验项，未修复缺陷始终保留。
        defects = run.get("defects", [])
        selected = (select_scenes(groups, plan, rows, defects) if defects
                    else {**plan, "keys": [], "unsampled": plan["keys"]})
    else:
        # 选出每一类的代表动作，避免多个 priority 标记无意间导致全量抓帧。
        representatives = select_scenes({k: {**v, "priority": False} for k, v in groups.items()},
                                       plan, rows, "auto")["keys"]
        priority = [k for k in plan["keys"] if groups[k].get("priority") is True]
        extra = [*representatives, *priority, *plan["keys"]] if scope["initial"] or scope["risk"] or not required else []
        cap = 5 if scope["initial"] else 3
        keys = list(dict.fromkeys([*required, *extra]))[:max(cap, len(set(run.get("defects", []))))]
        selected = select_scenes(groups, plan, rows, keys)
    return {**selected, "scope": scope}


def frame_receipt(workspace: Path, directory: str, keys: list[str]) -> dict:
    """平台截图必须有真实像素变化，禁止相同帧序列在多个场景间充数。后续交接再核对整套字节。"""
    report = _bytes(workspace, directory + "/report.json")
    frames = json.loads(report)
    if not isinstance(frames, dict) or frames.keys() != set(keys):
        raise ValueError("动效报告与待验场景不一致")
    files = {"report.json": _sha(report)}
    seen = {}
    for key in keys:
        shots = frames[key]
        if not isinstance(shots, list) or not 2 <= len(shots) <= 8:
            raise ValueError(f"{key} 必须有2–8张阶段截图")
        pixels = set()
        for n, shot in enumerate(shots, 1):
            name = f"{key}-{n}.png"
            _fields(shot, ("file", "observed"), key)
            if shot["file"] != name:
                raise ValueError(f"{key} 截图与场景不符")
            raw = _bytes(workspace, directory + "/" + name, 5_000_000)
            with Image.open(BytesIO(raw), formats=["PNG"]) as image:
                if image.width * image.height > 4_000_000:
                    raise ValueError(f"{key} 截图分辨率超限")
                pixels.add(_sha(image.convert("RGB").tobytes()))
            files[name] = _sha(raw)
        if len(pixels) < 2:
            raise ValueError(f"{key} 没有不同的可见阶段，检查触发条件及截图时机")
        identity = frozenset(pixels)
        if identity in seen:
            raise ValueError(f"{key} 与 {seen[identity]} 共用相同画面，请分别实测")
        seen[identity] = key
    return files


def review(workspace: Path, plan: dict, run: dict | None = None, *, unsampled: tuple | list = ()) -> None:
    """测试须单独作出逐场景裁定，不能仅凭脚本退出码或总报告通过。"""
    raw = _bytes(workspace, REVIEW)
    if run and written_file_evidence(run).get(REVIEW) != _sha(raw):
        raise ValueError(f"请在本次测试实际写入 {REVIEW}")
    plan = {key: value for key, value in plan.items() if key not in unsampled}
    result = json.loads(raw)
    if not isinstance(result, dict) or result.keys() != plan.keys():
        actual = set(result) if isinstance(result, dict) else set()
        raise ValueError(f"{REVIEW} 场景不一致，缺少 {sorted(plan.keys()-actual)}，多出 {sorted(actual-plan.keys())}")
    for key, group in plan.items():
        _fields(result[key], ("status", "comparison"), key)
        status = "excluded" if "outside" in group else "pass"
        if result[key]["status"] != status:
            raise ValueError(f"{key} 需要 {status} 的对照依据，有缺陷请在测试报告退回开发")


def verify(workspace: Path, record: dict, run: dict) -> None:
    """清单、场景、源码、构建与操作回执全部来自同版。旧任务按其冻结的验收规则处理。"""
    if not run.get("motion_required"):
        return
    rows = inventory(workspace, record)
    expected = _index(rows)
    if _bytes(workspace, INDEX, 16_000_000) != expected or not any(
            event["type"] == "original_motion_inspected" and event["data"].get("sha256") == _sha(expected)
            for event in run["events"]):
        raise ValueError("请先调用 inspect_original_motion 核对冻结原件")
    if not rows:
        raise ValueError("未能识别原版动画、特效或教学，请先核对恢复包，不能按空清单通过")
    if run["stage"] in {"prototype", "art"}:
        return
    groups, plan = read_plan(workspace, rows, implemented=True)
    plan = scoped_plan(workspace, run, groups, plan, rows)
    if recovery_scope.enabled(run):
        planned = recovery_scope.last_event(run, "original_motion_planned")
        if planned.get("plan_sha256") != plan["plan_sha256"]:
            raise ValueError("请先用 check_motion_plan 核对最终映射")
        # 开发验证完整的实现去向，最终画面对照仅由独立验收执行。
        if run["stage"] == "code":
            return
        if not plan["keys"]:
            review(workspace, groups, run, unsampled=plan["unsampled"])
            return
    check = attempt_validations(run).get("import:check", {})
    last = next((e["data"] for e in reversed(run["events"]) if e["type"] == "original_motion_probed"), {})
    if (not check.get("build_sha256") or check.get("exit_code") != 0 or last.get("exit_code") != 0
            or last.get("attempt") != run.get("attempt", 1) or last.get("build_sha256") != check["build_sha256"]
            or not last.get("source") or last.get("source") != check.get("source_after")
            or last.get("plan") != plan or not last.get("files")):
        raise ValueError("请为本次最终构建执行 probe_original_motion 并核对全部对照帧")
    for name, digest in last["files"].items():
        if _sha(_bytes(workspace, last["directory"] + "/" + name, 5_000_000)) != digest:
            raise ValueError(f"动效取证后文件发生变化 {name}")
    if run["stage"] == "test":
        review(workspace, groups, run, unsampled=plan.get("unsampled", ()))
