"""按冻结范围选择本版必须执行的命令，并定位同一版同一次尝试的最后回执。"""


def simple_delivery(run: dict) -> bool:
    """仅简化开发和自动交付。独立测试及历史已完成任务保留原契约。"""
    return (run.get("run_only") is True and not run.get("runtime_only")
            and (run.get("stage") == "code" or (run.get("stage") == "test" and bool(run.get("pipeline_id")))))


def run_only(run: dict) -> bool:
    """兼容用户曾明确要求不生成构建的独立副本或中间版本。"""
    if run.get("game_delivery"):
        # 新版免测仍需交付可独立启动的文件。中间里程碑明确免测时只接力源码。
        last_version = not run.get("milestones") or run["milestone_index"] == len(run["milestones"]) - 1
        return last_version or run.get("verification") != "none"
    return simple_delivery(run) and run.get("verification") != "none"


def allow_optional_imports(run: dict) -> bool:
    """只在原包可追溯的私有开发构建中提示旧缺件。公开发布和独立测试始终严格检查。"""
    return (run_only(run) and not run.get("auto_publish") and not run.get("unity_recovery") and not run.get("three_recovery")
            and bool((run.get("source_import") or {}).get("upload_id")))


def recovery_smoke(run: dict) -> bool:
    """测试阶段仍由工厂直接执行，只有服务端标记的引擎恢复流程追加一次真实双端操作。"""
    return bool((run.get("unity_recovery") or run.get("three_recovery")) and run.get("pipeline_id") and run.get("link_pipeline")
                and run.get("stage") == "test" and run_only(run))


def delivery_fields(run: dict) -> dict:
    """新建、续做和断点恢复共用。只切换尚未交付的版本，不覆盖已归档的版本或显式免构建选项。"""
    if run.get("runtime_only") or not (run.get("stage") == "code" or
                                       (run.get("stage") == "test" and run.get("pipeline_id"))):
        return {}
    fields = {"run_only": True, "verification": "none" if run.get("verification") == "none" else "basic"}
    if versions := run.get("milestones"):
        fields["milestones"] = [
            item if item.get("status") == "completed" or item.get("verification") == "none"
            else {**item, "verification": "basic"} for item in versions
        ]
    return fields


def relaxed_verification(run: dict) -> str | None:
    """独立测试和原包试玩仍单独执行。此前已交付的工作区按其原有记录读取。"""
    if run_only(run):
        return "basic"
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
    if recovery_smoke(run):
        return ["import:build", "import:check"]
    if mode := relaxed_verification(run):
        if mode == "none":
            return []
        if run_only(run) and not run.get("source_import") and "web:entry" in attempt_validations(run):
            return ["web:entry"]
        return ["import:build" if run.get("source_import") else "npm run build"]
    if run.get("validation_policy") == "incremental-v1" and run.get("stage") in {"code", "test"}:
        # 开发交接完整指纹与单点测试回执。独立验收重新核对暂存字节并实际操作双端。
        return ["import:build", "import:test" if run["stage"] == "code" else "import:check"]
    # 旧客户端直接在空项目传 H5 ZIP 时，父项目的 npm 配置不适用于导入工具。
    if (run.get("source_import") or {}).get("standalone_export"):
        return ["import:build", "import:test", "import:check"]
    profile = run.get("production_profile")
    return profile["framework"]["required_validations"] if profile else ["npm run build", "npm test"]


def attempt_validations(run: dict) -> dict[str, dict]:
    """只认当前里程碑、本次尝试中每条命令最后的回执，失败或尚未完成的重试覆盖旧结果。"""
    attempt = run.get("attempt", 1)
    receipts = {}
    start = run.get("milestone_start_seq", 0)
    for item in run.get("events", []):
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
