"""增量验收执行器。开发的单点测试和交付时的浏览器操作分别签收。"""

import asyncio
import hashlib
import json
import re
import time
from pathlib import Path
from uuid import uuid4

from app.services.workflow import import_runtime, recovery_motion, recovery_scope
from app.services.workflow.publishing import build_manifest
from app.services.workflow.recovery_validation import probe_evidence, same_smoke
from app.services.workflow.validation import attempt_validations, checked_same_build
from app.services.workflow.validation_inputs import record_source_fingerprint
from app.services.workflow.workspace import fingerprint_snapshot, source_snapshot
from app.services.workflow.package_audit import requires_ad_cleanup


def motion_plan(workspace: Path, run: dict, *, focus: list[str] | None = None, implemented: bool = True):
    """调度、报告和开发工具共用一个范围计算入口。"""
    rows = recovery_motion.inventory(workspace, import_runtime.import_record(workspace))
    groups, plan = recovery_motion.read_plan(workspace, rows, implemented=implemented)
    return groups, recovery_motion.scoped_plan(workspace, run, groups, plan, rows, focus=focus, implemented=implemented)


def smoke_actions(workspace: Path, given: dict | None, action_type) -> dict | None:
    """动作文件也须经同一结构校验。无可见文本的画布可由沙箱内的场景脚本断言。"""
    file = import_runtime.plain_path(workspace, "tests/smoke.json")
    script = import_runtime.plain_path(workspace, "tests/smoke.mjs")
    if given is not None and (file.is_file() or script.is_file()):
        raise ValueError("项目已有双端简测脚本，不能用临时动作替代。请省略 actions_by_view")
    if given is None and file.is_file():
        if file.stat().st_size > 65536:
            raise ValueError("双端操作清单过大")
        given = json.loads(file.read_bytes())
    if given is None and script.is_file():
        return None
    if not isinstance(given, dict) or set(given) != {"desktop", "mobile"}:
        raise ValueError("请提供 tests/smoke.mjs 或 tests/smoke.json，旧工程也可传 actions_by_view 双端动作")
    result = {}
    for view, raw in given.items():
        if not isinstance(raw, list) or not 2 <= len(raw) <= 24:
            raise ValueError(f"{view} 需要 2–24 个动作")
        steps = [action_type.model_validate(step) for step in raw]
        first = next((i for i, step in enumerate(steps) if step.action in {"tap", "press", "swipe"}), None)
        if (steps[0].action != "observe" or first is None
                or not any((s.expect_text or "").strip() for s in steps[first:])):
            raise ValueError(f"{view} 先 observe，再实际操作并用 expect_text 断言进展。纯画布请使用 tests/smoke.mjs")
        if view == "mobile" and not any(step.action in {"tap", "swipe"} for step in steps):
            raise ValueError("手机视口需包含点击或滑动")
        result[view] = [step.model_dump() for step in steps]
    return result


async def ensure_browser(workspace: Path) -> None:
    """只在确实需要浏览器且本地缺少固定依赖时安装。"""
    package = import_runtime.plain_path(workspace, ".game-agent/browser/node_modules/playwright/package.json")
    if (package.is_file() and package.with_name("index.mjs").is_file()
            and json.loads(package.read_bytes()).get("version") == "1.63.0"):
        return
    result = await import_runtime.prepare_browser(workspace)
    if result["exit_code"]:
        raise ValueError("浏览器依赖安装失败 " + result["output"][-600:])


async def _smoke(workspace: Path, run: dict, actions: dict | None, manifest: dict, timeout: int, emit) -> dict:
    """一次启动浏览器，分别签收两套独立输入和截图，原工程长回归仅完整模式执行。"""
    await ensure_browser(workspace)
    if run.get("validation_mode") == "full":
        regression = await import_runtime.execute(workspace, ["node", "scripts/import-check.mjs"], timeout=timeout)
        if regression["exit_code"]:
            return regression
    dirs = {v: "evidence/gameplay/" + uuid4().hex for v in ("desktop", "mobile")}
    plan = {"mode": "recovery-smoke", "entry": "index.html", "directories": dirs,
            "renderer": run.get("h5_base", {}).get("renderer", "canvas")}
    if requires_ad_cleanup(run):
        plan["requireAdFree"] = True
    if actions:
        plan["actionsByView"] = actions
    result = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs", json.dumps(plan)],
                                          timeout=timeout)
    result.update(directories=dirs, browser_exit_code=result["exit_code"], changed_paths=["evidence/import-browser.json"])
    if result["exit_code"]:
        return result
    record = import_runtime.import_record(workspace)
    files = {}
    for viewport, directory in dirs.items():
        path = directory + "/report.json"
        raw = import_runtime.plain_path(workspace, path).read_bytes()
        report = json.loads(raw)
        inputs = [a["action"] for a in report["actions"] if a["action"] in {"tap", "press", "swipe"}]
        evidence = await asyncio.to_thread(probe_evidence, workspace, run, directory, record, manifest)
        files[path] = hashlib.sha256(raw).hexdigest()
        files.update(evidence["screenshots"])
        result["changed_paths"].extend([directory + "/report.json", *evidence["screenshots"]])
        if not report.get("passed") or not inputs or evidence["missing"]:
            raise ValueError(f"{viewport} 缺少有效操作证据 " + "、".join(evidence["missing"]))
        emit("import_gameplay_probed", "已核对独立视口的真实操作和局内贴图", {
            "entry": "index.html", "directory": directory, "viewport": viewport, "exit_code": 0,
            "player_inputs": inputs, "attempt": run.get("attempt", 1), "recovery_evidence": evidence,
        })
    report = import_runtime.plain_path(workspace, "evidence/import-browser.json")
    result["browser_report_sha256"] = hashlib.sha256(report.read_bytes()).hexdigest()
    result["evidence_files"] = {**files, "evidence/import-browser.json": result["browser_report_sha256"]}
    return result


def compact(result: dict) -> dict:
    """模型只需看到结论、变更范围和首个问题，完整回执留在事件流。"""
    data = {k: result[k] for k in ("command", "exit_code", "directories", "cases", "reason", "duration_ms",
                                  "build_sha256", "reused") if k in result}
    if result["exit_code"]:
        output = result.get("output", "")
        failure = re.search(r"(?m)^not ok ", output)
        data["output"] = output[failure.start():failure.start()+1800] if failure else output[-1800:]
    return data


def _current(receipt: dict, before: str, key: str) -> bool:
    return (receipt.get("exit_code") == 0 and receipt.get("scope_sha256") == key
            and receipt.get("source_before") == receipt.get("source_after") == before)


def pending_tests(run: dict, source: str) -> set[str]:
    """同一版上后来失败的单点不能被此前成功的整组回执覆盖。重验成功后只清除对应文件。"""
    failed = set()
    for event in run["events"]:
        item = event["data"]
        if (event["type"] != "validation_completed" or item.get("command") not in {"import:test", "import:focus"}
                or item.get("attempt") != run.get("attempt", 1) or item.get("source_before") != source):
            continue
        if item.get("exit_code") == 0 and item.get("source_after") == source:
            failed.difference_update(item["cases"])
        else:
            failed.update(item["cases"])
    return failed


async def validate(workspace: Path, load_run, emit, manifest_dir: Path | None, action: str,
                   timeout: int, cases: list[str] | None, actions_by_view: dict | None, action_type) -> str:
    """只有相同尝试、源码、范围和构建的成功记录可复用；失败不会回退到旧成功。"""
    run = load_run()
    if action not in ({"build", "test"} if run["stage"] == "code" else {"build", "check"}):
        raise ValueError("开发仅使用 build/test，独立测试使用 check，默认自动核对构建")
    if (cases is not None and action != "test") or (actions_by_view is not None and action != "check"):
        raise ValueError("cases 只用于 test，actions_by_view 只用于 check")
    timeout = min(max(timeout, 1), 600)
    selected, actions, scope = [], None, {}
    command = "import:" + action
    if action == "test":
        # 已完成的单点可以先测。其余已规划的实现或测试文件在正式交接时才必须全部存在。
        _, plan = await asyncio.to_thread(motion_plan, workspace, run, implemented=cases is None)
        scope = plan["scope"]
        entries = await asyncio.to_thread(source_snapshot, workspace)
        selected = recovery_scope.selected_cases(scope, entries, cases)
        if selected != scope["cases"]:
            command = "import:focus"
    if action == "check":
        actions = smoke_actions(workspace, actions_by_view, action_type)
        # 校验阶段复用已确认构建字节。丢失、已改变或补测脚本变化时，自动暂存当前源码。
        await validate(workspace, load_run, emit, manifest_dir, "build", timeout, None, None, action_type)
        run = load_run()
        if attempt_validations(run)["import:build"]["exit_code"]:
            raise ValueError("暂存失败，请检查 import:build 的首个错误")
    key = fingerprint_snapshot({"policy": run["validation_policy"], "command": command,
                                "mode": run.get("validation_mode"), "actions": actions, "cases": selected})
    before = await asyncio.to_thread(record_source_fingerprint, workspace, manifest_dir)
    prior = attempt_validations(run).get(command, {})
    if command == "import:focus":
        # A、B 两组交替调试时，B 成功不应挤掉 A 的记录。整组门禁仍只接受最后一次正式回执。
        prior = next((e["data"] for e in reversed(run["events"]) if e["type"] == "validation_completed"
                      and e["data"].get("attempt") == run.get("attempt", 1)
                      and e["data"].get("scope_sha256") == key), {})
    stable = _current(prior, before, key)
    if action == "test" and stable and pending_tests(run, before).intersection(selected):
        stable = False
    if action in {"build", "check"} and stable:
        try:
            actual = await asyncio.to_thread(build_manifest, workspace, validate_links=False)
            stable = checked_same_build(prior, actual["sha256"])
            if action == "check":
                stable = stable and await asyncio.to_thread(same_smoke, workspace, prior)
        except (ValueError, OSError):
            stable = False
    if stable:
        emit("validation_reused", "同一尝试已验证相同范围和版本", {"command": command, "attempt": run.get("attempt", 1)})
        return json.dumps(compact({**prior, "reused": True}), ensure_ascii=False)

    started = time.monotonic()
    emit("validation_started", "开始增量验证", {"command": command, "attempt": run.get("attempt", 1), "cases": selected})
    try:
        if action == "build":
            # 测试目录在暂存时排除。scripts 下还可能有游戏依赖，只排除验收新增的辅助脚本。
            exclude = set()
            if run["stage"] == "test":
                exclude = {e["data"]["path"] for e in run["events"] if e["type"] == "file_written"
                           and e["data"].get("path", "").startswith("scripts/")
                           and e["data"]["path"] not in run.get("initial_snapshot", {})}
            from app.services.workflow.package_optimizer import stage_for_run
            staging = await asyncio.to_thread(stage_for_run, workspace, run, recovery_build=True, exclude_paths=exclude)
            manifest = await asyncio.to_thread(build_manifest, workspace)
            result = {"exit_code": 0, "staging": staging, "build_sha256": manifest["sha256"]}
        elif action == "test":
            if any(recovery_scope.uses_browser(workspace / p) for p in selected):
                await ensure_browser(workspace)
            result = await import_runtime.execute(workspace, ["node", "--test", *selected], timeout=timeout)
            if not result["exit_code"] and re.search(r"(?m)^# (?:tests|pass) 0\s*$", result["output"]):
                result.update(exit_code=1, output="没有实际通过的用例，请补充有效断言")
        else:
            manifest = await asyncio.to_thread(build_manifest, workspace)
            if not checked_same_build(attempt_validations(run)["import:build"], manifest["sha256"]):
                raise ValueError("暂存结果已变化，请重试双端简测")
            result = await _smoke(workspace, run, actions, manifest, timeout, emit)
            if not result["exit_code"]:
                after_build = await asyncio.to_thread(build_manifest, workspace, validate_links=False)
                if after_build["sha256"] != manifest["sha256"]:
                    raise ValueError("浏览器操作期间构建已改变")
                result["build_sha256"] = manifest["sha256"]
    except (ValueError, OSError, TimeoutError, KeyError) as error:
        result = {"exit_code": 1, "output": str(error) or "验证超时"}
    after = await asyncio.to_thread(record_source_fingerprint, workspace, manifest_dir)
    if before != after:
        result.update(exit_code=1, output="验证期间源码发生变化，请重新核对变更")
    result.update(command=command, attempt=run.get("attempt", 1), source_before=before, source_after=after,
                  cases=selected, reason=scope.get("reason", "双端简测" if action == "check" else "构建"),
                  scope_sha256=key, duration_ms=round((time.monotonic()-started)*1000))
    emit("validation_completed", "增量验证通过" if not result["exit_code"] else "增量验证未通过", result)
    return json.dumps(compact(result), ensure_ascii=False)
