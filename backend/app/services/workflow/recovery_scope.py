"""恢复工程按本轮实际变更、功能映射与已知缺陷选择用例。"""

import re
from pathlib import Path

from app.services.workflow.workspace import source_snapshot

POLICY = "incremental-v1"
_TEST = re.compile(r"(?:tests?/)?[\w./-]+\.test\.(?:cjs|js|mjs)$")
_SHARED = re.compile(r"(?:^|[/_.-])(?:core|engine|adapter[s]?|bridge|session|storage|save|input|rules?|assets?|loader|runtime|state|clock|physics|entry|persistence)(?:[/_.-]|$)", re.I)


def enabled(run: dict) -> bool:
    return run.get("validation_policy") == POLICY


def requested_modes(brief: str | dict) -> tuple[str, str]:
    """链接请求可能在创建后直接开始。仅明确要求全量时扩大对应范围，禁止项不触发。"""
    text = brief if isinstance(brief, str) else "，".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    clauses = re.split(r"[，。；,;\n]", re.sub(r"https?://[^\s，。]+", "", text))
    positive = "，".join(c for c in clauses if not re.search(
        r"不必|不要|不用|不需|无需|禁止|别|避免|跳过|暂不|不做|不跑|是否|能否|如果|\bwithout\b|\bno\b", c, re.I))
    functional = re.search(r"全量(?:功能)?(?:回归|测试)|完整(?:功能)?回归|\bfull regression\b", positive, re.I)
    motion = not re.search(r"抽查|抽样|抽测", positive) and re.search(
        r"(?:逐项|全量|全部)(?:对照|验收|验证|核对|检查)(?:所有|的)?(?:动画|动效|特效|表现)|"
        r"(?:动画|动效|特效|表现)(?:都|要|全部)?(?:逐项|全量)(?:对照|验收|核对|检查)", positive)
    return ("full" if functional else "auto", "full" if motion else "sample")


def last_event(run: dict, kind: str) -> dict:
    """应用内工具事件由服务端发出，排除上一次尝试和模型正文。"""
    return next((e["data"] for e in reversed(run.get("events", []))
                 if e["type"] == kind and e["data"].get("attempt", 1) == run.get("attempt", 1)), {})


def _test_path(name: str) -> bool:
    return bool(_TEST.fullmatch(name) and not name.startswith((".", "/", "-")) and ".." not in Path(name).parts)


def _support(name: str) -> bool:
    return name.startswith(("tests/", "test/")) or _test_path(name) or name in {
        "scripts/import-check.mjs", "scripts/motion-check.mjs"}


def changed_paths(workspace: Path, run: dict, inputs: dict) -> set[str]:
    """相比本轮实际起点统计实现变化，原始导入和模板的来源记录仍完整保留。"""
    before = run.get("initial_game_files", {})
    if not (run.get("revision_brief") or run.get("repair")) and run.get("h5_base", {}).get("sha256"):
        from app.services.workflow.h5_base import template_hashes
        before = {**before, **template_hashes(workspace, run["h5_base"])}
    return {p for p in before.keys() | inputs.keys() if before.get(p) != inputs.get(p)}


def validate_links(group: dict, key: str, workspace: Path, implemented: bool) -> None:
    """关联项只能指向工作区相对路径，无法执行的单测不得作为覆盖依据。"""
    for field in ("resources", "tests"):
        paths = group.get(field, [])
        if not isinstance(paths, list) or len(paths) > 200:
            raise ValueError(f"{key} 的 {field} 应为路径数组")
        for name in paths:
            if (not isinstance(name, str) or not name or name.startswith(("/", ".")) or "\\" in name
                    or ".." in Path(name).parts or Path(name).as_posix() != name
                    or (field == "tests" and not _test_path(name))):
                if field == "tests":
                    raise ValueError(f"{key} 的 tests 只填单测路径，如 tests/guide.test.mjs。"
                                     "请移除 smoke.mjs 和 motion-check.mjs，浏览器脚本由独立验收执行")
                raise ValueError(f"{key} 的 {field} 路径不合法")
            if implemented and not (workspace / name).is_file():
                raise ValueError(f"{key} 映射文件不存在 {name}")


def scope_for(workspace: Path, run: dict, groups: dict, *, focus: list[str] | None = None,
              inputs: dict | None = None) -> dict:
    """测试继承开发交接差异，不能用测试开始时的零差异覆盖上游范围。"""
    active = {k: g for k, g in groups.items() if "outside" not in g}
    selection = last_event(run, "original_motion_planned")
    current_focus = selection.get("requested_focus", []) if focus is None else focus
    required = list(dict.fromkeys([*run.get("defects", []), *current_focus]))
    if not set(required) <= active.keys():
        raise ValueError("请保留已知缺陷并仅选择计划中可执行的场景 " + "、".join(sorted(set(required)-active.keys())))
    if run["stage"] == "test":
        scope = dict(run["change_scope"])
        scope["focus"] = list(dict.fromkeys([*scope["focus"], *required]))
        if not set(scope["focus"]) <= active.keys():
            raise ValueError("开发交接的动效场景已变化")
        return scope

    inputs = source_snapshot(workspace) if inputs is None else inputs
    initial = not run.get("revision_brief") and not run.get("repair")
    changed = changed_paths(workspace, run, inputs)
    runtime = {p for p in changed if not _support(p)}
    shared = any(_SHARED.search(p) for p in runtime if Path(p).suffix in {".js", ".mjs", ".cjs", ".json", ".ts"})
    full = run.get("validation_mode") == "full"
    tests = {p for p in inputs if _test_path(p)}
    affected = tests & changed
    # 源码修正后旧的失败指纹已经失效，但失败用例仍须在本轮最终版本上通过。
    # 保留本次尝试失败过的文件，避免刚通过的复测反而使交接范围收缩。
    for event in run.get("events", []):
        item = event["data"]
        if (event["type"] == "validation_completed" and item.get("command") in {"import:focus", "import:test"}
                and item.get("attempt") == run.get("attempt", 1) and item.get("exit_code")):
            affected.update(tests.intersection(item.get("cases", [])))
    mapped_paths = set()
    owners: dict[str, set[str]] = {}
    for key, group in active.items():
        owners.setdefault(group["file"], set()).add(key)
        resources = set(group.get("resources", []))
        mapped_paths.update(resources)
        if not initial and resources & runtime:
            required.append(key)
    # 逐一识别共享入口，其他资源的映射不能替一个未定位的共享脚本缩小范围。
    for name, keys in owners.items():
        if len(keys) == 1 or keys.intersection(current_focus):
            mapped_paths.add(name)
        if not initial and name in runtime and len(keys) == 1:
            required.extend(keys)
    removed_tests = any(_test_path(p) for p in changed - inputs.keys())
    unknown = bool(runtime - mapped_paths or (runtime and not required) or removed_tests)
    risk = full or shared or unknown
    for key in dict.fromkeys(required):
        affected.update(t for t in active[key].get("tests", []) if t in tests)
    tests_only = not runtime and not removed_tests and bool(changed) and not bool(
        {"tests/motion-plan.json", "scripts/motion-check.mjs"} & changed)
    if full or (risk and not initial):
        affected = tests
    elif initial or not affected:
        # 未标注的旧工程先回退到纯规则测试，避免单测中嵌套的浏览器回归重复执行。
        affected.update(p for p in tests if not uses_browser(workspace / p))
        if not affected:
            affected = tests
    reason = ("用户指定完整回归" if full else "首次实现" if initial else "公共模块" if shared else
              "存在未定位的改动" if unknown else "仅测试文件" if tests_only else "关联场景")
    return {"paths": sorted(changed), "focus": list(dict.fromkeys(required)), "cases": sorted(affected),
            "reason": reason, "risk": risk, "initial": initial, "tests_only": tests_only}


def uses_browser(path: Path) -> bool:
    with path.open("rb") as source:
        return bool(re.search(rb"playwright|puppeteer|chromium\.launch|\.game-agent/browser", source.read(65536)))


def selected_cases(scope: dict, inputs: dict, cases: list[str] | None) -> list[str]:
    """开发可按文件快速探测，任意子集不会签发完整阶段回执。"""
    selected = sorted(set(scope["cases"] if cases is None else cases))
    if not selected or any(not _test_path(p) or p not in inputs for p in selected):
        raise ValueError("请提供真实的 tests/*.test.mjs 测试文件并至少执行一项用例")
    return selected
