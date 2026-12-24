"""Local, offline evidence audit. A material check never substitutes for human QA."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import zipfile

_spec = importlib.util.spec_from_file_location("aha_sdk_template", Path(__file__).with_name("aha_sdk_template.py"))
template_gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(template_gate)

_visual_spec = importlib.util.spec_from_file_location("visual_comparison", Path(__file__).with_name("visual_comparison.py"))
visual = importlib.util.module_from_spec(_visual_spec)
_visual_spec.loader.exec_module(visual)

MASTER = Path(__file__).resolve().parents[1] / "references" / "aha-checklist-v1.4.md"
LEDGER = "aha-47.json"
STAGES = ("01-05", "06-09", "10-17", "18-29", "30-33", "34-37", "38-42", "43-47")
IDS = [f"{i:02d}" for i in range(1, 48)]
ENTRY = {"level": "direct", "runner": "lobby", "open": "lobby"}
HEADER = "name baseline core devices ratio audience regions languages countries performance permission cadence entry_reason returning_path".split()
SDK = "aha_id git_id revision intro template receipt candidate app_id bridge init".split()
INTERSTITIAL_CASES = "first_day second_day later_days resume midnight activity interval receipt safe_point false_event window_lost dedup".split()
TIMES = "start_ms control_ms touch_ms payoff_ms win_ms grant_ms second_touch_ms".split()
LAYERS = ("原型", "已开发", "本地已验", "浏览器已验", "宿主已验", "真机已验")
STATES = ("待做", "开发中", "阻塞", "不适用") + LAYERS


def text(x):
    return isinstance(x, str) and bool(x.strip())


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def proof(root, rel):
    need(text(rel) and not Path(rel).is_absolute(), "需项目内相对证据路径")
    f = (root / rel).resolve()
    need(f.is_relative_to(root.resolve()) and f.is_file() and f.stat().st_size, "缺少证据 " + rel)
    return f


def titles():
    items = re.findall(r"(?m)^- \[ \] \*\*(\d+)｜(.+?)\*\*", MASTER.read_text("utf-8"))
    need([key for key, _ in items] == IDS, "权威正文编号异常")
    return dict(items)


def init(root, kind, entry=None, resume=False):
    entry = entry or ENTRY.get(kind)
    need(entry in ("direct", "lobby") and (kind == "hybrid" or ENTRY.get(kind) == entry), "请按玩法核定首玩入口")
    names = titles()
    root.mkdir(parents=True, exist_ok=True)
    readme = root / "README.md"
    for f in (root / MASTER.name, root / LEDGER):
        need(not f.exists() and not f.is_symlink(), "已有记录，禁止覆盖 " + f.name)
    need(not readme.is_symlink() and (not readme.exists() or readme.is_file()), "请核对 README")
    if readme.exists():
        readme.read_text("utf-8-sig")
    state = root / "reskin-state.json"
    if state.exists():
        need(resume and not json.loads(state.read_text("utf-8-sig")).get("paused"), "先核旧档与暂停状态")
    data = {"version": "1.4", "sha256": sha(MASTER), "kind": kind, "entry": entry, "resume": resume,
            "project": dict.fromkeys(HEADER, ""), "designs": {},
            "journey": {"build": "", "video": "", **dict.fromkeys(TIMES)},
            "sdk": {"official": False, "matrix": "", **dict.fromkeys(SDK, "")},
            "interstitial": {"enabled": None, "profile": "", "reason": "", "policy": "", "cases": dict.fromkeys(INTERSTITIAL_CASES, "")},
            "package": {"original": "", "final": "", "platform_limit": None}, "rows": []}
    for key, title in names.items():
        data["rows"].append({"id": key, "title": title, "scope": "", "status": "待做",
            "ui": None, "no_ui": "", "build": "", "required": [], "evidence": {}, "result": "",
            "blocker": "待核项目事实与证据", "owner": "项目负责人", "next": "核对适用性并指定实测步骤", "reason": ""})
    with (root / MASTER.name).open("xb") as f:
        f.write(MASTER.read_bytes())
    with (root / LEDGER).open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    with readme.open("ab") as f:
        f.write(f"\n\nAHA v1.4 · [固定清单]({MASTER.name}) · [逐号台账]({LEDGER})\n".encode())
    return data


def load(root):
    d = json.loads((root / LEDGER).read_text("utf-8-sig"))
    need(d["version"] == "1.4" and sha(root / MASTER.name) == d["sha256"] == sha(MASTER), "清单版本或内容漂移")
    readme = (root / "README.md").read_text("utf-8-sig")
    need(all(f"({n})" in readme for n in (MASTER.name, LEDGER)), "README 缺少清单或台账链接")
    names = titles()
    need([row["id"] for row in d["rows"]] == IDS, "应为 01–47，存在缺号、重复或乱序")
    need(all(row["title"] == names[row["id"]] for row in d["rows"]), "编号与原项不符")
    need(d["entry"] in ("direct","lobby") and (d["kind"] == "hybrid" or ENTRY.get(d["kind"]) == d["entry"]), "入口不符")
    return d


def ui_gate(root, d, row, base=False):
    keys = row["ui"]
    need(isinstance(keys, list) and keys and all(map(text, keys)), "缺逐屏状态")
    need(len(set(keys)) == len(keys), "重复状态")
    used = set()
    for name, draft in d["designs"].items():
        if name not in keys and isinstance(draft,dict) and text(draft.get("sha256")):
            used.add(draft["sha256"])
    for key in keys:
        art = d["designs"].get(key, {})
        need(art.get("batch") in ("A", "B") and art.get("generator") == "GPT", key + " 缺 GPT 稿")
        image = proof(root, art["image"])
        digest = sha(image)
        with image.open("rb") as f:
            magic = f.read(12)
        need(magic.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")) or magic[8:] == b"WEBP", key+" 图片格式异常")
        need(image.suffix.lower() in (".jpg",".jpeg",".png",".webp") and digest not in used, key + " 文件不符或重复用图")
        used.add(digest)
        approval = art.get("approval") or {}
        need(text(art.get("version")) and approval.get("version") == art["version"]
             and digest == art.get("sha256") == approval.get("sha256")
             and text(approval.get("source")), key + " 缺当前图像的用户确认")
        if art["batch"] == "B":
            need(not base and text(art.get("style_version")), key + " 缺已定风格版本")
            sources = [k for k, v in d["designs"].items() if v.get("batch") == "A"
                       and v.get("version") == art["style_version"] and (v.get("approval") or {}).get("source")
                       and k == (art.get("style_key") or k)]
            need(sources, key + " 未找到对应的 A 批效果图")
            ui_gate(root, d, {"ui": sources}, base=True)


def journey(root, d):
    j = d["journey"]
    need(text(j["build"]) and all(d["rows"][i-1]["build"] == j["build"] for i in (10,11,15,16)), "首玩链构建不一致")
    proof(root,j["video"])
    t = [j[k] for k in TIMES]
    need(all(type(x) is int and x >= 0 for x in t) and t == sorted(t) and t[-1] > t[-2]
         and 0 < t[3]-t[0] <= 60000, "缺连续首爽、首胜到账、次局首触或首爽超过 60 秒")


def sdk_gate(root, d, final=False):
    s = d["sdk"]
    need(s["official"] is True and not any(str(s[k]).strip().lower() in ("mock","模拟","待定") for k in SDK) and all(text(s[k]) for k in SDK), "缺官方 SDK 或仓库、标识、通信、初始化资料")
    for key in ("intro", "bridge", "init"):
        proof(root, s[key])
    original = proof(root, s["template"])
    receipt = proof(root, s["receipt"])
    build = proof(root, d["package"]["final"] if final else s["candidate"])
    report = template_gate.compare(original, receipt, build, s["aha_id"], s["app_id"])
    if final:
        matrix = json.loads(proof(root, s.get("matrix")).read_text("utf-8-sig"))
        template_gate.matrix(matrix, lambda rel: proof(root, rel), report)
    return report


def sdk_audit(root, zip_sha, report):
    """Include the actual final archive in the normal and strict workbench audit."""
    check = {"id":"sdk_template", "name":"官方广告模板、最终包与四环境记录", "status":"PENDING"}
    try:
        d = load(root)
        need(row_check(root,d,d["rows"][33]) == "有证据", "第 34 项尚未通过")
        result = sdk_gate(root, d, final=True)
        need(result["zip_sha256"] == zip_sha, "送检包与 47 项台账最终 ZIP 不一致")
        check.update(status="PASS", root_sha256=result["root_sha256"])
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
        check["reason"] = str(exc)
        if (root / LEDGER).exists():
            check["status"] = "FAIL"
        if report["status"] != "FAIL":
            report["status"] = check["status"]
    report["rows"].append(check)


def interstitial_check(root, d, key):
    rule = d.get("interstitial") or {}
    need(type(rule.get("enabled")) is bool, "先核是否有插屏，旧台账原地补 interstitial")
    project = re.sub(r"[\W_]+", "", d["project"].get("name", "").casefold())
    merge = "mergetown" in project or rule.get("profile") == "merge_town"
    if rule["enabled"]:
        proof(root, rule.get("policy"))
    else:
        need(text(rule.get("reason")), "无插屏需写项目依据，其他广告另验")
    if key == "37":
        cases = rule.get("cases") or {}
        required = INTERSTITIAL_CASES if rule["enabled"] else []
        for name in required + (["merge_town"] if merge else []):
            need(text(cases.get(name)), "缺插屏边界证据 " + name)
            proof(root, cases[name])


def budget(root, d):
    p = d["package"]
    src, dst = [proof(root,p[k]) for k in ("original", "final")]
    need(all(zipfile.is_zipfile(x) for x in (src,dst)) and src != dst, "需两份独立原包和交付 ZIP")
    n = dst.stat().st_size
    limit = p.get("platform_limit")
    need(type(limit) is int and limit > 0 and n <= limit and n < 20_000_000
         and 10*n <= 11*src.stat().st_size, "平台上限待核或超过整包预算")


def compare_timing(root, d, row, report):
    from statistics import median
    before, after = report["before"], report["after"]
    for k in ("device","network","cache","cpu","route","clock"):
        need(text(before[k]) and before[k] == after[k], "前后测试条件不同 " + k)
    for run, label in ((before,"original"),(after,"final")):
        need(run["zip_sha256"] == sha(proof(root,d["package"][label])), "计时包版本不符 " + label)
        samples = run["samples"]
        need(isinstance(samples,list) and len(samples)>=2 and all(
            isinstance(pair,list) and len(pair)==2 and all(type(n) is int for n in pair)
            and 0 < pair[0] <= pair[1] for pair in samples), "需重复实测可控及首个有效操作")
    need(after["trace"] in row["evidence"]["真机已验"] and
         sha(proof(root,before["trace"])) != sha(proof(root,after["trace"])), "需独立的原版及当前真机记录")
    need(len(before["samples"]) == len(after["samples"]), "前后计时轮数不一致")
    for i, label in enumerate(("冷启可控","首个有效操作")):
        def mid(run):
            return median(pair[i] for pair in run["samples"])
        need(mid(after) < mid(before), label + "中位数未改善")


def check_routes(root, d, row, report):
    need(report["zip_sha256"] == sha(proof(root,d["package"]["final"])), "回归包不符")
    impacts = report["impacts"]
    need(isinstance(impacts,list) and impacts and set(impacts)<=set(IDS), "缺影响编号")
    need(isinstance(report["cases"],list), "按实际路径逐条登记用例")
    kinds, covered, layers = set(), set(), {}
    for case in report["cases"]:
        kind, area, steps = case["kind"], case["area"], case["steps"]
        layer, trace = case["layer"], case["trace"]
        need(kind in ("main","edge","neighbor") and area in impacts, "用例类型或影响编号不符")
        need(isinstance(steps,list) and len(steps)>=2 and all(map(text,steps)), "缺自然入口和操作")
        need(text(case["expected"]) and case["observed"] == case["expected"], area+" 行为与预期不符")
        need(layer in ("宿主已验","真机已验") and trace in row["evidence"][layer], "缺本层回归原件")
        digest = sha(proof(root,trace))
        need(case["sha256"] == digest and layers.setdefault(digest,layer) == layer, "证据已变或跨层复用")
        kinds.add(kind)
        covered.add(area)
    need(len(kinds)==3 and set(impacts)==covered and len(set(layers.values()))==2,
         "需覆盖影响编号、主路径、反例和相邻功能，分验宿主及真机")


def verification(root, d, row):
    need(text(row.get("verification")), "缺 verification，按回归规范补充原台账")
    report = json.loads(proof(root,row["verification"]).read_text("utf-8-sig"))
    need(report["build"] == row["build"], "复核记录构建不符")
    (compare_timing if row["id"]=="39" else check_routes)(root,d,row,report)


def row_check(root, d, row):
    key, status = row["id"], row["status"]
    need(status in STATES and text(row["scope"]), "未判范围或状态有误")
    if status == "不适用":
        need(key != "34", "AHA 官方接入不可豁免，缺授权或模板请标阻塞")
        if key in ("36","37"):
            need((d.get("interstitial") or {}).get("enabled") is False, "先核无插屏，有插屏不能免验")
            interstitial_check(root, d, key)
        need(text(row["reason"]), "缺项目特定不适用理由")
        return "不适用"
    if status == "开发中" and row["ui"]:
        ui_gate(root,d,row)
    if status in ("原型","已开发"):
        need(all(text(row[x]) for x in ("blocker","owner","next")), "部分完成需记缺口、责任人和下一步")
    if status in ("待做","开发中","阻塞"):
        need(all(text(row[x]) for x in ("blocker","owner","next")), "缺阻塞、责任人或下一步")
        return "未闭合"
    if row["ui"]:
        ui_gate(root,d,row)
    else:
        need(status != "原型" and row["ui"] == [] and text(row["no_ui"]), "未核 UI 范围")
    need(text(row["build"]) and text(row["result"]), "缺构建或实测结论")
    required = row["required"]
    need(isinstance(required,list) and required and set(required) <= set(LAYERS), "缺验收层级")
    for layer in set(required + [status]):
        items = row["evidence"].get(layer)
        need(isinstance(items,list) and items, layer+" 缺证据")
        for rel in items:
            proof(root,rel)
    if key in ("10","11","15","16") and status not in ("原型","已开发"):
        journey(root,d)
    if key == "34" and status not in ("原型","已开发"):
        sdk_gate(root,d)
    if key in ("35","36","37") and status != "原型":
        need(row_check(root,d,d["rows"][33]) == "有证据", "官方接入未通过")
    if key in ("37","45") and status not in ("原型","已开发"):
        if key == "45":
            need(row_check(root,d,d["rows"][33]) == "有证据", "第 34 项尚未通过")
        sdk_gate(root, d, final=True)
    if key in ("36","37") and status not in ("原型","已开发"):
        interstitial_check(root, d, key)
    if key == "38":
        budget(root,d)
    if key in ("38","39") and status not in ("原型","已开发"):
        sdk_gate(root,d,final=True)
    if key in ("37","39","43") and status not in ("原型","已开发"):
        layers = {"37":["宿主已验"],"39":["真机已验"],"43":["真机已验","宿主已验"]}[key]
        need(set(layers) <= set(required+[status]), "缺宿主或真机分层证明")
    if key in ("39","43") and status not in ("原型","已开发"):
        verification(root,d,row)
    return "未闭合" if status in ("原型","已开发") else "有证据"


def visual_report(root, state=None, ledger=None):
    root = Path(root)
    if state is None:
        path = root/"reskin-state.json"
        state = json.loads(path.read_text("utf-8-sig")) if path.is_file() else {}
    if ledger is None:
        try:
            ledger = load(root)
        except (ValueError, KeyError, OSError, TypeError):
            ledger = {}
    return visual.inspect(root, state, ledger, ui_gate)


def visual_audit(root, state, report):
    v = visual_report(root,state)
    if not (v["rows"] or state.get("visual") or (state.get("iteration") or {}).get("mode") in ("art_only","combined")):
        return
    passed = v["ready"] and visual.verify_html(root,v)
    report["rows"].append({"id":"visual_comparison","name":"逐屏实机与效果图复核",
                           "status":"PASS" if passed else "PENDING","signature":v["signature"]})
    if not passed and report["status"]=="PASS":
        report["status"]="PENDING"


def inspect(root, stage="final"):
    d = load(root)
    need(stage in (*STAGES,"start","final"), "阶段无效")
    lo,hi = map(int,stage.split("-")) if stage in STAGES else (1,47)
    missing = [k for k in HEADER if not text(d["project"].get(k))]
    report = {"stage":stage, "entry":d["entry"], "resume":d["resume"], "missing":missing, "rows":[]}
    for row in d["rows"]:
        try:
            result = row_check(root,d,row)
        except (ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
            result = "待补 " + str(exc)
        versions = []
        if isinstance(row.get("ui"),list):
            for key in row["ui"]:
                art = d["designs"].get(str(key)) or {}
                receipt = art.get("approval") or {}
                versions.append(f"{key} · 稿 {art.get('version') or '待补'} / 确认记录 {receipt.get('version') or '待确认'}")
        report["rows"].append({**row,"audit":result,"design_versions":versions})
    selected = report["rows"][lo-1:hi]
    report["numbered"] = len(report["rows"])
    report["open"] = [x["id"] for x in selected if x["audit"] not in ("有证据","不适用")]
    report["invalid"] = [x["id"] for x in report["rows"] if x["audit"].startswith("待补")]
    report["ready"] = not missing and not report["invalid"] and (stage=="start" or
        (not report["open"] and any(x["audit"]=="有证据" for x in selected)))
    if stage in ("01-05","06-09","43-47","final"):
        v = visual_report(root,ledger=d)
        exempt = all(d["rows"][i-1]["status"]=="不适用" and text(d["rows"][i-1]["reason"])
                     for i in (7,8,9)) and not v["rows"]
        fresh = visual.verify_html(root,v)
        if stage == "01-05":
            visual_ok = v["inventory"]
        elif stage == "06-09":
            visual_ok = v["inventory"] and all(x["approved"] for x in v["rows"])
        else:
            visual_ok = v["ready"]
        report["visual"] = {"required":not exempt, "html_current":fresh, "issues":v["issues"],
                            "missing":{x["id"]:x["issues"] for x in v["rows"] if x["issues"]}}
        if not exempt and not (fresh and visual_ok):
            report["ready"] = False
    return report


def panel(root):
    root = Path(root)
    if not (root / LEDGER).exists():
        return {"error":"尚未建立 v1.4 逐号台账。先核 01–47，已选功能进度只覆盖局部。"}
    try:
        return inspect(root)
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
        return {"error":"固定清单待修正 · "+str(exc)}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="cmd",required=True)
    cmds={k:sub.add_parser(k) for k in ("init","ui","ads","check","visual")}
    for c in cmds.values():
        c.add_argument("project",type=Path)
    cmds["init"].add_argument("--kind",choices=[*ENTRY,"hybrid"],required=True)
    cmds["init"].add_argument("--entry",choices=["direct","lobby"])
    cmds["init"].add_argument("--resume",action="store_true")
    cmds["ui"].add_argument("--item",choices=IDS,required=True)
    cmds["check"].add_argument("--stage",choices=[*STAGES,"start","final"],required=True)
    args=p.parse_args()
    root=args.project.resolve()
    if args.cmd=="init":
        init(root,args.kind,args.entry,args.resume)
        print("已建 47 项待核台账，请补项目事实、范围与步骤。")
    elif args.cmd=="visual":
        v = visual_report(root)
        v["html_current"] = visual.verify_html(root,v)
        print(json.dumps(v,ensure_ascii=False,indent=2))
        return 0 if v["ready"] and v["html_current"] else 1
    elif args.cmd=="check":
        result=inspect(root,args.stage)
        print(json.dumps(result,ensure_ascii=False,indent=2))
        return 0 if result["ready"] else 1
    else:
        d=load(root)
        state=root/"reskin-state.json"
        if state.exists():
            need(not json.loads(state.read_text("utf-8-sig")).get("paused"),"项目已暂停")
        if args.cmd=="ui":
            row=d["rows"][int(args.item)-1]
            need(row["status"] not in ("阻塞","不适用") and text(row["scope"]), "核对 UI 范围与阻塞")
            ui_gate(root,d,row)
            v = visual_report(root,ledger=d)
            need(visual.verify_html(root,v), "当前效果图尚未回显到同一 index.html")
            need(all(x["inventory"] for x in v["rows"] if x["id"] in row["ui"]), "待补本项原图或新增依据")
        else:
            need(row_check(root,d,d["rows"][33])=="有证据","先完成 34")
        print("材料已核，仍需核实原始证据及授权。")


if __name__=="__main__":
    try:
        raise SystemExit(main())
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
        raise SystemExit("阻塞 · "+str(exc))
