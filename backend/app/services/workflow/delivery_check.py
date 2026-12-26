"""在专用沙箱里验收即将交付的游戏，冻结试玩目录，不信任工程自带测试结论。"""

import hashlib
import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from app.services.workflow import import_runtime, publishing
from app.services.workflow.game_delivery import version_build
from app.services.workflow.import_runtime import plain_path
from app.services.workflow.verification_policy import attempt_validations
from app.services.workflow.workspace import run_workspace_io


def _copy_build(workspace: Path, scratch: Path, run: dict) -> dict:
    """只复制受检构建清单中的游戏文件。源码、依赖、验收脚本及旧截图不进入沙箱。"""
    source = import_runtime.build_directory(workspace)
    output = scratch / ".game-agent/build"
    manifest = publishing.build_manifest(workspace, validate_links=False)
    receipts = attempt_validations(run)
    command = "import:build" if run.get("source_import") else "web:entry" if "web:entry" in receipts else "npm run build"
    if manifest["sha256"] != receipts.get(command, {}).get("build_sha256"):
        raise ValueError("待交付版本已偏离最后一次构建，需重新构建")
    for item in manifest["files"]:
        name = item["path"]
        target = plain_path(output, name)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(plain_path(source, name), target)
    _same_version(workspace, output, manifest["sha256"])
    return {"build_sha256": manifest["sha256"], "entry": (run.get("source_import") or {}).get("entry") or "index.html"}


def _same_version(workspace: Path, build: Path, digest: str) -> None:
    checked = publishing.build_manifest(workspace, validate_links=False, frozen_build=build)
    if checked["sha256"] != digest:
        raise ValueError("试玩目录已变化，不能将验收结果用于另一份游戏")


def _inspect_frame(path: Path, width: int, height: int) -> str:
    """只核对首屏实际绘制结果；画布元素存在、HTTP 200 或纯色背景均不足以证明有画面。"""
    with Image.open(path) as image:
        if image.format != "PNG" or image.width < width or image.height < height or image.width * image.height > 32_000_000:
            raise ValueError("浏览器没有返回预期视口截图")
        pixels = image.crop((0, 0, width, height)).convert("RGB")
        pixels.thumbnail((128, 128))
        if not any(high - low >= 8 for low, high in pixels.getextrema()):
            raise ValueError("首屏空白或只有单一底色")
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def _browser_evidence(workspace: Path, scratch: Path, status: dict, check: dict) -> dict:
    """保存成功和失败现场，关联浏览器回执、截图和构建摘要。"""
    evidence = plain_path(workspace, "evidence")
    evidence.mkdir(exist_ok=True)
    report_file = plain_path(scratch, "evidence/import-browser.json")
    if not report_file.is_file():
        raise ValueError("双端试玩没有返回浏览器报告：" + status["output"][-600:])
    report = json.loads(report_file.read_bytes())
    screens, errors = {}, []
    for name, width, height in (("desktop", 1280, 800), ("mobile", 390, 844)):
        view = next((v for v in report.get("views", []) if v.get("name") == name), {})
        if view.get("status") != 200 or view.get("errors"):
            details = "、".join(map(str, view.get("errors", [])[:3])) or f'HTTP {view.get("status")}'
            errors.append(f"{name} 运行失败：{details[:500]}")
        frame = plain_path(scratch, f"evidence/import-{name}.png")
        if not frame.is_file():
            errors.append(f"{name} 缺少首屏截图")
            continue
        target = plain_path(evidence, f"delivery-{name}.png")
        # 不对工作区内的原文件就地覆盖，避免工程内同一个 inode 被多个路径引用。
        frame.replace(target)
        try:
            screens[name] = _inspect_frame(target, width, height)
        except (ValueError, OSError) as error:
            errors.append(f"{name} {error}")
    if status["exit_code"] != 0 or report.get("passed") is not True:
        errors.append("隔离浏览器未通过")
    report.update(build_sha256=check["build_sha256"], screens=screens, errors=errors, passed=not errors)
    report_file.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    report_file.replace(plain_path(evidence, "delivery-browser.json"))
    if errors:
        raise ValueError("双端试玩失败：" + "；".join(errors))
    return screens


async def inspect_delivery(store: Path, root: Path, workspace: Path, run: dict) -> dict:
    """构建、浏览器和运行包绑定同一组 SHA。免测仍冻结同版预览，但不启动浏览器。"""
    with TemporaryDirectory(prefix="delivery-", dir=store / "inputs") as name:
        scratch = Path(name) / "standalone/workspace"
        scratch.mkdir(parents=True)
        check = await run_workspace_io(_copy_build, workspace, scratch, run)
        build = scratch / ".game-agent/build"
        if run.get("verification") == "none":
            check["verification"] = "none"
        else:
            prepare = await import_runtime.prepare_browser(scratch)
            if prepare["exit_code"]:
                raise ValueError("隔离浏览器准备失败：" + prepare["output"][-600:])
            plan = {"mode": "delivery", "entry": check["entry"]}
            if run.get("package_policy") == "h5-v1" and (run.get("source_import") or {}).get("upload_id"):
                from app.services.workflow.web_resources import original_package_resources
                plan["resources"] = await run_workspace_io(original_package_resources, root, run["source_import"])
            args = ["node", "/opt/game-agent/browser-check.mjs", json.dumps(plan)]
            result = await import_runtime.execute(scratch, args)
            check["screens"] = await run_workspace_io(_browser_evidence, workspace, scratch, result, check)
            check["verification"] = "browser"
            await run_workspace_io(_same_version, workspace, build, check["build_sha256"])

        # 只读预览从已核验的目录提供。模型后续只能写工作副本，无法触及此处。
        target = version_build(store, {**check, "run_id": run["id"]})
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            await run_workspace_io(_same_version, workspace, target, check["build_sha256"])
        else:
            build.rename(target)
        return check
