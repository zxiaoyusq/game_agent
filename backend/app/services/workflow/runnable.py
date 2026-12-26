"""工程交付只准备可运行的网页，兼容旧客户端使用的阶段名称和交接文件。"""

import hashlib
import json
from pathlib import Path

from app.services.workflow.import_runtime import npm_build, plain_path, stage_build, static_root
from app.services.workflow.publishing import build_manifest
from app.services.workflow.validation import checked_same_build, validation_failure
from app.services.workflow.verification_policy import allow_optional_imports, attempt_validations, run_only, recovery_smoke
from app.services.workflow.workspace import run_workspace_io, source_fingerprint


def resume_delivery(run: dict, workspace: Path, root: Path) -> bool:
    """仅恢复开发已结束、最终交付被旧规则误拦的版本。实际构建和归档仍由本轮重新执行。"""
    if not (run_only(run) and run["stage"] == "code" and run.get("source_import") and run.get("attempt", 1) > 1):
        return False
    error = run.get("last_error") or ""
    wrong_command = run["source_import"].get("standalone_export") and "缺少 npm run build 的执行记录" in error
    failed_build = allow_optional_imports(run) and "import:build 退出码" in error
    if not (wrong_command or failed_build):
        return False
    phase = next((e["data"].get("phase") for e in reversed(run["events"])
                  if e["type"] == "phase_started" and e["data"].get("phase") != "preparing"), None)
    previous = attempt_validations({**run, "attempt": run["attempt"] - 1}).get("import:build", {})
    if phase != "final_verification" or not (previous.get("source_before") == previous.get("source_after")
                                              == source_fingerprint(workspace)):
        return False
    if wrong_command:
        return previous.get("exit_code") == 0
    # 暂存成功后才可能是旧资源检查误报。编译失败、必需依赖缺失或暂存目录已损坏仍走正常开发恢复。
    if not previous.get("staging") or "网页构建检查失败" not in previous.get("output", ""):
        return False
    from app.services.workflow.import_tools import import_build_manifest
    try:
        return bool(import_build_manifest(root, workspace, run).get("missing_optional_resources"))
    except (OSError, ValueError):
        return False


def inherit_build(code: dict, run: dict, workspace: Path, emit) -> None:
    """自动交付直接沿用已确认的同一份构建。旧记录缺少指纹或产物丢失时由正常构建工具补齐。"""
    receipts = attempt_validations(code)
    command = "import:build" if run.get("source_import") else "web:entry" if "web:entry" in receipts else "npm run build"
    receipt = receipts.get(command, {})
    if not receipt.get("build_sha256") or not (
            receipt.get("source_before") == receipt.get("source_after") == source_fingerprint(workspace)):
        return
    try:
        digest = build_manifest(workspace, validate_links=False)["sha256"]
    except (ValueError, OSError):
        return
    if checked_same_build(receipt, digest):
        data = {key: receipt[key] for key in ("command", "exit_code", "source_before", "source_after", "build_sha256",
                                              "staging", "missing_optional_resources")
                if key in receipt}
        message = "沿用已确认代码的同一份网页构建，" + ("接下来执行双端试玩" if recovery_smoke(run) else "未执行独立测试")
        emit("validation_completed", message,
             {**data, "attempt": run["attempt"], "from_run_id": code["id"]})


def _web_build_required(run: dict, workspace: Path, emit) -> bool:
    """有编译脚本的工程必须产出对应网页。纯静态目录只核对真实入口，不伪造 npm 执行记录。"""
    source = source_fingerprint(workspace)
    receipts = attempt_validations(run)
    receipt = receipts.get("web:entry") or receipts.get("npm run build", {})
    if receipt.get("source_before") == receipt.get("source_after") == source:
        if receipt.get("exit_code") != 0:
            raise validation_failure(run, receipt["command"], receipt)
        if receipt.get("build_sha256"):
            try:
                if checked_same_build(receipt, build_manifest(workspace)["sha256"]):
                    return False
            except (ValueError, OSError):
                pass
    if npm_build(workspace):
        return True
    if static_root(workspace):
        stage_build(workspace, {"output_dir": "", "entry": "index.html"})
    manifest = build_manifest(workspace)
    emit("validation_completed", "静态网页入口已就绪，无需编译", {
        "command": "web:entry", "attempt": run.get("attempt", 1), "exit_code": 0,
        "source_before": source, "source_after": source, "build_sha256": manifest["sha256"],
    })
    return False


async def prepare_web(run: dict, workspace: Path, tools: list, emit) -> None:
    """开发结束后最多补一次必要构建，继续使用受限命令工具。"""
    if not await run_workspace_io(_web_build_required, run, workspace, emit):
        return
    validator = next((tool for tool in tools if tool.name == "run_validation"), None)
    if validator is None:
        raise ValueError("当前工程需要编译，缺少构建工具")
    result = json.loads(await validator.ainvoke({"command": "npm run build"}))
    if result.get("build_error"):
        raise ValueError(result["build_error"])


def save_handoff(run: dict, workspace: Path, before: dict) -> None:
    """兼容历史确认、续做和发布入口。保留本轮自行撰写的说明，缺省时由工厂写入简短的交接记录。"""
    from app.services.workflow.recovery_reports import _write

    name = f"workflow/{run['stage']}.md"
    target = plain_path(workspace, name)
    if target.is_file() and target.stat().st_size and hashlib.sha256(target.read_bytes()).hexdigest() != before.get(name):
        return
    result = "网页构建入口已就绪" if run_only(run) else "按要求跳过构建"
    if check := run.get("delivery_check"):
        result = ("已通过桌面、手机视口启动和首屏检查，未覆盖全部玩法"
                  if check["verification"] == "browser" else "按要求免测，提供本次构建的文件")
    elif recovery_smoke(run):
        result = "已完成桌面和手机视口的断网试玩，记录见 evidence/import-browser.json"
    else:
        result += "，未执行额外测试"
    _write(workspace, name, f"# 工程交接\n\n运行 {run['id']}，第 {run.get('attempt', 1)} 次。{result}。\n")
