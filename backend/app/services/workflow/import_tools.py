"""已有工程专用工具；复用阶段状态与事件，文件编辑仍使用 DeepAgents 原生工具。"""

import hashlib
import json
import os
import re
import zipfile
from functools import partial
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from langchain_core.tools import tool

from app.services.workflow import import_runtime, project_imports, unity_assets
from app.services.workflow.publishing import build_manifest
from app.services.workflow.web_resources import original_ad_scripts
from app.services.workflow.workspace import source_fingerprint


class GameplayAction(BaseModel):
    """视口内的归一化坐标及输入后等待时间；observe 只等待并截图。"""
    model_config = ConfigDict(extra="forbid")
    action: Literal["observe", "tap", "press", "swipe", "reload"]
    x: float = Field(default=0.5, ge=0, le=1)
    y: float = Field(default=0.5, ge=0, le=1)
    end_x: float = Field(default=0.5, ge=0, le=1)
    end_y: float = Field(default=0.5, ge=0, le=1)
    key: str = Field(default="Space", min_length=1, max_length=40)
    wait_ms: int = Field(default=500, ge=0, le=10000)


def create_import_tools(root: Path, workspace: Path, run: dict, emit):
    settings = run["source_import"]
    standalone = run.get("execution_mode") == "standalone"

    @tool
    async def export_unity_web_assets(source: str = "") -> str:
        """从导入的 Unity WebGL 数据导出 PNG、静态 OBJ、材质和动画等原生 JSON、逐项清单及 Three.js 加载示例。单入口可省略 source，多入口分别调用。"""
        result = await unity_assets.export(workspace, settings["engine_profile"], source)
        emit("unity_assets_exported", "Unity 美术资源已实际解析并归档", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def prepare_project_environment() -> str:
        """正式原型阶段采集原版基线。ready 表示启动检查通过；development_ready 表示可带已记录的问题继续开发，仍需验证最终版本。"""
        if standalone or run["stage"] != "prototype":
            raise ValueError("原工程基线只在原型定义阶段建立")
        result = await import_runtime.prepare_environment(root, workspace, run["project_id"], settings)
        if result["ready"]:
            message = "原工程启动检查通过"
        elif result.get("development_ready"):
            message = "原工程可继续开发，外部广告不可用，页面运行异常待重验"
        else:
            message = "原工程运行基线未通过，请查看构建及浏览器报告"
        emit("import_baseline_checked", message, result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def inspect_import_runtime(entries: Annotated[list[str], Field(max_length=4)] | None = None) -> str:
        """只读试玩静态原包。先 prepare_import_browser，再调用本工具。默认检查工程入口，可额外指定内层 HTML。对每个入口进行桌面和手机真实加载并返回响应头、Unity 初始化观察和报告。"""
        result = await import_runtime.inspect_static_runtime(workspace, settings, entries or [])
        result["attempt"] = run.get("attempt", 1)
        emit("validation_completed", "原包浏览器试玩完成" if result["exit_code"] == 0 else "原包浏览器试玩未通过", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def probe_import_gameplay(
        actions: Annotated[list[GameplayAction], Field(min_length=1, max_length=24)],
        viewport: Literal["desktop", "mobile"] = "desktop", entry: str = "index.html",
    ) -> str:
        """在当前暂存游戏上开启一次新浏览器会话，按序等待、点击、按键或滑动，每步保存截图。entry 可为包内独立游戏页。返回证据目录，玩法结果须结合截图核验。"""
        relative = project_imports.relative_path(entry)
        build = import_runtime.build_directory(workspace)
        page = import_runtime.plain_path(build, relative)
        if page.suffix.lower() not in {".html", ".htm"} or not page.is_file():
            raise ValueError("请选择已构建的包内 HTML 入口")
        directory = f"evidence/gameplay/{uuid4().hex}"
        plan = {"viewport": viewport, "entry": relative, "directory": directory,
                "actions": [step.model_dump() for step in actions]}
        result = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs",
                                                         json.dumps(plan)], timeout=360)
        result.update(directory=directory, entry=relative, viewport=viewport)
        emit("import_gameplay_probed", "已执行原工程浏览器操作探查", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    def get_project_changes() -> str:
        """比较导入原版与当前工程，列出新增、修改、删除文件；不改变工作区或原版。"""
        result = project_imports.changes(root, run["project_id"], workspace, record=import_runtime.import_record(workspace))
        emit("import_changes_checked", "已核对原工程修改范围", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    def replace_imported_texture(candidate: str, destination: str, expected_sha256: str) -> str:
        """美术换皮：把工作区候选图替换到原 PNG/JPEG/WebP 路径，保持宽高和真实格式。expected_sha256 使用 inspect_assets 核对的目标当前哈希。"""
        from app.services.workflow.art_processing import IMAGE_FORMATS, MAX_IMAGE_BYTES, texture_replacement
        name = project_imports.relative_path(destination)
        source = import_runtime.plain_path(workspace, project_imports.relative_path(candidate))
        target = import_runtime.plain_path(workspace, name)
        record = import_runtime.import_record(workspace)
        if not record or name not in record["files"] or name in settings.get("preserve_paths", []):
            raise ValueError("目标须为允许修改的原工程贴图")
        if source == target:
            raise ValueError("请指定不同于目标的候选图片")
        for file in (source, target):
            if file.suffix.lower() not in IMAGE_FORMATS or not file.is_file() or file.stat().st_size > MAX_IMAGE_BYTES:
                raise ValueError("候选与原贴图均须为不超过10MB的 PNG/JPEG/WebP 文件")
        original = target.read_bytes()
        if hashlib.sha256(original).hexdigest() != expected_sha256:
            raise ValueError("原贴图已变化，请重新 inspect_assets 后再替换")
        content = texture_replacement(original, source.read_bytes())
        if len(content) > MAX_IMAGE_BYTES:
            raise ValueError("候选图按原格式编码后超过10MB")
        result = {"path": name, "sha256": hashlib.sha256(content).hexdigest(), "source_path": candidate,
                  "previous_sha256": expected_sha256, "size": len(content)}
        result["verification"] = "file_replaced"
        # 对源工程同时交接未被替换操作改动的导入元数据，方便沿同一 UUID/GUID 查找动画引用。
        profile = settings.get("engine_profile", {})
        if profile.get("package_form") in {"editor-source", "source-and-export"} and name + ".meta" in record["files"]:
            meta = import_runtime.plain_path(workspace, name + ".meta")
            if meta.is_file():
                with meta.open("rb") as stream:
                    meta_hash = hashlib.file_digest(stream, "sha256").hexdigest()
                result["import_metadata"] = {"path": name + ".meta", "sha256": meta_hash,
                                             "matches_input": meta_hash == record["files"][name + ".meta"]}
        # 编码与校验全部完成后才原子替换，引用原文件名与图集坐标可继续复用。
        with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
            temporary = Path(temp.name)
        try:
            temporary.write_bytes(content)
            temporary.chmod(target.stat().st_mode & 0o777)
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)
        emit("image_processed", "已按原尺寸和编码替换工程贴图", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def preview_imported_art(asset: str, entry: str = "index.html") -> str:
        """在当前静态游戏中实测替换后的图片。asset 和 entry 均相对网页输出根；加载页或内层游戏请指定实际 HTML。返回桌面和手机的截图、资源哈希和可见图片证据。"""
        name = project_imports.relative_path(asset)
        entry = project_imports.relative_path(entry)
        import_runtime.stage_build(workspace, settings)
        build = import_runtime.build_directory(workspace)
        image = import_runtime.plain_path(build, name)
        if image.suffix.lower() not in {".png", ".webp", ".jpeg", ".jpg"} or not image.is_file():
            raise ValueError("请选择已暂存的 PNG、JPEG 或 WebP 贴图")
        page = import_runtime.plain_path(build, entry)
        if page.suffix.lower() not in {".html", ".htm"} or not page.is_file():
            raise ValueError("请选择实际引用贴图的 HTML 入口")
        with image.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        directory = f"evidence/art-preview/{uuid4().hex}"
        plan = {"mode": "art", "asset": name, "entry": entry, "sha256": digest, "directory": directory}
        result = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs", json.dumps(plan)])
        report = import_runtime.plain_path(workspace, directory + "/report.json")
        views = json.loads(report.read_bytes())["views"] if report.is_file() else []
        received = {v["name"] for v in views if v.get("receivedSha256") == digest}
        visible = {v["name"] for v in views if v.get("imageScreenshot")} & received
        result.update(asset=name, entry=entry, sha256=digest, report=directory + "/report.json" if views else None,
                      received_on=sorted(received), visible_on=sorted(visible), views=views)
        emit("art_preview_checked", "已实测当前网页贴图，按视口记录加载和显示结果", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def validate_imported_project(action: str = "build", timeout_seconds: int = 300) -> str:
        """依次调用 build、test、check。build 暂存原构建；test 独立运行原用例；check 运行 scripts/import-check.mjs 及平台浏览器。独立任务保留原入口广告并记录，公开发布有独立的离线检查。"""
        if run["stage"] not in {"code", "test"} or action not in {"build", "test", "check"}:
            raise ValueError("原工程验证只在代码与测试阶段使用 build/test/check")
        command = "import:" + action
        timeout_seconds = min(max(timeout_seconds, 1), 600)
        before = source_fingerprint(workspace)
        if action == "build":
            result = await import_runtime.execute(workspace, ["npm", "run", "build"], timeout=timeout_seconds) if settings.get("build_command") else {"exit_code": 0, "output": "原静态工程无需编译", "sandbox": "无需执行"}
            if result["exit_code"] == 0:
                try:
                    result["staging"] = import_runtime.stage_build(workspace, settings)
                except (ValueError, OSError) as error:
                    result.update(exit_code=1, output=result["output"] + "\n原工程暂存失败：" + str(error))
        else:
            args = ["node", "scripts/import-check.mjs"] if action == "check" else (["npm", "test"] if settings.get("test_command") else ["node", "--test"])
            result = await import_runtime.execute(workspace, args, timeout=min(max(timeout_seconds, 1), 600))
        if action == "test" and not settings.get("test_command") and re.search(r"^# tests 0\s*$", result["output"], re.M):
            result.update(exit_code=1, output=result["output"] + "\n未执行任何测试，请补充原功能与本次需求的回归测试")
        if action == "check" and (import_runtime.build_directory(workspace) / "index.html").is_file():
            # 两项检查独立记录。项目脚本缺失或失败也能取得浏览器诊断，正式验收仍要求两项都通过。
            result["project_check_exit_code"] = result["exit_code"]
            smoke = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs"])
            result["output"] += "\n" + smoke["output"]
            result["browser_exit_code"] = smoke["exit_code"]
            result["exit_code"] = result["project_check_exit_code"] or smoke["exit_code"]
        # 回归用例单独记录。构建与浏览器验收再核对同一份网页字节，避免把发布限制记成单测失败。
        if action in {"build", "check"} and result["exit_code"] == 0:
            original_scripts = partial(original_ad_scripts, root, settings) if standalone else None
            try:
                manifest = build_manifest(workspace, original_scripts=original_scripts)
                result["build_sha256"] = manifest["sha256"]
                if manifest.get("original_ad_scripts"):
                    result["original_ad_scripts"] = manifest["original_ad_scripts"]
            except (ValueError, OSError) as error:
                result.update(exit_code=1, output=result["output"] + "\n网页构建检查失败：" + str(error))
        if action == "check" and result["exit_code"] == 0:
            report = workspace / "evidence/import-browser.json"
            if not report.is_file():
                result.update(exit_code=1, output="浏览器验收缺少 evidence/import-browser.json")
        result.update(command=command, attempt=run.get("attempt", 1), source_before=before,
                      source_after=source_fingerprint(workspace))
        emit("validation_completed", "原工程验证完成" if result["exit_code"] == 0 else "原工程验证未通过", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def prepare_import_browser() -> str:
        """安装独立的浏览器验收依赖到 .game-agent/browser，不改原 package.json；脚本可从该目录导入 playwright。"""
        if standalone and run["stage"] in {"code", "test"} and not run.get("runtime_only"):
            dependencies = await import_runtime.install_project_dependencies(workspace)
            if dependencies and dependencies["exit_code"]:
                emit("runtime_prepared", "独立副本的原工程依赖安装失败", dependencies)
                return json.dumps(dependencies, ensure_ascii=False)
        result = await import_runtime.prepare_browser(workspace)
        emit("runtime_prepared", "已有工程浏览器验收环境准备完成", result)
        return json.dumps(result, ensure_ascii=False)

    # 只展示本阶段可执行的命令工具，减少模型误在策划/美术阶段运行修改验收。
    tools = [get_project_changes]
    if run.get("runtime_only"):
        return [*tools, prepare_import_browser, inspect_import_runtime, probe_import_gameplay]
    if unity_assets.sources(settings.get("engine_profile") or {}) and unity_assets.available():
        tools.append(export_unity_web_assets)
    if run["stage"] == "art":
        tools.append(replace_imported_texture)
        if settings.get("engine") == "static-web":
            tools.extend([prepare_import_browser, preview_imported_art])
    if run["stage"] == "prototype" and not standalone:
        tools.extend([prepare_project_environment, probe_import_gameplay])
    if run["stage"] in {"code", "test"}:
        tools.extend([validate_imported_project, prepare_import_browser])
        if run["stage"] == "test":
            tools.append(probe_import_gameplay)
    return tools


def delivers_source_archive(run: dict) -> bool:
    """独立换皮或编码直接交付可继续编辑的工程；正式流程在测试环节统一交付。"""
    return bool(run.get("source_import")) and not run.get("runtime_only") and (run["stage"] == "test" or
        (run.get("execution_mode") == "standalone" and run["stage"] in {"art", "code"}))


def verify_import_result(root: Path, workspace: Path, run: dict) -> None:
    """阶段门禁保护原始基线、指定文件与变更证据，不采信模型自述。"""
    record = import_runtime.import_record(workspace)
    if not record:
        raise ValueError("缺少导入工程的原始文件清单")
    baseline = record.get("runtime_baseline", {})
    if run.get("execution_mode") != "standalone" and not (baseline.get("ready") or baseline.get("development_ready")):
        raise ValueError("原工程尚未完成真实基线构建，请先调用 prepare_project_environment")
    changed = project_imports.changes(root, run["project_id"], workspace, record=record)
    protected = set(run["source_import"].get("preserve_paths", []))
    # 保护文件独立比较，即使文件位于构建目录也不能被差异报告的排除规则跳过。
    for name in protected:
        path = workspace / name
        if not path.is_file() or path.is_symlink():
            raise ValueError("删除了用户明确要求原样保留的文件：" + name)
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != record["files"][name]:
            raise ValueError("修改了用户明确要求原样保留的文件：" + name)
    if delivers_source_archive(run):
        directory = import_runtime.plain_path(workspace, "evidence")
        directory.mkdir(exist_ok=True)
        import_runtime.plain_path(directory, "import-changes.json").write_text(json.dumps(changed, ensure_ascii=False, indent=2))
        releases = import_runtime.plain_path(workspace, "releases")
        releases.mkdir(exist_ok=True)
        # 源码交付包排除依赖与平台证据，保留所有原配置及实际修改后的工程文件。
        with zipfile.ZipFile(import_runtime.plain_path(releases, "modified-project.zip"), "w", zipfile.ZIP_DEFLATED) as archive:
            for directory, dirs, files in os.walk(workspace, followlinks=False):
                dirs[:] = [name for name in dirs if name not in project_imports.SKIP_DIRS | project_imports.RESERVED_DIRS]
                for name in files:
                    path = Path(directory) / name
                    if path.is_file() and not path.is_symlink():
                        archive.write(path, path.relative_to(workspace).as_posix())
