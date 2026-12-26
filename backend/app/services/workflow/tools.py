"""按运行创建 DeepAgents 工具和中间件，隔离项目目录与事件回调。"""

import asyncio
import base64
import hashlib
import json
import shlex
from collections.abc import Callable
from contextlib import asynccontextmanager
from pathlib import Path

from langchain.agents.middleware import wrap_tool_call
from langchain_core.messages import ToolMessage
from langchain_core.tools import BaseTool, tool
from langgraph.errors import GraphBubbleUp

from app.services.workflow import delegation
from app.services.workflow.report_backend import WorkspaceBackend
from app.services.workflow.search_budget import SearchBudget
from app.services.workflow.skill_inputs import read_frozen_skill
from app.services.workflow.stages import STAGE_IDS
from app.services.workflow.validation import ASSET_SUFFIXES, is_test_script, read_frozen_knowledge, relaxed_verification
from app.services.workflow.validation_inputs import record_source_fingerprint
from app.services.workflow.verification_reuse import attest_environment
from app.services.workflow.web_runner import allowed_node_entry
from app.services.workflow.workspace import checked_child, normalize_reference, run_workspace_io, snapshot
from app.services.workflow.production_tools import create_production_tools, execute_web_command
from app.services.workflow.model_runtime import safe_error


def create_tool_guard(files: WorkspaceBackend, emit: Callable[[str, str, dict], None], *, link_stage: str | None = None,
                      search_budget: SearchBudget | None = None,
                      motion_events: list | None = None, incremental: bool = False, package_run: dict | None = None):
    """同一运行的文件操作互斥，独立生图可同时等待两次图片服务请求。

    DeepAgents 会并发执行同一模型回复中的工具调用。FilesystemBackend 的 edit
    是读、替换、写三个步骤，必须把整个工具调用放在锁内，读取和哈希记录也不能
    越过下一次写入。不同参考资料读取仍可并行。
    """
    workspace = files.cwd
    file_io_lock = asyncio.Lock()
    image_slots = asyncio.Semaphore(2)
    # 一次可委派多项，限制同一运行同时推理的子图数量；不影响串行任务。
    delegation_slots = asyncio.Semaphore(4)
    generating: dict[str, asyncio.Event] = {}
    # 只有本次运行的成功事件能解锁写入。恢复检查点时沿用该运行已完成的梳理。
    inspected = any(e["type"] == "original_motion_inspected" for e in motion_events or ())
    planned = any(e["type"] == "original_motion_planned" for e in motion_events or ())
    package_test = bool(package_run and package_run["stage"] == "test" and package_run.get("execution_mode") != "standalone")
    writes = package_run.get("events", []) if package_test else motion_events or ()
    new_scripts = {e["data"]["path"] for e in writes if e["type"] == "file_written"
                   and e["data"].get("tool") == "write_file"}
    file_io_tools = {"inspect_original_motion", "check_motion_plan", "probe_original_motion", "probe_import_gameplay", "inspect_import_runtime", "preview_imported_art", "prepare_project_environment", "prepare_import_browser", "validate_imported_project", "get_project_changes", "read_file", "write_file", "edit_file", "ls", "glob", "grep", "inspect_assets", "run_validation",
                     "prepare_web_runtime", "generate_art_image", "process_art_image", "check_store_materials",
                     "replace_imported_texture", "inspect_bundle",
                     "extract_reference_asset", "submit_recovery_review", "submit_milestone",
                     "analyze_package_size", "optimize_game_assets", "bake_game_assets", "audit_game_ads",
                     "eval", "batch_inspect_assets", "compare_asset_manifests",
                     "apply_asset_mapping", "batch_update_game_config", "record_asset_evidence", "copy_uploaded_image"}

    @asynccontextmanager
    async def file_access(call):
        # 按原顺序进入文件锁。遇到读写、裁切或验收，先等此前的生图全部落盘，
        # 期间不放行后续生图，避免读取半成品或绕过前一项文件操作。
        async with file_io_lock:
            if call["name"] != "generate_art_image":
                for finished in tuple(generating.values()):
                    await finished.wait()
                yield
                return

            args = call["args"]
            destination = args["destination"]
            if destination in generating:
                raise ValueError("目标图片正在生成，请勿重复提交同一路径")
            # 同批次可能先生成底图，再把底图作为参考图。失败时由工具检查参考图是否存在。
            for path in args.get("reference_paths") or ():
                if pending := generating.get(path):
                    await pending.wait()
            await image_slots.acquire()
            generating[destination] = asyncio.Event()

        # 图片服务调用不占文件锁。释放时不能再等文件锁，下一项可能已持锁等待本次完成。
        try:
            yield
        finally:
            generating.pop(destination).set()
            image_slots.release()

    async def call_and_record(request, handler):
        nonlocal inspected, planned
        name = request.tool_call["name"]
        if motion_events is not None and name in {"write_file", "edit_file", "replace_imported_texture", "generate_art_image",
                                                  "process_art_image", "extract_reference_asset", "check_motion_plan",
                                                  "optimize_game_assets", "bake_game_assets"}:
            if not inspected:
                raise ValueError("请先调用 inspect_original_motion 核验原版动画、特效和教学清单")
            if link_stage == "code" and not planned and name != "check_motion_plan":
                path = request.tool_call["args"].get("file_path", "").lstrip("/")
                if path != "tests/motion-plan.json" and not path.startswith("workflow/"):
                    if incremental and (workspace / "tests/motion-plan.json").is_file():
                        raise ValueError("已有 tests/motion-plan.json，请先调用 check_motion_plan 核对，再写入实现或测试文件")
                    raise ValueError("先写 tests/motion-plan.json，调用 check_motion_plan 检查全部编号，再改游戏")
        mutation = name in {"write_file", "edit_file"}
        if mutation:
            # DeepAgents 会缩写历史工具参数。禁止将缩写后的片段写回，仍允许以它作为旧文本进行修复。
            args = request.tool_call["args"]
            field = "content" if name == "write_file" else "new_string"
            value = args.get(field)
            if isinstance(value, str) and "...(argument truncated)" in value:
                raise ValueError("写入内容含历史参数截断标记，未修改文件。请用 read_file 读取实际内容，再分段编辑。")
        if package_run and mutation:
            # 回执和大小必须由工厂根据验收后的 ZIP 计算。误写根目录会污染构建并使上游签收失效。
            target = checked_child(workspace, args["file_path"])
            relative = target.relative_to(workspace.resolve())
            if (relative.parts[:1] == ("releases",) or
                    (not target.exists() and relative.as_posix() in {"delivery.json", "package-report.json", "game-h5.zip", "modified-project.zip"})):
                raise ValueError("交付包和 JSON 回执将在验收后自动生成，请只在本阶段报告中记录实测结果")
            if package_test and relative.as_posix() != "workflow/test.md" and relative.parts[:1] != ("evidence",):
                if not is_test_script(relative) or (target.exists() and relative.as_posix() not in new_scripts):
                    raise ValueError("完整流程的测试阶段只允许写 workflow/test.md、evidence/ 和本轮新增的补测脚本")
        if link_stage and mutation:
            # 各阶段各写自己的报告；上游交接是当时版本的记录，开发扩展 CSS 时不能跟着改清单。
            path = checked_child(workspace, request.tool_call["args"]["file_path"])
            if incremental and link_stage == "code" and path.relative_to(workspace.resolve()).as_posix() in {
                    "workflow/code.md", "workflow/code-validation.json", "workflow/motion-review.json"}:
                # 手写交接在自动生成报告时会丢失。直接引导模型把限制交给签收工具。
                raise ValueError("平台自动生成验收报告。请在 submit_recovery_review 的 summary 中直接提交观察和限制")
            if incremental and link_stage == "test":
                # 在写之前保护上游签收的游戏和测试，防止改坏后连原检查点都不能恢复。
                relative = path.relative_to(workspace.resolve())
                if not is_test_script(relative) or (path.exists() and relative.as_posix() not in new_scripts):
                    raise ValueError("独立验收只能新增补测脚本或编辑本轮新增的脚本。已有游戏或脚本需修改时请提交 REPAIR")
            protected = {f"workflow/{stage}.md" for stage in STAGE_IDS[:STAGE_IDS.index(link_stage)]}
            if motion_events is not None:
                protected.add("workflow/original-motion.json")
                if link_stage == "test":
                    protected.add("tests/motion-plan.json")
            if link_stage in {"code", "test"}:
                protected.add("workflow/art-manifest.json")
            if path.relative_to(workspace.resolve()).as_posix() in protected:
                raise ValueError(f"该文件是已确认的阶段交接，请把本阶段的变化记录在 workflow/{link_stage}.md")
        # 同一运行的读写已串行。用本次产生的新回执证明落盘，避免从 SDK 的文案推断结果。
        previous = files.last_write
        result = await handler(request)
        if getattr(result, "status", None) == "success":
            if search_budget and name == "grep" and isinstance(result.content, str):
                if "chars clipped]" in result.content:
                    # 长行只展示首个命中，立即提示定位同一行里的其他位置。
                    hint = "\n长行已截断。请用 inspect_bundle 一次查多个词，按字符位置定位同一行的后续命中。"
                    result = result.model_copy(update={"content": result.content + hint})
                search_budget.grep_result(delegation.current.get(), result.content)
            inspected |= name == "inspect_original_motion"
            planned |= name == "check_motion_plan"
            receipt = files.last_write
            if mutation:
                call_id = request.tool_call["id"]
                path = Path(request.tool_call["args"]["file_path"]).as_posix().lstrip("/")
                if receipt is None or receipt is previous:
                    raise ValueError("文件工具没有产生新的写入回执，请读取文件确认内容")
                if receipt.tool != name or receipt.path != path or result.tool_call_id != call_id:
                    raise ValueError("文件回执与工具调用不匹配，请重新检查工作区")
                if name == "write_file":
                    new_scripts.add(path)
                await run_workspace_io(emit, "file_written", "DeepAgents 工具已实际写入项目文件", {
                    "path": path, "tool": name, "call_id": call_id, "sha256": receipt.sha256,
                })
        return result

    async def reject_search(call):
        await run_workspace_io(emit, "search_skipped", "达到搜索限额，已跳过本次请求",
                               {"tool": call["name"], "call_id": call["id"]})
        return ToolMessage(content="本轮搜索已达限额。请依据已有位置完成修改、验证或交回阻塞点。",
                           tool_call_id=call["id"], name=call["name"], status="error")

    @wrap_tool_call
    async def recover_tool_errors(request, handler):
        """按工具依赖调度文件操作，并把可纠正错误交回模型。"""
        if request.tool_call["name"] == "task":
            if search_budget and search_budget.blocked("task", delegation.current.get()):
                return await reject_search(request.tool_call)
            # 预算耗尽、中断和取消要直接交回调度器，不能变成普通工具错误让模型重复委派。
            return await delegation.delegate(request, handler, delegation_slots)
        try:
            if request.tool_call["name"] in file_io_tools:
                async with file_access(request.tool_call):
                    # 同一批工具可能并发提交，必须在锁内、扫描开始前检查。被拒绝的调用不计为已执行。
                    if search_budget and search_budget.blocked(request.tool_call["name"], delegation.current.get()):
                        return await reject_search(request.tool_call)
                    # 等到实际执行时才开始计时，不记录调用参数。
                    await run_workspace_io(emit, "tool_started", "文件操作开始执行", {"tool": request.tool_call["name"],
                                                           "call_id": request.tool_call["id"]})
                    return await call_and_record(request, handler)
            return await call_and_record(request, handler)
        except GraphBubbleUp:
            # 人工中断属于图控制流，必须传回检查点，不能被包装成普通工具错误。
            raise
        except Exception as error:
            message = safe_error(error)
            # 日志保留调用关联和定位参数；不复制文件正文、图片或任意凭据字段。
            # 解释器错误可能回显程序、内容或调用参数。具体纠错信息只回传模型，不进入公开事件。
            analysis = request.tool_call["name"] == "eval"
            log_message = "批量分析出错，请缩小范围或使用原生工具" if analysis else message
            logged_args = {} if analysis else request.tool_call.get("args", {})
            arguments = {key: safe_error(ValueError(str(value))) for key, value in logged_args.items()
                         if key in {"path", "member", "destination", "file_path", "command", "query"}}
            await run_workspace_io(emit, "tool_error", "工具调用失败，已返回模型修正参数", {"tool": request.tool_call["name"], "error": log_message,
                 "error_type": type(error).__name__, "call_id": request.tool_call["id"], "arguments": arguments})
            return ToolMessage(content=f"工具调用错误：{message}。请检查路径、参数或允许的命令后修正重试，不得声称本次操作成功。",
                               tool_call_id=request.tool_call["id"], name=request.tool_call["name"], status="error")

    return recover_tool_errors


def _reference_reader(root: Path, emit: Callable, *, scope: str = "") -> BaseTool:
    """只绑定工程参考目录，不需要读取当前游戏工作区或运行记录。"""
    @tool
    def read_reference(path: str, offset: int = 0, limit: int = 24000) -> str | list:
        """只读工程 ref/ 内的证据文件或列出参考资料目录，path 相对 ref/。恢复工程可读取同一上传方的原版参考截图。"""
        path = normalize_reference(root, path)
        target = checked_child(root / "ref", path)
        if scope and Path(path).parts[:1] == ("mcp-inputs",):
            from app.services.workflow import reference_inputs
            if not scope.startswith("mcp:"):
                raise ValueError("缺少对应的参考上传身份")
            reference_inputs.validate_references(root, scope[4:], [path])
            if target.suffix.lower() in {".png", ".jpeg", ".jpg", ".webp"}:
                if target.stat().st_size > reference_inputs.MAX_IMAGE_BYTES:
                    raise ValueError("请提供不超过10MB的原版截图")
                data = target.read_bytes()
                digest = hashlib.sha256(data).hexdigest()
                if target.parent.name != digest:
                    raise ValueError("原版截图与上传时的摘要不一致")
                emit("reference_read", "已读取并核对原版参考截图", {"path": path, "sha256": digest})
                fmt = target.suffix.lower().lstrip(".").replace("jpg", "jpeg")
                return [{"type": "image", "mime_type": "image/" + fmt,
                         "base64": base64.b64encode(data).decode("ascii")}]
        emit("reference_read", "读取参考工程证据", {"path": path, "offset": offset})
        if target.is_dir():
            return "\n".join(child.relative_to(root / "ref").as_posix() + ("/" if child.is_dir() else "") for child in sorted(target.iterdir())[:200])
        if target.suffix.lower() == ".zip":
            raise ValueError("ZIP不是文本，请使用list_reference_archive和read_reference_archive研究包内文件")
        return target.read_text(encoding="utf-8", errors="replace")[max(0, offset):max(0, offset) + min(max(limit, 1), 60000)]

    return read_reference


def _knowledge_readers(knowledge_dir: Path, run: dict, emit: Callable,
                       skill_input_dir: Path | None) -> list[BaseTool]:
    """技能入口与配套资料共用冻结输入。旧入口转发配套路径时沿用同一组工具。"""
    from app.services.workflow import skill_catalog, skill_inputs

    @tool
    def find_skills(category: str = "", query: str = "", offset: int = 0, limit: int = 5) -> str:
        """按分类 ID 和用途查询可选技能，每页最多 5 项。用返回路径调用 read_skill。"""
        if not skill_input_dir or not run.get("skill_index"):
            raise ValueError("当前任务没有可选技能索引")
        if category and category not in skill_catalog.CATEGORIES:
            raise ValueError("可用分类：" + "、".join(skill_catalog.CATEGORIES))
        rows = skill_catalog.ranked(skill_inputs.optional_skills(run, skill_input_dir),
                                     categories=[category] if category else [], query=query[:256],
                                     engines=run["skill_selection"].get("engines", []))
        start, size = max(0, offset), min(5, max(1, limit))
        items = [skill_catalog.card(item) for item in rows[start:start + size]]
        emit("skill_search", "按需查找可选技能", {"category": category, "paths": [item["path"] for item in items]})
        return json.dumps({"total": len(rows), "items": items}, ensure_ascii=False, separators=(",", ":"))

    @tool
    def read_skill(path: str) -> str:
        """读取归档 Skill 入口并记录内容哈希；兼容读取同包配套文本，入口 path 使用技能列表中的路径。"""
        if "skill_snapshot" in run:
            if Path(path).name != "SKILL.md":
                return read_skill_resource.invoke({"path": path})
            if skill_input_dir is None:
                raise ValueError("运行技能输入目录缺失，不能回退到当前知识库")
            content, evidence = read_frozen_skill(run, path, skill_input_dir, entry=True, knowledge_dir=knowledge_dir)
            emit("skill_read", "读取本次运行冻结的技能规范", evidence)
            return content
        # 历史检查点不补加快照或重新选型，继续使用创建时的读取协议。
        target = checked_child(knowledge_dir / "skill" / "docs", path)
        if target.name != "SKILL.md":
            return read_skill_resource.invoke({"path": path})
        if not target.is_file():
            raise ValueError("所选 Skill 入口不存在，请先检查技能列表")
        content = target.read_text(encoding="utf-8")
        emit("skill_read", "读取归档技能规范", {"path": path, "sha256": hashlib.sha256(content.encode()).hexdigest(), "content": content})
        return content

    @tool
    def read_skill_resource(path: str, offset: int = 0, limit: int = 24000) -> str:
        """读取已归档技能包的 references/scripts 等文本或列出目录；path 相对技能知识库，读取记录包含实际哈希。"""
        if "skill_snapshot" in run:
            if skill_input_dir is None:
                raise ValueError("运行技能输入目录缺失，不能回退到当前知识库")
            content, evidence = read_frozen_skill(run, path, skill_input_dir, offset=offset, limit=limit,
                                                   knowledge_dir=knowledge_dir)
            emit("skill_resource_read", "读取本次运行冻结的技能配套文本", evidence)
            return content
        base = knowledge_dir / "skill" / "docs"
        parts = Path(path).parts
        if not parts or any(part.startswith(".") for part in parts) or not (base / parts[0] / "SKILL.md").is_file():
            raise ValueError("只能读取已归档技能包内的公开资料")
        target = checked_child(base, path)
        if target.is_dir():
            listing = "\n".join(child.relative_to(base).as_posix() + ("/" if child.is_dir() else "") for child in sorted(target.iterdir())[:200] if not child.name.startswith("."))
            emit("skill_resource_read", "查看技能包资料目录", {"path": path, "listing": listing})
            return listing
        if target.stat().st_size > 2_000_000:
            raise ValueError("技能文本资料超过 2MB，请选择更小的资料文件")
        content = target.read_bytes()
        if b"\x00" in content:
            raise ValueError("技能资料是二进制文件，不能作为文本读取")
        emit("skill_resource_read", "读取已归档技能配套资料", {"path": path, "sha256": hashlib.sha256(content).hexdigest(), "offset": offset})
        return content.decode("utf-8", errors="replace")[max(0, offset):max(0, offset) + min(max(limit, 1), 60000)]

    @tool
    def read_game_knowledge(path: str, offset: int = 0, limit: int = 24000) -> str:
        """读取本次运行已冻结的品类或技术框架资料；仅允许资料索引中的路径，记录正文哈希和读取范围。"""
        content, evidence = read_frozen_knowledge(run, path, offset, limit)
        emit("knowledge_read", "读取本次运行冻结的品类与技术资料", evidence)
        return content

    if run.get("context_version") != 2:
        return [read_skill, read_skill_resource, read_game_knowledge]

    # 入口和配套文本分别冻结；只有入口、没有配套资料的小包无需额外的翻页工具。
    readers = []
    if run.get("discover_skills"):
        readers.extend([find_skills, read_skill, read_skill_resource])
    elif run.get("skill_paths"):
        readers.append(read_skill)
        # 精简入口的完整原文也通过配套读取工具访问，即使该包没有单独章节。
        has_original = any("source_sha256" in item for item in run.get("skill_snapshot", []))
        if has_original or any(Path(item["path"]).name != "SKILL.md" for item in run.get("skill_resources", [])):
            readers.append(read_skill_resource)
    if run.get("knowledge_snapshot"):
        readers.append(read_game_knowledge)
    return readers


def _reference_kinds(root: Path, run: dict) -> tuple[bool, bool]:
    """按本次冻结的引用列表选择普通读取、ZIP 操作。目录可能同时包含两种文件。"""
    if run.get("context_version") != 2:
        return True, True
    plain, archive = False, False
    for name in run.get("references", []):
        # 只判断显式引用的类型，不扫描目录；实际读取仍由原工具校验路径和身份。
        try:
            relative = normalize_reference(root, name)
            directory = (root / "ref" / relative).is_dir()
        except (OSError, ValueError):
            # 路径失效时保留原读取工具，让运行获得实际错误和用户补充的机会。
            return True, True
        if directory:
            return True, True
        if relative.lower().endswith(".zip"):
            archive = True
        else:
            plain = True
    return plain, archive


def _asset_inspector(workspace: Path, run: dict, emit: Callable) -> BaseTool:
    """素材清点只读取本次工作区，按导入方式区分可选路径。"""
    @tool
    def inspect_assets(paths: list[str] | None = None) -> str:
        """清点资源路径、字节和 SHA256。恢复任务点选 paths 还会核对 PNG、JPEG、WebP 尺寸和透明度。"""
        suffixes = ASSET_SUFFIXES | {".json"}
        candidates = [checked_child(workspace, path) for path in paths] if paths is not None else workspace.rglob("*")
        # 导入包本身可以沿用 build/、dist/ 作为真实素材路径；显式点选仍需取得原图哈希。
        excluded = {"node_modules", ".git", ".game-agent"}
        if paths is None or not run.get("source_import"):
            excluded.update({"dist", "build"})
        inventory = [{"path": path.relative_to(workspace).as_posix(), "size": path.stat().st_size,
                      "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
                     for path in candidates if path.is_file() and not path.is_symlink()
                     and (paths is not None or path.suffix.lower() in suffixes)
                     and not excluded.intersection(path.relative_to(workspace).parts)]
        incremental = run.get("validation_policy") == "incremental-v1"
        if incremental and paths is not None:
            from app.services.workflow.art_processing import IMAGE_FORMATS, inspect_pixels
            for item in inventory:
                path = workspace / item["path"]
                if path.suffix.lower() in IMAGE_FORMATS:
                    try:
                        item.update(inspect_pixels(path.read_bytes()))
                    except ValueError as error:
                        item["pixel_error"] = str(error)
        emit("assets_inspected", "已核验当前项目实际资源文件", {"count": len(inventory), "assets": inventory})
        if (incremental or run.get("context_version") == 2) and paths is None and len(inventory) > 40:
            # 完整清单保存在工具事件。默认只展开少量路径，避免将数百条哈希逐轮送给模型。
            return json.dumps({"count": len(inventory), "examples": [a["path"] for a in inventory[:20]],
                               "hint": "用 glob 找到目标，再传 paths 读取对应哈希和图片信息"}, ensure_ascii=False)
        return json.dumps(inventory, ensure_ascii=False)

    return inspect_assets


def _skill_writer(directory: Path, knowledge_dir: Path, run_id: str, emit: Callable) -> BaseTool:
    @tool
    def save_skill(path: str, content: str, reason: str) -> str:
        """仅提交技能目录/SKILL.md 修订草稿，附上理由。人工审核发布前不改变任何已生效技能。"""
        from app.services.skill_library import save_skill_draft

        receipt = save_skill_draft(directory, knowledge_dir, run_id, path, content, reason)
        emit("skill_draft_saved", "技能草稿已保存，待管理员审核", receipt)
        return f"技能草稿 {receipt['draft_id']} 待人工审核，当前运行和知识库未变"

    return save_skill


def _validation_tool(workspace: Path, run: dict, emit: Callable, load_run: Callable[[], dict],
                     manifest_dir: Path | None) -> BaseTool:
    """验证回执使用命令结束时的实际尝试次数，并保留前后源码指纹和构建证据。"""
    def prepare(command: str):
        """开始和结束各切换一次工作线程，命令运行期间释放线程。"""
        emit("validation_started", "开始执行真实项目验证", {"command": command, "attempt": run.get("attempt", 1)})
        return snapshot(workspace), record_source_fingerprint(workspace, manifest_dir)

    def finish(command: str, result: dict, before: dict, source_before: str) -> str:
        after = snapshot(workspace)
        result.update(command=command, attempt=load_run().get("attempt", 1), source_before=source_before,
                      source_after=record_source_fingerprint(workspace, manifest_dir),
                      changed_paths=[name for name, digest in after.items() if before.get(name) != digest])
        if (workspace / "dist/index.html").is_file():
            from app.services.workflow.publishing import build_manifest
            try:
                result["build_sha256"] = build_manifest(workspace)["sha256"]
            except (ValueError, OSError) as error:
                result["build_error"] = str(error)
        attest_environment(run, workspace, result)
        emit("validation_completed", "真实验证完成" if result["exit_code"] == 0 else "真实验证失败", result)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def run_validation(command: str, timeout_seconds: int = 180) -> str:
        """在当前游戏工作区运行真实验证。仅允许 npm run build/test/check、npm test、node --test、node scripts/ 下脚本；禁止 shell 拼接。"""
        if run.get("source_import"):
            raise ValueError("导入工程请使用隔离工具 validate_imported_project")
        mode = relaxed_verification(run)
        if mode == "none" or (mode == "basic" and command != "npm run build"):
            raise ValueError("本轮未授权该验证命令。仅构建时只能运行 npm run build")
        args = shlex.split(command)
        allowed = (args[:2] == ["npm", "test"] and len(args) == 2) or (args[:2] == ["npm", "run"] and len(args) == 3 and args[2] in {"build", "test", "check"})
        allowed = allowed or (len(args) >= 2 and args[0] == "node" and allowed_node_entry(args))
        if not allowed or any(any(char in arg for char in [";", "|", "&", "`", "\n", "$", ">", "<"]) or ".." in Path(arg).parts for arg in args):
            raise ValueError("验证命令不在当前项目允许列表内")
        if args[0] == "npm" and run.get("execution_mode") == "standalone" and not (workspace / "package.json").is_file():
            raise ValueError("工作副本缺少 package.json，未执行 npm。新建工程请先完成项目配置；"
                             "若只有静态 H5 导出包，请告知调用方用 stage=code 和 h5_export 显式指定 ZIP，"
                             "走静态工程验证，不要反复尝试 npm 或伪造构建脚本。")
        before, source_before = await run_workspace_io(prepare, command)
        result = await execute_web_command(workspace, run, args, min(max(timeout_seconds, 1), 300))
        return await run_workspace_io(finish, command, result, before, source_before)

    if relaxed_verification(run) == "basic":
        run_validation.description = "本轮仅构建，唯一可用命令是 npm run build。未执行测试或浏览器验收。"
    return run_validation


def create_workflow_tools(
    *,
    root: Path,
    knowledge_dir: Path,
    workspace: Path,
    run: dict,
    emit: Callable[[str, str, dict], None],
    load_run: Callable[[], dict],
    skill_input_dir: Path | None = None,
) -> list[BaseTool]:
    """显式绑定当前运行依赖，保留知识快照并实时读取验证所属的尝试次数。"""
    run_id = run["id"]
    # 技能副本与验证输入清单都属于当前运行的私有资料；游戏工作区及交付包只含项目文件。
    manifest_dir = skill_input_dir.parent / "validation-sources" if skill_input_dir else None

    # 工具按原有顺序绑定当前运行。只读资料、技能修订和命令执行各自保留所需依赖。
    from app.services.workflow.reference_tools import create_reference_tools
    from app.services.workflow.human_input import create_user_input_tool
    from app.services.workflow.import_tools import create_import_tools
    import_tools = create_import_tools(root, workspace, run, emit, manifest_dir=manifest_dir,
                                       load_run=load_run) if run.get("source_import") else []
    plain, archive = _reference_kinds(root, run)
    reads = [create_user_input_tool(run, emit)]
    if plain:
        reads.append(_reference_reader(root, emit, scope=run.get("reference_scope", "")))
    reads.extend(_knowledge_readers(knowledge_dir, run, emit, skill_input_dir))
    # 没有工程、参考资料或历史文件的纯报告没有可盘点的游戏资源或广告。
    route = run.get("task_route") or {}
    stage = run.get("stage")
    empty_report = (route and stage == "prototype" and not route.get("analysis") and not run.get("interpreter_reason")
                    and not run.get("source_import") and not plain and not archive
                    and (not workspace.exists() or not any(workspace.iterdir())))
    if not empty_report:
        reads.append(_asset_inspector(workspace, run, emit))
    if run.get("runtime_only"):
        return [*import_tools, *reads]
    if (run.get("source_import") or {}).get("engine") == "static-web" and not run.get("three_recovery"):
        from app.services.workflow.bundle_search import create_bundle_search
        reads.append(create_bundle_search(WorkspaceBackend(workspace), emit))
    # 盘点只读，技能选择不再控制普通工程工具的权限。
    from app.services.workflow.skill_routing import GAME_ADS
    if not empty_report and stage != "art" and (route or GAME_ADS in run.get("skill_paths", [])):
        from app.services.workflow.ad_tools import create_ad_audit_tool
        reads.append(create_ad_audit_tool(workspace, emit, load_run))
    if run.get("interpreter_reason"):
        from app.services.workflow.batch_reads import create_batch_read_tools
        from app.services.workflow.batch_writes import create_batch_write_tools

        # 原工具保持原位。批量写入须沿用导入工具的权限，并在工作区外留有运行私有备份。
        reads.extend(create_batch_read_tools(workspace, run, emit))
        if skill_input_dir and import_tools and not run.get("read_only"):
            import_tools.extend(create_batch_write_tools(
                workspace, run, emit, backup_dir=skill_input_dir.parent / "batch-backups",
                allowed_tools={item.name for item in import_tools},
            ))
    if (not run.get("task_route") and run.get("stage") in {"code", "test"}
            and (run.get("validation_policy") == "incremental-v1" or run.get("three_recovery"))):
        # 恢复交接已冻结美术，不再注入生图、工程外写入及无关构建工具。
        return [*import_tools, *reads]

    tools = [*import_tools, *reads]
    legacy = run.get("context_version") != 2
    if skill_input_dir and run.get("execution_mode") != "standalone" and (legacy or run.get("skill_paths")):
        tools.append(_skill_writer(skill_input_dir.parent, knowledge_dir, run_id, emit))

    # 独立美术可明确要求仅构建，普通美术和原型不提前执行开发验收。
    mode = relaxed_verification(run)
    needs_validation = legacy or stage in {"code", "test"} or mode == "basic"
    if needs_validation and not run.get("source_import") and mode != "none":
        tools.append(_validation_tool(workspace, run, emit, load_run, manifest_dir))
    if archive:
        tools.extend(item for item in create_reference_tools(root, workspace, emit)
                     if not run.get("read_only") or item.name != "extract_reference_asset")
    from app.services.workflow.asset_rules import create_asset_tools
    tools.extend(create_asset_tools(root, workspace, run, emit, load_run))
    production = create_production_tools(workspace, run, emit)
    if legacy and (run.get("source_import") or mode):
        production = [tool for tool in production if tool.name != "prepare_web_runtime"]
    return [*tools, *production]
