"""续跑前核对上一尝试的整组验证。只有文件、命令、执行环境和网页字节都没变才复用。"""

import hashlib
import json
import os
import shutil
import sys
from collections.abc import Callable
from pathlib import Path

from app.services.workflow import web_runner
from app.services.workflow.verification_policy import attempt_validations, required_validations
from app.services.workflow.workspace import source_fingerprint


def eligible(run: dict) -> bool:
    """旧任务、只读试玩、动效和正式验收不从先前尝试借用结果。"""
    return (run.get("reuse_validation") is True and run.get("stage") == "code"
            and not run.get("runtime_only") and not run.get("motion_required")
            and run.get("validation_policy") != "incremental-v1")


def environment_signature(workspace: Path) -> str:
    """只保存摘要。依赖目录不进源码指纹，单独检查文件身份和不可由工程脚本回调的 ctime。"""
    from app.services.workflow.import_runtime import plain_path
    digest = hashlib.sha256()
    # 验证脚本、构建套接字或本地工具更新后，保守地重新执行。浏览器检查也依赖同目录辅助脚本。
    services = Path(__file__).resolve().parent
    paths = [services / name for name in ("verification_reuse.py", "verification_policy.py", "import_tools.py", "tools.py", "import_runtime.py",
                                         "production_tools.py", "publishing.py", "validation.py", "web_runner.py",
                                         "web_resources.py", "level_assets.py", "package_optimizer.py", "package_audit.py", "package_images.py")]
    paths.extend(sorted((services.parents[3] / "scripts/game-import").glob("*.mjs")))
    if socket := web_runner.socket_path():
        paths.append(Path(socket))
    else:
        paths.extend(Path(path).resolve() for key in ("node", "npm", "bwrap") if (path := shutil.which(key)))
        browsers = Path(os.getenv("GAME_IMPORT_BROWSER_PATH", "/root/.cache/ms-playwright"))
        paths.extend(sorted(browsers.glob("chromium*/*/chrome*")))
    # 身份和时间戳仅用于同机的缓存失效，不能当作可移植的文件真实性凭据。
    digest.update(json.dumps([sys.version, sys.platform, os.getenv("GAME_IMPORT_BROWSER_PATH"),
                              os.getenv("GAME_WEB_RUNNER_REVISION"), os.getenv("LANG"), os.getenv("TZ")]).encode())

    def include(path: Path) -> None:
        stat = path.lstat()
        digest.update(json.dumps([str(path), stat.st_dev, stat.st_ino, stat.st_ctime_ns,
                                  stat.st_size, stat.st_mode]).encode())

    def unreadable(error: OSError) -> None:
        raise error

    for path in paths:
        include(path)
    for relative in ("node_modules", ".game-agent/browser/node_modules"):
        root = plain_path(workspace, relative)
        if root.is_dir():
            include(root)
            for directory, folders, files in root.walk(on_error=unreadable):
                folders.sort()
                for name in folders + sorted(files):
                    file = directory / name
                    if file.is_symlink() and not file.resolve(strict=True).is_relative_to(root.resolve()):
                        raise ValueError("依赖链接指向外部，不能复用历史验证")
                    include(file)
    return digest.hexdigest()


def _browser_report_digest(workspace: Path) -> str:
    from app.services.workflow.import_runtime import plain_path
    report = plain_path(workspace, "evidence/import-browser.json")
    if not report.is_file():
        raise ValueError("缺少可复用的浏览器报告")
    with report.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def attest_environment(run: dict, workspace: Path, result: dict) -> None:
    """给真实回执补充复用凭据。环境信息不可核对时只禁用复用，不改变单次验证结果。"""
    if not eligible(run) or result["exit_code"] != 0:
        return
    try:
        signature = environment_signature(workspace)
        if result["command"] == "import:check":
            result["browser_report_sha256"] = _browser_report_digest(workspace)
        result["environment_sha256"] = signature
    except (OSError, ValueError, RuntimeError):
        return


def reused_evidence_intact(workspace: Path, receipts: dict[str, dict]) -> bool:
    """补查源码指纹没有覆盖的环境、被验收的版本和浏览器报告。"""
    from app.services.workflow.publishing import build_manifest
    try:
        build = build_manifest(workspace, validate_links=False)["sha256"]
        signature = environment_signature(workspace)
        for command, evidence in receipts.items():
            if evidence.get("environment_sha256") != signature:
                return False
            if command in {"import:build", "import:check", "npm run build", "npm run check"}:
                if evidence.get("build_sha256") != build:
                    return False
            if command == "import:check" and evidence.get("browser_report_sha256") != _browser_report_digest(workspace):
                return False
    except (OSError, ValueError, RuntimeError):
        return False
    return True


def reusable_receipts(run: dict, workspace: Path) -> dict[str, dict]:
    """需要上一次尝试完整成功，未完成的重测、证据损坏或任一项变化均回到正常验证。"""
    attempt = run.get("attempt", 1)
    if not eligible(run) or attempt < 2:
        return {}
    start = run.get("milestone_start_seq", 0)
    if any((not start or e.get("seq", 0) > start) and e["type"] in {"validation_started", "validation_completed"}
           and e["data"].get("attempt") == attempt
           for e in run["events"]):
        return {}
    commands = required_validations(run)
    receipts = attempt_validations({**run, "attempt": attempt - 1})
    if not commands or not set(commands) <= receipts.keys():
        return {}
    required = {key: receipts[key] for key in commands}
    if not reused_evidence_intact(workspace, required):
        return {}
    try:
        current = source_fingerprint(workspace)
    except (OSError, ValueError, RuntimeError):
        return {}
    if any(v.get("exit_code") != 0 or v.get("source_before") != current or v.get("source_after") != current
           for v in required.values()):
        return {}
    return required


def reuse_previous_validations(run: dict, workspace: Path, emit: Callable) -> bool:
    """入图前把核对通过的回执交给本轮；标注原尝试，不把复用误记成实际命令执行。"""
    receipts = reusable_receipts(run, workspace)
    for command, previous in receipts.items():
        original = previous.get("reused_from_attempt", previous["attempt"])
        emit("validation_completed", f"复用第 {original} 次尝试的 {command} 验证证据", {
            **previous, "attempt": run["attempt"], "reused_from_attempt": original,
            "output": "源码、构建、验证脚本和环境均未改变，本轮未重新执行", "changed_paths": [],
        })
    return bool(receipts)
