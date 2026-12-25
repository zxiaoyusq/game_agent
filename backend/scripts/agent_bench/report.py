"""把同一份原始数据整理为 Markdown 对照报告，缺少的供应商用量保持未知。"""

from math import ceil
from statistics import median

NAMES = {"inventory": "只读盘点", "levels": "关卡修改", "modules": "独立开发"}
FAULTS = {"retry": "模型超时，重试一次", "tool_retry": "读取中断，同参数重试",
          "conflict": "两子图基于同一旧版本修改第一关", "forbidden": "尝试越权写清单",
          "tamper": "写入后追加换行", "wrong_answer": "返回错误清单", "budget": "四路共用 4 次推理额度"}
STATUS = {"pass": "通过", "fail": "拒收", "invalid": "无效"}


def _groups(rows):
    for case in NAMES:
        for count in (0, 2, 4):
            group = [r for r in rows if not r["fault"] and r["case"] == case and r["agents"] == count]
            yield case, count, group, [r for r in group if r["status"] == "pass"]


def forecast(data):
    """仅在九组均有成功样本时，按各组中位数合计一轮预估，不把失败轮和注入重试当作正常用量。"""
    inputs = outputs = calls = 0
    if data["meta"]["errors"]:
        return None
    for _, _, _, passed in _groups(data["runs"]):
        if not passed:
            return None
        inputs += median(r["estimated"]["input_tokens"] for r in passed)
        outputs += median(r["estimated"]["output_tokens"] for r in passed)
        calls += median(r["model_calls"] for r in passed)
    return dict(calls=ceil(calls), input=ceil(inputs), output=ceil(outputs),
                planned_input=ceil(inputs * 1.5), planned_output=max(ceil(outputs), ceil(calls * 512)))


def _value(rows, key, nested=None):
    values = [((row.get(nested) or {}) if nested else row).get(key) for row in rows]
    if not values or None in values:
        return "—"
    return f"{median(values):,.1f}".removesuffix(".0")


def render(data: dict) -> str:
    m, rows = data["meta"], data["runs"]
    live = m["mode"] == "live"
    source = "usage" if live else "estimated"
    normal = [r for r in rows if not r["fault"]]
    passed = [r for r in normal if r["status"] == "pass"]
    failures = [r for r in normal if r["status"] == "fail"]
    invalid = len(normal) - len(passed) - len(failures)
    receipts = [f for r in passed for f in r["files"]]
    faults = [r for r in rows if r["fault"]]
    mode = "真模型" if live else f"离线模拟，每次推理等待 {m['latency_ms']} ms"
    lines = [
        "# Game Agent 并行对照评测", "",
        f"{mode}。模型 `{m['model']}`。每组计划 {m['repeats']} 轮，共 {m['api_calls']} 次供应商请求尝试。",
        f"常规样本中 {len(passed)} 轮通过，{len(failures)} 轮拒收，{invalid} 轮无效。"
        f"成功轮的文件回执匹配 {sum(f['matched'] for f in receipts)}/{len(receipts)}。", "",
    ]
    if not live:
        lines += ["**此处只测固定决策下的图调度和工具执行。** 模拟等待不代表真实模型速度。输入输出均为工程估算，"
                  "无法由此判断真实推理质量、缓存命中或账单。盘点和关卡允许批量工具调用。独立开发按每个执行者逐文件读改，"
                  "因此该项收益取决于预设的开发顺序。", ""]
    if m["errors"] or not m["complete"]:
        lines += ["**存在条件漂移或缺失轮次，不能作完整对照。** " + "、".join(m["errors"]), ""]
    lines += [
        "## 端到端与并行度", "",
        "|任务|子图数|通过/有效|无效|端到端 ms|相对单图|模型累计 ms|工具累计 ms|其中排队 ms|验收 ms|子图推理峰值范围|",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    costs = ["|任务|子图数|模型/工具/委派调用|模型/工具重试|Skill 读取/QuickJS|输入 Token|输出 Token|缓存读/写 Token|",
             "|---|---:|---:|---:|---:|---:|---:|---:|"]
    for case, count, group, good in _groups(rows):
        valid = sum(r["status"] != "invalid" for r in group)
        rate = f"{len(good)}/{valid} · {len(good)/valid:.0%}" if valid else "—"
        elapsed = median(r["wall_ms"] for r in good) if good else None
        if not count:
            baseline = elapsed
        diff = f"{elapsed/baseline-1:+.1%}" if baseline and elapsed and count and not m["errors"] else "—"
        peaks = [r["peak_children"] for r in good]
        peak = str(peaks[0]) if len(set(peaks)) == 1 else f"{min(peaks)}–{max(peaks)}" if peaks else "—"
        label = f"|{NAMES[case]}|{count}|"
        times = "|".join(_value(good, key) for key in ("model_ms", "tool_ms", "queue_ms", "verify_ms"))
        lines.append(f"{label}{rate}|{len(group)-valid}|{_value(good,'wall_ms')}|{diff}|{times}|{peak}|")
        calls = "/".join(_value(good, key) for key in ("model_calls", "tool_calls", "task_calls"))
        retries = "/".join(_value(good, key) for key in ("model_retries", "tool_retries"))
        skill = "/".join(_value(good, key) for key in ("skill_reads", "eval_calls"))
        usage = "|".join(_value(good, key, source) for key in ("input_tokens", "output_tokens"))
        cache = "/".join(_value(good, key, source) for key in ("cache_read_tokens", "cache_write_tokens"))
        costs.append(f"{label}{calls}|{retries}|{skill}|{usage}|{cache}|")
    lines += [
        "", "子图数 0 表示仅主 Agent。耗时与调用取成功轮中位数。相对单图为端到端时间变化，负值表示用时减少。"
        "端到端从创建临时副本开始，到独立验收及清理结束。模型及工具时间分别累加，重叠时可能大于端到端。"
        "工具时间包括锁前排队，另列其中的等待时间，排除委派本身。并行峰值按子图模型调用区间的实际重叠计算。", "",
        "## 调用与" + ("供应商回报" if live else "离线估算"), "", *costs, "",
        "缺报显示 —。缓存读写与输入可能重叠。工具重试指同一执行者在失败后以同名同参再次调用。"
        "技能按需读取。QuickJS 在清单任务用于实际盘点，关卡任务可用，独立开发任务未启用。", "",
    ]
    if failures or invalid:
        lines += ["### 未通过的常规轮次", ""]
        for r in normal:
            if r["status"] != "pass":
                lines.append(f"- {NAMES[r['case']]}，子图 {r['agents']}，第 {r['trial']} 轮。"
                             + "、".join(r["errors"]))
        lines.append("")
    if faults:
        lines += [f"## 异常回归 · {sum(r['matched_expectation'] for r in faults)}/{len(faults)} 符合预期", "",
                  "|注入条件|预期|实测|证据|", "|---|---|---|---|"]
        for r in faults:
            proof = "、".join(r["errors"]) or f"模型重试 {r['model_retries']}，工具重试 {r['tool_retries']}"
            proof += f"，工具错误 {r['tool_errors']}，模型调用 {r['model_calls']}"
            lines.append(f"|{FAULTS[r['fault']]}|{STATUS[r['expected']]}|{STATUS[r['status']]}|{proof}|")
        lines.append("")
    if f := m.get("forecast"):
        example = (f["planned_input"] * 10 + f["planned_output"] * 40) / 1_000_000
        cap = 9 * m["max_calls"]
        lines += [
            "## 待授权的真模型预算", "",
            f"九组各跑一次，按当前模拟轨迹合计约 {f['calls']} 次推理，输入 {f['input']:,}、输出 {f['output']:,} Token。"
            f"为真实模型预留 50% 输入余量，输出按每次至少 512 Token 做预算，规划输入 {f['planned_input']:,}、"
            f"输出 {f['planned_output']:,} Token。按实际每百万 Token 单价分别相乘后相加。", "",
            f"若假设输入 10 元、输出 40 元每百万 Token，约 {example:.2f} 元一轮。"
            "**这是演算示例，未查询供应商报价，不是扣费承诺。** 实际步数、思考量和缓存会改变费用。"
            f"按当前设置，九组各跑一次最多 {cap} 次请求，每次输出上限 {m['max_output_tokens']:,} Token。"
            "请求数上限不等于金额上限，建议在专用网关另设费用限额。", "",
        ]
    lines += [
        "## 可复现条件", "",
        f"- 每组同一需求与验收，主图可并行调工具。两路按 1–2、3–4 分组，四路各做一项。"
        f"模拟预热 {m['warmups']} 轮不计分，按任务和轮次轮换顺序。单轮图执行限 {m['timeout']} 秒，"
        f"主子图共用 {m['max_calls']} 次模型额度。",
        "- 清单核对四份原始文件的字节数和哈希前缀。关卡核对全文件字节。独立开发在隔离 Node 中执行四个模块共 20 个断言。"
        "写入必须同成功工具回执、文件哈希及分工一致。",
        f"- 开始时间 {m['started']}。环境 " + "、".join(f"{k} {v}" for k, v in m["versions"].items()) + "。",
        f"- 工程快照 `{m['snapshot']}`", f"- 任务与验收源码 `{m['criteria']}`",
        f"- 运行及评测源码清单 `{m['source_hash']}`",
        "- 原始明细见同目录 runs.json。交互报告 report.html 可在本地查看各轮时间线和回执。", "",
    ]
    return "\n".join(lines)
