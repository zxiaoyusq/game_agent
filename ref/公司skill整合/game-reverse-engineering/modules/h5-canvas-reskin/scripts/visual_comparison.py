"""Audit AHA screen evidence. The renderer embeds files, reviewers judge visual fidelity."""
import hashlib
import json
from pathlib import Path

CHECKS = ("layout", "art", "type", "controls", "layers", "feedback", "fit")
DEVICE = ("device", "aha-device")


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def file_id(base, value, image=False):
    if not isinstance(value, str) or not value.strip():
        return ""
    try:
        path = (base / value).resolve()
        if not path.is_relative_to(base) or not path.is_file() or not path.stat().st_size:
            return ""
        with path.open("rb") as f:
            if image:
                header = f.read(32)
                if path.suffix.lower() not in (".png",".jpg",".jpeg",".webp") or not (
                    header.startswith((b"\x89PNG\r\n\x1a\n",b"\xff\xd8\xff"))
                    or header.startswith(b"RIFF") and header[8:12] == b"WEBP"):
                    return ""
                f.seek(0)
            return hashlib.file_digest(f, "sha256").hexdigest()
    except (OSError, ValueError, RuntimeError):
        return ""


def string(x):
    return x.strip() if isinstance(x, str) else ""


def inspect(base, state, ledger, approve):
    base = Path(base).resolve()
    settings = state.get("visual") or {}
    build = string(settings.get("build"))
    references, screens, rows, issues = {}, {}, [], []
    for item in ledger.get("rows", []):
        if isinstance(item.get("ui"), list) and item.get("status") != "不适用":
            for key in item["ui"]:
                if string(key):
                    references.setdefault(key, []).append(item["id"])
    designs = ledger.get("designs", {})
    for i, data in enumerate(state.get("screens", []),1):
        key = string(data.get("id"))
        if not key or key in screens:
            issues.append("第 %s 行编号缺失或重复" % i)
            key = f"未归档-{i}-{key}"
        screens[key] = data
    for key in list(references)+list(designs):
        screens.setdefault(key, {})
    if not screens:
        issues.append("尚未逐屏建档")
    if not ledger:
        issues.append("未找到有效的 47 项台账")
    if not string(settings.get("scope")):
        issues.append("待说明界面清点范围及入口核查依据")
    seen = {}
    for key, data in screens.items():
        problems = []
        design = designs.get(key) or {}
        original = string(data.get("original"))
        target = string(design.get("image")) or string(data.get("target"))
        current = string(data.get("current"))
        paths = {"original":original, "target":target, "current":current}
        hashes = {k:file_id(base,v,True) for k,v in paths.items()}
        added = string(data.get("new_reason"))
        if not references.get(key):
            problems.append("未关联清单编号")
        if not all(string(data.get(k)) for k in ("name","state","trigger")):
            problems.append("待填界面、状态或实际路径")
        if added:
            if original or design.get("batch") == "A":
                problems.append("新增界面与原版记录冲突")
        elif not hashes["original"]:
            problems.append("缺原版实拍")
        elif not all(string(data.get(k)) for k in ("original_build","original_source")):
            problems.append("缺原版构建或来源")
        elif hashes["original"] != data.get("original_sha256"):
            problems.append("原图未锁定或已变化")
        inventoried = not problems
        approved = False
        try:
            if not hashes["target"]:
                raise ValueError("缺 GPT 效果图")
            if data.get("target") and data["target"] != target:
                raise ValueError("旧目标与台账不一致")
            approve(base, ledger, {"ui":[key]})
            approved = True
        except (ValueError, KeyError, TypeError, OSError, AttributeError) as exc:
            problems.append(str(exc))
        if not file_id(base,data.get("production")):
            problems.append("缺素材生产与合入记录")
        cur = hashes["current"]
        device = data.get("capture") in DEVICE
        if not cur:
            problems.append("缺换皮后的实机截图")
        elif cur in (hashes["target"],hashes["original"]):
            problems.append("实机图与参考文件相同，需独立取证")
        elif cur in seen:
            problems.append("与 "+seen[cur]+" 重复使用同一实机图")
        else:
            seen[cur] = key
        if cur:
            if not device:
                problems.append("待实体设备复测")
            if not build or build != data.get("build"):
                problems.append("待当前构建重拍")
            if not all(string(data.get(k)) for k in ("device","source","viewport")):
                problems.append("缺设备、采集来源或视口")
        review = data.get("review") or {}
        meta = {k:data.get(k) for k in ("name","state","trigger","original_build","original_source",
                    "new_reason","build","device","source","viewport","capture","production")}
        review_key = digest([key,state.get("project_id"),meta,hashes,design.get("version"),
                             design.get("approval"),file_id(base,data.get("production"))])
        if review.get("differences"):
            problems.append("仍有未修差异")
        if review.get("key") != review_key or review.get("result") != "PASS" or not string(review.get("note")):
            problems.append("待同版本复核")
        if not all((review.get("checks") or {}).get(k) is True for k in CHECKS):
            problems.append("七项还原检查未全过")
        status = ("待补原版" if not inventoried else "待绘制" if not hashes["target"] else
                  "待批稿" if not approved else "待实机" if not cur or not device else
                  "待修复" if review.get("differences") else "待复核" if problems else "已还原")
        rows.append(dict(meta,id=key,name=data.get("name") or key,items=references.get(key,[]),
            paths={k:v if hashes[k] else "" for k,v in paths.items()},hashes=hashes,
            version=design.get("version"),gpt=design.get("generator")=="GPT",approved=approved,inventory=inventoried,
            device_verified=bool(cur and device and build and build==data.get("build") and
                        cur not in (hashes["target"],hashes["original"]) and seen.get(cur)==key),
            status=status,issues=problems,review_key=review_key,review=review,next=data.get("next")))
    inventory = not issues and all(x["inventory"] for x in rows)
    ready = inventory and all(not x["issues"] for x in rows)
    return {"rows":rows,"issues":issues,"build":build,"scope":settings.get("scope"),
            "inventory":inventory,"ready":ready,"signature":digest([settings,rows,issues])}


def verify_html(root, report):
    path=Path(root)/"index.html"
    try:
        with path.open("rb") as f:
            header=f.read(2048)
        return (b'content="' + report["signature"].encode() + b'"') in header
    except OSError:
        return False
