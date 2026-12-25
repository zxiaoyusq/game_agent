"""同一个输入、验收器与预算跑九组对照。重复时轮换顺序，组与组之间绝不并发。"""

from datetime import datetime, timezone
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
import platform
from tempfile import TemporaryDirectory

from app.services.workflow import agent_runner, import_runtime, interpreter
from . import cases, harness, view
from .metrics import digest


def schedule(repeats):
    for n in range(repeats):
        for i, case in enumerate(cases.CASES):
            offset = (n + i) % len(harness.MODES)
            for count in harness.MODES[offset:] + harness.MODES[:offset]:
                yield case, count, n + 1


def fingerprints():
    """工作树可能有未提交的框架修改，哈希实际执行源码，不使用分支名替代。"""
    folder = Path(__file__).resolve().parent
    backend = folder.parents[1]
    paths = [*folder.glob("*.py"), *(backend / "app/services/workflow").glob("*.py"),
             backend / "app/providers/llm.py", backend / "app/config.py"]
    return {str(p.relative_to(backend)): sha256(p.read_bytes()).hexdigest() for p in sorted(paths)}


def check_inputs(meta, rows):
    """每类任务固定模型、指令、权限、解释器和技能。主图与子图各自在不同组间比较工具定义。"""
    errors, seen = [], {}
    for row in rows:
        case, agents = row["case"], row["agents"]
        spec = row["spec"]
        if row["snapshot"] != meta["snapshot"] or spec["model"] != meta["model"]:
            errors.append(f"{case} 的模型或工程快照不一致")
        common = {key: value for key, value in spec.items() if key != "strategy"}
        checks = {(case, "固定条件"): digest(common), (agents, "分组指令"): spec["strategy"]}
        checks.update({(case, role): value for role, value in row["tool_schemas"].items()})
        for span in row["spans"]:
            if actual := span.get("response_model"):
                if seen.setdefault("response_model", actual) != actual:
                    errors.append("供应商回报的实际模型发生变化")
        for key, value in checks.items():
            if seen.setdefault(key, value) != value:
                errors.append(f"{case} 的 {key[1]} 发生漂移")
    return sorted(set(errors))


def matches(row):
    """异常轮必须命中对应原因，不能因其它故障碰巧失败就算回归通过。"""
    if row["status"] != row["expected"]:
        return False
    message = " ".join(row["errors"])
    match row["fault"]:
        case "retry":
            return row["model_retries"] == 1
        case "tool_retry":
            return row["tool_retries"] == row["tool_errors"] == 1
        case "conflict":
            return row["tool_errors"] == 1 and len(row["files"]) == 3 and "level-3.json" in message
        case "forbidden":
            return "超出任务路径" in message and all(f["path"].startswith("levels/") for f in row["files"])
        case "tamper":
            return any(not f["matched"] for f in row["files"]) and "缺少匹配" in message
        case "wrong_answer":
            return "清单的字段" in message
        case "budget":
            return row["model_calls"] == row["limit"] and row["task_calls"] == 4 and "共享预算" in message
        case _:
            return row["fault"] is None


async def preflight():
    if not interpreter.available():
        raise RuntimeError("需要安装工程所用的 QuickJS 依赖")
    # 付费前也先验证沙箱。不能隔离时停止，不降级到宿主机运行模型输出。
    with TemporaryDirectory() as root:
        command = import_runtime.sandbox_command(Path(root), ["--remount-ro", "/workspace", "node", "--version"])
        result = await import_runtime.execute_sandbox(command, timeout=5)
        if result["exit_code"] != 0:
            raise RuntimeError("无法在隔离环境启动 Node")
        return result["output"].strip()


async def evaluate(args, out: Path):
    node = await preflight()
    agent_runner.register_profiles()
    paid = None
    if args.mode == "live":
        from .provider import PaidSession
        paid = PaidSession(approved=args.approve_paid, model=args.model, maximum=args.max_api_calls,
                           output=args.max_output_tokens, timeout=args.timeout)
    try:
        return await _run(args, out, node, paid)
    finally:
        if paid:
            await paid.http.aclose()


async def _run(args, out, node, paid):
    from . import report

    sources = fingerprints()
    versions = {name: version(name) for name in
                ("deepagents", "langchain", "langchain-core", "langgraph", "langchain-quickjs")}
    meta = dict(mode=args.mode, model=paid.model if paid else "scripted-v1", repeats=args.repeats,
                latency_ms=args.latency_ms, timeout=args.timeout, max_calls=args.max_calls,
                max_api_calls=args.max_api_calls, max_output_tokens=args.max_output_tokens,
                versions={**versions, "python": platform.python_version(), "node": node},
                started=datetime.now(timezone.utc).isoformat(), source_hash=digest(sources),
                criteria=sources["scripts/agent_bench/cases.py"], warmups=0 if paid else len(cases.CASES))
    rows = []
    data = dict(meta=meta, runs=rows, sources=sources)
    with TemporaryDirectory(prefix="agent-bench-source-") as root:
        base = Path(root)
        cases.prepare(base)
        data["input_files"] = harness.snapshot(base)
        meta["snapshot"] = digest(data["input_files"])
        if not paid:
            for case in cases.CASES:
                warm = await harness.trial(base, case, 0, 0, latency_ms=0)
                if warm["status"] != "pass":
                    raise RuntimeError(f"{case} 离线预热失败")
        plan = [(c, a, n, None, "pass") for c, a, n in schedule(args.repeats)]
        if not paid:
            plan.extend((c, a, 1, fault, expected) for c, a, fault, expected in harness.FAULTS)
        for case, count, n, fault, expected in plan:
            row = await harness.trial(base, case, count, n, paid=paid, latency_ms=args.latency_ms,
                                      limit=args.max_calls, timeout=args.timeout, fault=fault, expected=expected)
            row["matched_expectation"] = matches(row)
            rows.append(row)
            print(f"{len(rows):02}/{len(plan)} {case} · 子图 {count} · {fault or '常规'} · "
                  f"{row['status']} · {row['wall_ms']:.1f} 毫秒", flush=True)
            if paid:
                # 真模型每轮都保存已消费的调用，出现环境异常就停止后续开销。
                (out / "runs.json").write_text(json.dumps(data, ensure_ascii=False))
                if row["status"] == "invalid" or check_inputs(meta, rows):
                    break
        errors = check_inputs(meta, rows)
        if meta["snapshot"] != digest(harness.snapshot(base)):
            errors.append("母本有改动")
    if sources != fingerprints():
        errors.append("评测期间源码有改动")
    meta.update(errors=errors, api_calls=paid.calls if paid else 0, complete=len(plan) == len(rows))
    meta["passed"] = meta["complete"] and not errors and all(row["matched_expectation"] for row in rows)
    if not paid:
        meta["forecast"] = report.forecast(data)
    (out / "runs.json").write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    (out / "report.md").write_text(report.render(data))
    (out / "report.html").write_text(view.render(data))
    return meta["passed"]
