"""为 Unity 回写准备仅含游戏输入的离线浏览器，并在无网络进程中重包。"""

import asyncio
import json
import os
import shutil
from pathlib import Path

from app.services.workflow import import_runtime, unity_assets


def browser_tools() -> Path:
    """使用运维安装的固定版本，不能执行来自工程 ZIP 的 Playwright 依赖。"""
    return Path(os.getenv("GAME_WRITEBACK_BROWSER", "/opt/game-agent-tools/browser"))


def available() -> bool:
    browsers = Path(os.getenv("GAME_IMPORT_BROWSER_PATH", "/root/.cache/ms-playwright"))
    return (unity_assets.available() and (browser_tools() / "node_modules/playwright/index.mjs").is_file()
            and browsers.is_dir() and any(browsers.glob("chromium_headless_shell-*")))


async def repack(inputs: Path, source: Path, output: Path) -> dict:
    """只挂载经验证的输入，容器解析器能写入的唯一目录属于本次临时操作。"""
    output.mkdir()
    command = import_runtime.sandbox_command(inputs, [])
    command += ["--remount-ro", "/workspace", "--cap-drop", "ALL",
                "--ro-bind", str(unity_assets.worker_environment().resolve()), "/opt/unitypy",
                "--ro-bind", str(source), "/input.game", "--bind", str(output), "/out",
                "--", "prlimit", "--cpu=360", "--as=4294967296", f"--fsize={unity_assets.MAX_BYTES}",
                "--", "/opt/unitypy/bin/python", "-I", "/opt/game-agent/unity-writeback.py",
                "/input.game", "/workspace/worker.json", "/out"]
    result = await import_runtime.execute_sandbox(command, timeout=390)
    if result["exit_code"]:
        raise ValueError("Unity 贴图回写失败：" + result["output"][-850:])
    report = import_runtime.plain_path(output, "report.json")
    if not report.is_file() or report.stat().st_size > 8 * 1024**2:
        raise ValueError("Unity 回写进程未提供完整校验报告")
    return json.loads(report.read_bytes())


def copy_for_browser(workspace: Path, files: dict, entry: str, qa: Path) -> None:
    """仅复制实际 Unity 网页目录下的冻结文件；测试页无法读取原项目或其他参考包。"""
    from app.services.workflow.preview import preview_file
    build = qa / ".game-agent/build"
    build.mkdir(parents=True)
    runtime_root = Path(entry).parent
    for name in files:
        if Path(name).is_relative_to(runtime_root):
            try:
                file = preview_file(workspace, name)
            except ValueError:
                continue  # 离线浏览器与最终下载、网页预览使用相同的可交付文件集合。
            target = build / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(file, target)


async def check_browser(qa: Path, entry: str, data: str, evidence: Path) -> dict:
    """桌面和手机模拟视口须实际收到指定 data、完成 Unity 初始化，且没有贴图错误。"""
    plan = {"mode": "unity-writeback", "report": "evidence/report.json", "entry": entry, "dataEntry": data}
    command = import_runtime.sandbox_command(qa, [])
    command += ["--ro-bind", str(browser_tools().resolve()), "/workspace/.game-agent/browser",
                "--", "node", "/opt/game-agent/browser-check.mjs", json.dumps(plan)]
    result = await import_runtime.execute_sandbox(command, timeout=120)
    report_file = qa / "evidence/report.json"
    report = json.loads(report_file.read_bytes()) if report_file.is_file() else {}
    views = report.get("views", [])
    if (result["exit_code"] or not report.get("passed")
            or {view["name"] for view in views} != {"desktop", "mobile"}):
        errors = [message for view in views for message in view.get("errors", [])]
        reason = errors[0] if errors else result["output"][-450:]
        raise ValueError("Unity 网页实测未通过，项目仍保持回写前的版本：" + str(reason)[:450])
    await asyncio.to_thread(shutil.copytree, qa / "evidence", evidence)
    return {"passed": True, "views": [{"name": v["name"], "width": v["width"], "height": v["height"],
            "unity": v["unity"], "texture_error_count": len(v["textureErrors"])} for v in views]}
