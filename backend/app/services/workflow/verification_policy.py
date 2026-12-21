"""按冻结范围选择本版必须执行的命令，并定位同一版同一次尝试的最后回执。"""


def relaxed_verification(run: dict) -> str | None:
    """仅制作阶段允许交付未验收副本。测试、只读试玩和专用恢复验收维持原有门禁。"""
    mode = run.get("verification")
    if (mode not in {"basic", "none"} or run.get("stage") not in {"art", "code"}
            or run.get("runtime_only") or run.get("motion_required")
            or run.get("validation_policy") == "incremental-v1"):
        return None
    if run.get("execution_mode") != "standalone":
        # 正式流程只允许减少中间版的验证，编码最终版和单阶段仍须完整验证。
        versions = run.get("milestones") or []
        index = run.get("milestone_index", -1)
        if not (run.get("pipeline_id") and run["stage"] == "code" and 0 <= index < len(versions) - 1):
            return None
    return mode


def required_validations(run: dict) -> list[str]:
    """门禁只采用本次运行冻结的命令，历史运行继续使用原来的两项验证。"""
    if run.get("runtime_only"):
        return ["import:runtime"]
    if mode := relaxed_verification(run):
        if mode == "none":
            return []
        return ["import:build" if run.get("source_import") else "npm run build"]
    if run.get("validation_policy") == "incremental-v1" and run.get("stage") in {"code", "test"}:
        # 开发交接完整指纹与单点测试回执。独立验收重新核对暂存字节并实际操作双端。
        return ["import:build", "import:test" if run["stage"] == "code" else "import:check"]
    profile = run.get("production_profile")
    return profile["framework"]["required_validations"] if profile else ["npm run build", "npm test"]


def attempt_validations(run: dict) -> dict[str, dict]:
    """只认当前里程碑、本次尝试中每条命令最后的回执，失败或尚未完成的重试覆盖旧结果。"""
    attempt = run.get("attempt", 1)
    receipts = {}
    start = run.get("milestone_start_seq", 0)
    for item in run["events"]:
        if item["type"] not in {"validation_started", "validation_completed"}:
            continue
        if start and item.get("seq", 0) <= start:
            continue
        data = item.get("data", {})
        if data.get("attempt") != attempt or not (command := data.get("command")):
            continue
        if item["type"] == "validation_started":
            receipts.pop(command, None)
        elif item["type"] == "validation_completed":
            receipts[command] = data
    return receipts
