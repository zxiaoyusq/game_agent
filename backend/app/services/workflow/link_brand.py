"""链接单项改版的交付检查，复用已有双端操作及截图记录。"""

import hashlib
import json
from pathlib import Path, PurePosixPath
from uuid import uuid4
from zipfile import ZipFile

from app.services.workflow import import_runtime, project_imports, recovery_checks
from app.services.workflow.uploaded_games import HEAD_BYTES, _GamePage


def smoke_plan(workspace: Path, action_type, resources: list[dict] | None) -> dict:
    """独立目录确保本次操作不能读到以前的截图。"""
    directories = {name: "evidence/gameplay/" + uuid4().hex for name in ("desktop", "mobile")}
    return {"mode": "recovery-smoke", "entry": "index.html", "brand": True, "directories": directories,
            "actionsByView": recovery_checks.smoke_actions(workspace, None, action_type), "resources": resources}


def _title(data: bytes) -> str:
    # 无显式 head 闭合时，正文中内联 SVG 的 title 也不能并入第一个网页标题。
    head, end, _ = data.partition(b"</title>")
    return " ".join(_GamePage(head + end).title.split()).casefold()


def changed_title(root: Path, settings: dict, entry: Path) -> tuple[str, str]:
    """从平台冻结的原 ZIP 读取真实入口，改包名或项目名不能替代改页面标题。"""
    member = PurePosixPath(settings["project_root"], settings["output_dir"], settings["entry"]).as_posix()
    with ZipFile(project_imports.storage(root) / settings["upload_id"] / "source.zip") as source:
        with source.open(member) as stream:
            old = _title(stream.read(HEAD_BYTES))
    with entry.open("rb") as stream:
        new = _title(stream.read(HEAD_BYTES))
    if not new or new == old:
        raise ValueError("请把新游戏名写入实际入口的 <title>，并同步修改游戏内原有名称")
    return old, new


def verify_unchecked(root: Path, workspace: Path, run: dict, changed: dict) -> None:
    """用户免测时不启动浏览器，只核实实际入口与既有文件变更，不宣称已通过试玩。"""
    brand, source = run["link_brand"], run["source_import"]
    if brand["name"]:
        entry = PurePosixPath(source["output_dir"], source["entry"]).as_posix()
        changed_title(root, source, import_runtime.plain_path(workspace, entry))
    if brand["logo"] or brand["reskin"]:
        # 原位替换或接入新资源都会改到已有游戏文件，孤立新增的素材和测试脚本不算。
        if not any(not path.startswith(("tests/", "test/", "tools/"))
                   and Path(path).name != "import-check.mjs" and Path(path).suffix.lower() not in {".md", ".log"}
                   for path in changed["modified"]):
            raise ValueError("请将新视觉接入已有工程，不能只新增孤立素材或测试脚本")


def _visible_changes(view: dict, changed: set[str], brand: dict) -> dict:
    """新图片须有实际绘制，程序化视觉须可见且所标注的源码确实变更并被加载。"""
    loaded = changed.intersection(view.get("received", []))
    drawn = loaded.intersection(view.get("drawn", []))
    scripts = {file for file in loaded if Path(file).suffix.lower() in {".html", ".htm", ".js", ".mjs", ".css"}}
    logos = {file for file in drawn if "logo" in file.lower()} | (drawn | scripts).intersection(view.get("logo", []))
    skins = (drawn - logos) | scripts.intersection(view.get("skin", []))
    if brand["logo"] and not logos:
        raise ValueError(f"{view['name']} 未见已修改的 Logo，请实际显示新图或在对应元素用 data-game-logo 标注改动文件")
    if brand["reskin"] and not skins:
        raise ValueError(f"{view['name']} 未见独立于 Logo 的局内换皮，请进入游戏展示新贴图或用 data-game-skin 标注绘制文件")
    return {"title": view.get("title"), "logo": sorted(logos)[:5], "skin": sorted(skins)[:5]}


def verify_browser(root: Path, workspace: Path, run: dict, manifest: dict, plan: dict) -> dict:
    """校验本次双端报告，绑定真实截图、最终构建和原包差异。"""
    brand = run["link_brand"]
    record = import_runtime.import_record(workspace)
    if not record:
        raise ValueError("缺少原工程基线")
    original = set(record["files"].values())
    # 只把文件改个名字、复制成 logo.png 或只预加载不显示都不算新图。
    changed = {item["path"] for item in manifest["files"] if item["bytes"] and item["sha256"] not in original}
    if brand["name"]:
        entry = import_runtime.build_directory(workspace) / "index.html"
        old, title = changed_title(root, run["source_import"], entry)
    report_path = "evidence/import-browser.json"
    raw = import_runtime.plain_path(workspace, report_path).read_bytes()
    report = json.loads(raw)
    files = {report_path: hashlib.sha256(raw).hexdigest()}
    views = {view["name"]: view for view in report["views"]}
    if not report.get("passed") or set(views) != {"desktop", "mobile"}:
        raise ValueError("缺少桌面或手机端的成功试玩记录")
    results = {}
    for name, directory in plan["directories"].items():
        view = views[name]
        if brand["name"]:
            if title != " ".join(view.get("title", "").split()).casefold():
                raise ValueError(f"{name} 的运行时游戏名与新 <title> 不一致，请检查脚本对标题的覆盖")
            if old and old in {" ".join(item.split()).casefold() for item in view.get("headings", [])}:
                raise ValueError(f"{name} 仍在显示旧标题，请同步更新玩家可见游戏名")
        # Unity 主画布需另核对实际着色器采样，网页图片和 CSS 仍可用作 Logo。
        unity = run.get("unity_recovery")
        results[name] = _visible_changes(view, changed, {**brand, "reskin": False} if unity or run.get("three_recovery") else brand)
        screenshots = {}
        for i, file in enumerate(view["screenshots"], 1):
            if file != f"{directory}/step-{i}.png":
                raise ValueError("截图与本次试玩目录不符")
            with import_runtime.plain_path(workspace, file).open("rb") as stream:
                screenshots[file] = hashlib.file_digest(stream, "sha256").hexdigest()
        if len(set(screenshots.values())) < 2:
            raise ValueError(f"{name} 未观察到操作前后的画面变化，请实际操作并确认进展")
        if unity:
            from app.services.workflow.unity_recovery import verify_view
            verify_view(workspace, view, results[name], manifest, unity, changed)
        if three := run.get("three_recovery"):
            from app.services.workflow.three_recovery import verify_view
            verify_view(workspace, view, results[name], manifest, three, changed)
        files.update(screenshots)
    return {"brand_views": results, "evidence_files": files}
