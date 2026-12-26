"""已有工程专用工具；复用阶段状态与事件，文件编辑仍使用 DeepAgents 原生工具。"""

import asyncio
import hashlib
import json
import os
import re
import time
import zipfile
from contextlib import asynccontextmanager
from functools import partial
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated, Literal, NamedTuple
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from langchain_core.tools import tool

from app.services.workflow import (
    import_runtime, link_brand, project_imports, recovery_checks, recovery_motion, recovery_reports, recovery_scope, unity_assets,
)
from app.services.workflow.project_engines import host_bound_source
from app.services.workflow.level_assets import require_level_assets
from app.services.workflow.package_optimizer import package_tools, stage_for_run
from app.services.workflow.production_tools import has_art_work
from app.services.workflow.publishing import build_manifest
from app.services.workflow.recovery_validation import probe_evidence, recovery_input, same_smoke, verify_recovery
from app.services.workflow.validation import (
    attempt_validations, changed_validation_error, checked_same_build, relaxed_verification,
    required_validations, validation_failure,
)
from app.services.workflow.validation_inputs import record_source_fingerprint
from app.services.workflow.verification_policy import allow_optional_imports, run_only, recovery_smoke
from app.services.workflow.verification_reuse import attest_environment, reused_evidence_intact
from app.services.workflow.web_resources import original_ad_scripts, original_package_resources
from app.services.workflow.workspace import run_workspace_io, source_fingerprint, source_snapshot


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
    expect_text: str | None = Field(default=None, min_length=1, max_length=200)


def _browser_report_version(workspace: Path) -> tuple[int, int] | None:
    """只比较本次项目脚本前后的文件身份和写入时间，不把上一轮的平台结果当成项目报告。"""
    report = import_runtime.plain_path(workspace, "evidence/import-browser.json")
    if not report.is_file():
        return None
    stat = report.stat()
    return stat.st_ino, stat.st_ctime_ns


def _loaded_levels(workspace: Path) -> list[str]:
    """只读取当前独立浏览器已完成的请求，归档时再与同轮构建内的声明取交集。"""
    report = import_runtime.plain_path(workspace, "evidence/import-browser.json")
    if report.stat().st_size > 2_000_000:
        return []
    try:
        data = json.loads(report.read_bytes())
    except ValueError:
        return []
    if not isinstance(data, dict) or not isinstance(data.get("views"), list):
        return []
    return sorted({name for view in data["views"] if isinstance(view, dict) and isinstance(view.get("levelAssets"), list)
                   for name in view["levelAssets"][:256] if isinstance(name, str) and len(name) <= 512})[:256]


@asynccontextmanager
async def _baseline_budget(run: dict, emit, operation: str):
    """仅限制正式原型复核的实际工具耗时；读资料、等待用户和最终版本的验收不占预算。"""
    if run["stage"] != "prototype":
        yield
        return
    full = run.get("baseline_mode") == "full"
    probes, seconds = (8, 1200) if full else (3, 600)
    records = [item["data"] for item in run.get("events", []) if item["type"] == "baseline_operation"]
    used = sum(item["elapsed_seconds"] for item in records)
    count = sum(item["operation"] == operation for item in records)
    if used >= seconds or count >= (probes if operation == "probe" else 2):
        raise ValueError("本轮原版复核已到上限，请依据现有证据提交原型报告，列出尚未验证的部分")
    started = time.monotonic()
    try:
        async with asyncio.timeout(seconds - used):
            yield
    except TimeoutError as error:
        raise ValueError("原版复核已超时，请依据现有证据记录阻塞，不再重复探查") from error
    finally:
        await run_workspace_io(emit, "baseline_operation", "已记录原版复核耗时", {
            "operation": operation, "elapsed_seconds": round(time.monotonic() - started, 3),
        })


class FileReplacement(NamedTuple):
    """落盘前的完整变更。批处理预检和回滚都使用同一份原字节及回执。"""
    original: bytes
    content: bytes
    receipt: dict


def prepare_imported_texture(workspace: Path, settings: dict, record: dict | None, candidate: str,
                             destination: str, expected_sha256: str) -> FileReplacement:
    """单图和批量换皮共用原文件、保护清单与真实尺寸校验。这里只准备字节，不落盘。"""
    from app.services.workflow.art_processing import IMAGE_FORMATS, MAX_IMAGE_BYTES, texture_replacement
    name = project_imports.relative_path(destination)
    source = import_runtime.plain_path(workspace, project_imports.relative_path(candidate))
    target = import_runtime.plain_path(workspace, name)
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
    source_bytes = source.read_bytes()
    content = texture_replacement(original, source_bytes)
    if len(content) > MAX_IMAGE_BYTES:
        raise ValueError("候选图按原格式编码后超过10MB")
    result = {"path": name, "sha256": hashlib.sha256(content).hexdigest(), "source_path": candidate,
              "previous_sha256": expected_sha256, "source_sha256": hashlib.sha256(source_bytes).hexdigest(),
              "size": len(content)}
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
    return FileReplacement(original, content, result)


def replace_file_bytes(target: Path, content: bytes) -> None:
    """校验完成后在同目录原子替换，沿用原文件模式与路径。"""
    with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
        temporary = Path(temp.name)
    try:
        temporary.write_bytes(content)
        temporary.chmod(target.stat().st_mode & 0o777)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)


def _private_h5(run: dict) -> bool:
    """原包外链清单仍只供已有静态 H5 私有包使用，和本地缺件处理互相独立。"""
    source = run["source_import"]
    return (run.get("package_policy") == "h5-v1" and not run.get("auto_publish") and not run.get("three_recovery")
            and source.get("engine") == "static-web" and bool(source.get("upload_id")))


def import_build_manifest(root: Path, workspace: Path, run: dict, resources: list[dict] | None = None) -> dict:
    """正常构建和旧工单恢复共用资源检查，保持原有的外链范围。"""
    source = run["source_import"]
    scripts = None
    if _private_h5(run):
        if resources is None:
            resources = original_package_resources(root, source)
    elif run.get("execution_mode") == "standalone":
        scripts = partial(original_ad_scripts, root, source)
    return build_manifest(workspace, original_scripts=scripts, package_resources=resources,
                          allow_optional_assets=allow_optional_imports(run))


def create_import_tools(root: Path, workspace: Path, run: dict, emit, *, manifest_dir: Path | None = None, load_run=None):
    settings = run["source_import"]
    standalone = run.get("execution_mode") == "standalone"
    brand = run.get("link_brand")
    unity = run.get("unity_recovery")
    recovery = recovery_input(run)
    incremental = bool(recovery and recovery_scope.enabled(run))
    current_run = load_run or (lambda: run)
    build_only = run_only(run)
    mode = relaxed_verification(run)
    baseline_mode = run.get("baseline_mode", "auto")
    # 只构建的正式流程也可能跳过原版安装，首次编译按需准备依赖。
    prepare_dependencies = standalone or baseline_mode == "reuse" or (build_only and not (workspace / "node_modules").is_dir())
    with_art = has_art_work(run)
    local_package = _private_h5(run)

    def final_resources() -> list[dict] | None:
        """私有 H5 构建沿用原包逐页核实的资源。公开发布仍使用原有离线约束。"""
        return original_package_resources(root, settings) if local_package else None

    @tool
    def inspect_three_recovery() -> str:
        """读取导入工程的 Three.js 依据、动画片段、素材路径和离线模块入口。无需重复扫描压缩包。"""
        from app.services.workflow.three_recovery import inspect
        return json.dumps(inspect(workspace, run), ensure_ascii=False)

    @tool
    def inspect_unity_recovery() -> str:
        """核对用户上传的原程序、数据、框架、加载器与 Web 层文件，列出局内改造范围。"""
        from app.services.workflow.unity_recovery import inspect
        result = inspect(workspace, run, import_runtime.import_record(workspace))
        emit("unity_baseline_checked", "已核对 Unity WebGL 原版组件与工程来源", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def export_unity_web_assets(source: str = "") -> str:
        """从导入的 Unity WebGL 数据导出 PNG、静态 OBJ、材质和动画等原生 JSON、逐项清单及 Three.js 加载示例。单入口可省略 source，多入口分别调用。"""
        result = await unity_assets.export(workspace, settings["engine_profile"], source)
        await run_workspace_io(emit, "unity_assets_exported", "Unity 美术资源已实际解析并归档", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def prepare_project_environment() -> str:
        """正式原型阶段采集原版基线。ready 表示启动检查通过；development_ready 表示可带已记录的问题继续开发，仍需验证最终版本。"""
        if standalone or run["stage"] != "prototype":
            raise ValueError("原工程基线只在原型定义阶段建立")
        current = await run_workspace_io(current_run)
        # 同一运行的成功结果可直接引用，强制复核也只在首次调用时刷新旧缓存。
        previous = next((e["data"] for e in reversed(current.get("events", [])) if e["type"] == "import_baseline_checked"), {})
        if previous.get("ready") or previous.get("development_ready"):
            return json.dumps({**previous, "reused": True}, ensure_ascii=False)
        async with _baseline_budget(current, emit, "prepare"):
            result = await import_runtime.prepare_environment(root, workspace, run["project_id"], settings,
                                                              mode=baseline_mode, private_package=local_package)
        if result["ready"]:
            message = "原工程启动检查通过"
        elif result.get("mode") == "minimal":
            message = "原工程已核对构建入口，未运行单元测试和浏览器检查"
        elif result.get("development_ready"):
            message = "原工程可继续开发，外部广告不可用，页面运行异常待重验"
        else:
            message = "原工程运行基线未通过，请查看构建及浏览器报告"
        await run_workspace_io(emit, "import_baseline_checked", message, result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def inspect_import_runtime(entries: Annotated[list[str], Field(max_length=4)] | None = None) -> str:
        """只读试玩静态原包。先 prepare_import_browser，再调用本工具。默认检查工程入口，可额外指定内层 HTML。对每个入口进行桌面和手机真实加载并返回响应头、Unity 初始化观察和报告。"""
        await run_workspace_io(emit, "validation_started", "开始执行原包浏览器试玩", {"command": "import:runtime", "attempt": run.get("attempt", 1)})
        result = await import_runtime.inspect_static_runtime(workspace, settings, entries or [])
        result["attempt"] = run.get("attempt", 1)
        await run_workspace_io(emit, "validation_completed", "原包浏览器试玩完成" if result["exit_code"] == 0 else "原包浏览器试玩未通过", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def probe_import_gameplay(
        actions: Annotated[list[GameplayAction], Field(min_length=1, max_length=24)],
        viewport: Literal["desktop", "mobile"] = "desktop", entry: str = "index.html",
    ) -> str:
        """在当前暂存游戏上开启新浏览器会话，按序等待、点击、按键或滑动，每步保存截图。可用 expect_text 断言操作后出现的可见文字。entry 可为包内独立游戏页。"""
        relative = project_imports.relative_path(entry)
        # 独立美术可能刚写回新图，重新暂存以免截到上一次预览的旧构建。其他阶段沿用已验证的基线。
        if standalone and with_art and settings.get("engine") == "static-web":
            await run_workspace_io(stage_for_run, workspace, current_run())
        build = import_runtime.build_directory(workspace)
        page = import_runtime.plain_path(build, relative)
        if page.suffix.lower() not in {".html", ".htm"} or not page.is_file():
            raise ValueError("请选择已构建的包内 HTML 入口")
        directory = f"evidence/gameplay/{uuid4().hex}"
        plan = {"viewport": viewport, "entry": relative, "directory": directory,
                "actions": [step.model_dump() for step in actions]}
        if local_package:
            plan["resources"] = await run_workspace_io(final_resources)
        if recovery:
            plan["recovery"] = True
            manifest = await run_workspace_io(build_manifest, workspace, validate_links=False)
        current = await run_workspace_io(current_run)
        async with _baseline_budget(current, emit, "probe"):
            result = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs",
                                                             json.dumps(plan)], timeout=360)
        result.update(directory=directory, entry=relative, viewport=viewport)
        if run.get("link_pipeline"):
            result.update(player_inputs=[a.action for a in actions if a.action in {"tap", "press", "swipe"}],
                          attempt=run.get("attempt", 1))
        if recovery and result["exit_code"] == 0:
            # 探查与正式浏览器检查绑定同一份网页构建，入口和截图不能事后替换。
            current = await run_workspace_io(build_manifest, workspace, validate_links=False)
            if current["sha256"] != manifest["sha256"]:
                raise ValueError("操作期间网页构建发生变化，请重新探查")
            record = import_runtime.import_record(workspace)
            result["recovery_evidence"] = await run_workspace_io(probe_evidence, workspace, run, directory, record, current)
        await run_workspace_io(emit, "import_gameplay_probed", "已执行原工程浏览器操作探查", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    def get_project_changes() -> str:
        """比较导入原版与当前工程，列出新增、修改、删除文件；不改变工作区或原版。"""
        result = project_imports.changes(root, run["project_id"], workspace, record=import_runtime.import_record(workspace))
        if recovery:
            result["recovery"] = recovery
        emit("import_changes_checked", "已核对原工程修改范围", result)
        if incremental and run["stage"] in {"code", "test"}:
            # 原始导入差异留档。模型只需本轮改动，避免把历史成果当成本次工作量。
            current = current_run()
            if run["stage"] == "test":
                names = current["change_scope"]["paths"]
            else:
                names = sorted(recovery_scope.changed_paths(workspace, current, source_snapshot(workspace)))
            result = {"original_diff": {k: len(result[k]) for k in ("added", "modified", "deleted")},
                      "development_changes": names[:40], "development_count": len(names)}
        return json.dumps(result, ensure_ascii=False)

    @tool
    def inspect_original_motion(offset: int = 0, limit: int = 0) -> str:
        """先核原版并生成 workflow/original-motion.json。默认统计，按需用 offset、limit 分页取编号。"""
        return recovery_motion.inspect_original(workspace, import_runtime.import_record(workspace), emit,
                                                offset=max(0, offset), limit=min(100, max(limit, 0)) if incremental else None)

    @tool
    def check_motion_plan(check_review: bool = False, focus: list[str] | None = None) -> str:
        """核对 tests/motion-plan.json。开发改游戏前先通过。返修可传 focus 场景 key，keys 为对照范围，targets 给出定位信息。"""
        current = current_run()
        groups, plan = recovery_checks.motion_plan(workspace, current, focus=focus, implemented=run["stage"] == "test")
        if check_review:
            recovery_motion.review(workspace, groups, unsampled=plan.get("unsampled", ()))
        payload = dict(plan)
        if incremental:
            previous = recovery_scope.last_event(current, "original_motion_planned")
            payload.update(requested_focus=focus if focus is not None else previous.get("requested_focus", []),
                           attempt=run.get("attempt", 1))
        emit("original_motion_planned", "已核对原版表现与分场景映射", payload)
        if incremental and plan.get("keys") and len(plan["keys"]) <= 5:
            # 给开发和验收直接定位已选场景，不重复传完整映射。展示字段不进入冻结签收数据。
            targets = {}
            for key in plan["keys"]:
                group = groups[key]
                targets[key] = {"items": group["items"], "file": group["file"], "trigger": group["trigger"][:120],
                                "expected": group["expected"][:180], "tests": group.get("tests", [])[:5]}
            plan = {**plan, "targets": targets}
        return json.dumps(plan, ensure_ascii=False)

    @tool
    async def probe_original_motion() -> str:
        """用暂存构建执行 scripts/motion-check.mjs。平台只对 check_motion_plan 返回的 keys 抓取不同阶段的画面并记录摘要。"""
        current = await run_workspace_io(current_run)
        _, plan = await run_workspace_io(recovery_checks.motion_plan, workspace, current)
        if not plan["keys"]:
            return json.dumps({"keys": [], "skipped": "本次无表现复验项"}, ensure_ascii=False)
        directory = "evidence/motion/" + uuid4().hex
        request = json.dumps({"directory": directory, "keys": plan["keys"], "unsampled": plan.get("unsampled", [])})
        manifest = await run_workspace_io(build_manifest, workspace, validate_links=False)
        source = await run_workspace_io(source_fingerprint, workspace)
        if incremental:
            previous = recovery_scope.last_event(current, "original_motion_probed")
            if (previous.get("exit_code") == 0 and previous["source"] == source
                    and previous["build_sha256"] == manifest["sha256"] and previous["plan"] == plan):
                try:
                    files = await run_workspace_io(recovery_motion.frame_receipt, workspace, previous["directory"], plan["keys"])
                    if files == previous["files"]:
                        return json.dumps({"reused": True, "directory": previous["directory"], "keys": plan["keys"]})
                except (ValueError, OSError):
                    # 旧图缺失或损坏时重新取证，禁止用旧回执交付。
                    pass
            await recovery_checks.ensure_browser(workspace)
        started = time.monotonic()
        result = {"directory": directory, "attempt": run.get("attempt", 1), "plan": plan,
                  "source": source, "build_sha256": manifest["sha256"], "exit_code": 1}
        await run_workspace_io(emit, "original_motion_started", "开始分场景记录动画、特效和教学画面", {"directory": directory})
        try:
            result.update(await import_runtime.execute(workspace, ["node", "/opt/game-agent/motion-check.mjs",
                                                                  request], timeout=600))
            if result["exit_code"] == 0:
                current = await run_workspace_io(build_manifest, workspace, validate_links=False)
                if current["sha256"] != manifest["sha256"] or await run_workspace_io(source_fingerprint, workspace) != source:
                    raise ValueError("动效取证期间工程或构建发生变化，请重验")
                result["files"] = await run_workspace_io(recovery_motion.frame_receipt, workspace, directory, plan["keys"])
        except (OSError, ValueError, TimeoutError) as exc:
            result.update(exit_code=1, output=f"动效取证未完成 {exc or '超时'}")
        result["duration_ms"] = round((time.monotonic() - started) * 1000)
        await run_workspace_io(emit, "original_motion_probed", "动效分场景取证结束", result)
        # 完整截图哈希保存在可信事件中，模型读取本轮报告和原图做视觉判断。
        return json.dumps({k: v for k, v in result.items() if k != "files"}, ensure_ascii=False)

    @tool
    def replace_imported_texture(candidate: str, destination: str, expected_sha256: str) -> str:
        """美术换皮：把工作区候选图替换到原 PNG/JPEG/WebP 路径，保持宽高和真实格式。expected_sha256 使用 inspect_assets 核对的目标当前哈希。"""
        if not has_art_work(run):
            raise ValueError("仅允许在美术或包含换皮的独立编码阶段替换贴图")
        change = prepare_imported_texture(
            workspace, settings, import_runtime.import_record(workspace), candidate, destination, expected_sha256)
        replace_file_bytes(import_runtime.plain_path(workspace, change.receipt["path"]), change.content)
        emit("image_processed", "已按原尺寸和编码替换工程贴图", change.receipt)
        return json.dumps(change.receipt, ensure_ascii=False)

    def preview_asset(build: Path, asset: str) -> dict:
        """桌面和竖屏素材都从同一份构建中校验，预期哈希只能由服务器计算。"""
        name = project_imports.relative_path(asset)
        image = import_runtime.plain_path(build, name)
        # 这里只读取文件哈希，SVG 由隔离浏览器按游戏内实际引用加载，不交给位图工具解码。
        if image.suffix.lower() not in {".png", ".webp", ".jpeg", ".jpg", ".svg"}:
            raise ValueError("asset 只支持 PNG、JPEG、WebP 或 SVG 图片。请将网页入口传给 entry")
        if not image.is_file():
            raise ValueError("网页输出中未找到该贴图。请先核对素材已写回，再用相对网页输出根的路径调用")
        with image.open("rb") as stream:
            return {"asset": name, "sha256": hashlib.file_digest(stream, "sha256").hexdigest()}

    @tool
    async def preview_imported_art(asset: str, entry: str = "index.html", portrait_asset: str | None = None) -> str:
        """实测写回的 PNG、JPEG、WebP 或 SVG。asset 为通用或横版图，手机竖屏另用一张图时同时传 portrait_asset。entry 是游戏 HTML，不带查询参数或锚点。路径均相对网页输出根。返回分视口截图、资源哈希和可见图片证据。"""
        entry = project_imports.relative_path(entry)
        await run_workspace_io(stage_for_run, workspace, current_run())
        build = import_runtime.build_directory(workspace)
        default = preview_asset(build, asset)
        portrait = preview_asset(build, portrait_asset) if portrait_asset is not None else default
        page = import_runtime.plain_path(build, entry)
        # 原工程可能自带 tools/ 下的网页，只有确实未进入暂存区时才提示排除规则。
        if entry.startswith("tools/") and not page.is_file():
            raise ValueError("此 tools/ 页面没有进入网页构建。请使用原游戏入口或实际运行的内层 HTML 核验，勿用辅助页代替游戏画面")
        if page.suffix.lower() not in {".html", ".htm"} or not page.is_file():
            raise ValueError("请选择实际引用贴图的 HTML 入口")
        directory = f"evidence/art-preview/{uuid4().hex}"
        plan = {"mode": "art", "entry": entry, "directory": directory, **default}
        if portrait_asset is not None:
            plan["portrait"] = portrait
        if run.get("package_policy") == "h5-v1":
            await recovery_checks.ensure_browser(workspace)
        result = await import_runtime.execute(workspace, ["node", "/opt/game-agent/browser-check.mjs", json.dumps(plan)])
        report = import_runtime.plain_path(workspace, directory + "/report.json")
        views = json.loads(report.read_bytes())["views"] if report.is_file() else []
        # 与浏览器的选择规则一致，转屏后的手机使用横版资源。
        received = {v["name"] for v in views
                    if v.get("receivedSha256") == (portrait if v["name"] == "mobile" else default)["sha256"]}
        visible = {v["name"] for v in views if v.get("imageScreenshot") and not v.get("requiresLandscape")} & received
        result.update(**default, entry=entry, report=directory + "/report.json" if views else None,
                      received_on=sorted(received), visible_on=sorted(visible), views=views)
        if portrait_asset is not None:
            result["portrait"] = portrait
        await run_workspace_io(emit, "art_preview_checked", "已实测当前网页贴图，按视口记录加载和显示结果", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def submit_recovery_review(summary: str, verdict: Literal["PASS", "REPAIR"] = "PASS",
                                     comparisons: dict[str, str] | None = None, defects: list[str] | None = None) -> str:
        """作为最后一步单独调用，成功后结束本阶段。summary 写观察和限制，comparisons 只填抽查 key 对照，退回用 REPAIR 和 defects。"""
        if run["stage"] == "code" and verdict == "PASS" and run.get("h5_base", {}).get("sha256"):
            # 在冻结交接文件前发现操作清单格式错误，避免测试阶段只能退回重修。
            await run_workspace_io(recovery_checks.smoke_actions, workspace, None, GameplayAction)
        current = await run_workspace_io(current_run)
        result = await run_workspace_io(
            recovery_reports.save_review, workspace, current, emit, summary, verdict, comparisons, defects,
        )
        return json.dumps(result, ensure_ascii=False)

    @tool("validate_imported_project")
    async def validate_incremental(action: Literal["build", "test"] = "build", timeout_seconds: int = 300,
                                   cases: list[str] | None = None) -> str:
        """开发 build 暂存，test 自动选关联测试。单点可传 cases 用例路径，交接前用不带 cases 的 test 确认范围。"""
        return await recovery_checks.validate(workspace, current_run, emit, manifest_dir, action, timeout_seconds,
                                              cases, None, GameplayAction)

    @tool("validate_imported_project")
    async def validate_final(action: Literal["check"] = "check", timeout_seconds: int = 300,
                             actions_by_view: dict[str, list[GameplayAction]] | None = None) -> str:
        """自动暂存并用 tests/smoke.mjs 或 smoke.json 做双端实操。旧工程也可传 desktop、mobile 两组 actions_by_view。"""
        return await recovery_checks.validate(workspace, current_run, emit, manifest_dir, action, timeout_seconds,
                                              None, actions_by_view, GameplayAction)

    @tool
    async def validate_imported_project(action: str = "build", timeout_seconds: int | None = None) -> str:
        """依次调用 build、test、check。build 暂存构建并核对资源引用，test 执行用例，check 执行 scripts/import-check.mjs 及平台浏览器。静态 H5 试玩脚本默认限时 600 秒，其余默认 300 秒。"""
        if mode == "none" or (mode == "basic" and action != "build" and not (recovery_smoke(run) and action == "check")):
            raise ValueError("本轮未授权该验证命令。仅构建时只能使用 build")
        if (run["stage"] not in {"code", "test"} and mode != "basic") or action not in {"build", "test", "check"}:
            raise ValueError("原工程验证只在代码与测试阶段使用 build/test/check")
        command = "import:" + action
        await run_workspace_io(emit, "validation_started", "开始执行原工程验证", {"command": command, "attempt": run.get("attempt", 1)})
        # 双端逐场景试玩在无硬件加速的构建环境可能超过五分钟。只延长减包项目的试玩脚本，尊重显式时限。
        if timeout_seconds is None:
            timeout_seconds = 600 if action == "check" and run.get("package_policy") == "h5-v1" else 300
        timeout_seconds = min(max(timeout_seconds, 1), 600)
        before = await run_workspace_io(record_source_fingerprint, workspace, manifest_dir)
        if action == "build":
            # 轻量构建没有浏览器安装工具，按导入声明单独准备构建依赖。
            install = None
            if mode == "basic" and prepare_dependencies and settings.get("build_command"):
                install = await import_runtime.install_project_dependencies(workspace)
            if install and install["exit_code"]:
                result = install
            elif settings.get("build_command"):
                result = await import_runtime.execute(workspace, ["npm", "run", "build"], timeout=timeout_seconds)
            else:
                result = {"exit_code": 0, "output": "原静态工程无需编译", "sandbox": "无需执行"}
            if result["exit_code"] == 0:
                try:
                    # 旧恢复工程中的动效验收辅助脚本仍排除在运行包外。
                    result["staging"] = await run_workspace_io(
                        stage_for_run, workspace, current_run(), recovery_build=build_only and bool(recovery))
                except (ValueError, OSError) as error:
                    result.update(exit_code=1, output=result["output"] + "\n原工程暂存失败：" + str(error))
        else:
            args = ["node", "scripts/import-check.mjs"] if action == "check" else (["npm", "test"] if settings.get("test_command") else ["node", "--test"])
            previous = _browser_report_version(workspace) if action == "check" else None
            # 原包没有专用验收脚本时，链接改名/换 Logo 只需提供一套平台可复核的双端测试。
            if (brand and action == "check" and not import_runtime.plain_path(workspace, args[1]).is_file()
                    and args[1] not in (import_runtime.import_record(workspace) or {}).get("files", {})):
                result = {"exit_code": 0, "output": "原工程未提供专用验收脚本，使用平台双端简测"}
            else:
                result = await import_runtime.execute(workspace, args, timeout=timeout_seconds)
        if action == "test" and not settings.get("test_command") and re.search(r"^# tests 0\s*$", result["output"], re.M):
            result.update(exit_code=1, output=result["output"] + "\n未执行任何测试，请补充原功能与本次需求的回归测试")
        browser_input = None
        resources = None
        if action == "check" and (import_runtime.build_directory(workspace) / "index.html").is_file():
            # 两项检查独立记录。项目脚本缺失或失败也能取得浏览器诊断，正式验收仍要求两项都通过。
            result["project_check_exit_code"] = result["exit_code"]
            # 项目检查偶尔会写入平台保留的同名文件。保留失败现场，但不将其用作平台验收依据。
            current = _browser_report_version(workspace)
            if current and current != previous:
                archived = f"evidence/project-browser-{uuid4().hex}.json"
                import_runtime.plain_path(workspace, "evidence/import-browser.json").rename(workspace / archived)
                result["project_browser_report"] = archived
            if result["exit_code"] == 0:
                try:
                    manifest = await run_workspace_io(build_manifest, workspace, validate_links=False)
                    browser_input = manifest["sha256"]
                except (ValueError, OSError) as error:
                    result.update(exit_code=1, output=result["output"] + "\n浏览器启动前无法核对暂存文件：" + str(error))
            browser_args = ["node", "/opt/game-agent/browser-check.mjs"]
            resources = await run_workspace_io(final_resources)
            if brand:
                try:
                    plan = await run_workspace_io(link_brand.smoke_plan, workspace, GameplayAction, resources)
                    if recovery_smoke(run):
                        await recovery_checks.ensure_browser(workspace)
                        if unity:
                            plan.update(renderer="unity", unity=unity["components"], reskin=brand["reskin"])
                        else:
                            plan.update(renderer="three")
                    browser_args.append(json.dumps(plan))
                    smoke = await import_runtime.execute(workspace, browser_args, timeout=timeout_seconds)
                except (ValueError, OSError) as error:
                    smoke = {"exit_code": 1, "output": "浏览器验收失败：" + str(error)}
            else:
                if resources is not None:
                    browser_args.append(json.dumps({"resources": resources}))
                smoke = await import_runtime.execute(workspace, browser_args)
            result["output"] += "\n" + smoke["output"]
            result["browser_exit_code"] = smoke["exit_code"]
            result["exit_code"] = result["exit_code"] or smoke["exit_code"]
        # 回归用例单独记录。构建与浏览器验收再核对同一份网页字节，避免把发布限制记成单测失败。
        if action in {"build", "check"} and result["exit_code"] == 0:
            try:
                manifest = await run_workspace_io(import_build_manifest, root, workspace, run, resources)
                if action == "check" and manifest["sha256"] != browser_input:
                    raise ValueError("浏览器验收期间构建字节发生变化，需对最终构建重新执行 import:check")
                if brand and action == "check":
                    result.update(await run_workspace_io(link_brand.verify_browser, root, workspace, run, manifest, plan))
                result["build_sha256"] = manifest["sha256"]
                if missing := manifest.get("missing_optional_resources"):
                    result["missing_optional_resources"] = missing
                    result["output"] += "\n缺少可选图标或按需加载的模块，相关功能可能不可用：" + "、".join(missing[:5])
                if manifest.get("original_ad_scripts"):
                    result["original_ad_scripts"] = manifest["original_ad_scripts"]
            except (ValueError, OSError) as error:
                result.update(exit_code=1, output=result["output"] + "\n网页构建检查失败：" + str(error))
        if action == "check" and result["exit_code"] == 0:
            report = workspace / "evidence/import-browser.json"
            if not report.is_file():
                result.update(exit_code=1, output="浏览器验收缺少 evidence/import-browser.json")
            elif run.get("package_policy") == "h5-v1":
                loaded = await run_workspace_io(_loaded_levels, workspace)
                if loaded:
                    result["loaded_levels"] = loaded
        after = await run_workspace_io(record_source_fingerprint, workspace, manifest_dir)
        result.update(command=command, attempt=run.get("attempt", 1), source_before=before, source_after=after)
        await run_workspace_io(attest_environment, run, workspace, result)
        await run_workspace_io(emit, "validation_completed", "原工程验证完成" if result["exit_code"] == 0 else "原工程验证未通过", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def prepare_import_browser() -> str:
        """安装独立的浏览器验收依赖到 .game-agent/browser，不改原 package.json；脚本可从该目录导入 playwright。"""
        if prepare_dependencies and run["stage"] in {"code", "test"} and not run.get("runtime_only"):
            dependencies = await import_runtime.install_project_dependencies(workspace)
            if dependencies and dependencies["exit_code"]:
                await run_workspace_io(emit, "runtime_prepared", "原工程依赖安装失败", dependencies)
                return json.dumps(dependencies, ensure_ascii=False)
        result = await import_runtime.prepare_browser(workspace)
        await run_workspace_io(emit, "runtime_prepared", "已有工程浏览器验收环境准备完成", result)
        return json.dumps(result, ensure_ascii=False)

    # 只展示本阶段可执行的命令工具，减少模型误在策划/美术阶段运行修改验收。
    tools = [get_project_changes]
    if run.get("three_recovery") and run["stage"] in {"art", "code"}:
        tools.append(inspect_three_recovery)
    if unity and run["stage"] in {"prototype", "art", "code"}:
        tools.append(inspect_unity_recovery)
    if run.get("package_policy") == "h5-v1" and not run.get("runtime_only") and not host_bound_source(settings):
        tools.extend(package_tools(workspace, run, emit, current_run))
    if recovery and run.get("motion_required") and not build_only:
        tools.append(inspect_original_motion)
        if run["stage"] in {"code", "test"}:
            tools.append(check_motion_plan)
            if not incremental or run["stage"] == "test":
                tools.append(probe_original_motion)
            if incremental:
                validator = validate_final if run["stage"] == "test" else validate_incremental
                # 简测和动效工具会按需准备固定版本的浏览器，开发单测无需安装。
                return [*tools, validator, submit_recovery_review]
    if run.get("runtime_only"):
        return [*tools, prepare_import_browser, inspect_import_runtime, probe_import_gameplay]
    # 只读试玩已提前返回。纯编码与验收仅在明确选取导出技能时需要解析原生美术。
    export_assets = (run.get("context_version") != 2 or run["stage"] == "prototype"
                     or with_art or unity_assets.SKILL in run.get("skill_paths", []))
    if export_assets and unity_assets.sources(settings.get("engine_profile") or {}) and unity_assets.available():
        tools.append(export_unity_web_assets)
    if with_art:
        tools.append(replace_imported_texture)
        if not mode and settings.get("engine") == "static-web" and not recovery:
            if run["stage"] == "art":
                tools.append(prepare_import_browser)
            tools.append(preview_imported_art)
            if standalone and not host_bound_source(settings):
                tools.append(probe_import_gameplay)
    if run["stage"] == "prototype" and not standalone and not recovery and baseline_mode != "reuse":
        tools.append(prepare_project_environment)
        if baseline_mode != "minimal":
            tools.append(probe_import_gameplay)
    if mode:
        validate_imported_project.description = ("沿用已确认的构建，运行 check 实际验证双端游戏。"
                                                 if recovery_smoke(run) else "本轮仅构建。使用 action='build' 暂存工程，无需执行测试或浏览器验收。")
        return [*tools, validate_imported_project] if mode == "basic" else tools
    if run["stage"] in {"code", "test"}:
        if brand:
            validate_imported_project.description = ("依次执行 build、test、check。保留原工程既有测试，"
                                                     "check 用 tests/smoke.mjs 或 tests/smoke.json 实操双端，核对要求的改名、Logo 和局内换皮。")
        tools.extend([validate_imported_project, prepare_import_browser])
        if run["stage"] == "test" or recovery:
            tools.append(probe_import_gameplay)
    return tools


def delivers_source_archive(run: dict) -> bool:
    """独立换皮或编码直接交付可继续编辑的工程；正式流程在测试环节统一交付。"""
    if host_bound_source(run.get("source_import")):
        return False
    if run.get("game_delivery"):
        return True
    return bool(run.get("source_import")) and not run.get("runtime_only") and (run["stage"] == "test" or
        (run.get("execution_mode") == "standalone" and run["stage"] in {"art", "code"}))


async def complete_import_validations(tools: list, run: dict, workspace: Path, *, manifest_dir: Path | None = None) -> None:
    """正常结束后对冻结要求做一轮补验。输入变化或命令失败就停止，避免反复重试掩盖问题。"""
    if (not run.get("source_import") or run.get("runtime_only")
            or (run["stage"] not in {"code", "test"} and relaxed_verification(run) != "basic")):
        return
    # 按构建、单测、浏览器的实际依赖顺序执行；不改变旧运行冻结的命令或只读试玩的契约。
    required = required_validations(run)
    commands = [command for command in ("import:build", "import:test", "import:check") if command in required]
    if not commands:
        return
    current = await run_workspace_io(source_fingerprint, workspace)
    receipts = attempt_validations(run)
    # 续跑历史工单时，仅核对本轮需要的命令。过期的试玩报告不能导致有效构建重新执行。
    stable = {command: receipt for command, receipt in receipts.items()
              if command in commands and receipt.get("source_before") == receipt.get("source_after") == current}
    reused = {name: item for name, item in stable.items() if item.get("reused_from_attempt")}
    if reused and not await run_workspace_io(reused_evidence_intact, workspace, reused):
        # 复用后又安装了依赖或重写了报告，只补验失效证据；真正的失败仍要返回。
        for command in reused:
            del stable[command]
    for command in commands:
        if command in stable and stable[command].get("exit_code") != 0:
            raise validation_failure(run, command, stable[command])

    validator = next((tool for tool in tools if tool.name == "validate_imported_project"), None)
    build_sha256 = None
    for command in commands:
        if command in stable:
            if command == "import:test":
                continue
            if build_sha256 is None:
                try:
                    manifest = await run_workspace_io(build_manifest, workspace, validate_links=False)
                    build_sha256 = manifest["sha256"]
                except (OSError, ValueError):
                    # 暂存目录丢失或不完整时让真实构建/检查工具留下具体诊断。
                    pass
            if checked_same_build(stable[command], build_sha256):
                continue
        if validator is None:
            raise ValueError(f"本次缺少导入工程验证工具，无法对最终文件执行 {command}")
        result = json.loads(await validator.ainvoke({"action": command.removeprefix("import:")}))
        if result["exit_code"] != 0:
            raise validation_failure(run, command, result)
        if result["source_before"] != current or result["source_after"] != current:
            # 工具运行中自己改了源码，或发生了并发修改；不能混合多版文件的回执继续过关。
            entries = await run_workspace_io(source_snapshot, workspace)
            raise changed_validation_error(command, current, entries, manifest_dir)
        # 单测也可能写构建目录，下一项应重新核对浏览器将加载的实际字节。
        build_sha256 = result.get("build_sha256")


def verify_import_result(root: Path, workspace: Path, run: dict) -> dict:
    """按真实工程统计改动。所有模式都保留用户明确指定的保护文件。"""
    if host_bound_source(run.get("source_import")):
        raise ValueError("原包依赖原站，需提供可独立运行的工程后再验收")
    record = import_runtime.import_record(workspace)
    if not record:
        raise ValueError("缺少导入工程的原始文件清单")
    # 构建目录不会出现在源码差异里，因此保护文件始终独立核对。
    for name in set(run["source_import"].get("preserve_paths", [])):
        path = import_runtime.plain_path(workspace, name)
        if not path.is_file():
            raise ValueError("删除了用户明确要求原样保留的文件：" + name)
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != record["files"][name]:
            raise ValueError("修改了用户明确要求原样保留的文件：" + name)
    changed = project_imports.changes(root, run["project_id"], workspace, record=record)
    if unity := run.get("unity_recovery"):
        if unity != record["source_import"].get("origin", {}).get("unity_recovery"):
            raise ValueError("当前 Unity 恢复输入与服务器冻结清单不一致")
        if run["stage"] == "prototype" and not any(
                e["type"] == "unity_baseline_checked" and e["data"].get("package_sha256") == unity["package_sha256"]
                for e in run["events"]):
            raise ValueError("请先用 inspect_unity_recovery 核对原版程序和数据")
    if three := run.get("three_recovery"):
        if three != record["source_import"].get("origin", {}).get("three_recovery"):
            raise ValueError("当前 Three.js 恢复输入与服务器冻结清单不一致")
    if recovery_smoke(run):
        check = attempt_validations(run).get("import:check", {})
        if (check.get("exit_code") != 0 or set(check.get("brand_views", {})) != {"desktop", "mobile"}
                or not same_smoke(workspace, check)):
            raise ValueError("恢复缺少本轮桌面、手机实操及画面证据，不能归档")
    if run_only(run):
        # 工程构建只检查实际运行入口及其依赖，不再追加原型、品牌、动效或双端报告。
        return changed
    baseline_mode = run.get("baseline_mode", "auto")
    baseline = record.get("minimal_baseline" if baseline_mode == "minimal" else "runtime_baseline", {})
    recovery = recovery_input(run)
    if baseline_mode == "reuse":
        # 复用的是与原包绑定的清单。清单本身也须原样保留，不能伪造浏览器结果。
        from app.services.workflow.execution_plan import verify_baseline
        if not run.get("baseline_path") or not run.get("baseline_receipt"):
            raise ValueError("已审清单未与导入基线绑定")
        verify_baseline(workspace, run)
        baseline = {"development_ready": True}
    if baseline_mode == "full" and run["stage"] == "prototype" and run.get("execution_mode") != "standalone":
        if not any(item["type"] == "import_baseline_checked"
                   and (item["data"].get("ready") or item["data"].get("development_ready"))
                   for item in run.get("events", [])):
            raise ValueError("完整复核需要本次运行实际核验原工程启动情况")
    if not recovery and run.get("execution_mode") != "standalone" and not (baseline.get("ready") or baseline.get("development_ready")):
        raise ValueError("原工程尚未完成真实基线构建，请先调用 prepare_project_environment")
    if run.get("link_brand"):
        if relaxed_verification(run):
            link_brand.verify_unchecked(root, workspace, run, changed)
        else:
            receipt = attempt_validations(run).get("import:check", {})
            if (receipt.get("exit_code") != 0 or set(receipt.get("brand_views", {})) != {"desktop", "mobile"}
                    or not same_smoke(workspace, receipt)):
                raise ValueError("改版缺少本次双端操作、画面及实际接入证据，请重新执行 import:check")
    if recovery:
        verify_recovery(workspace, run, record, changed)
    elif run.get("link_pipeline"):
        if run["stage"] == "test" or (run["stage"] == "prototype" and baseline_mode != "minimal"):
            # 浏览器成功完成的真实操作由后端事件记录，同一次运行的人工文字或空截图不能代替。
            played = any(e["type"] == "import_gameplay_probed" and e["data"].get("exit_code") == 0
                         and e["data"].get("player_inputs") for e in run["events"])
            if not played:
                raise ValueError("请先使用 probe_import_gameplay 实际操作原版或改后关卡，并在阶段报告中核对结果")
        if run["stage"] == "prototype" and any(changed[k] for k in ("added", "modified", "deleted")):
            raise ValueError("原型试玩应使用冻结的原工程，请恢复原文件后重新试玩")
        if run["stage"] in {"art", "code"}:
            # 只计算本阶段实际交给玩家的改动，避免前序换皮、补测脚本或报告被计为已实现新关卡。
            before = run.get("initial_game_files", run["initial_snapshot"])
            candidates = [n for n in changed["added"] + changed["modified"] if not n.startswith(("tests/", "test/"))
                          and Path(n).suffix.lower() not in {".md", ".log"}]
            if not any(_changed_in_stage(workspace / n, before.get(n)) for n in candidates):
                raise ValueError("当前阶段尚未产生游戏文件变更，请完成实际换皮或关卡实现后再提交")
    return changed


def _write_validated_source(archive: zipfile.ZipFile, path: Path, relative: str, expected: str) -> None:
    """一次读取同时写入和校验，归档期间发生替换也不会把未经验证的字节交付给调用者。"""
    entry = zipfile.ZipInfo.from_file(path, relative)
    entry.compress_type = zipfile.ZIP_DEFLATED
    digest = hashlib.sha256()
    with path.open("rb") as source, archive.open(entry, "w") as target:
        while block := source.read(1024 * 1024):
            digest.update(block)
            target.write(block)
    if digest.hexdigest() != expected:
        raise ValueError("交付归档期间已验证的源码/资源发生变化，请重新验证：" + relative)


def write_runtime_archive(workspace: Path, run: dict) -> dict:
    """运行包绑定本次构建。保留旧验收包的双端约束及独立美术预览标记。"""
    preview = run.get("package_policy") == "h5-v1" and run.get("stage") == "art" and run.get("execution_mode") == "standalone"
    build_only = run_only(run) and not recovery_smoke(run)
    if preview:
        staging = stage_for_run(workspace, run)
    manifest = build_manifest(workspace, validate_links=False)
    check = attempt_validations(run).get("import:build" if build_only else "import:check", {})
    delivery = run.get("delivery_check")
    if run.get("game_delivery"):
        if not delivery or delivery["build_sha256"] != manifest["sha256"]:
            raise ValueError("运行包已偏离本版交付检查的构建")
    elif not preview and not checked_same_build(check, manifest["sha256"]):
        if build_only:
            raise ValueError("运行包必须与本次构建一致，请重新执行 import:build")
        raise ValueError("运行包必须与双端试玩构建一致")
    folder = import_runtime.plain_path(workspace, "releases")
    folder.mkdir(exist_ok=True)
    root = import_runtime.build_directory(workspace)
    target = import_runtime.plain_path(folder, "game-h5.zip")
    with NamedTemporaryFile(dir=folder, delete_on_close=False) as temp:
        temp.close()
        with zipfile.ZipFile(temp.name, "w", zipfile.ZIP_DEFLATED) as archive:
            for item in manifest["files"]:
                name = item["path"]
                _write_validated_source(archive, import_runtime.plain_path(root, name), name, item["sha256"])
        # 仅历史完整验收和独立美术预览沿用关卡清单检查。失败不替换已有运行包。
        levels = None
        if not build_only and run.get("package_policy") == "h5-v1":
            replay = None if preview else {"local_loaded": check.get("loaded_levels", [])}
            levels = require_level_assets(Path(temp.name), replay=replay)
        Path(temp.name).replace(target)
    archives = {}
    for path in (target, import_runtime.plain_path(folder, "modified-project.zip")):
        with path.open("rb") as file:
            archives[path.name] = {"bytes": path.stat().st_size, "sha256": hashlib.file_digest(file, "sha256").hexdigest()}
    receipt = {"run_id": run["id"], "build_sha256": manifest["sha256"], "archives": archives}
    if levels and (levels["declared"] or levels["dynamic_sources"] or levels["scan_truncated"]):
        receipt["level_assets"] = levels
    if delivery:
        receipt["verification"] = delivery["verification"]
    elif preview:
        receipt.update(verification="art-preview", optimization=staging["package"])
    elif build_only:
        receipt["verification"] = "build_only"
    with NamedTemporaryFile(dir=folder, delete_on_close=False) as temp:
        temp.write(json.dumps(receipt, indent=2, ensure_ascii=False).encode())
        temp.close()
        Path(temp.name).replace(import_runtime.plain_path(folder, "delivery.json"))
    return receipt


def write_import_archive(workspace: Path, changed: dict, *, store: Path, settings: dict,
                         verified_sources: dict[str, str] | None = None) -> None:
    """门禁完成后才生成本轮源码交付包，并保留实际核对的游戏文件差异。"""
    from app.services.workflow.artifact_privacy import RetiredArtifacts
    retired = RetiredArtifacts.load(store)
    protected = set(settings.get("preserve_paths", []))
    excluded = project_imports.SKIP_DIRS | project_imports.RESERVED_DIRS
    # 代码与测试阶段绑定源码清单。网页构建输出按导入配置交付，运行包另有构建字节回执。
    pending = {name: digest for name, digest in (verified_sources or {}).items()
               if not excluded.intersection(Path(name).parts[:-1])}
    output_prefix = settings["output_dir"] + "/" if settings.get("output_dir") else None
    directory = import_runtime.plain_path(workspace, "evidence")
    directory.mkdir(exist_ok=True)
    import_runtime.plain_path(directory, "import-changes.json").write_text(json.dumps(changed, ensure_ascii=False, indent=2))
    releases = import_runtime.plain_path(workspace, "releases")
    releases.mkdir(exist_ok=True)
    target = import_runtime.plain_path(releases, "modified-project.zip")
    with NamedTemporaryFile(dir=releases, delete=False) as temporary:
        staging = Path(temporary.name)
    try:
        # 只拦能按原件字节认出的退役平台工件，用户自己的同名文件继续原样交付。
        with zipfile.ZipFile(staging, "w", zipfile.ZIP_DEFLATED) as archive:
            for directory, dirs, files in os.walk(workspace, followlinks=False):
                dirs[:] = [name for name in dirs if name not in excluded]
                for name in files:
                    path = Path(directory) / name
                    if not path.is_file() or path.is_symlink():
                        continue
                    relative = path.relative_to(workspace).as_posix()
                    expected = pending.pop(relative, None)
                    # 已知密钥文件、依赖和缓存不进工程归档。新建游戏的生成目录只随运行包交付。
                    if project_imports.skip_import_path(relative):
                        continue
                    if not settings and verified_sources is not None and expected is None:
                        continue
                    if retired.matches_file(relative, path):
                        if relative in protected:
                            raise ValueError("要求原样保留的文件含已退役的运行工件，请调整保留范围：" + relative)
                        if expected is not None and not retired.matches(relative, expected):
                            raise ValueError("已验证文件在归档时被替换为退役工件，请重新验证：" + relative)
                        continue
                    if expected is not None:
                        _write_validated_source(archive, path, relative, expected)
                    elif verified_sources is not None and not (output_prefix and relative.startswith(output_prefix)):
                        raise ValueError("交付归档期间出现未验证的文件，请重新验证：" + relative)
                    else:
                        archive.write(path, relative)
        if pending:
            raise ValueError("交付归档缺少已验证的文件，请重新验证：" + "、".join(sorted(pending)[:8]))
        staging.replace(target)
    finally:
        staging.unlink(missing_ok=True)


def _changed_in_stage(path: Path, previous: str | None) -> bool:
    """对照本阶段启动时冻结的游戏文件摘要。"""
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() != previous
