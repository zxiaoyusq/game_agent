#!/usr/bin/env python3
"""Versioned HTML intake/review for reskin projects. Standard library only."""
import argparse
import base64
import copy
import hashlib
import importlib.util
import json
import mimetypes
import os
import re
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

PHASES = ["intake", "direction", "concept", "plan", "representative",
          "production", "integration", "qa", "delivery"]
STATUSES = {"PENDING", "PASS", "FAIL", "BLOCKED", "NEEDS_CONTEXT"}
MODULE = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("aha_delivery", MODULE / "scripts/aha_delivery.py")
delivery = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(delivery)
_spec_check = importlib.util.spec_from_file_location("aha_checklist", MODULE / "scripts/aha_checklist.py")
checklist = importlib.util.module_from_spec(_spec_check)
_spec_check.loader.exec_module(checklist)
SKILL_ROOT = MODULE.parents[1]
FEATURE_SOURCE = MODULE.parent / "hosted-minigame-harvest/references/aha-feature-catalog.json"
ITERATION_MODES = {"", "art_only", "functional", "combined"}
ITERATION_STAGES = {"selection", "plan", "approved", "implementation", "qa", "delivery"}
SELECTION_FIELDS = ("mode", "game_type", "goals", "selected", "parameters", "constraints", "platform_facts")


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def atomic_write(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf8", newline="\n") as f:
            f.write(text)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def load_catalog(root=None):
    if root is None:
        root = Path(__file__).resolve().parents[4] / "azure-image2-generation"
    root = Path(root).resolve()
    ref = root / "modules/casual-game-art-style/references"
    styles_file = ref / "style-masters.md"
    palette_file = ref / "regional-palettes.json"
    result = {"styles": [], "palettes": [], "warnings": [], "sources": {"root": str(root)}}
    if styles_file.is_file():
        text = styles_file.read_text(encoding="utf-8-sig")
        result["sources"]["styles_sha256"] = sha256(styles_file)
        result["sources"]["styles"] = str(styles_file)
        for item in re.finditer(r"^\|\[(T\d+)\]\([^)]*\)\|([^|]+)\|([^|]+)\|", text, re.M):
            sid, name, use = item.groups()
            section = re.search(r"^## " + sid + r"[^\n]*\n(.*?)(?=^## |\Z)", text, re.M | re.S)
            evidence = re.search(r"\[(S\d+)\]", section.group(1)) if section else None
            image = root / "modules/casual-game-art-style/assets/style-study/evidence" / (evidence.group(1) + ".png") if evidence else None
            result["styles"].append({"id": sid, "name": name.strip(), "use": use.strip(),
                                     "evidence_image": str(image) if image and image.is_file() else "",
                                     "evidence_kind": "archived_store_crop"})
        if not result["styles"]:
            result["warnings"].append("风格目录格式未识别，请读取源文件；不要编造模板编号。")
    else:
        result["warnings"].append("未找到 GPT 生图风格目录；请定位该技能或选择自定义方向。")
    if palette_file.is_file():
        try:
            palettes = read_json(palette_file)
            schemes = palettes.get("schemes", []) if isinstance(palettes, dict) else None
            if not isinstance(schemes, list) or not all(isinstance(p, dict) and p.get("id") and p.get("name") for p in schemes):
                raise ValueError("Invalid palette structure")
            result["palettes"] = schemes
            result["sources"]["palettes_sha256"] = sha256(palette_file)
            result["sources"]["palettes"] = str(palette_file)
        except (ValueError, OSError) as exc:
            result["warnings"].append("地区配色目录读取失败，可继续填写简报或自定义：" + str(exc))
    else:
        result["warnings"].append("未找到地区配色目录；可先填写市场与定制需求。")
    entry = root / "SKILL.md"
    if entry.is_file():
        version = re.search(r"^\s*version:\s*[\"']?([\d.]+)", entry.read_text(encoding="utf-8-sig"), re.M)
        result["sources"]["version"] = version.group(1) if version else "unknown"
    return result


def validate_feature_catalog(catalog):
    if not isinstance(catalog, dict):
        raise ValueError("Feature catalog must be an object")
    for field in ("goals", "game_types", "routes"):
        if not isinstance(catalog.get(field), dict):
            raise ValueError("Missing feature catalog field: " + field)
    for path in catalog["routes"].values():
        if not isinstance(path, str) or not path.startswith("modules/"):
            raise ValueError("Feature route must be a skill-relative module path")
        resolved = (SKILL_ROOT / path).resolve()
        if not resolved.is_relative_to(SKILL_ROOT) or not resolved.is_file():
            raise ValueError("Feature route missing or outside skill: " + path)
    seen = set()
    features = catalog.get("features")
    if not isinstance(features, list):
        raise ValueError("Feature list is missing")
    for item in features:
        if not isinstance(item, dict):
            raise ValueError("Invalid feature entry")
        fid = item.get("id", "")
        if not isinstance(fid, str) or not re.fullmatch(r"[a-z0-9-]+", fid) or fid in seen:
            raise ValueError("Invalid or duplicate feature ID: " + str(fid))
        seen.add(fid)
        for field in ("name", "group", "effort", "dependency", "summary"):
            if not isinstance(item.get(field), str) or not item[field].strip():
                raise ValueError("Feature missing " + field + ": " + fid)
        for field, allowed in (("goals", catalog["goals"]), ("game_types", set(catalog["game_types"]) | {"all"}),
                               ("routes", catalog["routes"])):
            values = item.get(field)
            if not isinstance(values, list) or not values or any(not isinstance(x, str) or x not in allowed for x in values):
                raise ValueError("Unknown feature " + field + ": " + fid)
        if not isinstance(item.get("parameters"), dict) or not all(
                isinstance(k, str) and isinstance(v, str) and v.strip() for k, v in item["parameters"].items()):
            raise ValueError("Invalid feature parameters: " + fid)
    facts = catalog.get("playtest_facts", {})
    rules = catalog.get("playtest_rules", [])
    if (not isinstance(facts, dict) or not isinstance(rules, list)
            or not all(isinstance(v, str) and v.strip() for v in facts.values())):
        raise ValueError("Invalid playtest catalog")
    signals = set()
    for rule in rules:
        if not isinstance(rule, dict) or not all(isinstance(rule.get(k), str) and rule[k].strip()
                                                for k in ("signal", "feature", "reason", "check")):
            raise ValueError("Incomplete playtest rule")
        if rule["feature"] not in seen or rule["signal"] in signals:
            raise ValueError("Unknown feature or duplicate playtest signal: " + rule["signal"])
        signals.add(rule["signal"])
        if not isinstance(rule.get("needs"), list) or any(not isinstance(k, str) or not facts.get(k)
                                                        for k in rule["needs"]):
            raise ValueError("Unknown playtest condition: " + rule["signal"])
    if "explicit_only" in catalog:
        explicit = catalog["explicit_only"]
        automatic = {rule["feature"] for rule in rules}
        groups = catalog.get("playtest_overlap", [])
        if (not isinstance(explicit, list) or any(not isinstance(k, str) for k in explicit)
                or automatic & set(explicit) or automatic | set(explicit) != seen):
            raise ValueError("Each feature must be diagnostic or explicit only")
        if not isinstance(groups, list) or any(
                not isinstance(g, list) or any(not isinstance(k, str) for k in g)
                or not set(g) <= automatic or len(set(g)) < 2 for g in groups):
            raise ValueError("Invalid activity overlap group")
        for rule in rules:
            item = next(x for x in features if x["id"] == rule["feature"])
            if (item["group"] == "回访与运营" and not {"ops", "activity"} <= set(item["routes"])
                    or "activity" in item["routes"] and "free_run" not in rule["needs"]
                    or "ads" in rule["needs"] and "free_run" not in rule["needs"]):
                raise ValueError("Missing activity routing or free play evidence: " + rule["signal"])
    return catalog


def load_feature_catalog():
    try:
        catalog = validate_feature_catalog(read_json(FEATURE_SOURCE))
        catalog["sha256"] = sha256(FEATURE_SOURCE)
        catalog["warnings"] = []
        return catalog
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return {"version": "unavailable", "sha256": "", "goals": {}, "game_types": {}, "routes": {},
                "features": [], "warnings": ["功能目录不可用，先保持原换皮流程；请定位技能源：" + str(exc)]}


def new_iteration():
    return {"mode": "", "game_type": "", "goals": [], "selected": [], "parameters": {},
            "constraints": "", "platform_facts": "", "recommendations": [], "plan": [],
            "approval": None, "progress": [], "stage": "selection"}


def ensure_iteration(state):
    if "feature_catalog" not in state:
        state["feature_catalog"] = load_feature_catalog()
    if "iteration" not in state:
        state["iteration"] = new_iteration()
    return state["iteration"]


def feature_routes(catalog, selected):
    by_id = {x["id"]: x for x in catalog["features"]}
    result = []
    for fid in selected:
        if fid not in by_id:
            raise ValueError("Unknown feature ID: " + str(fid))
        for route in by_id[fid]["routes"]:
            path = catalog["routes"][route]
            if path not in result:
                result.append(path)
    return result


def diagnose_playtest(state, observations):
    """Use the first observed obstacle. Missing evidence must not promote a later ad."""
    iteration = state.get("iteration", {})
    if iteration.get("mode") not in {"functional", "combined"} or state.get("paused"):
        raise ValueError("需要进行中的功能或混合范围，纯美术、未定范围及暂停项目跳过。")
    required = {"project_id", "revision", "signals", "facts"}
    if not isinstance(observations, dict) or not required <= observations.keys() <= required | {"existing"}:
        raise ValueError("需要 project_id、revision、signals、facts，已有功能可补 existing。")
    if (observations["project_id"] != state["project_id"] or type(observations["revision"]) is not int
            or observations["revision"] != state["revision"]):
        raise ValueError("试玩记录与当前项目或版本不符，请复核后再诊断。")
    catalog = validate_feature_catalog(read_json(FEATURE_SOURCE))
    rules = catalog["playtest_rules"]
    labels = catalog["playtest_facts"]
    signals, facts = observations["signals"], observations["facts"]
    allowed = {rule["signal"] for rule in rules}
    if not isinstance(signals, dict) or any(k not in allowed or not isinstance(v, str) or not v.strip()
                                            for k, v in signals.items()):
        raise ValueError("请核对试玩现象代码并提供对应的简短实测依据。")
    if not isinstance(facts, dict) or not facts.keys() <= labels.keys():
        raise ValueError("请核对前提条件代码。")
    verified = {k for k, v in facts.items() if isinstance(v, dict) and v.get("verified") is True
                and isinstance(v.get("evidence"), str) and v["evidence"].strip()}
    features = {f["id"]: f for f in catalog["features"]}
    existing = observations.get("existing", {})
    if not isinstance(existing, dict) or any(k not in features or not isinstance(v, str)
                                             or not v.strip() for k, v in existing.items()):
        raise ValueError("existing 需给出已有功能 ID 及对应入口和实测用途。")
    selected = iteration["selected"]
    pinned = {f["id"] for f in state["feature_catalog"]["features"]}
    known = set(existing).union(selected)
    hits = [rule for rule in rules if rule["signal"] in signals]
    result = {"recommendations": [], "missing": [], "routes": [], "deferred": [r["signal"] for r in hits[1:]],
              "review": []}
    if not hits:
        result["routes"] = feature_route_context(state)["routes"] if selected else []
        return result
    for rule in hits:
        fid = rule["feature"]
        feature = features[fid]
        needs = [labels[k] for k in rule["needs"] if k not in verified]
        if "all" not in feature["game_types"] and iteration.get("game_type") not in feature["game_types"]:
            needs.append("当前玩法类型尚未确认适用该能力，请先核实类型和公平性。")
        if fid not in pinned:
            needs.append("当前工作台快照缺少该候选功能，需先核对历史选型和目录版本。")
        peers = {key for group in catalog.get("playtest_overlap", []) if fid in group for key in group}
        reuse = [fid] if fid in known else sorted(known & peers)
        # Overlap prompts a comparison. Only project evidence can establish equivalence.
        result["review"].append({"signal": rule["signal"], "id": fid, "name": feature["name"],
                                 "observation": signals[rule["signal"]].strip(), "missing": needs,
                                 "overlap": [features[k]["name"] for k in reuse], "check": rule["check"]})
        if rule is hits[0] and reuse:
            result["routes"] = feature_routes(catalog, reuse)
    first = result["review"][0]
    fid = first["id"]
    result.update(signal=first["signal"], check=first["check"], missing=first["missing"])
    if first["overlap"] or result["missing"]:
        return result
    result["routes"] = feature_routes(catalog, [fid])
    observation = first["observation"].rstrip("。")
    reason = f"{observation}。{hits[0]['reason']}复测时确认{first['check']}"
    result["recommendations"].append({"id": fid, "reason": reason, "source": "playtest"})
    return result


def save_playtest_recommendation(state, result, path):
    iteration = state["iteration"]
    if iteration["stage"] != "selection" or iteration["plan"] or iteration["approval"] or iteration["progress"]:
        raise ValueError("已有计划、批准或进度时只读诊断，请在原记录中补验。")
    existing = iteration.get("recommendations", [])
    if not isinstance(existing, list) or any(not isinstance(r, dict) or not r.get("id") for r in existing):
        raise ValueError("请先核对已有推荐项，保留原工作台。")
    manual = [r for r in existing if r.get("source") != "playtest"]
    auto = [r for r in result["recommendations"] if not any(item["id"] == r["id"] for item in manual)]
    review = result["review"]
    if review and any(r["id"] == review[0]["id"] for r in manual):
        review = []
    if existing == manual + auto and iteration.get("playtest_review", []) == review:
        return
    previous = digest(state)
    original = state
    state = copy.deepcopy(state)
    iteration = state["iteration"]
    iteration["recommendations"] = manual + auto
    if review:
        iteration["playtest_review"] = review
    else:
        iteration.pop("playtest_review", None)
    state["history"].append({"action": "diagnose_playtest", "source_revision": state["revision"],
                             "signal": result.get("signal"), "at": now()})
    state["revision"] += 1
    state["updated_at"] = now()
    html = render(validate_state(state, path.parent), path.parent)
    if digest(validate_state(read_json(path), path.parent)) != previous:
        raise ValueError("工作台已被更新，请重新读取并核实试玩记录。")
    save_state(path, state)
    atomic_write(path.parent / "index.html", html)
    original["iteration"].clear()
    original["iteration"].update(iteration)
    original.update({k: state[k] for k in ("revision", "updated_at", "history")})


def feature_route_context(state):
    """Read updated guidance without silently replacing an approved catalog snapshot."""
    pinned = state["feature_catalog"]
    selected = state["iteration"]["selected"]
    routes = feature_routes(pinned, selected)
    current = load_feature_catalog()
    context = {"status": "current", "pinned_version": pinned.get("version", "unknown"),
               "pinned_sha256": pinned.get("sha256", ""), "current_version": current.get("version", "unknown"),
               "current_sha256": current.get("sha256", ""), "routes": routes,
               "supplemental_routes": [], "warnings": []}
    if not context["current_sha256"]:
        context["status"] = "unavailable"
        context["warnings"] = ["现行功能目录不可用；保留历史选型与路由，新增专项需重新核对。"] + current.get("warnings", [])
    elif context["current_sha256"] != context["pinned_sha256"]:
        context["status"] = "updated"
        context["warnings"].append("功能目录已更新：历史快照 " + context["pinned_version"] + " → 现行 " +
                                   context["current_version"] + "。以下补充路由只针对已选功能。原范围、批准和参数保持不变；采用新参数或新范围需重新确认。")
        available = {f["id"] for f in current["features"]}
        missing = [fid for fid in selected if fid not in available]
        if missing:
            context["warnings"].append("现行目录不含历史功能 ID：" + "、".join(missing) + "；先核对历史计划与替代路径，不自动替换。")
        additional = [route for route in feature_routes(current, [fid for fid in selected if fid in available])
                      if route not in routes]
        context["supplemental_routes"] = additional
        context["routes"] = routes + additional
    return context


def refresh_feature_catalog(state):
    """Explicitly adopt a valid current catalog only in an unplanned, compatible draft."""
    validate_state(state)
    current = load_feature_catalog()
    if not current.get("sha256"):
        raise ValueError("Current feature catalog unavailable; keep the previous snapshot")
    s = copy.deepcopy(state)
    iteration = ensure_iteration(s)
    previous = state.get("feature_catalog", {})
    if previous.get("sha256") == current["sha256"]:
        return s
    if s.get("paused") or iteration["stage"] != "selection" or iteration["plan"] or iteration["approval"] or iteration["progress"]:
        raise ValueError("Preserve the existing plan/approval/progress or paused state; refresh only after an explicitly authorized new draft")
    iteration_selection(iteration, current, allow_empty=True)
    manual = [r for r in iteration.get("recommendations", []) if r.get("source") != "playtest"]
    unknown = {r["id"] for r in manual} - {f["id"] for f in current["features"]}
    if unknown:
        raise ValueError("手工建议在新版目录中缺失，保留原工作台并核对：" + ", ".join(sorted(unknown)))
    s["feature_catalog"] = current
    iteration["recommendations"] = manual
    iteration.pop("playtest_review", None)
    s["history"].append({"action": "refresh_feature_catalog", "source_revision": state["revision"],
                         "previous_sha256": previous.get("sha256", ""), "target": current["sha256"], "at": now()})
    s["revision"] += 1
    s["updated_at"] = now()
    return validate_state(s)


def iteration_selection(values, catalog, allow_empty=False):
    defaults = new_iteration()
    result = {k: values.get(k, defaults[k]) for k in SELECTION_FIELDS}
    mode = result["mode"]
    if not isinstance(mode, str) or mode not in ITERATION_MODES or (not mode and not allow_empty):
        raise ValueError("Choose art-only, functional or combined scope")
    for key in ("constraints", "platform_facts", "game_type"):
        if not isinstance(result[key], str) or len(result[key]) > 12000:
            raise ValueError("Invalid iteration text: " + key)
    if result["game_type"] and result["game_type"] not in catalog["game_types"]:
        raise ValueError("Unknown game type")
    for key, allowed in (("goals", catalog["goals"]), ("selected", {f["id"] for f in catalog["features"]})):
        vals = result[key]
        if not isinstance(vals, list) or any(not isinstance(x, str) or x not in allowed for x in vals) or len(set(vals)) != len(vals):
            raise ValueError("Unknown or duplicate iteration " + key)
    if mode in ("", "art_only") and (result["selected"] or result["parameters"]):
        raise ValueError("Pure art/undecided scope cannot contain functional changes")
    parameters = result["parameters"]
    fields = {f["id"]: f["parameters"] for f in catalog["features"]}
    if not isinstance(parameters, dict) or any(fid not in result["selected"] for fid in parameters):
        raise ValueError("Parameters must belong to selected features")
    for fid, data in parameters.items():
        if not isinstance(data, dict) or any(k not in fields[fid] or not isinstance(v, str) or len(v) > 12000 for k, v in data.items()):
            raise ValueError("Unknown or invalid feature parameter: " + fid)
    return result


def iteration_plan_digest(state):
    i = state["iteration"]
    return digest({"brief": state.get("brief", {}), "selection": {k: i[k] for k in SELECTION_FIELDS},
                   "catalog_sha256": state["feature_catalog"].get("sha256", ""), "plan": i["plan"]})


def validate_iteration(state):
    if "iteration" not in state and "feature_catalog" not in state:
        return  # Existing visual-only state remains valid and is upgraded on explicit import.
    i = state.get("iteration")
    if not isinstance(i, dict) or i.get("stage") not in ITERATION_STAGES:
        raise ValueError("Unknown feature iteration stage")
    catalog = validate_feature_catalog(state.get("feature_catalog"))
    selection = iteration_selection(i, catalog, allow_empty=True)
    selected = set(selection["selected"])
    review = i.get("playtest_review", [])
    if not isinstance(review, list) or any(
            not isinstance(r, dict) or not all(isinstance(r.get(k), str) for k in ("id", "name", "signal", "check", "observation"))
            or any(not isinstance(r.get(k), list) or not all(isinstance(v, str) for v in r[k])
                   for k in ("missing", "overlap")) for r in review):
        raise ValueError("Invalid playtest review")
    plan = i.get("plan")
    if not isinstance(plan, list):
        raise ValueError("Feature plan must be a list")
    covered = set()
    for step in plan:
        if not isinstance(step, dict) or step.get("feature_id") not in selected:
            raise ValueError("Feature plan step does not belong to selected scope")
        require(step, "title", "deliverable", "qa")
        covered.add(step["feature_id"])
    approved_stage = i["stage"] in {"approved", "implementation", "qa", "delivery"}
    approval = i.get("approval")
    if approval is not None or approved_stage:
        if selection["mode"] not in {"functional", "combined"} or not selected or covered != selected:
            raise ValueError("Feature plan must cover every and only selected feature")
        for step in plan:
            require(step, "estimate")
            deps = step.get("dependencies")
            if not ((isinstance(deps, str) and deps.strip()) or
                    (isinstance(deps, list) and deps and all(isinstance(x, str) and x.strip() for x in deps))):
                raise ValueError("Feature plan needs explicit dependencies or a statement of none")
        if not isinstance(approval, dict) or approval.get("plan_sha256") != iteration_plan_digest(state) or not approval.get("source"):
            raise ValueError("Feature plan or selection changed; current explicit approval is required")
    progress = i.get("progress")
    if not isinstance(progress, list) or (progress and not approved_stage):
        raise ValueError("Feature progress requires an approved plan")
    seen = set()
    for p in progress:
        if not isinstance(p, dict) or p.get("feature_id") not in selected or p["feature_id"] in seen:
            raise ValueError("Invalid or duplicate feature progress")
        seen.add(p["feature_id"])
        for field in ("implementation", "qa_local", "qa_host"):
            status = p.get(field, "PENDING")
            evidence = p.get(field + "_evidence", [])
            if not isinstance(status, str) or status not in STATUSES or not isinstance(evidence, list) or (status == "PASS" and not evidence):
                raise ValueError("Feature " + field + " PASS requires evidence")
            if i["stage"] == "delivery" and (status == "PENDING" or not evidence):
                raise ValueError("Feature delivery needs explicit outcomes and evidence or blocker reasons")
    if i["stage"] == "delivery" and seen != selected:
        raise ValueError("Feature delivery needs a progress row for every selected feature")
    return i


def invalidate_iteration_plan(i):
    i.update({"plan": [], "approval": None, "progress": [], "stage": "selection"})


def new_state(name, catalog):
    return {"schema_version": 1, "project_id": uuid.uuid4().hex, "name": name,
            "revision": 1, "updated_at": now(), "timezone": "", "phase": "intake", "paused": False,
            "brief": {}, "direction": {}, "catalog": catalog, "recommendations": [],
            "feature_catalog": load_feature_catalog(), "iteration": new_iteration(),
            "concepts": [], "selected_concept": None, "plan": [], "assets": [],
            "checks": [], "screens": [], "approvals": [], "history": [],
            "unknowns": [], "feedback": [], "entrypoints": [], "next_action": "请先选择目标市场、目标用户和产品方向。"}


def counts(state):
    assets = [a for a in state.get("assets", []) if a.get("active", True)]
    total = len(assets)
    qa = sum(a.get("qa") == "PASS" and bool(a.get("evidence")) for a in assets)
    return {"total": total, "generated": sum(bool(a.get("generated")) for a in assets),
            "technical_pass": sum(a.get("technical") == "PASS" for a in assets),
            "integrated": sum(bool(a.get("integrated")) for a in assets), "qa_pass": qa,
            "qa_percent": round(100 * qa / total, 1) if total else None}


def validate_state(s, base_dir=None):
    if s.get("schema_version") != 1 or s.get("phase") not in PHASES:
        raise ValueError("Unknown schema version or phase")
    if not s.get("project_id") or not isinstance(s.get("revision"), int) or s["revision"] < 1:
        raise ValueError("Missing project identity or revision")
    validate_iteration(s)
    ids = [a["id"] for a in s.get("assets", [])]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate asset IDs")
    for item in s.get("assets", []):
        for key in ("technical", "visual", "qa"):
            if key in item and item[key] not in STATUSES:
                raise ValueError("Unknown status: " + str(item[key]))
        if item.get("qa") == "PASS" and not item.get("evidence"):
            raise ValueError("QA PASS requires evidence")
    for check in s.get("checks", []):
        if check.get("status") not in STATUSES or (check.get("status") == "PASS" and not check.get("evidence")):
            raise ValueError("Checks require a known status and PASS evidence")
    if s.get("selected_concept") and base_dir is not None:
        selected = next((c for c in s["concepts"] if c["id"] == s["selected_concept"]), None)
        if not selected:
            raise ValueError("Selected design is not in the candidate list")
        image = Path(selected["image"])
        image = image if image.is_absolute() else Path(base_dir) / image
        if not image.is_file() or sha256(image) != selected.get("sha256"):
            raise ValueError("Selected image is missing or changed; restore it or select the current design explicitly")
    if PHASES.index(s["phase"]) >= PHASES.index("representative"):
        selected = next((c for c in s["concepts"] if c["id"] == s.get("selected_concept")), None)
        if not selected or selected.get("status") == "rejected":
            raise ValueError("Production requires a selected design and explicit plan authorization")
        valid_design = any(a["action"] == "approve_design" and a.get("target") == selected["id"]
                           and a.get("sha256") == selected["sha256"] for a in s["approvals"])
        valid_plan = any(a["action"] == "approve_plan" and a.get("target") == digest(s["plan"])
                         and a.get("design_id") == selected["id"] and a.get("design_sha256") == selected["sha256"]
                         for a in s["approvals"])
        if not valid_design or not valid_plan:
            raise ValueError("Design or plan changed; current approval evidence is required")
    if PHASES.index(s["phase"]) >= PHASES.index("production"):
        selected = next(c for c in s["concepts"] if c["id"] == s["selected_concept"])
        if not any(c.get("phase") == "representative" and c.get("status") == "PASS" and c.get("evidence")
                   and c.get("design_id") == selected["id"] and c.get("design_sha256") == selected["sha256"]
                   and c.get("plan_sha256") == digest(s["plan"]) for c in s["checks"]):
            raise ValueError("Batch production requires representative-screen evidence")
    return s


def require(values, *fields):
    for field in fields:
        if not isinstance(values.get(field), str) or not values[field].strip():
            raise ValueError("Required choice: " + field)


def invalidate_design(s):
    s["selected_concept"] = None
    s["approvals"] = []
    s["checks"] = []
    for asset in s["assets"]:
        asset["active"] = False


def apply_submission(state, request, base_dir):
    validate_state(state)
    if request.get("project_id") != state["project_id"] or request.get("state_revision") != state["revision"]:
        raise ValueError("Project or revision mismatch; reopen the current workbench")
    action, values = request.get("action"), request.get("values", {})
    if not isinstance(values, dict):
        raise ValueError("values must be an object")
    if state.get("paused") and action not in ("resume", "feedback"):
        raise ValueError("Project is paused; only an explicit resume can continue")
    s = copy.deepcopy(state)
    iteration = ensure_iteration(s)
    target = ""
    if action == "save_brief":
        require(values, "market", "audience", "position")
        allowed = {"market", "audience", "position", "languages", "platforms", "scope", "constraints", "candidate_limit", "source"}
        brief = {k: v for k, v in values.items() if k in allowed}
        if brief != s["brief"]:
            invalidate_design(s)
            invalidate_iteration_plan(iteration)
            iteration["recommendations"] = []
            iteration.pop("playtest_review", None)
        s["brief"] = brief
        s["phase"] = "intake" if iteration["mode"] == "functional" else "direction"
        s["next_action"] = ("AI 根据产品简报、目标与平台能力补齐功能计划；仅新增 UI 按实际状态单独评审。"
                            if iteration["mode"] == "functional" else "AI 根据产品简报推荐少量风格，补充地区配色与题材选项。")
    elif action == "choose_direction":
        require(values, "style_id", "palette_id", "theme")
        if not s["brief"]:
            raise ValueError("Record the product brief first")
        styles = {x["id"] for x in s["catalog"]["styles"]}
        palettes = {x["id"] for x in s["catalog"]["palettes"]}
        if values["style_id"] not in styles | {"CUSTOM", "RECOMMEND"}:
            raise ValueError("Unknown style; resolve legacy IDs against project context")
        if values["palette_id"] not in palettes | {"CUSTOM", "RECOMMEND"}:
            raise ValueError("Unknown palette")
        if values["style_id"] == "CUSTOM":
            require(values, "style_note")
        if values["palette_id"] == "CUSTOM":
            require(values, "palette_note")
        direction = {k: values.get(k, "") for k in ("style_id", "style_note", "palette_id", "palette_note", "theme", "localization")}
        if direction != s["direction"]:
            invalidate_design(s)
        s["direction"] = direction
        unresolved = "RECOMMEND" in (values["style_id"], values["palette_id"])
        s["phase"] = "direction" if unresolved else "concept"
        s["next_action"] = "AI 补充可比较的推荐方向，请用户选择。" if unresolved else "调用 GPT 生图制作同一代表屏的少量候选，在本页评审。"
    elif action == "save_iteration":
        selection = iteration_selection(values, s["feature_catalog"])
        # Preserve the approved list order when a browser reorders checkbox values.
        for key in ("selected", "goals"):
            if set(selection[key]) == set(iteration[key]):
                selection[key] = iteration[key]
        if selection == {k: iteration[k] for k in SELECTION_FIELDS} and iteration.get("approval"):
            return s
        if selection != {k: iteration[k] for k in SELECTION_FIELDS}:
            iteration.pop("playtest_review", None)
            if any(selection[k] != iteration[k] for k in ("mode", "game_type", "goals", "platform_facts", "constraints")):
                iteration["recommendations"] = []
            else:
                iteration["recommendations"] = [r for r in iteration.get("recommendations", [])
                                                if r.get("source") != "playtest"]
            invalidate_iteration_plan(iteration)
            iteration.update(selection)
        target = digest(selection)
        s["next_action"] = ("继续原换皮流程；本轮不新增功能。" if selection["mode"] == "art_only" else
                            "AI 按已选功能路由、平台事实及保护项补齐规则、成本与实施计划；选择不是实施授权。")
    elif action == "approve_iteration_plan":
        require(values, "plan_sha256")
        if not iteration["plan"] or values["plan_sha256"] != iteration_plan_digest(s):
            raise ValueError("Feature plan is missing or changed")
        target = values["plan_sha256"]
        if (iteration.get("approval") or {}).get("plan_sha256") == target:
            return s
        iteration["approval"] = {"plan_sha256": target, "source": "HTML submission", "at": now(),
                                 "source_revision": state["revision"]}
        iteration["stage"] = "approved"
        s["next_action"] = "按已授权功能计划逐项开发；新增 UI 仍需实际设计基线，外部服务与发布另按授权。"
    elif action == "approve_design":
        require(values, "concept_id", "sha256")
        candidate = next((c for c in s["concepts"] if c["id"] == values["concept_id"]), None)
        if not candidate or candidate.get("status") == "rejected":
            raise ValueError("Candidate is missing or rejected")
        image = Path(candidate["image"])
        image = image if image.is_absolute() else Path(base_dir) / image
        if not image.is_file() or sha256(image) != candidate.get("sha256") or values["sha256"] != candidate["sha256"]:
            raise ValueError("Concept image changed or hash mismatch")
        if candidate.get("brief_revision") is not None and candidate["brief_revision"] != digest([s["brief"], s["direction"]]):
            raise ValueError("Concept belongs to an earlier brief")
        previous = s.get("selected_concept")
        previous_hash = next((a.get("sha256") for a in reversed(s["approvals"])
                              if a["action"] == "approve_design" and a.get("target") == previous), None)
        if previous != candidate["id"] or previous_hash != candidate["sha256"]:
            invalidate_design(s)
            for other in s["concepts"]:
                if other.get("status") == "selected":
                    other["status"] = "candidate"
        s["selected_concept"] = candidate["id"]
        candidate["status"] = "selected"
        target = candidate["id"]
        s["phase"] = "plan"
        s["next_action"] = "展示接下来逐项实现的计划、交付范围和 QA 平台；已有执行授权则记录出处后连续推进。"
    elif action == "approve_plan":
        require(values, "plan_sha256")
        if not s["selected_concept"] or not s["plan"] or values["plan_sha256"] != digest(s["plan"]):
            raise ValueError("Plan is missing or changed")
        target = values["plan_sha256"]
        s["phase"] = "representative"
        s["next_action"] = "制作代表素材并实际回填游戏，完成代表屏三列对照后批量生产。"
    elif action == "reject_concept":
        require(values, "concept_id", "text")
        candidate = next((c for c in s["concepts"] if c["id"] == values["concept_id"]), None)
        if not candidate:
            raise ValueError("Unknown concept")
        candidate["status"] = "rejected"
        if candidate["id"] == s["selected_concept"]:
            invalidate_design(s)
            s["phase"] = "concept"
        s["feedback"].append({"target": candidate["id"], "text": values["text"], "at": now()})
    elif action == "accept_visual":
        c = counts(s)
        if s["phase"] != "delivery" or not c["total"] or c["qa_pass"] != c["total"] or c["integrated"] != c["total"]:
            raise ValueError("Visual acceptance requires integrated assets and QA evidence")
        if s.get("delivery_target") != "h5":
            verified = checklist.visual_report(base_dir,s)
            if (not verified["ready"] or not checklist.visual.verify_html(base_dir,verified)
                    or values.get("visual_signature") != verified["signature"]):
                raise ValueError("逐屏对照未完成，或此次验收对应旧图")
        target = s["selected_concept"]
    elif action == "feedback":
        require(values, "text")
        s["feedback"].append({"target": values.get("target", "project"), "text": values["text"], "at": now()})
    elif action in ("pause", "resume"):
        s["paused"] = action == "pause"
    else:
        raise ValueError("Unknown action")
    record = {"action": action, "source_revision": state["revision"], "target": target, "at": now()}
    if action == "accept_visual" and s.get("delivery_target") != "h5":
        record["visual_signature"] = verified["signature"]
    if action in ("approve_design", "approve_plan", "accept_visual"):
        selected = next((c for c in s["concepts"] if c["id"] == s["selected_concept"]), None)
        if selected:
            record.update({"design_id": selected["id"], "design_sha256": selected["sha256"]})
        if action == "approve_design":
            record["sha256"] = selected["sha256"]
        s["approvals"].append(record)
    s["history"].append(record)
    s["revision"] += 1
    s["updated_at"] = now()
    validate_state(s, base_dir)
    return s


def image_uri(value, base_dir):
    if not value:
        return ""
    p = Path(value)
    p = p if p.is_absolute() else Path(base_dir) / p
    if p.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp", ".gif"} or not p.is_file():
        return ""
    mime = mimetypes.guess_type(p.name)[0] or "image/png"
    return "data:" + mime + ";base64," + base64.b64encode(p.read_bytes()).decode()


def render(state, base_dir):
    validate_state(state, base_dir)
    s = copy.deepcopy(state)
    iteration = ensure_iteration(s)
    for style in s["catalog"]["styles"]:
        style["preview"] = image_uri(style.get("evidence_image"), base_dir)
    for concept in s["concepts"]:
        concept["preview"] = image_uri(concept.get("image"), base_dir)
    if s.get("delivery_target") == "h5":
        for screen in s["screens"]:
            screen["previews"] = {key: image_uri(screen.get(key), base_dir) for key in ("original", "target", "current")}
    route_context = feature_route_context(s)
    payload = {"state": s, "counts": counts(s), "aha_delivery": delivery.panel(s), "plan_sha256": digest(s["plan"]),
               "brief_revision": digest([s["brief"], s["direction"]]),
               "iteration_plan_sha256": iteration_plan_digest(s),
               "feature_routes": route_context["routes"], "feature_route_context": route_context}
    if s.get("delivery_target") != "h5":
        payload["fixed_checklist"] = checklist.panel(base_dir)
        payload["visual"] = checklist.visual_report(base_dir,s)
        for row in payload["visual"]["rows"]:
            row["previews"] = {key:image_uri(value,base_dir) for key,value in row["paths"].items()}
    encoded = json.dumps(payload, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    assets = MODULE / "assets"
    return ((assets/"workbench.html").read_text(encoding="utf8")
            .replace("__VISUAL_HASH__",payload.get("visual",{}).get("signature",""))
            .replace("__VISUAL_CSS__",(assets/"visual-comparison.css").read_text(encoding="utf8"))
            .replace("__VISUAL_JS__",(assets/"visual-comparison.js").read_text(encoding="utf8"))
            .replace("__STATE_JSON__",encoded))


def save_state(path, state, backup=True):
    path = Path(path)
    validate_state(state)
    if backup and path.exists():
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f")
        atomic_write(path.parent / "history" / (path.stem + "-" + stamp + ".json"), path.read_text(encoding="utf-8-sig"))
    atomic_write(path, json.dumps(state, ensure_ascii=False, indent=2) + "\n")


def initialize(out_dir, name, catalog, timezone_name="", target="aha"):
    dest = Path(out_dir)
    state_path = dest / "reskin-state.json"
    if state_path.exists():
        raise FileExistsError("Project state already exists; use render to resume")
    state = new_state(name, catalog)
    state["timezone"] = timezone_name
    state["delivery_target"] = target
    html = render(state, dest)
    save_state(state_path, state, backup=False)
    atomic_write(dest / "index.html", html)
    return state_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    init = sub.add_parser("init")
    init.add_argument("--out", required=True)
    init.add_argument("--name", required=True)
    init.add_argument("--image-skill-root")
    init.add_argument("--target", choices=["aha", "h5"], default="aha", help="非 AHA 的普通 H5 选择 h5")
    init.add_argument("--timezone", default="", help="Client IANA timezone; otherwise use the browser timezone")
    audit = sub.add_parser("audit", help="核对完整 ZIP 与 AHA 交付证据，默认只读")
    audit.add_argument("--state", required=True)
    audit.add_argument("--zip", required=True)
    source = audit.add_mutually_exclusive_group()
    source.add_argument("--template", help="为当前项目和构建新建空白证据清单")
    source.add_argument("--evidence", help="本轮验收证据 JSON")
    audit.add_argument("--strict", action="store_true", help="完整交付时，未通过或缺证据返回非零")
    audit.add_argument("--save", action="store_true", help="保存本轮摘要到当前工作台并刷新 HTML")
    for name in ("render", "validate", "import", "diagnose"):
        p = sub.add_parser(name)
        p.add_argument("--state", required=True)
        if name == "diagnose":
            p.add_argument("--observations", required=True, help="本项目的试玩现象及已核实的条件 JSON")
            p.add_argument("--save", action="store_true", help="将本轮推荐写入选型草稿并刷新 HTML")
        if name == "render":
            p.add_argument("--out")
            update = p.add_mutually_exclusive_group()
            update.add_argument("--image-skill-root", help="Explicitly refresh the art catalog snapshot")
            update.add_argument("--refresh-feature-catalog", action="store_true", help="Adopt the current feature catalog in an unplanned compatible draft only")
        if name == "import":
            p.add_argument("--submission", required=True)
    args = parser.parse_args()
    if args.command == "init":
        path = initialize(args.out, args.name, load_catalog(args.image_skill_root), args.timezone, args.target)
        print(json.dumps({"ok": True, "state": str(path), "html": str(path.parent / "index.html")}, ensure_ascii=False))
        return
    path = Path(args.state).resolve()
    s = validate_state(read_json(path), None if args.command == "import" else path.parent)
    if args.command == "audit":
        if s.get("delivery_target") == "h5":
            raise ValueError("此项目明确为非 AHA 的 H5，不套用 AHA 交付规范。")
        if (args.save or args.template) and s.get("paused"):
            raise ValueError("暂停中的项目只允许只读核查。")
        archive = delivery.archive_info(args.zip)
        evidence = delivery.template(s, archive)
        if args.template:
            with Path(args.template).open("x", encoding="utf-8") as output:
                json.dump(evidence, output, ensure_ascii=False, indent=2)
        if args.evidence:
            evidence = read_json(args.evidence)
        report = delivery.assess(s, archive, evidence, Path(args.evidence).resolve().parent if args.evidence else path.parent)
        checklist.sdk_audit(path.parent, archive["sha256"], report)
        checklist.visual_audit(path.parent, s, report)
        if args.save:
            if digest(read_json(path)) != digest(s):
                raise ValueError("工作台已更新。请重读当前项目状态。")
            s["revision"] += 1
            s["updated_at"] = now()
            s["aha_audit"] = dict(report, revision=s["revision"])
            s["history"].append({"action": "aha_audit", "target": archive["sha256"],
                                 "status": report["status"], "at": s["updated_at"]})
            html = render(s, path.parent)
            save_state(path, s)
            atomic_write(path.parent / "index.html", html)
        print(json.dumps(report, ensure_ascii=False))
        if report["status"] == "FAIL" or (args.strict and report["status"] != "PASS"):
            raise SystemExit(2)
        return
    if args.command == "diagnose":
        result = diagnose_playtest(s, read_json(args.observations))
        if args.save:
            save_playtest_recommendation(s, result, path)
        print(json.dumps({"project_id": s["project_id"], "revision": s["revision"], **result}, ensure_ascii=False))
        return
    if args.command == "import":
        s = apply_submission(s, read_json(args.submission), path.parent)
        html = render(s, path.parent)
        save_state(path, s)
        atomic_write(path.parent / "index.html", html)
    elif args.command == "render":
        if args.image_skill_root:
            s["catalog"] = load_catalog(args.image_skill_root)
            s["revision"] += 1
            s["updated_at"] = now()
            save_state(path, s)
        elif args.refresh_feature_catalog:
            refreshed = refresh_feature_catalog(s)
            if refreshed != s:
                save_state(path, refreshed)
                s = refreshed
        atomic_write(args.out or path.parent / "index.html", render(s, path.parent))
    print(json.dumps({"ok": True, "project_id": s["project_id"], "revision": s["revision"],
                      "phase": s["phase"], "counts": counts(s)}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, FileNotFoundError, FileExistsError, KeyError) as exc:
        raise SystemExit(str(exc))
