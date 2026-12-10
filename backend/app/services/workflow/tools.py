"""按运行创建 DeepAgents 工具和中间件，隔离项目目录与事件回调。"""

import asyncio
import hashlib
import json
import shlex
from collections.abc import Callable
from pathlib import Path

from langchain.agents.middleware import wrap_tool_call
from langchain_core.messages import ToolMessage
from langchain_core.tools import BaseTool, tool
from langgraph.errors import GraphBubbleUp

from app.services.workflow.skill_inputs import read_frozen_skill
from app.services.workflow.validation import ASSET_SUFFIXES, read_frozen_knowledge, successful_file_result
from app.services.workflow.validation_inputs import record_source_fingerprint
from app.services.workflow.workspace import checked_child, normalize_reference, snapshot
from app.services.workflow.production_tools import create_production_tools, execute_web_command
from app.services.workflow.model_runtime import safe_error


def create_tool_guard(workspace: Path, emit: Callable[[str, str, dict], None], *, link_stage: str | None = None):
    """每次运行使用同一个文件锁，串行执行文件读写及依赖完整文件的验证。

    DeepAgents 会并发执行同一模型回复中的工具调用。FilesystemBackend 的 edit
    是读、替换、写三个步骤，必须把整个工具调用放在锁内，读取和哈希记录也不能
    越过下一次写入。不同参考资料读取仍可并行。
    """
    file_io_lock = asyncio.Lock()
    file_io_tools = {"probe_import_gameplay", "inspect_import_runtime", "preview_imported_art", "prepare_project_environment", "prepare_import_browser", "validate_imported_project", "get_project_changes", "read_file", "write_file", "edit_file", "ls", "glob", "grep", "inspect_assets", "run_validation",
                     "prepare_web_runtime", "generate_art_image", "process_art_image", "replace_imported_texture", "extract_reference_asset"}

    async def call_and_record(request, handler):
        if link_stage and request.tool_call["name"] in {"write_file", "edit_file"}:
            # 各阶段各写自己的报告；上游交接是当时版本的记录，开发扩展 CSS 时不能跟着改清单。
            path = checked_child(workspace, request.tool_call["args"]["file_path"])
            stages = ("prototype", "art", "code", "test")
            protected = {f"workflow/{stage}.md" for stage in stages[:stages.index(link_stage)]}
            if link_stage in {"code", "test"}:
                protected.add("workflow/art-manifest.json")
            if path.relative_to(workspace.resolve()).as_posix() in protected:
                raise ValueError(f"该文件是已确认的阶段交接，请把本阶段的变化记录在 workflow/{link_stage}.md")
        result = await handler(request)
        if successful_file_result(request.tool_call, getattr(result, "status", None), getattr(result, "content", None)):
            name = request.tool_call["args"]["file_path"].lstrip("/")
            path = checked_child(workspace, name)
            if path.is_file():
                emit("file_written", "DeepAgents 工具已实际写入项目文件", {"path": name, "tool": request.tool_call["name"], "call_id": request.tool_call["id"],
                     "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        return result

    @wrap_tool_call
    async def recover_tool_errors(request, handler):
        """按官方中间件模式串行文件操作，并把可纠正错误交回模型。"""
        try:
            if request.tool_call["name"] in file_io_tools:
                async with file_io_lock:
                    return await call_and_record(request, handler)
            return await call_and_record(request, handler)
        except GraphBubbleUp:
            # 人工中断属于图控制流，必须传回检查点，不能被包装成普通工具错误。
            raise
        except Exception as error:
            message = safe_error(error)
            # 日志保留调用关联和定位参数；不复制文件正文、图片或任意凭据字段。
            arguments = {key: safe_error(ValueError(str(value))) for key, value in request.tool_call.get("args", {}).items()
                         if key in {"path", "member", "destination", "file_path", "command", "query"}}
            emit("tool_error", "工具调用失败，已返回模型修正参数", {"tool": request.tool_call["name"], "error": message,
                 "error_type": type(error).__name__, "call_id": request.tool_call["id"], "arguments": arguments})
            return ToolMessage(content=f"工具调用错误：{message}。请检查路径、参数或允许的命令后修正重试，不得声称本次操作成功。",
                               tool_call_id=request.tool_call["id"], status="error")

    return recover_tool_errors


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

    @tool
    def read_reference(path: str, offset: int = 0, limit: int = 24000) -> str:
        """只读工程 ref/ 内的证据文件或列出参考资料目录，path 相对 ref/。"""
        path = normalize_reference(root, path)
        target = checked_child(root / "ref", path)
        emit("reference_read", "读取参考工程证据", {"path": path, "offset": offset})
        if target.is_dir():
            return "\n".join(child.relative_to(root / "ref").as_posix() + ("/" if child.is_dir() else "") for child in sorted(target.iterdir())[:200])
        if target.suffix.lower() == ".zip":
            raise ValueError("ZIP不是文本，请使用list_reference_archive和read_reference_archive研究包内文件")
        return target.read_text(encoding="utf-8", errors="replace")[max(0, offset):max(0, offset) + min(max(limit, 1), 60000)]

    @tool
    def read_skill(path: str) -> str:
        """读取归档 Skill 入口并记录内容哈希；兼容读取同包配套文本，入口 path 使用技能列表中的路径。"""
        if "skill_snapshot" in run:
            if Path(path).name != "SKILL.md":
                return read_skill_resource.invoke({"path": path})
            if skill_input_dir is None:
                raise ValueError("运行技能输入目录缺失，不能回退到当前知识库")
            content, evidence = read_frozen_skill(run, path, skill_input_dir, entry=True)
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
            content, evidence = read_frozen_skill(run, path, skill_input_dir, offset=offset, limit=limit)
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

    @tool
    def inspect_assets(paths: list[str] | None = None) -> str:
        """清点真实图像、音频、字体、模型、动画和配置。程序化视觉可传设计或生成文件 paths，返回路径、字节数、SHA256。"""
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
        emit("assets_inspected", "已核验当前项目实际资源文件", {"count": len(inventory), "assets": inventory})
        return json.dumps(inventory, ensure_ascii=False)

    @tool
    def save_skill(path: str, content: str, reason: str) -> str:
        """创建或修订工程 skills/ 的 SKILL.md，并显式发布同路径知识库副本；保留源/库前后版本、理由及校验记录。"""
        import yaml
        from app.services.skill_library import is_ignored_skill_path, sync_skill_revision
        if not content.startswith("---") or len(content.split("---", 2)) != 3:
            raise ValueError("Skill 必须包含 YAML 元数据区")
        metadata = yaml.safe_load(content.split("---", 2)[1])
        if not isinstance(metadata, dict) or not metadata.get("name") or not metadata.get("description") or len(content.split("---", 2)[2].strip()) < 40:
            raise ValueError("Skill 必须有 name、description 和足够清晰的规范正文")
        source = checked_child(root / "skills", path)
        target = checked_child(knowledge_dir / "skill" / "docs", path)
        if target.name != "SKILL.md" or len(Path(path).parts) < 2:
            raise ValueError("Skill 路径必须为技能目录/SKILL.md")
        if is_ignored_skill_path(Path(path)):
            raise ValueError("隐藏项、缓存和备份不能发布为技能资料")
        previous_source = source.read_text(encoding="utf-8") if source.exists() else None
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_text(content, encoding="utf-8")
        revision = sync_skill_revision(path, reason, run_id, project_root=root)
        revision["previous_source"] = previous_source
        emit("skill_updated", "工程技能修订已显式发布到知识库并归档", revision)
        return "工程 Skill 源与知识库副本已同步，前后版本和验证证据已关联本次运行"

    @tool
    async def run_validation(command: str, timeout_seconds: int = 180) -> str:
        """在当前游戏工作区运行真实验证。仅允许 npm run build/test/check、npm test、node --test、node scripts/ 下脚本；禁止 shell 拼接。"""
        if run.get("source_import"):
            raise ValueError("导入工程请使用隔离工具 validate_imported_project")
        args = shlex.split(command)
        allowed = (args[:2] == ["npm", "test"] and len(args) == 2) or (args[:2] == ["npm", "run"] and len(args) == 3 and args[2] in {"build", "test", "check"})
        allowed = allowed or (len(args) >= 2 and args[0] == "node" and (args[1] == "--test" or args[1].startswith("scripts/")))
        if not allowed or any(any(char in arg for char in [";", "|", "&", "`", "\n", "$", ">", "<"]) or ".." in Path(arg).parts for arg in args):
            raise ValueError("验证命令不在当前项目允许列表内")
        emit("validation_started", "开始执行真实项目验证", {"command": command})
        before_validation = snapshot(workspace)
        source_before = await asyncio.to_thread(record_source_fingerprint, workspace, manifest_dir)
        result = await execute_web_command(workspace, run, args, min(max(timeout_seconds, 1), 300))
        after_validation = snapshot(workspace)
        result.update(command=command, attempt=load_run().get("attempt", 1), source_before=source_before,
                      source_after=await asyncio.to_thread(record_source_fingerprint, workspace, manifest_dir),
                      changed_paths=[name for name, digest in after_validation.items() if before_validation.get(name) != digest])
        if (workspace / "dist/index.html").is_file():
            from app.services.workflow.publishing import build_manifest
            try:
                result["build_sha256"] = build_manifest(workspace)["sha256"]
            except (ValueError, OSError) as error:
                result["build_error"] = str(error)
        emit("validation_completed", "真实验证完成" if result["exit_code"] == 0 else "真实验证失败", result)
        return json.dumps(result, ensure_ascii=False)

    from app.services.workflow.reference_tools import create_reference_tools
    from app.services.workflow.human_input import create_user_input_tool
    from app.services.workflow.import_tools import create_import_tools
    import_tools = create_import_tools(root, workspace, run, emit, manifest_dir=manifest_dir) if run.get("source_import") else []
    reads = [create_user_input_tool(run, emit), read_reference, read_skill, read_skill_resource, read_game_knowledge, inspect_assets]
    if run.get("runtime_only"):
        return [*import_tools, *reads]
    skill_writes = [] if run.get("execution_mode") == "standalone" else [save_skill]
    production = create_production_tools(workspace, run, emit)
    validators = [run_validation]
    if run.get("source_import"):
        # 导入工程走自身运行时。避免让模型误用新建 Web 工程的构建工具。
        validators = []
        production = [tool for tool in production if tool.name != "prepare_web_runtime"]
    return [*import_tools, *reads, *skill_writes, *validators,
            *create_reference_tools(root, workspace, emit), *production]
