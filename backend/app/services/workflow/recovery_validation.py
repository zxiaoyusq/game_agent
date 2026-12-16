"""同版恢复管线的交接验收。占位入口只用于导入，不作为原版可运行的证据。"""

import hashlib
import json
import re
from pathlib import Path

from app.services.workflow import import_runtime, recovery_motion
from app.services.workflow.validation import attempt_validations, written_file_evidence


class RecoveryRepairRequired(ValueError):
    """测试已确认实现有缺陷，交给调度器走现有的一次开发返修。"""


def _review_result(workspace: Path, run: dict) -> str:
    """只认本轮工具签收的报告，避免旧版本的修复意见或正文举例触发返工。"""
    name = "workflow/test.md"
    path = import_runtime.plain_path(workspace, name)
    content = path.read_bytes() if path.is_file() else b""
    if not content or written_file_evidence(run).get(name) != hashlib.sha256(content).hexdigest():
        raise ValueError("请在本次测试实际写入并核对 workflow/test.md")
    # 结论单独占一行。未覆盖事项与已经定位的待修复缺陷分开记录。
    text = content.decode("utf-8-sig")
    results = [line.strip() for line in text.splitlines() if line.strip().startswith("验收结论=")]
    if results not in (["验收结论=PASS"], ["验收结论=REPAIR"]):
        raise ValueError("请在 workflow/test.md 单独写一行验收结论=PASS 或验收结论=REPAIR，不能缺失或重复")
    return results[0].split("=")[1]


def verify_repair_report(workspace: Path, run: dict) -> None:
    """新计划须基于已签收的本轮退回报告，不能用旧报告启动付费返修。"""
    if _review_result(workspace, run) != "REPAIR":
        raise ValueError("本次测试报告没有退回开发的结论")


def recovery_input(run: dict) -> dict:
    """只允许链接全流程以服务端冻结的恢复交接切换门禁。"""
    if not run.get("link_pipeline") or run.get("execution_mode") == "standalone" or run.get("runtime_only"):
        return {}
    receipt = (run.get("source_import") or {}).get("origin", {}).get("recovery")
    return receipt if isinstance(receipt, dict) else {}


def _gameplay_images(workspace: Path, record: dict, reuse: bool) -> set[str]:
    """沿用常规美术清单及上游归档校验，再选出能核对局内显示的实际图片。"""
    manifest = import_runtime.plain_path(workspace, "workflow/art-manifest.json")
    assets = json.loads(manifest.read_bytes())["assets"]
    originals = set(record["files"].values())
    images = set()
    for asset in assets:
        name = asset["path"]
        if Path(name).suffix.lower() not in {".png", ".webp", ".jpg", ".jpeg", ".svg", ".avif", ".gif"}:
            continue
        if asset.get("role") != "gameplay" and "局内" not in asset["usage"]:
            continue
        if re.search(r"(?:preload|loading|splash|favicon|加载页|启动图)", Path(name).name, re.I):
            continue
        if reuse or asset["sha256"] not in originals:
            images.add(name)
    if not images:
        requirement = "原有或新制" if reuse else "新增或替换"
        raise ValueError(f"请在美术清单中提供{requirement}的局内图片，标注 role=gameplay，不能仅交付加载页")
    return images


def probe_evidence(workspace: Path, run: dict, directory: str, record: dict, manifest: dict) -> dict:
    """只从工厂生成的本次探查报告收集浏览器回执，立即核对构建和截图字节后写入事件。"""
    report = json.loads(import_runtime.plain_path(workspace, directory + "/report.json").read_bytes())
    view = report["views"][0]
    files = {item["path"]: item["sha256"] for item in manifest["files"]}
    received = set(view.get("received", ()))
    drawn = set(view.get("drawn", ())) & received
    originals = record["files"]
    images = _gameplay_images(workspace, record, recovery_input(run).get("requested_stage") == "code")
    source_images = {path for path in received if path.startswith("defold/") and path in originals
                     and path.lower().endswith((".png", ".webp", ".jpg", ".jpeg"))}
    logic = "game-data/lua.json"
    missing = []
    if run.get("h5_base", {}).get("renderer") == "cocos":
        # 页面加载了引擎也可能只用 DOM 显示游戏，必须有真实场景采样局内纹理。
        drawn &= set(view.get("webglDrawn", ()))
        if not view.get("cocos", {}).get("active"):
            missing.append("Cocos 活动场景")
    if logic not in received or files.get(logic) != originals.get(logic):
        missing.append("读取原始 game-data/lua.json")
    if not source_images:
        missing.append("读取 defold/ 下的原工程图片")
    if not images & drawn:
        missing.append("在游戏中绘制美术清单标记 role=gameplay 的图片")
    # 每次新建目录，代码与测试不能共用历史尝试。用截图字节去重，等待和刷新不算玩家操作。
    screenshots = {}
    for step in range(1, len(report["actions"]) + 1):
        name = f"{directory}/step-{step}.png"
        path = import_runtime.plain_path(workspace, name)
        with path.open("rb") as stream:
            screenshots[name] = hashlib.file_digest(stream, "sha256").hexdigest()
    if len(set(screenshots.values())) < 2:
        missing.append("同一次调用先 observe，再实际操作使画面变化，至少保留两张不同截图")
    return {"missing": missing, "source_images": sorted(source_images)[:10], "gameplay_images": sorted(images & drawn)[:10],
            "screenshots": screenshots, "build_sha256": manifest["sha256"]}


def same_smoke(workspace: Path, receipt: dict) -> bool:
    """复用和交付都核对合并报告、两端独立记录与全部截图。"""
    files = receipt.get("evidence_files", {})
    try:
        return bool(files) and all(
            hashlib.sha256(import_runtime.plain_path(workspace, name).read_bytes()).hexdigest() == digest
            for name, digest in files.items()
        )
    except (ValueError, OSError):
        return False


def verify_recovery(workspace: Path, run: dict, record: dict, changed: dict) -> None:
    """交接包与原运行包分别绑定；验收只认本次尝试和最终构建上的真实操作。"""
    receipt = recovery_input(run)
    origin = record["source_import"].get("origin", {})
    if (receipt != origin.get("recovery") or not receipt.get("runtime_sha256")
            or not receipt.get("package_sha256") or receipt["package_sha256"] != record["source_import"]["sha256"]):
        raise ValueError("恢复工程与冻结的运行包、同版交接记录不符")
    stage = run["stage"]
    if stage == "test":
        # 测试已确认真实缺陷时立刻交回开发，不能因证据尚未补齐而丢掉返工意见。
        if _review_result(workspace, run) == "REPAIR":
            raise RecoveryRepairRequired("测试确认存在待修复缺陷，请依据 workflow/test.md 修复并重新验收。")
    recovery_motion.verify(workspace, record, run)
    if stage == "prototype":
        if any(changed[key] for key in ("added", "modified", "deleted")):
            raise ValueError("原型仅核对冻结的恢复工程，请恢复原文件")
        if not any(event["type"] == "import_changes_checked" and event["data"].get("recovery") == receipt
                   for event in run["events"]):
            raise ValueError("请调用 get_project_changes 核对同版恢复包及代码、美术基线")
        return
    if stage == "art":
        _gameplay_images(workspace, record, receipt.get("requested_stage") == "code")
        return
    if "index.html" not in changed["modified"]:
        raise ValueError("尚未接入独立游戏入口，不能交付原型占位页")
    if run.get("validation_policy") == "incremental-v1":
        if run.get("h5_base", {}).get("sha256"):
            from app.services.workflow.h5_base import verify_entry
            verify_entry(workspace, run["h5_base"])
        if stage == "code":
            return
        check = attempt_validations(run).get("import:check", {})
        if not same_smoke(workspace, check):
            raise ValueError("双端简测报告缺失或已改变")
    build = attempt_validations(run).get("import:check", {}).get("build_sha256")
    required = {"desktop", "mobile"} if stage == "test" else {"desktop"}
    for event in run["events"]:
        data = event["data"]
        if (event["type"] != "import_gameplay_probed" or data.get("exit_code") != 0 or not data.get("player_inputs")
                or data.get("entry") != "index.html" or data.get("attempt") != run.get("attempt", 1)):
            continue
        evidence = data.get("recovery_evidence", {})
        if run.get("validation_policy") == "incremental-v1" and check.get("directories", {}).get(data.get("viewport")) != data.get("directory"):
            continue
        if not build or evidence.get("build_sha256") != build or evidence.get("missing") != []:
            continue
        screenshots = evidence.get("screenshots", {})
        if len(set(screenshots.values())) < 2:
            continue
        for name, digest in screenshots.items():
            if run.get("validation_policy") == "incremental-v1" and check["evidence_files"].get(name) == digest:
                # 与合并报告一起核对过的帧无需再读取。
                continue
            path = import_runtime.plain_path(workspace, name)
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise ValueError("本次浏览器操作截图缺失或已改变，请重新试玩")
        required.discard(data["viewport"])
    if required:
        tool = "validate_imported_project(check)" if run.get("validation_policy") == "incremental-v1" else "probe_import_gameplay"
        raise ValueError(f"请对最终构建调用 {tool}，核实原代码、局内素材和操作前后截图，缺少视口 " +
                         "、".join(sorted(required)))
