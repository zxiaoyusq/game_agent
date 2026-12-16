"""按上传清单验证、回写导入项目的 Unity Web 纹理，并交付可追溯的私有回执。"""

import asyncio
import fcntl
import hashlib
import logging
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from app.services import documents
from app.services.workflow import engine, import_runtime, project_imports, reference_inputs
from app.services.workflow import replacement_plan, standalone, unity_assets, writeback_checks, writeback_store
from app.services.workflow.submissions import describe_submission
from app.services.workflow.workspace import fingerprint_snapshot


def _directory(project_id: str) -> Path:
    if not re.fullmatch(r"[a-z0-9_-]{1,128}", project_id):
        raise ValueError("无效的回写项目标识")
    return engine.STORE / "unity-writebacks" / project_id


def latest(project_id: str) -> dict | None:
    """项目状态直接从私有回执读取，恢复后无需重新注册或改写原项目元数据。"""
    records = (documents.read(p) for p in documents.paths(_directory(project_id), "*/receipt.json"))
    return max((r for r in records if r["status"] == "applied"), key=lambda r: r["applied_at"], default=None)


def preview_receipts(project_ids: set[str]) -> dict[str, dict]:
    """单次列表请求复用已应用的回执，归属仍按私有目录判断。"""
    result = {}
    if project_ids:
        records = documents.read_all(engine.STORE / "unity-writebacks", "*/*/receipt.json",
                                     fields=("id", "status", "entry", "applied_at"))
        for path, record in records.items():
            project_id = path.parents[1].name
            if project_id not in project_ids or record["status"] != "applied":
                continue
            if project_id not in result or record["applied_at"] > result[project_id]["applied_at"]:
                result[project_id] = record
    return result


def check_pending(project_id: str, exclude: str | None = None) -> None:
    """短暂的交换窗口或服务中断期间，其他工作流不可继续覆盖相同工作区。"""
    for path in documents.paths(_directory(project_id), "*/receipt.json"):
        if path.parent.name != exclude and documents.read(path)["status"] == "prepared":
            raise ValueError("该项目有已验收的回写等待恢复，请用原回写请求重试")


def recover_prepared() -> None:
    """在服务接受新任务前恢复中断的原子交换；异常只影响对应项目。"""
    for path in documents.paths(engine.STORE / "unity-writebacks", "*/*/receipt.json"):
        try:
            record = documents.read(path)
            if record["status"] == "prepared" or (path.parent / "exchange").is_dir():
                project = engine.load("projects", record["project_id"])
                workspace, _, _, _ = _scope(project, record["data_path"])
                writeback_store.finish(path.parent, workspace, record)
        except (ValueError, OSError, KeyError):
            logging.getLogger(__name__).exception("未能恢复项目 %s 的 Unity 回写，请检查原回执", path.parents[1].name)


def private_preview(project_id: str, regular: Path, *, receipts: dict[str, dict] | None = None) -> tuple[Path, str] | None:
    """已有工程使用最新的已验浏览器目录；后续正常构建一旦更新就继续使用新构建。"""
    receipt = latest(project_id) if receipts is None else receipts.get(project_id)
    if receipt:
        location = _directory(project_id) / receipt["id"] / "preview"
        entry = Path(receipt["entry"]).name
        if (location / entry).is_file() and (not regular.is_file() or
                regular.stat().st_ctime_ns < (location / entry).stat().st_ctime_ns):
            return location, entry
    return None


def artifact(project_id: str, receipt_id: str, filename: str) -> Path:
    """仅提供已提交回执登记的附件，下载时再验证哈希。"""
    if not re.fullmatch(r"[a-f0-9]{32}", receipt_id) or filename not in writeback_store.ARTIFACTS:
        raise FileNotFoundError("回写附件不存在")
    folder = _directory(project_id) / receipt_id
    receipt = documents.read(folder / "receipt.json")
    file = folder / filename
    if receipt["status"] != "applied" or writeback_store.digest(file) != receipt["artifact_sha256"][filename]:
        raise ValueError("回写附件校验不符")
    return file


def _scope(project: dict, selected: str) -> tuple[Path, dict, str, str]:
    source = project.get("source_import") or {}
    profile = source.get("engine_profile") or {}
    workspace = engine.resolve_workspace(project["workspace"])
    if workspace != engine.ROOT / "games" / project["id"] or source.get("engine") != "static-web":
        raise ValueError("原位回写只支持工厂为该项目单独分配的静态 Unity Web 游戏工作区")
    candidates = unity_assets.sources(profile)
    if not selected and len(candidates) == 1:
        selected = candidates[0]
    if not selected or selected not in candidates:
        raise ValueError("请选择导入检查识别出的 Unity 数据文件：" + "、".join(candidates))
    # 多个内嵌游戏存在时选包含数据文件且最近的 HTML 目录，不能写到其他游戏。
    entries = [item for item in profile.get("web_entries", [])
               if Path(selected).is_relative_to(Path(item).parent)]
    if not entries:
        raise ValueError("未在导入记录中找到对应 Unity 网页入口")
    entry = max(entries, key=lambda name: len(Path(name).parent.parts))
    return workspace, source, selected, entry


async def _prepare(project: dict, client_id: str, reference: str, selected: str, temp: Path, receipt: dict,
                   directory: Path) -> dict:
    workspace, source, data, entry = _scope(project, selected)
    before = await asyncio.to_thread(standalone.input_hashes, workspace)
    baseline = import_runtime.import_record(workspace)
    if not baseline:
        raise ValueError("该导入工程缺少服务器保存的原件清单")
    data_file = import_runtime.plain_path(workspace, data)
    inputs = temp / "inputs"

    def prepare_inputs():
        return replacement_plan.prepare_replacement_plan(project_id=project["id"], plan_reference=reference,
            resolve_reference=reference_inputs.uploaded_zip_resolver(engine.ROOT, client_id),
            verify_source_archive=lambda sha: project_imports.verify_source_lineage(
                engine.ROOT, "mcp:" + client_id, source, baseline["files"], sha),
            source_data=data_file, workspace=workspace, output_directory=inputs)

    plan = await asyncio.to_thread(prepare_inputs)
    web = plan["web_files"]
    targets = {data, *(item["path"] for item in web)}
    if len(targets) != len(web) + 1 or targets.intersection(source.get("preserve_paths", [])):
        raise ValueError("清单包含重复或声明保留的工程文件")
    for item in web:
        path = Path(item["path"])
        if not path.is_relative_to(Path(entry).parent) or (path.suffix.lower() in {".html", ".htm"}
                                                          and path.as_posix() != entry):
            raise ValueError("网页文件必须属于同一游戏，HTML 须为已识别的 Unity 入口")
    if not writeback_checks.available():
        raise ValueError("缺少 UnityPy 隔离进程或固定版本的 Playwright 浏览器环境")
    native = await writeback_checks.repack(inputs, data_file, temp / "native")
    candidate = import_runtime.plain_path(temp / "native", "candidate.unityweb")
    if (native["replaced_count"] != len(plan["textures"]) or native["source_sha256"] != plan["source_sha256"]
            or writeback_store.digest(candidate) != native["output_sha256"]):
        raise ValueError("Unity 回写结果与上传清单不符")
    replacements = {data: candidate, **{item["path"]: inputs / item["candidate_path"] for item in web}}
    changes = {data: {"before": plan["source_sha256"], "after": native["output_sha256"]}}
    changes.update({item["path"]: {"before": item["original_sha256"], "after": item["sha256"]} for item in web})
    if any(before.get(name) != change["before"] for name, change in changes.items()):
        raise ValueError("替换前快照和清单中的原件不一致")
    qa = temp / "browser"
    await asyncio.to_thread(writeback_checks.copy_for_browser, workspace, before, entry, qa)
    original = await writeback_checks.check_browser(qa, entry, data, temp / "original")
    for name, file in replacements.items():
        target = import_runtime.plain_path(qa / ".game-agent/build", name)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, target)
    checked = await writeback_checks.check_browser(qa, entry, data, temp / "candidate")
    after = {**before, **{key: val["after"] for key, val in changes.items()}}
    receipt.update(status="prepared", runtime_root=Path(entry).parent.as_posix(), entry=entry,
        tree_before=fingerprint_snapshot(before), tree_after=fingerprint_snapshot(after),
        replaced_count=native["replaced_count"], preserved_object_count=native["preserved_object_count"],
        adjusted_crunch_count=native.get("adjusted_crunch_count", 0), web_file_count=len(web),
        changed_files=list(changes), source_sha256=native["source_sha256"], output_sha256=native["output_sha256"],
        artifacts=list(writeback_store.ARTIFACTS))
    report = {**receipt, "status": "verified", "source_archive_sha256": plan["source_archive_sha256"],
        "plan_sha256": plan["plan_sha256"], "changes": changes, "packets": plan["packets"],
        "counts": plan["counts"], "unity": native, "browser": {"original": original, "candidate": checked},
        "unchanged_project_files": len(set(before) - set(changes))}
    return await asyncio.to_thread(writeback_store.commit, directory, workspace, entry, changes, replacements,
                                   before, report, temp, receipt)


async def apply(project: dict, client_id: str, request_id: str, plan_reference: str, data_path: str = "") -> dict:
    """每项目一把跨进程锁。多次提交同一份已应用清单返回既有回执，中途断线可用原请求重试。"""
    workspace, _, data, _ = _scope(project, data_path)
    reference = reference_inputs.validate_references(engine.ROOT, client_id, [plan_reference])[0]
    submission = describe_submission(request_id, "mcp:" + client_id, {"reference": reference, "data_path": data})
    operation = hashlib.sha256((client_id + "/" + request_id).encode()).hexdigest()[:32]
    base = _directory(project["id"])
    base.mkdir(parents=True, exist_ok=True)
    with (base / ".lock").open("a+b") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("该项目正在验证另一请求，请稍后用相同的 request_id 重试") from None
        directory = base / operation
        for path in documents.paths(base, "*/receipt.json"):
            record = documents.read(path)
            same = record["submission"] == submission
            if path.parent == directory and not same:
                raise ValueError("request_id 已用于不同清单，请为新请求使用新标识")
            if same:
                return await asyncio.to_thread(writeback_store.finish, directory, workspace, record)
            if record["status"] == "prepared":
                raise ValueError("该项目存在未完成的目录交换，请先使用原请求重试")
        recent = latest(project["id"])
        if (recent and recent["plan_reference"] == reference and recent["data_path"] == data
                and recent["submission"]["scope"] == submission["scope"]
                and fingerprint_snapshot(await asyncio.to_thread(standalone.input_hashes, workspace)) == recent["tree_after"]):
            return recent
        if directory.is_dir():
            # 没有 receipt 的目录只可能是提交准备阶段中止，此时旧目录仍在原位。
            shutil.rmtree(directory)
        receipt = {"id": operation, "project_id": project["id"], "submission": submission,
                   "plan_reference": reference, "data_path": data, "created_at": engine.now()}
        with TemporaryDirectory(prefix="unity-writeback-") as temporary:
            # MCP 客户端可能在浏览器启动时断开。必须等文件操作结束后才能释放临时目录和项目锁。
            task = asyncio.create_task(_prepare(project, client_id, reference, data, Path(temporary), receipt, directory))
            try:
                return await asyncio.shield(task)
            except asyncio.CancelledError:
                await task
                raise
