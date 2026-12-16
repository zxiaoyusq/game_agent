"""由平台生成恢复交付报告。模型只提交本次观察、差异和待修问题。"""

import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

from app.services.workflow import import_runtime, recovery_checks, recovery_motion, recovery_scope
from app.services.workflow.recovery_validation import same_smoke
from app.services.workflow.validation import attempt_validations, verify_validation_evidence
from app.services.workflow.workspace import fingerprint_snapshot, source_fingerprint


def _write(workspace: Path, name: str, content: str) -> str:
    target = import_runtime.plain_path(workspace, name)
    target.parent.mkdir(exist_ok=True)
    data = content.encode()
    with NamedTemporaryFile(dir=target.parent, delete_on_close=False) as temporary:
        temporary.write(data)
        temporary.close()
        Path(temporary.name).replace(target)
    return hashlib.sha256(data).hexdigest()


def _json(value) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def _verification_key(run: dict, plan: dict) -> str:
    """签收本轮范围及实际回执。签收后调整抽查范围或替换测试结果都要更新报告。"""
    receipts = attempt_validations(run)
    motion = recovery_scope.last_event(run, "original_motion_probed")
    checks = [{field: item.get(field) for field in (
        "command", "scope_sha256", "exit_code", "source_after", "build_sha256", "directories", "browser_report_sha256"
    )} for item in receipts.values() if item["command"] != "import:focus"]
    return fingerprint_snapshot({"plan": plan, "checks": checks, "motion": motion.get("directory")})


def save_review(workspace: Path, run: dict, emit, summary: str, verdict: str, comparisons: dict | None,
                defects: list[str] | None) -> dict:
    """缺陷退回无需跑完剩余检查。通过结论只能绑定当前输入和成功验证回执。"""
    stage = run["stage"]
    if not summary.strip() or any(line.strip().startswith("验收结论=") for line in summary.splitlines()):
        raise ValueError("请提供本次观察和限制，结论由系统单列")
    defects = list(dict.fromkeys(defects or []))
    if (verdict == "REPAIR" and stage != "test") or (verdict == "PASS" and defects):
        raise ValueError("仅独立测试可退回开发，有缺陷时不能提交通过")
    groups, plan = recovery_checks.motion_plan(workspace, run)
    scope = plan["scope"]
    selected = plan["keys"] if stage == "test" else []
    if any(k not in groups or "outside" in groups[k] for k in defects):
        raise ValueError("缺陷编号须为可复验的场景 key")
    receipts = attempt_validations(run)
    review = {}
    if verdict == "PASS":
        # 让执行者在本次工具调用中看到可修正的错误，避免交付时才触发整轮恢复。
        if run.get("h5_base", {}).get("sha256"):
            from app.services.workflow.h5_base import verify_entry
            verify_entry(workspace, run["h5_base"])
        planned = recovery_scope.last_event(run, "original_motion_planned")
        if planned.get("plan_sha256") != plan["plan_sha256"]:
            raise ValueError("请先用 check_motion_plan 核对最终映射")
        verify_validation_evidence(run, workspace)
        if stage == "code":
            if plan["keys"] and not import_runtime.plain_path(workspace, "scripts/motion-check.mjs").is_file():
                raise ValueError("抽查需要 scripts/motion-check.mjs，请在交接前补齐场景脚本")
            if receipts["import:test"].get("cases") != scope["cases"]:
                raise ValueError("最终测试范围已改变，请执行不带 cases 的 test")
            if failed := recovery_checks.pending_tests(run, receipts["import:test"]["source_after"]):
                raise ValueError("仍有未通过的单点测试 " + "、".join(sorted(failed)))
        if stage == "test":
            if not same_smoke(workspace, receipts["import:check"]):
                raise ValueError("双端简测记录已改变，请重新执行 check")
            comparisons = comparisons or {}
            if set(comparisons) != set(selected) or any(not v.strip() for v in comparisons.values()):
                raise ValueError("请仅提交已抽查场景的实际对照结论 " + "、".join(selected))
            review = {key: {"status": "pass", "comparison": comparisons[key]} for key in selected}
            review.update({k: {"status": "excluded", "comparison": groups[k]["reason"]} for k in plan["outside"]})
    origin = run["source_import"]["origin"]["recovery"]
    motion = recovery_scope.last_event(run, "original_motion_probed")
    if stage == "test" and verdict == "PASS" and selected:
        if (motion.get("plan") != plan or motion.get("exit_code") != 0
                or motion.get("build_sha256") != receipts["import:check"].get("build_sha256")):
            raise ValueError("请先对本次抽查范围执行 probe_original_motion 并核对代表帧")
    # 报告包含失败重试与单点排查的时间，避免只计算最后通过的一次而低估耗时。
    checks = [{key: e["data"][key] for key in ("command", "exit_code", "duration_ms", "cases", "reason", "directories")
               if key in e["data"]} for e in run["events"] if e["type"] == "validation_completed"
              and e["data"].get("attempt") == run.get("attempt", 1)]
    motion_ms = sum(e["data"].get("duration_ms", 0) for e in run["events"]
                    if e["type"] == "original_motion_probed" and e["data"].get("attempt") == run.get("attempt", 1))
    build = receipts.get("import:build", {}).get("build_sha256")
    data = {"run_id": run["id"], "stage": stage, "verdict": verdict, "summary": summary.strip(),
            "source": {k: origin[k] for k in ("source_engine", "title", "version", "runtime_sha256", "package_sha256") if k in origin},
            "base": run.get("h5_base", {}), "policy": run["validation_policy"], "mode": run.get("validation_mode", "auto"),
            "scope": scope, "checks": checks, "build_sha256": build, "source_sha256": source_fingerprint(workspace),
            "defects": defects, "motion": {"total": plan["total"], "selected": selected, "duration_ms": motion_ms,
                                          "unsampled": plan.get("unsampled", []), "outside": plan["outside"],
                                          "evidence": motion.get("directory")}}
    base = data["base"]
    assets = json.loads(import_runtime.plain_path(workspace, "workflow/art-manifest.json").read_bytes())["assets"]
    data["art_count"] = len(assets)
    public = {"verdict": verdict, "reason": scope["reason"], "changed": len(scope["paths"]), "cases": scope["cases"],
              "samples": selected, "unsampled_count": len(plan.get("unsampled", [])), "defects": defects,
              "elapsed_ms": sum(c.get("duration_ms", 0) for c in checks) + motion_ms}
    data["elapsed_ms"] = public["elapsed_ms"]
    lines = ["# H5 工程" + ("开发交接" if stage == "code" else "独立验收"), "", "验收结论=" + verdict, "",
             summary.strip(), "", "## 本次范围", "", f"- 原版 {origin.get('title', '')} {origin.get('version', '')}",
             f"- 运行包 `{origin.get('runtime_sha256')}`", f"- 恢复包 `{origin.get('package_sha256')}`",
             f"- 工程基线 {base.get('renderer', '沿用原工程')} {base.get('version', '')}",
             f"- 本轮变更 {len(scope['paths'])} 个文件，美术清单 {len(assets)} 项。{scope['reason']}。",
             "- " + ("、".join(scope["paths"][:20]) or "没有文件变更"),
             f"- 暂存构建 `{build or '未完成'}`", "", "## 验证记录", ""]
    for item in checks:
        lines.append(f"- {item['command']} 退出码 {item['exit_code']}，耗时 {item.get('duration_ms', 0)} 毫秒。"
                     + "、".join(item.get("cases", [])))
        for view, directory in item.get("directories", {}).items():
            lines.append(f"  - {view} 见 `{directory}/report.json`")
    lines += ["", f"验证合计 {public['elapsed_ms']} 毫秒，含动效取证 {motion_ms} 毫秒。",
              f"原版线索 {plan['total']} 项，映射 {len(groups)} 个场景。"]
    if stage == "code":
        lines += ["待独立抽查 " + ("、".join(plan["keys"]) or "无动效改动")]
    else:
        lines += ["本轮选中 " + ("、".join(selected) or "无"), "未抽查 " + ("、".join(plan.get("unsampled", [])) or "无"),
                  "不适用 " + ("、".join(plan["outside"]) or "无")]
        if motion.get("directory"):
            lines.append(f"动效记录见 `{motion['directory']}/report.json`")
        if defects:
            lines.append("退回后必须复验 " + "、".join(defects))
        if verdict == "PASS":
            lines += ["", "经平台最终校验后交付运行包 `releases/game-h5.zip` 和工程包 `releases/modified-project.zip`。"]
    files = {f"workflow/{stage}.md": "\n".join(lines) + "\n", f"workflow/{stage}-validation.json": _json(data)}
    if stage == "test" and verdict == "PASS":
        files[recovery_motion.REVIEW] = _json(review)
    hashes = {path: _write(workspace, path, content) for path, content in files.items()}
    emit("recovery_review_saved", "已根据本轮回执生成报告", {"attempt": run.get("attempt", 1),
         "hashes": hashes, "verdict": verdict, "defects": defects, "scope": scope,
         "source": data["source_sha256"], "verification": _verification_key(run, plan), "summary": public})
    return {**public, "paths": list(hashes)}


def verify_review(workspace: Path, run: dict) -> None:
    """交付前再验模型观察所绑定的源码和实际落盘报告。"""
    report = recovery_scope.last_event(run, "recovery_review_saved")
    if report.get("verdict") != "PASS" or report["source"] != source_fingerprint(workspace):
        raise ValueError("请为当前版本调用 submit_recovery_review 提交本轮结论")
    _, plan = recovery_checks.motion_plan(workspace, run)
    if report.get("verification") != _verification_key(run, plan) or recovery_checks.pending_tests(run, report["source"]):
        raise ValueError("验收范围或验证结果已改变，请复核并重新提交")
    for path, digest in report["hashes"].items():
        if hashlib.sha256(import_runtime.plain_path(workspace, path).read_bytes()).hexdigest() != digest:
            raise ValueError("报告签收后已变化，请重新提交 " + path)
