"""阶段验收规则：资源清单、冻结资料读取、验证指纹与真实写入证据。"""

import hashlib
import re
from pathlib import Path

from app.services.workflow.import_archive import skip_import_path
from app.services.workflow.validation_inputs import describe_source_changes
from app.services.workflow.verification_policy import attempt_validations, relaxed_verification, required_validations, run_only
from app.services.workflow.workspace import checked_child, fingerprint_snapshot, is_source_path, source_snapshot

# 清点与验收共用同一资源类型表，避免 JPEG 等文件可清点却无法交接。
ASSET_SUFFIXES = {".png", ".jpg", ".jpeg", ".svg", ".webp", ".gif", ".avif", ".bmp", ".tga",
                  ".wav", ".mp3", ".ogg", ".m4a", ".aac", ".flac", ".ttf", ".otf", ".woff", ".woff2",
                  ".glb", ".gltf", ".fbx", ".obj", ".atlas", ".skel", ".spine"}
PROCEDURAL_SUFFIXES = {".md", ".json", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".glsl", ".wgsl", ".svg"}


def existing_goal_tool(workspace: Path, load_run, emit):
    """目标已满足时登记可重放的原文件片段，交付时重新核对本版全部目标。"""
    from langchain_core.tools import tool
    from app.services.workflow.import_runtime import plain_path

    @tool
    def record_existing_goal(goal: str, path: str, snippet: str) -> str:
        """仅目标原本已满足、无需修改时使用。逐项目标传原文 goal、工程路径 path 和可直接核对的原代码片段 snippet。"""
        run = load_run()
        goals = _goals(run)
        if goal not in goals:
            raise ValueError("请逐条提供本版本的目标原文：" + "、".join(goals))
        before = run.get("milestone_snapshot") or {}
        if not (digest := before.get(path)) or not is_game_change(workspace, {}, path, digest):
            raise ValueError("仅接受在本版开发前已存在的游戏文件")
        target = plain_path(workspace, path)
        if target.stat().st_size > 8_000_000 or not 8 <= len(snippet.strip()) <= 2048:
            raise ValueError("请引用 8 MB 以内文本文件中的 8 至 2048 字符片段")
        data = target.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest or snippet.encode() not in data:
            raise ValueError("原文件已变更或未找到目标片段")
        emit("existing_goal_checked", "已核对原件中的目标证据", {
            "goal": goal, "path": path, "snippet": snippet, "sha256": digest,
            "version": run.get("milestone_index", 0),
        })
        return "已核对目标原件。其他目标仍须逐项提供证据或完成实际改动。"

    return record_existing_goal


def _goals(run: dict) -> list[str]:
    if run.get("milestones"):
        item = run["milestones"][run["milestone_index"]]
        return item.get("requirements") or [item["request"]]
    return (run.get("task_route") or {}).get("goals") or [run["prompt"]]


def is_game_change(workspace: Path, before: dict, name: str, digest: str) -> bool:
    """分版交付和免测交付对实际工程变更采用同一判断。"""
    path = Path(name)
    if (before.get(name) == digest or skip_import_path(name)
            or path.parts[0] in {"test", "tests", "tools", "evidence", "workflow", "releases"}
            or path.name in {"package-lock.json", "npm-shrinkwrap.json", "import-check.mjs", "motion-check.mjs"}
            or path.suffix.lower() in {".md", ".log"} or re.search(r"\.(test|spec)\.[cm]?[jt]sx?$", path.name)):
        return False
    return (workspace / path).stat().st_size > 0


def verify_effective_changes(run: dict, workspace: Path, *, inputs: dict[str, str] | None = None) -> None:
    """跳过完整测试也要有游戏文件变动，不能只改报告、依赖锁、测试脚本或重新打包。"""
    if not relaxed_verification(run):
        return
    before = run.get("milestone_snapshot")
    if before is None:
        before = run["initial_snapshot"]
    current = inputs if inputs is not None else source_snapshot(workspace)
    if any(is_game_change(workspace, before, name, digest) for name, digest in current.items()):
        return
    if run.get("game_delivery") and current == before:
        # 可重放凭据仅限该里程碑原本已有的文件。普通文字总结不能绕过核验。
        proven = {item["data"]["goal"] for item in run["events"]
                  if item["type"] == "existing_goal_checked"
                  and item["data"]["version"] == run.get("milestone_index", 0)
                  and current.get(item["data"]["path"]) == item["data"]["sha256"]}
        if proven and set(_goals(run)) <= proven:
            return
    raise ValueError("当前版本未交付游戏文件改动，请完成实际素材或代码修改；若目标已具备，逐项调用 record_existing_goal 核对原文件")


def validation_failure(run: dict, command: str, receipt: dict) -> ValueError:
    """首轮、恢复轮、只读试玩分别说明实际缺项或失败命令。"""
    reason = f"{command} 退出码 {receipt['exit_code']}" if "exit_code" in receipt else f"缺少 {command} 的执行记录"
    if run.get("runtime_only"):
        return ValueError(f"本次原包试玩缺少成功的桌面和手机浏览器检查：{reason}")
    if run.get("attempt", 1) > 1:
        return ValueError(f"当前恢复尝试{reason}，请重新完成该项验证，不能沿用旧成功记录")
    return ValueError(f"首次运行{reason}，请重新完成该项验证后提交验收")


def checked_same_build(receipt: dict, build_sha256: str | None) -> bool:
    """构建与浏览器验收都绑定实际网页字节；相同源码可能产出不同的构建。"""
    return bool(build_sha256 and receipt.get("exit_code") == 0 and receipt.get("build_sha256") == build_sha256)


def require_checked_build(run: dict, build_sha256: str, *, for_publication: bool = False) -> None:
    """核对实际交付的字节。自动交付沿用代码构建，历史签收仍核对当时的浏览器记录。"""
    required = required_validations(run)
    receipts = attempt_validations(run)
    if run_only(run):
        if for_publication and (run["stage"] != "test" or run.get("execution_mode") == "standalone"):
            raise ValueError("只能发布当前流程已确认的交付版本")
        if any(not checked_same_build(receipts.get(command, {}), build_sha256) for command in required):
            raise ValueError("网页入口或构建文件已变化，请重新生成运行目录")
        return
    if for_publication and (relaxed_verification(run) or any(v.get("reused_from_attempt") for v in receipts.values())):
        raise ValueError("发布需要最终版本本轮真实验收，请完整重测")
    command = "import:check" if run.get("source_import") else "npm run check"
    if (for_publication or command in required) and not checked_same_build(receipts.get(command, {}), build_sha256):
        raise ValueError(f"当前网页构建缺少相同字节版本的浏览器验收，请重新执行 {command}")
    if "import:build" in required and not checked_same_build(receipts.get("import:build", {}), build_sha256):
        raise ValueError("最终网页与 import:build 生成的字节不同，请重新构建并核对浏览器验收")


def changed_validation_error(command: str, old_digest: str | None, current: dict[str, str],
                             manifest_dir: Path | None) -> ValueError:
    """旧收据缺逐文件清单时仍执行原哈希门禁，只在可核对时列出路径。"""
    changes = describe_source_changes(manifest_dir, old_digest, current)
    if manifest_dir is not None and not changes:
        changes = "。该回执缺少可核对的差异清单"
    return ValueError(f"{command} 执行后源码/资源已变更，必须对最终文件重新验证{changes}")


def verify_validation_evidence(run: dict, workspace: Path, *, inputs: dict[str, str] | None = None,
                               manifest_dir: Path | None = None, check_build: bool = True) -> None:
    """结束及确认核验本轮命令、输入指纹，以及导入工程浏览器实际验收过的构建。"""
    if run.get("runtime_only"):
        from app.services.workflow.import_runtime import runtime_source_snapshot
        inputs = runtime_source_snapshot(workspace)
    inputs = source_snapshot(workspace) if inputs is None else inputs
    final_fingerprint = fingerprint_snapshot(inputs)
    validations = attempt_validations(run)
    required = required_validations(run)
    for command in required:
        evidence = validations.get(command, {})
        if evidence.get("exit_code") != 0:
            raise validation_failure(run, command, evidence)
        for field in ("source_before", "source_after"):
            if evidence.get(field) != final_fingerprint:
                raise changed_validation_error(command, evidence.get(field), inputs, manifest_dir)
    # 复用只在入图前完成。图里仍可能安装依赖或修改检查报告，收尾必须再次核对。
    reused = {name: item for name, item in validations.items() if name in required and item.get("reused_from_attempt")}
    if check_build and reused:
        from app.services.workflow.verification_reuse import reused_evidence_intact
        if not reused_evidence_intact(workspace, reused):
            raise ValueError("已复用的环境、构建或浏览器报告发生变化，请在本轮重新验证")
    if check_build and run.get("source_import") and {"import:build", "import:check"}.intersection(required):
        from app.services.workflow.publishing import build_manifest
        # 外链在构建时检查，这里确认最终网页仍为验收过的同一版本。
        require_checked_build(run, build_manifest(workspace, validate_links=False)["sha256"])
    if check_build and not run.get("source_import") and relaxed_verification(run) == "basic":
        from app.services.workflow.publishing import build_manifest
        if not checked_same_build(validations.get(required[0], {}), build_manifest(workspace)["sha256"]):
            raise ValueError("轻量构建需要本轮生成的相同网页文件，请重新执行 npm run build")


def is_test_script(path: Path) -> bool:
    """写入前检查与最终签收使用相同的补测脚本规则。"""
    return bool(path.parts and path.parts[0] in {"scripts", "tests"} and path.suffix.lower() in {".js", ".mjs", ".cjs", ".ts"})


def verify_code_handoff(code_run: dict, workspace: Path, test_run: dict | None = None, *,
                        manifest_dir: Path | None = None) -> None:
    """锁住已确认代码，仅允许当前测试运行有据可查地新增验收脚本。

    上游确认检查与最终测试检查职责不同：新增补测脚本不使旧代码失效，
    但脚本仍纳入测试阶段的完整指纹，发布时不能沿用脚本修改前的成功记录。
    """
    current = source_snapshot(workspace)
    try:
        # 下游测试可以重新构建。这里核对上游已确认的源码，当前构建由下游本轮浏览器验收。
        verify_validation_evidence(code_run, workspace, inputs=current, manifest_dir=manifest_dir, check_build=False)
        return
    except ValueError:
        if test_run is None:
            raise

    baseline = code_run.get("confirmed_source_snapshot")
    if baseline is None:
        # 旧运行没有完整清单时，从当时的输入及归档重建；必须与旧验证指纹一致，不能猜补。
        baseline = {**code_run.get("initial_snapshot", {}),
                    **{item["path"]: item["sha256"] for item in code_run.get("artifacts", [])}}
        baseline = {name: digest for name, digest in baseline.items() if is_source_path(name)}
    verify_validation_evidence(code_run, workspace, inputs=baseline, manifest_dir=manifest_dir, check_build=False)

    changed = sorted(name for name, digest in baseline.items() if current.get(name) != digest)
    if changed:
        raise ValueError("已确认的源码、资源或原有测试文件被修改或删除：" + "、".join(changed[:5]))

    # 初始快照覆盖重跑测试时继承的脚本；工具事件覆盖本轮新写或修改的脚本。
    recorded = {**test_run.get("initial_snapshot", {}), **written_file_evidence(test_run)}
    for name in sorted(current.keys() - baseline.keys()):
        if not is_test_script(Path(name)) or recorded.get(name) != current[name]:
            raise ValueError(f"测试阶段出现未核验的新增文件：{name}；仅允许有写入记录的验收脚本，游戏改动需返回代码阶段")


def unread_knowledge_paths(run: dict) -> list[str]:
    """续跑与最终校验共享同一套覆盖算法。分页和恢复可累计，不能只读首字符通过。"""
    unread = []
    for document in run.get("knowledge_snapshot", []):
        content = document["content"]
        length = len(content)
        if not length or hashlib.sha256(content.encode("utf-8")).hexdigest() != document["sha256"]:
            raise ValueError("模型未实际读取有效的完整知识快照，阶段验证失败")
        intervals = []
        for item in run.get("events", []):
            if item["type"] != "knowledge_read":
                continue
            evidence = item.get("data") or {}
            if (evidence.get("path") != document["path"]
                    or evidence.get("sha256") != document["sha256"]):
                continue
            start, end = evidence.get("offset"), evidence.get("end")
            # 长度以可信正文为准，不采信事件自报的 total_chars；异常范围不计入证据。
            if type(start) is int and type(end) is int and 0 <= start < end <= length:
                intervals.append((start, end))
        covered = 0
        for start, end in sorted(intervals):
            if start > covered:
                break
            covered = max(covered, end)
        if covered != length:
            unread.append(document["path"])
    return unread


def verify_knowledge_reads(run: dict) -> None:
    """已有任务与新版上下文仍要求完整阅读全部选中知识。"""
    if missing := unread_knowledge_paths(run):
        raise ValueError(f"模型未实际读取完整的品类与技术资料：{missing[0]}，阶段验证失败")


def unread_frozen_skill_paths(run: dict) -> list[str]:
    """按冻结索引顺序列出仍缺整篇读取凭证的入口，恢复指引与最终验收用同一口径。"""
    reads = [event["data"] for event in run.get("events", []) if event["type"] == "skill_read"]
    unread = []
    for document in run.get("skill_snapshot", []):
        complete = any(
            evidence.get("path") == document["path"] and evidence.get("sha256") == document["sha256"]
            and evidence.get("frozen") is True and type(evidence.get("offset")) is int and evidence["offset"] == 0
            and type(evidence.get("end")) is int and evidence["end"] == document["total_chars"] > 0
            for evidence in reads
        )
        if not complete:
            unread.append(document["path"])
    return unread


def verify_skill_reads(run: dict, input_dir: Path | None = None) -> None:
    """技能必须实际读到本次冻结版本；旧运行继续按原有路径证据核对。"""
    if "skill_snapshot" not in run:
        reads = {event["data"].get("path") for event in run["events"] if event["type"] == "skill_read"}
        if set(run.get("skill_paths", [])) - reads:
            raise ValueError("模型未实际读取全部选中 Skill，阶段验证失败")
        return
    documents = run["skill_snapshot"]
    if {item["path"] for item in documents} != set(run.get("skill_paths", [])):
        raise ValueError("运行技能选择与快照不一致")
    unread = set(unread_frozen_skill_paths(run))
    for document in documents:
        if input_dir is not None:
            from app.services.workflow.skill_inputs import read_frozen_skill
            # 文件输入本身也要校验，避免已读取后归档被篡改仍能确认。
            read_frozen_skill(run, document["path"], input_dir, entry=True)
        if document["path"] in unread:
            raise ValueError(f"模型未实际读取完整的冻结 Skill：{document['path']}，阶段验证失败")


def read_frozen_knowledge(run: dict, path: str, offset: int = 0, limit: int = 24000) -> tuple[str, dict]:
    """按需返回运行内的资料正文与读取范围，绝不回退读取最新知识库文件。"""
    document = next((item for item in run.get("knowledge_snapshot", []) if item["path"] == path), None)
    if document is None:
        raise ValueError("资料不在本次运行选定的知识快照中")
    content = document["content"]
    if hashlib.sha256(content.encode("utf-8")).hexdigest() != document["sha256"]:
        raise ValueError("运行知识快照哈希不匹配")
    start = min(max(0, offset), len(content))
    end = min(start + min(max(limit, 1), 60000), len(content))
    return content[start:end], {"path": path, "sha256": document["sha256"], "offset": start, "end": end,
                               "total_chars": len(content)}


def verify_art_manifest(workspace: Path, manifest: dict) -> None:
    """资源型和程序化视觉都必须交接非空的真实文件、哈希、用途与来源。"""
    if not isinstance(manifest, dict):
        raise ValueError("美术清单必须是包含assets数组的JSON对象")
    assets = manifest.get("assets", [])
    procedural = manifest.get("mode") == "procedural"
    if not isinstance(assets, list) or not assets:
        raise ValueError("美术清单必须包含真实资源，程序化视觉也不能使用空清单")
    allowed = PROCEDURAL_SUFFIXES if procedural else ASSET_SUFFIXES
    has_resource = False
    for index, asset in enumerate(assets, start=1):
        if not isinstance(asset, dict):
            raise ValueError(f"美术清单第{index}项必须是资源对象")
        name = asset.get("path")
        if not isinstance(name, str) or not name.strip():
            raise ValueError(f"美术清单第{index}项的path必须是非空字符串")
        # 先指出具体字段，复杂来源不能静默转字符串，也不应被笼统的哈希错误掩盖。
        for field in ("sha256", "usage", "source"):
            if not isinstance(asset.get(field), str) or not asset[field].strip():
                raise ValueError(f"美术资源「{name}」的{field}必须是非空字符串")
        try:
            path = checked_child(workspace, name)
        except ValueError as error:
            raise ValueError(f"美术资源「{name}」的path无效：{error}") from error
        if not path.is_file():
            raise ValueError(f"美术资源「{name}」的path指向文件不存在或不是普通文件")
        if path.stat().st_size == 0:
            raise ValueError(f"美术资源「{name}」的文件为空（path）")
        if hashlib.sha256(path.read_bytes()).hexdigest() != asset["sha256"]:
            raise ValueError(f"美术资源「{name}」的sha256哈希不匹配，请用inspect_assets重新读取当前文件")
        has_resource = has_resource or path.suffix.lower() in allowed
    if not has_resource:
        raise ValueError("程序化视觉须提供设计或生成文件" if procedural else "美术清单须引用真实图像、音频、字体、模型或动画资源")


def written_file_evidence(run: dict) -> dict[str, str]:
    """只认真实工具成功结果；结构化模型请求本身不算写入成功证明。"""
    requests = {}
    attestations = {}
    written = {}
    for item in run["events"]:
        if item["type"] == "recovery_review_saved" and run.get("validation_policy") == "incremental-v1":
            # 只有服务端成功落盘后的受限路径回执能作为报告写入凭据。
            if item["data"]["attempt"] == run.get("attempt", 1):
                for path, digest in item["data"]["hashes"].items():
                    if path in (f"workflow/{run['stage']}.md", "workflow/motion-review.json"):
                        written[path] = digest
        message = item["data"].get("message", {}) if item["type"] == "graph_update" else {}
        # 模型回调与 DeepAgents 图中的 AI 消息是同一请求的两种记录入口。
        # 供应商未发回调时仍可用图消息配对；请求本身始终不能算作写入成功。
        request = item["data"] if item["type"] == "model_completed" else message
        if isinstance(request, dict) and (item["type"] == "model_completed" or request.get("type") == "ai"):
            for call in request.get("tool_calls", []):
                if call["name"] in {"write_file", "edit_file", "batch_update_game_config"}:
                    requests[call["id"]] = call
        if item["type"] == "file_written":
            attestations[item["data"].get("call_id")] = item["data"]
        if item["type"] != "graph_update":
            continue
        if not isinstance(message, dict) or message.get("type") != "tool":
            continue
        call_id = message.get("tool_call_id")
        call = requests.pop(call_id, None)
        receipt = attestations.pop(call_id, None)
        if not call or message.get("status") != "success" or message.get("name", call["name"]) != call["name"]:
            continue
        requested = call.get("args", {}).get("file_path")
        if not isinstance(requested, str) or not requested:
            continue
        path = Path(requested).as_posix().lstrip("/")
        if receipt is not None:
            # 请求、文件后端和图的工具响应必须对应同一次写入。回执不匹配时禁止降级。
            if (receipt.get("tool") == call["name"] and receipt.get("path") == path
                    and re.fullmatch(r"[a-f0-9]{64}", receipt.get("sha256") or "")):
                written[path] = receipt["sha256"]
            continue
        # 少量历史记录没有文件回执，只能复核当时新建文件的完整正文哈希与精确路径。
        if call["name"] == "write_file" and message.get("content") in (f"Updated file {path}", f"Updated file /{path}"):
            if re.fullmatch(r"[a-f0-9]{64}", call.get("content_sha256") or ""):
                written[path] = call["content_sha256"]
            elif isinstance(call["args"].get("content"), str):
                written[path] = hashlib.sha256(call["args"]["content"].encode()).hexdigest()
    return written

